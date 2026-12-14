"""Derived search, attachments, revisions, templates and portable notes backups."""
import base64, binascii, io, re, time, uuid, json
from urllib.parse import urlsplit
import warnings
from . import reminders, planner, writing
from apps.points import backend as points
from shared import backup as archive_file

MAX_IMAGE=8*1024*1024
MAX_NOTE_IMAGES=24*1024*1024
AUDIO_CHUNK=1024*1024
MAX_NOTE_TEXT=8*1024*1024
TYPES=writing.TYPES | {"text","transcript","h1","h2","h3","bullet","number","task","quote","code","divider","toggle","table","columns","image","photos","video","page","link","web","reminder","audio","point","task_link","project_link"}
MARKS={"bold","italic","strike","code","highlight","underline"}
BLOCK_COLORS={"grey","pink","peach","yellow","green","blue","lavender"}
def text(v,n=512*1024):
    if not isinstance(v,str) or len(v.encode())>n:raise ValueError("Invalid text")
    return v
def encode(v):return json.dumps(v,ensure_ascii=False,separators=(",",":"))
def decode(v):return json.loads(v)
def validate_runs(runs):
    """Normalize marks and validate destinations in every supported rich field."""
    if not isinstance(runs,list) or len(runs)>10000:raise ValueError("Invalid runs")
    out=[]
    for r in runs:
        if not isinstance(r,dict):raise ValueError("Invalid run")
        marks=r.get("marks",[])
        if not isinstance(marks,list) or not all(isinstance(m,str) and m in MARKS for m in marks):raise ValueError("Invalid marks")
        run={"text":text(r.get("text","")),"marks":sorted(set(marks))}
        if "href" in r:
            run["href"]=writing.destination(r["href"])
        out.append(run)
    return out
COLUMN_TYPES=(writing.TYPES-{"callout"}) | {"point","video","task_link","project_link","text","transcript","h1","h2","h3","quote","bullet","number","task","divider","code","image","photos","table","link","web"}

def table_cell(value: str | list | dict) -> str | list | dict:
    """Validate rich cell content and both alignment axes, keeping default cells compact."""
    if isinstance(value,str):
        return text(value,16384)
    align,vertical="left","top"
    if isinstance(value,dict):
        align=value.get("align","left")
        vertical=value.get("vertical","top")
        if align not in ("left","center","right") or vertical not in ("top","middle","bottom"):
            raise ValueError("Invalid cell alignment")
        value=value.get("runs")
    runs=validate_runs(value)
    content=text("".join(r["text"] for r in runs),16384)
    if align!="left" or vertical!="top":
        return {"runs":runs,"align":align,"vertical":vertical}
    return runs if any(r["marks"] or r.get("href") for r in runs) else content

def cell_text(value: str | list | dict) -> str:
    """Index visible text from plain, marked and aligned cells without layout or link metadata."""
    if isinstance(value,dict):
        value=value["runs"]
    return value if isinstance(value,str) else "".join(r["text"] for r in value)

def column_items(column):
    # Original releases stored arrays of rich-text runs. Keep those
    # compatible with the new ordered, one-level block representation.
    return column if column and "type" in column[0] else [{"type":"text","runs":column}]

def walk_blocks(blocks):
    """Yield every asset-bearing child in document order for validation, backup and ID remapping."""
    for b in blocks:
        yield b
        if "columns" in b:
            for column in b["columns"]:
                yield from walk_blocks(column_items(column))
        elif b["type"]=="photos":
            yield from b["images"]

def photo_group(b: dict) -> dict:
    """Validate a flat group of local photos without duplicating any attachment data.

    Rows must cover every photo once. Groups cannot contain links, nested groups
    or audio. The note-wide attachment and byte limits still apply in put_assets.
    """
    images=b.get("images")
    if not isinstance(images,list) or not 1<=len(images)<=40:
        raise ValueError("Invalid photo count")
    if any(not isinstance(item,dict) or item.get("type")!="image" or not item.get("asset") for item in images):
        raise ValueError("Expected local photos")
    layout=b.get("layout")
    width=b.get("width","wide")
    if layout not in ("stack","masonry","photoset","carousel") or width not in ("wide","text","narrow"):
        raise ValueError("Invalid photo layout")
    group={"images":validate_blocks(images,nested=True),"layout":layout,"width":width}
    if "rows" in b:
        rows=b["rows"]
        if (layout!="photoset" or not isinstance(rows,list) or len(rows)>len(images)
                or any(type(n) is not int or not 1<=n<=3 for n in rows) or sum(rows)!=len(images)):
            raise ValueError("Invalid photo rows")
        group["rows"]=rows.copy()
    return group

def validate_blocks(v, nested=False):
    """Normalize supported blocks and enforce structural, nesting and serialized size limits."""
    if not isinstance(v,list) or len(v)>5000:raise ValueError("Invalid blocks")
    out=[];reminder_ids=set()
    for b in v:
        if not isinstance(b,dict) or b.get("type") not in TYPES:raise ValueError("Invalid block")
        t=b["type"];x={"type":t}
        if nested and t not in COLUMN_TYPES:raise ValueError("Invalid nested column block")
        if t=="reminder":
            x=reminders.validate(b)
            if x["id"] in reminder_ids:raise ValueError("Duplicate reminder ID")
            reminder_ids.add(x["id"])
        elif t=="photos":x.update(photo_group(b))
        elif t=="callout" or t=="toggle" and "columns" in b:
            columns=b.get("columns")
            if not isinstance(columns,list) or len(columns)!=1 or not isinstance(columns[0],list) or len(columns[0])>200:
                raise ValueError("Invalid group")
            x["columns"]=[validate_blocks(columns[0],nested=True)]
            x["runs"]=validate_runs(b.get("runs",[]))
            if t=="callout":x["tone"]=b.get("tone") if b.get("tone") in ("info","tip","warning","decision") else "info"
        elif t in writing.TYPES:x.update(writing.attributes(b))
        elif t=="audio":
            x["asset"]=uid(b["asset"])
            x["label"]=text(b.get("label","Voice note"),1024)
            duration=b.get("duration")
            if type(duration) is not int or not 0<=duration<=9007199254740991:raise ValueError("Invalid audio duration")
            x["duration"]=duration
        elif t in ("image","video","web"):
            if t=="image" and b.get("asset"):x["asset"]=uid(b["asset"])
            else:
                x["url"]=writing.destination(b.get("url",""),external=t!="web")
            if t=="image":
                x["alt"]=text(b.get("alt",""),1024);x["size"]=b.get("size","full")
                if x["size"] not in ("small","medium","full"):raise ValueError("Invalid size")
                if "frame" in b:
                    if b["frame"] not in ("original","square","portrait","landscape","wide"):raise ValueError("Invalid image frame")
                    x["frame"]=b["frame"]
                if "fit" in b:
                    if b["fit"] not in ("contain","cover","fill"):raise ValueError("Invalid image fit")
                    x["fit"]=b["fit"]
            else:x["label"]=text(b.get("label",""),1024)
        elif t in ("task_link","project_link"):
            x["target_id"]=uid(b["target_id"])
        elif t=="point":
            x["point_id"]=uid(b["point_id"])
        elif t in ("page","link"):
            x["id"]=uid(b["id"]);x["text"]=text(b.get("text",""),1024)
        elif t=="columns":
            columns=b.get("columns")
            if not isinstance(columns,list) or len(columns) not in (2,3):raise ValueError("Invalid columns")
            if "ratio" in b:
                if len(columns)!=2 or b["ratio"] not in ("left-wide","right-wide"):
                    raise ValueError("Invalid column ratio")
                x["ratio"]=b["ratio"]
            x["columns"]=[]
            for column in columns:
                if not isinstance(column,list) or not all(isinstance(item,dict) for item in column):raise ValueError("Invalid column content")
                if any("type" in item for item in column):
                    if len(column)>200 or not all(item.get("type") in COLUMN_TYPES for item in column):raise ValueError("Invalid nested column block")
                    x["columns"].append(validate_blocks(column,nested=True))
                else:x["columns"].append(validate_runs(column))
        elif t=="table":
            rows=b.get("rows")
            if not isinstance(rows,list) or not 1<=len(rows)<=200 or not all(isinstance(r,list) and 1<=len(r)<=30 for r in rows):raise ValueError("Invalid table")
            width=max(map(len,rows));x["rows"]=[[table_cell(cell) for cell in r]+[""]*(width-len(r)) for r in rows]
        elif t=="code":x["text"]=text(b.get("text",""))
        elif t!="divider":
            x["runs"]=validate_runs(b.get("runs",[]))
            if t=="task":x["checked"]=bool(b.get("checked",False))
            if t in ("bullet","number","task") and "indent" in b:
                indent=b["indent"]
                if type(indent) is not int or not 0<=indent<=4:raise ValueError("Invalid list indentation")
                if indent:x["indent"]=indent
            if t=="toggle":x["content"]=text(b.get("content",""))
        if b.get("anchor"):x["anchor"]=uid(b["anchor"])
        if t in ("image","video","audio","quote","source","transcript","photos","code","sketch"):
            if b.get("caption"):x["caption"]=validate_runs(b["caption"])
            if b.get("destination"):x["destination"]=writing.destination(b["destination"])
        if t=="image" and "rotation" in b:
            if b["rotation"] not in (0,90,180,270):raise ValueError("Invalid rotation")
            x["rotation"]=b["rotation"]
        if t in ("audio","video") and "marks" in b:
            marks=b["marks"]
            if not isinstance(marks,list) or len(marks)>200 or any(type(m) is not int or not 0<=m<=864000 for m in marks):
                raise ValueError("Invalid timestamp")
            x["marks"]=marks
        if t=="number" and "start" in b:
            if type(b["start"]) is not int or not 1<=b["start"]<=999999:raise ValueError("Invalid starting number")
            x["start"]=b["start"]
        if "color" in b:
            color=b["color"]
            if not isinstance(color,str) or color not in BLOCK_COLORS:raise ValueError("Invalid block color")
            x["color"]=color
        out.append(x)
    if len(encode(out).encode())>MAX_NOTE_TEXT:raise ValueError("Note too large")
    return out
def plain(blocks):
    """Include image descriptions in searchable text while retaining document order."""
    parts=[]
    for b in blocks:
        if b.get("caption"):parts.append(cell_text(b["caption"]))
        if b["type"] in ("callout","toggle") and "columns" in b:
            parts.extend([cell_text(b["runs"]),plain(b["columns"][0])])
        elif b["type"]=="reminder":parts.append(b["title"]+" "+b["description"])
        elif b["type"] in writing.TYPES:
            parts.extend(b.get(field,"") for field in writing.FIELDS[b["type"]] if b.get(field))
            parts.extend(stop["text"] for stop in b.get("stops",[]))
        elif b["type"]=="columns":parts.extend(plain(column_items(column)) for column in b["columns"])
        elif b["type"]=="photos":parts.append(plain(b["images"]))
        elif b["type"]=="table":parts.extend(" ".join(map(cell_text,r)) for r in b["rows"])
        else:parts.append("".join(r["text"] for r in b.get("runs",[]))+b.get("text","")+b.get("alt","")+b.get("label","")+b.get("url","")+"\n"+b.get("content",""))
    return "\n".join(parts).strip()
def refs(blocks):
    """Retain immutable file and media assets referenced by nested or root content."""
    return {b["asset"] for b in walk_blocks(blocks) if b.get("asset")}
def uid(value):
    return str(uuid.UUID(str(value)))
def schema(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS note_tags(note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,tag TEXT NOT NULL COLLATE NOCASE,PRIMARY KEY(note_id,tag));
    CREATE TABLE IF NOT EXISTS note_assets(id TEXT PRIMARY KEY,note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,mime TEXT NOT NULL,data BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS note_audio_chunks(asset_id TEXT NOT NULL REFERENCES note_assets(id) ON DELETE CASCADE,part INTEGER NOT NULL,data BLOB NOT NULL,PRIMARY KEY(asset_id,part));
    CREATE TABLE IF NOT EXISTS deleted_notes(id TEXT PRIMARY KEY, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS deleted_audio(id TEXT PRIMARY KEY, note_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS note_history(note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,revision INTEGER NOT NULL,title TEXT NOT NULL,blocks TEXT NOT NULL,folder TEXT,tags TEXT NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(note_id,revision));
    CREATE TABLE IF NOT EXISTS note_templates(id TEXT PRIMARY KEY,name TEXT NOT NULL,title TEXT NOT NULL,blocks TEXT NOT NULL);
    CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(id UNINDEXED,title,body,tags,tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS notes_fts_delete AFTER DELETE ON notes BEGIN DELETE FROM notes_fts WHERE id=OLD.id; END;
    """)
    c.execute("BEGIN IMMEDIATE")
    reminders.schema(c)
    for r in c.execute("SELECT id FROM notes WHERE id NOT IN (SELECT id FROM notes_fts)").fetchall():index(c,r[0])

def reminder_only(encoded):
    blocks=decode(encoded)
    return bool(blocks) and any(b["type"]=="reminder" for b in blocks) and all(
        b["type"]=="reminder" or b["type"]=="text" and not plain([b]).strip() for b in blocks)

def display_title(title,blocks):
    return title.strip() or next((l.strip()[:100] for l in plain(blocks).splitlines() if l.strip()),"Untitled")
def tags(c,id):
    return [r[0] for r in c.execute("SELECT tag FROM note_tags WHERE note_id=? ORDER BY tag COLLATE NOCASE",(id,))]
def set_tags(c,id,values):
    if not isinstance(values,list) or len(values)>40:raise ValueError("Invalid tags")
    clean=[]
    for t in values:
        if not isinstance(t,str) or len(t.encode())>100:raise ValueError("Invalid tag")
        if t.strip():clean.append(t.strip())
    c.execute("DELETE FROM note_tags WHERE note_id=?",(id,))
    c.executemany("INSERT OR IGNORE INTO note_tags VALUES(?,?)",[(id,t) for t in clean])
def index(c,id):
    r=c.execute("SELECT title,blocks FROM notes WHERE id=?",(id,)).fetchone()
    c.execute("DELETE FROM notes_fts WHERE id=?",(id,))
    if r:
        blocks=decode(r["blocks"])
        c.execute("INSERT INTO notes_fts VALUES(?,?,?,?)",(id,display_title(r["title"],blocks),plain(blocks)," ".join(tags(c,id))))
        reminders.reconcile(c,id,blocks)
def search_term(value):
    words=re.findall(r"[^\W_]+",value,flags=re.UNICODE)[:24]
    return " AND ".join('"'+w+'"'+"*" for w in words)
def archive(c,id):
    import json
    r=c.execute("SELECT * FROM notes WHERE id=?",(id,)).fetchone()
    if r:
        c.execute("INSERT OR IGNORE INTO note_history VALUES(?,?,?,?,?,?,?)",(id,r["revision"],r["title"],r["blocks"],r["folder"],json.dumps(tags(c,id),ensure_ascii=False),r["updated"]))

def validate_image(mime,encoded):
    if mime not in ("image/png","image/jpeg","image/webp","image/gif"):raise ValueError("Unsupported image format")
    if not isinstance(encoded,str) or len(encoded)>MAX_IMAGE*4//3+8:raise ValueError("Image exceeds 8 MiB")
    try:raw=base64.b64decode(encoded,validate=True)
    except (ValueError,binascii.Error):raise ValueError("Invalid image")
    if not raw or len(raw)>MAX_IMAGE:raise ValueError("Invalid image size")
    try:
        from PIL import Image
        with warnings.catch_warnings():
            warnings.simplefilter("error",Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw)) as img:
                if Image.MIME.get(img.format)!=mime or img.width*img.height>40_000_000:raise ValueError("Invalid image")
                img.verify()
    except Exception as e:raise ValueError("Invalid or oversized image") from e
    return raw
def validate_audio_header(raw):
    if not raw.startswith(b"\x1a\x45\xdf\xa3") or b"webm" not in raw[:4096] or b"A_OPUS" not in raw[:65536] or b"OpusHead" not in raw[:65536]:
        raise ValueError("Invalid WebM/Opus recording")

def validate_attachment(mime,encoded):
    """Keep arbitrary file bytes opaque. Only validated images are served as images."""
    if mime=="application/octet-stream":
        if not isinstance(encoded,str) or len(encoded)>MAX_IMAGE*4//3+8:raise ValueError("Invalid attachment")
        raw=base64.b64decode(encoded,validate=True)
        if not 0<len(raw)<=MAX_IMAGE:raise ValueError("Invalid attachment")
        return raw
    if mime!="audio/webm":return validate_image(mime,encoded)
    if not isinstance(encoded,str) or len(encoded)>MAX_IMAGE*4//3+8:raise ValueError("Use streaming upload for large audio")
    try:raw=base64.b64decode(encoded,validate=True)
    except (ValueError,binascii.Error):raise ValueError("Invalid audio")
    if not 0<len(raw)<=MAX_IMAGE:raise ValueError("Invalid audio size")
    validate_audio_header(raw)
    return raw

def audio_size(c,aid):
    return c.execute("SELECT COALESCE(SUM(length(data)),0) FROM note_audio_chunks WHERE asset_id=?",(aid,)).fetchone()[0]

def store_audio(c,nid,aid,file):
    """Store a complete recording transactionally, in fixed-size SQLite rows."""
    aid=uid(aid)
    if c.execute("SELECT 1 FROM deleted_audio WHERE id=?",(aid,)).fetchone():raise ValueError("Recording permanently deleted")
    if c.execute("SELECT 1 FROM note_assets WHERE id=?",(aid,)).fetchone():raise ValueError("Attachment ID conflict")
    file.seek(0)
    head=file.read(AUDIO_CHUNK)
    validate_audio_header(head)
    c.execute("INSERT INTO note_assets VALUES(?,?,?,?)",(aid,nid,"audio/webm",b""))
    part=0
    while head:
        c.execute("INSERT INTO note_audio_chunks VALUES(?,?,?)",(aid,part,head))
        part+=1
        head=file.read(AUDIO_CHUNK)

def copy_audio_chunks(c,source,target):
    c.execute("INSERT INTO note_audio_chunks SELECT ?,part,data FROM note_audio_chunks WHERE asset_id=?",(target,source))

def put_assets(c,nid,values,blocks):
    """Validate attachment ownership and reject recording copies from locked owners."""
    if not isinstance(values,list) or len(values)>5000:raise ValueError("Invalid attachments")
    wanted=refs(blocks)
    for aid in wanted:
        if c.execute("SELECT 1 FROM deleted_audio WHERE id=?",(aid,)).fetchone():
            raise ValueError("Recording permanently deleted; refresh the editor")
    for a in values:
        aid=uid(a["id"])
        if aid not in wanted:continue
        source=uid(a["source_asset"]) if "source_asset" in a else None
        if source and c.execute("SELECT 1 FROM deleted_audio WHERE id=?",(source,)).fetchone():
            raise ValueError("Source recording permanently deleted; refresh the editor")
        old=c.execute("SELECT note_id,mime,length(data) size FROM note_assets WHERE id=?",(aid,)).fetchone()
        if a.get("stream") is True:
            if a["mime"]!="audio/webm":raise ValueError("Invalid streamed attachment")
            if old:
                if old["note_id"]!=nid or old["mime"]!="audio/webm" or old["size"]!=0 or not audio_size(c,aid):raise ValueError("Attachment ID conflict")
            elif source:
                from . import privacy
                original=c.execute("SELECT note_id,mime,length(data) size FROM note_assets WHERE id=?",(source,)).fetchone()
                if original:privacy.Access(c,phone=True).require(original["note_id"])
                if not original or original["mime"]!="audio/webm" or original["size"]!=0 or not audio_size(c,source):raise ValueError("Source recording unavailable")
                c.execute("INSERT INTO note_assets VALUES(?,?,?,?)",(aid,nid,"audio/webm",b""))
                copy_audio_chunks(c,source,aid)
            else:raise ValueError("Missing recording")
            continue
        raw=validate_attachment(a["mime"],a["data"])
        if old:
            if old["note_id"]!=nid or old["mime"]!=a["mime"] or old["size"]!=len(raw) or c.execute("SELECT data FROM note_assets WHERE id=?",(aid,)).fetchone()[0]!=raw:raise ValueError("Attachment ID conflict")
        else:c.execute("INSERT INTO note_assets VALUES(?,?,?,?)",(aid,nid,a["mime"],raw))
    rows={r["id"]:r for r in c.execute("SELECT id,mime,length(data) size FROM note_assets WHERE note_id=?",(nid,))}
    if wanted-rows.keys():raise ValueError("Missing attachment")
    for b in walk_blocks(blocks):
        if b.get("asset") in wanted:
            mime=rows[b["asset"]]["mime"]
            if (b["type"] in ("attachment","document"))!=(mime=="application/octet-stream"):raise ValueError("Attachment type mismatch")
            if (b["type"]=="audio")!=(mime=="audio/webm"):raise ValueError("Attachment type mismatch")
            if mime=="audio/webm" and rows[b["asset"]]["size"]==0 and not audio_size(c,b["asset"]):raise ValueError("Missing recording data")
    images=[rows[x]["size"] for x in wanted if rows[x]["mime"]!="audio/webm"]
    if len(images)>40 or sum(images)>MAX_NOTE_IMAGES:raise ValueError("Note images exceed attachment limit")

def without_audio(blocks, ids):
    return [b for b in blocks if not (b["type"]=="audio" and b.get("asset") in ids)]

def delete_audio(c,nid,aid):
    # The caller holds a write transaction before inspecting current state.
    old=c.execute("SELECT note_id,mime FROM note_assets WHERE id=?",(aid,)).fetchone()
    if old and (old["note_id"]!=nid or old["mime"]!="audio/webm"):
        raise ValueError("Not an audio attachment of this note")
    marker=c.execute("SELECT note_id FROM deleted_audio WHERE id=?",(aid,)).fetchone()
    if marker and marker[0]!=nid:raise ValueError("Attachment ID conflict")
    c.execute("INSERT OR IGNORE INTO deleted_audio VALUES(?,?)",(aid,nid))
    row=c.execute("SELECT revision,blocks FROM notes WHERE id=?",(nid,)).fetchone()
    previous=row["revision"] if row else 0
    if row:
        blocks=decode(row["blocks"])
        clean=without_audio(blocks,{aid})
        if clean!=blocks:
            archive(c,nid)
            c.execute("UPDATE notes SET blocks=?,revision=revision+1,updated=? WHERE id=?",
                      (encode(clean),int(time.time()*1000),nid))
            index(c,nid)
        for h in c.execute("SELECT revision,blocks FROM note_history WHERE note_id=?",(nid,)).fetchall():
            blocks=decode(h["blocks"]);clean=without_audio(blocks,{aid})
            if clean!=blocks:
                c.execute("UPDATE note_history SET blocks=? WHERE note_id=? AND revision=?",
                          (encode(clean),nid,h["revision"]))
    c.execute("DELETE FROM note_assets WHERE id=? AND note_id=? AND mime='audio/webm'",(aid,nid))
    revision=c.execute("SELECT revision FROM notes WHERE id=?",(nid,)).fetchone()[0] if row else 0
    return {"id":nid,"asset":aid,"previous":previous,"revision":revision}

def selected_assets(c,nid,blocks,columns):
    # Limit bind parameters even for legacy notes with many block references.
    ids=sorted(refs(blocks))
    for start in range(0,len(ids),500):
        batch=ids[start:start+500]
        yield from c.execute("SELECT "+columns+" FROM note_assets WHERE note_id=? AND id IN ("+",".join("?" for _ in batch)+")",(nid,*batch))
def assets(c,nid,blocks,include_data=True):
    result=[]
    for r in selected_assets(c,nid,blocks,"id,mime,length(data) size"):
        item={"id":r["id"],"mime":r["mime"]}
        if r["mime"]=="audio/webm" and r["size"]==0:
            item["stream"]=True;item["size"]=audio_size(c,r["id"])
        elif include_data:item["data"]=base64.b64encode(c.execute("SELECT data FROM note_assets WHERE id=?",(r["id"],)).fetchone()[0]).decode()
        else:item["size"]=r["size"]
        result.append(item)
    return result
def decorate(c,r,include_assets=True,asset_data=True,access=None):
    """Project saved note links before producing any fallback title or preview."""
    from . import privacy
    access=access or privacy.Access(c,phone=True)
    d=dict(r);d["blocks"]=access.redact(decode(d["blocks"]));d["tags"]=tags(c,r["id"]);d["display_title"]=display_title(r["title"],d["blocks"])
    d["hidden"]=bool(c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_note:"+d["id"],)).fetchone())
    if include_assets:
        d["assets"]=assets(c,r["id"],d["blocks"],include_data=asset_data)
        if r["id"] in access.protected:
            d["private_note"]=True
            if r["id"] in access.notes:
                d["needs_approval"]=True
            d=access.decorate("note",d)
    return d
def duplicate(c,nid,newid):
    """Duplicate authorized data without turning locked link labels into public titles."""
    from . import privacy
    r=c.execute("SELECT * FROM notes WHERE id=?",(nid,)).fetchone()
    if not r:raise ValueError("Note not found")
    newid=uid(newid);blocks=decode(r["blocks"]);now=int(time.time()*1000)
    if c.execute("SELECT 1 FROM deleted_notes WHERE id=?",(newid,)).fetchone():raise ValueError("Note permanently deleted")
    if c.execute("SELECT 1 FROM planner_records WHERE id=? UNION SELECT 1 FROM planner_deleted WHERE id=?",(newid,newid)).fetchone():raise ValueError("Record ID unavailable")
    private={x[0].rsplit(":",1)[1] for x in c.execute("SELECT key FROM planner_preferences WHERE key LIKE ?",("hidden_reminder:"+nid+":%",))}
    # Do not synthesize a public copy title from the hidden reminder text.
    visible_blocks=privacy.Access(c).redact([b for b in decode(r["blocks"]) if b.get("type")!="reminder" or b["id"] not in private])
    c.execute("INSERT INTO notes(id,title,blocks,folder,created,updated) VALUES(?,?,?,?,?,?)",(newid,display_title(r["title"],visible_blocks)+" (copy)",encode(blocks),r["folder"],now,now))
    if c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_note:"+nid,)).fetchone():
        c.execute("INSERT INTO planner_preferences VALUES(?, '1')",("hidden_note:"+newid,))
    for b in blocks:
        if b["type"]=="reminder":
            old=b["id"];b["id"]=str(uuid.uuid4());b["enabled"]=False
            if old in private:c.execute("INSERT INTO planner_preferences VALUES(?, '1')",("hidden_reminder:"+newid+":"+b["id"],))
    mapping={}
    for a in selected_assets(c,nid,blocks,"id"):
        aid=str(uuid.uuid4());mapping[a["id"]]=aid
        c.execute("INSERT INTO note_assets SELECT ?,?,mime,data FROM note_assets WHERE note_id=? AND id=?",(aid,newid,nid,a["id"]))
        copy_audio_chunks(c,a["id"],aid)
    for b in walk_blocks(blocks):
        if b.get("asset") in mapping:b["asset"]=mapping[b["asset"]]
    c.execute("UPDATE notes SET blocks=? WHERE id=?",(encode(blocks),newid));set_tags(c,newid,tags(c,nid));index(c,newid)
    return decorate(c,c.execute("SELECT * FROM notes WHERE id=?",(newid,)).fetchone())
BACKUP_FORMAT="local-notes-blocks"
BACKUP_TABLES=("folders","notes","note_tags","note_history","note_templates","note_assets")
AUDIO_TABLE="note_audio_chunks"
ALL_BACKUP_TABLES=BACKUP_TABLES+(AUDIO_TABLE,)
OPTIONAL_TABLES=(AUDIO_TABLE,)+points.TABLES+("measurement_results",)+planner.TABLES+("planner_folders",)  # Legacy measurement table is accepted but ignored.

def backup_row(row):
    data=dict(row)
    if "blocks" in data:data["blocks"]=decode(data["blocks"])
    if "data" in data and isinstance(data["data"],bytes):data["data"]=base64.b64encode(data["data"]).decode()
    return data

def backup(c,file=None):
    """Export a coherent collection only if it contains no fingerprint-only data."""
    from . import privacy
    archive_file.snapshot(c)
    privacy.portable(c)
    names=(ALL_BACKUP_TABLES if c.execute("SELECT 1 FROM note_audio_chunks LIMIT 1").fetchone() else BACKUP_TABLES)+points.TABLES+planner.TABLES+("planner_folders",)
    if file is not None:
        return archive_file.write(file,c,BACKUP_FORMAT,names,backup_row,reminders=True)
    tables={t:[backup_row(r) for r in c.execute("SELECT * FROM "+t)] for t in names}
    return {"format":BACKUP_FORMAT,"version":1,"tables":tables,"reminder_state":[dict(r) for r in c.execute("SELECT * FROM note_reminder_state")]}

def restore(c,d):
    """Validate and replace the collection only after all local locks were removed."""
    from . import privacy
    privacy.portable(c)
    if d.get("format")!="local-notes-blocks" or d.get("version")!=1:raise ValueError("Unsupported backup format")
    tables=d.get("tables")
    if not isinstance(tables,dict) or not set(BACKUP_TABLES)<=set(tables)<=set(BACKUP_TABLES)|set(OPTIONAL_TABLES) or any(t in tables for t in points.TABLES) and not all(t in tables for t in points.TABLES):raise ValueError("Incomplete backup")
    names=(ALL_BACKUP_TABLES if AUDIO_TABLE in tables else BACKUP_TABLES)+tuple(t for t in points.TABLES+planner.TABLES+("planner_folders",) if t in tables)
    if any(t in tables for t in planner.TABLES) and not all(t in tables for t in planner.TABLES):raise ValueError("Incomplete Planner backup")
    previous_planner={r["id"]:r["revision"] for r in c.execute("SELECT id,revision FROM planner_records")}
    previous_planner.update(c.execute("SELECT id,revision FROM planner_deleted"))
    # Older backups have no Planner records; restore replaces the collection.
    c.execute("DELETE FROM planner_folders")
    for t in reversed(planner.TABLES):c.execute("DELETE FROM "+t)
    previous={r["id"]:r["revision"] for r in c.execute("SELECT id,revision FROM notes")}
    previous.update(c.execute("SELECT id,revision FROM deleted_notes"))
    erased={r[0] for r in c.execute("SELECT id FROM deleted_audio")}
    for t in reversed(names):c.execute("DELETE FROM "+t)
    c.execute("DELETE FROM notes_fts")
    for t in names:
        cols=[r[1] for r in c.execute("PRAGMA table_info("+t+")")];rows=tables[t]
        insert="INSERT INTO "+t+"("+",".join(cols)+") VALUES("+",".join("?" for _ in cols)+")"
        for row in archive_file.rows(rows):
            if not isinstance(row,dict) or set(row)!=set(cols) :raise ValueError("Invalid backup row")
            row=dict(row)
            if t in points.TABLES:row=points.validate_row(t,row)
            if t in planner.TABLES:row=planner.backup_row(t,row,previous_planner)
            if t=="planner_folders":
                from . import folders
                row=folders.backup_row(row)
            if "blocks" in row:row["blocks"]=encode(without_audio(validate_blocks(row["blocks"]),erased))
            if t=="note_assets":
                if row["id"] in erased and row["mime"]=="audio/webm":continue
                if row["mime"]=="audio/webm" and row["data"]=="" and AUDIO_TABLE in tables:row["data"]=b""
                else:row["data"]=validate_attachment(row["mime"],row["data"])
            if t==AUDIO_TABLE:
                row["asset_id"]=uid(row["asset_id"])
                if row["asset_id"] in erased:continue
                if type(row["part"]) is not int or row["part"]<0:raise ValueError("Invalid audio chunk")
                if not isinstance(row["data"],str) or len(row["data"])>AUDIO_CHUNK*4//3+8:raise ValueError("Invalid audio chunk")
                row["data"]=base64.b64decode(row["data"],validate=True)
                if not 0<len(row["data"])<=AUDIO_CHUNK:raise ValueError("Invalid audio chunk")
            if t=="notes":
                uid(row["id"])
                text(row["title"],1024)
                row["revision"]=max(row["revision"],previous.get(row["id"],0)+1)
            c.execute(insert,[row[k] for k in cols])
    for r in c.execute("SELECT a.id,a.mime,length(a.data) size,COUNT(k.part) count,MIN(k.part) first,MAX(k.part) last FROM note_assets a LEFT JOIN note_audio_chunks k ON k.asset_id=a.id GROUP BY a.id"):
        if r["count"]:
            if r["mime"]!="audio/webm" or r["size"] or r["first"]!=0 or r["last"]!=r["count"]-1:raise ValueError("Invalid streamed audio")
            if c.execute("SELECT 1 FROM note_audio_chunks WHERE asset_id=? AND part<? AND length(data)!=? LIMIT 1",(r["id"],r["last"],AUDIO_CHUNK)).fetchone():raise ValueError("Invalid audio chunks")
            validate_audio_header(c.execute("SELECT data FROM note_audio_chunks WHERE asset_id=? AND part=0",(r["id"],)).fetchone()[0])
        elif r["mime"]=="audio/webm" and not r["size"]:raise ValueError("Missing recording data")
    for r in c.execute("SELECT id,blocks FROM notes"):
        put_assets(c,r["id"],[],decode(r["blocks"]));index(c,r["id"])
    # Reject stale revision-zero saves for notes removed by this restore.
    c.executemany("INSERT OR IGNORE INTO deleted_notes(id,revision) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM notes WHERE id=?)", [(id,rev,id) for id,rev in previous.items()])
    c.execute("DELETE FROM deleted_notes WHERE id IN (SELECT id FROM notes)")
    planner.finish_restore(c,previous_planner)
    from . import folders
    if "planner_folders" not in tables:folders.migrate(c)
    else:
        for row in c.execute("SELECT key,value FROM planner_preferences WHERE key LIKE 'collection:%'"):
            folders.validate(c,row["key"].split(":")[1],json.loads(row["value"]).get("folder"))
    for r in planner.records(c).values():
        if r["kind"] in ("task","event"):reminders.reconcile(c,r["id"],r.get("reminders",[]))
    c.execute("""DELETE FROM planner_preferences WHERE key LIKE 'hidden_reminder:%'
        AND NOT EXISTS(SELECT 1 FROM note_reminder_state s WHERE key='hidden_reminder:'||s.note_id||':'||s.block_id)""")
    states=d.get("reminder_state",[])
    for state in archive_file.rows(states):
        if not isinstance(state,dict):raise ValueError("Invalid reminder state")
        key=(uid(state["note_id"]),uid(state["block_id"]))
        current=c.execute("SELECT signature FROM note_reminder_state WHERE note_id=? AND block_id=?",key).fetchone()
        if not current or current[0]!=state.get("signature"):raise ValueError("Reminder state mismatch")
        values=[state.get(k) for k in ("next_due","snooze","last_sent")]
        from shared.schedule_contract import epoch
        if any(v is not None and not epoch(v) for v in values):raise ValueError("Invalid reminder schedule")
        c.execute("UPDATE note_reminder_state SET next_due=?,snooze=?,last_sent=?,retry_at=0 WHERE note_id=? AND block_id=?",(*values,*key))
    for r in c.execute("SELECT note_id,blocks FROM note_history"):put_assets(c,r["note_id"],[],decode(r["blocks"]))
    if c.execute("PRAGMA foreign_key_check").fetchone():raise ValueError("Invalid backup references")
    return {"notes":c.execute("SELECT COUNT(*) FROM notes").fetchone()[0],"folders":len(tables["folders"])}
