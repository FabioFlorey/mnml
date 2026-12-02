"""Linux exec trampoline and parent-death regressions; no Android data."""
import fcntl
import os
from pathlib import Path
import select
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

ROOT=Path(__file__).resolve().parents[1]
PARENT=r"""
from shared import native
import os, subprocess, threading, time
out=[]
def request():
    out.append(native.popen(["ffmpeg"],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE))
t=threading.Thread(target=request)
t.start();t.join()
p=out[0]
if p.stdout.readline()!=b"ready\n":raise RuntimeError("guarded worker failed")
time.sleep(.15)
assert p.poll() is None,"worker died when request thread returned"
print(p.pid,flush=True)
# Remain alive until the test simulates abrupt backend death.
time.sleep(60)
"""

@unittest.skipUnless(sys.platform.startswith("linux") and shutil.which("cc"),"Linux C compiler required")
class NativeGuardTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory=Path(self.temp.name)
        self.guard=self.directory/"libpea_guard.so"
        self.worker=self.directory/"libpea_ffmpeg.so"
        self.lock=self.directory/"workers.lock"
        self.lock.touch(mode=0o600)
        subprocess.run(["cc","-D_GNU_SOURCE","-std=c11","-Wall","-Wextra","-Werror",str(ROOT/"android/native-src/worker_guard.c"),"-o",str(self.guard)],check=True)
        source=self.directory/"fixture.c"
        source.write_text('#include <unistd.h>\nint main(void){if(write(1,"ready\\n",6)!=6)return 1;for(;;)pause();}\n')
        subprocess.run(["cc",str(source),"-o",str(self.worker)],check=True)
    def test_guard_lifetime_and_scratch_lock(self):
        env={**os.environ,"PEA_NATIVE_DIR":str(self.directory),"PEA_NATIVE_GUARD_LOCK":str(self.lock)}
        parent=subprocess.Popen([sys.executable,"-c",PARENT],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        child=None
        try:
            self.assertTrue(select.select([parent.stdout],[],[],10)[0],"worker readiness timeout")
            line=parent.stdout.readline().strip()
            self.assertTrue(line.isdigit(),"guarded worker did not report PID")
            child=int(line)
            self.assertEqual(os.readlink(f"/proc/{child}/exe"),str(self.worker))
            with self.lock.open("rb+") as f:
                with self.assertRaises(BlockingIOError):fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
                parent.kill();parent.wait(timeout=5)
                until=time.monotonic()+5
                while True:
                    try:
                        fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
                        break
                    except BlockingIOError:
                        if time.monotonic()>=until:self.fail("orphaned worker retained scratch lock")
                        time.sleep(.025)
                stat=Path(f"/proc/{child}/stat")
                # A reparented zombie can exist until init reaps it; no code runs.
                # Linux may reap the process between opening and reading stat.
                try:self.assertEqual(stat.read_text().rsplit(")",1)[1].split()[0],"Z")
                except (FileNotFoundError,ProcessLookupError):pass
        finally:
            if parent.poll() is None:parent.kill();parent.wait(timeout=5)
            if child is not None:
                # The guarded child should be gone. Avoid killing a reused PID.
                try:
                    if os.readlink(f"/proc/{child}/exe")==str(self.worker):os.kill(child,signal.SIGKILL)
                except (FileNotFoundError,ProcessLookupError):pass
            parent.stdout.close();parent.stderr.close()
    def test_wrong_parent_fails_before_exec(self):
        result=subprocess.run([str(self.guard),"1",str(self.lock),str(self.worker)],capture_output=True,timeout=3)
        self.assertEqual(result.returncode,125)
        self.assertEqual(result.stdout,b"")

if __name__=="__main__":unittest.main()
