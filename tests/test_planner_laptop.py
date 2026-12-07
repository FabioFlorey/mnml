"""Fail-closed pairing, visibility projection and expiry tests; no production listener."""
import pathlib
import tempfile
import unittest
import uuid
from apps.planner import backend, laptop

def uid():return str(uuid.uuid4())

class Laptop(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=backend.DB
        backend.DB=pathlib.Path(self.temp.name)/"notes.sqlite3"
    def tearDown(self):
        backend.DB=self.old;self.temp.cleanup()
    def test_pairing(self):
        now=[100]
        p=laptop.Pairing(clock=lambda:now[0])
        with self.assertRaises(laptop.Denied):p.claim()
        p.begin(1)
        challenge,code=p.claim("192.0.2.10")
        self.assertRegex(code,r"^[0-9]{2}$")
        self.assertEqual(p.status()["peer"],"192.0.2.10")
        self.assertNotIn("code",p.status())
        with self.assertRaises(laptop.Denied):p.claim()
        with self.assertRaises(laptop.Denied):p.begin()
        self.assertIsNone(p.poll(challenge))
        binding,shown=p.pending()
        self.assertEqual(code,shown)
        with self.assertRaises(laptop.Denied):p.approve_fingerprint(binding,code)
        with self.assertRaises(laptop.Denied):p.approve_fingerprint("wrong",code,fingerprint_verified=True)
        with self.assertRaises(laptop.Denied):p.poll(code)
        wrong="00" if code!="00" else "01"
        with self.assertRaises(laptop.Denied):p.approve_fingerprint(binding,wrong,fingerprint_verified=True)
        self.assertEqual(p.status()["state"],"off")
        with self.assertRaises(laptop.Denied):p.poll(challenge)
        p.begin(1)
        new_challenge,new_code=p.claim()
        new_binding,_=p.pending()
        with self.assertRaises(laptop.Denied):p.approve_fingerprint(binding,code,fingerprint_verified=True)
        p.approve_fingerprint(new_binding,new_code,fingerprint_verified=True)
        with self.assertRaises(laptop.Denied):p.poll(challenge)
        with self.assertRaises(laptop.Denied):p.poll(new_code)
        now[0]=110
        session=p.poll(new_challenge)
        p.authorized(session)
        with self.assertRaises(laptop.Denied):p.begin()
        with self.assertRaises(laptop.Denied):p.poll(new_challenge)
        now[0]=169;p.authorized(session)
        now[0]=170
        with self.assertRaises(laptop.Denied):p.authorized(session)
        p.begin();now[0]+=121
        with self.assertRaises(laptop.Denied):p.claim()
        p.begin()
        challenge,code=p.claim();binding,_=p.pending()
        now[0]+=61
        with self.assertRaises(laptop.Denied):p.approve_fingerprint(binding,code,fingerprint_verified=True)
        with self.assertRaises(laptop.Denied):p.poll(challenge)
    def test_pairing_race(self):
        from concurrent.futures import ThreadPoolExecutor
        p=laptop.Pairing();p.begin()
        def claim(_):
            try:return p.claim()
            except laptop.Denied:return None
        with ThreadPoolExecutor(max_workers=8) as pool:
            winners=[x for x in pool.map(claim,range(20)) if x]
        self.assertEqual(len(winners),1)
        challenge,code=winners[0];binding,_=p.pending()
        p.approve_fingerprint(binding,code,fingerprint_verified=True)
        def redeem(_):
            try:return p.poll(challenge)
            except laptop.Denied:return None
        with ThreadPoolExecutor(max_workers=8) as pool:
            sessions=[x for x in pool.map(redeem,range(20)) if x]
        self.assertEqual(len(sessions),1)
        p.authorized(sessions[0])
        p.revoke()
        with self.assertRaises(laptop.Denied):p.authorized(sessions[0])
    def test_independent_reminder_secrecy_and_note_collection(self):
        import time
        due=int(time.time())+3600
        cfg={"type":"reminder","id":uid(),"title":"Private alert","due":due,"enabled":True}
        task=backend.action("planner_save",{"id":uid(),"title":"Visible work","revision":0,"kind":"task","reminders":[cfg]})
        note=backend.action("save",{"id":uid(),"title":"","revision":0,"blocks":[{**cfg,"id":uid()}]})
        mixed=backend.action("save",{"id":uid(),"title":"Mixed","revision":0,"blocks":[{"type":"text","runs":[{"text":"Writing","marks":[]}]},{**cfg,"id":uid()}]})
        self.assertEqual([r["id"] for r in backend.action("list",{})["notes"]],[mixed["id"]])
        self.assertEqual(backend.state()["active"],1)
        self.assertEqual(backend.action("list",{"q":"Private alert"})["total"],1)
        backend.action("planner_reminder_privacy",{"owner":task["id"],"id":cfg["id"],"hidden":True})
        row=next(r for r in backend.action("reminders",{})["reminders"] if r["note_id"]==task["id"])
        self.assertTrue(row["hidden"]);self.assertEqual(row["next_due"],due)
        with backend.db() as c:
            self.assertEqual(laptop.api(c,"get",{"id":task["id"]})["record"]["reminders"],[])
            self.assertNotIn(note["id"],[r["id"] for r in laptop.api(c,"notes",{})["notes"]])
            with self.assertRaises(laptop.Denied):laptop.api(c,"note",{"id":note["id"]})
        backup=backend.action("backup",{})
        backend.action("restore_backup",{"confirm":True,"backup":backup})
        row=next(r for r in backend.action("reminders",{})["reminders"] if r["note_id"]==task["id"])
        self.assertTrue(row["hidden"]);self.assertEqual(row["next_due"],due)
        current=backend.action("planner_get",{"id":task["id"]})["record"]
        hidden=backend.action("planner_record_privacy",{"id":task["id"],"revision":current["revision"],"hidden":True})
        self.assertTrue(hidden["hidden"])
        self.assertTrue(next(r for r in backend.action("reminders",{})["reminders"] if r["note_id"]==task["id"])["owner_hidden"])
        with self.assertRaises(ValueError):backend.action("planner_record_privacy",{"id":task["id"],"revision":current["revision"],"hidden":False})
        backend.action("planner_save",{**hidden,"reminders":[]})
        with backend.db() as c:
            self.assertFalse(c.execute("SELECT 1 FROM planner_preferences WHERE key LIKE 'hidden_reminder:%'").fetchone())
    def test_privacy(self):
        def save(kind,**kwargs):return backend.action("planner_save",{"id":uid(),"title":kind,"revision":0,"kind":kind,**kwargs})
        hidden=save("task",hidden=True)
        visible=save("task")
        p=save("project",members=[hidden["id"],visible["id"]],mode="pert")
        private=backend.action("save",{"id":uid(),"title":"Private","revision":0,"blocks":[]})
        backend.action("planner_note_privacy",{"id":private["id"],"hidden":True})
        public=backend.action("save",{"id":uid(),"title":"Public","revision":0,"blocks":[{"type":"task_link","target_id":hidden["id"]},{"type":"task_link","target_id":visible["id"]},{"type":"link","id":private["id"],"text":"Private"}]})
        with backend.db() as c:
            r=laptop.api(c,"get",{"id":p["id"]})
            self.assertEqual(r["record"]["members"],[visible["id"]])
            self.assertIsNone(r["forecast"])
            self.assertNotIn(hidden["id"],str(r))
            for id in (hidden["id"],uid()):
                with self.assertRaises(laptop.Denied):laptop.api(c,"get",{"id":id})
            with self.assertRaises(laptop.Denied):laptop.api(c,"note",{"id":private["id"]})
            self.assertEqual(laptop.api(c,"note",{"id":public["id"]})["record"]["blocks"],[{"type":"task_link","target_id":visible["id"]}])
            with self.assertRaises(laptop.Denied):laptop.api(c,"backup",{})
            with self.assertRaises(laptop.Denied):laptop.api(c,"save",visible)
        backend.action("planner_save",{**p,"hidden":True})
        with backend.db() as c:
            self.assertEqual(laptop.api(c,"list",{})["records"],[])
            self.assertEqual(laptop.api(c,"note",{"id":public["id"]})["record"]["blocks"],[])
        backup=backend.action("backup",{})
        backend.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertTrue(backend.action("planner_note_privacy",{"id":private["id"]})["hidden"])
        self.assertFalse(backend.action("planner_laptop_settings",{})["available"])
        backend.action("planner_laptop_settings",{"minutes":120})
        self.assertEqual(backend.action("planner_laptop_settings",{})["minutes"],120)

if __name__=="__main__":unittest.main()
