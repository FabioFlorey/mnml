"""TLS and authorization acceptance with synthetic data, never a production listener."""
import http.client
import json
import pathlib
import shutil
import ssl
import subprocess
import tempfile
import threading
import time
import unittest
import uuid
from http.server import HTTPServer
from apps.planner import backend, laptop

def uid():return str(uuid.uuid4())

class LaptopWrites(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=backend.DB
        backend.DB=pathlib.Path(self.temp.name)/"fixture.sqlite3"
    def tearDown(self):
        backend.DB=self.old
        self.temp.cleanup()
    def write(self,name,data):
        with backend.db() as c:
            c.execute("BEGIN IMMEDIATE")
            return laptop.mutate(c,name,data)
    def read(self,name,data={}):
        with backend.db() as c:return laptop.api(c,name,data)
    def test_independent_desktop_folders(self):
        names={k:self.write("folder",{"kind":k,"operation":"add","name":"Work"})["id"] for k in ("note","task","project","reminder")}
        for k,fid in names.items():
            self.assertEqual(self.read("folders",{"kind":k})["folders"],[{"id":fid,"name":"Work"}])
        n=self.write("note_create",{"title":"Test","text":"Hello","folder":names["note"]})
        task=self.write("record_create",{"kind":"task","title":"Task","folder":names["task"]})
        project=self.write("record_create",{"kind":"project","title":"Project","members":[task["id"]],"folder":names["project"]})
        rem=self.write("reminder_create",{"title":"Alert","due":int(time.time())+3600,"repeat":"once","folder":names["reminder"]})
        self.assertEqual(self.read("notes")["notes"][0]["folder"],names["note"])
        self.assertEqual({r["kind"]:r["folder"] for r in self.read("list")["records"]},{"task":names["task"],"project":names["project"]})
        self.assertEqual(self.read("reminders")["reminders"][0]["folder"],names["reminder"])
        with self.assertRaises((ValueError,laptop.Denied)):self.write("folder_move",{"kind":"task","owner":task["id"],"folder":names["note"]})
        self.write("folder",{"kind":"task","operation":"delete","id":names["task"]})
        self.assertEqual(self.read("folders",{"kind":"task"})["folders"],[])
        self.assertEqual(self.read("get",project)["record"]["members"],[task["id"]])
        backend.action("planner_note_privacy",{"id":n["id"],"hidden":True})
        self.assertEqual(self.read("folders",{"kind":"note"})["folders"],[])
        with self.assertRaises(laptop.Denied):self.write("folder",{"kind":"note","operation":"delete","id":names["note"]})
        self.assertEqual(backend.action("get",n)["folder"],names["note"])
    def test_crud_and_omitted_data(self):
        n=self.write("note_create",{"title":"Test","text":"Hello"})
        r=self.read("note",n)["record"]
        self.assertTrue(r["text_editable"])
        self.write("note_update",{**n,"revision":r["revision"],"title":"Edited","text":"World"})
        r=self.read("note",n)["record"]
        self.assertEqual(r["blocks"][0]["runs"][0]["text"],"World")
        with self.assertRaises(laptop.Conflict):self.write("note_update",{**n,"revision":1,"title":"Stale"})
        # Secret note cannot be fetched, overwritten or deleted.
        backend.action("planner_note_privacy",{**n,"hidden":True})
        with self.assertRaises(laptop.Denied):self.read("note",n)
        with self.assertRaises(laptop.Denied):self.write("note_update",{**n,"revision":r["revision"],"title":"Blocked"})
        task=self.write("record_create",{"kind":"task","title":"Sample task","items":[{"id":uid(),"title":"First","status":"todo"}]})
        t=self.read("get",task)["record"]
        project=self.write("record_create",{"kind":"project","title":"Sample project","members":[t["id"]]})
        secret=backend.action("planner_save",{"id":uid(),"revision":0,"kind":"task","title":"Secret task","hidden":True})
        p=self.read("get",project)["record"]
        backend.action("planner_save",{**p,"members":[t["id"],secret["id"]]})
        p=self.read("get",project)["record"]
        self.assertEqual(p["members"],[t["id"]])
        self.assertNotIn(secret["id"],str(p))
        with self.assertRaises(laptop.Denied):self.write("record_update",{**project,"revision":p["revision"],"members":[t["id"]]})
        self.write("record_update",{**project,"revision":p["revision"],"title":"Renamed"})
        self.assertIn(secret["id"],backend.action("planner_get",project)["record"]["members"])
        with self.assertRaises(laptop.Denied):self.write("record_update",{**task,"revision":t["revision"],"hidden":True})
        self.write("record_update",{**task,"revision":t["revision"],"items":[{**t["items"][0],"status":"done"}]})
        self.assertEqual(self.read("get",task)["record"]["items"][0]["status"],"done")
        rich=backend.action("save",{"id":uid(),"revision":0,"title":"Rich","blocks":[{"type":"task_link","target_id":secret["id"]},{"type":"text","runs":[{"text":"Visible","marks":[]}]}]})
        r=self.read("note",{"id":rich["id"]})["record"]
        self.assertFalse(r["text_editable"]);self.assertNotIn(secret["id"],str(r))
        self.write("note_update",{"id":rich["id"],"revision":rich["revision"],"title":"Renamed rich"})
        saved=backend.action("get",{"id":rich["id"]})
        self.assertEqual(saved["blocks"],rich["blocks"])
        with self.assertRaises(laptop.Denied):self.write("note_update",{"id":rich["id"],"revision":saved["revision"],"text":"Erase omitted content"})
        reminder=self.write("reminder_create",{"title":"New alert","due":int(time.time())+3600,"repeat":"once"})
        alert=next(r for r in self.read("reminders")["reminders"] if r["id"]==reminder["id"])
        identity={"owner":alert["note_id"],"id":alert["id"],"revision":alert["owner_revision"]}
        self.write("reminder_update",{**identity,"title":"Edited alert"})
        alert=next(r for r in self.read("reminders")["reminders"] if r["id"]==reminder["id"])
        self.assertEqual(alert["title"],"Edited alert")
        self.write("reminder_delete",{**identity,"revision":alert["owner_revision"],"confirm":True})
        self.assertFalse(self.read("reminders")["reminders"])
    def test_structured_note_roundtrip(self):
        blocks=[{"type":"h1","runs":[{"text":"Heading","marks":[]}]},{"type":"text","runs":[{"text":"Bold","marks":["bold"]}]},{"type":"columns","columns":[[{"text":"Left","marks":[]}],[{"text":"Right","marks":[]}]]},{"type":"table","rows":[["A","B"],["C","D"]]}]
        n=self.write("note_create",{"title":"Rich fixture","blocks":blocks})
        record=self.read("note",n)["record"]
        self.assertTrue(record["blocks_editable"])
        self.assertFalse(record["text_editable"])
        updated=record["blocks"];updated[1]["runs"][0]["text"]="Edited"
        self.write("note_update",{**n,"revision":record["revision"],"blocks":updated})
        saved=self.read("note",n)["record"]
        self.assertEqual(saved["blocks"],updated)
        secret=backend.action("planner_save",{"id":uid(),"revision":0,"kind":"task","title":"Private","hidden":True})
        with self.assertRaises(laptop.Denied):
            self.write("note_update",{**n,"revision":saved["revision"],"blocks":updated+[{"type":"task_link","target_id":secret["id"]}]})
        self.assertEqual(self.read("note",n)["record"]["blocks"],updated)
    def test_reminder_recurrence_roundtrip(self):
        cfg={"title":"Fixture","description":"Details","due":int(time.time())+3600,"enabled":True,"repeat":"weekdays","weekdays":[0,2,4],"minutes":60,"lead":15,"end":"count","count":7}
        entry=self.write("reminder_create",cfg)
        alert=next(r for r in self.read("reminders")["reminders"] if r["id"]==entry["id"])
        for k,v in cfg.items():self.assertEqual(alert[k],v,k)
        self.write("reminder_update",{"owner":alert["note_id"],"id":alert["id"],"revision":alert["owner_revision"],"title":"Edited","repeat":"once","enabled":True,"minutes":60})
        result=next(r for r in self.read("reminders")["reminders"] if r["id"]==entry["id"])
        self.assertEqual(result["repeat"],"once")
        self.assertFalse(result.get("lead"))
        self.write("reminder_control",{"owner":result["note_id"],"id":result["id"],"operation":"complete","occurrence":result["next_due"]})
        self.assertFalse(any(r["id"]==entry["id"] for r in self.read("reminders")["reminders"]))
    def test_nested_visibility(self):
        leaf=backend.action("planner_save",{"id":uid(),"kind":"task","title":"Secret leaf","revision":0,"hidden":True,"items":[{"id":uid(),"title":"Hidden work","duration":[1,2,3]}]})
        child=backend.action("planner_save",{"id":uid(),"kind":"project","title":"Child","revision":0,"members":[leaf["id"]]})
        root=backend.action("planner_save",{"id":uid(),"kind":"project","title":"Root","revision":0,"members":[child["id"]],"mode":"pert"})
        projection=self.read("get",{"id":root["id"]})
        self.assertIsNone(projection["forecast"])
        self.assertNotIn(leaf["id"],str(projection))
        with self.assertRaises(laptop.Denied):self.write("record_update",{"id":root["id"],"revision":root["revision"],"members":[]})
        root=backend.action("planner_record_privacy",{"id":root["id"],"revision":root["revision"],"hidden":True})
        self.assertNotIn(child["id"],[r["id"] for r in self.read("list")["records"]])
        with self.assertRaises(laptop.Denied):self.read("get",{"id":child["id"]})
    def test_shared_secret_membership(self):
        t=backend.action("planner_save",{"id":uid(),"kind":"task","title":"Shared confidential work","revision":0,"items":[{"id":uid(),"title":"Private","duration":[1,1,1]}]})
        a=backend.action("planner_save",{"id":uid(),"kind":"project","title":"Public","revision":0,"members":[t["id"]],"mode":"pert"})
        b=backend.action("planner_save",{"id":uid(),"kind":"project","title":"Secret","revision":0,"hidden":True,"members":[t["id"]]})
        projected=self.read("get",{"id":a["id"]})
        self.assertEqual(projected["record"]["members"],[])
        self.assertIsNone(projected["forecast"])
        self.assertNotIn(t["id"],str(projected));self.assertNotIn(b["id"],str(projected))
        with self.assertRaises(laptop.Denied):self.read("get",{"id":t["id"]})
        with self.assertRaises(laptop.Denied):self.write("record_create",{"kind":"project","title":"Cannot copy partial","members":[a["id"]]})
        backend.action("planner_record_privacy",{"id":b["id"],"revision":b["revision"],"hidden":False})
        self.assertEqual(self.read("get",{"id":t["id"]})["record"]["title"],"Shared confidential work")
        c=self.write("record_create",{"kind":"project","title":"Another parent","members":[t["id"]]})
        self.assertEqual(self.read("get",c)["record"]["members"],[t["id"]])
    def test_duplicate_preserves_secret_reminder(self):
        rid=uid()
        note=backend.action("save",{"id":uid(),"revision":0,"title":"","blocks":[{"type":"reminder","id":rid,"title":"Confidential fixture","due":int(time.time())+3600,"enabled":True},{"type":"text","runs":[{"text":"Ordinary content","marks":[]}]}]})
        backend.action("planner_reminder_privacy",{"owner":note["id"],"id":rid,"hidden":True})
        copy=backend.action("duplicate",{"id":note["id"],"newid":uid()})
        self.assertNotIn("Confidential fixture",copy["title"])
        self.assertNotIn("Confidential fixture",str(self.read("reminders")))
        entries=backend.action("reminders",{})["reminders"]
        self.assertEqual(len(entries),2)
        self.assertTrue(all(r["hidden"] for r in entries))
    def test_older_desktop_preserves_card_body(self):
        item=uid()
        t=backend.action("planner_save",{"id":uid(),"kind":"task","title":"Board","revision":0,"view":"board","items":[{"id":item,"title":"Card","body":"Keep this","status":"todo","start":"2026-12-07","deadline":"2026-12-08","duration":[1,2,3]}]})
        self.write("record_update",{"id":t["id"],"revision":t["revision"],"items":[{"id":item,"title":"Card","status":"progress"}]})
        item_data=self.read("get",{"id":t["id"]})["record"]["items"][0]
        self.assertEqual(item_data["body"],"Keep this")
        self.assertEqual(item_data["duration"],[1,2,3])
        self.assertEqual(item_data["deadline"],"2026-12-08")
    @unittest.skipUnless(shutil.which("openssl"),"OpenSSL CLI required for trusted TLS fixture")
    def test_https_pairing_crud_and_revocation(self):
        root=pathlib.Path(self.temp.name)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",str(root/"key.pem"),"-out",str(root/"cert.pem")],check=True,capture_output=True)
        pair=laptop.Pairing();pair.begin()
        # Loopback test only: the production Listener rejects loopback.
        srv=HTTPServer(("127.0.0.1",0),laptop.Handler)
        srv.pairing=pair;srv.db=backend.db;srv.network_ready=lambda:True;srv.origin="https://127.0.0.1:"+str(srv.server_port)
        srv.privacy=None;srv.after_write=lambda:None
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.minimum_version=ssl.TLSVersion.TLSv1_2
        tls.load_cert_chain(root/"cert.pem",root/"key.pem");srv.socket=tls.wrap_socket(srv.socket,server_side=True)
        thread=threading.Thread(target=srv.serve_forever,daemon=True);thread.start()
        trusted=ssl.create_default_context(cafile=str(root/"cert.pem"))
        def call(path,body=None,cookie=None,origin=None,context=trusted):
            h=http.client.HTTPSConnection("127.0.0.1",srv.server_port,context=context,timeout=4)
            headers={"Origin":origin or srv.origin,"Content-Type":"application/json"}
            if cookie:headers["Cookie"]=cookie
            try:
                h.request("GET" if body is None else "POST",path,None if body is None else json.dumps(body),headers)
                r=h.getresponse();raw=r.read()
                return r.status,raw,r.getheader("Set-Cookie"),r.getheader("Cache-Control"),r.getheader("Content-Security-Policy")
            finally:h.close()
        try:
            with self.assertRaises(ssl.SSLCertVerificationError):call("/",context=ssl.create_default_context())
            status,raw,_,cache,csp=call("/")
            self.assertEqual(status,200);self.assertIn(b"Connect laptop",raw);self.assertIn("no-store",cache);self.assertIn("frame-ancestors 'none'",csp)
            self.assertEqual(call("/laptop.js")[0],200)
            self.assertEqual(call("/planner-fields.js")[0],200)
            for asset in (
                "/shared/base.css", "/shared/icons.js", "/shared/i18n.js",
                "/shared/ui-transfer.js", "/shared/ui-interaction.js",
                "/shared/ui-dialogs.js", "/shared/ui-controls.js",
                "/shared/ui-position.js", "/shared/ui.js", "/shared/view-settings.js",
                "/planner-controls.js", "/planner-editors.js",
                "/planner-task-view.js", "/planner-project-view.js",
                "/planner-records.js", "/planner-calendar.js", "/planner.js",
                "/planner.css", "/shared/fonts/syne-mono-400.ttf",
            ):
                self.assertEqual(call(asset)[0],200,asset)
            self.assertEqual(call("/shared/theme.js")[0],404)
            self.assertEqual(call("/shared/backup.js")[0],404)
            self.assertIn("font-src 'self'",csp)
            self.assertEqual(call("/planner/")[0],404)
            self.assertEqual(call("/api/list",{})[0],401)
            self.assertEqual(call("/claim",{},origin="https://invalid.example")[0],401)
            status,raw,cookie,_,_=call("/claim",{});self.assertEqual(status,200)
            self.assertIn("Secure; HttpOnly; SameSite=Strict",cookie)
            pending=cookie.split(";",1)[0]
            self.assertEqual(call("/claim",{})[0],401)
            self.assertEqual(call("/poll",{},"__Host-pending=00")[0],401)
            self.assertEqual(call("/api/list",{},pending)[0],401)
            self.assertEqual(json.loads(call("/resume",{},pending)[1])["code"],json.loads(raw)["code"])
            self.assertNotIn("code",json.loads(call("/resume",{})[1]))

            self.assertEqual(json.loads(call("/poll",{},pending)[1]),{"approved":False})
            self.assertEqual(call("/approve",{"fingerprint_verified":True},pending)[0],401)
            binding,code=pair.pending();self.assertEqual(json.loads(raw)["code"],code);self.assertRegex(code,r"^[0-9]{2}$")
            pair.approve_fingerprint(binding,code,fingerprint_verified=True) # trusted fixture callback
            status,raw,cookie,_,_=call("/poll",{},pending);self.assertEqual(status,200)
            self.assertTrue(json.loads(raw)["approved"])
            session=cookie.split(";",1)[0]
            self.assertEqual(call("/api/status",{},session)[0],200)
            self.assertEqual(json.loads(call("/resume",{},session)[1])["state"],"connected")
            status,raw,_,_,_=call("/api/note_create",{"title":"TLS example","text":"Synthetic"},session)
            self.assertEqual(status,200);n=json.loads(raw)
            self.assertEqual(call("/api/note",n,session)[0],200)
            self.assertEqual(call("/api/backup",{},session)[0],401)
            backend.action("planner_note_privacy",{**n,"hidden":True})
            self.assertEqual(call("/api/status",{},session)[0],401)
            self.assertEqual(call("/api/note",n,session)[0],401)
            self.assertEqual(pair.status()["state"],"off")
        finally:
            srv.shutdown();srv.server_close();thread.join(2)

if __name__=="__main__":unittest.main()
