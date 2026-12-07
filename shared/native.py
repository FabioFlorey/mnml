"""Resolve bundled native tools on Android, normal PATH tools elsewhere."""
import os
import pathlib
import shutil
import subprocess
import threading
import signal
import time

_NAMES = {"ffmpeg": "libpea_ffmpeg.so", "ffprobe": "libpea_ffprobe.so",
          "whisper-cli": "libpea_whisper.so", "raw": "libpea_raw.so", "qjs": "libpea_qjs.so"}

def executable(name):
    """Resolve name to an executable bundled Android engine, or a PATH executable on a host; return None if absent."""
    directory = os.environ.get("PEA_NATIVE_DIR")
    if directory and name in _NAMES:
        path = pathlib.Path(directory) / _NAMES[name]
        return str(path) if path.is_file() and os.access(path, os.X_OK) else None
    return shutil.which(name)

def command(args):
    """Copy the argument vector and resolve its known native engine; raise OSError if the bundled engine is missing."""
    args = list(args)
    if os.environ.get("PEA_NATIVE_DIR") and str(args[0]) in _NAMES:
        resolved = executable(str(args[0]))
        if resolved is None:
            raise OSError("Native media engine unavailable")
        args[0] = resolved
    return args

# Linux parent-death signals belong to the spawning *thread*. Keep a single
# launcher thread for the entire embedded runtime lifetime. The exec trampoline
# preserves Popen.pid, normal cancellation, stdin/stdout and process groups.
_launch_lock = threading.Lock()
_launcher = None


def guarded_spawn(factory, args, *remaining, **kwargs):
    """Launch a subprocess through the optional isolated-runtime guard.

    Args:
        factory: Process constructor, normally subprocess.Popen.
        args: Nonempty executable argument vector.
        *remaining: Additional positional process-constructor arguments.
        **kwargs: Process-constructor keyword arguments.

    Returns:
        The process object returned by factory.

    Raises:
        ValueError: If a guarded command uses an unsupported shell or engine.
        OSError: If a required executable or guard is unavailable.

    Side effects:
        Lazily starts the single long-lived native launcher thread and spawns
        a worker holding the runtime guard lock. The caller owns process cleanup.

    References:
        android/native-src/worker_guard.c; docs/ARCHITECTURE.md.
    """
    lock = os.environ.get("PEA_NATIVE_GUARD_LOCK")
    if not lock:
        return factory(args, *remaining, **kwargs)
    directory = pathlib.Path(os.environ["PEA_NATIVE_DIR"])
    if not isinstance(args, (list, tuple)) or not args or kwargs.get("shell") or kwargs.get("executable"):
        raise ValueError("Unsupported native worker invocation")
    args = [os.fsdecode(a) for a in command(args)]
    tool = pathlib.Path(args[0])
    if tool.parent != directory or tool.name not in _NAMES.values():
        raise ValueError("Unrecognized native worker")
    guard = directory / "libpea_guard.so"
    if not guard.is_file() or not os.access(guard, os.X_OK):
        raise OSError("Native worker guard unavailable")
    global _launcher
    with _launch_lock:
        if _launcher is None:
            from concurrent.futures import ThreadPoolExecutor
            _launcher = ThreadPoolExecutor(max_workers=1, thread_name_prefix="pea-native-launch")
        launcher = _launcher
    # No preexec_fn in this multithreaded interpreter. The tiny native
    # executable arms its parent-death signal before executing the engine.
    return launcher.submit(factory, [str(guard), str(os.getpid()), lock, *args], *remaining, **kwargs).result()


def popen(args, *remaining, **kwargs):
    """Spawn a resolved native command using the runtime guard when enabled; return the caller-owned Popen object."""
    return guarded_spawn(subprocess.Popen, command(args), *remaining, **kwargs)


def run(args, *, timeout, cwd=None, stdout=subprocess.DEVNULL, check_active=None):
    """Run a native command to completion with a bounded lifetime.

    Args:
        args: Executable argument vector.
        timeout: Maximum elapsed seconds, measured monotonically.
        cwd: Optional worker directory.
        stdout: Subprocess output target; discarded by default.
        check_active: Optional cancellation callback that may raise.

    Returns:
        Captured stdout when the output target is a pipe, otherwise None.

    Raises:
        subprocess.TimeoutExpired: If the deadline expires.
        subprocess.CalledProcessError: If the engine exits unsuccessfully.

    Side effects:
        Starts a separate process group; kills and reaps it on cancellation or
        failure while still running.
    """
    if check_active:
        check_active()
    deadline = time.monotonic() + timeout
    with popen(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=stdout,
                          stderr=subprocess.DEVNULL, start_new_session=True) as proc:
        try:
            while True:
                if check_active:
                    check_active()
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise subprocess.TimeoutExpired(args, timeout)
                try:
                    output, _ = proc.communicate(timeout=min(.1, remaining) if check_active else remaining)
                    break
                except subprocess.TimeoutExpired:
                    continue
            if proc.returncode:
                raise subprocess.CalledProcessError(proc.returncode, args)
            if check_active:
                check_active()
            return output
        finally:
            if proc.poll() is None:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                proc.wait()
