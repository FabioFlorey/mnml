"""Local media processing. Inputs and outputs are temporary, never indexed."""
import json
import math
import pathlib
import shutil
import subprocess
import tempfile
import threading
import wave
import re
import os
import struct
from urllib.parse import urlsplit, unquote
from shared import public_http as downloader
from . import process
from apps.planner import transcription
from shared import native
from urllib.parse import parse_qs

LIMIT = 128 * 1024 * 1024
GRADE_SIZE = 33
GRADE_BYTES = GRADE_SIZE ** 3 * 3
SUBTITLE_LIMIT = 65536
LOCK = threading.Lock()
INPUT = ["-protocol_whitelist", "file,pipe", "-format_whitelist",
         "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,mp3,wav,flac,ogg,aac,amr,ac3",
         "-max_alloc", "268435456"]


MEDIA_TYPES = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
    "image/avif": ".avif", "image/bmp": ".bmp",
    "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
    "video/x-matroska": ".mkv", "video/x-msvideo": ".avi", "video/mpeg": ".mpeg",
    "video/3gpp": ".3gp", "video/ogg": ".ogv",
    "audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/aac": ".aac",
    "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav",
    "audio/flac": ".flac", "audio/x-flac": ".flac", "audio/ogg": ".ogg", "audio/webm": ".webm",
    "audio/opus": ".opus", "audio/x-m4a": ".m4a",
}
IMPORT_LOCK = threading.Lock()


def import_url(url, limit=LIMIT, check_active=None, *, read_output=pathlib.Path.read_bytes):
    if type(limit) is not int or not 0 < limit <= LIMIT:
        raise ValueError("Invalid import limit")
    if not IMPORT_LOCK.acquire(blocking=False):
        raise ValueError("Another media import is running")
    try:
        with tempfile.TemporaryDirectory(prefix="pea-import-") as directory:
            path=pathlib.Path(directory)/"download"
            with path.open("w+b") as output:
                try:
                    from . import hls
                    kinds={**MEDIA_TYPES,**hls.PLAYLIST_TYPES}
                    if urlsplit(url).path.lower().endswith('.m3u8'):kinds.update({'application/octet-stream':'.m3u8','text/plain':'.m3u8'})
                    raw, final, meta = downloader.fetch(url, budget=60, media_types=kinds, max_bytes=limit, check_active=check_active,
                        media_type_limits={kind:hls.MAX_PLAYLIST for kind,ext in kinds.items() if ext==".m3u8"},output=output)
                except (OSError, ValueError) as e:
                    # Do not echo URLs, credentials, or remote content into the UI.
                    if isinstance(e, ValueError):
                        raise ValueError(str(e)[:160].replace("Feed host", "Media host").replace("feed URL", "media URL")) from None
                    raise ValueError("Unable to download media URL") from None
                # Compatibility with alternate/test download implementations.
                if isinstance(raw,bytes):
                    output.seek(0);output.truncate();output.write(raw)
                output.flush();output.seek(0)
                kind = meta["content_type"]
                if kinds[kind]=='.m3u8':
                    playlist=output.read(hls.MAX_PLAYLIST+1)
                    if len(playlist)>hls.MAX_PLAYLIST:raise ValueError("Playlist exceeds import size limit")
                    return hls.import_hls(playlist,final,limit,check_active,read_output=read_output)
            stem = pathlib.PurePosixPath(unquote(urlsplit(final).path)).stem
            name = re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip(".-")[:100] or "imported"
            return read_output(path), kind, name + MEDIA_TYPES[kind]
    finally:
        IMPORT_LOCK.release()


# Waveform analysis is independent of destructive editing. A single
# analysis job is allowed, and input/output are always disk-backed.
WAVE_LOCK = threading.Lock()
WAVE_BYTES = 32 * 1024 * 1024
WAVE_SECONDS = 600
WAVE_RATE = 8000
WAVE_BINS = 480

def waveform(stream, length, check_active=None):
    """Return bounded signed min/max bins, not a decoded audio buffer."""
    if type(length) is not int or not 0 < length <= WAVE_BYTES:
        raise ValueError("Waveform exceeds analysis limits")
    if not WAVE_LOCK.acquire(blocking=False):
        raise ValueError("Another waveform analysis is running")
    try:
        with tempfile.TemporaryDirectory(prefix="pea-wave-") as directory:
            source = pathlib.Path(directory) / "source"
            pcm = pathlib.Path(directory) / "wave.pcm"
            with source.open("wb") as file:
                remaining = length
                while remaining:
                    if check_active: check_active()
                    chunk = stream.read(min(remaining, 256 * 1024))
                    if not chunk: raise ValueError("Incomplete media")
                    file.write(chunk);remaining -= len(chunk)
            info = probe(source, check_active)
            track = next((st for st in info.get("streams", []) if st.get("codec_type")=="audio"), None)
            if not track: raise ValueError("No audio track")
            channels = int(track.get("channels", 0))
            if not 1 <= channels <= 32: raise ValueError("Unsupported channel count")
            # The bundled Android FFmpeg deliberately includes WAV/
            # pcm_s16le, not the raw float encoder/muxer. Sixteen-bit
            # analysis is more than adequate for a screen waveform and
            # does not modify the original media or export precision.
            pcm_limit=WAVE_RATE*(WAVE_SECONDS+1)*channels*2+65536
            if shutil.disk_usage(directory).free<pcm_limit+8*1024*1024:
                raise ValueError("Not enough temporary storage for waveform")
            process.run(["ffmpeg","-hide_banner","-loglevel","error","-nostdin",
                         "-threads","2","-filter_threads","2",*INPUT,"-i",str(source),
                         "-map","0:a:0","-vn","-sn","-dn","-ar",str(WAVE_RATE),
                         "-map_metadata","-1","-c:a","pcm_s16le","-f","wav","-t",str(WAVE_SECONDS+1),
                         "-fs",str(pcm_limit),str(pcm)],
                        cwd=directory,timeout=60,check_active=check_active)
            if pcm.stat().st_size>pcm_limit+65536:raise ValueError("Waveform exceeds analysis limits")
            frame_bytes=channels*2
            bins=[0.0]*(WAVE_BINS*2)
            unpack="<"+"h"*channels
            with wave.open(str(pcm),"rb") as file:
                frames=file.getnframes()
                if file.getnchannels()!=channels or file.getsampwidth()!=2 or file.getframerate()!=WAVE_RATE:
                    raise ValueError("Invalid waveform format")
                if not 0<frames<=WAVE_RATE*WAVE_SECONDS:raise ValueError("Waveform exceeds analysis limits")
                if frames<WAVE_BINS:
                    samples=list(struct.iter_unpack(unpack,file.readframes(frames)))
                    if len(samples)!=frames:raise ValueError("Incomplete waveform")
                    for i in range(WAVE_BINS):
                        frame=samples[i*frames//WAVE_BINS]
                        bins[i*2]=min(0,min(frame))/32768
                        bins[i*2+1]=max(0,max(frame))/32768
                else:
                    offset=0
                    while offset<frames:
                        if check_active:check_active()
                        data=file.readframes(min(4096,frames-offset))
                        if not data or len(data)%frame_bytes:raise ValueError("Incomplete waveform")
                        for frame in struct.iter_unpack(unpack,data):
                            index=min(WAVE_BINS-1,((offset+1)*WAVE_BINS-1)//frames)*2
                            bins[index]=min(bins[index],min(frame)/32768)
                            bins[index+1]=max(bins[index+1],max(frame)/32768)
                            offset+=1
                    if offset!=frames:raise ValueError("Incomplete waveform")
            return {"bins":bins,"frames":frames,"rate":WAVE_RATE}
    except (subprocess.TimeoutExpired,subprocess.CalledProcessError,OSError,TypeError,KeyError,OverflowError,wave.Error,EOFError):
        raise ValueError("Waveform unavailable for this format") from None
    finally:
        WAVE_LOCK.release()


def parse_edit(query):
    q = parse_qs(query, strict_parsing=True, max_num_fields=4)
    if any(len(v) != 1 for v in q.values()):
        raise ValueError("Invalid parameters")
    kind, op = q.get("kind", [""])[0], q.get("op", [""])[0]
    allowed = {"image": {"raw"}, "video": {"trim", "left", "right", "flip-h", "flip-v", "angle", "grade", "subtitles", "transcribe", "normalize"},
               "audio": {"extract", "trim", "reverse", "pitch", "speed", "robot", "radio", "echo", "gain", "fade-in", "fade-out", "beep", "mute", "censor"}}
    if op not in allowed.get(kind, set()):
        raise ValueError("Unsupported operation")
    keys = ({"start", "end"} if op in ("trim", "beep", "mute") else
            {"angle"} if op == "angle" else {"grain", "vignette"} if op == "grade" else
            {"amount"} if op in ("pitch", "speed", "robot", "radio", "echo", "gain", "fade-in", "fade-out") else set())
    if set(q) != {"kind", "op"} | keys:
        raise ValueError("Invalid parameters")
    v = {k: float(q[k][0]) for k in keys}
    if not all(math.isfinite(x) for x in v.values()):
        raise ValueError("Invalid value")
    if op in ("trim", "beep", "mute") and not 0 <= v["start"] < v["end"] <= 86400:
        raise ValueError("Invalid interval")
    if op == "angle" and not -360 <= v["angle"] <= 360:
        raise ValueError("Invalid angle")
    if op == "grade" and not (0 <= v["grain"] <= 100 and -100 <= v["vignette"] <= 100):
        raise ValueError("Invalid grade effects")
    limits = {"pitch": (-12, 12), "speed": (.5, 2), "robot": (0, 100), "radio": (0, 100),
              "echo": (0, 100), "gain": (-24, 12), "fade-in": (0, 30), "fade-out": (0, 30)}
    if op in limits and not limits[op][0] <= v["amount"] <= limits[op][1]:
        raise ValueError("Invalid effect amount")
    return kind, op, v


def probe(path, check_active=None):
    output = process.run(
        ["ffprobe", "-v", "error", *INPUT, "-show_entries",
         "format=duration:stream=codec_type,width,height,sample_rate,channels,duration",
         "-of", "json", str(path)], stdout=subprocess.PIPE, timeout=20, check_active=check_active)
    return json.loads(output)


def video_filter(op, values):
    filters = {"left": "transpose=cclock", "right": "transpose=clock",
               "flip-h": "hflip", "flip-v": "vflip"}
    vf = filters.get(op)
    if op == "angle":
        deg = values["angle"] % 360
        if deg in (0, 90, 180, 270):
            vf = {0: None, 90: "transpose=clock", 180: "hflip,vflip", 270: "transpose=cclock"}[deg]
        else:
            rad = math.radians(deg)
            vf = f"rotate={rad:.12f}:ow=rotw({rad:.12f}):oh=roth({rad:.12f}):c=black"
    if op == "grade":
        # Fixed-size RGB mapping generated by our own browser grading engine.
        # Neither the temporary filename nor filter syntax is supplied by the request.
        vf = "format=rgb24,lut3d=file=grade.cube:interp=trilinear,format=yuv420p"
        vignette = values["vignette"]
        if vignette:
            angle = abs(vignette) * math.pi / 400
            vf += f",vignette=angle={angle:.8f}:mode={'forward' if vignette > 0 else 'backward'}:dither=0"
        grain = round(values["grain"] * .35)
        if grain:
            vf += f",noise=c0s={grain}:c0f=t+u"
    return ",".join(filter(None, [vf, "pad=ceil(iw/2)*2:ceil(ih/2)*2"]))


def write_grade(stream, directory):
    data = stream.read(GRADE_BYTES)
    if len(data) != GRADE_BYTES:
        raise ValueError("Incomplete color mapping")
    with (pathlib.Path(directory) / "grade.cube").open("w") as file:
        file.write(f"LUT_3D_SIZE {GRADE_SIZE}\n")
        for i in range(0, GRADE_BYTES, 3):
            file.write(" ".join(f"{x / 255:.7f}" for x in data[i:i+3]) + "\n")


def audio_filter(op, values, duration, track):
    amount = values.get("amount", 0)
    if op == "reverse":
        return "areverse"
    if op == "speed":
        return f"atempo={amount:.8f}"
    if op == "pitch":
        rate = int(track.get("sample_rate", 48000))
        shifted = round(rate * 2 ** (amount / 12))
        return f"asetrate={shifted},aresample={rate},atempo={rate / shifted:.10f},apad=whole_dur={duration:.9f},atrim=duration={duration:.9f}"
    if op == "robot":
        return f"tremolo=f=35:d={amount / 100:.5f}"
    if op == "radio":
        if not amount:
            return "anull"
        return f"highpass=f={100 + 3 * amount:.3f},lowpass=f={min(8000 - 50 * amount, int(track.get('sample_rate', 48000)) * .45):.3f}"
    if op == "echo":
        if not amount:
            return "anull"
        return f"aecho=0.8:0.9:180|360:{amount * .004:.5f}|{amount * .002:.5f},atrim=duration={duration:.9f}"
    if op == "gain":
        return f"volume={amount:.5f}dB"
    if op in ("fade-in", "fade-out"):
        if not amount:
            return "anull"
        seconds = min(amount, duration)
        start = 0 if op == "fade-in" else duration - seconds
        direction = "in" if op == "fade-in" else "out"
        return f"afade=t={direction}:st={start:.9f}:d={seconds:.9f}"
    if op in ("beep", "mute"):
        channels = int(track.get("channels", 0))
        if not 1 <= channels <= 8:
            raise ValueError("Unsupported channel count for censorship")
        a, b = values["start"], min(values["end"], duration)
        if b <= a:
            raise ValueError("Empty censor interval")
        # Replace samples, not mix the censor tone with the original signal.
        # Every channel is independently replaced, at sample resolution.
        replacement = "0.18*sin(2*PI*1000*t)" if op == "beep" else "0"
        expressions = "|".join(f"if(gte(t,{a:.9f})*lt(t,{b:.9f}),{replacement},val({i}))" for i in range(channels))
        return f"asetpts=N/SR/TB,aeval=exprs='{expressions}':c=same"
    return None


def read_censor_regions(stream, length):
    header = stream.read(4)
    if len(header) != 4:
        raise ValueError("Incomplete censor request")
    size = int.from_bytes(header, "big")
    if not 0 < size <= 8192 or not 0 < length-size-4 <= LIMIT:
        raise ValueError("Invalid censor payload")
    data = stream.read(size)
    if len(data) != size:
        raise ValueError("Incomplete censor payload")
    try:
        regions = json.loads(data)
    except (ValueError, RecursionError):
        raise ValueError("Invalid censor payload") from None
    if not isinstance(regions, list) or not 1 <= len(regions) <= 64:
        raise ValueError("Select 1–64 intervals")
    clean = []
    for region in regions:
        if not isinstance(region, dict) or set(region) != {"start", "end", "type"}:
            raise ValueError("Invalid censor region")
        a, b, mode = region["start"], region["end"], region["type"]
        if (type(a) not in (int, float) or type(b) not in (int, float)
                or not math.isfinite(a) or not math.isfinite(b)
                or not 0 <= a < b <= 86400 or b-a < .0099
                or mode not in ("beep", "mute")):
            raise ValueError("Invalid censor interval")
        clean.append((a, b, mode))
    clean.sort(key=lambda r:r[0])
    if any(clean[i][0] < clean[i-1][1] for i in range(1,len(clean))):
        raise ValueError("Censor intervals overlap")
    return clean, length-size-4


def censor_filter(regions, duration, track):
    channels = int(track.get("channels", 0))
    if not 1 <= channels <= 8:
        raise ValueError("Unsupported channel count for censorship")
    if any(b > duration+.1 or a >= duration for a,b,_ in regions):
        raise ValueError("Censor interval exceeds duration")
    # Balanced branches select one interval in logarithmic time per sample.
    # A single FFmpeg pass replaces the original samples in every channel.
    def expr(items, channel):
        if not items:
            return f"val({channel})"
        mid = len(items)//2
        a,b,mode = items[mid]
        replacement = "0.18*sin(2*PI*1000*t)" if mode == "beep" else "0"
        return (f"if(lt(t,{a:.9f}),{expr(items[:mid],channel)},"
                f"if(lt(t,{min(b,duration):.9f}),{replacement},{expr(items[mid+1:],channel)}))")
    expressions = "|".join(expr(regions,i) for i in range(channels))
    return f"asetpts=N/SR/TB,aeval=exprs='{expressions}':c=same"


def read_subtitles(stream, length):
    if not 4 < length <= LIMIT + SUBTITLE_LIMIT + 4:
        raise ValueError("Invalid subtitle request size")
    header = stream.read(4)
    if len(header) != 4:
        raise ValueError("Incomplete subtitle header")
    size = int.from_bytes(header, "big")
    if not 0 < size <= SUBTITLE_LIMIT or not 0 < length - size - 4 <= LIMIT:
        raise ValueError("Invalid subtitle payload size")
    data = stream.read(size)
    if len(data) != size:
        raise ValueError("Incomplete subtitle payload")
    try:
        cues = json.loads(data)
    except (ValueError, UnicodeError, RecursionError):
        raise ValueError("Invalid subtitle data") from None
    if not isinstance(cues, list) or not 1 <= len(cues) <= 200:
        raise ValueError("Add 1–200 subtitle cues")
    clean = []
    for cue in cues:
        if not isinstance(cue, dict) or set(cue) != {"start", "end", "text"}:
            raise ValueError("Invalid subtitle cue")
        a, b, text = cue["start"], cue["end"], cue["text"]
        if (type(a) not in (int, float) or type(b) not in (int, float)
                or not math.isfinite(a) or not math.isfinite(b)
                or not 0 <= a < b <= 86400 or b-a < .049):
            raise ValueError("Invalid subtitle interval")
        if (not isinstance(text, str) or not text.strip() or len(text) > 500
                or any((ord(c) < 32 and c not in "\n\t") or ord(c) == 127
                       or 0xD800 <= ord(c) <= 0xDFFF for c in text)):
            raise ValueError("Invalid subtitle text")
        clean.append((a, b, text.strip()))
    clean.sort(key=lambda c: c[0])
    if any(clean[i][0] < clean[i-1][1]-.001 for i in range(1,len(clean))):
        raise ValueError("Subtitle intervals cannot overlap")
    return clean, length-size-4


def write_subtitles(cues, directory, track, duration):
    if any(b > duration+.1 for _, b, _ in cues):
        raise ValueError("Subtitle exceeds video duration")
    # Use a fixed ASS style. User text is never interpreted as filter syntax
    # or as ASS overrides. The file is created only inside the temporary workspace.
    w, h = int(track["width"]), int(track["height"])
    if w <= 0 or h <= 0:
        raise ValueError("Unknown video dimensions")
    font, fonts = "Arial", ""
    android_font = pathlib.Path("/system/fonts/Roboto-Regular.ttf")
    if os.environ.get("PEA_NATIVE_DIR") and not android_font.is_file():
        android_font=pathlib.Path(__file__).resolve().parents[2]/"shared/fonts/syne-mono-400.ttf"
    if android_font.is_file():
        fontdir = pathlib.Path(directory) / "caption-fonts"
        fontdir.mkdir()
        shutil.copyfile(android_font, fontdir / "Roboto-Regular.ttf")
        font, fonts = ("Roboto" if android_font.name=="Roboto-Regular.ttf" else "Syne Mono"), ":fontsdir=caption-fonts"
    size = max(8, round(min(w,h)*.055))
    margin = max(4, round(h*.075))
    ass = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {w}", f"PlayResY: {h}",
        "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Default,{font},{size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,{max(1,size*.09):.2f},0,2,{max(4,w//20)},{max(4,w//20)},{margin},1",
        "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
    ]
    def ts(seconds):
        cs = round(seconds*100)
        return f"{cs//360000}:{cs//6000%60:02d}:{cs//100%60:02d}.{cs%100:02d}"
    for a, b, text in cues:
        literal = text.replace("\\", "＼").replace("{", "｛").replace("}", "｝").replace("\t", " ").replace("\n", r"\N")
        ass.append(f"Dialogue: 0,{ts(a)},{ts(min(b,duration))},Default,,0,0,0,,{literal}")
    (pathlib.Path(directory) / "captions.ass").write_text("\n".join(ass)+"\n", encoding="utf-8")
    return "ass=filename=captions.ass"+fonts


def transcribe_video(source, directory, duration, check_active=None):
    """Reuse the Notes speech model, returning Whisper's timed SRT output."""
    if duration > transcription.MAX_SECONDS:
        raise ValueError("Automatic subtitles support videos up to 10 minutes")
    if not transcription.available():
        raise ValueError("Local Whisper model unavailable on this device")
    if not transcription.LOCK.acquire(blocking=False):
        raise ValueError("Another transcription is running")
    try:
        work = pathlib.Path(directory)
        wav, output = work / "speech.wav", work / "speech"
        transcription.run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
                           *INPUT, "-i", source, "-map", "0:a:0", "-vn", "-sn", "-dn",
                           "-t", str(transcription.MAX_SECONDS+1), "-threads", "2",
                           "-filter_threads", "2", "-af", transcription.FILTER,
                           "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav],
                          120, work, **({"check_active":check_active} if check_active else {}))
        with wave.open(str(wav), "rb") as audio:
            if audio.getnframes() > transcription.MAX_SECONDS * 16000:
                raise ValueError("Audio exceeds 10 minutes")
            if not audio.getnframes():
                return b"", "text/plain; charset=utf-8"
            frames=audio.getnframes()
        model, vad = transcription.model_paths()
        transcription.run([transcription.executable(), "-m", model, "-f", wav,
                           "-l", "auto", "-t", "4", "-ng", "-nt", "-np", "-osrt",
                           "-of", output, "--vad", "-vm", vad,
                           "--vad-speech-pad-ms", "200", "--vad-min-silence-duration-ms", "300",
                           "-bs","3","-bo","1","-nf","-ac",str(min(1500,max(768,(frames+319)//320+128)))],
                          1200, work, **({"check_active":check_active} if check_active else {}))
        result = output.with_suffix(".srt")
        if not result.exists():
            return b"", "text/plain; charset=utf-8"
        if result.stat().st_size > SUBTITLE_LIMIT:
            raise ValueError("Generated subtitles exceed 64 KiB")
        return result.read_bytes(), "text/plain; charset=utf-8"
    finally:
        transcription.LOCK.release()


def decode_raw(stream, length, check_active=None, *, read_output=pathlib.Path.read_bytes):
    """Develop camera RAW sensor data into a full-resolution sRGB PNG."""
    if not 0 < length <= LIMIT:
        raise ValueError("RAW file exceeds 128 MiB or is empty")
    embedded = bool(os.environ.get("PEA_NATIVE_DIR"))
    decoder = native.executable("raw") if embedded else shutil.which("magick")
    if not decoder or not embedded and not shutil.which("raw-identify"):
        raise ValueError("Local RAW decoder unavailable")
    if not LOCK.acquire(blocking=False):
        raise ValueError("Another edit is running")
    try:
        with tempfile.TemporaryDirectory(prefix="pea-raw-") as directory:
            work = pathlib.Path(directory)
            source, target = work/"source.raw", work/"developed.png"
            with source.open("wb") as file:
                remaining = length
                while remaining:
                    chunk = stream.read(min(remaining, 1024*1024))
                    if not chunk:
                        raise ValueError("Incomplete RAW file")
                    file.write(chunk)
                    remaining -= len(chunk)
            if embedded:
                from PIL import Image
                ppm=work/"developed.ppm"
                process.run([decoder,str(source),str(ppm)],cwd=directory,timeout=90,check_active=check_active)
                if not 0<ppm.stat().st_size<=192000128:raise ValueError("Invalid RAW output")
                with Image.open(ppm) as image:
                    if image.format!="PPM" or not 0<image.width<=16384 or not 0<image.height<=16384 or image.width*image.height>64000000:raise ValueError("Invalid RAW dimensions")
                    image.save(target,"PNG",compress_level=3)
                if not 0<target.stat().st_size<=LIMIT:raise ValueError("Developed RAW exceeds 128 MiB")
                return read_output(target),"image/png"
            env = dict(os.environ, MAGICK_TEMPORARY_PATH=directory, OMP_NUM_THREADS="2")
            # Force the RAW coder, not ImageMagick's general format autodetection.
            # Only local fixed filenames, no user supplied options, no embedded previews.
            subprocess.run([shutil.which("raw-identify"), str(source)], cwd=directory,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15, check=True)
            subprocess.run([decoder, "-limit", "thread", "2", "-limit", "memory", "256MiB",
                            "-limit", "map", "256MiB", "-limit", "disk", "512MiB",
                            "-limit", "width", "16384", "-limit", "height", "16384",
                            "-limit", "area", "64000000", "-limit", "time", "75",
                            "DNG:"+str(source), "-auto-orient", "-colorspace", "sRGB",
                            "-depth", "8", "-strip", "PNG24:"+str(target)],
                           cwd=directory, env=env, stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90, check=True)
            if not 0 < target.stat().st_size <= LIMIT:
                raise ValueError("Developed RAW exceeds 128 MiB")
            with target.open("rb") as file:
                header = file.read(24)
                if len(header) != 24 or header[:8] != b"\x89PNG\r\n\x1a\n" or header[12:16] != b"IHDR":
                    raise ValueError("Invalid RAW output")
                width, height = struct.unpack(">II", header[16:24])
                if not 0 < width <= 16384 or not 0 < height <= 16384 or width*height > 64000000:
                    raise ValueError("RAW image exceeds 64 megapixels")
            return read_output(target), "image/png"
    except subprocess.TimeoutExpired:
        raise ValueError("RAW development timed out") from None
    except (OSError, subprocess.CalledProcessError):
        raise ValueError("Unsupported or damaged camera RAW file") from None
    finally:
        LOCK.release()


def edit(stream, length, query, check_active=None, *, read_output=pathlib.Path.read_bytes):
    kind, op, values = parse_edit(query)
    if kind == "image":
        return decode_raw(stream, length, check_active, read_output=read_output)
    captions = None
    regions = None
    if op == "censor":
        regions, length = read_censor_regions(stream, length)
    if op == "subtitles":
        captions, length = read_subtitles(stream, length)
    if op == "grade":
        length -= GRADE_BYTES
    if not 0 < length <= LIMIT:
        raise ValueError("File exceeds 128 MiB processing limit")
    if not LOCK.acquire(blocking=False):
        raise ValueError("Another edit is running")
    try:
        with tempfile.TemporaryDirectory(prefix="pea-media-") as directory:
            source = pathlib.Path(directory) / "source"
            target = pathlib.Path(directory) / ("result.mp4" if kind == "video" else "result.wav")
            if op == "grade":
                write_grade(stream, directory)
            with source.open("wb") as file:
                remaining = length
                while remaining:
                    chunk = stream.read(min(remaining, 1024 * 1024))
                    if not chunk:
                        raise ValueError("Incomplete media")
                    file.write(chunk)
                    remaining -= len(chunk)
            info = probe(source,check_active)
            try:
                duration = float(info.get("format", {}).get("duration", "nan"))
            except (ValueError, TypeError):
                duration = 0
            if not math.isfinite(duration) or duration <= 0:
                if op not in ("extract", "normalize", "trim"):
                    raise ValueError("Unknown duration")
                # MediaRecorder WebM may not have a duration header. An explicit
                # trim can be verified against the actual exported duration.
                duration = values["end"] if op == "trim" else 0
            tracks = [st for st in info.get("streams", []) if st.get("codec_type") == kind]
            if not tracks:
                raise ValueError("No audio track in this file" if op == "extract" else "No matching stream")
            track = tracks[0]
            if op == "transcribe":
                if not any(st.get("codec_type") == "audio" for st in info.get("streams", [])):
                    raise ValueError("Video has no audio track")
                return transcribe_video(source, directory, duration, check_active)
            if kind == "video" and track.get("width", 0) * track.get("height", 0) > 16777216:
                raise ValueError("Video dimensions exceed processing limit")
            if op in ("trim", "beep", "mute") and values["end"] > duration + .1:
                raise ValueError("Trim exceeds duration")
            if op == "reverse" and duration * int(track.get("sample_rate", 48000)) * int(track.get("channels", 2)) * 4 > LIMIT:
                raise ValueError("Audio is too long to reverse")
            cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin",
                   "-threads", "2", "-filter_threads", "2", *INPUT]
            if op == "trim":
                cmd += ["-ss", str(values["start"])]
            cmd += ["-i", str(source)]
            expected = duration
            if op == "speed":
                expected = duration / values["amount"]
            if op == "extract":
                # Audio duration may differ from the video container.
                try:
                    expected = float(track.get("duration", "nan"))
                except (ValueError, TypeError):
                    expected = 0
                if not math.isfinite(expected) or expected <= 0:
                    expected = 0
            if op == "trim":
                expected = min(duration, values["end"]) - values["start"]
                if expected <= 0:
                    raise ValueError("Empty interval")
                cmd += ["-t", str(expected)]
            if kind == "video":
                vf = video_filter(op, values)
                if captions is not None:
                    vf = write_subtitles(captions, directory, track, duration) + "," + vf
                cmd += ["-map", "0:v:0", "-map", "0:a:0?", "-vf", vf,
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                        "-pix_fmt", "yuv420p", "-threads", "2", "-c:a", "aac",
                        "-b:a", "192k", "-movflags", "+faststart"]
            else:
                cmd += ["-map", "0:a:0", "-vn", "-c:a", "pcm_s16le"]
                af = censor_filter(regions, duration, track) if regions is not None else audio_filter(op, values, duration, track)
                if af:
                    cmd += ["-af", af]
            cmd += ["-map_metadata", "-1", "-map_chapters", "-1", "-sn", "-dn",
                    "-fs", str(LIMIT), str(target)]
            process.run(cmd,cwd=directory,timeout=180,check_active=check_active)
            if not 0 < target.stat().st_size < LIMIT - 1024 * 1024:
                raise ValueError("Output exceeds export limit")
            actual = float(probe(target,check_active)["format"]["duration"])
            if not math.isfinite(actual) or actual <= 0 or actual < expected - max(.25, expected * .02):
                raise ValueError("Incomplete output")
            return read_output(target), "video/mp4" if kind == "video" else "audio/wav"
    except subprocess.TimeoutExpired:
        raise ValueError("Processing timed out") from None
    except (subprocess.CalledProcessError, OSError, TypeError, KeyError):
        raise ValueError("Unable to process media format") from None
    finally:
        LOCK.release()
