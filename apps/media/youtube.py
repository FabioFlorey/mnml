"""Opt-in public YouTube media imports. No cookies, config, playlists or persistent cache."""
import json
import math
import os
from shared import native
import pathlib
import re
import shutil
import subprocess
import tempfile
import threading
from . import process
from urllib.parse import urlsplit, parse_qs

LOCK = threading.Lock()
LIMIT = 128 * 1024 * 1024
ID = re.compile(r"[A-Za-z0-9_-]{11}\Z")
HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}


def video_id(url):
    if not isinstance(url, str) or len(url) > 2048:
        raise ValueError("Invalid media URL")
    u = urlsplit(url)
    if u.hostname not in HOSTS:
        return None
    if u.scheme not in ("http", "https") or u.username or u.password or u.port not in (None, 80, 443):
        raise ValueError("Invalid YouTube URL")
    pieces = u.path.strip("/").split("/")
    if u.hostname == "youtu.be" and len(pieces) == 1:
        key = pieces[0]
    elif u.path == "/watch":
        key = parse_qs(u.query).get("v", [""])[0]
    elif len(pieces) == 2 and pieces[0] in ("shorts", "live", "embed"):
        key = pieces[1]
    else:
        key = ""
    if not ID.fullmatch(key):
        raise ValueError("Use a single YouTube video URL, not a playlist")
    return key


def command(key):
    if not isinstance(key, str) or not ID.fullmatch(key):
        raise ValueError("Invalid YouTube video")
    embedded=bool(os.environ.get("PEA_NATIVE_DIR"))
    exe="yt-dlp" if embedded else shutil.which("yt-dlp")
    if not exe:
        raise ValueError("yt-dlp is not installed on this device")
    args = [exe, "--ignore-config", "--no-plugin-dirs", "--no-cookies",
            "--no-cookies-from-browser", "--no-cache-dir", "--no-playlist",
            "--socket-timeout", "15", "--retries", "1", "--fragment-retries", "1",
            "--no-progress", "--no-warnings"]
    if embedded:
        qjs=native.executable("qjs")
        if not qjs or not native.executable("ffmpeg"):raise ValueError("Local YouTube engines unavailable")
        args += ["--no-js-runtimes","--js-runtimes","quickjs:"+qjs]
    elif shutil.which("node"):
        args += ["--js-runtimes", "node"]
    return args, "https://www.youtube.com/watch?v="+key


def run(args, directory, seconds, output, limit=LIMIT, check_active=None):
    def check():
        if check_active:check_active()
        size=0
        for path in pathlib.Path(directory).iterdir():
            try:size+=path.stat().st_size
            except FileNotFoundError:continue  # yt-dlp renames its intermediate files.
        if size>limit:raise ValueError("YouTube download exceeds import size limit")
    try:
        if os.environ.get("PEA_NATIVE_DIR"):
            from . import youtube_embedded
            youtube_embedded.run(args,directory,seconds,output,check,native.executable("ffmpeg"))
        else:
            with output.open("wb") as file:
                process.run(args,cwd=directory,stdout=file,timeout=seconds,check_active=check)
    except subprocess.TimeoutExpired:
        raise ValueError("YouTube request timed out") from None
    except subprocess.CalledProcessError:
        raise ValueError("YouTube import unavailable (video restricted or yt-dlp failed)") from None


def info(key, check_active=None):
    if not LOCK.acquire(timeout=.8):
        raise ValueError("Another YouTube request is running")
    try:
        args, url = command(key)
        with tempfile.TemporaryDirectory(prefix="pea-youtube-") as directory:
            output = pathlib.Path(directory)/"info.json"
            run(args+["--skip-download", "--dump-single-json", "--", url], directory, 45, output, check_active=check_active)
            if output.stat().st_size > 4*1024*1024:
                raise ValueError("YouTube metadata too large")
            data = json.loads(output.read_bytes())
            duration = data.get("duration")
            if (data.get("id") != key or data.get("is_live") or type(duration) not in (int,float)
                    or not math.isfinite(duration) or not 0 < duration <= 86400):
                raise ValueError("Live or unavailable videos are not supported")
            return {"id":key,"duration":duration,"title":str(data.get("title","YouTube video"))[:160]}
    finally:
        LOCK.release()


def download(key, kind, start, end, limit=LIMIT, check_active=None, *, read_output=pathlib.Path.read_bytes):
    if type(limit) is not int or not 0 < limit <= LIMIT:
        raise ValueError("Invalid import limit")
    if kind not in ("audio", "video") or type(start) not in (float,int) or type(end) not in (float,int):
        raise ValueError("Invalid YouTube clip")
    if not math.isfinite(start) or not math.isfinite(end) or not 0 <= start < end <= 86400 or end-start < .05:
        raise ValueError("Choose a valid clip interval (at least 0.05 seconds)")
    if not LOCK.acquire(timeout=.8):
        raise ValueError("Another YouTube request is running")
    try:
        from apps.media import backend
        args, url = command(key)
        fmt = ("ba[ext=m4a]/ba/b" if kind == "audio" else
               "bv*[ext=mp4][vcodec^=avc1][height<=720]+ba[ext=m4a]/b[ext=mp4][height<=720]/bv*[height<=720]+ba/b[height<=720]")
        with tempfile.TemporaryDirectory(prefix="pea-youtube-") as directory:
            work = pathlib.Path(directory)
            run(args+["-f",fmt,"--max-filesize",str(limit),"--download-sections",f"*{start:.3f}-{end:.3f}",
                      "--force-keyframes-at-cuts","--merge-output-format","mp4",
                      "-o","source.%(ext)s","--",url], directory, max(180, min(1800, 90 + int(end-start))), work/"download.log", limit=limit, check_active=check_active)
            files = [p for p in work.glob("source.*") if p.is_file() and p.suffix in (".mp4",".m4a",".webm",".mkv",".opus",".ogg",".mp3",".aac")]
            if len(files)!=1 or not 0<files[0].stat().st_size<=limit:
                raise ValueError("YouTube clip download incomplete or exceeds import size limit")
            source=files[0]
            def bounded_output(path):
                if not 0<path.stat().st_size<=limit:raise ValueError("Converted clip exceeds import size limit")
                return read_output(path)
            with source.open("rb") as stream:
                raw,mime=backend.edit(stream,source.stat().st_size,"kind="+kind+"&op="+("extract" if kind=="audio" else "normalize"),check_active=check_active,read_output=bounded_output)
            return raw,mime,"youtube-"+key+(".wav" if kind=="audio" else ".mp4")
    finally:
        LOCK.release()
