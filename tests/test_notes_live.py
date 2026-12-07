"""Live protocol, cancellation and ownership tests using a synthetic worker."""
import base64
import pathlib
import secrets
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from apps.planner import live, transcription

WORKER = """
import sys,struct,time
while True:
    h=sys.stdin.buffer.read(4)
    if not h:break
    n=struct.unpack('<I',h)[0]
    final=bool(n & (1<<31))
    n &= 0x7fffffff
    b=sys.stdin.buffer.read(n)
    if b.startswith(b'zz'):time.sleep(30)
    text=b' final tail' if final else b'Fixture speech' if any(b) else b''
    sys.stdout.buffer.write(struct.pack('<I',len(text))+text)
    sys.stdout.buffer.flush()
"""
class LiveTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.token=secrets.token_hex(16)
        p=pathlib.Path(self.temp.name)
        model=p/"model";vad=p/"vad"
        model.touch();vad.touch()
        from subprocess import Popen
        def spawn(args,**kw):
            return Popen([sys.executable,"-u","-c",WORKER],**kw)
        self.active=patch.object(live,"foreground",return_value=True)
        self.foreground=self.active.start()
        self.addCleanup(self.active.stop)
        for obj,name,value in [(transcription,"model_paths",(model,vad)),(transcription,"executable",sys.executable)]:
            p=patch.object(obj,name,return_value=value);p.start();self.addCleanup(p.stop)
        p=patch.object(live.subprocess,"Popen",side_effect=spawn);p.start();self.addCleanup(p.stop)
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(live.cancel,self.token)
    def push(self,raw):
        return live.push(self.token,base64.b64encode(raw).decode())
    def test_persistent_session_and_bounds(self):
        live.start(self.token)
        s=live.lookup(self.token);pid=s.process.pid
        self.assertEqual(self.push(b"\0"*32000),{"text":""})
        self.assertEqual(self.push(b"\x01\0"*16000),{"text":"Fixture speech"})
        self.assertEqual(live.lookup(self.token).process.pid,pid)
        with self.assertRaises(ValueError):live.start("b"*32)
        with self.assertRaises(ValueError):live.lookup("b"*32)
        with self.assertRaises(ValueError):self.push(b"1")
        self.assertEqual(live.action("live_finish",{"token":self.token}),{"text":" final tail"})
        self.assertIsNotNone(s.process.poll())
        self.assertFalse(transcription.LOCK.locked())
    def test_finish_flushes_and_releases_worker(self):
        live.start(self.token)
        s=live.lookup(self.token)
        self.assertEqual(self.push(b"\x01\0"*16000),{"text":"Fixture speech"})
        self.assertEqual(live.action("live_finish",{"token":self.token}),{"text":" final tail"})
        self.assertIsNotNone(s.process.poll())
        self.assertFalse(transcription.LOCK.locked())
        with self.assertRaises(ValueError):live.lookup(self.token)
    def test_cancel_before_start(self):
        live.cancel(self.token)
        with self.assertRaisesRegex(ValueError,"cancelled"):live.start(self.token)
        self.assertFalse(transcription.LOCK.locked())
    def test_cancel_during_model_extraction(self):
        entered=threading.Event();proceed=threading.Event();errors=[]
        models=transcription.model_paths()
        def extract():
            entered.set();proceed.wait(3);return models
        def start():
            try:live.start(self.token)
            except ValueError as e:errors.append(str(e))
        with patch.object(transcription,"model_paths",side_effect=extract):
            t=threading.Thread(target=start);t.start()
            try:
                self.assertTrue(entered.wait(2));live.cancel(self.token)
            finally:proceed.set();t.join(3)
        self.assertFalse(t.is_alive());self.assertEqual(errors,["Live transcription cancelled"])
        self.assertFalse(transcription.LOCK.locked())
    def test_new_foreground_epoch_cancels_worker(self):
        self.foreground.return_value=1;live.start(self.token);s=live.lookup(self.token)
        self.foreground.return_value=2
        self.assertTrue(s.done.wait(3))
        self.assertIsNotNone(s.process.poll());self.assertFalse(transcription.LOCK.locked())
    def test_background_cancels_blocked_worker(self):
        live.start(self.token)
        s=live.lookup(self.token);errors=[]
        def run():
            try:self.push(b"zz"*16000)
            except ValueError as e:errors.append(str(e))
        t=threading.Thread(target=run);t.start()
        time.sleep(.15);self.foreground.return_value=False
        t.join(3)
        self.assertFalse(t.is_alive())
        self.assertTrue(errors)
        deadline=time.monotonic()+3
        while transcription.LOCK.locked() and time.monotonic()<deadline:time.sleep(.02)
        self.assertFalse(transcription.LOCK.locked())
        self.assertIsNotNone(s.process.poll())
        with self.assertRaises(ValueError):live.start(self.token)
