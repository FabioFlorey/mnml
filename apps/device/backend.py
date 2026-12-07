import datetime, json, os, pathlib, shutil, subprocess, threading, time, socket, ipaddress, fcntl, struct, signal, re, array

PROPS = {
    "model": "ro.product.model", "manufacturer": "ro.product.manufacturer",
    "device": "ro.product.device", "android": "ro.build.version.release",
    "sdk": "ro.build.version.sdk", "build": "ro.build.id",
    "securityPatch": "ro.build.version.security_patch",
    "architecture": "ro.product.cpu.abi", "soc": "ro.soc.model", "bootloaderLocked": "ro.boot.flash.locked",
    "verifiedBoot": "ro.boot.verifiedbootstate"
}
def command(args, timeout=3):
    p=None
    try:
        p=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,start_new_session=True)
        out,_=p.communicate(timeout=timeout)
        return out.strip() if p.returncode==0 else None
    except (OSError,subprocess.TimeoutExpired): return None
    finally:
        if p is not None:
            try: os.killpg(p.pid,signal.SIGKILL)
            except OSError: pass
            try: p.communicate(timeout=1)
            except (OSError,subprocess.TimeoutExpired): pass

def system():
    out = {k: command(["/system/bin/getprop", v]) or None for k,v in PROPS.items()}
    out["kernel"] = os.uname().release
    out["cpuCount"] = os.cpu_count()
    return out
SYSTEM = None

def memory():
    try:
        data = {}
        for line in pathlib.Path("/proc/meminfo").read_text().splitlines():
            k,v = line.split(":", 1)
            data[k] = int(v.split()[0]) * 1024
        return {"total":data["MemTotal"], "available":data.get("MemAvailable"),
                "swapTotal":data.get("SwapTotal"),"swapFree":data.get("SwapFree")}
    except (OSError, ValueError, KeyError): return None

def battery():
    raw = command(["termux-battery-status"], 6)
    try:
        d = json.loads(raw or "null")
        if not isinstance(d,dict) or "percentage" not in d: return None
        return {k:d.get(k) for k in ("percentage","temperature","voltage","status","health","plugged","technology","cycle","charge_counter","current","current_average")}
    except (ValueError, TypeError): return None

# Android API calls are expensive; serialize and cache separately from /proc reads.
ANDROID_CACHE={}
def cached_android(key,func,interval=60):
    now=time.monotonic()
    for old,entry in list(ANDROID_CACHE.items()):
        if now-entry[0]>=interval:ANDROID_CACHE.pop(old,None)
    entry=ANDROID_CACHE.get(key)
    if entry:return entry[1]
    result=func()
    ANDROID_CACHE[key]=(time.monotonic(),result)
    return result

def wifi_info():
    raw=command(["termux-wifi-connectioninfo"],6)
    try:
        w=json.loads(raw or "null")
        if not isinstance(w,dict) or w.get("supplicant_state")!="COMPLETED": return None
        result={k:w.get(k) for k in ("frequency_mhz","link_speed_mbps","rssi","ip")}
        for k in ("ssid","bssid"):
            v=w.get(k)
            if v and v not in ("<unknown ssid>","02:00:00:00:00:00"): result[k]=v
        if not isinstance(result.get("rssi"),int) or result["rssi"]<=-127: result.pop("rssi",None)
        if not isinstance(result.get("link_speed_mbps"),int) or result["link_speed_mbps"]<=0: result.pop("link_speed_mbps",None)
        return result
    except (ValueError,TypeError): return None

def ipv4_interfaces():
    try:
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sock:
            buf=array.array("B",b"\0"*16384)
            out=fcntl.ioctl(sock.fileno(),0x8912,struct.pack("iP",len(buf),buf.buffer_info()[0]))
            length=struct.unpack("iP",out)[0]
            stride=40 if struct.calcsize("P")==8 else 32
            return {socket.inet_ntoa(bytes(buf[i+20:i+24])):bytes(buf[i:i+16]).split(b"\0")[0].decode() for i in range(0,length,stride)}
    except (OSError,ValueError): return {}

def transport_for(iface):
    if not iface: return "Unknown"
    if iface.startswith(("wlan","wifi")): return "Wi-Fi"
    if iface.startswith(("rmnet","ccmni","pdp","wwan","v4-rmnet","clat")): return "Mobile data"
    if iface.startswith(("tun","tap","wg","ppp")): return "VPN"
    if iface.startswith(("eth","usb","rndis")): return "Ethernet"
    return "Unknown"

def route_info():
    result={}
    for label,family,target in (("ipv4",socket.AF_INET,("1.1.1.1",9)),("ipv6",socket.AF_INET6,("2606:4700:4700::1111",9))):
        try:
            with socket.socket(family,socket.SOCK_DGRAM) as sock:
                sock.connect(target) # Route lookup only; no packet is sent.
                ip=sock.getsockname()[0]
                if not ipaddress.ip_address(ip).is_unspecified: result[label]=ip
        except OSError: pass
    iface=ipv4_interfaces().get(result.get("ipv4"))
    if iface: result["interface"]=iface
    result["transport"]=transport_for(iface) if result else "No route"
    return result

def network():
    result=route_info()
    key="wifi:"+str(result.get("ipv4")) if result.get("transport")=="Wi-Fi" else None
    for old in list(ANDROID_CACHE):
        if old.startswith("wifi:") and old!=key:ANDROID_CACHE.pop(old,None)
    if key:
        w=cached_android(key,wifi_info)
        if w and w.get("ip")==result.get("ipv4"): result["wifi"]=w
    return result

def uptime():
    try: return int(time.clock_gettime(time.CLOCK_BOOTTIME))
    except (OSError, AttributeError): return None

def cpu():
    clusters=[]
    for policy in sorted(pathlib.Path("/sys/devices/system/cpu/cpufreq").glob("policy*"),key=lambda p:int(p.name[6:])):
        try:
            cores=policy.joinpath("related_cpus").read_text().split()
            current=int(policy.joinpath("scaling_cur_freq").read_text())
            maximum=int(policy.joinpath("cpuinfo_max_freq").read_text())
            if cores and maximum>0: clusters.append({"cores":cores,"currentKHz":current,"maxKHz":maximum})
        except (OSError, ValueError): pass
    return {"clusters":clusters}

# Public anycast endpoint; Android selects the active default network.
PING_TARGET="1.1.1.1"
PING_LOCK=threading.Lock()
PING_CACHE=None
def ping_sample():
    global PING_CACHE
    with PING_LOCK:
        now=time.monotonic()
        if PING_CACHE and now-PING_CACHE[0]<8: return PING_CACHE[1]
        try:
            p=subprocess.run(["ping","-n","-c","1","-W","2",PING_TARGET],capture_output=True,text=True,timeout=4,env={**os.environ,"LC_ALL":"C"})
            match=re.search(r"time[=<]([0-9.]+)\s*ms",p.stdout)
            if match and p.returncode==0: state,rtt="reply",float(match.group(1))
            elif p.returncode==1 and re.search(r"1 packets? transmitted, 0 (?:packets )?received",p.stdout): state,rtt="timeout",None
            else: state,rtt="error",None
        except (OSError,subprocess.TimeoutExpired): state,rtt="error",None
        result={"state":state,"target":PING_TARGET,"rttMs":rtt,"connection":route_info(),"timestamp":datetime.datetime.now(datetime.timezone.utc).isoformat()}
        PING_CACHE=(time.monotonic(),result)
        return result

CACHE = None
LOCK = threading.Lock()
def snapshot():
    global CACHE, SYSTEM
    with LOCK:
        if CACHE and time.monotonic()-CACHE[0]<15: return CACHE[1]
        if SYSTEM is None:
            SYSTEM = system()
        usage = shutil.disk_usage(os.path.expanduser("~"))
        # Serial Android API access avoids contention. Cheap metrics every 15s.
        b=cached_android("battery",battery,15)
        n=network()
        result = {"timestamp":datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "system":SYSTEM,"battery":b,"memory":memory(),
            "storage":{"total":usage.total,"used":usage.used,"free":usage.free},
            "network":n,"uptime":uptime(),"cpu":cpu()}
        CACHE = (time.monotonic(), result)
        return result
