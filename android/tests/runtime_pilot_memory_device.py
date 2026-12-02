"""Profile the synthetic runtime pilot, including every related process."""
import subprocess,time,re,json,xml.etree.ElementTree as ET,sys
PKG="local.pea.preview.runtimepilot"
serial=sys.argv[1] if len(sys.argv)>1 else None
def adb(*args):return subprocess.check_output(["adb",*(["-s",serial] if serial else []),*args],text=True,timeout=20)
def nodes():
    adb("shell","uiautomator","dump","/data/local/tmp/mnml-runtime-profile.xml")
    try:
        tree=ET.fromstring(adb("exec-out","cat","/data/local/tmp/mnml-runtime-profile.xml"))
        return [n for n in tree.iter("node") if n.get("package")==PKG]
    finally:adb("shell","rm","-f","/data/local/tmp/mnml-runtime-profile.xml")
def wait_for(predicate,label,seconds=25):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:result=predicate()
        except (subprocess.CalledProcessError,ET.ParseError):result=None
        if result:return result
        time.sleep(.5)
    raise AssertionError(label)
def home():
    ns=nodes()
    labels={"Device","Tools","RSS","Notes","Media Studio","Codes","NFC","Games"}
    rows=[n for n in ns if n.get("clickable")=="true" and n.get("content-desc") in labels]
    if len(rows)==8 and not any(n.get("class")=="android.webkit.WebView" for n in ns):return rows
def click_device():
    row=next(n for n in wait_for(home,"Native launcher") if n.get("content-desc")=="Device")
    a,b,c,d=map(int,re.findall(r"\d+",row.get("bounds")))
    adb("shell","input","tap",str((a+c)//2),str((b+d)//2))
    wait_for(lambda:any(n.get("resource-id")=="device-model" for n in nodes()),"Device page")
    # Verify a successful local data refresh, without recording metric values.
    wait_for(lambda:any(n.get("resource-id")=="overview-details" and len(list(n))>=3 for n in nodes()),"Device data populated")
def sample(label):
    p={}
    for line in adb("shell","ps","-A","-o","PID,NAME").splitlines()[1:]:
        a=line.split()
        if len(a)!=2 or not (a[1]==PKG or a[1].startswith(PKG+":")):continue
        info=adb("shell","dumpsys","meminfo",a[0])
        m=re.search(r"TOTAL PSS:\s*(\d+)",info)
        if m:p[a[1]]={"pid":int(a[0]),"kib":int(m[1])}
    assert p
    print(json.dumps({"step":label,"processes":p,"total_mib":sum(v["kib"] for v in p.values())/1024}),flush=True)
    return p
wait_for(home,"Start only on pilot's native launcher")
adb("shell","am","force-stop",PKG)
adb("shell","am","start","-W","-n",PKG+"/local.pea.preview.MainActivity")
wait_for(home,"Cold native launcher")
time.sleep(2)
sample("cold")
click_device()
time.sleep(2)
active=sample("active-device")
assert PKG+":runtime" in active
adb("shell","input","keyevent","KEYCODE_BACK")
wait_for(home,"Home after Device")
sample("warm-home")
time.sleep(24)
idle=sample("idle-home")
# Android's am kill only kills processes deemed safe to kill. Do this
# exclusively to the synthetic test package, while its main UI is visible.
adb("shell","am","kill",PKG)
time.sleep(3)
pressure=sample("after-os-reclaim-request")
assert pressure[PKG]["pid"]==idle[PKG]["pid"],"Foreground UI did not survive"
worker_reclaimed=PKG+":runtime" not in pressure
print("worker_reclaimed",worker_reclaimed,flush=True)
click_device()
time.sleep(2)
reopened=sample("device-reopened")
if worker_reclaimed:
    assert reopened[PKG+":runtime"]["pid"]!=active[PKG+":runtime"]["pid"],"Backend did not restart"
print("PASS: native UI survives cached-process reclamation request; Device restarts and reads actual data",flush=True)
adb("shell","input","keyevent","KEYCODE_BACK")
wait_for(home,"Final native launcher")
