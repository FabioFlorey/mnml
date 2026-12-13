"""Embedded PEA runtime. All HTTP requests require the app's private session cookie."""
import hmac
from shared.schedule_contract import NEXT_REMINDER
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
_data = None
_lazy_backends = False
notes = reminders = rss = None
_modules_lock = threading.RLock()
_notes_lock = threading.RLock()
_rss_lock = threading.Lock()
_rss_schedule_lock = threading.Lock()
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

def guard_lock_path(data_dir):
    return pathlib.Path(data_dir)/"pea-native-workers.lock"

def acquire_guard_lock(data_dir,timeout=5):
    """Bound startup wait for any child left by the former runtime."""
    import fcntl
    fd=os.open(guard_lock_path(data_dir),os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
    deadline=time.monotonic()+timeout
    try:
        while True:
            try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB);return fd
            except BlockingIOError:
                if time.monotonic()>=deadline:raise RuntimeError("Previous native worker still active")
                time.sleep(.05)
    except BaseException:
        os.close(fd)
        raise

def fingerprint_grants() -> list:
    """Read the foreground activity capability snapshot, never browser inputs."""
    return json.loads(str(system.plannerGrants())) if hasattr(system,"plannerGrants") else []


def withdraw_private_alerts(c) -> None:
    """Remove obsolete cleartext notifications when a record inherits protection."""
    posted=list(c.execute("SELECT note_id,block_id FROM note_reminder_posted"))
    if posted:
        private=load_notes().privacy.Access(c)
        for nid,bid in posted:
            if nid in private.blocked:
                remove(nid,bid)


def fingerprint_action(operation: str, kind: str, key: str) -> str:
    """Commit a single native approval and withdraw superseded public notifications."""
    module=load_notes()
    with _notes_lock:
        with module.db() as c:
            c.execute("BEGIN IMMEDIATE")
            grant=module.privacy.authenticated(c,str(operation),str(kind),str(key))
            if grant:
                return grant
            withdraw_private_alerts(c)
    try:
        laptop_check_privacy()
    except Exception as error:
        # The local policy is already committed. Do not leave an old projection onscreen.
        diagnostic("Planner pairing refresh failed",error)
    return ""


def load_notes():
    """Initialize Planner once with the native notification and fingerprint providers."""
    global notes,reminders
    with _modules_lock:
        if notes is None:
            from apps.planner import backend as module,reminders as helper
            module.DB=_data/"notes.sqlite3"
            module.privacy.native_grants=fingerprint_grants
            helper.remove=remove
            helper.test_notification=test_notification
            reminders=helper
            notes=module
        return notes

def load_rss():
    global rss
    with _modules_lock:
        if rss is None:
            from apps.rss import backend as module
            module.DB=_data/"rss.sqlite3"
            module.alert_sender=lambda key,item,title,source:system.postRssAlert(key,item,title,source)
            from apps.rss import rendering
            module.website_renderer=lambda url,check_active=None:rendering.render(system.renderRssWebsite,url,check_active)
            import base64
            def decode_thumbnail(raw,icon):
                encoded=system.rssThumbnail(base64.b64encode(raw).decode("ascii"),icon)
                if not encoded:raise ValueError("Unsupported or oversized image")
                return base64.b64decode(str(encoded),validate=True)
            module.native_thumbnail=decode_thumbnail
            rss=module
        return rss

def notify(row):
    """Send only a generic, actionless reminder for a fingerprint-protected owner."""
    with load_notes().db() as c:
        if not notes.privacy.Access(c).visible(row["note_id"]):
            if not system.postReminder(reminders.notification_id(row["note_id"],row["id"]),"Planner","🔒","","",0):
                raise RuntimeError("Notifications unavailable")
            return
    args=(reminders.notification_id(row["note_id"],row["id"]),row["title"] or row["note_title"] or "Reminder",row["description"] or row["note_title"],row["note_id"],row["id"],row["delivery"])
    if row.get("owner_kind") in ("task","event"):args+= (row["owner_kind"],row.get("item") or "")
    if not system.postReminder(*args):raise RuntimeError("Notifications unavailable")

def remove(nid,bid):
    system.removeReminder(reminders.notification_id(nid,bid))

def test_notification():
    if not system.postReminder("notes-test","Notes","Reminder notification test","","",0):
        raise ValueError("Enable notifications in Android app settings")
    return {"ok":True}

def prepare(data_dir, native_dir, guard_workers=False,lazy_backends=False):
    global _prepared,_data,_lazy_backends,system
    with _lock:
        if _prepared:return
        data = pathlib.Path(data_dir) / "pea-data"
        data.mkdir(mode=0o700, parents=True, exist_ok=True)
        if native_dir:
            logging.getLogger().setLevel(logging.WARNING)
            # This directory belongs only to transient Python media jobs, never user data.
            if guard_workers:
                fd=acquire_guard_lock(data_dir)
                try:tempfile.tempdir=str(reset_transient(data_dir))
                finally:os.close(fd)
                os.environ["PEA_NATIVE_GUARD_LOCK"]=str(guard_lock_path(data_dir))
            else:
                tempfile.tempdir=str(reset_transient(data_dir))
            os.environ["PEA_NATIVE_DIR"]=str(native_dir)
        from java import jclass
        system=jclass("local.pea.preview.AndroidSystem")
        _data=data
        _lazy_backends=bool(lazy_backends)
        if _lazy_backends:
            os.environ["PEA_LAZY_BACKENDS"]="1"
        else:
            load_notes()
            load_rss()
        _prepared=True

# This entry point is called only by the non-exported native service.
# None of these methods are exposed as HTTP or WebView bridge actions.
_laptop_guard=threading.RLock()
_laptop_listener=None
_laptop_closing=False

def laptop_start(address,prefix,cert,key,gate=None):
    global _laptop_listener
    from java import jclass
    from apps.planner import laptop
    with _laptop_guard:
        if _laptop_listener is not None:raise RuntimeError("Laptop already connected")
        module=load_notes()
        with module.db() as c:
            cfg=c.execute("SELECT value FROM planner_preferences WHERE key='laptop_minutes'").fetchone()
            minutes=int(cfg[0]) if cfg else 60
        pairing=laptop.Pairing();pairing.begin(minutes)
        # A typed foreground-service capability fails closed on revocation.
        ready=gate.ready if gate is not None else jclass("local.pea.preview.LaptopSession").networkReady
        listener=laptop.Listener(str(address),18771,str(address)+"/"+str(prefix),str(cert),str(key),pairing,module.db,ready)
        listener.after_write=lambda: deliver_reminders()
        _laptop_listener=listener
        threading.Thread(target=listener.serve_forever,kwargs={"poll_interval":.2},daemon=True,name="planner-laptop-tls").start()
        return json.dumps({"url":listener.origin})

def laptop_status():
    with _laptop_guard:
        listener=_laptop_listener
        if listener is None:return '{"state":"off"}'
        state=listener.pairing.status()
        return json.dumps({**state,"url":listener.origin})

def laptop_approve(binding,code):
    with _laptop_guard:
        listener=_laptop_listener
        if listener is None or not listener.network_ready():raise RuntimeError("Pairing unavailable")
        listener.pairing.approve_fingerprint(str(binding),str(code),fingerprint_verified=True)

def laptop_stop():
    global _laptop_listener,_laptop_closing
    with _laptop_guard:
        listener=_laptop_listener
        if listener is not None:
            _laptop_closing=True
            _laptop_listener=None
            try:listener.stop()
            finally:_laptop_closing=False

def laptop_check_privacy():
    from apps.planner import laptop
    with _laptop_guard:
        listener=_laptop_listener
        if listener is None:return
        with listener.pairing.lock:
            if listener.privacy is None:return
            with load_notes().db() as c:
                c.execute("BEGIN")
                changed=not hmac.compare_digest(listener.privacy,laptop.privacy_signature(c))
            if changed:listener.pairing.revoke()
        if changed:laptop_stop()

def start(data_dir,native_dir,token,port=None):
    """Serve the private Android session and reconcile Planner access after each write."""
    global _server,PORT,HOST
    prepare(data_dir,native_dir)
    with _lock:
        if _server is not None:raise RuntimeError('Runtime already started')
        if port is not None:
            from runtime_variant import RUNTIME_PORT
            if port != RUNTIME_PORT:raise ValueError("Invalid Android loopback port for this build")
            PORT=int(port);HOST=f"127.0.0.1:{PORT}"
        import server
        if _lazy_backends:server.configure_backends(load_notes,load_rss)
        from apps.device import backend as monitor
        server.HOSTS = {HOST}
        server.PUBLIC = server.routes.public(server.ROOT,android=True)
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
        # Preserve the existing 15s sampling/cache semantics, including
        # fallback for a native provider failure.
        if hasattr(system,"deviceSnapshotJson"):
            original_snapshot=monitor.snapshot
            native_cache=[None]
            native_lock=threading.Lock()
            def native_snapshot():
                with native_lock:
                    now=time.monotonic()
                    entry=native_cache[0]
                    if entry and now-entry[0]<15:return entry[1]
                    try:result=json.loads(str(system.deviceSnapshotJson()))
                    except Exception:return original_snapshot()
                    if not isinstance(result,dict):return original_snapshot()
                    native_cache[0]=(now,result)
                    return result
            monitor.snapshot=native_snapshot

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
                """Reconcile privacy, existing notifications and background jobs after mutations."""
                if not self.authenticated():
                    self.close_connection=True
                    return self.reply(403,b"Forbidden")
                path=server.routes.canonical_path(urlsplit(self.path).path)
                try:return super().do_POST()
                finally:
                    action=path.rsplit("/",1)[-1]
                    try:
                        if path.startswith("/api/planner/"):
                            if action in ("save","audio_save","revision","planner_save"):
                                with _notes_lock,load_notes().db() as c:
                                    withdraw_private_alerts(c)
                            if action in ("restore_backup","restore_file"):laptop_stop()
                            elif action in ("planner_note_privacy","planner_record_privacy","planner_reminder_privacy","planner_save","planner_delete","planner_delete_reminder","save","audio_save","delete","duplicate","revision"):laptop_check_privacy()
                    except Exception as error:diagnostic("Laptop revocation failed",error)
                    try:
                        if path.startswith("/api/planner/") and action in ("save","audio_save","delete","duplicate","revision","reminder_control","reminder_test","restore_backup","restore_file","planner_save","planner_delete","planner_delete_reminder","planner_examples"):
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
    request_queue_size = 32
    max_workers = 24

    def __init__(self,*args,**kwargs):
        self._slots=threading.BoundedSemaphore(self.max_workers)
        self._admission_lock=threading.Lock()
        self._admitted=0
        self._paused=False
        super().__init__(*args,**kwargs)

    def pause_if_idle(self):
        """Atomically stop new admission only after all accepted work finishes."""
        with self._admission_lock:
            if self._admitted:return False
            self._paused=True
            return True

    def resume_admission(self):
        with self._admission_lock:self._paused=False

    def release_request(self):
        with self._admission_lock:
            self._admitted-=1
            self._slots.release()

    def process_request(self,request,client_address):
        with self._admission_lock:
            admitted=not self._paused and self._slots.acquire(blocking=False)
            if admitted:self._admitted+=1
        if not admitted:
            # Do not create an unbounded thread or block the accept loop.
            # No request data is read or disclosed in this overload reply.
            try:
                request.settimeout(.25)
                request.sendall(b"HTTP/1.0 503 Service Unavailable\r\nConnection: close\r\nRetry-After: 1\r\nContent-Length: 0\r\n\r\n")
            except OSError:pass
            finally:self.shutdown_request(request)
            return
        try:super().process_request(request,client_address)
        except BaseException:
            self.release_request()
            raise

    def process_request_thread(self,request,client_address):
        try:super().process_request_thread(request,client_address)
        finally:self.release_request()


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

def pause_http_if_idle():
    # HTTP workers own foreground jobs. The only detached worker is live
    # Whisper, whose lock is held until its child is reaped. Android retains
    # actual JobService/receiver work independently of the foreground lease.
    import sys
    def busy():
        transcription=sys.modules.get("apps.planner.transcription")
        # A concurrent first import can publish the module before LOCK is
        # initialized. Treat that incomplete state conservatively as busy.
        lock=getattr(transcription,"LOCK",None)
        return (transcription is not None and (lock is None or lock.locked())) or _rss_lock.locked()
    if busy():return False
    if _server is not None and not _server.pause_if_idle():return False
    # A detached live session may have started between the first lock
    # check and the atomic HTTP admission pause. Check again after closing
    # admission, before approving retirement.
    if busy():return False
    lock=os.environ.get("PEA_NATIVE_GUARD_LOCK")
    if lock:
        import fcntl
        fd=os.open(lock,os.O_RDWR|os.O_NOFOLLOW)
        try:
            try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:return False
        finally:os.close(fd)
    return True

def retirement_idle():
    if _laptop_closing:return False
    listener=_laptop_listener
    if listener is not None:
        # A revoked remote capability queues its own listener shutdown.
        # Do not destroy Python until that shutdown has completed.
        listener.network_ready()
        return False
    return pause_http_if_idle() and _laptop_listener is None and not _laptop_closing

def resume_http():
    if _server is not None:_server.resume_admission()

def native_worker_diagnostic():
    """Private pilot instrumentation only; report PID and lock occupancy."""
    import sys,fcntl
    live=sys.modules.get("apps.planner.live")
    pid=0
    if live is not None:
        with live.GUARD:
            if live.SESSION is not None:pid=live.SESSION.process.pid
    busy=False
    lock=os.environ.get("PEA_NATIVE_GUARD_LOCK")
    if lock:
        fd=os.open(lock,os.O_RDWR|os.O_NOFOLLOW)
        try:
            try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:busy=True
        finally:os.close(fd)
    return str(pid)+":"+("busy" if busy else "idle")

def schedule_notes(deliver=False):
    with _notes_lock:
        if not system.notificationsAllowed():
            system.scheduleReminder(0)
            return
        with load_notes().db() as c:
            if deliver:
                reminders.tick(c,sender=notify,remover=remove)
            due=c.execute(NEXT_REMINDER).fetchone()[0]
        system.scheduleReminder(int(due or 0))

def reschedule():
    # A cold, quiescent runtime can restore already committed scheduling
    # metadata through the native read-only planner. Serialize against
    # module initialization; once either database is active, use Python.
    if _lazy_backends:
        with _modules_lock:
            if notes is None and rss is None and system.restoreNativeSchedules():
                return
    deliver_reminders()
    schedule_rss()
    deliver_rss_alerts()

def deliver_rss_alerts():
    load_rss().deliver_alerts()

def schedule_rss():
    # Keep preference snapshots and OS registration in the same serialized
    # order. A delayed request must not overwrite a newer committed setting.
    with _rss_schedule_lock:
        module=load_rss()
        with module.db() as c:cfg=module.features.preferences(c)
        system.scheduleRss(cfg["background"],bool(cfg["wifi_only"]),bool(cfg["charging_only"]))

def deliver_reminders():
    schedule_notes(deliver=True)

def notification_action(nid,bid,operation,sent):
    """Reject stale notification actions, including owners protected since delivery."""
    if operation not in ("snooze","dismiss") or sent<=0:return False
    with _notes_lock:
        with load_notes().db() as c:
            c.execute("BEGIN IMMEDIATE")
            if not notes.privacy.Access(c).visible(nid):return False
            row=c.execute("""SELECT s.last_sent,p.note_id IS NOT NULL AS posted FROM note_reminder_state s
                LEFT JOIN note_reminder_posted p USING(note_id,block_id) WHERE s.note_id=? AND s.block_id=?""",(nid,bid)).fetchone()
            accepted=bool(row is not None and row["last_sent"]==sent and row["posted"])
            if accepted:reminders.control(c,nid,bid,operation)
            # If the previous attempt committed before the backend died,
            # finish its notification removal without consuming a newer delivery.
            reconcile=bool(row is not None and row["last_sent"]==sent and not row["posted"])
        if accepted or reconcile:remove(nid,bid)
        schedule_notes()
        return accepted

def refresh_background(task):
    """Return whether Android should retry a run that could not acquire ownership."""
    if task.isCancelled():return True
    if not _rss_lock.acquire(blocking=False):return True
    try:module=load_rss()
    except BaseException:
        _rss_lock.release()
        raise
    def check():
        if task.isCancelled():raise rss.RefreshCancelled()
    try:
        check()
        with rss.db() as c:
            cfg=rss.features.preferences(c)
            now=time.time()
            due=[fid for fid,deadline in rss.background_deadlines(c,cfg) if deadline<=now] if cfg["background"] else []
        for fid in due:
            if task.isCancelled():break
            with rss.db() as c:cfg=rss.features.preferences(c)
            if not cfg["background"] or not rss.background_allowed(cfg):break
            try:
                result=rss.refresh({"id":fid},check_active=check)
                if result.get("busy"):return True
            except (OSError,ValueError):pass
        return task.isCancelled()
    except rss.RefreshCancelled:return True
    finally:_rss_lock.release()


def stream_info(id,key):
    return load_rss().stream_info(id,key)

def loaded_backends():
    return ("N" if notes is not None else "-")+("R" if rss is not None else "-")
