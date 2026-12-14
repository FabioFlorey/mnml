"""Exercise the actual ARM64 live worker on an adb-connected Pixel.

Uses only the pinned Whisper source distribution's public speech fixture,
bundled models, and generated silence. No APK or user data is accessed.
Run after android/build-native.sh whisper, with a single authorized device.
"""
import os
from pathlib import Path
import select
import struct
import subprocess as sp
import time
import wave

ROOT = Path(__file__).resolve().parents[2]


def main():
    """Verify the bundled speech model and live worker on an authorized device."""
    remote = sp.check_output(["adb", "shell", "mktemp", "-d", "/data/local/tmp/pea-live.XXXXXX"], text=True).strip()
    if not remote.startswith("/data/local/tmp/pea-live."):
        raise RuntimeError("Unexpected device test directory")
    proc = None
    try:
        for path in (
            "android/native-libs/arm64-v8a/libpea_whisper.so",
            "android/native-models/small-q8_0.bin",
            "android/native-models/vad.bin",
        ):
            sp.run(["adb", "push", str(ROOT / path), remote + "/" + Path(path).name], check=True)
        executable = remote + "/libpea_whisper.so"
        sp.run(["adb", "shell", "chmod", "700", executable], check=True)
        with wave.open(str(ROOT / "android/build/native/whisper-1.9.6/samples/jfk.wav"), "rb") as wav:
            assert (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) == (16000, 1, 2)
            pcm = wav.readframes(wav.getnframes())
        proc = sp.Popen(
            ["adb", "shell", "-T", executable, "--pea-live", remote + "/small-q8_0.bin", remote + "/vad.bin"],
            stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE,
        )

        def exact(n):
            data = bytearray()
            deadline = time.monotonic() + 30
            while len(data) < n:
                if not select.select([proc.stdout], [], [], max(0, deadline - time.monotonic()))[0]:
                    raise TimeoutError("Native live worker response")
                chunk = os.read(proc.stdout.fileno(), n - len(data))
                if not chunk:
                    raise RuntimeError("Native live worker stopped")
                data.extend(chunk)
            return bytes(data)

        def send(data, final=False):
            start = time.monotonic()
            proc.stdin.write(struct.pack("<I", len(data) | ((1 << 31) if final else 0)) + data)
            proc.stdin.flush()
            size = struct.unpack("<I", exact(4))[0]
            assert size <= 32768
            result = exact(size).decode("utf-8")
            print(f"{time.monotonic() - start:.2f}s: {result!r}", flush=True)
            return result

        assert send(bytes(64000)) == "", "Silence generated text"
        parts = [send(pcm[i:i + 64000]) for i in range(0, len(pcm), 64000)]
        parts.append(send(b"", final=True))
        transcript = "".join(parts).lower()
        assert "ask" in transcript and transcript.count("country") >= 2, transcript
        proc.stdin.close()
        assert proc.wait(timeout=10) == 0
        print("PASS: native protocol, silence, speech, repeated content and finalization")
    finally:
        if proc and proc.poll() is None:
            proc.kill()
            proc.wait()
        sp.run(["adb", "shell", "rm", "-rf", remote], check=True)


if __name__ == "__main__":
    main()
