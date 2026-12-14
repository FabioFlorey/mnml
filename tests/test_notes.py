import base64
import io
import pathlib
from PIL import Image
import tempfile
import unittest
from unittest.mock import patch
import uuid
import threading
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import ANY
from apps.planner import backend as notes

def paragraph(text):return {"type":"text","runs":[{"text":text,"marks":[]}]}

class Notes(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=notes.DB
        notes.DB=pathlib.Path(self.temp.name)/"notes.sqlite3"
    def tearDown(self):
        notes.DB=self.old
        self.temp.cleanup()
    def create(self,**kwargs):
        return notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Test","blocks":[paragraph("Rich text example")],**kwargs})
    def test_move_nested_file_and_phone_link(self):
        """A stale destination cannot consume source content. A committed move remaps its bytes once."""
        aid = str(uuid.uuid4())
        phone = {"text":"Call", "href":"tel:+39000000", "marks":["bold"]}
        group = {"type":"callout", "runs":[], "tone":"tip", "columns":[[
            {"type":"table", "rows":[[[phone]]]},
            {"type":"attachment", "label":"field.txt", "asset":aid},
        ]]}
        source = self.create(blocks=[group, paragraph("Keep")], assets=[
            {"id":aid, "mime":"application/octet-stream", "data":"bW5tbA=="}
        ])
        target = self.create()
        request = {"id":source["id"], "newid":target["id"], "revision":source["revision"],
                   "target_revision":target["revision"], "indices":[0], "move":True}
        with self.assertRaises(ValueError):
            notes.action("transfer_blocks", {**request, "target_revision":0})
        self.assertEqual(notes.action("get", {"id":source["id"]})["blocks"], source["blocks"])
        notes.action("transfer_blocks", request)
        moved = notes.action("get", {"id":target["id"]})
        table, file = moved["blocks"][-1]["columns"][0]
        self.assertEqual(table["rows"][0][0], [phone])
        self.assertNotEqual(file["asset"], aid)
        self.assertEqual(moved["assets"][0]["id"], file["asset"])
        self.assertEqual(moved["assets"][0]["data"], "bW5tbA==")
        self.assertEqual(notes.action("get", {"id":source["id"]})["blocks"], [paragraph("Keep")])

    def test_block_colors_and_transcripts(self):
        blocks=[{**paragraph("Normal text"),"color":"grey"},{"type":"transcript","runs":[{"text":"Searchable generated speech","marks":[]}],"color":"lavender"}]
        n=self.create(blocks=blocks)
        self.assertEqual(n["blocks"],blocks)
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],blocks)
        self.assertEqual(notes.action("list",{"q":"generated speech"})["total"],1)
        notes.action("template",{"name":"Pastel template","blocks":blocks})
        self.assertEqual(notes.action("templates",{})["templates"][0]["blocks"],blocks)
        updated=notes.action("save",{**n,"blocks":[paragraph("Other text")]})
        self.assertEqual(notes.action("revision",{"id":n["id"],"revision":1})["blocks"],blocks)
        restored=notes.action("revision",{"id":n["id"],"revision":1,"current":updated["revision"],"restore":True})
        self.assertEqual(restored["blocks"],blocks)
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],blocks)
        for invalid in ("#ff0000",["grey"],"unknown",None):
            with self.assertRaises(ValueError):notes.features.validate_blocks([{**paragraph("Text"),"color":invalid}])
        self.assertEqual(notes.features.validate_blocks([paragraph("Old text")]),[paragraph("Old text")])

    def test_inline_highlight_and_underline_round_trip(self):
        blocks=[{"type":"text","runs":[{"text":"Marked","marks":["code","highlight","underline"]},{"text":" plain","marks":[]}]}]
        n=self.create(blocks=blocks)
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],blocks)
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],blocks)
        with self.assertRaises(ValueError):
            notes.features.validate_runs([{"text":"bad","marks":["arbitrary-css"]}])

    def test_columns(self):
        block={"type":"columns","columns":[[{"text":"Left column","marks":["bold"]}],[{"text":"Right column","marks":[],"href":"https://example.invalid/"}],[]]}
        n=self.create(blocks=[block])
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],[block])
        self.assertEqual(notes.action("list",{"q":"Right column"})["total"],1)
        notes.action("template",{"name":"Columns template","blocks":[block]})
        self.assertEqual(notes.action("templates",{})["templates"][0]["blocks"],[block])
        updated=notes.action("save",{**n,"blocks":[paragraph("Other")]})
        self.assertEqual(notes.action("revision",{"id":n["id"],"revision":1})["blocks"],[block])
        restored=notes.action("revision",{"id":n["id"],"revision":1,"current":updated["revision"],"restore":True})
        self.assertEqual(restored["blocks"],[block])
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],[block])
        for bad in ([],[[]],[[],[],[],[]],[[],[{"text":"bad","marks":["invalid"]}]],[[{"text":"bad","href":"javascript:alert(1)"}],[]]):
            with self.assertRaises(ValueError):notes.features.validate_blocks([{"type":"columns","columns":bad}])

    def test_photo_story_round_trip(self):
        """Keep local photo references, captions and row boundaries through copy, history and restore."""
        aid=str(uuid.uuid4())
        picture=io.BytesIO()
        Image.new("RGB",(4,3),"red").save(picture,format="PNG")
        asset={"id":aid,"mime":"image/png","data":base64.b64encode(picture.getvalue()).decode()}
        image={"type":"image","asset":aid,"alt":"Harbour","size":"full"}
        group={"type":"photos","images":[image,image,image],"layout":"photoset","width":"text","rows":[1,2]}
        columns={"type":"columns","ratio":"left-wide","columns":[[image],[]]}
        blocks=[group,columns,{**group,"rows":[3]}]
        n=self.create(blocks=blocks,assets=[asset])
        self.assertEqual(n["blocks"],blocks)
        self.assertEqual(notes.action("list",{"q":"Harbour"})["total"],1)
        clone=notes.action("duplicate",{"id":n["id"],"newid":str(uuid.uuid4())})
        self.assertEqual(len(clone["assets"]),1)
        self.assertNotEqual(clone["assets"][0]["id"],aid)
        self.assertEqual(notes.features.refs(clone["blocks"]),{clone["assets"][0]["id"]})
        notes.action("save",{**n,"blocks":[paragraph("changed")],"assets":[]})
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(notes.action("revision",{"id":n["id"],"revision":1})["blocks"],blocks)
        for bad in ({"rows":[True,2]},{"rows":[1]},{"rows":[4]},{"layout":"unknown"},{"layout":"stack"},
                    {"images":[group]},{"images":[{"type":"image","url":"https://example.invalid"}]}):
            with self.assertRaises(ValueError):
                notes.features.validate_blocks([{**group,**bad}])

    def test_image_display_metadata(self):
        aid=str(uuid.uuid4())
        buf=io.BytesIO();Image.new("RGB",(4,3),"red").save(buf,format="PNG")
        asset={"id":aid,"mime":"image/png","data":base64.b64encode(buf.getvalue()).decode()}
        image={"type":"image","asset":aid,"alt":"Picture","size":"medium","frame":"square","fit":"cover"}
        n=self.create(blocks=[image],assets=[asset])
        self.assertEqual(n["blocks"],[image])
        changed=notes.action("save",{**n,"blocks":[{**image,"frame":"wide","fit":"fill"}],"assets":[],"compact_assets":True})
        self.assertEqual(changed["blocks"][0]["fit"],"fill")
        self.assertEqual(notes.action("get",{"id":n["id"]})["assets"],[asset])
        self.assertEqual(notes.action("revision",{"id":n["id"],"revision":1})["blocks"],[image])
        copy=notes.action("duplicate",{"id":n["id"],"newid":str(uuid.uuid4())})
        self.assertEqual(copy["blocks"][0]["frame"],"wide")
        for field in ("frame","fit"):
            with self.assertRaises(ValueError):notes.features.validate_blocks([{**image,field:"invalid"}])
        legacy={k:v for k,v in image.items() if k not in ("fit","frame")}
        self.assertEqual(notes.features.validate_blocks([legacy]),[legacy])

    def test_nested_column_attachments_and_tables(self):
        """Keep nested images and aligned rich cells searchable and intact through note operations."""
        aid=str(uuid.uuid4())
        buf=io.BytesIO();Image.new("RGB",(4,3),"red").save(buf,format="PNG")
        asset={"id":aid,"mime":"image/png","data":base64.b64encode(buf.getvalue()).decode()}
        image={"type":"image","asset":aid,"alt":"Nested picture","size":"full"}
        aligned={"align":"center","vertical":"middle","runs":[{"text":"Searchable cell","marks":["bold"],"href":"https://example.invalid/"}]}
        table={"type":"table","rows":[["Header","Count"],[aligned,"2"]]}
        block={"type":"columns","columns":[[paragraph("Left"),image,table],[{"text":"Legacy right","marks":["bold"]}]]}
        n=self.create(blocks=[block],assets=[asset])
        self.assertEqual(n["blocks"],[block])
        self.assertEqual(n["assets"],[asset])
        self.assertEqual(notes.features.refs(n["blocks"]),{aid})
        self.assertEqual(notes.action("list",{"q":"Searchable cell"})["total"],1)
        self.assertEqual(notes.action("list",{"q":"Legacy right"})["total"],1)
        self.assertEqual(notes.action("list",{"q":"Nested picture"})["total"],1)
        with self.assertRaises(ValueError):self.create(blocks=[block])
        with self.assertRaises(ValueError):notes.action("template",{"name":"Attached","blocks":[block]})
        copy=notes.action("duplicate",{"id":n["id"],"newid":str(uuid.uuid4())})
        newaid=copy["blocks"][0]["columns"][0][1]["asset"]
        self.assertNotEqual(newaid,aid)
        self.assertEqual(copy["assets"],[{**asset,"id":newaid}])
        self.assertEqual(copy["blocks"][0]["columns"][0][2],table)
        # Compact saves must find nested attachments without resending bytes.
        updated=notes.action("save",{**n,"title":"Updated","compact_assets":True,"assets":[]})
        self.assertEqual(updated["blocks"],[block])
        changed=notes.action("save",{**updated,"blocks":[paragraph("Other")],"assets":[]})
        restored=notes.action("revision",{"id":n["id"],"revision":1,"current":changed["revision"],"restore":True})
        self.assertEqual(restored["blocks"],[block])
        self.assertEqual(restored["assets"],[asset])
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(notes.action("get",{"id":n["id"]})["assets"],[asset])
        self.assertEqual(notes.action("get",{"id":copy["id"]})["blocks"][0]["columns"][0][1]["asset"],newaid)
        self.assertEqual(notes.action("get",{"id":copy["id"]})["blocks"][0]["columns"][0][2],table)
        for invalid in (
            [paragraph("text"),{"text":"mixed","marks":[]}],
            [{"type":"columns","columns":[[],[]]}],
            [{"type":"audio","asset":aid,"duration":0}],
            [{"type":"image","url":"javascript:alert(1)"}],
            [{"type":"table","rows":[]}],
            [{"type":"table","rows":[[{**aligned,"vertical":"center"}]]}],
            [{"type":"table","rows":[[{**aligned,"align":"middle"}]]}],
            [paragraph("x")]*201,
        ):
            with self.assertRaises(ValueError):notes.features.validate_blocks([{"type":"columns","columns":[invalid,[]]}])

    def test_deleted_note_rejects_unacknowledged_create_and_recording_copy(self):
        block,asset=self.audio()
        note=self.create(blocks=[block],assets=[asset])
        create={**note,"revision":0}
        notes.action("delete",{"id":note["id"]})
        notes.action("delete",{"id":note["id"]})
        with self.assertRaisesRegex(ValueError,"Note permanently deleted"):
            notes.action("save",create)
        self.assertIn(note["id"],notes.action("deleted_audio",{"include_notes":True})["deleted_notes"])
        newid=str(uuid.uuid4())
        with self.assertRaisesRegex(ValueError,"Source recording permanently deleted"):
            self.create(blocks=[{**block,"asset":newid}],assets=[{**asset,"id":newid,"source_asset":asset["id"]}])
        self.assertEqual(notes.state()["active"],0)

    def test_restore_rejects_stale_initial_save(self):
        empty=notes.action("backup",{})
        block,asset=self.audio()
        note=self.create(blocks=[block],assets=[asset])
        notes.action("restore_backup",{"confirm":True,"backup":empty})
        with self.assertRaisesRegex(ValueError,"Note permanently deleted"):
            notes.action("save",{**note,"revision":0})
        self.assertEqual(notes.state()["active"],0)

    def test_schema_version_and_replacement(self):
        with patch.object(notes.features,"schema",wraps=notes.features.schema) as setup:
            with ThreadPoolExecutor(max_workers=4) as pool:
                self.assertEqual(list(pool.map(lambda _:notes.state()["active"],range(8))),[0]*8)
            self.assertEqual(setup.call_count,1)
            with notes.db() as c:
                self.assertEqual(c.execute("PRAGMA user_version").fetchone()[0],notes.SCHEMA_VERSION)
                self.assertEqual(c.execute("PRAGMA secure_delete").fetchone()[0],1)
                self.assertEqual(c.execute("PRAGMA foreign_keys").fetchone()[0],1)
            notes.DB=pathlib.Path(self.temp.name)/"replacement.sqlite3"
            self.assertEqual(notes.state()["active"],0)
            self.assertEqual(setup.call_count,2)

    def test_legacy_index_repair_once(self):
        note=self.create()
        with notes.db() as c:
            c.execute("DELETE FROM notes_fts WHERE id=?",(note["id"],))
            c.execute("PRAGMA user_version=0")
        with patch.object(notes.features,"schema",wraps=notes.features.schema) as setup:
            self.assertEqual(notes.action("list",{"q":"rich example"})["total"],1)
            self.assertEqual(notes.action("list",{"q":"rich example"})["total"],1)
            self.assertEqual(setup.call_count,1)

    def test_crud_and_search(self):
        n=self.create()
        self.assertEqual(notes.action("get",{"id":n["id"]}),n)
        self.assertEqual(notes.action("list",{"q":"rich example"})["total"],1)
        changed=notes.action("save",{**n,"blocks":[paragraph("Changed")]})
        self.assertEqual(changed["revision"],2)
        with self.assertRaises(ValueError):notes.action("save",{**n,"blocks":[paragraph("Stale edit")]})
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],[paragraph("Changed")])
    def test_compact_asset_autosave(self):
        aid=str(uuid.uuid4())
        out=io.BytesIO()
        Image.new("RGB",(4,4),(30,40,50)).save(out,format="PNG")
        data=base64.b64encode(out.getvalue()).decode()
        image={"type":"image","asset":aid,"alt":"Fixture","size":"full"}
        n=self.create(blocks=[image],assets=[{"id":aid,"mime":"image/png","data":data}])
        self.assertEqual(n["assets"][0]["data"],data)
        compact=notes.action("save",{**n,"blocks":[image,paragraph("edit")],"assets":[],"compact_assets":True})
        self.assertEqual(compact["assets"],[{"id":aid,"mime":"image/png","size":len(out.getvalue())}])
        self.assertEqual(notes.action("get",{"id":n["id"]})["assets"],n["assets"])
        self.assertEqual(notes.action("revision",{"id":n["id"],"revision":1})["assets"],n["assets"])
        # Legacy clients and normal backups still receive complete assets.
        restored=notes.action("save",{**compact,"assets":[],"compact_assets":False})
        self.assertEqual(restored["assets"],n["assets"])
        foreign=self.create()
        with self.assertRaises(ValueError):
            notes.action("save",{**foreign,"blocks":[image],"assets":[],"compact_assets":True})
        self.assertEqual(notes.action("get",{"id":foreign["id"]})["blocks"],foreign["blocks"])

    def test_images_history_and_backup(self):
        buf=io.BytesIO()
        Image.new("RGB",(32,32),"red").save(buf,"PNG")
        aid=str(uuid.uuid4())
        attachment={"id":aid,"mime":"image/png","data":base64.b64encode(buf.getvalue()).decode()}
        n=self.create(title="",blocks=[paragraph("First line"),{"type":"image","asset":aid,"alt":"Screenshot","size":"medium"}],assets=[attachment],tags=["Work"])
        self.assertEqual(n["display_title"],"First line")
        self.assertEqual(n["assets"],[attachment])
        self.assertEqual(notes.action("list",{"q":"first work"})["total"],1)
        changed=notes.action("save",{**n,"blocks":[paragraph("Edited")],"assets":[]})
        restored=notes.action("revision",{"id":n["id"],"revision":1,"current":changed["revision"],"restore":True})
        self.assertEqual(restored["assets"],[attachment])
        copy=notes.action("duplicate",{"id":n["id"],"newid":str(uuid.uuid4())})
        self.assertNotEqual(copy["assets"][0]["id"],aid)
        backup=notes.action("backup",{})
        self.assertEqual(notes.action("restore_backup",{"confirm":True,"backup":backup})["notes"],2)
        self.assertEqual(backup["format"],"local-notes-blocks")
        with self.assertRaises(ValueError):notes.action("bulk",{})
    def test_audio_attachments(self):
        fixture=(pathlib.Path(__file__).parent/"fixtures"/"silence.webm").read_bytes()
        aid=str(uuid.uuid4())
        asset={"id":aid,"mime":"audio/webm","data":base64.b64encode(fixture).decode()}
        audio={"type":"audio","asset":aid,"label":"Voice memo","duration":200}
        blocks=[paragraph("Before"),audio,paragraph("After")]
        n=self.create(blocks=blocks,assets=[asset])
        self.assertEqual(n["blocks"],blocks)
        self.assertEqual(notes.action("get",{"id":n["id"]})["assets"],[asset])
        self.assertEqual(notes.action("list",{"q":"Voice memo"})["total"],1)
        with self.assertRaises(ValueError):self.create(blocks=[audio],assets=[])
        with self.assertRaises(ValueError):self.create(blocks=[audio],assets=[{**asset,"data":base64.b64encode(b"not audio").decode()}])
        with self.assertRaises(ValueError):notes.action("save",{**n,"blocks":[{**audio,"duration":-1}]})
        with self.assertRaises(ValueError):notes.action("save",{**n,"blocks":[{"type":"image","asset":aid}]})
        with self.assertRaises(ValueError):notes.action("template",{"name":"Audio template","blocks":[audio]})
        changed=notes.action("save",{**n,"blocks":[paragraph("Edited")],"assets":[]})
        old=notes.action("revision",{"id":n["id"],"revision":1,"current":changed["revision"],"restore":True})
        self.assertEqual(old["assets"],[asset])
        copy=notes.action("duplicate",{"id":n["id"],"newid":str(uuid.uuid4())})
        self.assertNotEqual(copy["assets"][0]["id"],aid)
        self.assertEqual(copy["assets"][0]["data"],asset["data"])
        self.assertEqual(copy["blocks"][1]["asset"],copy["assets"][0]["id"])
        backup=notes.action("backup",{})
        notes.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertEqual(notes.action("get",{"id":n["id"]})["assets"],[asset])
        for item in (n,copy):notes.action("delete",{"id":item["id"]})
        with notes.db() as c:self.assertEqual(c.execute("SELECT COUNT(*) FROM note_assets").fetchone()[0],0)

    def test_transcribe_only_current_audio(self):
        raw=(pathlib.Path(__file__).parent/"fixtures"/"silence.webm").read_bytes()
        aid=str(uuid.uuid4())
        asset={"id":aid,"mime":"audio/webm","data":base64.b64encode(raw).decode()}
        n=self.create(blocks=[{"type":"audio","asset":aid,"label":"Voice note","duration":200}],assets=[asset])
        other=self.create()
        with patch.object(notes.transcription,"transcribe",return_value="Local transcript") as engine:
            self.assertEqual(notes.action("transcribe",{"id":n["id"],"asset":aid}),{"text":"Local transcript"})
            engine.assert_called_once_with(raw,ANY)
            self.assertEqual(notes.action("get",{"id":n["id"]}),n)
            with self.assertRaises(ValueError):notes.action("transcribe",{"id":other["id"],"asset":aid})
            notes.action("save",{**n,"blocks":[paragraph("Removed")],"assets":[]})
            with self.assertRaises(ValueError):notes.action("transcribe",{"id":n["id"],"asset":aid})
            engine.assert_called_once_with(raw,ANY)

    def audio(self):
        raw=(pathlib.Path(__file__).parent/"fixtures"/"silence.webm").read_bytes()
        aid=str(uuid.uuid4())
        return ({"type":"audio","asset":aid,"label":"Synthetic recording","duration":200},
                {"id":aid,"mime":"audio/webm","data":base64.b64encode(raw).decode()})
    def test_permanent_audio_deletion(self):
        audio,asset=self.audio();other,other_asset=self.audio()
        buf=io.BytesIO();Image.new("RGB",(32,32),"red").save(buf,"PNG")
        image={"type":"image","asset":str(uuid.uuid4()),"alt":"Picture","size":"full"}
        image_asset={"id":image["asset"],"mime":"image/png","data":base64.b64encode(buf.getvalue()).decode()}
        keep=[paragraph("Independent transcript"),other,image]
        n=self.create(blocks=[audio,*keep],assets=[asset,other_asset,image_asset])
        updated=notes.action("save",{**n,"title":"Updated"})
        copy=notes.action("duplicate",{"id":n["id"],"newid":str(uuid.uuid4())})
        old_backup=notes.action("backup",{})
        result=notes.action("delete_audio",{"id":n["id"],"asset":asset["id"]})
        self.assertEqual(result["previous"],updated["revision"])
        self.assertEqual(result["revision"],updated["revision"]+1)
        self.assertFalse(result["checkpoint_busy"])
        current=notes.action("get",{"id":n["id"]})
        self.assertEqual(current["blocks"],keep)
        self.assertCountEqual(current["assets"],[other_asset,image_asset])
        for rev in (1,2):
            history=notes.action("revision",{"id":n["id"],"revision":rev})
            self.assertEqual(history["blocks"],keep)
            self.assertCountEqual(history["assets"],[other_asset,image_asset])
        restored=notes.action("revision",{"id":n["id"],"revision":1,"current":current["revision"],"restore":True})
        self.assertEqual(restored["blocks"],keep)
        with self.assertRaises(ValueError):notes.action("save",updated)
        with self.assertRaisesRegex(ValueError,"permanently deleted"):notes.action("save",{**updated,"revision":restored["revision"]})
        with self.assertRaisesRegex(ValueError,"permanently deleted"):
            self.create(blocks=[audio],assets=[asset])
        renamed={**asset,"id":str(uuid.uuid4()),"source_asset":asset["id"]}
        with self.assertRaisesRegex(ValueError,"Source recording permanently deleted"):
            self.create(blocks=[{**audio,"asset":renamed["id"]}],assets=[renamed])
        self.assertEqual(notes.action("get",{"id":copy["id"]}),copy)
        self.assertEqual(notes.action("delete_audio",{"id":n["id"],"asset":asset["id"]})["revision"],restored["revision"])
        with notes.db() as c:
            self.assertEqual(c.execute("PRAGMA secure_delete").fetchone()[0],1)
            self.assertEqual(c.execute("PRAGMA integrity_check").fetchone()[0],"ok")
            self.assertIsNone(c.execute("PRAGMA foreign_key_check").fetchone())
            self.assertIsNone(c.execute("SELECT 1 FROM note_assets WHERE id=?",(asset["id"],)).fetchone())
            self.assertEqual(c.execute("SELECT COUNT(*) FROM deleted_audio").fetchone()[0],1)
        notes.action("restore_backup",{"confirm":True,"backup":old_backup})
        self.assertEqual(notes.action("get",{"id":n["id"]})["blocks"],keep)
        self.assertEqual(notes.action("get",{"id":copy["id"]})["assets"],copy["assets"])
    def test_delete_audio_history_only_and_unsaved(self):
        audio,asset=self.audio()
        n=self.create(blocks=[audio,paragraph("Keep")],assets=[asset])
        changed=notes.action("save",{**n,"blocks":[paragraph("Keep")],"assets":[]})
        notes.action("delete_audio",{"id":n["id"],"asset":asset["id"]})
        self.assertEqual(notes.action("revision",{"id":n["id"],"revision":1})["blocks"],[paragraph("Keep")])
        self.assertEqual(notes.action("get",{"id":n["id"]}),changed)
        audio,asset=self.audio();nid=str(uuid.uuid4())
        notes.action("delete_audio",{"id":nid,"asset":asset["id"]})
        with self.assertRaisesRegex(ValueError,"permanently deleted"):
            self.create(id=nid,blocks=[audio],assets=[asset])
        self.create(id=nid,blocks=[paragraph("Offline draft")])
    def test_delete_audio_concurrent_transcription(self):
        audio,asset=self.audio();n=self.create(blocks=[audio],assets=[asset])
        started=threading.Event();released=threading.Event()
        def engine(raw,cancel):
            started.set()
            self.assertTrue(cancel.wait(5))
            released.set()
            return "Late transcript"
        with patch.object(notes.transcription,"transcribe",side_effect=engine),ThreadPoolExecutor(1) as pool:
            future=pool.submit(notes.action,"transcribe",{"id":n["id"],"asset":asset["id"]})
            self.assertTrue(started.wait(5))
            notes.action("delete_audio",{"id":n["id"],"asset":asset["id"]})
            with self.assertRaisesRegex(ValueError,"permanently deleted"):future.result(5)
            self.assertTrue(released.is_set())
        self.assertFalse(notes.AUDIO_JOBS)
    def test_transcription_child_cancellation(self):
        cancel=threading.Event()
        with ThreadPoolExecutor(1) as pool:
            future=pool.submit(notes.transcription.run,[sys.executable,"-c","import time;time.sleep(60)"],10,self.temp.name,cancel)
            time.sleep(0.3);cancel.set()
            with self.assertRaisesRegex(ValueError,"permanently deleted"):future.result(3)
    def test_delete_audio_concurrent_save(self):
        audio,asset=self.audio();n=self.create(blocks=[audio,paragraph("Keep")],assets=[asset])
        start=threading.Barrier(2)
        def save():
            start.wait()
            try:notes.action("save",{**n,"title":"Concurrent edit"})
            except ValueError:pass
        def delete():
            start.wait();notes.action("delete_audio",{"id":n["id"],"asset":asset["id"]})
        with ThreadPoolExecutor(2) as pool:
            a=pool.submit(save);b=pool.submit(delete);a.result(15);b.result(15)
        current=notes.action("get",{"id":n["id"]})
        self.assertEqual(current["blocks"],[paragraph("Keep")])
        self.assertEqual(current["assets"],[])
        for r in notes.action("history",{"id":n["id"]})["revisions"]:
            self.assertEqual(notes.action("revision",{"id":n["id"],"revision":r["revision"]})["assets"],[])
    def test_delete_audio_does_not_delete_other_assets(self):
        audio,asset=self.audio();n=self.create(blocks=[audio],assets=[asset]);other=self.create()
        with self.assertRaises(ValueError):notes.action("delete_audio",{"id":other["id"],"asset":asset["id"]})
        self.assertEqual(notes.action("get",{"id":n["id"]})["assets"],[asset])
        self.assertEqual(notes.action("deleted_audio",{}),{"deleted":[]})
    def test_subpages_and_backlinks(self):
        child=self.create(title="Child")
        parent=self.create(title="Parent",blocks=[{"type":"page","id":child["id"],"text":"Child"}])
        source=self.create(title="Reference",blocks=[{"type":"link","id":child["id"],"text":"Child"}])
        self.assertEqual(notes.action("relations",{"id":parent["id"]})["children"],[{"id":child["id"],"title":"Child"}])
        rel=notes.action("relations",{"id":child["id"]})
        self.assertEqual(rel["parents"],[{"id":parent["id"],"title":"Parent"}])
        self.assertEqual(rel["backlinks"],[{"id":source["id"],"title":"Reference"}])
        notes.action("delete",{"id":parent["id"]})
        self.assertEqual(notes.action("relations",{"id":child["id"]})["parents"],[])
        self.assertEqual(notes.action("get",{"id":child["id"]})["title"],"Child")
    def test_native_blocks(self):
        blocks=[{"type":"h1","runs":[{"text":"Heading","marks":["bold"]}]},{"type":"toggle","runs":[{"text":"Toggle","marks":[]}],"content":"Details"},{"type":"table","rows":[["A","B"],["1","2"]]},{"type":"task","runs":[{"text":"Done","marks":[]}],"checked":True},{"type":"video","url":"https://example.org/video.mp4","label":"Video"}]
        n=self.create(blocks=blocks)
        self.assertEqual(n["blocks"],blocks)
        self.assertNotIn("body",n)
        self.assertEqual(notes.action("list",{"q":"Details"})["total"],1)
        with self.assertRaises(ValueError):notes.action("save",{**n,"blocks":[{"type":"image","url":"javascript:alert(1)"}]})
        notes.action("template",{"name":"Test template","title":"Template","blocks":blocks})
        self.assertEqual(notes.action("templates",{})["templates"][0]["blocks"],blocks)
    def test_folders(self):
        notes.action("folder",{"operation":"add","name":"Work"})
        f=notes.state()["folders"][0]
        n=self.create(folder=f["id"])
        self.assertEqual(notes.action("list",{"folder":f["id"]})["total"],1)
        notes.action("folder",{"operation":"rename","id":f["id"],"name":"Projects"})
        self.assertEqual(notes.state()["folders"][0]["name"],"Projects")
        notes.action("folder",{"operation":"delete","id":f["id"]})
        self.assertIsNone(notes.action("get",{"id":n["id"]})["folder"])
    def test_pin_delete_and_backup(self):
        n=self.create();m=self.create(title="Other")
        notes.action("pin",{"id":n["id"],"pinned":True})
        self.assertEqual(notes.action("list",{})["notes"][0]["id"],n["id"])
        self.assertEqual(len(notes.action("backup",{})["tables"]["notes"]),2)
        notes.action("delete",{"id":n["id"]})
        self.assertEqual(notes.state()["active"],1)
        self.assertNotIn("trash",notes.state())
        with self.assertRaises(ValueError):notes.action("get",{"id":n["id"]})
        with self.assertRaises(ValueError):notes.action("restore",{"id":n["id"]})
        self.assertEqual(notes.action("delete",{"id":n["id"]}),{"ok":True})
        self.assertEqual(len(notes.action("backup",{})["tables"]["notes"]),1)
    def test_delete_cascades(self):
        buf=io.BytesIO()
        Image.new("RGB",(32,32),"red").save(buf,"PNG")
        aid=str(uuid.uuid4())
        a={"id":aid,"mime":"image/png","data":base64.b64encode(buf.getvalue()).decode()}
        n=self.create(blocks=[{"type":"image","asset":aid,"alt":"Picture","size":"full"},paragraph("unique phrase")],assets=[a],tags=["Test"])
        notes.action("save",{**n,"title":"Revised"})
        notes.action("delete",{"id":n["id"]})
        with notes.db() as c:
            for table in ("notes","note_tags","note_history","note_assets","notes_fts"):
                self.assertEqual(c.execute("SELECT COUNT(*) FROM "+table).fetchone()[0],0)
        self.assertEqual(notes.action("list",{"q":"unique"})["total"],0)

if __name__=="__main__":unittest.main()
