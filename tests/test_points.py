import unittest,tempfile,time,uuid
from pathlib import Path
from apps.planner import backend as notes
from shared import backup

class PointTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=notes.DB
        notes.DB=Path(self.temp.name)/"notes.db"
    def tearDown(self):
        notes.DB=self.old
        self.temp.cleanup()
    def test_links_moves_and_backup(self):
        act=notes.action
        f=act("point_folder_create",{"name":"Trail"})
        p=act("point_create",{"name":"Start","latitude":40.8,"longitude":14.2,"accuracy":3.5,"captured":int(time.time()*1000)})
        n=act("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Walk","blocks":[{"type":"point","point_id":p["id"]}]})
        act("point_update",{"id":p["id"],"name":"Finish","folder":f["id"]})
        self.assertEqual(act("get",{"id":n["id"]})["blocks"][0]["point_id"],p["id"])
        self.assertEqual(act("point_get",{"id":p["id"]})["name"],"Finish")
        with tempfile.TemporaryFile() as out:
            with notes.db() as c:notes.features.backup(c,out)
            out.seek(0)
            with backup.read(out,notes.features.BACKUP_FORMAT,notes.features.BACKUP_TABLES,True,optional_tables=notes.features.OPTIONAL_TABLES) as d:
                act("point_delete",{"id":p["id"]})
                self.assertIsNone(act("point_get",{"id":p["id"]}))
                act("restore_backup",{"confirm":True,"backup":d})
        self.assertEqual(act("point_get",{"id":p["id"]})["folder"],f["id"])
        self.assertEqual(act("get",{"id":n["id"]})["blocks"][0]["point_id"],p["id"])
        act("point_folder_delete",{"id":f["id"]})
        self.assertIsNone(act("point_get",{"id":p["id"]})["folder"])
    def test_measurement_archive_retired(self):
        act=notes.action
        with notes.db() as c:
            self.assertIsNone(c.execute("SELECT name FROM sqlite_master WHERE name='measurement_results'").fetchone())
        for op in ("measurement_save","measurement_list","measurement_delete"):
            with self.assertRaises(ValueError):
                act(op,{"kind":"pulse","result":{"rate":72,"cycles":10}})
        data=act("backup",{})
        self.assertNotIn("measurement_results",data["tables"])
        # Legacy backup accepted without restoring measurements or creating a table.
        data["tables"]["measurement_results"]=[{"id":str(uuid.uuid4()),"kind":"pulse","created":1,"result":"{}"}]
        act("restore_backup",{"confirm":True,"backup":data})
        with notes.db() as c:
            self.assertIsNone(c.execute("SELECT name FROM sqlite_master WHERE name='measurement_results'").fetchone())
            # Simulate an existing database; old user records are not silently erased.
            c.execute("CREATE TABLE measurement_results(id TEXT PRIMARY KEY, kind TEXT, created INTEGER, result TEXT)")
            c.execute("INSERT INTO measurement_results VALUES(?,?,?,?)",("legacy","pulse",1,"{}"))
        self.assertNotIn("measurement_results",act("backup",{})["tables"])
        act("restore_backup",{"confirm":True,"backup":data})
        with notes.db() as c:
            self.assertEqual(c.execute("SELECT id FROM measurement_results").fetchone()[0],"legacy")
    def test_precision_gate(self):
        for accuracy in (0,10.01,100):
            with self.assertRaises(ValueError):
                notes.action("point_create",{"latitude":40,"longitude":14,"accuracy":accuracy,"captured":int(time.time()*1000)})
        with self.assertRaises(ValueError):
            notes.action("point_create",{"latitude":40,"longitude":14,"accuracy":5,"captured":int(time.time()*1000)-15000})
        p=notes.action("point_create",{"latitude":40,"longitude":14,"accuracy":10,"captured":int(time.time()*1000)})
        self.assertEqual(p["accuracy"],10)
    def test_invalid_fixes_and_links(self):
        for latitude in (True,91,float("nan")):
            with self.assertRaises(ValueError):
                notes.action("point_create",{"latitude":latitude,"longitude":14,"accuracy":1,"captured":int(time.time()*1000)})
        with self.assertRaises(ValueError):
            notes.features.validate_blocks([{"type":"point","point_id":"not a uuid"}])
        with self.assertRaises(ValueError):
            notes.action("point_create",{"latitude":40,"longitude":14,"accuracy":1,"captured":1})

if __name__=="__main__":unittest.main()
