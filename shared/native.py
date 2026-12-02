"""Resolve bundled native tools on Android, normal PATH tools elsewhere."""
import os
import pathlib
import shutil
import subprocess
import threading

_NAMES = {"ffmpeg": "libpea_ffmpeg.so", "ffprobe": "libpea_ffprobe.so",
          "whisper-cli": "libpea_whisper.so", "raw": "libpea_raw.so", "qjs": "libpea_qjs.so"}

def executable(name):
    directory = os.environ.get("PEA_NATIVE_DIR")
    if directory and name in _NAMES:
        path = pathlib.Path(directory) / _NAMES[name]
        return str(path) if path.is_file() and os.access(path, os.X_OK) else None
    return shutil.which(name)

def command(args):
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
    return guarded_spawn(subprocess.Popen, command(args), *remaining, **kwargs)
