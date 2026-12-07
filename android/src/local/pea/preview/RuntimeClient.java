package local.pea.preview;

import android.content.*;
import android.os.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * One runtime lease. Deadlines bound the caller's wait, not Binder's execution; admitted calls
 * retain their binding until they actually return. Separate zero-queue lanes prevent slow jobs from
 * starving UI control.
 */
final class RuntimeClient implements AutoCloseable {
  // Monotonic across Activity recreation and, on the same boot, process restart.
  private static final java.util.concurrent.atomic.AtomicLong sequence =
      new java.util.concurrent.atomic.AtomicLong();

  static long nextStateSequence() {
    return sequence.updateAndGet(
        previous -> Math.max(previous + 1, SystemClock.elapsedRealtimeNanos()));
  }

  private static ThreadPoolExecutor lane(int maximum, String name) {
    return new ThreadPoolExecutor(
        0,
        maximum,
        30,
        TimeUnit.SECONDS,
        new SynchronousQueue<>(),
        task -> new Thread(task, name),
        new ThreadPoolExecutor.AbortPolicy());
  }

  private static final ThreadPoolExecutor CONTROL = lane(4, "mnml-runtime-control"),
      SCHEDULER = lane(2, "mnml-runtime-scheduler"),
      JOBS = lane(2, "mnml-runtime-job");
  private static final long CONTROL_MS = 20000, SCHEDULER_MS = 15000, JOB_MS = 9 * 60 * 1000;
  private final Context app;
  private final CountDownLatch ready = new CountDownLatch(1);
  private volatile IBinder binder;
  private volatile boolean closed;
  private boolean bound;
  private int outstanding;
  private final java.util.function.Consumer<RuntimeClient> disconnected;

  private void lost() {
    binder = null;
    ready.countDown();
    if (!closed && disconnected != null) disconnected.accept(this);
  }

  private final ServiceConnection connection =
      new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
          if (!closed) binder = service;
          ready.countDown();
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
          lost();
        }

        @Override
        public void onBindingDied(ComponentName name) {
          lost();
        }

        @Override
        public void onNullBinding(ComponentName name) {
          lost();
        }
      };

  RuntimeClient(Context context) {
    this(context, null);
  }

  RuntimeClient(Context context, java.util.function.Consumer<RuntimeClient> disconnected) {
    app = context.getApplicationContext();
    this.disconnected = disconnected;
    bound =
        app.bindService(
            new Intent(app, RuntimeService.class), connection, Context.BIND_AUTO_CREATE);
    if (!bound) ready.countDown();
  }

  private String call(int code, boolean active, boolean recording, long id, String key)
      throws Exception {
    return transact(
        code,
        data -> {
          if (code == RuntimeService.START || code == RuntimeService.DRAIN) data.writeLong(id);
          if (code == RuntimeService.STATE) {
            data.writeLong(id);
            data.writeInt(active ? 1 : 0);
            data.writeInt(recording ? 1 : 0);
          }
          if (code == RuntimeService.STREAM) {
            data.writeLong(id);
            data.writeString(key);
          }
        },
        CONTROL_MS,
        CONTROL_MS,
        CONTROL);
  }

  static final class ConnectionUnavailable extends Exception {
    ConnectionUnavailable(String message) {
      super(message);
    }
  }

  static final class DeadlineExceeded extends Exception {
    DeadlineExceeded(String message) {
      super(message);
    }
  }

  private synchronized void reserve() throws ConnectionUnavailable {
    if (closed || binder == null || !binder.isBinderAlive())
      throw new ConnectionUnavailable("Runtime disconnected");
    outstanding++;
  }

  private synchronized void finished() {
    outstanding--;
    if (closed && outstanding == 0) unbind();
  }

  private String transact(
      int code,
      java.util.function.Consumer<Parcel> payload,
      long connectMs,
      long totalMs,
      Executor executor)
      throws Exception {
    final long deadline = SystemClock.elapsedRealtime() + totalMs;
    if (!ready.await(Math.min(connectMs, totalMs), TimeUnit.MILLISECONDS))
      throw new ConnectionUnavailable("Runtime connection timeout");
    final IBinder service = binder;
    if (service == null) throw new ConnectionUnavailable("Runtime disconnected");
    reserve();
    CompletableFuture<String> result = new CompletableFuture<>();
    AtomicBoolean abandoned = new AtomicBoolean();
    try {
      executor.execute(
          () -> {
            try {
              // Do not start a queued/superseded call. Once admitted,
              // never interrupt Binder or pretend a write was rolled back.
              if (abandoned.get()
                  || closed
                  || binder != service
                  || SystemClock.elapsedRealtime() >= deadline)
                throw new ConnectionUnavailable("Runtime call expired before dispatch");
              Parcel data = Parcel.obtain(), reply = Parcel.obtain();
              try {
                data.writeInterfaceToken(RuntimeService.DESCRIPTOR);
                payload.accept(data);
                if (!service.transact(code, data, reply, 0))
                  throw new RemoteException("Unsupported runtime request");
                reply.readException();
                result.complete(reply.readString());
              } finally {
                data.recycle();
                reply.recycle();
              }
            } catch (Throwable failure) {
              result.completeExceptionally(failure);
            } finally {
              finished();
            }
          });
    } catch (RejectedExecutionException full) {
      finished();
      throw new ConnectionUnavailable("Runtime control capacity exhausted");
    }
    try {
      return result.get(
          Math.max(0, deadline - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS);
    } catch (TimeoutException timeout) {
      abandoned.set(true);
      throw new DeadlineExceeded("Runtime operation deadline exceeded");
    } catch (InterruptedException interrupted) {
      abandoned.set(true);
      throw interrupted;
    } catch (ExecutionException wrapped) {
      Throwable failure = wrapped.getCause();
      if (failure instanceof Exception) throw (Exception) failure;
      if (failure instanceof Error) throw (Error) failure;
      throw new IllegalStateException("Runtime operation failed");
    }
  }

  String start(boolean active, boolean recording) throws Exception {
    return startAt(nextStateSequence(), active, recording);
  }

  String startAt(long sequence, boolean active, boolean recording) throws Exception {
    stateAt(sequence, active, recording);
    String token = call(RuntimeService.START, false, false, sequence, null);
    if (token == null || !token.matches("[a-f0-9]{64}"))
      throw new IllegalStateException("Invalid session");
    return token;
  }

  void state(boolean active, boolean recording) throws Exception {
    stateAt(nextStateSequence(), active, recording);
  }

  void stateAt(long sequence, boolean active, boolean recording) throws Exception {
    call(RuntimeService.STATE, active, recording, sequence, null);
  }

  boolean drain(long sequence) throws Exception {
    return "idle".equals(call(RuntimeService.DRAIN, false, false, sequence, null));
  }

  void restore() throws Exception {
    transact(RuntimeService.RESTORE, data -> {}, 4000, SCHEDULER_MS, SCHEDULER);
  }

  void reminders() throws Exception {
    transact(RuntimeService.REMINDERS, data -> {}, 4000, SCHEDULER_MS, SCHEDULER);
  }

  void alerts() throws Exception {
    transact(RuntimeService.RSS_ALERTS, data -> {}, 4000, SCHEDULER_MS, SCHEDULER);
  }

  void alarm(boolean restore) throws Exception {
    transact(
        RuntimeService.ALARM,
        data -> data.writeInt(restore ? 1 : 0),
        4000,
        SCHEDULER_MS,
        SCHEDULER);
  }

  void notificationAction(String note, String block, String operation, long sent) throws Exception {
    notificationAction(note, block, operation, sent, SCHEDULER_MS);
  }

  // Same typed call with a shorter deadline for physical contention tests.
  void notificationAction(String note, String block, String operation, long sent, long totalMs)
      throws Exception {
    transact(
        RuntimeService.ACTION,
        data -> {
          data.writeString(note);
          data.writeString(block);
          data.writeString(operation);
          data.writeLong(sent);
        },
        4000,
        totalMs,
        SCHEDULER);
  }

  boolean refresh(RssJob.Run run) throws Exception {
    AtomicBoolean expired = new AtomicBoolean();
    Binder cancellation =
        new Binder() {
          @Override
          protected boolean onTransact(int code, Parcel data, Parcel reply, int flags)
              throws RemoteException {
            if (code != IBinder.FIRST_CALL_TRANSACTION)
              return super.onTransact(code, data, reply, flags);
            if (Binder.getCallingUid() != android.os.Process.myUid())
              throw new SecurityException("Private job control");
            data.enforceInterface(RuntimeService.CANCEL_DESCRIPTOR);
            if (data.dataAvail() != 0)
              throw new IllegalArgumentException("Invalid cancellation query");
            reply.writeNoException();
            reply.writeInt(run.isCancelled() || expired.get() ? 1 : 0);
            return true;
          }
        };
    try {
      return "retry"
          .equals(
              transact(
                  RuntimeService.REFRESH,
                  data -> data.writeStrongBinder(cancellation),
                  CONTROL_MS,
                  JOB_MS,
                  JOBS));
    } catch (DeadlineExceeded | InterruptedException timeout) {
      expired.set(true);
      throw timeout;
    }
  }

  String stream(long id, String key) throws Exception {
    return call(RuntimeService.STREAM, false, false, id, key);
  }

  void laptopStart(String session, String address, int prefix, IBinder gate) throws Exception {
    transact(
        RuntimeService.LAPTOP_START,
        data -> {
          data.writeString(session);
          data.writeString(address);
          data.writeInt(prefix);
          data.writeStrongBinder(gate);
        },
        CONTROL_MS,
        CONTROL_MS,
        CONTROL);
  }

  String laptopStatus(String session) throws Exception {
    return transact(
        RuntimeService.LAPTOP_STATUS,
        data -> data.writeString(session),
        CONTROL_MS,
        CONTROL_MS,
        CONTROL);
  }

  void laptopApprove(String session, String challenge, String digits) throws Exception {
    transact(
        RuntimeService.LAPTOP_APPROVE,
        data -> {
          data.writeString(session);
          data.writeString(challenge);
          data.writeString(digits);
        },
        CONTROL_MS,
        CONTROL_MS,
        CONTROL);
  }

  void laptopStop(String session) throws Exception {
    transact(
        RuntimeService.LAPTOP_STOP,
        data -> data.writeString(session),
        CONTROL_MS,
        CONTROL_MS,
        CONTROL);
  }

  long recordingEpochForTest() throws Exception {
    return Long.parseLong(call(RuntimeService.DIAGNOSTIC, false, false, 0, null).split(":")[1]);
  }

  int pidForTest() throws Exception {
    return Integer.parseInt(call(RuntimeService.DIAGNOSTIC, false, false, 0, null).split(":")[0]);
  }

  String loadedBackendsForTest() throws Exception {
    return call(RuntimeService.DIAGNOSTIC, false, false, 0, null).split(":")[4];
  }

  int nativeWorkerPidForTest() throws Exception {
    return Integer.parseInt(call(RuntimeService.DIAGNOSTIC, false, false, 0, null).split(":")[2]);
  }

  boolean nativeWorkerBusyForTest() throws Exception {
    return "busy".equals(call(RuntimeService.DIAGNOSTIC, false, false, 0, null).split(":")[3]);
  }

  private void unbind() {
    if (bound) {
      bound = false;
      try {
        app.unbindService(connection);
      } catch (IllegalArgumentException ignored) {
      }
    }
  }

  @Override
  public synchronized void close() {
    if (closed) return;
    closed = true;
    binder = null;
    ready.countDown();
    // Keep OS-level protection for admitted work, even if its caller
    // has already received a timeout and abandoned the result.
    if (outstanding == 0) unbind();
  }
}
