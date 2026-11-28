"""Resolve bundled native tools on Android, normal PATH tools elsewhere."""
import os
import pathlib
import shutil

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
