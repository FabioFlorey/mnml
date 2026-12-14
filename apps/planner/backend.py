"""Native-block notes with revision-checked writes and permanent deletion."""
import pathlib
import json
from . import features, reminders, transcription, planner, privacy
from apps.points import backend as points
import sqlite3
import time
import uuid
import threading
import tempfile
from contextlib import contextmanager

AUDIO_JOBS={}
AUDIO_JOBS_LOCK=threading.Lock()

DB=pathlib.Path(__file__).resolve().parents[2]/"data"/"notes.sqlite3"
from shared.schedule_contract import NOTES_SCHEMA as SCHEMA_VERSION
SCHEMA_LOCK=threading.Lock()

@contextmanager
def db():
    DB.parent.mkdir(mode=0o700,exist_ok=True)
    c=sqlite3.connect(DB,timeout=10)
    c.row_factory=sqlite3.Row
    c.create_function("reminder_only",1,features.reminder_only,deterministic=True)
    try:
        c.execute("PRAGMA foreign_keys=ON")
        c.execute("PRAGMA secure_delete=ON")
        if c.execute("PRAGMA user_version").fetchone()[0]<SCHEMA_VERSION:
            with SCHEMA_LOCK:
                if c.execute("PRAGMA user_version").fetchone()[0]<SCHEMA_VERSION:
                    c.execute("PRAGMA journal_mode=WAL")
                    c.executescript("""
        CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE COLLATE NOCASE);
        CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY,title TEXT NOT NULL,blocks TEXT NOT NULL,folder TEXT REFERENCES folders(id) ON DELETE SET NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,revision INTEGER NOT NULL DEFAULT 1,pinned INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS notes_order ON notes(pinned,updated);
        """)
                    features.schema(c)
                    points.schema(c)
                    planner.schema(c)
                    from . import folders
                    folders.migrate(c)
                    c.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
                    c.commit()
        with c:yield c
    finally:c.close()

def field(d,key,maximum,default=""):
    value=d.get(key,default)
    if not isinstance(value,str) or len(value.encode("utf-8"))>maximum:raise ValueError("Invalid "+key)
    return value

def folder_id(c,d):
    folder=d.get("folder") or None
    if folder is not None and not c.execute("SELECT 1 FROM folders WHERE id=?",(folder,)).fetchone():raise ValueError("Folder not found")
    return folder

def get(c,id,asset_data=True):
    row=c.execute("SELECT * FROM notes WHERE id=?",(id,)).fetchone()
    if row is None:raise ValueError("Note not found")
    return features.decorate(c,row,asset_data=asset_data)

def state():
    """Count phone titles in their usual folders while aggregating tags only for readable bodies."""
    with db() as c:
        c.execute("BEGIN")
        access=privacy.Access(c,phone=True)
        access.bind(c)
        folders=[access.decorate("folder",dict(r)) for r in c.execute("SELECT f.*, (SELECT COUNT(*) FROM notes n WHERE n.folder=f.id AND fp_listed(n.id) AND NOT reminder_only(n.blocks)) count FROM folders f ORDER BY name COLLATE NOCASE") if r["id"] not in access.folders]
        counts=dict(c.execute("SELECT COUNT(*) active, COUNT(CASE WHEN pinned=1 THEN 1 END) pinned, COUNT(CASE WHEN folder IS NULL THEN 1 END) unfiled FROM notes WHERE fp_listed(id) AND NOT reminder_only(blocks)").fetchone())
        tags=[dict(r) for r in c.execute("SELECT tag name,COUNT(*) count FROM note_tags t JOIN notes n ON n.id=t.note_id WHERE fp_visible(n.id) AND NOT reminder_only(n.blocks) GROUP BY tag ORDER BY tag COLLATE NOCASE")]
        return {"folders":folders,"tags":tags,**counts,**({"protected_folders":[r for r in access.locked if r["kind"]=="folder"]} if access.folders else {})}

def save_note(c,d,recording=None):
    """Persist validated blocks, preserving masked labels when editing unrelated fields."""
    if not c.in_transaction:c.execute("BEGIN IMMEDIATE")
    title=field(d,"title",1024).strip();blocks=features.validate_blocks(d["blocks"]);folder=folder_id(c,d);now=int(time.time()*1000)
    id=field(d,"id",64)
    if not id:raise ValueError("Note ID required")
    try:id=str(uuid.UUID(id))
    except ValueError:raise ValueError("Invalid note ID")
    if c.execute("SELECT 1 FROM planner_records WHERE id=? UNION SELECT 1 FROM planner_deleted WHERE id=?",(id,id)).fetchone():raise ValueError("Record ID unavailable")
    rev=int(d.get("revision",0))
    if c.execute("SELECT 1 FROM deleted_notes WHERE id=?",(id,)).fetchone():
        raise ValueError("Note permanently deleted")
    if rev==0:
        c.execute("INSERT INTO notes(id,title,blocks,folder,created,updated) VALUES(?,?,?,?,?,?)",(id,title,features.encode(blocks),folder,now,now))
    else:
        privacy.Access(c,phone=True).preserve_links(c,id,blocks)
        features.archive(c,id)
        cur=c.execute("UPDATE notes SET title=?,blocks=?,folder=?,updated=?,revision=revision+1 WHERE id=? AND revision=?",(title,features.encode(blocks),folder,now,id,rev))
        if not cur.rowcount:raise ValueError("Note changed in another view. Your draft has not been overwritten.")
    if "tags" in d:features.set_tags(c,id,d["tags"])
    if recording:
        aid,file=recording
        if aid not in features.refs(blocks):raise ValueError("Recording not referenced by note")
        features.store_audio(c,id,aid,file)
    features.put_assets(c,id,d.get("assets",[]),blocks)
    features.index(c,id)
    if "reminder_folder" in d:
        if rev!=0 or not features.reminder_only(features.encode(blocks)):raise ValueError("Expected new standalone reminder")
        for b in blocks:
            if b["type"]=="reminder":planner.set_collection(c,{"kind":"reminder","owner":id,"id":b["id"],"folder":d["reminder_folder"]})
    return get(c,id,asset_data=d.get("compact_assets") is not True)

def save_recording(d,aid,file):
    """Authorize the owner inside the same transaction that stores streamed audio."""
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        privacy.Access(c,phone=True).guard(c,"save",d)
        return save_note(c,d,(features.uid(aid),file))

def transfer_blocks(c, access, d):
    """Move or copy saved siblings with both revisions checked in one write transaction."""
    source, target = features.uid(d["id"]), features.uid(d["newid"])
    access.require(source, target)
    if source == target or source in access.protected and target not in access.protected:
        raise ValueError("Choose a different destination with matching protection")
    left, right = get(c, source, False), get(c, target, False)
    if left["revision"] != d["revision"] or right["revision"] != d["target_revision"]:
        raise ValueError("Note changed in another view. Your draft has not been overwritten.")
    indices = d.get("indices")
    if (not isinstance(indices, list) or not indices or
            any(type(i) is not int or not 0 <= i < len(left["blocks"]) for i in indices) or
            indices != sorted(set(indices)) or type(d.get("move")) is not bool):
        raise ValueError("Invalid selection")
    chosen = [left["blocks"][i] for i in indices]
    mapping = {}
    anchors = {b["anchor"] for b in features.walk_blocks(right["blocks"]) if b.get("anchor")}
    for b in features.walk_blocks(chosen):
        if b["type"] in ("reminder", "page", "audio") or b["type"] == "fragment" and b["id"] == target:
            raise ValueError("Choose independent blocks")
        if "anchor" in b:
            if not d["move"] or b["anchor"] in anchors:
                b["anchor"] = str(uuid.uuid4())
            anchors.add(b["anchor"])
        if "asset" not in b:
            continue
        aid = b["asset"]
        if aid not in mapping:
            mapping[aid] = str(uuid.uuid4())
            copied = c.execute("INSERT INTO note_assets SELECT ?,?,mime,data FROM note_assets WHERE id=? AND note_id=? AND mime!='audio/webm'",
                               (mapping[aid], target, aid, source))
            if not copied.rowcount:
                raise ValueError("Missing attachment")
        b["asset"] = mapping[aid]
    right["blocks"].extend(chosen)
    result = save_note(c, {**right, "assets": [], "compact_assets": True})
    if d["move"]:
        selected = set(indices)
        left["blocks"] = [b for i,b in enumerate(left["blocks"]) if i not in selected]
        left = save_note(c, {**left, "assets": [], "compact_assets": True})
    return {"revision": left["revision"], "target_revision": result["revision"]}


def action(name,d,check_active=None):
    """Authorize note operations against a committed snapshot and recheck long jobs."""
    if name.startswith("planner_"):
        with db() as c:return planner.action(c,name,d)
    if name=="points_list" or name.startswith("point_"):
        with db() as c:return points.action(c,name,d)
    if name=="transcribe":
        nid, aid = field(d,"id",64), field(d,"asset",64)
        cancel=threading.Event()
        key=(nid,aid)
        with AUDIO_JOBS_LOCK:
            if key in AUDIO_JOBS:raise ValueError("Recording already being transcribed")
            AUDIO_JOBS[key]=cancel
        try:
            with db() as c:
                c.execute("BEGIN")
                privacy.Access(c,phone=True).require(nid)
                row=c.execute("SELECT blocks FROM notes WHERE id=?",(nid,)).fetchone()
                if row is None or not any(b["type"]=="audio" and b.get("asset")==aid for b in json.loads(row["blocks"])):
                    raise ValueError("Voice note not found")
                asset=c.execute("SELECT length(data) size FROM note_assets WHERE id=? AND note_id=? AND mime='audio/webm'",(aid,nid)).fetchone()
                if asset is None:raise ValueError("Voice note unavailable")
                if asset["size"]:
                    raw=c.execute("SELECT data FROM note_assets WHERE id=?",(aid,)).fetchone()[0]
                else:raw=None
            if raw is not None:
                result=transcription.transcribe(raw,cancel,check_active) if check_active else transcription.transcribe(raw,cancel)
            else:
                with tempfile.TemporaryDirectory(prefix="notes-recording-") as directory:
                    source=pathlib.Path(directory)/"voice.webm"
                    with db() as c,source.open("wb") as file:
                        for chunk in c.execute("SELECT data FROM note_audio_chunks WHERE asset_id=? ORDER BY part",(aid,)):
                            transcription.check_cancel(cancel)
                            if check_active:check_active()
                            file.write(chunk[0])
                    result=transcription.transcribe(source,cancel,check_active)
            if check_active:check_active()
            with db() as c:
                c.execute("BEGIN")
                privacy.Access(c,phone=True).require(nid)
                if cancel.is_set() or c.execute("SELECT 1 FROM deleted_audio WHERE id=?",(aid,)).fetchone():
                    raise ValueError("Recording permanently deleted")
                row=c.execute("SELECT blocks FROM notes WHERE id=?",(nid,)).fetchone()
                if row is None or not any(b["type"]=="audio" and b.get("asset")==aid for b in json.loads(row["blocks"])):
                    raise ValueError("Voice note no longer present")
            return {"text":result}
        finally:
            with AUDIO_JOBS_LOCK:AUDIO_JOBS.pop(key,None)
    if name=="delete_audio":
        nid,aid=features.uid(field(d,"id",64)),features.uid(field(d,"asset",64))
        with db() as c:
            c.execute("BEGIN IMMEDIATE")
            privacy.Access(c,phone=True).require(nid)
            result=features.delete_audio(c,nid,aid)
            c.commit()
            with AUDIO_JOBS_LOCK:
                job=AUDIO_JOBS.get((nid,aid))
                if job:job.set()
            # Committed deletion is not rolled back if another reader pins WAL.
            try:result["checkpoint_busy"]=bool(c.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0])
            except sqlite3.OperationalError:result["checkpoint_busy"]=True
            return result
    if name=="deleted_audio":
        with db() as c:
            result={"deleted":[{"id":r["note_id"],"asset":r["id"]} for r in c.execute("SELECT * FROM deleted_audio")]}
            if d.get("include_notes"):
                result["deleted_notes"]=[r[0] for r in c.execute("SELECT id FROM deleted_notes")]
            return result
    with db() as c:
        read=name in ("list","relations","get","history","templates","backup","reminders","reminder_test") or (name=="revision" and not d.get("restore"))
        c.execute("BEGIN" if read else "BEGIN IMMEDIATE")
        access=privacy.Access(c,phone=True)
        access.bind(c)
        access.guard(c,name,d)
        if name=="reminders":return {"reminders":[r for r in reminders.entries(c) if access.visible(r["note_id"])]}
        if name=="reminder_control":
            result=reminders.control(c,field(d,"note_id",64),field(d,"id",64),field(d,"operation",32),occurrence=d.get("occurrence"));c.commit()
            if not result.get("stale"):reminders.remove(d["note_id"],d["id"])
            return result
        if name=="reminder_test":return reminders.test_notification()
        if name=="list":
            where=["fp_visible(id)" if d.get("tag") else "fp_listed(id)","NOT reminder_only(blocks)"];args=[]
            if "folder" in d:where.append("folder IS ?");args.append(d["folder"] or None)
            if d.get("pinned"):where.append("pinned=1")
            if d.get("tag"):
                tag=field(d,"tag",100)
                if d.get("named_filter") is True:
                    base=tag.removeprefix("#")
                    where.append("id IN (SELECT note_id FROM note_tags WHERE tag=? COLLATE NOCASE OR tag=? COLLATE NOCASE)")
                    args.extend((base,"#"+base))
                else:where.append("id IN (SELECT note_id FROM note_tags WHERE tag=? COLLATE NOCASE)");args.append(tag)
            q=field(d,"q",512)
            if q:
                term=features.search_term(q)
                if term:where.append("id IN (SELECT id FROM notes_fts WHERE notes_fts MATCH ?)");args.append(term)
                else:where.append("0")
                if term and access.notes:
                    access.bind_search(c,q)
                    # FTS titles can contain the first body line of an untitled note.
                    where.append("""CASE WHEN fp_visible(id) THEN
                        fp_match(title,blocks,(SELECT group_concat(tag,' ') FROM note_tags WHERE note_id=notes.id))
                        ELSE title!='' AND id IN (SELECT id FROM notes_fts WHERE notes_fts MATCH ?) END""")
                    args.append("title: (" + term + ")")
            clause=" WHERE "+" AND ".join(where) if where else ""
            order={"oldest":"updated ASC,id","title":"title COLLATE NOCASE,id","newest":"updated DESC,id"}.get(d.get("sort"),"updated DESC,id")
            limit=max(1,min(100,int(d.get("limit",40))));offset=max(0,int(d.get("offset",0)))
            total=c.execute("SELECT COUNT(*) FROM notes"+clause,args).fetchone()[0]
            rows=[]
            for r in c.execute("SELECT * FROM notes"+clause+" ORDER BY pinned DESC,"+order+" LIMIT ? OFFSET ?",args+[limit,offset]):
                if r["id"] in access.titles:
                    row={key:r[key] for key in ("id","title","updated","folder","pinned")}
                    row.update(display_title=access.titles[r["id"]],preview="",tags=[])
                    row["hidden"]=bool(c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_note:"+r["id"],)).fetchone())
                else:
                    row=features.decorate(c,r,False,access=access)
                    row["preview"]=features.plain(row.pop("blocks"))[:240]
                rows.append(row)
            return {"notes":rows,"total":total}
        if name=="transfer_blocks":return transfer_blocks(c,access,d)
        if name=="relations":
            nid=field(d,"id",64)
            rows={}
            for r in c.execute("SELECT id,title,blocks FROM notes WHERE fp_visible(id)"):
                blocks=access.redact(features.decode(r["blocks"]))
                rows[r["id"]]={"id":r["id"],"blocks":blocks,"display_title":features.display_title(r["title"],blocks)}
            current=rows.get(nid)
            if current is None:raise ValueError("Note not found")
            def item(r):return {"id":r["id"],"title":r["display_title"]}
            children=[item(rows[i]) for i in dict.fromkeys(b["id"] for b in current["blocks"] if b["type"]=="page") if i in rows and i!=nid]
            parents=[item(r) for r in rows.values() if r["id"]!=nid and any(b["type"]=="page" and b["id"]==nid for b in r["blocks"])]
            def references(blocks):
                """Match exact destinations without following other notes or fetching assets."""
                for block in features.walk_blocks(blocks):
                    if block["type"] in ("link","fragment") and block["id"]==nid:return True
                    runs = block.get("runs",[]) + block.get("caption",[])
                    if block["type"]=="table":
                        for line in block["rows"]:
                            for cell in line:
                                if isinstance(cell,dict):runs.extend(cell["runs"])
                                elif isinstance(cell,list):runs.extend(cell)
                    values = [block.get("url",""),block.get("destination","")] + [r.get("href","") for r in runs]
                    if any(value.partition("#")[0]=="mnml:note/"+nid for value in values):return True
                return False
            backlinks=[item(r) for r in rows.values() if r["id"]!=nid and references(r["blocks"])]
            return {"children":children,"parents":parents,"backlinks":backlinks}
        if name=="get":return get(c,field(d,"id",64),asset_data=d.get("compact_assets") is not True)
        if name=="save":return save_note(c,d)
        if name=="duplicate":
            return features.duplicate(c,field(d,"id",64),field(d,"newid",64))
        if name=="history":
            id=field(d,"id",64)
            return {"revisions":[{"revision":r["revision"],"title":r["title"],"updated":r["updated"],"preview":features.plain(access.redact(features.decode(r["blocks"])))[:240]} for r in c.execute("SELECT * FROM note_history WHERE note_id=? ORDER BY revision DESC",(id,))]}
        if name=="revision":
            id=field(d,"id",64);rev=int(d["revision"]);n=get(c,id)
            row=c.execute("SELECT * FROM note_history WHERE note_id=? AND revision=?",(id,rev)).fetchone()
            if not row:raise ValueError("Revision not found")
            if d.get("restore"):
                if n["revision"]!=int(d["current"]):raise ValueError("Note changed")
                features.archive(c,id)
                folder=row["folder"] if c.execute("SELECT 1 FROM folders WHERE id=?",(row["folder"],)).fetchone() else None
                access.require(folder)
                c.execute("UPDATE notes SET title=?,blocks=?,folder=?,updated=?,revision=revision+1 WHERE id=?",(row["title"],row["blocks"],folder,int(time.time()*1000),id))
                features.set_tags(c,id,json.loads(row["tags"]))
                features.index(c,id)
                return get(c,id)
            return {"title":row["title"],"blocks":access.redact(features.decode(row["blocks"])),"assets":features.assets(c,id,features.decode(row["blocks"])),"revision":rev}
        if name=="templates":
            return {"templates":[{**dict(r),"blocks":access.redact(features.decode(r["blocks"]))} for r in c.execute("SELECT * FROM note_templates ORDER BY name COLLATE NOCASE")]}
        if name=="template":
            if d.get("remove"):c.execute("DELETE FROM note_templates WHERE id=?",(field(d,"id",64),))
            else:
                label=field(d,"name",200).strip();title=field(d,"title",1024);blocks=features.validate_blocks(d["blocks"])
                if not label:raise ValueError("Template name required")
                for b in blocks:
                    if b["type"]=="reminder":b["enabled"]=False
                if features.refs(blocks):raise ValueError("Templates cannot include note-specific attachments")
                c.execute("INSERT INTO note_templates VALUES(?,?,?,?)",(str(uuid.uuid4()),label,title,features.encode(blocks)))
            return {"ok":True}
        if name=="restore_backup":
            if d.get("confirm") is not True:raise ValueError("Confirmation required")
            return features.restore(c,d["backup"])
        if name=="pin":
            id=field(d,"id",64)
            get(c,id)
            c.execute("UPDATE notes SET pinned=? WHERE id=?",(int(bool(d.get("pinned"))),id))
            return get(c,id)
        if name=="delete":
            id=features.uid(field(d,"id",64))
            c.execute("INSERT OR IGNORE INTO deleted_notes VALUES(?,COALESCE((SELECT revision FROM notes WHERE id=?),0))",(id,id))
            c.execute("INSERT OR IGNORE INTO deleted_audio SELECT id,note_id FROM note_assets WHERE note_id=? AND mime='audio/webm'",(id,))
            c.execute("DELETE FROM planner_preferences WHERE key LIKE ? OR key LIKE ?",("hidden_reminder:"+id+":%","collection:reminder:"+id+":%"))
            c.execute("DELETE FROM notes WHERE id=?",(id,));c.commit()
            with AUDIO_JOBS_LOCK:
                for (nid,aid),event in AUDIO_JOBS.items():
                    if nid==id:event.set()
            return {"ok":True}
        if name=="folder":
            from . import folders
            return folders.action(c,d)
        if name=="backup":
            return features.backup(c)
        raise ValueError("Unknown notes action")
