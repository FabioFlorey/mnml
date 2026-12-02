#!/usr/bin/env python3
import json, pathlib, threading, select, socket, tempfile, shutil, struct, re, os
from contextlib import ExitStack
from shared import backup as archive_file
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from apps.monitor import backend as monitor
# Android's isolated runtime can configure these loaders before admitting
# HTTP. The desktop/Termux path retains its ordinary eager imports.
class _BackendRef:
    def __init__(self,loader):self.loader=loader
    def __getattr__(self,name):return getattr(self.loader(),name)

if os.environ.get("PEA_LAZY_BACKENDS")=="1":
    rss=notes=reminders=None
else:
    from apps.rss import backend as rss
    from apps.notes import backend as notes
    from apps.notes import reminders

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
PUBLIC = {url: ROOT / file for url,file in {'/': 'apps/launcher/index.html', '/launcher.js': 'apps/launcher/launcher.js', '/launcher.css': 'apps/launcher/launcher.css', '/settings/': 'apps/settings/index.html', '/settings/settings.css': 'apps/settings/settings.css', '/settings/settings.js': 'apps/settings/settings.js', '/monitor/': 'apps/monitor/index.html', '/monitor/monitor.js': 'apps/monitor/monitor.js', '/monitor/monitor.css': 'apps/monitor/monitor.css', '/rss/': 'apps/rss/index.html', '/rss/settings/': 'apps/rss/settings.html', '/rss/manage/': 'apps/rss/manage.html', '/rss/search/': 'apps/rss/search.html', '/rss/bookmarks/': 'apps/rss/bookmarks.html', '/rss/article/': 'apps/rss/article.html', '/rss/category/': 'apps/rss/category.html', '/rss/history/': 'apps/rss/history.html', '/rss/rss.js': 'apps/rss/rss.js', '/rss/rss.css': 'apps/rss/rss.css', '/shared/base.css': 'shared/base.css', '/shared/theme.js': 'shared/theme.js', '/shared/ui.js': 'shared/ui.js', '/shared/icons.js': 'shared/icons.js', '/manifest.webmanifest': 'manifest.webmanifest', '/sw.js': 'sw.js', '/app.js': 'apps/monitor/monitor.js', '/apps/index.js': 'shared/theme.js', '/style.css': 'shared/legacy.css'}.items()}
PUBLIC.update({url:ROOT/file for url,file in {
    "/shared/i18n.js":"shared/i18n.js",
    "/instruments/":"apps/instruments/index.html",
    "/points/":"apps/points/index.html",
    "/points/points.js":"apps/points/points.js",
    "/points/points.css":"apps/points/points.css",
    "/instruments/instruments.js":"apps/instruments/instruments.js",
    "/instruments/heart-engine.js":"apps/instruments/heart-engine.js",
    "/instruments/heart-worker.js":"apps/instruments/heart-worker.js",
    "/instruments/communicator.js":"apps/instruments/communicator.js",
    "/instruments/heart.js":"apps/instruments/heart.js",
    "/instruments/measurements.js":"apps/instruments/measurements.js",
    "/instruments/dipole.js":"apps/instruments/dipole.js",
    "/instruments/magnetic-localize.js":"apps/instruments/magnetic-localize.js",
    "/shared/reading.js":"shared/reading.js",
    "/shared/instrument-geometry.js":"shared/instrument-geometry.js",
    "/games/":"apps/games/index.html",
    "/notes/live-worklet.js":"apps/notes/live-worklet.js",
    "/games/tetris/":"apps/games/tetris.html",
    "/games/projections/":"apps/games/tetris.html",
    "/games/projections.js":"apps/games/projections.js",
    "/games/tetris.css":"apps/games/tetris.css",
    "/games/tetris-engine.js":"apps/games/tetris-engine.js",
    "/games/tetris.js":"apps/games/tetris.js",
    "/games/dice/":"apps/games/dice.html",
    "/games/dice.js":"apps/games/dice.js",
    "/games/dice-engine.js":"apps/games/dice-engine.js",
    "/games/vendor/cannon-es.js":"apps/games/vendor/cannon-es.js",
    "/games/dice.css":"apps/games/dice.css",
    "/codes/":"apps/codes/index.html",
    "/codes/codes.css":"apps/codes/codes.css",
    "/codes/codes.js":"apps/codes/codes.js",
    "/codes/cards.js":"apps/codes/cards.js",
    "/codes/engine.js":"apps/codes/engine.js",
    "/codes/vendor/zxing.min.js":"apps/codes/vendor/zxing.min.js",
    "/codes/vendor/bwip-js.min.js":"apps/codes/vendor/bwip-js.min.js",
    "/shared/backup.js":"shared/backup.js",
    "/media/":"apps/media/index.html",
    "/media/media.css":"apps/media/media.css",
    "/media/media.js":"apps/media/media.js",
    "/media/colors.js":"apps/media/colors.js",
    "/media/presets.js":"apps/media/presets.js",
    "/media/grading.js":"apps/media/grading.js",
    "/media/timeline.js":"apps/media/timeline.js",
    "/media/waveform.js":"apps/media/waveform.js",
    "/media/audio-preview.js":"apps/media/audio-preview.js",
    "/media/audio-worklet.js":"apps/media/audio-worklet.js",
    "/media/subtitles.js":"apps/media/subtitles.js",
    "/media/capture.js":"apps/media/capture.js",
    "/media/source.js":"apps/media/source.js",
    "/media/spool.js":"apps/media/spool.js",
    "/notes/":"apps/notes/index.html",
    "/notes/edit/":"apps/notes/edit.html",
    "/notes/settings/":"apps/notes/settings.html",
    "/notes/notes.js":"apps/notes/notes.js",
    "/notes/notes.css":"apps/notes/notes.css",
    "/notes/offline.js":"apps/notes/offline.js",
    "/notes/history.js":"apps/notes/history.js",
    "/notes/media.js":"apps/notes/media.js",
    "/notes/audio.js":"apps/notes/audio.js",
    "/notes/blocks.js":"apps/notes/blocks.js",
    "/notes/reminder-editor.js":"apps/notes/reminder-editor.js",
    "/notes/reminders/":"apps/notes/reminders.html",
    "/notes/search/":"apps/notes/search.html",
    "/notes/folders/":"apps/notes/folders.html",
}.items()})
class Handler(BaseHTTPRequestHandler):
    def reply(self,status,body,kind="text/plain; charset=utf-8",cache="no-store",filename=None):
        self.send_response(status)
        stream=hasattr(body,"read")
        length=body.seek(0,2) if stream else len(body)
        if stream:body.seek(0)
        self.send_header("Content-Type",kind); self.send_header("Content-Length",str(length))
        self.send_header("Cache-Control",cache)
        if filename is not None:self.send_header("X-Media-Filename",filename)
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        policy="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        if urlsplit(self.path).path=="/notes/edit/" and kind.startswith("text/html"):
            policy=policy.replace("img-src 'self' data:","img-src 'self' data: https: http:; media-src 'self' data: blob: https: http:; frame-src https://www.youtube-nocookie.com")
        if urlsplit(self.path).path=="/media/" and kind.startswith("text/html"):
            policy=policy.replace("img-src 'self' data:","img-src 'self' data: blob:; media-src 'self' blob:")
        if urlsplit(self.path).path=="/instruments/" and kind.startswith("text/html"):
            policy=policy.replace("img-src 'self' data:","img-src 'self' data: blob:")+"; media-src 'self' blob:"
        self.send_header("Content-Security-Policy",policy)
        self.end_headers()
        try:
            if stream:shutil.copyfileobj(body,self.wfile,256*1024)
            else:self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError): pass
    def app_allowed(self,post=False,app="RSS"):
        host=self.headers.get("Host")
        return host in HOSTS and self.headers.get("X-Local-"+app)=="1" and self.headers.get("Sec-Fetch-Site") not in ("cross-site","same-site") and (not post or self.headers.get("Origin")==f"http://{host}")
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
        self.close_connection=True
        if not self.app_allowed(True,app):return self.rss_json(403,{"error":"Forbidden"})
        if not BACKUP_LOCK.acquire(blocking=False):return self.rss_json(409,{"error":"Another backup operation is running"})
        try:
            self.connection.settimeout(30)
            length=int(self.headers.get("Content-Length",0))
            with tempfile.TemporaryFile() as file:
                if not restore:
                    if length:raise ValueError("Unexpected export body")
                    if app=="Notes":
                        with notes.db() as c:notes.features.backup(c,file)
                    else:
                        with rss.db() as c:rss.advanced.export_backup(c,file)
                    return self.reply(200,file,"application/json")
                if self.headers.get("X-Confirm-Restore")!="1":raise ValueError("Confirmation required")
                if self.headers.get("Content-Type")!="application/json":raise ValueError("Unsupported backup format")
                if not 0<length<=archive_file.MAX_BYTES:raise ValueError("Backup exceeds the supported file size")
                while length:
                    chunk=self.rfile.read(min(length,256*1024))
                    if not chunk:raise ValueError("Incomplete backup")
                    file.write(chunk);length-=len(chunk)
                if app=="Notes":
                    with archive_file.read(file,notes.features.BACKUP_FORMAT,notes.features.BACKUP_TABLES,reminders=True,optional_tables=notes.features.OPTIONAL_TABLES) as data:
                        result=notes.action("restore_backup",{"confirm":True,"backup":data})
                else:
                    with archive_file.read(file,rss.advanced.BACKUP_FORMAT,rss.advanced.TABLES) as data:
                        result=rss.action("restore",data)
                return self.rss_json(200,result)
        except (ValueError,TypeError,KeyError,OverflowError,sqlite3.IntegrityError,RecursionError):
            return self.rss_json(400,{"error":"Invalid, incomplete or oversized backup"})
        except (OSError,sqlite3.Error):
            return self.rss_json(503,{"error":"Backup unavailable. Check free space and retry."})
        finally:BACKUP_LOCK.release()

    def save_recording(self):
        self.close_connection=True
        if not self.app_allowed(True,"Notes"):return self.rss_json(403,{"error":"Forbidden"})
        try:
            self.connection.settimeout(30)
            total=int(self.headers.get("Content-Length","0"))
            if self.headers.get("Content-Type")!="application/octet-stream" or total<5:raise ValueError("Invalid recording upload")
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

    def recording_audio(self,path):
        self.close_connection=True
        if self.headers.get("Sec-Fetch-Site") not in (None,"same-origin","none") or self.headers.get("Origin") not in (None,"http://"+self.headers.get("Host","")):
            return self.reply(403,b"Forbidden")
        try:
            aid=notes.features.uid(path.rsplit("/",1)[-1])
            with notes.db() as c:
                c.execute("BEGIN")
                row=c.execute("SELECT mime,length(data) size FROM note_assets WHERE id=?",(aid,)).fetchone()
                if not row or row["mime"]!="audio/webm":return self.reply(404,b"Recording unavailable")
                streamed=row["size"]==0
                total=notes.features.audio_size(c,aid) if streamed else row["size"]
                if not total:return self.reply(404,b"Recording unavailable")
                start,end=0,total-1
                request=self.headers.get("Range")
                if request:
                    match=re.fullmatch(r"bytes=(\d*)-(\d*)",request)
                    if match and (match[1] or match[2]):
                        if match[1]:
                            start=int(match[1]);end=min(end,int(match[2])) if match[2] else end
                        else:start=max(0,total-int(match[2]))
                    if not match or not (match[1] or match[2]) or not 0<=start<=end<total:
                        self.send_response(416);self.send_header("Content-Range",f"bytes */{total}");self.send_header("Content-Length","0");self.end_headers();return
                self.send_response(206 if request else 200)
                self.send_header("Content-Type","audio/webm")
                self.send_header("Accept-Ranges","bytes")
                self.send_header("Content-Length",str(end-start+1))
                if request:self.send_header("Content-Range",f"bytes {start}-{end}/{total}")
                self.send_header("Cache-Control","no-store")
                self.send_header("X-Content-Type-Options","nosniff")
                self.send_header("Cross-Origin-Resource-Policy","same-origin")
                self.end_headers()
                if streamed:
                    chunk=notes.features.AUDIO_CHUNK
                    for part,data in c.execute("SELECT part,data FROM note_audio_chunks WHERE asset_id=? AND part BETWEEN ? AND ? ORDER BY part",(aid,start//chunk,end//chunk)):
                        self.wfile.write(data[max(0,start-part*chunk):min(len(data),end+1-part*chunk)])
                else:
                    raw=c.execute("SELECT data FROM note_assets WHERE id=?",(aid,)).fetchone()[0]
                    self.wfile.write(raw[start:end+1])
        except (BrokenPipeError,ConnectionResetError,TimeoutError):pass
        except (ValueError,TypeError,OverflowError):return self.reply(404,b"Recording unavailable")

    def note_image(self,path):
        self.close_connection=True
        if not self.app_allowed(False,"Notes"):
            return self.reply(403,b"Forbidden")
        try:
            nid,aid=(notes.features.uid(v) for v in path.rsplit("/",2)[-2:])
            with notes.db() as c:
                c.execute("BEGIN")
                row=c.execute("SELECT rowid,mime,length(data) size FROM note_assets WHERE note_id=? AND id=?",(nid,aid)).fetchone()
                if not row or row["mime"] not in ("image/png","image/jpeg","image/webp","image/gif") or not row["size"]:
                    return self.reply(404,b"Attachment unavailable")
                total=row["size"]
                start,end=0,total-1
                request=self.headers.get("Range")
                if request:
                    match=re.fullmatch(r"bytes=(\d{0,12})-(\d{0,12})",request)
                    if match and (match[1] or match[2]):
                        if match[1]:
                            start=int(match[1]);end=min(end,int(match[2])) if match[2] else end
                        else:start=max(0,total-int(match[2]))
                    if not match or not (match[1] or match[2]) or not 0<=start<=end<total:
                        self.send_response(416);self.send_header("Content-Range",f"bytes */{total}");self.send_header("Content-Length","0");self.end_headers();return
                # blobopen keeps the data in SQLite's bounded page cache.
                with c.blobopen("note_assets","data",row["rowid"],readonly=True) as blob:
                    self.send_response(206 if request else 200)
                    self.send_header("Content-Type",row["mime"])
                    self.send_header("Content-Length",str(end-start+1))
                    self.send_header("Accept-Ranges","bytes")
                    if request:self.send_header("Content-Range",f"bytes {start}-{end}/{total}")
                    self.send_header("Cache-Control","no-store")
                    self.send_header("X-Content-Type-Options","nosniff")
                    self.send_header("Cross-Origin-Resource-Policy","same-origin")
                    self.end_headers();blob.seek(start);remaining=end-start+1
                    while remaining:
                        data=blob.read(min(remaining,65536))
                        if not data:break
                        self.wfile.write(data);remaining-=len(data)
        except (BrokenPipeError,ConnectionResetError,TimeoutError):pass
        except (ValueError,TypeError,OverflowError):return self.reply(404,b"Attachment unavailable")

    def do_POST(self):
        path=urlsplit(self.path).path
        if path=="/api/notes/audio_save":return self.save_recording()
        if path in ("/api/notes/backup_file","/api/notes/restore_file","/api/rss/backup_file","/api/rss/restore_file"):
            return self.backup_file("Notes" if path.startswith("/api/notes/") else "RSS",path.endswith("/restore_file"))
        if path=="/api/media/import":
            from apps.media import backend as media, youtube
            self.close_connection=True
            if not self.app_allowed(True,"Media"):
                return self.rss_json(403,{"error":"Forbidden"})
            try:
                self.connection.settimeout(10)
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=8192 or self.headers.get("Content-Type")!="application/json":
                    raise ValueError("Invalid media import")
                size_mib=int(self.headers.get("X-Media-Import-MiB","128"))
                if not 1<=size_mib<=128:raise ValueError("Invalid import limit")
                limit=size_mib*1024*1024
                payload=json.loads(self.rfile.read(n))
                if not isinstance(payload,dict):
                    raise ValueError("Invalid media URL")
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
                result=media.waveform(self.rfile,int(self.headers.get("Content-Length","0")),self.check_import_connection)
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
                    result,kind=media.edit(self.rfile,int(self.headers.get("Content-Length","0")),urlsplit(self.path).query,
                                           check_active=self.check_import_connection,
                                           read_output=lambda path: files.enter_context(path.open("rb")))
                    return self.reply(200,result,kind)
            except (ValueError,TypeError,OverflowError) as e:
                return self.rss_json(400,{"error":str(e)[:180]})
            except TimeoutError:
                return self.rss_json(408,{"error":"Media upload timed out. Retry the edit."})
            except Exception:
                return self.rss_json(503,{"error":"Local media processing unavailable."})
        if path in ("/api/notes/live_start","/api/notes/live_push","/api/notes/live_finish","/api/notes/live_cancel"):
            self.close_connection=True
            if not self.app_allowed(True,"Notes"):return self.rss_json(403,{"error":"Forbidden"})
            try:
                self.connection.settimeout(10)
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=90000 or self.headers.get("Content-Type")!="application/json":
                    raise ValueError("Invalid live transcription request")
                data=json.loads(self.rfile.read(n))
                if not isinstance(data,dict):raise ValueError("Invalid live transcription request")
                from apps.notes import live
                def check_live_connection():
                    try:self.check_import_connection()
                    except ValueError:raise ValueError("Live transcription cancelled") from None
                result=live.action(path.rsplit("/",1)[-1],data,check_live_connection)
                return self.rss_json(200,result)
            except (ValueError,TypeError,OverflowError) as e:
                return self.rss_json(400,{"error":str(e)[:180]})
            except Exception:
                return self.rss_json(503,{"error":"Live transcription unavailable"})
        if path.startswith("/api/notes/"):
            if not self.app_allowed(True,"Notes"):return self.rss_json(403,{"error":"Forbidden"})
            try:
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=(128*1024*1024 if path=="/api/notes/restore_backup" else 36*1024*1024 if path=="/api/notes/save" else 4*1024*1024):raise ValueError("Invalid request length")
                d=json.loads(self.rfile.read(n))
                if not isinstance(d,dict):raise ValueError("Invalid request")
                if path=="/api/notes/transcribe":
                    self.close_connection=True
                    import os
                    from apps.notes import live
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
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=(32*1024*1024 if self.path=="/api/rss/restore" else 2*1024*1024 if self.path=="/api/rss/import" else 65536): raise ValueError("Invalid request length")
            d=json.loads(self.rfile.read(n))
            if not isinstance(d,dict): raise ValueError("Invalid request")
            return self.rss_json(200,rss.action(self.path.rsplit("/",1)[-1],d))
        except (ValueError,TypeError,KeyError,OverflowError) as e:
            return self.rss_json(400,{"error":str(e)[:180]})
        except Exception:
            return self.rss_json(503,{"error":"Reader error"})
    def do_GET(self):
        if self.headers.get("Host") not in HOSTS:
            return self.reply(403,b"Forbidden")
        path = urlsplit(self.path).path
        if re.fullmatch(r"/api/notes/image/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}",path):return self.note_image(path)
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
        if path.startswith("/api/notes/audio/"):return self.recording_audio(path)
        if path == "/api/notes/state":
            if not self.app_allowed(app="Notes"):return self.rss_json(403,{"error":"Forbidden"})
            try:return self.rss_json(200,notes.state())
            except Exception:return self.rss_json(503,{"error":"Notes unavailable"})
        if path == "/api/rss/state":
            if not self.app_allowed(): return self.rss_json(403,{"error":"Forbidden"})
            try: return self.rss_json(200,rss.state())
            except Exception: return self.rss_json(503,{"error":"Reader error"})
        if path in ("/api/monitor/ping","/api/ping"):
            if self.headers.get("Sec-Fetch-Site")=="cross-site" or self.headers.get("X-Phone-Monitor")!="ping":
                return self.reply(403,b"Forbidden")
            return self.reply(200,json.dumps(monitor.ping_sample()).encode(),"application/json")
        if path in ("/api/monitor/status","/api/status"):
            if self.headers.get("Sec-Fetch-Site") == "cross-site":
                return self.reply(403,b"Forbidden")
            # Read-only. Never cache live data or disclose personal identifiers.
            try: return self.reply(200,json.dumps(monitor.snapshot(), allow_nan=False).encode(),"application/json")
            except Exception: return self.reply(503,b'{"error":"Data unavailable"}',"application/json")
        redirects={"/media":"/media/","/notes/reminders":"/notes/reminders/","/notes/search":"/notes/search/","/notes/folders":"/notes/folders/","/notes":"/notes/","/notes/edit":"/notes/edit/","/notes/settings":"/notes/settings/","/apps":"/","/apps/":"/","/apps/index.html":"/","/index.html":"/","/monitor":"/monitor/","/instruments":"/instruments/","/rss":"/rss/","/rss/settings":"/rss/settings/","/rss/manage":"/rss/manage/","/rss/search":"/rss/search/","/rss/bookmarks":"/rss/bookmarks/","/rss/article":"/rss/article/","/rss/category":"/rss/category/","/rss/history":"/rss/history/"}
        if path in redirects:
            self.send_response(308)
            self.send_header("Location",redirects[path])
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
        with file.open("rb") as source:
            return self.reply(200,source,TYPES[file.suffix],cache)
    def log_message(self,*args): pass
if __name__ == "__main__":
    print(f"Local Apps: http://127.0.0.1:{PORT}",flush=True)
    threading.Thread(target=rss.background_loop,daemon=True,name="rss-refresh").start()
    threading.Thread(target=reminders.loop,daemon=True,name="notes-reminders").start()
    ThreadingHTTPServer(("127.0.0.1",PORT),Handler).serve_forever()
