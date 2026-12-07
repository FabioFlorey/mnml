"""Public HTTP(S) fetch contract shared by feeds and explicit media imports."""
import http.client
import io
from shared.network_policy import public_address, public_host
import queue
import re
import socket
import ssl
import threading
import time
from urllib.parse import urlsplit,urljoin

MAX_BYTES=2*1024*1024
MAX_FEED_BYTES=8*1024*1024
_DNS_SLOTS=threading.BoundedSemaphore(4)

def resolve(host,port,deadline,check_active=None):
    if not _DNS_SLOTS.acquire(blocking=False):
        raise ValueError("DNS resolver busy; retry")
    result=queue.Queue(maxsize=1)
    def lookup():
        try:result.put((True,socket.getaddrinfo(host,port,type=socket.SOCK_STREAM)))
        except Exception as error:result.put((False,error))
        finally:_DNS_SLOTS.release()
    try:threading.Thread(target=lookup,name="mnml-public-dns",daemon=True).start()
    except BaseException:_DNS_SLOTS.release();raise
    while True:
        if check_active:check_active()
        remaining=deadline-time.monotonic()
        if remaining<=0:raise ValueError("Request timed out")
        try:ok,value=result.get(timeout=min(.1,remaining))
        except queue.Empty:continue
        if not ok:raise value
        return value

def checked_url(url):
    if not isinstance(url,str) or len(url)>2048 or any(ord(x)<32 or x.isspace() for x in url): raise ValueError("Invalid URL")
    p=urlsplit(url)
    if p.scheme not in ("https","http") or not p.hostname or p.username or p.password or p.fragment: raise ValueError("Use a public HTTP or HTTPS feed URL")
    if p.port not in (None,443 if p.scheme=="https" else 80): raise ValueError("Use a standard HTTP(S) port")
    if not public_host(p.hostname) or "%" in p.hostname:
        raise ValueError("Feed host must resolve to public IP addresses")
    return p

def fetch(url,discovery=False,image=False,validators=None,html=False,budget=15,media_types=None,max_bytes=None,check_active=None,media_type_limits=None,byte_range=None,output=None,response_headers=False):
    limit=(MAX_BYTES if image or html else MAX_FEED_BYTES) if max_bytes is None else max_bytes
    deadline=time.monotonic()+budget
    for _ in range(5):
        if check_active:check_active()
        if time.monotonic()>=deadline:raise ValueError("Request timed out")
        p=checked_url(url); port=p.port or (443 if p.scheme=="https" else 80)
        host=p.hostname.encode("idna").decode()
        addresses=resolve(host,port,deadline,check_active)
        if not addresses or any(not public_address(a[4][0]) for a in addresses): raise ValueError("Feed host must resolve to public IP addresses")
        timeout=min(6,max(.1,deadline-time.monotonic()))
        conn=(http.client.HTTPSConnection(host,port,timeout=timeout,context=ssl.create_default_context()) if p.scheme=="https" else http.client.HTTPConnection(host,port,timeout=timeout))
        # Pin the connection to a previously validated public address, retaining TLS hostname verification.
        def connect_addr(address,timeout=timeout,source_address=None):
            last=None
            for family,kind,proto,_,sa in addresses:
                if check_active:check_active()
                if time.monotonic()>=deadline:raise ValueError("Request timed out")
                sock=socket.socket(family,kind,proto)
                try: sock.settimeout(min(timeout,max(.1,deadline-time.monotonic())));sock.connect(sa);return sock
                except OSError as e: last=e;sock.close()
            raise last or OSError("Connection failed")
        conn._create_connection=connect_addr
        try:
            extra={"Range":byte_range} if byte_range else {}
            if validators and validators.get("url")==url:
                if validators.get("etag"):extra["If-None-Match"]=validators["etag"]
                if validators.get("modified"):extra["If-Modified-Since"]=validators["modified"]
            conn.request("GET",(p.path or "/")+("?" + p.query if p.query else ""),headers={"User-Agent":"LocalMedia/1.0" if media_types else "LocalRSS/1.0","Accept":"image/*,video/*,audio/*,application/vnd.apple.mpegurl,application/x-mpegurl,application/octet-stream" if media_types else "image/avif,image/webp,image/png,image/jpeg,image/gif,image/x-icon" if image else "text/html,application/xhtml+xml" if html else "application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.1","Accept-Encoding":"identity","Connection":"close",**extra})
            r=conn.getresponse()
            if r.status in (301,302,303,307,308):
                loc=r.getheader("Location")
                if not loc: raise ValueError("Redirect without destination")
                new=urljoin(url,loc)
                if p.scheme=="https" and urlsplit(new).scheme!="https": raise ValueError("Insecure redirect")
                url=new;continue
            meta={"url":url,"etag":r.getheader("ETag"),"modified":r.getheader("Last-Modified")}
            if response_headers:meta["headers"]={k:r.getheader(k) for k in ("Content-Type","Access-Control-Allow-Origin","Access-Control-Expose-Headers") if r.getheader(k)}
            if r.status==304 and extra:return None,url,meta
            if r.status!=200 and not (byte_range and r.status==206): raise ValueError("HTTP "+str(r.status))
            if r.getheader("Content-Encoding","identity").lower()!="identity": raise ValueError("Unsupported feed encoding")
            if media_types is not None:
                kind=r.getheader("Content-Type","").split(";",1)[0].strip().lower()
                if kind not in media_types:raise ValueError("URL must point to a supported direct media file")
                if media_type_limits and kind in media_type_limits:limit=min(limit,media_type_limits[kind])
                declared=r.getheader("Content-Length")
                if declared is not None and not 0<int(declared)<=limit:raise ValueError("Media file exceeds import size limit or is empty")
                meta["content_type"]=kind
                if byte_range:
                    meta["status"]=r.status
                    if r.status==200 and not byte_range.startswith("bytes=0-"):raise ValueError("Server does not support seeking")
                    if r.status==206:
                        match=re.fullmatch(r"bytes (\d{1,15})-(\d{1,15})/(\d{1,15})",r.getheader("Content-Range",""))
                        asked=re.fullmatch(r"bytes=(\d{1,15})-(\d{1,15})",byte_range)
                        if not match or not asked:raise ValueError("Invalid media range")
                        start,end,total=map(int,match.groups());lo,hi=map(int,asked.groups())
                        if not (start==lo<=end<=hi and end<total and total<=8*1024**3 and end-start+1<=limit):raise ValueError("Invalid media range")
                        if declared is not None and int(declared)!=end-start+1:raise ValueError("Invalid media length")
                        meta["content_range"]=match[0]
                        declared=str(end-start+1)

            body=output if output is not None else io.BytesIO();size=0
            while True:
                if check_active:check_active()
                if time.monotonic()>deadline: raise ValueError("Feed timed out")
                chunk=r.read1(65536)
                if not chunk: break
                size+=len(chunk)
                if size>limit:
                    if discovery and output is None:return body.getvalue(),url
                    raise ValueError("Media file exceeds import size limit" if media_types else f"Response exceeds {limit//(1024*1024)} MiB")
                body.write(chunk)
            if media_types is not None and (not size or declared is not None and size!=int(declared)):raise ValueError("Incomplete media download")
            result=body.getvalue() if output is None else body
            if output is not None:output.flush();output.seek(0)
            return (result,url,meta) if validators is not None or media_types is not None or response_headers else (result,url)
        finally: conn.close()
    raise ValueError("Too many redirects")
