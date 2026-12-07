"""Bounded public, unencrypted HLS VOD import. FFmpeg never receives a remote URL."""
import math
import pathlib
import re
import subprocess
import tempfile
import time
from urllib.parse import urljoin, urlsplit
from shared import public_http as downloader
from . import process

PLAYLIST_TYPES = {x: ".m3u8" for x in (
    "application/vnd.apple.mpegurl", "application/x-mpegurl", "audio/mpegurl",
    "audio/x-mpegurl", "application/mpegurl")}
SEGMENT_TYPES = {x: "" for x in (
    "video/mp2t", "video/mpeg", "video/mp4", "audio/mp4",
    "application/octet-stream", "binary/octet-stream")}
MAX_PLAYLIST = 512 * 1024
MAX_SEGMENTS = 256
MAX_DURATION = 3600

def playlist(raw):
    if len(raw) > MAX_PLAYLIST:
        raise ValueError("HLS playlist too large")
    try:
        lines = [line.strip() for line in raw.decode("utf-8-sig").splitlines() if line.strip()]
    except UnicodeError:
        raise ValueError("Invalid HLS playlist") from None
    if not lines or lines[0] != "#EXTM3U":
        raise ValueError("Invalid HLS playlist")
    return lines[1:]

def attrs(line):
    # Quoted values may contain commas. Reject malformed or duplicate attributes.
    out = {}
    text = line.split(":", 1)[1]
    while text:
        m = re.match(r'([A-Z0-9-]+)=("[^"\r\n]*"|[^,"\r\n]+)(?:,|$)', text)
        if not m or m[1] in out:
            raise ValueError("Malformed HLS attributes")
        out[m[1]] = m[2].strip('"')
        text = text[m.end():]
    return out

def resolve(base, path):
    url = urljoin(base, path)
    downloader.checked_url(url)
    if urlsplit(base).scheme == "https" and urlsplit(url).scheme != "https":
        raise ValueError("Insecure HLS segment URL")
    return url

def parse(raw, base):
    lines = playlist(raw)
    variants, segments = [], []
    variant, duration, init = None, None, None
    total, end = 0., False
    harmless = {"#EXT-X-VERSION", "#EXT-X-TARGETDURATION", "#EXT-X-MEDIA-SEQUENCE",
                "#EXT-X-DISCONTINUITY-SEQUENCE", "#EXT-X-PLAYLIST-TYPE",
                "#EXT-X-INDEPENDENT-SEGMENTS", "#EXT-X-PROGRAM-DATE-TIME",
                "#EXT-X-START"}
    for line in lines:
        if end:
            raise ValueError("Unexpected content after HLS end")
        tag = line.split(":",1)[0]
        if tag == "#EXT-X-STREAM-INF":
            if variant is not None or duration is not None: raise ValueError("Malformed HLS master")
            variant = attrs(line)
        elif tag == "#EXTINF":
            if duration is not None or variant is not None: raise ValueError("Malformed HLS segment")
            try: duration = float(line.split(":",1)[1].split(",",1)[0])
            except (ValueError, IndexError): raise ValueError("Invalid HLS duration") from None
            if not math.isfinite(duration) or duration <= 0 or duration > MAX_DURATION:
                raise ValueError("Invalid HLS duration")
        elif tag == "#EXT-X-MAP":
            values = attrs(line)
            if set(values) != {"URI"} or init is not None or segments:
                raise ValueError("HLS byte ranges or changing init segments are unsupported")
            init = resolve(base, values["URI"])
        elif tag == "#EXT-X-KEY":
            if attrs(line).get("METHOD") != "NONE":
                raise ValueError("Encrypted or DRM-protected HLS is unsupported")
        elif tag == "#EXT-X-ENDLIST":
            end = True
        elif tag in harmless or (line.startswith("#") and not line.startswith("#EXT")):
            continue
        elif line.startswith("#"):
            raise ValueError("Unsupported HLS playlist feature: " + tag[:60])
        elif variant is not None:
            # Only self-contained variants (no alternate audio/subtitles).
            if not any(k in variant for k in ("AUDIO","VIDEO","SUBTITLES","CLOSED-CAPTIONS")) or (
                    variant.get("CLOSED-CAPTIONS") == "NONE" and not any(k in variant for k in ("AUDIO","VIDEO","SUBTITLES"))):
                try: bandwidth = int(variant.get("BANDWIDTH","0"))
                except ValueError: bandwidth = 0
                if bandwidth > 0: variants.append((bandwidth,resolve(base,line)))
            variant = None
        elif duration is not None:
            total += duration
            segments.append(resolve(base,line))
            duration = None
            if len(segments)>MAX_SEGMENTS or total>MAX_DURATION:
                raise ValueError("HLS playlist exceeds duration or segment limit")
        else:
            raise ValueError("Unexpected HLS URI")
    if duration is not None or variant is not None:
        raise ValueError("Incomplete HLS playlist")
    if variants and not segments and init is None and not end:
        return {"variants":sorted(variants)}
    if not end or not segments or variants:
        raise ValueError("Only complete HLS VOD playlists are supported")
    return {"segments":segments,"init":init,"duration":total}

def import_hls(raw, base, limit, check_active=None, *, read_output=pathlib.Path.read_bytes):
    deadline = time.monotonic()+90
    remaining = limit
    def check():
        if check_active: check_active()
        if time.monotonic() >= deadline: raise ValueError("HLS import timed out")
    def fetch(url, types, cap):
        check()
        data, final, _ = downloader.fetch(url,budget=max(.1,deadline-time.monotonic()),
            media_types=types,max_bytes=cap,check_active=check)
        return data,final
    plan = parse(raw,base)
    if "variants" in plan:
        # Prefer an affordable muxed rendition; no unrestricted recursive playlists.
        choices=plan["variants"]
        selected=next((url for rate,url in reversed(choices) if rate<=2500000),choices[0][1])
        raw,base=fetch(selected,{**PLAYLIST_TYPES,"application/octet-stream":"","text/plain":""},min(MAX_PLAYLIST,limit))
        plan=parse(raw,base)
        if "variants" in plan: raise ValueError("Nested HLS masters are unsupported")
    with tempfile.TemporaryDirectory(prefix="pea-hls-") as directory:
        folder=pathlib.Path(directory)
        fragmented=plan["init"] is not None
        source=folder/("input.mp4" if fragmented else "input.ts")
        paths=([plan["init"]] if fragmented else [])+plan["segments"]
        with source.open("wb") as file:
            for index,url in enumerate(paths):
                if remaining<=0:raise ValueError("HLS exceeds import size limit")
                chunk,_=fetch(url,SEGMENT_TYPES,remaining)
                if fragmented:
                    if len(chunk)<8 or chunk[4:8] not in ((b"ftyp",b"moov") if index==0 else (b"styp",b"moof",b"sidx",b"emsg",b"prft",b"mdat")):
                        raise ValueError("Unsupported HLS fragmented MP4 segment")
                elif len(chunk)<188 or chunk[0]!=0x47:
                    raise ValueError("Only MPEG-TS or fragmented MP4 HLS is supported")
                remaining-=len(chunk)
                file.write(chunk)
        check()
        # Explicit local-only demuxer. No playlist, URL, or user-supplied FFmpeg argument.
        from .backend import probe
        try:
            info=probe(source,check_active=check)
            streams=info.get("streams",[])
            video=next((s for s in streams if s.get("codec_type")=="video"),None)
            audio=any(s.get("codec_type")=="audio" for s in streams)
            if not video and not audio:raise ValueError("HLS has no playable media")
            if video and video.get("width",0)*video.get("height",0)>16777216:
                raise ValueError("HLS video exceeds processing dimensions")
            target=folder/("output.mp4" if video else "output.m4a")
            cmd=["ffmpeg","-hide_banner","-loglevel","error","-nostdin","-threads","2","-filter_threads","2",
                 "-protocol_whitelist","file,pipe","-max_alloc","268435456","-f","mov" if fragmented else "mpegts","-i",str(source)]
            if video:cmd+=["-map","0:v:0","-map","0:a:0?","-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2","-c:v","libx264","-preset","veryfast","-crf","20","-pix_fmt","yuv420p"]
            else:cmd+=["-map","0:a:0","-vn"]
            cmd+=["-c:a","aac","-b:a","128k","-map_metadata","-1","-map_chapters","-1","-sn","-dn","-movflags","+faststart","-fs",str(limit),"-t",str(plan["duration"]+.25),str(target)]
            process.run(cmd,timeout=120,cwd=directory,check_active=check_active)
            if not 0<target.stat().st_size<limit:raise ValueError("HLS output exceeds import size limit")
            result=probe(target,check_active=check_active)
            actual=float(result.get("format",{}).get("duration",0))
            if not math.isfinite(actual) or actual<=0 or actual<plan["duration"]-max(1.,plan["duration"]*.02):
                raise ValueError("HLS output is incomplete")
            return read_output(target),"video/mp4" if video else "audio/mp4",target.name
        except (OSError,subprocess.SubprocessError) as e:
            raise ValueError("Unable to convert HLS media locally") from None
