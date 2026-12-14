package local.pea.preview;

import android.content.Context;
import android.util.AtomicFile;
import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** Load one pinned multilingual voice on the speech worker. No note content goes to disk. */
final class KokoroVoice implements AutoCloseable {
  private final OfflineTts engine;
  private final int speaker;
  private final float speed;

  /** Only eSpeak dictionaries need filesystem paths. Keep the large network inside the APK. */
  private static String phonemes(Context app) throws IOException {
    File root = new File(app.getNoBackupFilesDir(), "kokoro-v1-b40f62b1/espeak-ng-data");
    for (String name : new String[] {"phondata", "phontab", "phonindex", "intonations",
        "en_dict", "it_dict", "lang/gmw/en", "lang/gmw/en-US", "lang/roa/it"}) {
      File path = new File(root, name);
      if (path.length() > 0) continue;
      AtomicFile target = new AtomicFile(path);
      try (InputStream input = app.getAssets().open("kokoro/espeak-ng-data/" + name)) {
        FileOutputStream out = target.startWrite();
        try {
          byte[] bytes = new byte[16384];
          int n;
          while ((n = input.read(bytes)) != -1) out.write(bytes, 0, n);
          target.finishWrite(out);
        } catch (IOException e) {
          target.failWrite(out);
          throw e;
        }
      }
      if (path.length() == 0) throw new IOException("Missing speech data");
    }
    return root.getAbsolutePath();
  }

  /** Match each speaker embedding to its pronunciation language before loading the CPU model. */
  KokoroVoice(Context app, int speaker, float speed) throws IOException {
    if (!supported(speaker) || !(speed >= 0.75f && speed <= 1.5f)) throw new IllegalArgumentException();
    this.speaker = speaker;
    this.speed = speed;
    OfflineTtsKokoroModelConfig voice = new OfflineTtsKokoroModelConfig();
    voice.setModel("kokoro/model.onnx");
    voice.setTokens("kokoro/tokens.txt");
    voice.setVoices("kokoro/voices.bin");
    voice.setDataDir(phonemes(app));
    voice.setLang(speaker >= 35 ? "it" : "en-us");
    OfflineTtsModelConfig model = new OfflineTtsModelConfig();
    model.setKokoro(voice);
    model.setNumThreads(3);
    OfflineTtsConfig config = new OfflineTtsConfig();
    config.setModel(model);
    config.setMaxNumSentences(1);
    engine = new OfflineTts(app.getAssets(), config);
    if (engine.sampleRate() != 24000 || engine.numSpeakers() <= speaker) {
      engine.release();
      throw new IOException("Invalid voice");
    }
  }

  /** IDs follow the embedded v1.0 speaker table for Heart, Michael, Sara and Nicola. */
  static boolean supported(int id) {
    return id == 3 || id == 16 || id == 35 || id == 36;
  }

  /** Convert one bounded phrase to mono, rejecting corrupt output before it reaches the speaker. */
  float[] render(String phrase) throws IOException {
    GeneratedAudio audio = engine.generate(phrase, speaker, speed);
    if (audio == null || audio.getSampleRate() != 24000) throw new IOException("No speech");
    float[] samples = audio.getSamples();
    int clipped = 0;
    for (float sample : samples) {
      if (!Float.isFinite(sample)) throw new IOException("Invalid samples");
      if (Math.abs(sample) >= 0.99f) clipped++;
    }
    if (clipped > samples.length / 20) throw new IOException("Distorted speech");
    return samples;
  }

  /** Free ONNX allocations on the same thread that ran inference. */
  @Override public void close() {
    engine.release();
  }
}
