"""Long audio storage, compatibility and unbounded-duration recognition."""
import io
import pathlib
import tempfile
import unittest
import uuid
from unittest.mock import patch
from apps.planner import backend as notes, transcription, live
from shared import backup

class LongNotes(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        old=notes.DB
        notes.DB=pathlib.Path(self.temp.name)/"notes.sqlite3"
        self.addCleanup(setattr,notes,"DB",old)
        self.fixture=(pathlib.Path(__file__).parent/"fixtures/silence.webm").read_bytes()
    def test_long_upload_backup_copy_and_delete(self):
        aid,nid=str(uuid.uuid4()),str(uuid.uuid4())
        # Synthetic container header plus padding, exercising storage, not codec.
        data=self.fixture+b"\0"*(9*1024*1024)
        note={"id":nid,"revision":0,"title":"Lesson","blocks":[{"type":"audio","asset":aid,"duration":2*60*60*1000}],"assets":[]}
        result=notes.save_recording(note,aid,io.BytesIO(data))
        self.assertEqual(result["assets"],[{"id":aid,"mime":"audio/webm","stream":True,"size":len(data)}])
        with notes.db() as c:
            self.assertEqual(c.execute("SELECT length(data) FROM note_assets").fetchone()[0],0)
            self.assertEqual(notes.features.audio_size(c,aid),len(data))
            self.assertGreater(c.execute("SELECT COUNT(*) FROM note_audio_chunks").fetchone()[0],8)
        updated=notes.action("save",{**result,"title":"Lesson edited"})
        self.assertEqual(updated["assets"],result["assets"])
        clone=notes.action("duplicate",{"id":nid,"newid":str(uuid.uuid4())})
        self.assertEqual(clone["assets"][0]["size"],len(data))
        self.assertNotEqual(clone["assets"][0]["id"],aid)
        with tempfile.TemporaryFile() as f:
            with notes.db() as c:notes.features.backup(c,f)
            with backup.read(f,notes.features.BACKUP_FORMAT,notes.features.BACKUP_TABLES,reminders=True,optional_tables=notes.features.OPTIONAL_TABLES) as d:
                notes.action("restore_backup",{"confirm":True,"backup":d})
            self.assertEqual(notes.action("get",{"id":nid})["assets"],result["assets"])
            notes.action("delete_audio",{"id":nid,"asset":aid})
            with backup.read(f,notes.features.BACKUP_FORMAT,notes.features.BACKUP_TABLES,reminders=True,optional_tables=notes.features.OPTIONAL_TABLES) as d:
                notes.action("restore_backup",{"confirm":True,"backup":d})
        with notes.db() as c:
            self.assertFalse(c.execute("SELECT 1 FROM note_audio_chunks WHERE asset_id=?",(aid,)).fetchone())
            self.assertFalse(c.execute("SELECT 1 FROM note_assets WHERE id=?",(aid,)).fetchone())
        self.assertEqual(notes.action("get",{"id":nid})["blocks"],[])
    def test_atomic_upload_failure(self):
        aid,nid=str(uuid.uuid4()),str(uuid.uuid4())
        note={"id":nid,"revision":0,"title":"Lesson","blocks":[{"type":"audio","asset":aid,"duration":7200000}]}
        with self.assertRaises(ValueError):notes.save_recording(note,aid,io.BytesIO(b"not audio"))
        self.assertEqual(notes.state()["active"],0)
        with notes.db() as c:self.assertEqual(c.execute("SELECT COUNT(*) FROM note_audio_chunks").fetchone()[0],0)
    def test_two_hour_worker_has_no_total_cutoff(self):
        # 900 eight-second frames, never retained as a large audio buffer.
        pcm=bytes(transcription.BATCH_FRAME)
        frames=(pcm for _ in range(900))
        final=[]
        worker=object()
        def exchange(proc,raw,last,check):
            self.assertIs(proc,worker);self.assertEqual(len(raw),transcription.BATCH_FRAME)
            check();final.append(last)
            return " lesson" if last else ""
        with patch.object(transcription,"start_worker",return_value=worker) as start,patch.object(transcription,"exchange",side_effect=exchange),patch.object(transcription,"stop_worker") as stop:
            self.assertEqual(transcription.transcribe_frames(frames,"exe","model","vad",lambda:None),"lesson")
            start.assert_called_once();stop.assert_called_once_with(worker)
        self.assertEqual(len(final),900);self.assertEqual(sum(final),1);self.assertTrue(final[-1])
    def test_streamed_audio_uses_disk_source(self):
        aid,nid=str(uuid.uuid4()),str(uuid.uuid4())
        note={"id":nid,"revision":0,"title":"Lesson","blocks":[{"type":"audio","asset":aid,"duration":7200000}]}
        notes.save_recording(note,aid,io.BytesIO(self.fixture))
        source=[]
        def engine(path,cancel,check):
            self.assertIsInstance(path,pathlib.Path)
            self.assertEqual(path.read_bytes(),self.fixture)
            source.append(path)
            return "Lesson transcript"
        with patch.object(transcription,"transcribe",side_effect=engine):
            self.assertEqual(notes.action("transcribe",{"id":nid,"asset":aid}),{"text":"Lesson transcript"})
        self.assertFalse(source[0].exists())

if __name__=="__main__":unittest.main()
