package local.pea.preview;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.WebView;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Foreground-only narration for Notes and RSS articles. A dedicated worker owns inference and never persists audio. */
final class OfflineNarration {
  private static final ExecutorService WORKER = Executors.newSingleThreadExecutor();
  private static final ExecutorService WRITER = Executors.newSingleThreadExecutor();
  private static final int RATE = 24000;
  private static final AudioAttributes ATTRIBUTES = new AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
  private final Handler main = new Handler(Looper.getMainLooper());
  private Session active;

  /** Accept commands only for the current player. Start replaces, never mixes with, earlier audio. */
  void command(WebView view, String action, int token, String text, int voice, float speed) {
    if (token <= 0) return;
    if ("play".equals(action)) {
      stop();
      Session next = new Session(view, token);
      active = next;
      try {
        if (text == null || text.isEmpty() || text.length() > 500000 || !KokoroVoice.supported(voice)
            || !(speed >= .75f && speed <= 1.5f)) throw new IllegalArgumentException();
        next.start(text, voice, speed);
      } catch (RuntimeException | LinkageError e) {
        next.end("error");
      }
    } else if (active != null && active.view == view && active.token == token) {
      if ("stop".equals(action)) stop();
      else if ("pause".equals(action)) active.pause(true);
      else if ("resume".equals(action)) active.pause(false);
    }
  }

  /** Silence even an in-flight phrase immediately when the page loses authorization. */
  void stop() {
    if (active != null) active.end("stopped");
  }

  /** Prefer complete sentences. Split very long ones at clauses before falling back to word breaks. */
  static int boundary(String text, int at) {
    int limit = Math.min(text.length(), at + 180);
    int clause = -1, space = -1;
    for (int i = at; i < limit; i++) {
      char c = text.charAt(i);
      if (c == '\n') return i + 1;
      if (Character.isWhitespace(c)) space = i;
      if (i + 1 < text.length() && !Character.isWhitespace(text.charAt(i + 1))) continue;
      if (".!?…".indexOf(c) >= 0) return i + 1;
      if (i - at >= 48 && ",;:—".indexOf(c) >= 0) clause = i + 1;
    }
    if (limit == text.length()) return limit;
    if (clause > at) return clause;
    if (space > at + 25) return space + 1;
    return Character.isHighSurrogate(text.charAt(limit - 1)) ? limit - 1 : limit;
  }

  /** Own focus, output and a single WebView callback token until this reading is dismissed. */
  private final class Session extends BroadcastReceiver implements AudioManager.OnAudioFocusChangeListener {
    final WebView view;
    final int token;
    final Context app;
    final AudioManager audio;
    final AudioFocusRequest focus;
    final Runnable expiry = /** Bound a paused engine's lifetime. */ () -> end("stopped");
    volatile boolean cancelled, paused;
    private AudioTrack output;
    private boolean registered, focused, playing;
    private long written;
    private final ArrayDeque<float[]> clips = new ArrayDeque<>();
    private boolean finished, resumeOnGain;
    private int queued;

    /** Construct on the UI thread, keeping all playback callbacks on its looper. */
    Session(WebView view, int token) {
      this.view = view;
      this.token = token;
      app = view.getContext().getApplicationContext();
      audio = app.getSystemService(AudioManager.class);
      focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
          .setAudioAttributes(ATTRIBUTES).setOnAudioFocusChangeListener(this, main)
          .setWillPauseWhenDucked(false).build();
    }

    /** Do not start expensive synthesis unless this visible player owns audio focus. */
    void start(String text, int voice, float speed) {
      if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
        end("error");
        return;
      }
      focused = true;
      IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
      if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(this, filter, Context.RECEIVER_NOT_EXPORTED);
      else app.registerReceiver(this, filter);
      registered = true;
      int minimum = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
      output = new AudioTrack.Builder().setAudioAttributes(ATTRIBUTES)
          .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE)
              .setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
          .setBufferSizeInBytes(Math.max(minimum, Build.VERSION.SDK_INT >= 31 ? RATE * 4 * 3 : RATE / 2)).setTransferMode(AudioTrack.MODE_STREAM).build();
      if (Build.VERSION.SDK_INT >= 31) output.setStartThresholdInFrames(RATE / 20);
      view.setKeepScreenOn(true);
      state("loading");
      WRITER.execute(this::write);
      WORKER.execute(/** Serialize use of the native phonemizer. */ () -> read(text, voice, speed));
    }

    /** Keep the current position when headphones disconnect, requiring a deliberate resume. */
    @Override public void onReceive(Context context, Intent intent) {
      if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) hold("disconnected");
    }

    /** Brief notifications can duck audio. Only a temporary interruption can resume on gain. */
    @Override public synchronized void onAudioFocusChange(int change) {
      if (cancelled) return;
      if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
        output.setVolume(.2f);
      } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
        if (!paused) {
          hold("interrupted");
          resumeOnGain = true;
        }
      } else if (change == AudioManager.AUDIOFOCUS_LOSS) {
        focused = false;
        hold("interrupted");
      } else if (change == AudioManager.AUDIOFOCUS_GAIN) {
        output.setVolume(1f);
        if (resumeOnGain) pause(false);
      }
    }

    /** Send only fixed player states and an integer session number, never document data. */
    void state(String value) {
      if (view.isAttachedToWindow())
        view.evaluateJavascript("window.mnmlSpeechState?.(" + token + ",'" + value + "')", null);
    }

    /** Allow a pause during initial synthesis as well as during playback. */
    synchronized void hold(String reason) {
      if (cancelled) return;
      resumeOnGain = false;
      if (!paused) {
        paused = true;
        if (playing) output.pause();
        view.setKeepScreenOn(false);
        main.postDelayed(expiry, 120000);
      }
      state(reason);
    }

    /** Honor explicit pauses across focus changes and reacquire lost focus on manual resume. */
    synchronized void pause(boolean hold) {
      if (cancelled) return;
      if (hold) {
        hold("paused");
        return;
      }
      if (!paused) return;
      if (!focused || resumeOnGain) {
        if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
          state("interrupted");
          return;
        }
        focused = true;
      }
      resumeOnGain = false;
      paused = false;
      main.removeCallbacks(expiry);
      output.setVolume(1f);
      if (playing) output.play();
      view.setKeepScreenOn(true);
      state(playing ? "playing" : "loading");
      notifyAll();
    }

    /** Release resources synchronously on the UI thread. A queued model result becomes inert. */
    synchronized void end(String result) {
      if (active != this) return;
      active = null;
      cancelled = true;
      clips.clear();
      queued = 0;
      notifyAll();
      main.removeCallbacks(expiry);
      if (output != null) {
        if (playing) output.pause();
        output.flush();
        output.release();
      }
      if (registered) app.unregisterReceiver(this);
      if (focused) audio.abandonAudioFocusRequest(focus);
      view.setKeepScreenOn(false);
      state(result);
    }

    /** Sleep without polling while paused, including between inference requests. */
    synchronized boolean ready() throws InterruptedException {
      while (paused && !cancelled) wait();
      return !cancelled;
    }

    /** Write without blocking stop, even if the device has filled its audio queue. */
    synchronized int offer(float[] samples, int offset) throws IOException {
      if (cancelled || paused) return 0;
      int n = output.write(samples, offset, Math.min(8192, samples.length - offset), AudioTrack.WRITE_NON_BLOCKING);
      if (n < 0) throw new IOException("Playback failed");
      written += n;
      if (!playing && n > 0) {
        output.play();
        playing = true;
        main.post(/** Report the first audible buffer only for a live player. */ () -> {
          if (!cancelled && !paused) state("playing");
        });
      }
      return n;
    }

    /** Wait for the last frames to play before releasing the streaming track. */
    synchronized boolean pending() {
      return !cancelled && Integer.toUnsignedLong(output.getPlaybackHeadPosition()) < written;
    }

    /** Allow synthesis to get ahead of playback without retaining the audio of a whole document. */
    synchronized boolean canRender() throws InterruptedException {
      while (!cancelled && (paused || queued >= RATE * 16 || clips.size() >= 24)) wait();
      return !cancelled;
    }

    /** Publish one complete phrase, waking the output worker independently of the audio track. */
    synchronized void enqueue(float[] samples) {
      if (cancelled || samples.length == 0) return;
      clips.addLast(samples);
      queued += samples.length;
      notifyAll();
    }

    /** Prime a short reserve before the first sound. Always play the tail of a short document. */
    synchronized float[] take() throws InterruptedException {
      boolean waiting = false;
      while (!cancelled) {
        if (!paused) {
          if (finished && clips.isEmpty()) return null;
          if (!clips.isEmpty() && (playing || finished || queued >= RATE * 4 || clips.size() >= 4)) {
            float[] samples = clips.removeFirst();
            queued -= samples.length;
            notifyAll();
            if (waiting) reportBuffer(false);
            return samples;
          }
          if (playing && !waiting && !pending()) {
            waiting = true;
            reportBuffer(true);
          }
        }
        if (playing && !waiting && !paused) wait(125);
        else wait();
      }
      return null;
    }

    /** Distinguish an exhausted audio queue from an interruption or a completed reading. */
    void reportBuffer(boolean empty) {
      main.post(/** A later pause or document change takes priority over an old buffering signal. */ () -> {
        if (!cancelled && !paused) state(empty ? "buffering" : "playing");
      });
    }

    /** Keep inference off the audio writer so backpressure never delays the next sentence. */
    void read(String text, int voice, float speed) {
      if (cancelled) return;
      try (KokoroVoice engine = new KokoroVoice(app, voice, speed)) {
        for (int pos = 0; pos < text.length() && canRender();) {
          int end = boundary(text, pos);
          String phrase = text.substring(pos, end).trim();
          pos = end;
          if (phrase.isEmpty() || phrase.codePoints().noneMatch(Character::isLetterOrDigit)) continue;
          enqueue(engine.render(phrase));
        }
      } catch (Exception | LinkageError | OutOfMemoryError e) {
        main.post(/** Keep document text and engine errors out of UI and logs. */ () -> end("error"));
      } finally {
        synchronized (this) {
          finished = true;
          notifyAll();
        }
      }
    }

    /** Stream prepared audio and count stalls only while the user is actually listening. */
    void write() {
      try {
        float[] samples;
        while ((samples = take()) != null) {
          long stalled = 0;
          for (int offset = 0; offset < samples.length;) {
            if (paused) {
              if (!ready()) return;
              stalled = 0;
            }
            if (cancelled) return;
            int n = offer(samples, offset);
            offset += n;
            if (n == 0) {
              if (stalled == 0) stalled = SystemClock.elapsedRealtime();
              if (SystemClock.elapsedRealtime() - stalled > 12000) throw new IOException("Playback stalled");
              Thread.sleep(25);
            } else stalled = 0;
          }
        }
        if (cancelled) return;
        if (written == 0) throw new IOException("Empty audio");
        long deadline = SystemClock.elapsedRealtime() + 12000;
        while (pending()) {
          if (paused) {
            if (!ready()) return;
            deadline = SystemClock.elapsedRealtime() + 12000;
          }
          if (SystemClock.elapsedRealtime() > deadline) throw new IOException("Playback stalled");
          Thread.sleep(25);
        }
        main.post(/** Finish only the session that actually drained. */ () -> end("done"));
      } catch (Exception e) {
        main.post(/** Close the audio session without disclosing any text. */ () -> end("error"));
      }
    }
  }
}
