"""Diagnostic profile APK must be installed. Start real mnml at its idle launcher. Alternates cold starts; does not open private records."""
import subprocess,re,json,time,statistics,sys,xml.etree.ElementTree as E
SERIAL=sys.argv[1] if len(sys.argv)>1 else None
def adb(*args):return subprocess.check_output(["adb",*(["-s",SERIAL] if SERIAL else []),*args],text=True,timeout=20)
def snapshot(pkg):
    ps=adb("shell","ps","-A","-o","PID,NAME")
    result={}
    for line in ps.splitlines()[1:]:
        parts=line.split()
        if len(parts)!=2:continue
        pid,name=parts
        if name!=pkg and not name.startswith(pkg+":"):continue
        info=adb("shell","dumpsys","meminfo",pid)
        pss=re.search(r"TOTAL PSS:\s*(\d+)",info)
        if pss:
            values={"pss_kib":int(pss[1])}
            for cat in ("Graphics","Java Heap","Native Heap","Code","Private Other","System"):
                m=re.search(r"^\s*"+cat+r":\s*(\d+)",info,re.M)
                if m:values[cat]=int(m[1])
            result[name]=values
    assert result
    return result
def validate(pkg,mode):
    for attempt in range(5):
        adb("shell","uiautomator","dump","/data/local/tmp/mnml-shell-profile.xml")
        try:
            r=E.fromstring(adb("exec-out","cat","/data/local/tmp/mnml-shell-profile.xml"))
            ns=[n for n in r.iter("node") if n.get("package")==pkg]
            if mode=="native":
                if len([n for n in ns if n.get("class")=="android.widget.TextView"])>=10 and not any(n.get("class")=="android.webkit.WebView" for n in ns):return
            elif any(n.get("resource-id")=="launcher" for n in ns):return
        finally:adb("shell","rm","-f","/data/local/tmp/mnml-shell-profile.xml")
        time.sleep(2)
    raise AssertionError("Launcher missing: "+mode)
rows=[]
for round in range(1,4):
    for mode in ("native","web","full"):
        pkg="local.pea.preview" if mode=="full" else "local.pea.preview.profile"
        activity="local.pea.preview.MainActivity" if mode=="full" else "local.pea.preview.ProfileShellActivity"
        for package in ("local.pea.preview","local.pea.preview.profile"):adb("shell","am","force-stop",package)
        launch=adb("shell","am","start","-W","-n",pkg+"/"+activity,"--es","mode",mode)
        time.sleep(3)
        validate(pkg,mode)
        time.sleep(1)
        procs=snapshot(pkg)
        if mode=="native":assert len(procs)==1,"Native shell unexpectedly created another process"
        if mode=="web":assert any("sandboxed" in name for name in procs),"Web renderer missing"
        result={"round":round,"mode":mode,"pss_mib":sum(v["pss_kib"] for v in procs.values())/1024,"processes":procs,"launch":dict(re.findall(r"(TotalTime|WaitTime):\s*(\d+)",launch))}
        rows.append(result);print(json.dumps(result),flush=True)
for mode in ("native","web","full"):
    vals=[r["pss_mib"] for r in rows if r["mode"]==mode]
    print(mode,"median",statistics.median(vals),"range",min(vals),max(vals),flush=True)
