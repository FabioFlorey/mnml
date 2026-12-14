"""One foreground-only, in-memory PCM transcription session."""
import base64
import binascii
import os
import secrets
import subprocess
import threading
import time
from . import transcription

CHUNK = transcription.PCM_FRAME
CANCELLED = {}
CANCEL_TTL = 120
GUARD = threading.Lock()
SESSION = None

def foreground():
    if not os.environ.get("PEA_NATIVE_DIR"):
        return False
    from java import jclass
    return int(jclass("local.pea.preview.AndroidSystem").notesRecordingEpoch())

class Session:
    def __init__(self, token, process, epoch):
        self.token, self.process, self.epoch = token, process, epoch
        self.io = threading.Lock()
        self.closed = threading.Event()
        self.done = threading.Event()
        self.last = time.monotonic()
        self.busy = False

def close(s):
    global SESSION
    with GUARD:
        closing = s.closed.is_set()
        s.closed.set()
    if closing:
        s.done.wait()
        return
    try:
        try:
            s.process.kill()
        except OSError:
            pass
        with s.io:
            s.process.wait()
            s.process.stdin.close()
            s.process.stdout.close()
    finally:
        with GUARD:
            if SESSION is s:
                SESSION = None
                transcription.LOCK.release()
        s.done.set()

def active(s):
    return foreground() == s.epoch and bool(s.epoch)

def prune_cancelled():
    now = time.monotonic()
    for key in list(CANCELLED):
        if CANCELLED[key] <= now:
            del CANCELLED[key]

def watch(s):
    try:
        while not s.closed.wait(.25):
            if (not active(s) or s.process.poll() is not None
                    or time.monotonic()-s.last > (95 if s.busy else 30)):
                break
    finally:
        close(s)

def start(token, check_active=None, dictation=False):
    """Start an exclusive foreground worker, optionally using short dictation phrases."""
    global SESSION
    if not isinstance(token,str) or len(token)!=32 or any(ch not in "0123456789abcdef" for ch in token):
        raise ValueError("Invalid live session")
    epoch = foreground()
    if not epoch:
        raise ValueError("Live transcription requires the foreground Notes editor")
    with GUARD:
        prune_cancelled()
        if token in CANCELLED:
            raise ValueError("Live transcription cancelled")
        if SESSION is not None or not transcription.LOCK.acquire(blocking=False):
            raise ValueError("Another transcription is running")
    proc = None
    try:
        if check_active:check_active()
        # Extraction may be slow. Do not hold GUARD while extracting the model:
        # cancellation must be able to register before the worker exists.
        model, vad = transcription.model_paths()
        exe = transcription.executable()
        if not exe or not model.is_file() or not vad.is_file():
            raise ValueError("Local Whisper model unavailable")
        with GUARD:
            if token in CANCELLED or foreground() != epoch:
                raise ValueError("Live transcription cancelled")
            if check_active:check_active()
            proc = transcription.start_worker(exe,model,vad,dictation=True) if dictation else transcription.start_worker(exe,model,vad)
            s = Session(token,proc,epoch)
            SESSION = s
            threading.Thread(target=watch,args=(s,),daemon=True,name="pea-live-whisper").start()
    except BaseException:
        try:
            if proc is not None:
                proc.kill()
                proc.wait()
                proc.stdin.close()
                proc.stdout.close()
        finally:
            with GUARD:
                SESSION = None
                transcription.LOCK.release()
        raise
    return {"ok":True}

def lookup(token):
    with GUARD:
        s=SESSION
        if not s or not isinstance(token,str) or not secrets.compare_digest(s.token,token) or s.closed.is_set():
            raise ValueError("Live transcription session ended")
        return s

def cancel(token):
    if not isinstance(token,str) or len(token)!=32 or any(ch not in "0123456789abcdef" for ch in token):
        raise ValueError("Invalid live session")
    with GUARD:
        prune_cancelled()
        # Remember a cancellation which arrives before its start request.
        if len(CANCELLED) >= 1024:
            CANCELLED.pop(next(iter(CANCELLED)))
        CANCELLED[token] = time.monotonic() + CANCEL_TTL
        s = SESSION if SESSION and secrets.compare_digest(SESSION.token,token) else None
    if s is not None:close(s)
    return {"ok":True}

def push(token, encoded, check_active=None, final=False):
    if not isinstance(encoded,str) or len(encoded)>CHUNK*4//3+8:
        raise ValueError("Invalid PCM window")
    try:
        raw=base64.b64decode(encoded,validate=True)
    except (ValueError,binascii.Error):
        raise ValueError("Invalid PCM window") from None
    if len(raw)>CHUNK or len(raw)%2 or (not raw and not final):
        raise ValueError("Invalid PCM window")
    s=lookup(token)
    if not s.io.acquire(blocking=False):
        raise ValueError("Live window already processing")
    failed=True
    try:
        s.busy=True
        s.last=time.monotonic()
        def check():
            if s.closed.is_set() or not active(s):raise ValueError("Live transcription cancelled")
            if check_active:check_active()
        result=transcription.exchange(s.process,raw,final,check)
        failed=False
        return {"text":result}
    except (OSError,ValueError) as e:
        if isinstance(e,ValueError):raise
        raise ValueError("Local Whisper processing failed") from None
    finally:
        s.last=time.monotonic()
        s.busy=False
        s.io.release()
        if failed or final:close(s)

def action(name, data, check_active=None):
    """Validate and route local speech protocol requests, including the dictation mode."""
    token=data.get("token")
    if name=="live_start" and set(data)=={"token"}:return start(token,check_active)
    if name=="live_start" and set(data)=={"token","dictation"} and data["dictation"] is True:return start(token,check_active,dictation=True)
    if name=="live_cancel" and set(data)=={"token"}:return cancel(token)
    if name=="live_push" and set(data)=={"token","pcm"}:return push(token,data["pcm"],check_active)
    if name=="live_finish" and set(data)=={"token"}:return push(token,"",check_active,final=True)
    raise ValueError("Invalid live transcription request")
