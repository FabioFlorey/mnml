"""Cross-version synthetic Notes/RSS fixtures and backup compatibility.

Run create with the exact v0.100 source, then verify with current source.
All databases and backups are rooted under the explicit fixture directory.
No device or real user database is opened.
"""
import argparse,base64,io,json,pathlib,shutil,sqlite3,sys,time,uuid
from unittest.mock import patch

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("phase",choices=("create","verify"))
parser.add_argument("source",type=pathlib.Path)
parser.add_argument("fixture",type=pathlib.Path)
args=parser.parse_args()
source=args.source.resolve()
root=args.fixture.resolve()
sys.path.insert(0,str(source))
from apps.planner import backend as notes
from apps.rss import backend as rss
from shared import backup

def uid(n):return str(uuid.UUID(int=n))
NOTE,IMAGE,AUDIO,STREAM,STREAM_AUDIO,REMINDER,DELETED=map(uid,range(1,8))
def paragraph(text):return {"type":"text","runs":[{"text":text,"marks":[]}]}
def configure(directory):
    directory.mkdir(parents=True,exist_ok=True)
    notes.DB=directory/"notes.sqlite3"
    rss.DB=directory/"rss.sqlite3"
def export(directory):
    with notes.db() as c,(directory/"notes.json").open("wb") as file:notes.features.backup(c,file)
    with rss.db() as c,(directory/"rss.json").open("wb") as file:rss.advanced.export_backup(c,file)
def read_snapshot(directory):
    return {name:json.loads((directory/(name+".json")).read_bytes()) for name in ("notes","rss")}
def check_payload(snapshot):
    note=notes.action("get",{"id":NOTE})
    assert note["title"]=="Legacy rich note" and note["revision"]>=2 and note["pinned"]
    assert notes.action("list",{"q":"legacy searchable"})["total"]==1
    assert len(notes.action("history",{"id":NOTE})["revisions"])>=1
    assert len(notes.action("templates",{})["templates"])==1
    original=next(n for n in snapshot["notes"]["tables"]["notes"] if n["id"]==NOTE)
    assert note["blocks"]==original["blocks"]
    expected={a["id"]:a for a in snapshot["notes"]["tables"]["note_assets"]}
    with notes.db() as c:
        for aid in (IMAGE,AUDIO,STREAM_AUDIO):
            raw=c.execute("SELECT data FROM note_assets WHERE id=?",(aid,)).fetchone()[0]
            assert raw==base64.b64decode(expected[aid]["data"])
        chunks=c.execute("SELECT data FROM note_audio_chunks WHERE asset_id=? ORDER BY part",(STREAM_AUDIO,)).fetchall()
        assert b"".join(row[0] for row in chunks)==b"".join(base64.b64decode(row["data"]) for row in sorted(snapshot["notes"]["tables"]["note_audio_chunks"],key=lambda row:row["part"]) if row["asset_id"]==STREAM_AUDIO)
        saved=c.execute("SELECT next_due,snooze FROM note_reminder_state WHERE note_id=? AND block_id=?",(NOTE,REMINDER)).fetchone()
        old=next(r for r in snapshot["notes"]["reminder_state"] if r["block_id"]==REMINDER)
        assert tuple(saved)==(old["next_due"],old["snooze"])
        assert not c.execute("PRAGMA foreign_key_check").fetchall()
        assert c.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
    state=rss.state()
    assert state["total"]==1000 and state["bookmarks"]==1 and state["history"]==1
    assert state["preferences"]["retention"]==1200
    assert state["rules"]==snapshot["rss"]["tables"]["reader_rules"]
    with rss.db() as c:
        assert c.execute("SELECT COUNT(*) FROM items").fetchone()[0]==1000
        assert c.execute("SELECT COUNT(*) FROM items WHERE read=1").fetchone()[0]==1
        assert not c.execute("PRAGMA foreign_key_check").fetchall()
        assert c.execute("PRAGMA integrity_check").fetchone()[0]=="ok"

if args.phase=="create":
    if root.exists():raise SystemExit("Fixture directory already exists")
    configure(root/"pea-data")
    from PIL import Image
    image=io.BytesIO();Image.new("RGB",(256,256),(11,49,121)).save(image,"PNG")
    audio=(source/"tests/fixtures/silence.webm").read_bytes()
    notes.action("folder",{"operation":"add","name":"Legacy folder"})
    folder=notes.state()["folders"][0]["id"]
    due=int(time.time())+86400*30
    blocks=[paragraph("Legacy searchable text"),{"type":"image","asset":IMAGE,"size":"medium","alt":"Legacy image"},
        {"type":"audio","asset":AUDIO,"label":"Legacy inline audio","duration":200},
        {"type":"reminder","id":REMINDER,"title":"Legacy reminder","description":"","due":due,"repeat":"daily","enabled":True}]
    note=notes.action("save",{"id":NOTE,"revision":0,"title":"Legacy original","folder":folder,"tags":["migration"],"blocks":blocks,
        "assets":[{"id":IMAGE,"mime":"image/png","data":base64.b64encode(image.getvalue()).decode()},
                  {"id":AUDIO,"mime":"audio/webm","data":base64.b64encode(audio).decode()}]})
    note=notes.action("save",{**note,"title":"Legacy rich note"})
    notes.action("pin",{"id":NOTE,"pinned":True})
    notes.action("template",{"name":"Legacy template","blocks":[paragraph("Template text")]})
    notes.save_recording({"id":STREAM,"revision":0,"title":"Legacy streamed recording","blocks":[{"type":"audio","asset":STREAM_AUDIO,"label":"Legacy stream","duration":200}]},STREAM_AUDIO,io.BytesIO(audio))
    notes.action("save",{"id":DELETED,"revision":0,"title":"Deleted fixture","blocks":[]})
    notes.action("delete",{"id":DELETED})
    for i in range(25):
        notes.action("save",{"id":uid(100+i),"revision":0,"title":f"Legacy bulk {i}","blocks":[paragraph("Synthetic note content "*100)]})
    url="https://example.org/legacy-feed"
    fid=rss.action("feed",{"url":url,"title":"Legacy feed","category":"Archive","subcategory":"News"})["id"]
    rss.action("preferences",{"foreground":0,"background":0,"retention":1200,"days":0,"images":0})
    # v0.100 deliberately admitted at most 250 entries per refresh.
    # Accumulate 1000 distinct articles through four real legacy refreshes.
    for offset in range(0,1000,250):
        raw=("<rss><channel><title>Legacy feed</title>"+''.join(f"<item><guid>legacy-{i}</guid><title>Article {i}</title><link>https://example.org/article/{i}</link><description>Synthetic legacy article {i}</description></item>" for i in range(offset,offset+250))+"</channel></rss>").encode()
        with patch.object(rss,"fetch",return_value=(raw,url,{"url":url,"etag":f"legacy-{offset}","modified":""})):
            assert rss.refresh({"id":fid})["new"]==250
    rss.action("rule",{"keyword":"Article","mode":"highlight"})
    item=rss.action("query",{"limit":1})["items"][0]["id"]
    rss.action("bookmark",{"id":item,"saved":True})
    rss.action("article",{"id":item})
    rss.action("read",{"ids":[item],"read":True})
    export(root)
    check_payload(read_snapshot(root))
    for module in (notes,rss):
        with module.db() as c:c.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchall()
    print("PASS: v0.100 generated 27 Notes, inline/streamed audio, image, history, reminder, template, tombstone, 1000 RSS articles and portable backups")
else:
    old=read_snapshot(root)
    target=root/"current-db"
    if target.exists():raise SystemExit("Current fixture directory already exists")
    shutil.copytree(root/"pea-data",target)
    configure(target)
    check_payload(old)
    try:notes.action("save",{"id":DELETED,"revision":0,"title":"Stale","blocks":[]})
    except ValueError as exc:assert "permanently deleted" in str(exc)
    else:raise AssertionError("Legacy deletion tombstone lost")
    print("PASS: direct v0.100 SQLite data upgrade, integrity, exact assets, note history, schedule and RSS state")
    configure(root/"restored-db")
    with (root/"notes.json").open("rb") as file,backup.read(file,notes.features.BACKUP_FORMAT,notes.features.BACKUP_TABLES,reminders=True,optional_tables=notes.features.OPTIONAL_TABLES) as data:
        assert notes.action("restore_backup",{"confirm":True,"backup":data})["notes"]==27
    with (root/"rss.json").open("rb") as file,backup.read(file,rss.advanced.BACKUP_FORMAT,rss.advanced.TABLES) as data:
        assert rss.action("restore",data)["articles"]==1000
    check_payload(old)
    print("PASS: v0.100 portable backup files restored into fresh current databases")
    # Failure after deletion/insertion begins must roll back both databases.
    bad=notes.action("backup",{})
    before=notes.action("get",{"id":NOTE})
    bad["tables"]["notes"][0]["title"]="Corrupt partial restore"
    bad["tables"]["note_tags"].append({"invalid":"row"})
    try:notes.action("restore_backup",{"confirm":True,"backup":bad})
    except (ValueError,sqlite3.Error):pass
    else:raise AssertionError("Malformed Notes backup accepted")
    assert notes.action("get",{"id":NOTE})==before
    bad_rss=rss.action("backup",{})
    before_rss=rss.state()
    bad_rss["tables"]["feeds"][0]["title"]="Corrupt partial restore"
    bad_rss["tables"]["reader_rules"].append({"invalid":"row"})
    try:rss.action("restore",bad_rss)
    except (ValueError,sqlite3.Error):pass
    else:raise AssertionError("Malformed RSS backup accepted")
    assert rss.state()==before_rss
    check_payload(old)
    print("PASS: both malformed legacy backup restores rolled back without data loss")
    export(root/"restored-db")
