import unittest,tempfile,time,uuid
from pathlib import Path
from apps.notes import backend as notes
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
    def test_saved_measurements(self):
        act=notes.action
        d={"kind":"voice","result":{"duration":8.4,"pitch":184,"flags":["experimental","yin"],"times":[0,.1,.2],"trace":[0,None,1]}}
        row=act("measurement_save",d)
        backup_data=act("backup",{})
        act("measurement_delete",row)
        self.assertEqual(act("measurement_list",{}),[])
        act("restore_backup",{"confirm":True,"backup":backup_data})
        self.assertEqual(act("measurement_list",{})[0]["result"]["trace"],[0,None,1])
        d["result"]["times"]=[0,.2,.1]
        with self.assertRaises(ValueError):act("measurement_save",d)
    def test_measurement_removal_and_legacy_results(self):
        import json
        act=notes.action
        row=act("measurement_save",{"kind":"pulse","result":{"rate":72,"cycles":10,"flags":["regional_agreement"]}})
        self.assertEqual(act("measurement_list",{})[0]["result"]["flags"],["regional_agreement"])
        old={"rate":14,"cycles":7,"flags":["experimental","optical_flow"]}
        with self.assertRaises(ValueError):
            act("measurement_save",{"kind":"breath","result":old})
        old_id=str(uuid.uuid4())
        with notes.db() as c:
            c.execute("INSERT INTO measurement_results VALUES(?,?,?,?)",(old_id,"breath",int(time.time()*1000),json.dumps(old)))
        b=act("backup",{})
        act("measurement_delete",{"id":old_id})
        act("restore_backup",{"confirm":True,"backup":b})
        self.assertEqual(next(r for r in act("measurement_list",{}) if r["id"]==old_id)["result"]["rate"],14)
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
