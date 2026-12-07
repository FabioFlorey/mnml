"""Independent folder namespaces; note IDs retain their existing foreign key."""
import json
import sqlite3
import uuid

KINDS=("note","task","project","reminder","event")
TABLE="planner_folders"

def kind(value):
    if value not in KINDS:raise ValueError("Invalid folder kind")
    return value

def schema(c):
    c.execute("""CREATE TABLE IF NOT EXISTS planner_folders(
        id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('task','project','reminder','event')),
        name TEXT NOT NULL COLLATE NOCASE,UNIQUE(kind,name))""")
    # Version 8 expands the existing CHECK constraint without changing IDs.
    sql=c.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='planner_folders'").fetchone()[0]
    if "'event'" not in sql:
        c.execute("SAVEPOINT event_folder_schema")
        try:
            c.execute("""CREATE TABLE planner_folders_v8(
                id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('task','project','reminder','event')),
                name TEXT NOT NULL COLLATE NOCASE,UNIQUE(kind,name))""")
            c.execute("INSERT INTO planner_folders_v8 SELECT id,kind,name FROM planner_folders")
            c.execute("DROP TABLE planner_folders")
            c.execute("ALTER TABLE planner_folders_v8 RENAME TO planner_folders")
        except Exception:
            c.execute("ROLLBACK TO event_folder_schema")
            raise
        finally:
            c.execute("RELEASE event_folder_schema")

def list_folders(c,k):
    kind(k)
    if k=="note":return [dict(r) for r in c.execute("SELECT id,name FROM folders ORDER BY name COLLATE NOCASE,id")]
    return [dict(r) for r in c.execute("SELECT id,name FROM planner_folders WHERE kind=? ORDER BY name COLLATE NOCASE,id",(k,))]

def exists(c,k,id):
    kind(k)
    if k=="note":return bool(c.execute("SELECT 1 FROM folders WHERE id=?",(id,)).fetchone())
    return bool(c.execute("SELECT 1 FROM planner_folders WHERE id=? AND kind=?",(id,k)).fetchone())

def validate(c,k,id):
    if not id:return None
    if not isinstance(id,str) or not exists(c,k,id):raise ValueError("Folder unavailable in this collection")
    return id

def migrate(c):
    """Split only legacy shared assignments. Preserve note folder IDs and
    empty folders; remove originals used solely by non-note collections."""
    schema(c)
    migrated=set()
    for row in c.execute("SELECT key,value FROM planner_preferences WHERE key LIKE 'collection:%'").fetchall():
        k=row["key"].split(":")[1]
        meta=json.loads(row["value"]);old=meta.get("folder")
        if not old or k not in KINDS[1:] or exists(c,k,old):continue
        name=c.execute("SELECT name FROM folders WHERE id=?",(old,)).fetchone()
        if name:
            found=c.execute("SELECT id FROM planner_folders WHERE kind=? AND name=? COLLATE NOCASE",(k,name[0])).fetchone()
            new=found[0] if found else str(uuid.uuid5(uuid.NAMESPACE_URL,"mnml:folder:"+k+":"+old))
            if not found:c.execute("INSERT INTO planner_folders VALUES(?,?,?)",(new,k,name[0]))
            meta["folder"]=new;migrated.add(old)
        else:meta["folder"]=None
        c.execute("UPDATE planner_preferences SET value=? WHERE key=?",(json.dumps(meta),row["key"]))
    for id in migrated:
        if not c.execute("SELECT 1 FROM notes WHERE folder=? UNION SELECT 1 FROM note_history WHERE folder=?",(id,id)).fetchone():
            c.execute("DELETE FROM folders WHERE id=?",(id,))

def backup_row(row):
    if kind(row["kind"])=="note":raise ValueError("Invalid Planner folder")
    if not isinstance(row["name"],str) or not row["name"].strip() or len(row["name"].encode())>200:raise ValueError("Invalid folder name")
    if str(uuid.UUID(row["id"]))!=row["id"]:raise ValueError("Invalid folder ID")
    return row

def action(c,d):
    from . import features
    k=kind(d.get("kind","note"));op=d.get("operation");id=d.get("id","")
    if not c.in_transaction:c.execute("BEGIN IMMEDIATE")
    if op in ("add","rename"):
        label=d.get("name")
        if not isinstance(label,str) or not label.strip() or len(label.encode())>200:raise ValueError("Folder name required")
        label=label.strip()
        if op=="rename" and not validate(c,k,id):raise ValueError("Folder unavailable")
        try:
            if op=="add":
                id=str(uuid.uuid4())
                if k=="note":c.execute("INSERT INTO folders VALUES(?,?)",(id,label))
                else:c.execute("INSERT INTO planner_folders VALUES(?,?,?)",(id,k,label))
            elif k=="note":c.execute("UPDATE folders SET name=? WHERE id=?",(label,id))
            else:c.execute("UPDATE planner_folders SET name=? WHERE id=? AND kind=?",(label,id,k))
        except sqlite3.IntegrityError:raise ValueError("A folder with this name already exists in this collection") from None
        return {"ok":True,"id":id}
    if op!="delete":raise ValueError("Unknown folder action")
    if not validate(c,k,id):raise ValueError("Folder unavailable")
    if k=="note":
        for row in c.execute("SELECT id FROM notes WHERE folder=?",(id,)).fetchall():features.archive(c,row["id"])
        c.execute("UPDATE notes SET folder=NULL,revision=revision+1 WHERE folder=?",(id,))
        c.execute("DELETE FROM folders WHERE id=?",(id,))
    else:
        for row in c.execute("SELECT key,value FROM planner_preferences WHERE key LIKE ?",("collection:"+k+":%",)).fetchall():
            meta=json.loads(row["value"])
            if meta.get("folder")==id:
                meta["folder"]=None;c.execute("UPDATE planner_preferences SET value=? WHERE key=?",(json.dumps(meta),row["key"]))
        c.execute("DELETE FROM planner_folders WHERE id=? AND kind=?",(id,k))
    return {"ok":True}
