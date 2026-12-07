package local.pea.preview;

import android.app.Service;
import android.content.Intent;
import android.os.*;
import com.chaquo.python.Python;

/**
 * Opt-in runtime pilot. One private same-UID process owns the HTTP server, Python modules and
 * transient directories. Native Android components own scheduled work and retain a temporary
 * binding until completion. Never expose arbitrary Python evaluation over IPC.
 */
public final class RuntimeService extends Service {
  static final String DESCRIPTOR = "local.pea.preview.RuntimeControl.v5";
  static final int START = IBinder.FIRST_CALL_TRANSACTION,
      STATE = START + 1,
      RESTORE = START + 2,
      REMINDERS = START + 3,
      RSS_ALERTS = START + 4,
      STREAM = START + 5,
      DIAGNOSTIC = START + 6,
      DRAIN = START + 7,
      ALARM = START + 8,
      ACTION = START + 9,
      REFRESH = START + 10,
      LAPTOP_START = START + 11,
      LAPTOP_STATUS = START + 12,
      LAPTOP_APPROVE = START + 13,
      LAPTOP_STOP = START + 14;
  static final String CANCEL_DESCRIPTOR = "local.pea.preview.JobCancellation.v1";

  public static final class RemoteRun {
    private final IBinder remote;

    RemoteRun(IBinder remote) {
      this.remote = remote;
    }

    public boolean isCancelled() {
      Parcel data = Parcel.obtain(), reply = Parcel.obtain();
      try {
        data.writeInterfaceToken(CANCEL_DESCRIPTOR);
        if (!remote.transact(IBinder.FIRST_CALL_TRANSACTION, data, reply, 0)) return true;
        reply.readException();
        return reply.readInt() != 0;
      } catch (Exception e) {
        return true;
      } finally {
        data.recycle();
        reply.recycle();
      }
    }
  }

  private static final Object LIFETIME = new Object();
  private static RuntimeService liveService;
  private static int inFlight;
  private static long retirementGeneration;
  private static final Handler retirement = new Handler(Looper.getMainLooper());
  private static Runnable retirementCheck;

  // Called under LIFETIME on the service main thread. A replacement binding
  // cancels the sole pending check rather than accumulating stale callbacks.
  private static void cancelRetirement() {
    if (retirementCheck != null) {
      retirement.removeCallbacks(retirementCheck);
      retirementCheck = null;
    }
  }

  private static void considerRetirement(long generation, long delay, long retryDelay) {
    if (!BuildConfig.RUNTIME_RETIRE) return;
    cancelRetirement();
    retirementCheck =
        () -> {
          synchronized (LIFETIME) {
            retirementCheck = null;
            if (generation != retirementGeneration || liveService != null) return;
            // Never retire with admitted IPC, HTTP or guarded native work.
            if (inFlight == 0) {
              try {
                if (!Python.isStarted()
                    || Python.getInstance()
                        .getModule("pea_runtime")
                        .callAttr("retirement_idle")
                        .toBoolean()) {
                  if (android.app.Application.getProcessName().endsWith(":runtime"))
                    android.os.Process.killProcess(android.os.Process.myPid());
                  return;
                }
              } catch (Throwable failure) {
                AppDiagnostics.warn("Runtime retirement deferred", failure);
              }
            }
            // Long-running work may outlast the former fixed 60-attempt limit.
            // Keep only one retry, with bounded wake-up frequency, until idle.
            considerRetirement(
                generation, retryDelay, RuntimeRetirementPolicy.nextDelay(retryDelay));
          }
        };
    retirement.postDelayed(retirementCheck, delay);
  }

  private static String token;
  private static long lastAdmissionSequence;
  private static final Object STATE_LOCK = new Object();
  private static long lastStateSequence;
  private Binder control;

  private void applyState(Binder caller, long sequence, boolean active, boolean recording) {
    synchronized (STATE_LOCK) {
      if (sequence <= 0) throw new IllegalArgumentException("Invalid state sequence");
      if (caller != control || sequence <= lastStateSequence) return;
      lastStateSequence = sequence;
      AndroidSystem.setActive(active);
      AndroidSystem.setNotesRecording(active && recording);
    }
  }

  private Binder newControl() {
    return new Binder() {
      @Override
      protected boolean onTransact(int code, Parcel data, Parcel reply, int flags)
          throws RemoteException {
        if (code == INTERFACE_TRANSACTION) {
          reply.writeString(DESCRIPTOR);
          return true;
        }
        if (code < START || code > LAPTOP_STOP) return super.onTransact(code, data, reply, flags);
        if (Binder.getCallingUid() != android.os.Process.myUid())
          throw new SecurityException("Private runtime");
        data.enforceInterface(DESCRIPTOR);
        synchronized (LIFETIME) {
          if (this != control || liveService != RuntimeService.this)
            throw new IllegalStateException("Retired runtime lease");
          inFlight++;
        }
        try {
          String value = "";
          switch (code) {
            case STATE:
              long sequence = data.readLong();
              boolean active = data.readInt() != 0, recording = data.readInt() != 0;
              if (data.dataAvail() != 0) throw new IllegalArgumentException();
              applyState(this, sequence, active, recording);
              break;
            case START:
            case DRAIN:
              long admissionSequence = data.readLong();
              if (data.dataAvail() != 0 || admissionSequence <= 0)
                throw new IllegalArgumentException();
              if (code == START) value = startBackend(RuntimeService.this, admissionSequence);
              else {
                boolean idle = drain(admissionSequence);
                if (idle) applyState(this, admissionSequence, false, false);
                value = idle ? "idle" : "busy";
              }
              break;
            case RESTORE:
              if (data.dataAvail() != 0) throw new IllegalArgumentException();
              EmbeddedRuntime.restoreSchedules(RuntimeService.this);
              break;
            case REMINDERS:
              if (data.dataAvail() != 0) throw new IllegalArgumentException();
              EmbeddedRuntime.prepare(RuntimeService.this).callAttr("deliver_reminders");
              break;
            case RSS_ALERTS:
              if (data.dataAvail() != 0) throw new IllegalArgumentException();
              EmbeddedRuntime.prepare(RuntimeService.this).callAttr("deliver_rss_alerts");
              break;
            case ALARM:
              int restore = data.readInt();
              if (data.dataAvail() != 0 || (restore != 0 && restore != 1))
                throw new IllegalArgumentException();
              AndroidSystem.alarmFired();
              if (restore == 1) EmbeddedRuntime.restoreSchedules(RuntimeService.this);
              else EmbeddedRuntime.prepare(RuntimeService.this).callAttr("deliver_reminders");
              break;
            case ACTION:
              String note = data.readString(),
                  block = data.readString(),
                  operation = data.readString();
              long sent = data.readLong();
              if (data.dataAvail() != 0
                  || note == null
                  || block == null
                  || !note.matches("[a-f0-9A-F-]{36}")
                  || !block.matches("[a-f0-9A-F-]{36}")
                  || !("snooze".equals(operation) || "dismiss".equals(operation))
                  || sent <= 0) throw new IllegalArgumentException();
              EmbeddedRuntime.prepare(RuntimeService.this)
                  .callAttr("notification_action", note, block, operation, sent);
              break;
            case REFRESH:
              IBinder cancellation = data.readStrongBinder();
              if (data.dataAvail() != 0 || cancellation == null)
                throw new IllegalArgumentException();
              RemoteRun run = new RemoteRun(cancellation);
              value =
                  run.isCancelled()
                          || EmbeddedRuntime.prepare(RuntimeService.this)
                              .callAttr("refresh_background", run)
                              .toBoolean()
                      ? "retry"
                      : "done";
              break;
            case STREAM:
              long id = data.readLong();
              String key = data.readString();
              if (data.dataAvail() != 0 || id <= 0 || key == null || !key.matches("[a-f0-9]{32}"))
                throw new IllegalArgumentException();
              value =
                  EmbeddedRuntime.prepare(RuntimeService.this)
                      .callAttr("stream_info", id, key)
                      .toString();
              if (value.length() > 16384)
                throw new IllegalArgumentException("Invalid stream metadata");
              break;
            case LAPTOP_START:
              String session = data.readString(), address = data.readString();
              int prefix = data.readInt();
              IBinder gate = data.readStrongBinder();
              if (data.dataAvail() != 0
                  || !RuntimeLaptopSession.validSession(session)
                  || address == null
                  || address.length() > 15
                  || prefix < 16
                  || prefix > 30
                  || gate == null) throw new IllegalArgumentException("Invalid laptop start");
              RuntimeLaptopSession.start(RuntimeService.this, session, address, prefix, gate);
              break;
            case LAPTOP_STATUS:
            case LAPTOP_STOP:
              String lease = data.readString();
              if (data.dataAvail() != 0 || !RuntimeLaptopSession.validSession(lease))
                throw new IllegalArgumentException("Invalid laptop lease");
              if (code == LAPTOP_STATUS) value = RuntimeLaptopSession.status(lease);
              else RuntimeLaptopSession.stop(lease);
              break;
            case LAPTOP_APPROVE:
              String approvalLease = data.readString(),
                  challenge = data.readString(),
                  digits = data.readString();
              if (data.dataAvail() != 0
                  || !RuntimeLaptopSession.validSession(approvalLease)
                  || challenge == null
                  || !challenge.matches("[a-f0-9]{64}")
                  || digits == null
                  || !digits.matches("[0-9]{2}"))
                throw new IllegalArgumentException("Invalid laptop approval");
              RuntimeLaptopSession.approve(approvalLease, challenge, digits);
              break;
            case DIAGNOSTIC:
              if (!BuildConfig.RUNTIME_PILOT || data.dataAvail() != 0)
                throw new IllegalArgumentException();
              value =
                  android.os.Process.myPid()
                      + ":"
                      + AndroidSystem.notesRecordingEpoch()
                      + ":"
                      + (Python.isStarted()
                          ? Python.getInstance()
                              .getModule("pea_runtime")
                              .callAttr("native_worker_diagnostic")
                              .toString()
                          : "0:idle")
                      + ":"
                      + (Python.isStarted()
                          ? Python.getInstance()
                              .getModule("pea_runtime")
                              .callAttr("loaded_backends")
                              .toString()
                          : "--");
              break;
            default:
              return false;
          }
          reply.writeNoException();
          reply.writeString(value);
        } catch (Throwable failure) {
          AppDiagnostics.warn("Runtime control failed", failure);
          reply.writeException(new IllegalStateException("Local runtime operation failed"));
        } finally {
          synchronized (LIFETIME) {
            inFlight--;
          }
        }
        return true;
      }
    };
  }

  private static synchronized boolean drain(long sequence) {
    if (sequence < lastAdmissionSequence) return false;
    lastAdmissionSequence = sequence;
    return token == null
        || Python.getInstance().getModule("pea_runtime").callAttr("pause_http_if_idle").toBoolean();
  }

  private static synchronized String startBackend(android.content.Context context, long sequence) {
    if (sequence < lastAdmissionSequence)
      throw new IllegalStateException("Superseded runtime startup");
    lastAdmissionSequence = sequence;
    if (token != null) {
      Python.getInstance().getModule("pea_runtime").callAttr("resume_http");
      return token;
    }
    EmbeddedRuntime.prepare(context);
    byte[] bytes = new byte[32];
    new java.security.SecureRandom().nextBytes(bytes);
    StringBuilder text = new StringBuilder(64);
    for (byte b : bytes) text.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
    String next = text.toString();
    Python.getInstance()
        .getModule("pea_runtime")
        .callAttr(
            "start",
            context.getFilesDir().getAbsolutePath(),
            context.getApplicationInfo().nativeLibraryDir,
            next,
            BuildConfig.RUNTIME_PORT);
    token = next;
    return token;
  }

  @Override
  public void onCreate() {
    super.onCreate();
    AndroidSystem.initialize(this);
    synchronized (LIFETIME) {
      liveService = this;
      retirementGeneration++;
      cancelRetirement();
    }
  }

  @Override
  public IBinder onBind(Intent intent) {
    synchronized (LIFETIME) {
      synchronized (STATE_LOCK) {
        control = newControl();
        return control;
      }
    }
  }

  @Override
  public boolean onUnbind(Intent intent) {
    synchronized (LIFETIME) {
      synchronized (STATE_LOCK) {
        // Invalidate the retired Binder, not timestamps from new leases.
        control = null;
        AndroidSystem.setNotesRecording(false);
        AndroidSystem.setActive(false);
      }
    }
    return false;
  }

  @Override
  public void onDestroy() {
    synchronized (LIFETIME) {
      if (liveService == this) {
        liveService = null;
        control = null;
        considerRetirement(
            ++retirementGeneration,
            RuntimeRetirementPolicy.INITIAL_GRACE_MS,
            RuntimeRetirementPolicy.FIRST_RETRY_MS);
      }
    }
    super.onDestroy();
  }
}
