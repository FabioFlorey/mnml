#!/usr/bin/env python3
import hashlib
from functools import lru_cache
import json, pathlib, threading, select, socket, tempfile, shutil, struct, re, os
from contextlib import ExitStack
from shared import backup as archive_file
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from apps.device import backend as monitor
# Android's isolated runtime can configure these loaders before admitting
# HTTP. The desktop/Termux path retains its ordinary eager imports.
class _BackendRef:
    def __init__(self,loader):self.loader=loader
    def __getattr__(self,name):return getattr(self.loader(),name)

if os.environ.get("PEA_LAZY_BACKENDS")=="1":
    rss=notes=reminders=None
else:
    from apps.rss import backend as rss
    from apps.planner import backend as notes
    from apps.planner import reminders

def configure_backends(notes_loader,rss_loader):
    global notes,rss
    notes=_BackendRef(notes_loader)
    rss=_BackendRef(rss_loader)
import sqlite3
ROOT = pathlib.Path(__file__).resolve().parent
BACKUP_LOCK = threading.Lock()
PORT = 8000
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
TYPES = {".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8",
         ".js":"text/javascript; charset=utf-8", ".webmanifest":"application/manifest+json",
         ".png":"image/png", ".ttf":"font/ttf", ".svg":"image/svg+xml"}
from shared import routes
PUBLIC = routes.public(ROOT)

def rendered_html(file):
    from shared.views import render_view

    return render_view(file, android="/nfc/" in PUBLIC, root=ROOT)

@lru_cache(maxsize=256)
def file_digest(path: pathlib.Path, identity: tuple) -> str:
    """Hash a static file once per inode, size and nanosecond metadata change."""
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def asset_digest(path: pathlib.Path) -> str:
    """Return a content validator for a registered, non-templated resource."""
    info = path.stat()
    return file_digest(path, (info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns))


def worker_script(file: pathlib.Path) -> bytes:
    """Version the atomic offline cache from the canonical served representations.

    Include rendered template dependencies and aliases. The worker itself is
    outside the precache and can therefore be included without recursion.
    """
    script = file.read_text(encoding="utf-8")
    assets = routes.cache_assets()
    aliases = routes.offline_aliases()
    script = script.replace("/* mnml:assets */[]", json.dumps(assets))
    script = script.replace("/* mnml:aliases */{}", json.dumps(aliases, sort_keys=True))
    digest = hashlib.sha256(script.encode())
    for url in assets:
        path = PUBLIC.get(url) or ROOT / url.lstrip("/")
        value = hashlib.sha256(rendered_html(path)).hexdigest() if path.suffix == ".html" else asset_digest(path)
        digest.update(value.encode("ascii"))
    return script.replace("/* mnml:revision */", digest.hexdigest()).encode()


class Handler(BaseHTTPRequestHandler):
    def shell_asset(self, path: str, file: pathlib.Path, cache: str) -> None:
        """Revalidate only admitted shell resources, keeping API and media replies separate."""
        body = None
        if file.suffix == ".html":
            body = rendered_html(file)
        elif path == "/sw.js":
            body = worker_script(file)
        digest = hashlib.sha256(body).hexdigest() if body is not None else asset_digest(file)
        tag = '"' + digest + '"'
        if any(value.strip().removeprefix("W/") in (tag, "*")
               for value in self.headers.get("If-None-Match", "").split(",")):
            self.send_response(304)
            self.send_header("Cache-Control", cache)
            self.send_header("ETag", tag)
            self.end_headers()
            return
        if body is not None:
            return self.reply(200, body, TYPES[file.suffix], cache, etag=tag)
        with file.open("rb") as source:
            return self.reply(200, source, TYPES[file.suffix], cache, etag=tag)

    def reply(self,status,body,kind="text/plain; charset=utf-8",cache="no-store",filename=None,etag=None):
        """Send bytes or a seekable stream with the selected cache, validator and origin policy."""
        self.send_response(status)
        stream=hasattr(body,"read")
        length=body.seek(0,2) if stream else len(body)
        if stream:body.seek(0)
        self.send_header("Content-Type",kind); self.send_header("Content-Length",str(length))
        self.send_header("Cache-Control",cache)
        if etag is not None:self.send_header("ETag",etag)
        if filename is not None:self.send_header("X-Media-Filename",filename)
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        policy="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        if urlsplit(self.path).path=="/planner/edit/" and kind.startswith("text/html"):
            policy=policy.replace("img-src 'self' data:","img-src 'self' data: https: http:; media-src 'self' data: blob: https: http:; frame-src https://www.youtube-nocookie.com")
        if urlsplit(self.path).path=="/rss/article/" and kind.startswith("text/html"):
            policy+="; frame-src https://www.youtube-nocookie.com"
        if urlsplit(self.path).path=="/media/" and kind.startswith("text/html"):
            policy=policy.replace("img-src 'self' data:","img-src 'self' data: blob:; media-src 'self' blob:")
        if urlsplit(self.path).path=="/tools/" and kind.startswith("text/html"):
            policy=policy.replace("img-src 'self' data:","img-src 'self' data: blob:")+"; media-src 'self' blob:"
        self.send_header("Content-Security-Policy",policy)
        self.end_headers()
        try:
            if stream:shutil.copyfileobj(body,self.wfile,256*1024)
            else:self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError): pass
    def app_allowed(self,post=False,app="RSS"):
        host=self.headers.get("Host")
        return host in HOSTS and (self.headers.get("X-Local-"+app)=="1" or (app in ("Planner","Media") and self.headers.get("X-Local-"+{"Planner":"Notes","Media":"Media-Studio"}[app])=="1")) and self.headers.get("Sec-Fetch-Site") not in ("cross-site","same-site") and (not post or self.headers.get("Origin")==f"http://{host}")
    def body_length(self,limit=None,error="Invalid request",*,minimum=1,optional=False):
        # One framing policy for JSON and streamed uploads. A zero-byte
        # export may omit Content-Length, but never send conflicting framing.
        lengths=self.headers.get_all("Content-Length",[])
        if self.headers.get_all("Transfer-Encoding",[]):
            self.close_connection=True
            raise ValueError(error)
        if not lengths and optional:
            length=0
        elif len(lengths)==1 and re.fullmatch(r"[0-9]{1,12}",lengths[0]):
            length=int(lengths[0])
        else:
            self.close_connection=True
            raise ValueError(error)
        if length<minimum or limit is not None and length>limit:
            self.close_connection=True
            raise ValueError(error)
        return length

    def json_body(self,limit,error="Invalid request",require_type=False,timeout=30):
        length=self.body_length(limit,error)
        if require_type and self.headers.get("Content-Type")!="application/json":
            raise ValueError(error)
        self.connection.settimeout(timeout)
        raw=self.rfile.read(length)
        if len(raw)!=length:raise ValueError(error)
        def invalid_constant(value):raise ValueError(error)
        try:data=json.loads(raw,parse_constant=invalid_constant)
        except (ValueError,RecursionError):raise ValueError(error) from None
        if not isinstance(data,dict):raise ValueError(error)
        # Bound nested containers before passing them to recursive domain validators.
        def validate(value,depth=0):
            if depth>128:raise ValueError(error)
            if isinstance(value,dict):
                for item in value.values():validate(item,depth+1)
            elif isinstance(value,list):
                for item in value:validate(item,depth+1)
            elif isinstance(value,float) and not __import__("math").isfinite(value):
                raise ValueError(error)
        validate(data)
        return data

    def check_import_connection(self):
        # Import requests use a dedicated, non-persistent connection. A closed
        # browser request releases the download and any conversion subprocess.
        if select.select([self.connection],[],[],0)[0]:
            try:closed=not self.connection.recv(1,socket.MSG_PEEK)
            except (ConnectionResetError,BrokenPipeError):closed=True
            if closed:raise ValueError("Media import cancelled")

    def rss_json(self,status,payload):
        return self.reply(status,json.dumps(payload,ensure_ascii=False).encode(),"application/json; charset=utf-8")
    def backup_file(self,app,restore):
        """Stream portable backups and report fingerprint restrictions without exposing data."""
        self.close_connection=True
        if not self.app_allowed(True,app):return self.rss_json(403,{"error":"Forbidden"})
        if not BACKUP_LOCK.acquire(blocking=False):return self.rss_json(409,{"error":"Another backup operation is running"})
        try:
            self.connection.settimeout(30)
            length=self.body_length(archive_file.MAX_BYTES if restore else 0,
                                    "Invalid backup request",minimum=1 if restore else 0,
                                    optional=not restore)
            with tempfile.TemporaryFile() as file:
                if not restore:
                    if app=="Planner":
                        with notes.db() as c:notes.features.backup(c,file)
                    else:
                        with rss.db() as c:rss.advanced.export_backup(c,file)
                    return self.reply(200,file,"application/json")
                if self.headers.get("X-Confirm-Restore")!="1":raise ValueError("Confirmation required")
                if self.headers.get("Content-Type")!="application/json":raise ValueError("Unsupported backup format")
                while length:
                    chunk=self.rfile.read(min(length,256*1024))
                    if not chunk:raise ValueError("Incomplete backup")
                    file.write(chunk);length-=len(chunk)
                if app=="Planner":
                    with archive_file.read(file,notes.features.BACKUP_FORMAT,notes.features.BACKUP_TABLES,reminders=True,optional_tables=notes.features.OPTIONAL_TABLES) as data:
                        result=notes.action("restore_backup",{"confirm":True,"backup":data})
                else:
                    with archive_file.read(file,rss.advanced.BACKUP_FORMAT,rss.advanced.TABLES) as data:
                        result=rss.action("restore",data)
                return self.rss_json(200,result)
        except (ValueError,TypeError,KeyError,OverflowError,sqlite3.IntegrityError,RecursionError) as error:
            if app=="Planner" and str(error)==notes.privacy.BACKUP:
                return self.rss_json(403,{"error":notes.privacy.BACKUP})
            return self.rss_json(400,{"error":"Invalid, incomplete or oversized backup"})
        except (OSError,sqlite3.Error):
            return self.rss_json(503,{"error":"Backup unavailable. Check free space and retry."})
        finally:BACKUP_LOCK.release()

    def save_recording(self):
        self.close_connection=True
        if not self.app_allowed(True,"Planner"):return self.rss_json(403,{"error":"Forbidden"})
        try:
            self.connection.settimeout(30)
            total=self.body_length(error="Invalid recording upload",minimum=5)
            if self.headers.get("Content-Type")!="application/octet-stream":raise ValueError("Invalid recording upload")
            head=self.rfile.read(4)
            if len(head)!=4:raise ValueError("Incomplete recording metadata")
            length=struct.unpack("<I",head)[0]
            if not 0<length<=36*1024*1024 or total<=length+4:raise ValueError("Invalid recording metadata")
            metadata=json.loads(self.rfile.read(length))
            if not isinstance(metadata,dict) or set(metadata)!={"note","asset"} or not isinstance(metadata["note"],dict):raise ValueError("Invalid recording metadata")
            remaining=total-length-4
            # Stream to private temporary storage before taking the write lock.
            # Leave room for SQLite/WAL as well as the compressed upload.
            if remaining>shutil.disk_usage(notes.DB.parent if notes.DB.parent.exists() else notes.DB.parent.parent).free//3:
                raise ValueError("Not enough free storage for recording")
            with tempfile.TemporaryFile() as file:
                while remaining:
                    data=self.rfile.read(min(remaining,notes.features.AUDIO_CHUNK))
                    if not data:raise ValueError("Incomplete recording")
                    file.write(data);remaining-=len(data)
                result=notes.save_recording(metadata["note"],metadata["asset"],file)
            return self.rss_json(200,result)
        except sqlite3.IntegrityError:return self.rss_json(409,{"error":"Note or recording changed; review the saved note"})
        except (ValueError,TypeError,KeyError,OverflowError) as e:return self.rss_json(400,{"error":str(e)[:180]})
        except (OSError,sqlite3.Error):return self.rss_json(503,{"error":"Could not save recording; check free storage and retry"})

    def local_range(self,total):
        ranges=self.headers.get_all("Range",[])
        if not ranges:return False,0,total-1
        match=re.fullmatch(r"bytes=([0-9]{0,12})-([0-9]{0,12})",ranges[0]) if len(ranges)==1 else None
        if not match or not (match[1] or match[2]):raise ValueError("Invalid range")
        start,end=0,total-1
        if match[1]:
            start=int(match[1])
            if match[2]:end=min(end,int(match[2]))
        else:start=max(0,total-int(match[2]))
        if not 0<=start<=end<total:raise ValueError("Unsatisfiable range")
        return True,start,end

    def unsatisfiable_range(self,total):
        self.send_response(416)
        self.send_header("Content-Range",f"bytes */{total}")
        self.send_header("Content-Length","0")
        self.end_headers()

    def local_media_headers(self,kind,request,start,end,total):
        self.send_response(206 if request else 200)
        self.send_header("Content-Type",kind)
        self.send_header("Accept-Ranges","bytes")
        self.send_header("Content-Length",str(end-start+1))
        if request:self.send_header("Content-Range",f"bytes {start}-{end}/{total}")
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Cross-Origin-Resource-Policy","same-origin")
        self.end_headers()

    def write_blob_range(self,blob,start,end):
        blob.seek(start);remaining=end-start+1
        while remaining:
            data=blob.read(min(remaining,65536))
            if not data:raise OSError("Incomplete stored asset")
            self.wfile.write(data);remaining-=len(data)

    def recording_audio(self,path):
        """Authorize the recording owner before reporting sizes or serving byte ranges."""
        self.close_connection=True
        if self.headers.get("Sec-Fetch-Site") not in (None,"same-origin","none") or self.headers.get("Origin") not in (None,"http://"+self.headers.get("Host","")):
            return self.reply(403,b"Forbidden")
        try:
            aid=notes.features.uid(path.rsplit("/",1)[-1])
            with notes.db() as c:
                c.execute("BEGIN")
                row=c.execute("SELECT rowid,note_id,mime,length(data) size FROM note_assets WHERE id=?",(aid,)).fetchone()
                if not row or row["mime"]!="audio/webm":return self.reply(404,b"Recording unavailable")
                notes.privacy.Access(c,phone=True).require(row["note_id"])
                streamed=row["size"]==0
                total=notes.features.audio_size(c,aid) if streamed else row["size"]
                if not total:return self.reply(404,b"Recording unavailable")
                try:request,start,end=self.local_range(total)
                except ValueError:return self.unsatisfiable_range(total)
                self.local_media_headers("audio/webm",request,start,end,total)
                if streamed:
                    chunk=notes.features.AUDIO_CHUNK
                    for part,data in c.execute("SELECT part,data FROM note_audio_chunks WHERE asset_id=? AND part BETWEEN ? AND ? ORDER BY part",(aid,start//chunk,end//chunk)):
                        self.wfile.write(data[max(0,start-part*chunk):min(len(data),end+1-part*chunk)])
                else:
                    with c.blobopen("note_assets","data",row["rowid"],readonly=True) as blob:
                        self.write_blob_range(blob,start,end)
        except OSError:pass
        except (ValueError,TypeError,OverflowError):return self.reply(404,b"Recording unavailable")

    def note_image(self,path):
        """Check fingerprint access before opening a note image or revealing its size."""
        self.close_connection=True
        if not self.app_allowed(False,"Planner"):
            return self.reply(403,b"Forbidden")
        try:
            nid,aid=(notes.features.uid(v) for v in path.rsplit("/",2)[-2:])
            with notes.db() as c:
                c.execute("BEGIN")
                notes.privacy.Access(c,phone=True).require(nid)
                row=c.execute("SELECT rowid,mime,length(data) size FROM note_assets WHERE note_id=? AND id=?",(nid,aid)).fetchone()
                if not row or row["mime"] not in ("image/png","image/jpeg","image/webp","image/gif") or not row["size"]:
                    return self.reply(404,b"Attachment unavailable")
                total=row["size"]
                try:request,start,end=self.local_range(total)
                except ValueError:return self.unsatisfiable_range(total)
                # blobopen keeps the data in SQLite's bounded page cache.
                with c.blobopen("note_assets","data",row["rowid"],readonly=True) as blob:
                    self.local_media_headers(row["mime"],request,start,end,total)
                    self.write_blob_range(blob,start,end)
        except OSError:pass
        except (ValueError,TypeError,OverflowError):return self.reply(404,b"Attachment unavailable")

    def do_POST(self):
        path=routes.canonical_path(urlsplit(self.path).path)
        if path=="/api/planner/audio_save":return self.save_recording()
        if path in ("/api/planner/backup_file","/api/planner/restore_file","/api/rss/backup_file","/api/rss/restore_file"):
            return self.backup_file("Planner" if path.startswith("/api/planner/") else "RSS",path.endswith("/restore_file"))
        if path=="/api/media/import":
            from apps.media import backend as media, youtube
            self.close_connection=True
            if not self.app_allowed(True,"Media"):
                return self.rss_json(403,{"error":"Forbidden"})
            try:
                self.connection.settimeout(10)
                payload=self.json_body(8192,"Invalid media import",require_type=True,timeout=10)
                size_mib=int(self.headers.get("X-Media-Import-MiB","128"))
                if not 1<=size_mib<=128:raise ValueError("Invalid import limit")
                limit=size_mib*1024*1024
                with ExitStack() as files:
                    read_output=lambda path: files.enter_context(path.open("rb"))
                    if set(payload)=={"url"}:
                        key=youtube.video_id(payload["url"])
                        if key is not None:return self.rss_json(200,youtube.info(key,self.check_import_connection))
                        result,kind,filename=media.import_url(payload["url"],limit=limit,check_active=self.check_import_connection,read_output=read_output)
                    elif set(payload)=={"youtube","kind","start","end"}:
                        result,kind,filename=youtube.download(payload["youtube"],payload["kind"],payload["start"],payload["end"],limit=limit,check_active=self.check_import_connection,read_output=read_output)
                    else:raise ValueError("Invalid media import")
                    self.connection.settimeout(30)
                    return self.reply(200,result,kind,filename=filename)
            except (ValueError,TypeError,OverflowError) as e:
                return self.rss_json(400,{"error":str(e)[:180]})
            except Exception:
                return self.rss_json(503,{"error":"Media import unavailable"})
        if path=="/api/media/waveform":
            self.close_connection=True
            if not self.app_allowed(True,"Media"):
                return self.rss_json(403,{"error":"Forbidden"})
            try:
                from apps.media import backend as media
                if self.headers.get("Content-Type")!="application/octet-stream" or urlsplit(self.path).query:
                    raise ValueError("Invalid waveform request")
                self.connection.settimeout(30)
                result=media.waveform(self.rfile,self.body_length(media.WAVE_BYTES,"Invalid waveform request"),self.check_import_connection)
                return self.rss_json(200,result)
            except (ValueError,TypeError,OverflowError) as e:
                return self.rss_json(400,{"error":str(e)[:180]})
            except TimeoutError:
                return self.rss_json(408,{"error":"Waveform analysis timed out"})
            except Exception:
                return self.rss_json(503,{"error":"Waveform unavailable"})
        if path=="/api/media/edit":
            from apps.media import backend as media
            self.close_connection=True
            if not self.app_allowed(True,"Media"):
                return self.rss_json(403,{"error":"Forbidden"})
            try:
                if self.headers.get("Content-Type")!="application/octet-stream":
                    raise ValueError("Invalid media request")
                self.connection.settimeout(30)
                # Keep the completed file open while its private job directory is removed.
                with ExitStack() as files:
                    result,kind=media.edit(self.rfile,self.body_length(error="Invalid media request"),urlsplit(self.path).query,
                                           check_active=self.check_import_connection,
                                           read_output=lambda path: files.enter_context(path.open("rb")))
                    return self.reply(200,result,kind)
            except (ValueError,TypeError,OverflowError) as e:
                return self.rss_json(400,{"error":str(e)[:180]})
            except TimeoutError:
                return self.rss_json(408,{"error":"Media upload timed out. Retry the edit."})
            except Exception:
                return self.rss_json(503,{"error":"Local media processing unavailable."})
        if path in ("/api/planner/live_start","/api/planner/live_push","/api/planner/live_finish","/api/planner/live_cancel"):
            self.close_connection=True
            if not self.app_allowed(True,"Planner"):return self.rss_json(403,{"error":"Forbidden"})
            try:
                self.connection.settimeout(10)
                data=self.json_body(90000,"Invalid live transcription request",require_type=True,timeout=10)
                from apps.planner import live
                def check_live_connection():
                    try:self.check_import_connection()
                    except ValueError:raise ValueError("Live transcription cancelled") from None
                result=live.action(path.rsplit("/",1)[-1],data,check_live_connection)
                return self.rss_json(200,result)
            except (ValueError,TypeError,OverflowError) as e:
                return self.rss_json(400,{"error":str(e)[:180]})
            except Exception:
                return self.rss_json(503,{"error":"Live transcription unavailable"})
        if path.startswith("/api/planner/"):
            if not self.app_allowed(True,"Planner"):return self.rss_json(403,{"error":"Forbidden"})
            try:
                d=self.json_body(128*1024*1024 if path=="/api/planner/restore_backup" else 36*1024*1024 if path=="/api/planner/save" else 4*1024*1024)
                if path=="/api/planner/image_import":
                    self.close_connection=True
                    if set(d)!={"url"}:raise ValueError("Invalid image URL")
                    from shared import public_http as downloader
                    import base64
                    kinds={kind:kind for kind in ("image/png","image/jpeg","image/webp","image/gif")}
                    try:
                        raw,_,meta=downloader.fetch(d["url"],budget=12,media_types=kinds,max_bytes=notes.features.MAX_IMAGE,check_active=self.check_import_connection)
                    except (OSError,ValueError):
                        raise ValueError("Unable to download a supported image (PNG, JPEG, WebP or GIF, up to 8 MiB)") from None
                    encoded=base64.b64encode(raw).decode("ascii")
                    kind=meta["content_type"]
                    notes.features.validate_image(kind,encoded)
                    return self.rss_json(200,{"mime":kind,"data":encoded})
                if path=="/api/planner/transcribe":
                    self.close_connection=True
                    import os
                    from apps.planner import live
                    epoch=live.foreground()
                    if os.environ.get("PEA_NATIVE_DIR") and not epoch:
                        raise ValueError("Transcription requires the foreground Notes editor")
                    def check_transcription():
                        try:self.check_import_connection()
                        except (OSError,ValueError):raise ValueError("Transcription cancelled") from None
                        if epoch and live.foreground()!=epoch:raise ValueError("Transcription cancelled")
                    return self.rss_json(200,notes.action("transcribe",d,check_transcription))
                return self.rss_json(200,notes.action(path.rsplit("/",1)[-1],d))
            except sqlite3.IntegrityError:return self.rss_json(409,{"error":"Note or folder already exists, or the request conflicts with existing data."})
            except (ValueError,TypeError,KeyError,OverflowError) as e:return self.rss_json(400,{"error":str(e)[:180]})
            except Exception:return self.rss_json(503,{"error":"Notes unavailable"})
        if not self.path.startswith("/api/rss/"): return self.reply(404,b"Not found")
        if not self.app_allowed(True): return self.rss_json(403,{"error":"Forbidden"})
        try:
            d=self.json_body(32*1024*1024 if path=="/api/rss/restore" else 2*1024*1024 if path=="/api/rss/import" else 65536)
            return self.rss_json(200,rss.action(self.path.rsplit("/",1)[-1],d))
        except (ValueError,TypeError,KeyError,OverflowError) as e:
            return self.rss_json(400,{"error":str(e)[:180]})
        except Exception:
            return self.rss_json(503,{"error":"Reader error"})
    def do_GET(self):
        """Serve local reads, canonical redirects and conditional shell responses for allowed hosts."""
        if self.headers.get("Host") not in HOSTS:
            return self.reply(403,b"Forbidden")
        raw_path=urlsplit(self.path).path
        path = routes.canonical_path(raw_path)
        if re.fullmatch(r"/api/planner/image/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}",path):return self.note_image(path)
        if path.startswith("/api/rss/media/"):
            if self.headers.get("Sec-Fetch-Site") not in (None,"same-origin","none") or self.headers.get("Origin") not in (None,"http://"+self.headers.get("Host","")):return self.reply(403,b"Forbidden")
            try:
                match=re.fullmatch(r"/api/rss/media/(\d{1,15})/([0-9a-f]{32})",path)
                if not match:raise ValueError("Invalid resource")
                raw,kind,meta=rss.get_article_media(int(match[1]),match[2],self.headers.get("Range"),self.check_import_connection)
            except Exception:return self.reply(404,b"Media unavailable")
            self.send_response(meta.get("status",200))
            self.send_header("Content-Type",kind)
            self.send_header("Content-Length",str(len(raw)))
            if meta.get("content_range"):
                self.send_header("Content-Range",meta["content_range"])
                self.send_header("Accept-Ranges","bytes")
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Cross-Origin-Resource-Policy","same-origin")
            self.send_header("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; sandbox")
            self.end_headers()
            try:self.wfile.write(raw)
            except (BrokenPipeError,ConnectionResetError):pass
            return
        if path.startswith(("/api/rss/image/","/api/rss/icon/")):
            if self.headers.get("Sec-Fetch-Site") not in (None,"same-origin","none"):return self.reply(403,b"Forbidden")
            try:
                raw,kind=(rss.get_icon if path.startswith("/api/rss/icon/") else rss.get_image)(int(path.rsplit("/",1)[-1]))
                return self.reply(200,raw,kind,"private, no-cache")
            except Exception:return self.reply(404,b"Image unavailable")
        if path.startswith("/api/planner/audio/"):return self.recording_audio(path)
        if path == "/api/planner/state":
            if not self.app_allowed(app="Planner"):return self.rss_json(403,{"error":"Forbidden"})
            try:return self.rss_json(200,notes.state())
            except Exception:return self.rss_json(503,{"error":"Notes unavailable"})
        if path == "/api/rss/state":
            if not self.app_allowed(): return self.rss_json(403,{"error":"Forbidden"})
            try: return self.rss_json(200,rss.state())
            except Exception: return self.rss_json(503,{"error":"Reader error"})
        if path in ("/api/device/ping","/api/ping"):
            if self.headers.get("Sec-Fetch-Site")=="cross-site" or self.headers.get("X-Local-Device")!="ping" and self.headers.get("X-Phone-Monitor")!="ping":
                return self.reply(403,b"Forbidden")
            return self.reply(200,json.dumps(monitor.ping_sample()).encode(),"application/json")
        if path in ("/api/device/status","/api/status"):
            if self.headers.get("Sec-Fetch-Site") == "cross-site":
                return self.reply(403,b"Forbidden")
            # Read-only. Never cache live data or disclose personal identifiers.
            try: return self.reply(200,json.dumps(monitor.snapshot(), allow_nan=False).encode(),"application/json")
            except Exception: return self.reply(503,b'{"error":"Data unavailable"}',"application/json")
        redirects={p.rstrip("/"):p for p in routes.pages(android="/nfc/" in PUBLIC) if p!="/"}
        redirects.update({"/apps":"/","/apps/":"/","/apps/index.html":"/","/index.html":"/"})
        target=redirects.get(path,path)
        if target!=raw_path and target in PUBLIC:
            self.send_response(308)
            self.send_header("Location",target+("?" + urlsplit(self.path).query if urlsplit(self.path).query else ""))
            self.send_header("Content-Length","0")
            self.end_headers()
            return
        file = PUBLIC.get(path)
        if file is None and path.startswith(("/shared/fonts/","/shared/icons/","/fonts/","/icons/")):
            group,name=path.rsplit("/",2)[-2:]
            if "/" not in name and name not in ("",".",".."):
                candidate=ROOT/"shared"/group/name
                if candidate.is_file() and candidate.suffix in (".ttf",".png"):file=candidate
        if file is None or not file.is_file() or file.suffix not in TYPES:
            return self.reply(404,b"Not found")
        cache="private, max-age=86400" if os.environ.get("PEA_NATIVE_DIR") and file.suffix in (".css",".js",".ttf",".woff",".woff2") and path!="/sw.js" else "no-cache"
        return self.shell_asset(path,file,cache)
    def log_message(self,*args): pass
if __name__ == "__main__":
    print(f"Local Apps: http://127.0.0.1:{PORT}",flush=True)
    threading.Thread(target=rss.background_loop,daemon=True,name="rss-refresh").start()
    threading.Thread(target=reminders.loop,daemon=True,name="notes-reminders").start()
    ThreadingHTTPServer(("127.0.0.1",PORT),Handler).serve_forever()
