"""Planner storage, reference semantics, forecast, migration and calendar checks."""
import copy
import datetime as dt
import pathlib
import tempfile
import unittest
import uuid
from apps.planner import backend as notes
from apps.planner import planner

def uid():return str(uuid.uuid4())
def action(name,**d):return notes.action("planner_"+name,d)

class Planner(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=notes.DB
        notes.DB=pathlib.Path(self.temp.name)/"notes.sqlite3"
    def tearDown(self):
        notes.DB=self.old
        self.temp.cleanup()
    def task(self,title="Task",**kw):
        return action("save",id=uid(),kind="task",revision=0,title=title,**kw)
    def project(self,members,edges=(),**kw):
        return action("save",id=uid(),kind="project",revision=0,title="Project",members=members,edges=list(edges),**kw)
    def note(self,blocks):
        return notes.action("save",{"id":uid(),"title":"Note","revision":0,"blocks":blocks})
    def test_fingerprint_scope(self):
        """Keep nested locks independent across phone, laptop, search, backups and history."""
        from unittest.mock import patch
        from apps.planner import privacy, laptop
        grants = set()
        def approve(op, kind, key):
            """Substitute only the post-sensor callback in the temporary SQLite fixture."""
            with notes.db() as c:
                c.execute("BEGIN IMMEDIATE")
                result = privacy.authenticated(c, op, kind, key)
                if result:
                    grants.add(result)
        folder = notes.action("folder", {"operation":"add","name":"Folder marker"})["id"]
        n = notes.action("save", {"id":uid(),"title":"Private marker","revision":0,"tags":["needle"],
            "folder":folder,"blocks":[{"type":"text","runs":[{"text":"Body marker"}]},
            {"type":"reminder","id":uid(),"title":"Private alert","due":2000000000,"repeat":"once","enabled":True}]})
        n = notes.action("save", {**n, "title":"New marker"})
        public = self.note([{"type":"link","id":n["id"],"text":"New marker"}])
        action("note_date",id=n["id"],day="2027-01-03")
        sibling = notes.action("save", {"id":uid(),"title":"Sibling","revision":0,"folder":folder,
            "blocks":[{"type":"text","runs":[{"text":"Inside sibling"}]}]})
        backup = notes.action("backup",{})
        with patch.object(privacy, "native_grants", grants.copy):
            approve("protect","note",n["id"])
            approve("protect","folder",folder)
            self.assertEqual(notes.state()["folders"], [])
            self.assertEqual(notes.state()["tags"], [])
            self.assertEqual(notes.action("list",{"q":"marker"})["total"], 0)
            self.assertEqual(notes.action("list",{})["notes"][0]["id"], public["id"])
            masked=notes.action("get",{"id":public["id"]})
            self.assertEqual(masked["blocks"][0]["text"],"Untitled")
            notes.action("save",{**masked,"title":"Updated public title"})
            self.assertEqual(notes.action("reminders",{})["reminders"], [])
            self.assertNotIn("New marker",str(action("calendar",start="2027-01-02",end="2027-01-04")))
            for op, data in [("get",{"id":n["id"],"unlock":True}),("history",n),("duplicate",{**n,"newid":uid()}),
                             ("delete",n),("save",n),("folder",{"id":folder,"operation":"delete"}),
                             ("backup",{}),("restore_backup",{"confirm":True,"backup":backup})]:
                with self.assertRaises(ValueError,msg=op):
                    notes.action(op,data)
            approve("unlock","folder",folder)
            with self.assertRaises(ValueError):
                notes.action("get",n)
            listed=notes.action("list",{"folder":folder,"q":"New marker"})
            self.assertEqual(listed["total"],1)
            self.assertEqual(listed["notes"][0]["display_title"],"New marker")
            self.assertFalse(listed["notes"][0]["preview"])
            self.assertNotIn("fingerprint",listed["notes"][0])
            self.assertEqual(notes.action("list",{"q":"Body"})["total"],0)
            self.assertEqual(notes.action("list",{"q":"needle"})["total"],0)
            with self.assertRaises(ValueError):
                notes.action("get",sibling)
            approve("unlock","note",n["id"])
            with self.assertRaises(ValueError):
                notes.action("get",sibling)
            self.assertEqual(notes.action("get",n)["title"],"New marker")
            self.assertTrue(notes.action("history",n)["revisions"])
            self.assertEqual(notes.action("get",public)["blocks"][0]["text"],"New marker")
            with notes.db() as c:
                c.execute("BEGIN IMMEDIATE")
                self.assertEqual(laptop.api(c,"folders",{"kind":"note"})["folders"], [])
                self.assertNotIn("marker",str(laptop.api(c,"notes",{})))
                with self.assertRaises(laptop.Denied):
                    laptop.api(c,"note",{"id":n["id"]})
                with self.assertRaises(laptop.Denied):
                    laptop.mutate(c,"folder_move",{"kind":"note","owner":public["id"],"folder":folder})
            grants.clear()
            with self.assertRaises(ValueError):
                notes.action("get",n)
            approve("unlock","folder",folder)
            approve("unlock","note",n["id"])
            approve("remove","note",n["id"])
            approve("remove","folder",folder)
            self.assertTrue(notes.action("backup",{})["tables"])
            approve("protect","note",n["id"])
            with self.assertRaises(ValueError):
                notes.action("get",n)

    def test_fingerprint_graph(self):
        """Enforce all parents of a shared member and hide forecasts until access is complete."""
        from apps.planner import privacy, laptop
        from unittest.mock import patch
        task=self.task("Sensitive task")
        project=self.project([task["id"]])
        root=self.project([project["id"]])
        sibling=self.task("Independent task")
        other=self.project([task["id"],sibling["id"]])
        grants=set()
        with patch.object(privacy,"native_grants",grants.copy):
            with notes.db() as c:
                c.execute("BEGIN IMMEDIATE")
                privacy.authenticated(c,"protect","task",task["id"])
                grants.add(privacy.authenticated(c,"unlock","task",task["id"]))
                privacy.authenticated(c,"protect","project",root["id"])
            grants.clear()
            self.assertEqual([r["id"] for r in action("list")["records"]],[sibling["id"]])
            for item in (task,project,root,other):
                with self.assertRaises(ValueError):
                    action("get",id=item["id"].upper())
            with self.assertRaises(ValueError):
                action("save",**{**task,"title":"Changed"})
            with notes.db() as c:
                c.execute("BEGIN IMMEDIATE")
                grants.add(privacy.authenticated(c,"unlock","project",root["id"]))
            with self.assertRaises(ValueError):
                action("get",id=task["id"])
            with notes.db() as c:
                c.execute("BEGIN IMMEDIATE")
                grants.add(privacy.authenticated(c,"unlock","task",task["id"]))
                self.assertEqual([r["id"] for r in laptop.api(c,"list",{})["records"]],[sibling["id"]])
            self.assertEqual(action("get",id=task["id"])["record"]["title"],"Sensitive task")
            self.assertEqual(len(action("list")["records"]),5)

    def test_event_folders_v8_and_named_note_filters(self):
        import json
        # A real v7 CHECK constraint is migrated without replacing IDs.
        existing=notes.action("folder",{"operation":"add","kind":"task","name":"Shared"})["id"]
        task=self.task("Preserved",folder=existing)
        with notes.db() as c:
            c.execute("ALTER TABLE planner_folders RENAME TO old_folders")
            c.execute("CREATE TABLE planner_folders(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('task','project','reminder')),name TEXT NOT NULL COLLATE NOCASE,UNIQUE(kind,name))")
            c.execute("INSERT INTO planner_folders SELECT * FROM old_folders")
            c.execute("DROP TABLE old_folders")
            c.execute("PRAGMA user_version=7")
        folder=notes.action("folder",{"operation":"add","kind":"event","name":"Shared"})["id"]
        self.assertNotEqual(existing,folder)
        self.assertEqual(action("folders",kind="task")["folders"][0]["id"],existing)
        event=action("save",id=uid(),kind="event",revision=0,title="Meeting",start="2027-01-03",folder=folder)
        records={r["id"]:r for r in action("list")["records"]}
        self.assertEqual(records[task["id"]]["folder"],existing)
        self.assertEqual(records[event["id"]]["folder"],folder)
        with self.assertRaises(ValueError):
            action("collection",kind="event",owner=event["id"],folder=existing)
        note=notes.action("save",{"id":uid(),"title":"Tagged note","revision":0,"blocks":[],"tags":["#research"]})
        saved=notes.action("planner_note_filters",{"operation":"add","name":"Research","tag":"research"})["filters"][0]
        with self.assertRaises(ValueError):notes.action("planner_note_filters",{"operation":"add","name":"research","tag":"else"})
        self.assertEqual(notes.action("list",{"tag":saved["tag"],"named_filter":True})["total"],1)
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(action("note_filters")["filters"],[saved])
        self.assertEqual(action("folders",kind="event")["folders"][0]["id"],folder)
        notes.action("folder",{"operation":"delete","kind":"event","id":folder})
        self.assertIsNone(next(r for r in action("list")["records"] if r["id"]==event["id"])["folder"])
        action("note_filters",operation="delete",id=saved["id"])
        self.assertEqual(action("note_filters")["filters"],[])

    def test_calendar_schedule_boundaries_and_restore(self):
        import os,time
        from apps.planner import reminders
        from shared.schedule_contract import MAX_EPOCH
        for year in (1,1600,2200,2400,9999):
            entries=action("calendar",start=f"{year:04d}-12-25",end=f"{year:04d}-12-31")["entries"]
            self.assertIn("Natale",[e["title"] for e in entries])
        config=reminders.validate({"id":uid(),"due":4102444800,"repeat":"daily","enabled":True})
        self.assertGreater(reminders.occurrence_after(config,config["due"]),config["due"])
        n=self.note([config])
        notes.action("reminder_control",{"note_id":n["id"],"id":config["id"],"operation":"complete","occurrence":config["due"]})
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertIsNone(reminders.occurrence_after({**config,"due":MAX_EPOCH},MAX_EPOCH))
        old=os.environ.get("TZ")
        try:
            os.environ["TZ"]="Europe/Rome";time.tzset()
            stamp=int(dt.datetime(2026,12,7,0,30).timestamp())
            event=action("save",id=uid(),kind="event",revision=0,title="Travel",start="2026-12-07",clock={"due":stamp,"seconds":3600,"repeat":"once"})
            os.environ["TZ"]="America/New_York";time.tzset()
            current=action("get",id=event["id"])["record"]
            self.assertEqual(current["start"],"2026-12-06")
            self.assertEqual(current["clock"]["due"],stamp)
            current=action("save",**{**current,"title":"Travel edited"})
            self.assertEqual(current["start"],"2026-12-06")
            notes.action("restore_backup",{"confirm":True,"backup":notes.action("backup",{})})
        finally:
            if old is None:os.environ.pop("TZ",None)
            else:os.environ["TZ"]=old
            time.tzset()
    def test_completed_calendar_reminder_and_derived_schedule(self):
        import time,json
        rid=uid();due=int(time.time())+86400
        day=dt.datetime.fromtimestamp(due).date().isoformat()
        n=self.note([{"type":"reminder","id":rid,"title":"Future","due":due,"enabled":True}])
        def occurrences():return [e for e in action("calendar",start=day,end=day)["entries"] if e.get("reminder_id")==rid]
        self.assertEqual(len(occurrences()),1)
        notes.action("reminder_control",{"note_id":n["id"],"id":rid,"operation":"complete","occurrence":due})
        self.assertFalse(occurrences())
        t=self.task(schedule_mode="items",states=["todo","done"],items=[{"id":uid(),"title":"A","duration":[1,2,3],"start":"2200-01-01","deadline":"2200-01-02"}])
        with notes.db() as c:
            stored=json.loads(c.execute("SELECT data FROM planner_records WHERE id=?",(t["id"],)).fetchone()[0])
            self.assertFalse(set(stored)&{"view","start","deadline","duration"})
        self.assertEqual(action("get",id=t["id"])["record"]["duration"],[1,2,3])
    def test_unbounded_collection_and_v5_projection_migration(self):
        import json
        t=self.task(schedule_mode="items",items=[{"id":uid(),"title":"A","duration":[1,1,1]}])
        with notes.db() as c:
            stored=json.loads(c.execute("SELECT data FROM planner_records WHERE id=?",(t["id"],)).fetchone()[0])
            # v5 stored redundant projections. A stale projection must not
            # survive migration or silently override authoritative item data.
            stored.update(view="board",start="2026-01-01",deadline="2026-01-02",duration=[99,99,99])
            c.execute("UPDATE planner_records SET data=? WHERE id=?",(json.dumps(stored),t["id"]))
            c.execute("PRAGMA user_version=5")
        migrated=action("get",id=t["id"])["record"]
        self.assertEqual(migrated["revision"],t["revision"])
        self.assertEqual(migrated["duration"],[1,1,1])
        self.assertIsNone(migrated["start"])
        with notes.db() as c:
            raw=json.loads(c.execute("SELECT data FROM planner_records WHERE id=?",(t["id"],)).fetchone()[0])
            self.assertFalse(set(raw)&{"view","start","deadline","duration"})
            data=planner.validate("task",{"title":"Another record","states":["todo","done"],"schedule_mode":"items","items":[]})
            for _ in range(1001):planner.write(c,uid(),"task",1,data)
        self.task("Beyond old global limit")
        self.assertEqual(len(action("list")["records"]),1003)
        notes.action("restore_backup",{"confirm":True,"backup":notes.action("backup",{})})
        self.assertEqual(len(action("list")["records"]),1003)
    def test_due_lookup_only_decodes_reminder_owners(self):
        from unittest.mock import patch
        from apps.planner import reminders,features
        due=2000000000;rid=uid()
        for i in range(15):self.note([{"type":"text","runs":[{"text":f"Unrelated {i}","marks":[]}]}])
        n=self.note([{"type":"reminder","id":rid,"title":"Due","due":due,"enabled":True}])
        with notes.db() as c,patch.object(features,"decode",wraps=features.decode) as decode:
            rows=reminders.entries(c,[(n["id"],rid)])
            self.assertEqual(len(rows),1)
            self.assertEqual(decode.call_count,1)
            decode.reset_mock()
            reminders.tick(c,now=due,sender=lambda row:None,remover=lambda *args:None)
            self.assertEqual(decode.call_count,1)
    def test_examples_collections_and_reminder_delete(self):
        self.assertEqual(action("examples")["created"],["note","reminder","task","project"])
        self.assertEqual(action("examples")["created"],[])
        rows=action("list")["records"];t=next(r for r in rows if r["kind"]=="task")
        p=next(r for r in rows if r["kind"]=="project")
        self.assertEqual(action("get",id=p["id"])["record"]["members"],[t["id"]])
        self.assertEqual(notes.action("list",{})["total"],1)
        reminder=notes.action("reminders",{})["reminders"][0]
        self.assertEqual(reminder["title"],"Example reminder")
        folders={kind:notes.action("folder",{"operation":"add","kind":kind,"name":"Examples"})["id"] for kind in ("note","task","project","reminder")}
        for kind,owner,id in [("task",t["id"],None),("project",p["id"],None),("reminder",reminder["note_id"],reminder["id"])]:
            data={"kind":kind,"owner":owner,"pinned":True,"folder":folders[kind]}
            if id:data["id"]=id
            self.assertEqual(action("collection",**data),{"pinned":True,"folder":folders[kind]})
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertTrue(all(r["pinned"] and r["folder"]==folders[r["kind"]] for r in action("list")["records"]))
        reminder=notes.action("reminders",{})["reminders"][0]
        self.assertTrue(reminder["pinned"])
        with self.assertRaises(ValueError):action("delete_reminder",owner=reminder["note_id"],id=reminder["id"],revision=0,confirm=True)
        action("delete_reminder",owner=reminder["note_id"],id=reminder["id"],revision=reminder["owner_revision"],confirm=True)
        self.assertFalse(notes.action("reminders",{})["reminders"])
        self.assertEqual(notes.action("list",{})["total"],1)
        self.assertEqual(action("examples")["created"],[])
    def test_folder_namespaces_and_legacy_migration(self):
        import json
        self.assertEqual(action("examples")["created"],["note","reminder","task","project"])
        t,p=sorted(action("list")["records"],key=lambda r:r["kind"],reverse=True)
        self.assertEqual(t["kind"],"task")
        rr=notes.action("reminders",{})["reminders"][0]
        n=notes.action("list",{})["notes"][0]
        n=notes.action("get",{"id":n["id"]})
        old=notes.action("folder",{"operation":"add","name":"Shared"})["id"]
        notes.action("save",{**n,"folder":old})
        assignments=[("task",t["id"],None),("project",p["id"],None),("reminder",rr["note_id"],rr["id"])]
        with notes.db() as c:
            for k,owner,rid in assignments:
                key=planner.collection_key(k,owner,rid)
                c.execute("INSERT OR REPLACE INTO planner_preferences VALUES(?,?)",(key,json.dumps({"pinned":True,"folder":old})))
            c.execute("DROP TABLE planner_folders")
            c.execute("PRAGMA user_version=6")
        ids={}
        for k,owner,rid in assignments:
            folders=action("folders",kind=k)["folders"]
            self.assertEqual([f["name"] for f in folders],["Shared"])
            ids[k]=folders[0]["id"]
            self.assertNotEqual(ids[k],old)
            with self.assertRaises(ValueError):action("collection",kind=k,owner=owner,**({"id":rid} if rid else {}),folder=old)
            self.assertEqual(action("collection",kind=k,owner=owner,**({"id":rid} if rid else {}),folder=ids[k]),{"pinned":True,"folder":ids[k]})
        self.assertEqual(len(set(ids.values())),3)
        self.assertEqual(notes.action("get",{"id":n["id"]})["folder"],old)
        self.assertEqual(action("folders",kind="note")["folders"],[{"id":old,"name":"Shared"}])
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        for k in ids:self.assertEqual(action("folders",kind=k)["folders"][0]["id"],ids[k])
        # Legacy backups do not contain the new folder table.
        legacy=notes.action("backup",{})
        legacy["tables"].pop("planner_folders")
        for row in legacy["tables"]["planner_preferences"]:
            if row["key"].startswith("collection:"):
                row["value"]=json.dumps({"pinned":True,"folder":old})
        notes.action("restore_backup",{"confirm":True,"backup":legacy})
        for k in ids:self.assertEqual(action("folders",kind=k)["folders"][0]["id"],ids[k])
        with self.assertRaises(ValueError):notes.action("folder",{"operation":"delete","kind":"project","id":ids["task"]})
        notes.action("folder",{"operation":"rename","kind":"task","id":ids["task"],"name":"Tasks only"})
        notes.action("folder",{"operation":"delete","kind":"task","id":ids["task"]})
        self.assertEqual(action("folders",kind="task")["folders"],[])
        rows={r["kind"]:r for r in action("list")["records"]}
        self.assertIsNone(rows["task"]["folder"])
        self.assertEqual(rows["project"]["folder"],ids["project"])
        self.assertEqual(action("folders",kind="note")["folders"][0]["name"],"Shared")
        self.assertEqual(notes.action("reminders",{})["reminders"][0]["folder"],ids["reminder"])
    def test_item_workflow_and_nested_projects(self):
        a,b=uid(),uid()
        states=["todo","progress","Review","done"]
        t=self.task(states=states,schedule_mode="items",items=[
            {"id":a,"title":"First","status":"Review","start":"2026-12-07","deadline":"2026-12-08","duration":[1,2,3]},
            {"id":b,"title":"Second","status":"todo","start":"2026-12-09","deadline":"2026-12-10","duration":[2,2,2]}])
        self.assertEqual(t["view"],"board")
        self.assertEqual(t["duration"],[3,4,5])
        self.assertEqual((t["start"],t["deadline"]),("2026-12-07","2026-12-10"))
        with self.assertRaises(ValueError):action("save",**{**t,"states":["todo","done"]})
        calendar=action("calendar",start="2026-12-07",end="2026-12-10")["entries"]
        self.assertEqual({e["item"] for e in calendar if e["id"]==t["id"]},{a,b})
        child=self.project([t["id"]],mode="pert")
        other=self.task(schedule_mode="items",items=[{"id":uid(),"title":"Third","duration":[3,3,3]}])
        root=self.project([child["id"],other["id"]],[[child["id"],other["id"]]],mode="pert")
        self.assertAlmostEqual(action("get",id=root["id"])["forecast"]["duration"],7)
        with self.assertRaises(ValueError):action("save",**{**child,"members":[root["id"]]})
        before=action("get",id=root["id"])["record"]["revision"]
        t=action("save",**{**t,"items":[{**i,"duration":[2,2,2]} if i["id"]==a else i for i in t["items"]]})
        self.assertGreater(action("get",id=root["id"])["record"]["revision"],before)
        task_folder=notes.action("folder",{"operation":"add","kind":"task","name":"Independent"})["id"]
        project_folder=notes.action("folder",{"operation":"add","kind":"project","name":"Independent"})["id"]
        action("collection",kind="task",owner=t["id"],folder=task_folder)
        action("collection",kind="project",owner=root["id"],folder=project_folder)
        self.assertEqual(action("get",id=root["id"])["record"]["members"],[child["id"],other["id"]])
        self.assertEqual(action("get",id=child["id"])["record"]["members"],[t["id"]])
        root=action("get",id=root["id"])["record"]
        root=action("record_privacy",id=root["id"],revision=root["revision"],hidden=True)
        self.assertTrue(next(r for r in action("list")["records"] if r["id"]==t["id"])["inherited_hidden"])
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(action("get",id=t["id"])["record"]["states"],states)
        child=action("get",id=child["id"])["record"]
        action("delete",id=child["id"],revision=child["revision"],confirm=True)
        self.assertEqual(action("get",id=root["id"])["record"]["members"],[other["id"]])
        self.assertEqual(action("get",id=t["id"])["record"]["items"][0]["id"],a)
    def test_many_states_and_shared_membership(self):
        states=["todo",*[f"Stage {i}" for i in range(1,51)],"done"]
        item=uid();rid=uid()
        t=self.task(states=states,schedule_mode="items",items=[{"id":item,"title":"Shared","status":states[-2],"start":"2026-12-07","deadline":"2026-12-07","duration":[2,2,2]}],
            reminders=[{"type":"reminder","id":rid,"title":"Shared alert","due":2000000000,"enabled":True}])
        self.assertEqual(t["states"],states)
        a,b=self.project([t["id"]]),self.project([t["id"]])
        root=self.project([a["id"],b["id"]],[[a["id"],b["id"]]],mode="pert")
        root_id=root["id"];before=action("get",id=root_id)["record"]["revision"]
        self.assertEqual(action("get",id=root_id)["forecast"]["duration"],2)
        self.assertTrue(action("get",id=root_id)["forecast"]["shared_members"])
        listed=next(r for r in action("list")["records"] if r["id"]==t["id"])
        self.assertEqual(set(listed["parents"]),{a["id"],b["id"]})
        calendar=action("calendar",start="2026-12-07",end="2026-12-07")["entries"]
        dated=[e for e in calendar if e["id"]==t["id"] and e["kind"]=="task"]
        self.assertEqual(len(dated),1)
        self.assertEqual(set(dated[0]["project_path"]),{a["id"],b["id"],root_id})
        self.assertEqual(len([r for r in notes.action("reminders",{})["reminders"] if r["id"]==rid]),1)
        t=action("save",**{**t,"title":"Updated once"})
        self.assertEqual(action("get",id=root_id)["record"]["revision"],before+1)
        self.assertEqual(action("get",id=a["id"])["tasks"][0]["title"],"Updated once")
        self.assertEqual(action("get",id=b["id"])["tasks"][0]["title"],"Updated once")
        a=action("get",id=a["id"])["record"]
        with self.assertRaises(ValueError):action("save",**{**a,"members":[root_id]})
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        t=action("get",id=t["id"])["record"];self.assertEqual(t["states"],states)
        a=action("get",id=a["id"])["record"]
        action("delete",id=a["id"],revision=a["revision"],confirm=True)
        self.assertEqual(action("get",id=b["id"])["record"]["members"],[t["id"]])
        self.assertEqual(action("get",id=root_id)["record"]["members"],[b["id"]])
        t=action("get",id=t["id"])["record"];action("delete",id=t["id"],revision=t["revision"],confirm=True)
        self.assertEqual(action("get",id=b["id"])["record"]["members"],[])
    def test_shared_work_and_computation_budget(self):
        from unittest.mock import patch
        from apps.planner import gert
        t=self.task("Shared",schedule_mode="items",items=[{"id":uid(),"title":"One","duration":[2,2,2]}])
        a,b=self.project([t["id"]]),self.project([t["id"]])
        model={"type":"sequence","children":[{"type":"task","id":x["id"]} for x in (a,b)]}
        p=self.project([a["id"],b["id"]],mode="gert",gert_model=model,gert_trials=100)
        f=action("get",id=p["id"])["forecast"]
        self.assertEqual(f["mean"],2)
        self.assertEqual(f["completion_rate"],1)
        self.assertTrue(f["shared_members"])
        with patch.object(gert,"MAX_WORK",100):
            partial=action("get",id=p["id"])["forecast"]
            self.assertEqual(partial["status"],"partial")
            self.assertIsNone(partial["completion_rate"])
            self.assertGreater(partial["not_run"],0)
            self.assertEqual(partial["counts"]["truncated"],0)
            self.assertEqual(partial["observed_completion_rate"],1)
        # Contradictory cross-project dependencies are not assigned a fake time.
        x=self.task("Other",duration=[3,3,3])
        left=self.project([t["id"],x["id"]],[[t["id"],x["id"]]])
        right=self.project([t["id"],x["id"]],[[x["id"],t["id"]]])
        conflict=self.project([left["id"],right["id"]],mode="pert")
        self.assertEqual(action("get",id=conflict["id"])["forecast"]["status"],"dependency_conflict")
        conflict=action("save",**{**conflict,"mode":"gert","gert_model":{"type":"parallel","children":[{"type":"task","id":left["id"]},{"type":"task","id":right["id"]}]},"gert_trials":10})
        f=action("get",id=conflict["id"])["forecast"]
        self.assertEqual(f["status"],"dependency_conflict")
        self.assertEqual(f["invalid_trials"],10)
        self.assertIsNone(f["completion_rate"])
        # The same stochastic child referenced by two parent groups executes
        # and chooses once. A 50% success chance must not become 25%.
        child=self.project([t["id"]],mode="gert",gert_model={"type":"choice","options":[{"probability":.5,"node":{"type":"task","id":t["id"]}},{"probability":.5,"node":{"type":"failure"}}]})
        left,right=self.project([child["id"]]),self.project([child["id"]])
        root=self.project([left["id"],right["id"]],mode="gert",gert_model={"type":"parallel","children":[{"type":"task","id":x["id"]} for x in (left,right)]},gert_trials=1000)
        f=action("get",id=root["id"])["forecast"]
        self.assertAlmostEqual(f["completion_rate"],.5,delta=.05)
        self.assertEqual(f["mean"],2)
        deterministic=self.task("Many fixed estimates",schedule_mode="items",items=[{"id":uid(),"title":str(i),"duration":[1,1,1]} for i in range(200)])
        root=self.project([deterministic["id"]],mode="gert",gert_model={"type":"task","id":deterministic["id"]},gert_trials=2000)
        f=action("get",id=root["id"])["forecast"]
        self.assertEqual(f["completion_rate"],1)
        self.assertEqual(f["mean"],200)
    def test_nested_gert_realizations(self):
        a,b,c=[self.task(k,duration=[v,v,v]) for k,v in [("A",1),("B",5),("C",2)]]
        node=lambda r:{"type":"task","id":r["id"]}
        choice={"type":"choice","options":[{"probability":.75,"node":node(a)},{"probability":.25,"node":node(b)}]}
        child=self.project([a["id"],b["id"]],mode="gert",gert_model=choice)
        root=self.project([child["id"],c["id"]],mode="gert",gert_model={"type":"sequence","children":[node(child),node(c)]},gert_trials=2000)
        f=action("get",id=root["id"])["forecast"]
        self.assertEqual(f["counts"],{"success":2000,"failure":0,"truncated":0})
        self.assertAlmostEqual(f["mean"],4,delta=.2);self.assertEqual(f["median"],3);self.assertEqual(f["p90"],7)
        self.assertEqual(f["criticality"][child["id"]],1)
        self.assertEqual(f,action("get",id=root["id"])["forecast"])
        child=action("get",id=child["id"])["record"]
        model={"type":"choice","options":[{"probability":.5,"node":{"type":"sequence","children":[node(a),node(b)]}},{"probability":.5,"node":{"type":"failure"}}]}
        child=action("save",**{**child,"gert_model":model})
        f=action("get",id=root["id"])["forecast"]
        self.assertAlmostEqual(f["completion_rate"],.5,delta=.04);self.assertEqual(f["mean"],8)
        bounded={"type":"repeat","max_visits":2,"repeat_probability":.9,"on_limit":"truncated","node":{"type":"sequence","children":[node(a),node(b)]}}
        child=action("save",**{**child,"gert_model":bounded})
        f=action("get",id=root["id"])["forecast"]
        self.assertAlmostEqual(f["counts"]["truncated"]/2000,.81,delta=.04)
        self.assertEqual(f["counts"]["failure"],0)
        # A non-GERT subproject is sampled as its actual all-required DAG.
        child=action("save",**{**child,"mode":"pert","edges":[]})
        f=action("get",id=root["id"])["forecast"]
        self.assertEqual(f["mean"],7);self.assertEqual(f["counts"]["success"],2000)
        # Nested repeat of a probabilistic child, with an explicit failure exit.
        child=action("save",**{**child,"mode":"gert","gert_model":choice})
        root=action("get",id=root["id"])["record"]
        root=action("save",**{**root,"gert_model":{"type":"sequence","children":[{"type":"repeat","max_visits":3,"repeat_probability":1,"on_limit":"success","node":node(child)},node(c)]}})
        f=action("get",id=root["id"])["forecast"]
        self.assertAlmostEqual(f["mean"],8,delta=.25)
        self.assertEqual(f["example"]["path"][:3],[[child["id"],1],[child["id"],2],[child["id"],3]])
    def test_legacy_schedule_is_not_duplicated(self):
        t=self.task(start="2026-12-06",deadline="2026-12-08",duration=[3,3,3],items=[{"id":uid(),"title":"One"},{"id":uid(),"title":"Two"}])
        t=action("save",**{**t,"schedule_mode":"items","items":[{**t["items"][0],"duration":[1,1,1]},t["items"][1]]})
        self.assertIsNone(t["duration"])
        self.assertEqual(t["legacy_schedule"]["duration"],[3,3,3])
        self.assertNotIn("duration",t["items"][1])
    def test_revision_and_live_references(self):
        item=uid();t=self.task(items=[{"id":item,"title":"Bread","status":"todo"}])
        p=self.project([t["id"]])
        block={"type":"task_link","target_id":t["id"]}
        n=self.note([block,block,{"type":"project_link","target_id":p["id"]},{"type":"task","runs":[{"text":"Inline checkbox","marks":[]}],"checked":False}])
        self.assertEqual(n["blocks"][0],block)
        self.assertEqual(action("references",id=t["id"]),{"notes":1,"projects":1})
        updated=action("save",**{**t,"view":"board","items":[{"id":item,"title":"Bread","status":"done"}]})
        self.assertEqual(updated["items"][0]["id"],item)
        self.assertTrue(planner.done(updated))
        self.assertTrue(action("get",id=p["id"])["tasks"][0]["done"])
        with self.assertRaises(ValueError):action("save",**t)
        with self.assertRaises(ValueError):action("save",**p)
        n=notes.action("save",{**n,"title":"Changed title"})
        self.assertEqual(action("get",id=t["id"])["record"]["items"][0]["status"],"done")
        self.assertEqual(n["blocks"][3]["checked"],False)
        action("delete",id=t["id"],revision=updated["revision"],confirm=True)
        self.assertEqual(action("get",id=p["id"])["record"]["members"],[])
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"][0],block)
        with self.assertRaises(ValueError):action("save",**{**t,"revision":0})
    def test_project_pert_and_graph(self):
        a,b,c=[self.task(k,duration=[v,v,v]) for k,v in [("A",2),("B",4),("C",3)]]
        ids=[t["id"] for t in (a,b,c)]
        p=self.project(ids,[[ids[0],ids[2]],[ids[1],ids[2]]],mode="pert",start="2026-04-01")
        f=action("get",id=p["id"])["forecast"]
        self.assertEqual(f["duration"],7)
        self.assertEqual(f["rows"][ids[2]]["forecast_end"],"2026-04-07")
        self.assertEqual(f["rows"][ids[0]]["float"],2)
        self.assertEqual(f["critical_edges"],[[ids[1],ids[2]]])
        a=action("save",**{**a,"duration":[4,4,4]})
        f=action("get",id=p["id"])["forecast"]
        self.assertEqual(f["critical_edges"],[[ids[0],ids[2]],[ids[1],ids[2]]])
        current=action("get",id=p["id"])["record"]
        with self.assertRaises(ValueError):action("save",**{**current,"edges":current["edges"]+[[ids[2],ids[0]]]})
        shared=self.project([ids[0]])
        self.assertEqual(action("get",id=shared["id"])["record"]["members"],[ids[0]])
        c=action("save",**{**c,"duration":[1,2,9]})
        self.assertEqual(action("get",id=p["id"])["forecast"]["rows"][ids[2]]["duration"],3)
        action("save",**{**c,"duration":None})
        self.assertEqual(action("get",id=p["id"])["forecast"]["status"],"incomplete")
        with self.assertRaises(ValueError):self.task(duration=[3,2,1])
        with self.assertRaises(ValueError):self.task(duration=[1,2,float("inf")])
        with self.assertRaises(ValueError):self.task(start="2026-03-02",deadline="2026-03-01")
    def test_calendar_and_backup(self):
        n=self.note([])
        t=self.task(start="2026-04-04",deadline="2026-04-06")
        p=self.project([t["id"]])
        action("note_date",id=n["id"],day="2026-04-06")
        e=action("save",id=uid(),revision=0,kind="event",title="Birthday",start="2026-04-06")
        action("holidays",region="IT")
        r=action("calendar",start="2026-04-06",end="2026-04-06")
        self.assertEqual({x["kind"] for x in r["entries"]},{"note","task","event","holiday"})
        self.assertEqual(next(x for x in r["entries"] if x["kind"]=="task")["project"],p["id"])
        self.assertEqual(sum(x["kind"]=="task" for x in r["entries"]),1)
        self.assertIn("Capodanno",[x["title"] for x in action("calendar",start="2031-01-01",end="2031-01-01")["entries"]])
        self.assertEqual([x["title"] for x in action("calendar",start="2026-10-04",end="2026-10-04")["entries"]],["San Francesco d’Assisi"])
        from apps.planner import features
        from shared import backup as archive
        with tempfile.TemporaryFile() as file:
            with notes.db() as c:features.backup(c,file)
            with archive.read(file,features.BACKUP_FORMAT,features.BACKUP_TABLES,True,optional_tables=features.OPTIONAL_TABLES) as data:
                notes.action("restore_backup",{"confirm":True,"backup":data})
        self.assertEqual(action("get",id=t["id"])["record"]["start"],"2026-04-04")
        with self.assertRaises(ValueError):action("note_date",id=n["id"],day="2026-04-08",expected=None)
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(action("get_note_date",id=n["id"])["day"],"2026-04-06")
        self.assertEqual(action("calendar",start="2026-04-06",end="2026-04-06")["holiday_region"],"IT")
        self.assertGreater(action("get",id=e["id"])["record"]["revision"],e["revision"])
        # Invalid restored graph rolls back the complete replacement.
        bad=copy.deepcopy(backup)
        import json
        row=next(x for x in bad["tables"]["planner_records"] if x["kind"]=="project")
        data=json.loads(row["data"]);data["members"]=[uid()];row["data"]=json.dumps(data)
        with self.assertRaises(ValueError):notes.action("restore_backup",{"confirm":True,"backup":bad})
        self.assertEqual(action("get",id=p["id"])["record"]["members"],[t["id"]])
        old=copy.deepcopy(backup)
        for k in planner.TABLES:old["tables"].pop(k)
        notes.action("restore_backup",{"confirm":True,"backup":old})
        self.assertEqual(action("list")["records"],[])
        self.assertIsNone(action("get_note_date",id=n["id"])["day"])
        with self.assertRaises(ValueError):action("save",**{**t,"revision":0})
    def test_reminder_calendar_occurrences(self):
        stamp=int(dt.datetime(2026,12,6,9,30).timestamp())
        rid=uid()
        n=self.note([{"type":"reminder","id":rid,"title":"Daily","due":stamp,"repeat":"daily","enabled":True,"lead":30}])
        entries=[x for x in action("calendar",start="2026-12-06",end="2026-12-08")["entries"] if x["kind"]=="reminder"]
        self.assertEqual(len(entries),3)
        self.assertEqual(entries[0]["id"],n["id"])
        self.assertEqual(entries[0]["reminder_id"],rid)
        self.assertEqual(entries[0]["time"]-entries[0]["alert"],1800)
    def test_card_body_and_reminder_lifecycle(self):
        item=uid();rid=uid();body="First line\nSecond line"
        t=self.task(view="board",items=[{"id":item,"title":"Card","body":body,"status":"todo"}],
            reminders=[{"type":"reminder","id":rid,"title":"Card alert","due":2000000000,"repeat":"once","enabled":True,"item":item}])
        self.assertEqual(t["items"][0]["body"],body)
        for status in ("progress","done","todo"):
            t=action("save",**{**t,"items":[{**t["items"][0],"status":status}]})
            self.assertEqual(t["items"][0]["body"],body)
            self.assertEqual(t["reminders"][0]["id"],rid)
            self.assertEqual(t["reminders"][0]["enabled"],status=="progress")
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        t=action("get",id=t["id"])["record"]
        self.assertEqual(t["items"][0]["body"],body)
        with self.assertRaises(ValueError):action("save",**{**t,"items":[{**t["items"][0],"body":"x"*16001}]})
        t=action("save",**{**t,"items":[]})
        self.assertEqual(t["reminders"],[])
    def test_shared_scheduler_task_item_event_and_restore(self):
        from apps.planner import reminders
        from shared.schedule_contract import NEXT_REMINDER
        now=2000000000
        item=uid();rid=uid()
        cfg={"type":"reminder","id":rid,"title":"Work","due":now,"repeat":"daily","enabled":True,"item":item}
        t=self.task(items=[{"id":item,"title":"Part","status":"todo"}],reminders=[cfg])
        p=self.project([t["id"]])
        e=action("save",id=uid(),kind="event",revision=0,title="Appointment",start="2033-05-18",reminders=[{**cfg,"id":uid(),"item":None}])
        posted=[];removed=[]
        with notes.db() as c:
            self.assertEqual(c.execute(NEXT_REMINDER).fetchone()[0],now)
            reminders.tick(c,now=now,sender=posted.append,remover=lambda *a:removed.append(a))
            self.assertEqual(len(posted),2)
            task=next(row for row in posted if row["owner_kind"]=="task")
            self.assertEqual(task["item"],item)
            self.assertEqual(task["project"],p["id"])
            reminders.control(c,t["id"],rid,"snooze",now=now+1)
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        with notes.db() as c:
            row=next(x for x in reminders.entries(c) if x["id"]==rid)
            self.assertEqual(row["snooze"],now+601)
        t=action("get",id=t["id"])["record"]
        t=action("save",**{**t,"items":[{"id":item,"title":"Part","status":"done"}]})
        self.assertFalse(t["reminders"][0]["enabled"])
        with notes.db() as c:
            self.assertIsNone(next(x for x in reminders.entries(c) if x["id"]==rid)["next_due"])
        t=action("save",**{**t,"items":[{"id":item,"title":"Part","status":"todo"}]})
        self.assertFalse(t["reminders"][0]["enabled"])
        t=action("save",**{**t,"reminders":[{**t["reminders"][0],"enabled":True}]})
        t=action("save",**{**t,"items":[]})
        self.assertEqual(t["reminders"],[])
        with notes.db() as c:self.assertFalse(any(x["id"]==rid for x in reminders.entries(c)))
        e=action("get",id=e["id"])["record"]
        action("delete",id=e["id"],revision=e["revision"],confirm=True)
        with notes.db() as c:self.assertIsNone(c.execute(NEXT_REMINDER).fetchone()[0])
    def test_gert_branches_and_bounded_rework(self):
        a,b,c=[self.task(k,duration=[v,v,v]) for k,v in [("A",2),("B",1),("C",5)]]
        ids=[t["id"] for t in (a,b,c)]
        def node(i):return {"type":"task","id":ids[i]}
        branch={"type":"choice","options":[{"probability":.75,"node":node(1)},{"probability":.25,"node":node(2)}]}
        model={"type":"sequence","children":[node(0),branch]}
        p=self.project(ids,mode="gert",gert_model=model,gert_seed=42,gert_trials=2000)
        f=action("get",id=p["id"])["forecast"]
        self.assertEqual(f["counts"],{"success":2000,"failure":0,"truncated":0})
        self.assertAlmostEqual(f["mean"],4,delta=.2)
        self.assertAlmostEqual(f["criticality"][ids[1]],.75,delta=.05)
        self.assertEqual(f["criticality"][ids[0]],1)
        self.assertEqual(f,action("get",id=p["id"])["forecast"])
        model={"type":"parallel","children":[node(0),{"type":"repeat","node":node(1),"max_visits":3,"repeat_probability":1,"on_limit":"success"},node(2)]}
        p=action("save",**{**p,"gert_model":model})
        f=action("get",id=p["id"])["forecast"]
        self.assertEqual(f["mean"],5)
        self.assertEqual(f["criticality"][ids[2]],1)
        model["children"][1]["repeat_probability"]=.8
        model["children"][1]["on_limit"]="truncated"
        p=action("save",**{**p,"gert_model":model})
        f=action("get",id=p["id"])["forecast"]
        self.assertGreater(f["counts"]["truncated"],0)
        self.assertGreater(f["counts"]["success"],0)
        model["children"][1]["on_limit"]="failure"
        p=action("save",**{**p,"gert_model":model})
        self.assertGreater(action("get",id=p["id"])["forecast"]["counts"]["failure"],0)
        with self.assertRaises(ValueError):action("save",**{**p,"gert_model":{"type":"sequence","children":[node(0),node(0)]}})
    def test_timed_recurrence_and_regions(self):
        due=int(dt.datetime(2026,12,6,23,30).timestamp())
        event=action("save",id=uid(),revision=0,kind="event",title="Timed",start="2026-12-06",clock={"due":due,"seconds":7200,"repeat":"daily","end":"count","count":2})
        entries=[x for x in action("calendar",start="2026-12-07",end="2026-12-08")["entries"] if x["kind"]=="event"]
        self.assertEqual(len(entries),2)
        self.assertEqual(entries[0]["time"],due)
        self.assertEqual(entries[0]["end_time"],due+7200)
        for region,date,title in [("IT-MI","2026-12-07","Sant’Ambrogio (Milano)"),("IT-BR","2026-09-07","Santi Patroni (Brindisi)"),("IT-BR-MI","2035-12-07","Sant’Ambrogio (Milano)")]:
            action("holidays",region=region)
            self.assertIn(title,[x["title"] for x in action("calendar",start=date,end=date)["entries"]])
    def test_holiday_rules_and_old_preferences(self):
        annual={"id":uid(),"title":"Personal annual","kind":"annual","month":2,"day":29,"enabled":True}
        once={"id":uid(),"title":"One day","kind":"once","date":"2035-04-04","enabled":True}
        offset={"id":uid(),"title":"Easter rule","kind":"easter","offset":-2,"enabled":True}
        off={**annual,"id":uid(),"title":"Disabled","enabled":False}
        rules=[annual,once,offset,off]
        with self.assertRaises(ValueError):action("holidays",region="IT-BR-MI",optional=rules)
        import json
        with notes.db() as c:c.execute("INSERT INTO planner_preferences VALUES('optional_holidays',?)",(json.dumps([offset]),))
        action("holidays",region="IT-BR-MI",optional=rules)
        with self.assertRaises(ValueError):action("holidays",region="IT-BR-MI",optional=[{**offset,"offset":1}])
        self.assertEqual(action("holidays")["optional"],rules)
        def titles(date):return [x["title"] for x in action("calendar",start=date,end=date)["entries"] if x["kind"]=="holiday"]
        self.assertIn("Natale",titles("2099-12-25"))
        self.assertIn("San Francesco d’Assisi",titles("2099-10-04"))
        self.assertNotIn("San Francesco d’Assisi",titles("2025-10-04"))
        self.assertIn("Santi Patroni (Brindisi)",titles("2035-09-03"))
        self.assertIn("Sant’Ambrogio (Milano)",titles("2035-12-07"))
        self.assertIn("Personal annual",titles("2036-02-29"))
        self.assertNotIn("Disabled",titles("2036-02-29"))
        self.assertIn("One day",titles("2035-04-04"))
        self.assertNotIn("One day",titles("2036-04-04"))
        self.assertIn("Easter rule",titles("2035-03-23"))
        self.assertIn("Pasquetta",titles("2035-03-26"))
        with self.assertRaises(ValueError):action("holidays",region="FR")
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(action("holidays")["optional"],rules)
        with notes.db() as c:c.execute("UPDATE planner_preferences SET value='DE' WHERE key='holiday_region'")
        self.assertEqual(action("holidays")["region"],"IT")
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(action("holidays")["region"],"IT")
    def test_upgrade_v4_keeps_delivery_state(self):
        from apps.planner import reminders
        rid=uid();now=2000000000
        n=self.note([{"type":"reminder","id":rid,"title":"Legacy","due":now,"repeat":"daily","enabled":True}])
        with notes.db() as c:
            reminders.tick(c,now=now,sender=lambda r:None,remover=lambda *a:None)
            reminders.control(c,n["id"],rid,"snooze",now=now+10)
            before=dict(c.execute("SELECT * FROM note_reminder_state WHERE note_id=?",(n["id"],)).fetchone())
            # Reconstruct the v4 foreign-key constraint and schema version.
            c.execute("DROP TRIGGER note_reminder_delete")
            c.execute("DROP TRIGGER planner_reminder_delete")
            c.execute("ALTER TABLE note_reminder_state RENAME TO new_state")
            c.execute("""CREATE TABLE note_reminder_state(note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
                block_id TEXT NOT NULL,signature TEXT NOT NULL,next_due INTEGER,snooze INTEGER,last_sent INTEGER,
                retry_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(note_id,block_id))""")
            c.execute("INSERT INTO note_reminder_state SELECT * FROM new_state")
            c.execute("DROP TABLE new_state")
            c.execute("PRAGMA user_version=4")
        with notes.db() as c:
            self.assertEqual(dict(c.execute("SELECT * FROM note_reminder_state WHERE note_id=?",(n["id"],)).fetchone()),before)
            self.assertEqual(c.execute("PRAGMA user_version").fetchone()[0],notes.SCHEMA_VERSION)
            self.assertFalse(c.execute("PRAGMA foreign_key_list(note_reminder_state)").fetchall())
        notes.action("delete",{"id":n["id"]})
        with notes.db() as c:self.assertEqual(c.execute("SELECT COUNT(*) FROM note_reminder_state").fetchone()[0],0)
    def test_upgrade_v3(self):
        n=self.note([{"type":"task","runs":[{"text":"Original","marks":[]}],"checked":True}])
        with notes.db() as c:
            for t in reversed(planner.TABLES):c.execute("DROP TABLE "+t)
            c.execute("PRAGMA user_version=3")
        self.assertEqual(action("list")["records"],[])
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"][0]["checked"],True)
        with notes.db() as c:self.assertEqual(c.execute("PRAGMA user_version").fetchone()[0],notes.SCHEMA_VERSION)

if __name__=="__main__":unittest.main()
