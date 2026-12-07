"""Read-only foreground navigation memory benchmark. Start mnml at its launcher on an unlocked test device before running. Requires adb; does not open private notes or articles."""
import subprocess,time,re,xml.etree.ElementTree as ET,json,argparse
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("serial",nargs="?")
parser.add_argument("cycles",nargs="?",type=int,default=5)
parser.add_argument("--pilot",action="store_true",help="Require isolated synthetic runtimepilot package")
parser.add_argument("--idle",action="store_true",help="Sample 23, 30 and 60 seconds after final return; never kill")
parser.add_argument("--idle-at",nargs="+",type=int,default=[],help="Additional idle sample times in seconds")
parser.add_argument("--reopen",action="store_true",help="Verify Device opens again after the final idle sample")
parser.add_argument("--require-retired",action="store_true",help="Require runtime absent at 30/60s and verify Device reopening")
args=parser.parse_args()
if args.require_retired and not (args.pilot and args.idle):parser.error("--require-retired needs --pilot --idle")
SERIAL=args.serial
PKG="local.pea.preview.runtimepilot" if args.pilot else "app.mnml"
def adb(*args):return subprocess.check_output(["adb",*(["-s",SERIAL] if SERIAL else []),*args],text=True,timeout=12)
def tree():
    adb("shell","uiautomator","dump","/data/local/tmp/mnml-profile.xml")
    try:return ET.fromstring(adb("exec-out","cat","/data/local/tmp/mnml-profile.xml"))
    finally:adb("shell","rm","-f","/data/local/tmp/mnml-profile.xml")
def launcher():
    root=tree()
    nav=next((n for n in root.iter("node") if n.get("class")=="com.google.android.material.navigation.NavigationView"),None)
    if any(n.get("resource-id")=="launcher" and n.get("package")==PKG for n in root.iter("node")) and nav is not None:
        rows=list(nav)
    else:
        labels=[("Device",),("Tools","Strumenti"),("RSS",),("Planner","Notes","Note"),("Media",),("Codes","Codici"),("NFC",),("Games","Giochi")]
        rows=[]
        for names in labels:
            row=next((n for n in root.iter("node") if n.get("package")==PKG and n.get("clickable")=="true" and n.get("content-desc") in names),None)
            assert row is not None,"Launcher not visible; stop without touching other UI"
            rows.append(row)
    assert len(rows)==8,len(rows)
    def center(n):
        a,b,c,d=map(int,re.findall(r"\d+",n.get("bounds")))
        return str((a+c)//2),str((b+d)//2)
    return [center(n) for n in rows]
def sample(name):
    lines=adb("shell","ps","-A","-o","PID,NAME")
    procs=[(x.split()[0],x.split()[1]) for x in lines.splitlines()[1:] if len(x.split())==2 and (x.split()[1]==PKG or x.split()[1].startswith(PKG+":"))]
    metrics={}
    app_details={}
    for pid,proc in procs:
        mem=adb("shell","dumpsys","meminfo",pid)
        m=re.search(r"TOTAL PSS:\s*(\d+)",mem)
        if m:metrics["app" if proc==PKG else "runtime" if proc==PKG+":runtime" else proc+"-"+pid]=int(m[1])
        if proc==PKG:
            for label in ("Java Heap","Native Heap","Graphics","WebViews"):
                pattern=rf"^\s*{label}:\s*(\d+)" if label!="WebViews" else r"WebViews:\s*(\d+)"
                match=re.search(pattern,mem,re.MULTILINE)
                if match:app_details[label]=int(match[1])
    assert "app" in metrics,"Foreground process missing"
    print(json.dumps({"step":name,"kib":metrics,"total_kib":sum(metrics.values()),"total_mib":sum(metrics.values())/1024,"app_details":app_details}),flush=True)
    return metrics
rows=launcher()
sample("initial")
# Only open catalog/idle views. No access to note/article contents,
# no sensors, recordings, imports, writes, scan or emulation actions.
cycles=args.cycles
assert cycles>0
for cycle in range(1,cycles+1):
    for index,name in [(0,"device"),(1,"tools"),(4,"media"),(5,"codes"),(6,"nfc"),(7,"games")]:
        adb("shell","input","tap",*rows[index])
        time.sleep(3.0 if cycle==1 and index==0 else 1.0)
        sample(f"{cycle}-{name}")
        adb("shell","input","keyevent","KEYCODE_BACK")
        returned=time.monotonic()
        time.sleep(.8)
        rows=launcher()
    rows=launcher()
    time.sleep(2)
    sample(f"settled-{cycle}")
if args.idle or args.idle_at:
    for seconds in sorted(set(args.idle_at+([23,30,60] if args.idle else []))):
        time.sleep(max(0,returned+seconds-time.monotonic()))
        metrics=sample(f"idle-{seconds}s")
        if args.require_retired and seconds>=30:
            assert "runtime" not in metrics,"Backend retained past retirement window"
if args.require_retired or args.reopen:
    rows=launcher()
    adb("shell","input","tap",*rows[0])
    deadline=time.monotonic()+25
    while time.monotonic()<deadline:
        ns=[n for n in tree().iter("node") if n.get("package")==PKG]
        if any(n.get("resource-id")=="device-model" for n in ns) and any(n.get("resource-id")=="overview-details" and len(list(n))>=3 for n in ns):break
        time.sleep(.5)
    else:raise AssertionError("Device did not recover after runtime retirement")
    reopened=sample("device-reopened")
    if args.require_retired:assert "runtime" in reopened,"No replacement backend"
    adb("shell","input","keyevent","KEYCODE_BACK")
    launcher()
    print("PASS: Device reopened with live readings",flush=True)
print(f"PASS: {cycles*6} safe foreground page visits and returns",flush=True)
