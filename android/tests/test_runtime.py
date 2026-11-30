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
    scheduleRss=staticmethod(lambda *args: None)

sys.modules["java"]=types.SimpleNamespace(jclass=lambda _: NativeStub)
import pea_runtime as runtime

def main():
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
        runtime.prepare(d,"")
        assert not {"models","PIL.Image","server","apps.monitor.backend"}.intersection(sys.modules)
        runtime.start(d,"",token)
        assert "PIL.Image" not in sys.modules
        assert "models" not in sys.modules
        from apps.notes import transcription
        with patch.dict("os.environ", {"PEA_NATIVE_DIR": d}):
            model, vad = transcription.model_paths()
            assert model.is_file() and vad.is_file()
        try:
            assert request("GET","/",cookie=False)[0]==403
            assert request("GET","/api/notes/state","",app="Notes",cookie=False)[0]==403
            assert request("GET","/",extra={"Cookie":"pea_session=invalid"})[0]==403
            assert request("GET","/",extra={"Sec-Fetch-Site":"cross-site"})[0]==403
            assert request("POST","/api/notes/save",{},app="Notes",cookie=False)[0]==403
            for path in ("/","/settings/","/notes/","/rss/","/media/","/monitor/","/instruments/","/instruments/instruments.js","/shared/reading.js","/codes/","/nfc/","/games/","/notes/live-worklet.js"):
                assert request("GET",path)[0]==200,path
            launcher_html=request("GET","/")[1]
            assert b'href="/monitor/"' in launcher_html and b'href="/instruments/"' in launcher_html
            monitor_html=request("GET","/monitor/")[1]
            instruments_html=request("GET","/instruments/")[1]
            assert b'id="battery-details"' in monitor_html and b'id="instrument-list"' not in monitor_html
            assert b'id="instrument-list"' in instruments_html and b'id="battery-details"' not in instruments_html
            nfc_html=request("GET","/nfc/")[1]
            assert b"Type 4 NDEF" in nfc_html and b"Read-only" in nfc_html
            assert b"protected credentials" not in nfc_html
            assert all(x in nfc_html for x in (b"scan-history",b"compose-records",b"saved-tags",b"ndef-file"))
            assert request("GET","/measurements/")[0]==404
            assert b"/measurements/" not in request("GET","/")[1]
            assert request("POST","/api/notes/live_start",{"token":"0"*32},app="Notes",cookie=False)[0]==403
            assert request("POST","/api/notes/live_start",{"token":"0"*32},app="Notes",extra={"Origin":"http://example.org"})[0]==403
            assert request("POST","/api/notes/live_start",{"token":"0"*32},app="Notes")[0]==400
            assert request("POST","/api/notes/live_push",{"token":"0"*32,"pcm":"invalid"},app="Notes")[0]==400
            assert request("POST","/api/notes/live_finish",{"token":"0"*32},app="Notes")[0]==400
            assert request("POST","/api/notes/live_cancel",{"token":"0"*32},app="Notes")[0]==200
            assert b"/games/tetris/" in request("GET","/games/")[1]
            assert b"/games/dice/" in request("GET","/games/")[1]
            for path in ("/games/dice/","/games/dice.css","/games/dice.js","/games/dice-engine.js","/games/vendor/cannon-es.js","/games/tetris/","/games/projections/","/games/projections.js","/games/tetris.css","/games/tetris-engine.js","/games/tetris.js"):
                assert request("GET",path)[0]==200,path
            assert request("GET","/games/",cookie=False)[0]==403
            note={"id":str(uuid.uuid4()),"revision":0,"title":"Fixture","blocks":[{"type":"text","runs":[{"text":"Test","marks":[]}]}]}
            status,raw=request("POST","/api/notes/save",note,app="Notes")
            assert status==200,(status,raw)
            status,raw=request("GET","/api/notes/state",app="Notes")
            assert status==200 and json.loads(raw)["active"]==1
            status,raw=request("POST","/api/notes/backup_file",app="Notes")
            assert status==200 and b"Fixture" in raw
            aid,nid=str(uuid.uuid4()),str(uuid.uuid4())
            recorded=(pathlib.Path(__file__).resolve().parents[2]/"tests/fixtures/silence.webm").read_bytes()+bytes(9*1024*1024)
            lesson={"id":nid,"revision":0,"title":"Long lesson fixture","blocks":[{"type":"audio","asset":aid,"duration":7200000}],"assets":[]}
            meta=json.dumps({"note":lesson,"asset":aid}).encode()
            payload=struct.pack("<I",len(meta))+meta+recorded
            headers={"Content-Type":"application/octet-stream"}
            assert request("POST","/api/notes/audio_save",b"fixture",app="Notes",cookie=False,extra=headers)[0]==403
            status,raw=request("POST","/api/notes/audio_save",payload,app="Notes",extra=headers)
            assert status==200,(status,raw[:200])
            saved=json.loads(raw);assert saved["assets"]==[{"id":aid,"mime":"audio/webm","stream":True,"size":len(recorded)}]
            route="/api/notes/audio/"+aid
            assert request("GET",route,cookie=False)[0]==403
            assert request("GET",route,extra={"Sec-Fetch-Site":"cross-site"})[0]==403
            assert request("GET",route,extra={"Range":"bytes=1048570-1048580"})==(206,recorded[1048570:1048581])
            assert request("GET",route,extra={"Range":"bytes=-17"})==(206,recorded[-17:])
            assert request("GET",route,extra={"Range":"bytes=999999999-"})[0]==416
            assert request("GET",route)==(200,recorded)
            assert request("POST","/api/notes/delete_audio",{"id":nid,"asset":aid},app="Notes")[0]==200
            assert request("GET",route)[0]==404
            print("PASS: atomic >8 MiB recording upload, metadata-only note, authenticated byte ranges and deletion")
            assert request("GET","/api/rss/state",app="RSS")[0]==200
            assert request("GET","/api/monitor/status")[0]==200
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
            assert request("POST","/api/notes/save",fixture,app="Notes")[0]==200
            scheduled=[];posted=[];removed=[]
            with patch.object(NativeStub,"notificationsAllowed",return_value=True),patch.object(NativeStub,"scheduleReminder",side_effect=lambda t:scheduled.append(t)),patch.object(NativeStub,"postReminder",side_effect=lambda *a:posted.append(a) or True),patch.object(NativeStub,"removeReminder",side_effect=lambda v:removed.append(v)):
                runtime.schedule_notes()
                assert scheduled[-1]==now-1,scheduled
                runtime.deliver_reminders()
                assert len(posted)==1 and scheduled[-1]==0,(posted,scheduled)
                sent=posted[0][-1]
                assert not runtime.notification_action(nid,bid,"snooze",sent-1)
                assert runtime.notification_action(nid,bid,"snooze",sent)
                assert scheduled[-1]>=now+599 and removed
                assert not runtime.notification_action(nid,bid,"dismiss",sent)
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
