"""Local waypoint library, included in the transactional Notes backup."""
import math
import time
import uuid

TABLES=("point_folders","points")

def schema(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS point_folders(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS points(id TEXT PRIMARY KEY,name TEXT NOT NULL,folder TEXT REFERENCES point_folders(id) ON DELETE SET NULL,latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),accuracy REAL NOT NULL CHECK(accuracy>=0),captured INTEGER NOT NULL CHECK(captured>0));
    CREATE INDEX IF NOT EXISTS points_folder ON points(folder);
    """)

def uid(v):
    return str(uuid.UUID(str(v)))

def name(v,required=False):
    if not isinstance(v,str) or len(v.encode())>1024 or required and not v.strip():
        raise ValueError("Invalid name")
    return v.strip()

def number(v,lo,hi):
    if type(v) not in (int,float) or not math.isfinite(v) or not lo<=v<=hi:
        raise ValueError("Invalid location")
    return v

def validate_row(table,row):
    row["id"]=uid(row["id"])
    row["name"]=name(row["name"],table=="point_folders")
    if table=="points":
        row["folder"]=uid(row["folder"]) if row["folder"] is not None else None
        row["latitude"]=number(row["latitude"],-90,90)
        row["longitude"]=number(row["longitude"],-180,180)
        row["accuracy"]=number(row["accuracy"],0,10000000)
        if type(row["captured"]) is not int or not 0<row["captured"]<=253402300799999:
            raise ValueError("Invalid capture time")
    return row

def action(c,op,d):
    """Dispatch local waypoint operations on the caller's connection.

    Omit folder for the full picker. An empty folder selects unfiled rows.
    Folder browsing returns only fields needed by library rows and editing.
    """
    if op=="points_list":
        order=" ORDER BY name COLLATE NOCASE,captured DESC"
        if "folder" in d:
            folder=uid(d["folder"]) if d["folder"] else None
            rows=c.execute("SELECT id,name,folder,accuracy FROM points WHERE folder IS ?"+order,(folder,))
        else:
            rows=c.execute("SELECT * FROM points"+order)
        return {"points":[dict(r) for r in rows],
                "folders":[dict(r) for r in c.execute("SELECT * FROM point_folders ORDER BY name COLLATE NOCASE")]}
    if op=="point_get":
        row=c.execute("SELECT * FROM points WHERE id=?",(uid(d["id"]),)).fetchone()
        return dict(row) if row else None
    c.execute("BEGIN IMMEDIATE")
    if op=="point_create":
        row=validate_row("points",{"id":str(uuid.uuid4()),"name":d.get("name",""),"folder":d.get("folder") or None,
          "latitude":d["latitude"],"longitude":d["longitude"],"accuracy":d["accuracy"],"captured":d["captured"]})
        if row["accuracy"]<=0 or row["accuracy"]>10:raise ValueError("Improving accuracy")
        if abs(row["captured"]-int(time.time()*1000))>10000:raise ValueError("Location fix expired")
        c.execute("INSERT INTO points(id,name,folder,latitude,longitude,accuracy,captured) VALUES(:id,:name,:folder,:latitude,:longitude,:accuracy,:captured)",row)
        return row
    if op=="point_folder_create":
        row={"id":str(uuid.uuid4()),"name":name(d["name"],True)}
        c.execute("INSERT INTO point_folders VALUES(:id,:name)",row)
        return row
    id=uid(d["id"])
    if op=="point_update":
        cur=c.execute("UPDATE points SET name=?,folder=? WHERE id=?",(name(d.get("name","")),uid(d["folder"]) if d.get("folder") else None,id))
    elif op=="point_delete":cur=c.execute("DELETE FROM points WHERE id=?",(id,))
    elif op=="point_folder_rename":cur=c.execute("UPDATE point_folders SET name=? WHERE id=?",(name(d["name"],True),id))
    elif op=="point_folder_delete":cur=c.execute("DELETE FROM point_folders WHERE id=?",(id,))
    else:raise ValueError("Unknown point action")
    if not cur.rowcount:raise ValueError("Point unavailable")
    return {"ok":True}
