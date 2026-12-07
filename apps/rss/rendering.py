"""Bounded public resource broker for the network-blocked WebView."""
import base64,json,threading,time,ipaddress
from urllib.parse import urlsplit
from shared.public_http import fetch,checked_url
from shared.network_policy import public_address

MAX_DOCUMENT=2*1024*1024
MAX_TOTAL=12*1024*1024
MAX_REQUESTS=96
RENDER_SECONDS=20

def origin(u):
    p=checked_url(u)
    return p.scheme,p.hostname.lower(),p.port or (443 if p.scheme=="https" else 80)

def render(native,url,check_active=None):
    raw,final,meta=fetch(url,html=True,response_headers=True,max_bytes=MAX_DOCUMENT,check_active=check_active)
    mime=meta.get("headers",{}).get("Content-Type","").lower()
    if mime and "html" not in mime:raise ValueError("Website is not HTML")
    deadline=time.monotonic()+RENDER_SECONDS
    lock=threading.Lock();remaining=MAX_TOTAL;requests=0;closed=False
    def check():
        if check_active:check_active()
        if closed or time.monotonic()>=deadline:raise ValueError("Website rendering timed out")
    def resource(u):
        nonlocal remaining,requests
        try:
            check();p=checked_url(u)
            try:literal=ipaddress.ip_address(p.hostname)
            except ValueError:literal=None
            if literal is not None and not public_address(str(literal)):raise ValueError("Non-public address")
            with lock:
                requests+=1
                if requests>MAX_REQUESTS or remaining<=0:raise ValueError("Website resource budget exceeded")
                limit=min(MAX_DOCUMENT,remaining)
            if u==final:
                data=raw;headers=meta.get("headers",{})
            else:
                data,resolved,info=fetch(u,response_headers=True,max_bytes=limit,budget=min(6,max(.1,deadline-time.monotonic())),check_active=check)
                if origin(u)!=origin(resolved):raise ValueError("Cross-origin resource redirect")
                headers=info.get("headers",{})
            with lock:
                if len(data)>remaining:raise ValueError("Website resource budget exceeded")
                remaining-=len(data)
            return json.dumps({"body":base64.b64encode(data).decode("ascii"),"headers":headers})
        except Exception:return ""
    try:
        # The Java renderer owns a separate process and receives resources
        # only from this callable, not via a JavaScript interface.
        html=native(final,resource)
        if check_active:check_active()
        if not html or len(html.encode("utf-8"))>MAX_DOCUMENT:raise ValueError("JavaScript rendering unavailable or timed out")
        return html,final
    finally:
        closed=True
