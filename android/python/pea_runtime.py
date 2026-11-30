"""Embedded PEA runtime. All HTTP requests require the app's private session cookie."""
import hmac
import json
import os
import pathlib
import shutil
import socket
import tempfile
import logging
import threading
import time
from http.cookies import SimpleCookie, CookieError
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit

_server = None
_prepared = False
_notes_lock = threading.RLock()
_rss_lock = threading.Lock()
_lock = threading.Lock()
PORT = 18764
HOST = f"127.0.0.1:{PORT}"

def reset_transient(data_dir):
    """Clear only the dedicated, app-owned temporary job directory."""
    scratch=pathlib.Path(data_dir)/"pea-transient-jobs"
    if scratch.is_symlink():raise RuntimeError("Invalid transient directory")
    if scratch.exists():shutil.rmtree(scratch)
    scratch.mkdir(mode=0o700)
    return scratch

def prepare(data_dir, native_dir):
    global _prepared, notes, reminders, rss, system, notify, remove
    with _lock:
        if _prepared:return
        data = pathlib.Path(data_dir) / "pea-data"
        data.mkdir(mode=0o700, parents=True, exist_ok=True)
        if native_dir:
            logging.getLogger().setLevel(logging.WARNING)
            # This directory belongs only to transient Python media jobs, never user data.
            tempfile.tempdir=str(reset_transient(data_dir))
            os.environ["PEA_NATIVE_DIR"]=str(native_dir)
        from apps.notes import backend as notes, reminders, transcription
        from apps.rss import backend as rss
        notes.DB = data / "notes.sqlite3"
        rss.DB = data / "rss.sqlite3"
        from java import jclass
        system = jclass("local.pea.preview.AndroidSystem")
        def notify(row):
            if not system.postReminder(reminders.notification_id(row["note_id"],row["id"]),row["title"] or row["note_title"] or "Reminder",row["description"] or row["note_title"],row["note_id"],row["id"],row["delivery"]):
                raise RuntimeError("Notifications unavailable")
        def remove(nid,bid):
            system.removeReminder(reminders.notification_id(nid,bid))
        def test():
            if not system.postReminder("notes-test","Notes","Reminder notification test","","",0):
                raise ValueError("Enable notifications in Android app settings")
            return {"ok":True}
        rss.alert_sender = lambda key,item,title,source: system.postRssAlert(key,item,title,source)
        reminders.remove = remove
        reminders.test_notification = test
        _prepared=True

def start(data_dir,native_dir,token):
    global _server
    prepare(data_dir,native_dir)
    with _lock:
        if _server is not None:raise RuntimeError('Runtime already started')
        import server
        from apps.monitor import backend as monitor
        server.HOSTS = {HOST}
        for path, file in {"/nfc/":"apps/nfc/index.html", "/nfc/nfc.js":"apps/nfc/nfc.js", "/nfc/nfc.css":"apps/nfc/nfc.css"}.items():
            server.PUBLIC[path.strip()] = server.ROOT / file
        missing = [url for url, file in server.PUBLIC.items() if not file.is_file()]
        if missing:
            raise RuntimeError("Missing packaged assets: " + ", ".join(missing))
        monitor.SYSTEM = json.loads(str(system.systemJson()))
        monitor.memory = lambda: json.loads(str(system.memoryJson()))
        monitor.battery = lambda: json.loads(str(system.batteryJson()))
        monitor.route_info = lambda: json.loads(str(system.networkJson()))
        monitor.network = monitor.route_info
        monitor.uptime = lambda: system.uptimeSeconds()
        monitor.ping_sample = lambda: json.loads(str(system.pingJson()))
        # The server is reused verbatim except for stronger authentication and
        # a native-app CSP which cannot load external frames.
        class Handler(server.Handler):
            def authenticated(self):
                if self.headers.get("Host") != HOST or self.headers.get("Sec-Fetch-Site") in ("cross-site","same-site"):
                    return False
                try:
                    c=SimpleCookie(self.headers.get("Cookie",""))
                    supplied=c["pea_session"].value
                    return hmac.compare_digest(supplied,token)
                except (KeyError,ValueError,TypeError,CookieError):
                    return False
            def setup(self):
                super().setup()
                self.connection.settimeout(30)
            def do_GET(self):
                if not self.authenticated():
                    self.close_connection=True
                    return self.reply(403,b"Forbidden")
                return super().do_GET()
            def do_POST(self):
                if not self.authenticated():
                    self.close_connection=True
                    return self.reply(403,b"Forbidden")
                path=urlsplit(self.path).path
                try:return super().do_POST()
                finally:
                    action=path.rsplit("/",1)[-1]
                    try:
                        if path.startswith("/api/notes/") and action in ("save","audio_save","delete","duplicate","revision","reminder_control","reminder_test","restore_backup","restore_file"):
                            deliver_reminders()
                        elif path.startswith("/api/rss/") and action in ("preferences","restore","restore_file"):
                            schedule_rss()
                    except Exception as error:diagnostic("Android scheduling failed",error)
            def send_header(self,name,value):
                if name=="Content-Security-Policy":
                    value=value.replace("frame-src https://www.youtube-nocookie.com","frame-src 'none'")
                super().send_header(name,value)
        http = LocalServer(("127.0.0.1", PORT), Handler)
        try:
            reschedule()
            http.start()
        except BaseException:
            http.server_close()
            raise
        _server = http
        return True

_diagnostic_lock=threading.Lock()
_diagnostic_times={}
def diagnostic(operation,error):
    """Emit one sanitized warning per operation/error class per minute."""
    key=(operation,type(error).__name__)
    now=time.monotonic()
    with _diagnostic_lock:
        if now-_diagnostic_times.get(key,float("-inf"))<60:return
        if len(_diagnostic_times)>=64:_diagnostic_times.pop(next(iter(_diagnostic_times)))
        _diagnostic_times[key]=now
    logging.warning("%s (%s)",*key)

class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def handle_error(self,request,client_address):
        import sys
        error=sys.exc_info()[1]
        if isinstance(error,(BrokenPipeError,ConnectionResetError,ConnectionAbortedError,TimeoutError)):return
        diagnostic("Local HTTP request failed",error)

    def start(self):
        self.stopping = threading.Event()
        self.worker = threading.Thread(target=self.accept_requests, daemon=True, name="pea-http")
        self.worker.start()

    def accept_requests(self):
        while not self.stopping.is_set():
            self.handle_request()  # Block until a connection arrives.

    def shutdown(self):
        self.stopping.set()
        with socket.create_connection(self.server_address, timeout=2):
            pass
        self.worker.join()

def schedule_notes(deliver=False):
    with _notes_lock:
        if not system.notificationsAllowed():
            system.scheduleReminder(0)
            return
        with notes.db() as c:
            if deliver:
                reminders.tick(c,sender=notify,remover=remove)
            due=c.execute("SELECT MIN(MAX(COALESCE(snooze,next_due),retry_at)) FROM note_reminder_state WHERE COALESCE(snooze,next_due) IS NOT NULL").fetchone()[0]
        system.scheduleReminder(int(due or 0))

def reschedule():
    deliver_reminders()
    schedule_rss()
    rss.deliver_alerts()

def deliver_rss_alerts():
    rss.deliver_alerts()

def schedule_rss():
    with rss.db() as c:cfg=rss.features.preferences(c)
    system.scheduleRss(cfg["background"],bool(cfg["wifi_only"]),bool(cfg["charging_only"]))

def deliver_reminders():
    schedule_notes(deliver=True)

def notification_action(nid,bid,operation,sent):
    if operation not in ("snooze","dismiss") or sent<=0:return False
    with _notes_lock:
        with notes.db() as c:
            c.execute("BEGIN IMMEDIATE")
            row=c.execute("SELECT s.last_sent FROM note_reminder_state s JOIN note_reminder_posted p USING(note_id,block_id) WHERE s.note_id=? AND s.block_id=?",(nid,bid)).fetchone()
            if row is None or row["last_sent"]!=sent:return False
            reminders.control(c,nid,bid,operation)
        remove(nid,bid)
        schedule_notes()
        return True

def refresh_background(task):
    if not _rss_lock.acquire(blocking=False):return
    try:
        with rss.db() as c:
            cfg=rss.features.preferences(c)
            now=time.time()
            due=[fid for fid,deadline in rss.background_deadlines(c,cfg) if deadline<=now] if cfg["background"] else []
        for fid in due:
            if task.isCancelled():break
            with rss.db() as c:cfg=rss.features.preferences(c)
            if not cfg["background"] or not rss.background_allowed(cfg):break
            try:rss.refresh({"id":fid})
            except (OSError,ValueError):pass
    finally:_rss_lock.release()
