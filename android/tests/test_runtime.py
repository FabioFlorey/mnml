"""Host-side integration smoke test of the staged Android runtime."""
import http.client
import json
import pathlib
import secrets
import socket
import sys
import tempfile
import types
import uuid
import io
import wave
import struct
import time
from unittest.mock import patch

sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"build/generated/pea/python"))
class NativeStub:
    systemJson=staticmethod(lambda: '{"model":"fixture","android":"fixture"}')
    deviceSnapshotJson=staticmethod(lambda: json.dumps({"timestamp":"2026-01-01T00:00:00Z","system":{"model":"fixture","android":"fixture"},"battery":None,"memory":{"total":4096,"available":1024},"network":{},"storage":{"total":8192,"used":4096,"free":4096},"uptime":0,"cpu":{"clusters":[]}}))
    memoryJson=staticmethod(lambda: '{}')
    batteryJson=staticmethod(lambda: '{}')
    networkJson=staticmethod(lambda: '{}')
    pingJson=staticmethod(lambda: '{}')
    uptimeSeconds=staticmethod(lambda: 0)
    notesRecordingEpoch=staticmethod(lambda: 0)
    notificationsAllowed=staticmethod(lambda: False)
    postReminder=staticmethod(lambda *args: False)
    postRssAlert=staticmethod(lambda *args: False)
    removeReminder=staticmethod(lambda *args: None)
    scheduleReminder=staticmethod(lambda *args: None)
    restoreNativeSchedules=staticmethod(lambda: True)
    scheduleRss=staticmethod(lambda *args: None)

sys.modules["java"]=types.SimpleNamespace(jclass=lambda _: NativeStub)
import pea_runtime as runtime

def main():
    """Exercise staged Android endpoints with isolated records and simulated native capabilities."""
    # Expected disconnects are quiet. Genuine failures remain visible,
    # but repeated failures do not expose private exception text.
    runtime._diagnostic_times.clear()
    with patch.object(runtime.logging,"warning") as warn,patch.object(runtime.time,"monotonic",side_effect=[0,1,61]):
        runtime.diagnostic("Fixture",ValueError("private fixture text"))
        runtime.diagnostic("Fixture",ValueError("private fixture text"))
        runtime.diagnostic("Fixture",ValueError("private fixture text"))
        assert warn.call_count==2
        assert all("private fixture" not in str(c) for c in warn.call_args_list)
    print("PASS: bounded sanitized diagnostic warnings")
    # A UI lease can drain while an independent laptop lease remains live.
    # Final runtime retirement must wait for listener shutdown.
    with patch.object(runtime, "pause_http_if_idle", return_value=True) as idle:
        with patch.object(runtime, "_laptop_listener") as listener:
            assert not runtime.retirement_idle()
            listener.network_ready.assert_called_once_with()
            idle.assert_not_called()
        with patch.object(runtime, "_laptop_closing", True):
            assert not runtime.retirement_idle()
            idle.assert_not_called()
        assert runtime.retirement_idle()
        idle.assert_called_once_with()
    print("PASS: laptop listener and shutdown prevent final retirement")
    # Exercise bounded admission without waiting threads or private data.
    import threading
    from http.server import BaseHTTPRequestHandler
    class TinyServer(runtime.LocalServer):max_workers=2
    gate=threading.Event()
    entered=threading.Barrier(3)
    class Slow(BaseHTTPRequestHandler):
        def do_GET(self):
            entered.wait(timeout=5);gate.wait(timeout=5)
            self.send_response(200);self.send_header("Content-Length","0");self.end_headers()
        def log_message(self,*args):pass
    tiny=TinyServer(("127.0.0.1",0),Slow);tiny.start()
    clients=[]
    try:
        for _ in range(2):
            c=socket.create_connection(tiny.server_address,timeout=5);clients.append(c);c.sendall(b"GET / HTTP/1.0\r\n\r\n")
        entered.wait(timeout=5)
        assert not tiny.pause_if_idle()
        with socket.create_connection(tiny.server_address,timeout=5) as overflow:
            overflow.sendall(b"GET / HTTP/1.0\r\n\r\n")
            assert b"503 Service Unavailable" in overflow.recv(1024)
        gate.set()
        for c in clients:assert b"200 OK" in c.recv(1024)
        deadline=time.monotonic()+3
        while True:
            if tiny._slots.acquire(blocking=False):
                if tiny._slots.acquire(blocking=False):tiny._slots.release();tiny._slots.release();break
                tiny._slots.release()
            if time.monotonic()>deadline:raise AssertionError("HTTP slots not released")
            time.sleep(.02)
        assert tiny.pause_if_idle()
        with socket.create_connection(tiny.server_address,timeout=5) as rejected:
            rejected.sendall(b"GET / HTTP/1.0\r\n\r\n")
            assert b"503 Service Unavailable" in rejected.recv(1024)
        tiny.resume_admission()
        assert not tiny._paused
    finally:
        gate.set()
        for c in clients:c.close()
        tiny.shutdown();tiny.server_close()
    print("PASS: bounded HTTP worker admission, overload response and slot release")

    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        runtime.PORT=sock.getsockname()[1]
    runtime.HOST=f"127.0.0.1:{runtime.PORT}"
    token=secrets.token_hex(32)
    def request(method,path,body=None,app=None,cookie=True,extra=None):
        headers={"Origin":"http://"+runtime.HOST}
        if cookie:headers["Cookie"]="pea_session="+token
        if app:headers["X-Local-"+app]="1"
        if isinstance(body,dict):
            body=json.dumps(body).encode()
            headers["Content-Type"]="application/json"
        headers.update(extra or {})
        with __import__("contextlib").closing(http.client.HTTPConnection("127.0.0.1",runtime.PORT,timeout=30)) as c:
            c.request(method,path,body,headers)
            response=c.getresponse()
            return response.status,response.read()
    with tempfile.TemporaryDirectory() as d:
        root=pathlib.Path(d)
        permanent=root/"pea-data";permanent.mkdir();marker=permanent/"fixture";marker.write_text("keep")
        scratch=runtime.reset_transient(d)
        (scratch/"interrupted-job").mkdir();(scratch/"interrupted-job"/"source").write_bytes(b"synthetic temporary media")
        assert runtime.reset_transient(d)==scratch and not list(scratch.iterdir()) and marker.read_text()=="keep"
        print("PASS: interrupted temporary job cleanup preserves persistent storage")
        lazy="--lazy" in sys.argv
        runtime.prepare(d,"",lazy_backends=lazy)
        assert not {"models","PIL.Image","server","apps.device.backend"}.intersection(sys.modules)
        runtime.start(d,"",token)
        if lazy:
            assert runtime.loaded_backends()=="--"
            assert not {"apps.planner.backend","apps.rss.backend"}.intersection(sys.modules)
            for path in ("/","/device/","/api/device/status","/tools/","/media/","/codes/","/nfc/","/games/"):
                assert request("GET",path)[0]==200,path
            assert runtime.loaded_backends()=="--"
            assert not {"apps.planner.backend","apps.rss.backend"}.intersection(sys.modules)
            assert not list(permanent.glob("*.sqlite3"))
            print("PASS: cold read-only navigation defers Notes/RSS modules and SQLite files")
        assert "PIL.Image" not in sys.modules
        assert "models" not in sys.modules
        from apps.planner import transcription
        with transcription.LOCK:
            assert not runtime.pause_http_if_idle()
        assert runtime.pause_http_if_idle()
        assert request("GET","/")[0]==503
        runtime.resume_http()
        assert request("GET","/")[0]==200
        print("PASS: live-worker lock blocks drain; paused HTTP admission resumes")
        with patch.dict("os.environ", {"PEA_NATIVE_DIR": d}):
            model, vad = transcription.model_paths()
            assert model.is_file() and vad.is_file()
        try:
            assert request("GET","/",cookie=False)[0]==403
            assert request("GET","/api/planner/state","",app="Planner",cookie=False)[0]==403
            assert request("GET","/",extra={"Cookie":"pea_session=invalid"})[0]==403
            assert request("GET","/",extra={"Sec-Fetch-Site":"cross-site"})[0]==403
            assert request("POST","/api/planner/save",{},app="Planner",cookie=False)[0]==403
            for path in ("/","/settings/","/planner/","/rss/","/media/","/device/","/tools/","/tools/tools.js","/shared/reading.js","/codes/","/nfc/","/games/","/planner/live-worklet.js"):
                assert request("GET",path)[0]==200,path
            assert request("GET","/api/notes/state",app="Notes")[0]==200
            assert request("GET","/api/notes/state",app="Notes",cookie=False)[0]==403
            assert request("GET","/api/monitor/status")[0]==200
            launcher_html=request("GET","/")[1]
            assert b'href="/device/"' in launcher_html and b'href="/tools/"' in launcher_html
            monitor_html=request("GET","/device/")[1]
            instruments_html=request("GET","/tools/")[1]
            assert b'id="battery-details"' in monitor_html and b'id="instrument-list"' not in monitor_html
            assert b'id="instrument-list"' in instruments_html and b'id="battery-details"' not in instruments_html
            nfc_html=request("GET","/nfc/")[1]
            assert b"Type 4 NDEF" in nfc_html and b"Read-only" in nfc_html
            assert b"protected credentials" not in nfc_html
            assert all(x in nfc_html for x in (b"scan-history",b"compose-records",b"saved-tags",b"ndef-file"))
            assert request("GET","/measurements/")[0]==404
            assert b"/measurements/" not in request("GET","/")[1]
            assert request("POST","/api/planner/live_start",{"token":"0"*32},app="Planner",cookie=False)[0]==403
            assert request("POST","/api/planner/live_start",{"token":"0"*32},app="Planner",extra={"Origin":"http://example.org"})[0]==403
            assert request("POST","/api/planner/live_start",{"token":"0"*32},app="Planner")[0]==400
            assert request("POST","/api/planner/live_push",{"token":"0"*32,"pcm":"invalid"},app="Planner")[0]==400
            assert request("POST","/api/planner/live_finish",{"token":"0"*32},app="Planner")[0]==400
            assert request("POST","/api/planner/live_cancel",{"token":"0"*32},app="Planner")[0]==200
            assert b"/games/tetris/" in request("GET","/games/")[1]
            assert b"/games/chance/" in request("GET","/games/")[1]
            for path in ("/games/chance/","/games/dice.css","/games/dice.js","/games/dice-engine.js","/games/vendor/cannon-es.js","/games/tetris/","/games/projections/","/games/projections.js","/games/tetris.css","/games/tetris-engine.js","/games/tetris.js"):
                assert request("GET",path)[0]==200,path
            assert request("GET","/games/",cookie=False)[0]==403
            note={"id":str(uuid.uuid4()),"revision":0,"title":"Fixture","blocks":[{"type":"text","runs":[{"text":"Test","marks":[]}]}]}
            status,raw=request("POST","/api/planner/save",note,app="Planner")
            assert status==200,(status,raw)
            status,raw=request("GET","/api/planner/state",app="Planner")
            assert status==200 and json.loads(raw)["active"]==1
            status,raw=request("POST","/api/planner/backup_file",app="Planner")
            assert status==200 and b"Fixture" in raw
            import base64
            from PIL import Image
            image=io.BytesIO();Image.new("RGB",(8,8),(20,40,60)).save(image,format="PNG")
            original=image.getvalue();image_id=str(uuid.uuid4());owner=str(uuid.uuid4())
            payload={"id":owner,"revision":0,"title":"Binary fixture","blocks":[{"type":"image","asset":image_id,"alt":"Fixture","size":"full"}],"assets":[{"id":image_id,"mime":"image/png","data":base64.b64encode(original).decode()}]}
            status,raw=request("POST","/api/planner/save",payload,app="Planner");assert status==200,(status,raw)
            status,raw=request("POST","/api/planner/get",{"id":owner,"compact_assets":True},app="Planner")
            assert status==200 and json.loads(raw)["assets"]==[{"id":image_id,"mime":"image/png","size":len(original)}]
            status,raw=request("POST","/api/planner/get",{"id":owner},app="Planner")
            assert status==200 and base64.b64decode(json.loads(raw)["assets"][0]["data"])==original
            path="/api/planner/image/"+owner+"/"+image_id
            assert request("GET",path,app="Planner")== (200,original)
            assert request("GET",path,app="Planner",extra={"Range":"bytes=2-9"})==(206,original[2:10])
            assert request("GET",path,app="Planner",extra={"Range":"bytes=-5"})==(206,original[-5:])
            assert request("GET",path,app="Planner",extra={"Range":"bytes=9999-10000"})[0]==416
            assert request("GET",path,cookie=False,app="Planner")[0]==403
            assert request("GET",path)[0]==403
            assert request("GET",path,app="Planner",extra={"Sec-Fetch-Site":"cross-site"})[0]==403
            assert request("GET","/api/planner/image/"+note["id"]+"/"+image_id,app="Planner")[0]==404
            runtime.fingerprint_action("protect","note",owner)
            assert request("GET",path,app="Planner",extra={"Range":"bytes=2-9"})[0]==404
            assert request("POST","/api/planner/backup_file",app="Planner")[0]==403
            grant=runtime.fingerprint_action("unlock","note",owner)
            with patch.object(NativeStub,"plannerGrants",create=True,return_value=json.dumps([grant])):
                assert request("GET",path,app="Planner")== (200,original)
                assert request("POST","/api/planner/backup_file",app="Planner")[0]==403
            assert request("GET",path,app="Planner")[0]==404
            with patch.object(NativeStub,"plannerGrants",create=True,return_value=json.dumps([grant])):
                runtime.fingerprint_action("remove","note",owner)
            print("PASS: native-only grant, image ranges, relock and blocked plaintext export")
            assert request("POST","/api/planner/delete",{"id":owner},app="Planner")[0]==200
            assert request("GET",path,app="Planner")[0]==404
            print("PASS: metadata-only note, streamed binary image, exact ranges, origin/authentication/ownership and deletion")

            aid,nid=str(uuid.uuid4()),str(uuid.uuid4())
            recorded=(pathlib.Path(__file__).resolve().parents[2]/"tests/fixtures/silence.webm").read_bytes()+bytes(9*1024*1024)
            lesson={"id":nid,"revision":0,"title":"Long lesson fixture","blocks":[{"type":"audio","asset":aid,"duration":7200000}],"assets":[]}
            meta=json.dumps({"note":lesson,"asset":aid}).encode()
            payload=struct.pack("<I",len(meta))+meta+recorded
            headers={"Content-Type":"application/octet-stream"}
            assert request("POST","/api/planner/audio_save",b"fixture",app="Planner",cookie=False,extra=headers)[0]==403
            status,raw=request("POST","/api/planner/audio_save",payload,app="Planner",extra=headers)
            assert status==200,(status,raw[:200])
            saved=json.loads(raw);assert saved["assets"]==[{"id":aid,"mime":"audio/webm","stream":True,"size":len(recorded)}]
            route="/api/planner/audio/"+aid
            assert request("GET",route,cookie=False)[0]==403
            assert request("GET",route,extra={"Sec-Fetch-Site":"cross-site"})[0]==403
            assert request("GET",route,extra={"Range":"bytes=1048570-1048580"})==(206,recorded[1048570:1048581])
            assert request("GET",route,extra={"Range":"bytes=-17"})==(206,recorded[-17:])
            assert request("GET",route,extra={"Range":"bytes=999999999-"})[0]==416
            assert request("GET",route)==(200,recorded)
            runtime.fingerprint_action("protect","note",nid)
            assert request("GET",route,extra={"Range":"bytes=-17"})[0]==404
            with patch.object(NativeStub,"postReminder",return_value=True) as private_alert:
                runtime.notify({"id":str(uuid.uuid4()),"note_id":nid,"title":"Fixture secret","description":"Private content"})
                assert private_alert.call_args.args[1:]==("Planner","🔒","","",0)
            grant=runtime.fingerprint_action("unlock","note",nid)
            with patch.object(NativeStub,"plannerGrants",create=True,return_value=json.dumps([grant])):
                assert request("GET",route,extra={"Range":"bytes=-17"})==(206,recorded[-17:])
                runtime.fingerprint_action("remove","note",nid)
            print("PASS: private recording ranges and generic protected reminder")
            assert request("POST","/api/planner/delete_audio",{"id":nid,"asset":aid},app="Planner")[0]==200
            assert request("GET",route)[0]==404
            print("PASS: atomic >8 MiB recording upload, metadata-only note, authenticated byte ranges and deletion")
            assert request("GET","/api/rss/state",app="RSS")[0]==200
            assert request("GET","/api/device/status")[0]==200
            wav=io.BytesIO()
            with wave.open(wav,"wb") as w:
                w.setnchannels(1);w.setsampwidth(2);w.setframerate(16000);w.writeframes(bytes(32000))
            # HTTP edits must stream the temporary result even after its directory is unlinked.
            with patch.object(pathlib.Path, "read_bytes", side_effect=AssertionError("Buffered media result")):
                status,raw=request("POST","/api/media/edit?kind=audio&op=trim&start=0&end=0.5",wav.getvalue(),app="Media",extra={"Content-Type":"application/octet-stream"})
            assert status==200 and raw[:4]==b"RIFF",(status,raw[:200])
            assert (pathlib.Path(d)/"pea-data/notes.sqlite3").is_file()
            # Schedule and deliver a synthetic reminder without an Activity.
            now=int(time.time())
            nid,bid=str(uuid.uuid4()),str(uuid.uuid4())
            fixture={"id":nid,"revision":0,"title":"Reminder fixture","blocks":[{"type":"reminder","id":bid,"title":"Fixture","description":"","due":now-1,"repeat":"once","enabled":True}]}
            # POST returns its body before the worker schedules notifications.
            # Keep notifications disabled until that worker finishes the save.
            registration=threading.Event()
            def after_save(due):
                """Signal completion of the disabled-notifications scheduling pass."""
                registration.set()
            with patch.object(NativeStub,"scheduleReminder",side_effect=after_save) as initial:
                assert request("POST","/api/planner/save",fixture,app="Planner")[0]==200
                assert registration.wait(5),"No scheduling callback after saving reminder"
                initial.assert_called_with(0)
            scheduled=[];posted=[];removed=[]
            with patch.object(NativeStub,"notificationsAllowed",return_value=True),patch.object(NativeStub,"scheduleReminder",side_effect=lambda t:scheduled.append(t)),patch.object(NativeStub,"postReminder",side_effect=lambda *a:posted.append(a) or True),patch.object(NativeStub,"removeReminder",side_effect=lambda v:removed.append(v)):
                runtime.schedule_notes()
                assert scheduled[-1]==now-1,scheduled
                runtime.deliver_reminders()
                assert len(posted)==1 and scheduled[-1]==0,(posted,scheduled)
                sent=posted[0][-1]
                assert not runtime.notification_action(nid,bid,"snooze",sent-1)
                # Simulate failure after the action commits but before the
                # scheduler acknowledges it. Replaying the old delivery must
                # repair the registration without reapplying snooze.
                with patch.object(NativeStub,"scheduleReminder",side_effect=OSError("interrupted registration")):
                    try:runtime.notification_action(nid,bid,"snooze",sent)
                    except OSError:pass
                    else:raise AssertionError("Expected scheduling failure")
                with runtime.notes.db() as c:
                    first=c.execute("SELECT snooze FROM note_reminder_state WHERE note_id=? AND block_id=?",(nid,bid)).fetchone()[0]
                assert not runtime.notification_action(nid,bid,"snooze",sent)
                assert scheduled[-1]==first and first>=now+599 and removed
                assert not runtime.notification_action(nid,bid,"dismiss",sent)
                with runtime.notes.db() as c:
                    assert c.execute("SELECT snooze FROM note_reminder_state WHERE note_id=? AND block_id=?",(nid,bid)).fetchone()[0]==first
            print("PASS: committed notification action retry repairs schedule without repeating snooze")
            # Foreground and job refresh use the same persistent alert path.
            with runtime.rss.db() as c:
                c.execute("INSERT INTO feeds(url,title,category,subcategory) VALUES(?,?,?,?)",("https://example.org/alerts","Alert fixture","Alerts",""))
                alert_feed=c.execute("SELECT id FROM feeds WHERE url='https://example.org/alerts'").fetchone()[0]
            assert request("POST","/api/rss/rule",{"keyword":"Fixture match","mode":"notify"},app="RSS")[0]==200
            raw=b"<rss><channel><title>Fixture</title><item><title>Fixture match</title><guid>alert-fixture</guid><link>https://example.org/alert-fixture</link></item></channel></rss>"
            with patch.object(runtime.rss,"fetch",side_effect=lambda url,**kw:(raw,url,{"url":url,"etag":"","modified":""})),patch.object(NativeStub,"postRssAlert",return_value=True) as posted:
                assert request("POST","/api/rss/refresh",{"id":alert_feed},app="RSS")[0]==200
                assert request("POST","/api/rss/refresh",{"id":alert_feed},app="RSS")[0]==200
                posted.assert_called_once()
                key,item,*_=posted.call_args.args
                assert request("POST","/api/rss/article",{"id":item,"alert":key},app="RSS")[0]==200
                assert request("POST","/api/rss/article",{"id":item,"alert":"invalid"},app="RSS")[0]==400
            assert request("POST","/api/rss/preferences",{"background":15},app="RSS")[0]==200
            background_raw=raw.replace(b"alert-fixture",b"background-fixture")
            task=types.SimpleNamespace(isCancelled=lambda:False)
            with patch.object(runtime.rss,"fetch",side_effect=lambda url,**kw:(background_raw,url,{"url":url,"etag":"","modified":""})),patch.object(runtime.rss,"background_deadlines",return_value=[(alert_feed,0)]),patch.object(runtime.rss,"background_allowed",return_value=True),patch.object(NativeStub,"postRssAlert",return_value=True) as posted:
                runtime.refresh_background(task);runtime.refresh_background(task)
                posted.assert_called_once()
            assert request("POST","/api/rss/preferences",{"background":0},app="RSS")[0]==200

            with runtime.rss.db() as c:c.execute("DELETE FROM feeds WHERE id=?",(alert_feed,))
            print("PASS: committed RSS notification, deduplication and validated article target")
            # A replacement Android job must retry if the previous job is
            # still unwinding. Cancellation during a real refresh must not
            # create a failure/backoff or retain the global job/feed slot.
            with runtime.rss.db() as c:
                fixture=c.execute("INSERT INTO feeds(url,title,category,subcategory) VALUES(?,?,?,?)",("https://example.org/cancel-fixture","Cancel fixture","Fixture","")).lastrowid
            assert request("POST","/api/rss/preferences",{"background":15},app="RSS")[0]==200
            cancelled=threading.Event();entered=threading.Event();resume=threading.Event()
            active_task=types.SimpleNamespace(isCancelled=cancelled.is_set)
            results=[]
            def blocking_fetch(url,**kw):
                entered.set()
                if not resume.wait(5):raise AssertionError("Fixture timed out")
                kw["check_active"]()
            with patch.object(runtime.rss,"fetch",side_effect=blocking_fetch),patch.object(runtime.rss,"background_deadlines",return_value=[(fixture,0)]),patch.object(runtime.rss,"background_allowed",return_value=True):
                worker=threading.Thread(target=lambda:results.append(runtime.refresh_background(active_task)))
                worker.start()
                try:
                    assert entered.wait(5)
                    assert runtime.refresh_background(task) is True
                    assert runtime.rss.refresh({"id":fixture})["busy"]
                    assert request("GET","/api/device/status")[0]==200
                finally:
                    cancelled.set();resume.set();worker.join(5)
                assert not worker.is_alive() and results==[True]
            with runtime.rss.db() as c:
                assert c.execute("SELECT COUNT(*) FROM reader_validators WHERE feed_id=?",(fixture,)).fetchone()[0]==0
                assert c.execute("SELECT COUNT(*) FROM items WHERE feed_id=?",(fixture,)).fetchone()[0]==0
            assert fixture not in runtime.rss.ACTIVE
            with patch.object(runtime.rss,"fetch",return_value=(raw,"https://example.org/cancel-fixture",{"url":"https://example.org/cancel-fixture","etag":"","modified":""})),patch.object(runtime.rss,"background_deadlines",return_value=[(fixture,0)]),patch.object(runtime.rss,"background_allowed",return_value=True):
                assert runtime.refresh_background(task) is False
            with runtime.rss.db() as c:c.execute("DELETE FROM feeds WHERE id=?",(fixture,))
            assert request("POST","/api/rss/preferences",{"background":0},app="RSS")[0]==200
            print("PASS: overlapping Android job retry, cooperative cancellation, concurrent authenticated Device request, and feed recovery")

            # Exercise background preferences, due-feed selection, and cancellation
            # without a real subscription or network request.
            with runtime.rss.db() as c:
                c.execute("INSERT INTO feeds(url,title,category,subcategory) VALUES(?,?,?,?)",("https://example.org/feed","Fixture","Fixture",""))
            class Task:
                def __init__(self,cancelled=False):self.cancelled=cancelled
                def isCancelled(self):return self.cancelled
            calls=[]
            with patch.object(NativeStub,"scheduleRss",side_effect=lambda *a:calls.append(a)),patch.object(runtime.rss,"refresh",return_value={}) as refresh:
                runtime.reschedule()
                assert calls[-1]==(0,False,False)
                runtime.refresh_background(Task());refresh.assert_not_called()
                assert request("POST","/api/rss/preferences",{"background":15,"wifi_only":1,"charging_only":1},app="RSS")[0]==200
                runtime.reschedule();assert calls[-1]==(15,True,True)
                runtime.refresh_background(Task());refresh.assert_not_called()
                with patch.object(runtime.rss,"background_allowed",return_value=True):
                    runtime.refresh_background(Task(True));refresh.assert_not_called()
                    runtime.refresh_background(Task());refresh.assert_called_once()
            print("PASS: session isolation, seven apps, Notes CRUD/backup, RSS, Monitor, audio edit, reminder scheduling/delivery/snooze/stale action, RSS scheduling/constraints/cancellation")
        finally:
            runtime._server.shutdown()
            runtime._server.server_close()
if __name__=="__main__":main()
