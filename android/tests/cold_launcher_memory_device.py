"""Three cold-start PSS samples of the installed native launcher; start on its idle screen. Does not read private content."""
import subprocess,time,re,json,statistics,sys,xml.etree.ElementTree as ET
SERIAL=sys.argv[1] if len(sys.argv)>1 else None
def adb(*args):return subprocess.check_output(["adb",*(["-s",SERIAL] if SERIAL else []),*args],text=True,timeout=15)
def snapshot():
    p={}
    for line in adb("shell","ps","-A","-o","PID,NAME").splitlines()[1:]:
        a=line.split()
        if len(a)!=2 or not (a[1]=="local.pea.preview" or a[1].startswith("local.pea.preview:")):continue
        info=adb("shell","dumpsys","meminfo",a[0])
        m=re.search(r"TOTAL PSS:\s*(\d+)",info)
        if m:p[a[1]]=int(m[1])
    assert p
    return p
def check_home():
    adb("shell","uiautomator","dump","/data/local/tmp/mnml-cold-home.xml")
    try:
        r=ET.fromstring(adb("exec-out","cat","/data/local/tmp/mnml-cold-home.xml"))
        labels={"Device","Tools","Strumenti","RSS","Notes","Note","Media Studio","Codes","Codici","NFC","Games","Giochi"}
        nodes=[n for n in r.iter("node") if n.get("package")=="local.pea.preview"]
        rows=[n for n in nodes if n.get("clickable")=="true" and n.get("content-desc") in labels]
        assert len(rows)==8 and not any(n.get("class")=="android.webkit.WebView" for n in nodes),"Start from idle native launcher"
    finally:adb("shell","rm","-f","/data/local/tmp/mnml-cold-home.xml")
check_home()
vals=[]
for i in range(3):
    adb("shell","am","force-stop","local.pea.preview")
    launch=adb("shell","am","start","-W","-n","local.pea.preview/.MainActivity")
    time.sleep(3)
    check_home()
    time.sleep(1)
    p=snapshot()
    assert not any("sandboxed" in name for name in p),"Unexpected cold WebView renderer"
    mib=sum(p.values())/1024;vals.append(mib)
    print(json.dumps({"round":i+1,"pss_mib":mib,"processes":p,"launch":dict(re.findall(r"(TotalTime|WaitTime):\s*(\d+)",launch))}),flush=True)
print("median",statistics.median(vals),"range",min(vals),max(vals),flush=True)
