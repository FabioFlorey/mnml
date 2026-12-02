"""Embedded yt-dlp adapter: no external Python interpreter, config or cookies."""
import json
import pathlib
import shlex
import ssl
import subprocess
import time
from shared import native
from unittest.mock import patch

def run(args, directory, seconds, output, check, ffmpeg):
    import yt_dlp
    from yt_dlp.utils import Popen
    deadline=time.monotonic()+seconds
    work=pathlib.Path(directory)
    def active(*_):
        if time.monotonic()>=deadline:
            raise ValueError("YouTube request timed out")
        check()
    ca=ssl.get_default_verify_paths().cafile
    if not ca or not pathlib.Path(ca).is_file():
        raise ValueError("Local TLS certificates unavailable")
    extras=["--paths","home:"+str(work),"--paths","temp:"+str(work),
            "--ffmpeg-location",ffmpeg,"--no-remote-components",
            "--downloader-args","ffmpeg_i:-tls_verify 1 -ca_file "+shlex.quote(ca)+" -protocol_whitelist https,tls,tcp,http,crypto"]
    argv=args[1:]
    separator=argv.index("--")
    parsed=yt_dlp.parse_options(argv[:separator]+extras+argv[separator:])
    options=dict(parsed.ydl_opts)
    metadata=bool(options.get("dump_single_json"))
    options.update(quiet=True,forcejson=False,dump_single_json=False,forceprint={},
                   progress_hooks=[active],postprocessor_hooks=[active],proxy="")
    class Quiet:
        def debug(self,*a):pass
        def info(self,*a):pass
        def warning(self,*a):pass
        def error(self,*a):pass
    options["logger"]=Quiet()
    def match(info, *, incomplete=False):
        active()
        if info.get("is_live") or info.get("live_status") in ("is_live","is_upcoming"):
            return "Live streams are not supported"
        if not incomplete and not 0 < (info.get("duration") or 0) <= 86400:
            return "Video duration unavailable"
        return None
    options["match_filter"]=match
    orig_wait=Popen.wait
    orig_communicate=Popen.communicate
    orig_init=Popen.__init__
    def abort(proc):
        if proc.poll() is None:
            subprocess.Popen.kill(proc)
            orig_wait(proc)
    def bounded_wait(proc,timeout=None):
        end=deadline if timeout is None else min(deadline,time.monotonic()+timeout)
        while True:
            if proc.poll() is not None:return proc.returncode
            try:active()
            except BaseException:abort(proc);raise
            remaining=end-time.monotonic()
            if remaining<=0:raise subprocess.TimeoutExpired(proc.args,timeout)
            try:return orig_wait(proc,timeout=min(.1,remaining))
            except subprocess.TimeoutExpired:pass
    def bounded_communicate(proc,input=None,timeout=None):
        end=deadline if timeout is None else min(deadline,time.monotonic()+timeout)
        while True:
            try:active()
            except BaseException:abort(proc);raise
            remaining=end-time.monotonic()
            if remaining<=0:raise subprocess.TimeoutExpired(proc.args,timeout)
            try:return orig_communicate(proc,input=input,timeout=min(.1,remaining))
            except subprocess.TimeoutExpired:input=None
    def quiet_init(proc,args,*a,**kw):
        active()
        kw.setdefault("stdout",subprocess.DEVNULL)
        kw.setdefault("stderr",subprocess.DEVNULL)
        return native.guarded_spawn(lambda argv,*rest,**options:orig_init(proc,argv,*rest,**options),args,*a,**kw)
    class BoundedDL(yt_dlp.YoutubeDL):
        def urlopen(self,request):
            active()
            result=super().urlopen(request)
            try:active()
            except BaseException:result.close();raise
            return result
    # yt-dlp is called only under youtube.LOCK. Its own subprocess subclass
    # is patched temporarily; other media jobs use normal subprocess.Popen.
    try:
        with patch.object(Popen,"wait",bounded_wait),patch.object(Popen,"communicate",bounded_communicate),patch.object(Popen,"__init__",quiet_init):
            with BoundedDL(options) as ydl:
                info=ydl.extract_info(parsed.urls[0],download=not metadata)
                active()
                if not info:raise ValueError("YouTube video unavailable")
                if metadata:
                    raw=json.dumps(ydl.sanitize_info(info),ensure_ascii=False).encode()
                    if len(raw)>4*1024*1024:raise ValueError("YouTube metadata too large")
                    output.write_bytes(raw)
                else:output.write_bytes(b"")
    except (yt_dlp.utils.DownloadError,subprocess.SubprocessError,OSError) as exc:
        active()
        raise ValueError("YouTube import unavailable (video restricted or downloader failed)") from None
