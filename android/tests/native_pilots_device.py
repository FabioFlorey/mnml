"""Diagnostic profile APK: read-only native SQLite and isolated Python worker checks."""
import subprocess,time,xml.etree.ElementTree as ET,re,json,sys
SERIAL=sys.argv[1] if len(sys.argv)>1 else None
PKG="local.pea.preview.profile"
def adb(*args):return subprocess.check_output(["adb",*(["-s",SERIAL] if SERIAL else []),*args],text=True,timeout=20)
def nodes():
    adb("shell","uiautomator","dump","/data/local/tmp/mnml-pilot.xml")
    try:
        tree=ET.fromstring(adb("exec-out","cat","/data/local/tmp/mnml-pilot.xml"))
        return [n for n in tree.iter("node") if n.get("package")==PKG]
    finally:adb("shell","rm","-f","/data/local/tmp/mnml-pilot.xml")
def wait_label(label,timeout=20):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        ns=nodes()
        n=next((x for x in ns if x.get("text","").casefold()==label.casefold()),None)
        if n is not None:return n
        failed=next((x.get("text") for x in ns if x.get("text","").startswith(("Native SQLite contract FAIL","Python worker failed","Worker disconnected"))),None)
        if failed:raise AssertionError(failed)
        time.sleep(1)
    raise AssertionError(label+" not visible")
def start(mode):
    adb("shell","am","force-stop",PKG)
    adb("shell","am","start","-W","-n",PKG+"/local.pea.preview.ProfileShellActivity","--es","mode",mode)
def snapshot():
    p={}
    for l in adb("shell","ps","-A","-o","PID,NAME").splitlines()[1:]:
        a=l.split()
        if len(a)==2 and (a[1]==PKG or a[1].startswith(PKG+":")):
            m=re.search(r"TOTAL PSS:\s*(\d+)",adb("shell","dumpsys","meminfo",a[0]))
            if m:p[a[1]]=round(int(m[1])/1024,2)
    return p
try:
    start("native-db")
    wait_label("Native SQLite contract PASS")
    print("PASS: actual Android SQLite metadata matches Python-generated note, tags, transcript and attachment size",flush=True)
    print("native-db",json.dumps(snapshot()),flush=True)
    start("worker")
    wait_label("Python worker ready",45)
    p=snapshot();print("worker active",json.dumps(p),flush=True)
    assert PKG+":python_worker" in p
    node=wait_label("Release worker")
    a,b,c,d=map(int,re.findall(r"\d+",node.get("bounds")))
    adb("shell","input","tap",str((a+c)//2),str((b+d)//2))
    wait_label("Worker released")
    for _ in range(10):
        time.sleep(1)
        p=snapshot()
        if PKG+":python_worker" not in p:break
    assert PKG in p and PKG+":python_worker" not in p,p
    print("PASS: isolated Python worker process reclaimed, native UI retained",json.dumps(p),flush=True)
finally:
    adb("shell","am","force-stop",PKG)
    adb("shell","am","start","-n","app.mnml/local.pea.preview.MainActivity")
