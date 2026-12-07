"""Portable snapshots, size boundaries, and transaction rollback with synthetic data."""
import base64
import json
import pathlib
import tempfile
import unittest
import uuid
from unittest.mock import patch

from apps.planner import backend as notes, features
from apps.rss import backend as rss, advanced
from shared import backup


class BackupFiles(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for module, name in ((notes, "notes"), (rss, "rss")):
            override = patch.object(module, "DB", pathlib.Path(folder.name) / (name + ".db"))
            override.start()
            self.addCleanup(override.stop)

    def test_http_backup_framing(self):
        import io
        from email.message import Message
        from unittest.mock import Mock
        from server import Handler
        def request(app,restore,headers,raw=b""):
            handler=object.__new__(Handler)
            handler.headers=Message()
            for key,value in headers:handler.headers[key]=value
            handler.headers["Content-Type"]="application/json"
            handler.headers["X-Confirm-Restore"]="1"
            handler.connection=Mock()
            handler.rfile=io.BytesIO(raw)
            handler.app_allowed=Mock(return_value=True)
            handler.reply=Mock(side_effect=lambda status,*args: status)
            return handler.backup_file(app,restore)
        for app in ("Planner","RSS"):
            with self.subTest(app=app):
                for invalid in (
                    [("Content-Length","0"),("Content-Length","7")],
                    [("Content-Length","0"),("Content-Length","0")],
                    [("Content-Length","0"),("Transfer-Encoding","chunked")],
                    [("Content-Length","0"),("Transfer-Encoding","")],
                    [("Content-Length","+0")],
                ):
                    self.assertEqual(request(app,False,invalid),400,invalid)
                self.assertEqual(request(app,False,[]),200)
                self.assertEqual(request(app,False,[("Content-Length","0")]),200)
                with tempfile.TemporaryFile() as f:
                    if app=="Planner":
                        with notes.db() as c:features.backup(c,f)
                    else:
                        with rss.db() as c:advanced.export_backup(c,f)
                    f.seek(0);raw=f.read()
                length=("Content-Length",str(len(raw)))
                self.assertEqual(request(app,True,[length],raw),200)
                self.assertEqual(request(app,True,[length,("Content-Length","0")],raw),400)
                self.assertEqual(request(app,True,[length,("Transfer-Encoding","chunked")],raw),400)
                self.assertEqual(request(app,True,[length],raw[:-1]),400)

    def test_notes_snapshot_survives_concurrent_delete(self):
        nid, aid = str(uuid.uuid4()), str(uuid.uuid4())
        raw = (pathlib.Path(__file__).parent / "fixtures/silence.webm").read_bytes()
        note = notes.action("save", {"id":nid,"title":"Voice","blocks":[{"type":"audio","asset":aid,"label":"Fixture","duration":200}],
                                     "assets":[{"id":aid,"mime":"audio/webm","data":base64.b64encode(raw).decode()}]})
        with tempfile.TemporaryFile() as file, notes.db() as c:
            def delete(sql):
                if sql == "SELECT * FROM note_tags":
                    c.set_trace_callback(None)
                    notes.action("delete", {"id":nid})
            c.set_trace_callback(delete)
            features.backup(c, file)
            file.seek(0)
            saved = json.load(file)["tables"]
            self.assertEqual(saved["notes"][0]["blocks"], note["blocks"])
            self.assertEqual(saved["note_assets"][0]["data"], note["assets"][0]["data"])

    def test_rss_snapshot_survives_concurrent_refresh(self):
        url = "https://example.org/feed"
        fid = rss.save_feed({"url":url})["id"]
        raw = b"<rss><channel><title>Feed</title><item><guid>1</guid><title>Fixture</title></item></channel></rss>"
        with tempfile.TemporaryFile() as file, rss.db() as c:
            def refresh(sql):
                if sql == "SELECT * FROM reader_preferences":
                    c.set_trace_callback(None)
                    with patch.object(rss,"fetch",return_value=(raw,url,{"url":url,"etag":"","modified":""})):
                        rss.refresh({"id":fid})
            c.set_trace_callback(refresh)
            advanced.export_backup(c, file)
            with backup.read(file, advanced.BACKUP_FORMAT, advanced.TABLES) as data:
                self.assertEqual(len(data["tables"]["items"]),0)
                self.assertEqual(len(data["tables"]["reader_content"]),0)
                self.assertEqual(rss.action("restore",data)["articles"],0)

    def test_exact_file_limit_round_trip_for_both_apps(self):
        note = notes.action("save",{"id":str(uuid.uuid4()),"title":"Ünicode","blocks":[]})
        rss.save_feed({"url":"https://example.org/rss"})
        for module, export, fmt, tables, is_notes in (
            (notes,features.backup,features.BACKUP_FORMAT,features.BACKUP_TABLES,True),
            (rss,advanced.export_backup,advanced.BACKUP_FORMAT,advanced.TABLES,False)
        ):
            with self.subTest(fmt=fmt), tempfile.TemporaryFile() as file:
                with module.db() as c:export(c,file)
                size=file.tell()
                with patch.object(backup,"MAX_BYTES",size):
                    file.seek(0)
                    with module.db() as c:export(c,file)
                    with backup.read(file,fmt,tables,is_notes,optional_tables=features.OPTIONAL_TABLES if is_notes else ()) as data:
                        if is_notes:
                            notes.action("restore_backup",{"confirm":True,"backup":data})
                            self.assertEqual(notes.action("get",{"id":note["id"]})["title"],"Ünicode")
                        else:self.assertEqual(rss.action("restore",data)["feeds"],1)
                with patch.object(backup,"MAX_BYTES",size-1):
                    with self.assertRaises(ValueError),backup.read(file,fmt,tables,is_notes,optional_tables=features.OPTIONAL_TABLES if is_notes else ()):pass
                    file.seek(0)
                    with self.assertRaises(ValueError),module.db() as c:export(c,file)

    def test_pretty_printed_legacy_json_and_failed_restore(self):
        nid=str(uuid.uuid4())
        notes.action("save",{"id":nid,"title":"Keep me","blocks":[]})
        data=notes.action("backup",{})
        data["tables"]["notes"][0]["title"]="Changed"
        data["tables"]["note_tags"]=[{"wrong":"columns"}]
        with tempfile.TemporaryFile() as file:
            file.write(json.dumps(data,ensure_ascii=True,indent=2).encode())
            with backup.read(file,features.BACKUP_FORMAT,features.BACKUP_TABLES,True,optional_tables=features.OPTIONAL_TABLES) as content:
                with self.assertRaises(ValueError):
                    notes.action("restore_backup",{"confirm":True,"backup":content})
        self.assertEqual(notes.action("get",{"id":nid})["title"],"Keep me")
