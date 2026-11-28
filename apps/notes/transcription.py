"""On-demand, local CPU transcription of a saved audio attachment."""
import os
import pathlib
import select
import struct
import subprocess
import tempfile
import threading
import time
import wave
from shared import native

HOME = pathlib.Path.home() / "apps" / "whisper-local"
CLI = HOME / "build/bin/whisper-cli"
LOCK = threading.Lock()
FILTER = "highpass=f=80,afftdn=nr=8:nf=-45:tn=1,dynaudnorm=f=250:g=5:m=4,alimiter=limit=0.9:level=0"
MAX_SECONDS = 600
PCM_FRAME = 64000
BATCH_FRAME = 256000
FINAL = 1 << 31

def model_paths():
    if os.environ.get("PEA_NATIVE_DIR"):
        # Importing this package extracts its offline assets on first transcription.
        import models
        directory = pathlib.Path(models.__file__).parent
    else:
        directory = HOME / "models"
    return directory / ("small-q5_1.bin" if os.environ.get("PEA_NATIVE_DIR") else "base-q5_1.bin"), directory / "vad.bin"

def executable():
    return native.executable("whisper-cli") if os.environ.get("PEA_NATIVE_DIR") else str(CLI) if CLI.is_file() else native.executable("whisper-cli")

def available():
    model, vad = model_paths()
    return bool(native.executable("ffmpeg") and executable() and model.is_file() and vad.is_file())

def check_cancel(cancel):
    if cancel is not None and cancel.is_set():
        raise ValueError("Recording permanently deleted")

def run(args, timeout, cwd, cancel=None, check_active=None):
    check_cancel(cancel)
    if check_active:check_active()
    try:
        with subprocess.Popen([str(a) for a in native.command(args)], cwd=cwd, stdin=subprocess.DEVNULL,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as proc:
            deadline=time.monotonic()+timeout
            try:
                while True:
                    check_cancel(cancel)
                    if check_active:check_active()
                    remaining=deadline-time.monotonic()
                    if remaining<=0:raise ValueError("Transcription timed out")
                    try:
                        code=proc.wait(timeout=min(0.2,remaining))
                        if code:raise ValueError("Local audio processing failed")
                        check_cancel(cancel)
                        return
                    except subprocess.TimeoutExpired:pass
            finally:
                if proc.poll() is None:
                    proc.kill()
                    proc.wait()
    except OSError:
        raise ValueError("Local audio processing failed") from None

def start_worker(exe, model, vad, batch=False):
    """The same native engine and wire protocol for live and saved audio."""
    args=[exe,"--pea-live",str(model),str(vad)]
    if batch:args.append("--batch")
    proc=subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL,bufsize=0)
    try:
        os.set_blocking(proc.stdin.fileno(),False)
        os.set_blocking(proc.stdout.fileno(),False)
        return proc
    except BaseException:
        stop_worker(proc)
        raise

def stop_worker(proc):
    try:
        if proc.poll() is None:proc.kill()
    finally:
        proc.wait()
        proc.stdin.close()
        proc.stdout.close()

def exchange(proc, raw, final, check_active, timeout=90):
    """Bound each inference and check cancellation even while pipes block."""
    deadline=time.monotonic()+timeout
    def check():
        check_active()
        if time.monotonic()>deadline:raise ValueError("Transcription timed out")
    def read_exact(n):
        data=bytearray()
        while len(data)<n:
            check()
            fd=proc.stdout.fileno()
            if not select.select([fd],[],[],.1)[0]:continue
            try:chunk=os.read(fd,n-len(data))
            except BlockingIOError:continue
            if not chunk:raise ValueError("Local Whisper stopped")
            data.extend(chunk)
        return bytes(data)
    try:
        data=memoryview(struct.pack("<I",len(raw)|(FINAL if final else 0))+raw)
        fd=proc.stdin.fileno()
        while data:
            check()
            if not select.select([],[fd],[],.1)[1]:continue
            try:n=os.write(fd,data)
            except BlockingIOError:continue
            if not n:raise ValueError("Local Whisper stopped")
            data=data[n:]
        n=struct.unpack("<I",read_exact(4))[0]
        if n>32768:raise ValueError("Transcript exceeds window limit")
        result=read_exact(n).decode("utf-8",errors="replace")
        check()
        return result
    except OSError:
        raise ValueError("Local Whisper processing failed") from None

def transcribe_frames(frames,exe,model,vad,check):
    """One bounded worker for the entire recording, with a final tail flush."""
    proc=start_worker(exe,model,vad,batch=True)
    pieces=[]
    try:
        # One-frame lookahead lets a short recording use a single final
        # inference, while long recordings remain bounded in memory.
        it=iter(frames)
        pcm=next(it,None)
        if pcm is None:return ""
        for following in it:
            check()
            if not pcm or len(pcm)%2:raise ValueError("Invalid decoded audio")
            pieces.append(exchange(proc,pcm,False,check))
            pcm=following
        if not pcm or len(pcm)%2:raise ValueError("Invalid decoded audio")
        pieces.append(exchange(proc,pcm,True,check))
        check()
        return "".join(pieces).strip()
    finally:
        stop_worker(proc)

def transcribe_pcm(wav,exe,model,vad,check):
    return transcribe_frames(iter(lambda:wav.readframes(BATCH_FRAME//2),b""),exe,model,vad,check)

def decoded_frames(source,check):
    """Decode compressed audio in bounded PCM buffers, not a huge WAV file."""
    args=["ffmpeg","-nostdin","-hide_banner","-loglevel","error",
          "-protocol_whitelist","file,pipe","-f","matroska","-i",source,
          "-map","0:a:0","-vn","-sn","-dn","-threads","2","-filter_threads","2",
          "-af","highpass=f=80","-ar","16000","-ac","1","-c:a","pcm_s16le","-map_metadata","-1","-f","wav","pipe:1"]
    proc=subprocess.Popen([str(a) for a in native.command(args)],stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,bufsize=0)
    try:
        fd=proc.stdout.fileno()
        os.set_blocking(fd,False)
        def read(n,allow_eof=False):
            data=bytearray()
            deadline=time.monotonic()+30
            while len(data)<n:
                check()
                if time.monotonic()>deadline:raise ValueError("Audio decoding stopped responding")
                if not select.select([fd],[],[],.1)[0]:continue
                try:part=os.read(fd,n-len(data))
                except BlockingIOError:continue
                if not part:
                    if allow_eof:break
                    raise ValueError("Incomplete decoded audio")
                data.extend(part)
                deadline=time.monotonic()+30
            return bytes(data)
        # FFmpeg's bundled WAV muxer can write an unknown-length RIFF stream
        # to a pipe. Skip its small format/metadata header; do not materialize
        # the expanded PCM recording on disk.
        header=read(12)
        if header[:4]!=b"RIFF" or header[8:]!=b"WAVE":raise ValueError("Invalid decoded WAV")
        fmt=False;metadata=12
        while True:
            kind,size=struct.unpack("<4sI",read(8))
            metadata+=8
            if kind==b"data":
                if not fmt:raise ValueError("Missing PCM format")
                break
            if size>65536-metadata:raise ValueError("Oversized WAV header")
            payload=read(size+(size&1));metadata+=len(payload)
            if kind==b"fmt ":
                if size<16 or struct.unpack("<HHI",payload[:8])!=(1,1,16000) or struct.unpack("<H",payload[14:16])[0]!=16:
                    raise ValueError("Unexpected decoded PCM format")
                fmt=True
        while True:
            data=read(BATCH_FRAME,allow_eof=True)
            if not data:break
            yield data
            if len(data)<BATCH_FRAME:break
        try:code=proc.wait(timeout=5)
        except subprocess.TimeoutExpired:raise ValueError("Audio decoder did not finish") from None
        if code:raise ValueError("Local audio decoding failed")
    finally:
        if proc.poll() is None:proc.kill()
        proc.wait()
        proc.stdout.close()

def transcribe(raw,cancel=None,check_active=None):
    def check():
        check_cancel(cancel)
        if check_active:check_active()
    check()
    if not ((isinstance(raw,bytes) and raw) or (isinstance(raw,pathlib.Path) and raw.is_file() and raw.stat().st_size)):
        raise ValueError("Invalid audio")
    if not LOCK.acquire(blocking=False):raise ValueError("Another recording is being transcribed")
    try:
        if not available():raise ValueError("Local transcription model is unavailable")
        check()
        with tempfile.TemporaryDirectory(prefix="notes-stt-") as d:
            work=pathlib.Path(d)
            src=work/"voice.webm" if isinstance(raw,bytes) else raw
            if isinstance(raw,bytes):src.write_bytes(raw)
            model,vad=model_paths()
            exe=executable()
            if os.environ.get("PEA_NATIVE_DIR"):
                # The generator must be closed immediately when inference fails.
                from contextlib import closing
                with closing(decoded_frames(src,check)) as frames:
                    return transcribe_frames(frames,exe,model,vad,check)
            # Old standalone CLI compatibility; the installed Android app uses
            # the streaming path above.
            wav,output=work/"voice.wav",work/"result"
            run(["ffmpeg","-nostdin","-hide_banner","-loglevel","error",
                 "-protocol_whitelist","file,pipe","-f","matroska","-i",src,
                 "-map","0:a:0","-vn","-sn","-dn","-threads","2","-filter_threads","2","-af",FILTER,
                 "-ar","16000","-ac","1","-c:a","pcm_s16le",wav],3600,work,cancel,check)
            with wave.open(str(wav),"rb") as w:frames=w.getnframes()
            if not frames:return ""
            run([exe,"-m",model,"-f",wav,"-l","auto","-t","4",
                 "-ng","-nt","-np","-otxt","-of",output,"--vad",
                 "-vm",vad,"--vad-speech-pad-ms","200","--vad-min-silence-duration-ms","300",
                 "-bs","1","-bo","1","-nf","-ac",str(min(1500,max(256,(frames+319)//320+64)))],
                86400,work,cancel,check)
            check()
            result=output.with_suffix(".txt")
            return result.read_text(encoding="utf-8").strip() if result.exists() else ""
    finally:
        LOCK.release()
