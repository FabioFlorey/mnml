"""Local RSS/Atom subscriptions, with bounded public HTTP(S) fetching."""
import io, tempfile, re, datetime as dt, email.utils, hashlib, http.client, ipaddress, json, os, pathlib, socket, sqlite3, ssl, threading, time, xml.etree.ElementTree as ET
from html.parser import HTMLParser
from . import features, advanced, matching, media_content
from urllib.parse import urlsplit,urljoin

DB=pathlib.Path(__file__).resolve().parents[2]/"data"/"rss.sqlite3"
LOCK=threading.Lock()
FETCH_SLOTS=threading.BoundedSemaphore(3)
IMAGE_SLOTS=threading.BoundedSemaphore(4)
IMAGE_LOCK=threading.Lock()
ACTIVE_LOCK=threading.Lock()
ACTIVE=set()
MAX_BYTES=2*1024*1024
MAX_FEED_BYTES=8*1024*1024
SCHEMAS=set()
IMAGE_FAILURES={}
ALERT_LOCK=threading.Lock()
alert_sender=None

class RefreshCancelled(Exception):
    """A cooperative scheduler cancellation, not a feed failure."""

class Connection(sqlite3.Connection):
    def __exit__(self,*args):
        try:return super().__exit__(*args)
        finally:self.close()

def db():
    DB.parent.mkdir(mode=0o700,exist_ok=True)
    c=sqlite3.connect(DB,timeout=10,factory=Connection)
    c.row_factory=sqlite3.Row
    c.create_function("rss_matches",3,matching.matches,deterministic=True)
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("PRAGMA busy_timeout=10000")
    key=str(DB.resolve())
    with LOCK:
        if key not in SCHEMAS:
            try:
                c.execute("PRAGMA journal_mode=WAL")
                c.executescript("""
                CREATE TABLE IF NOT EXISTS feeds(id INTEGER PRIMARY KEY,url TEXT UNIQUE NOT NULL,title TEXT NOT NULL,category TEXT NOT NULL,subcategory TEXT NOT NULL,last_fetch INTEGER,error TEXT);
                CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,feed_id INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,guid TEXT NOT NULL,title TEXT NOT NULL,url TEXT NOT NULL,summary TEXT NOT NULL,published INTEGER,added INTEGER NOT NULL,read INTEGER DEFAULT 0,UNIQUE(feed_id,guid));
                CREATE INDEX IF NOT EXISTS items_date ON items(added DESC);
                """)
                if "image" not in [r[1] for r in c.execute("PRAGMA table_info(items)")]:c.execute("ALTER TABLE items ADD COLUMN image TEXT NOT NULL DEFAULT ''")
                features.schema(c)
                if not c.in_transaction:c.execute("BEGIN IMMEDIATE")
                advanced.schema(c)
                for r in c.execute("SELECT id,url FROM items WHERE url<>''").fetchall():
                    clean_url=advanced.clean_link(r["url"])
                    if clean_url!=r["url"]:
                        c.execute("UPDATE items SET url=? WHERE id=?",(clean_url,r["id"]))
                        if clean_url:
                            old_key=hashlib.sha256(r["url"].encode()).hexdigest()
                            new_key=hashlib.sha256(clean_url.encode()).hexdigest()
                            c.execute("INSERT INTO reader_alerts(key,item_id,sent) SELECT ?,item_id,sent FROM reader_alerts WHERE key=? ON CONFLICT(key) DO UPDATE SET sent=MAX(reader_alerts.sent,excluded.sent)",(new_key,old_key))
                            c.execute("DELETE FROM reader_alerts WHERE key=? AND sent=0",(old_key,))
                c.commit();SCHEMAS.add(key)
            except Exception:c.close();raise
    return c

def clean(s,n=200):
    return " ".join(str(s or "").split())[:n]

def checked_url(url):
    if not isinstance(url,str) or len(url)>2048 or any(ord(x)<32 or x.isspace() for x in url): raise ValueError("Invalid URL")
    p=urlsplit(url)
    if p.scheme not in ("https","http") or not p.hostname or p.username or p.password or p.fragment: raise ValueError("Use a public HTTP or HTTPS feed URL")
    if p.port not in (None,80,443): raise ValueError("Use a standard HTTP(S) port")
    return p

def fetch(url,discovery=False,image=False,validators=None,html=False,budget=15,media_types=None,max_bytes=None,check_active=None,media_type_limits=None,byte_range=None,output=None):
    limit=(MAX_BYTES if image or html else MAX_FEED_BYTES) if max_bytes is None else max_bytes
    deadline=time.monotonic()+budget
    for _ in range(5):
        if check_active:check_active()
        if time.monotonic()>=deadline:raise ValueError("Request timed out")
        p=checked_url(url); port=p.port or (443 if p.scheme=="https" else 80)
        host=p.hostname.encode("idna").decode()
        addresses=socket.getaddrinfo(host,port,type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global or ipaddress.ip_address(a[4][0]).is_multicast for a in addresses): raise ValueError("Feed host must resolve to public IP addresses")
        timeout=min(6,max(.1,deadline-time.monotonic()))
        conn=(http.client.HTTPSConnection(host,port,timeout=timeout,context=ssl.create_default_context()) if p.scheme=="https" else http.client.HTTPConnection(host,port,timeout=timeout))
        # Pin the connection to a previously validated public address, retaining TLS hostname verification.
        def connect_addr(address,timeout=timeout,source_address=None):
            last=None
            for family,kind,proto,_,sa in addresses:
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
            return (result,url,meta) if validators is not None or media_types is not None else (result,url)
        finally: conn.close()
    raise ValueError("Too many redirects")

class Plain(HTMLParser):
    def __init__(self): super().__init__(convert_charrefs=True);self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style"): self.skip+=1
        elif tag in ("p","div","br","li"): self.parts.append(" ")
    def handle_endtag(self,tag):
        if tag in ("script","style") and self.skip:self.skip-=1
        elif tag in ("p","div","li"):self.parts.append(" ")
    def handle_data(self,data):
        if not self.skip:self.parts.append(data)
def plain(text,n=600):
    p=Plain()
    try:p.feed(text or "");return clean("".join(p.parts),n)
    except Exception:return clean(text,n)
class ArticleText(Plain):
    def handle_starttag(self,tag,attrs):
        if tag in ("p","div","br","li","h1","h2","h3","blockquote","pre") and not self.skip:self.parts.append("\n\n")
        else:super().handle_starttag(tag,attrs)
    def handle_endtag(self,tag):
        if tag in ("p","div","li","h1","h2","h3","blockquote","pre") and not self.skip:self.parts.append("\n\n")
        else:super().handle_endtag(tag)
def readable(raw):
    p=ArticleText()
    try:
        p.feed(raw or "")
        return "\n\n".join(clean(x,30000) for x in re.split(r"\n\s*\n","".join(p.parts)) if x.strip())[:30000]
    except Exception:return plain(raw,30000)
def local(tag):return tag.rsplit("}",1)[-1].lower()
def children(e,name):return [x for x in e if local(x.tag)==name]
def value(e,*names):
    for name in names:
        for x in children(e,name):
            t="".join(x.itertext()).strip()
            if t:return t
    return ""
def article_link(e,base):
    for x in children(e,"link"):
        raw=x.get("href") or (x.text or "")
        if x.get("rel","alternate")!="alternate":continue
        try:
            u=urljoin(base,raw.strip())
            p=urlsplit(u)
            if p.scheme in ("http","https") and p.hostname and not p.username and not p.password:return u[:2048]
        except ValueError:pass
    return ""
def date(s):
    if not s:return None
    try:
        try:d=email.utils.parsedate_to_datetime(s)
        except (ValueError,TypeError):d=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
        if d.tzinfo is None:d=d.replace(tzinfo=dt.timezone.utc)
        return int(d.timestamp())
    except (ValueError,TypeError,OverflowError):return None
class ArticleImages(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.urls=[]
    def handle_starttag(self,tag,attrs):
        if tag!="img":return
        a=dict(attrs)
        try:
            if (a.get("width") and int(a["width"])<=2) or (a.get("height") and int(a["height"])<=2):return
        except ValueError:pass
        self.urls.append(a.get("data-src") or a.get("src"))

def article_image(entry,base):
    candidates=[]
    for x in entry.iter():
        tag=local(x.tag);typ=(x.get("type") or "").lower();medium=(x.get("medium") or "").lower()
        if tag=="thumbnail":candidates.append(x.get("url") or x.get("href") or x.text)
        elif tag in ("enclosure","content") and (typ.startswith("image/") or medium=="image"):candidates.append(x.get("url") or x.get("href"))
        elif tag=="link" and x.get("rel")=="enclosure" and typ.startswith("image/"):candidates.append(x.get("href"))
        elif tag=="image":candidates.append(x.get("url") or value(x,"url") or x.text)
        elif tag=="img":candidates.append(x.get("src"))
    for tag in ("description","summary","content","encoded"):
        raw=value(entry,tag)
        if raw:
            parser=ArticleImages()
            try:parser.feed(raw);candidates.extend(parser.urls)
            except Exception:pass
    for candidate in candidates:
        if not candidate:continue
        u=urljoin(base,candidate.strip())
        try:
            checked_url(u)
            if advanced.image_url_ok(u):return u
        except ValueError:pass
    return ""

def image_kind(raw):
    if raw.startswith(b"\xff\xd8\xff"):return "image/jpeg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):return "image/png"
    if raw.startswith((b"GIF87a",b"GIF89a")):return "image/gif"
    if raw[:4]==b"RIFF" and raw[8:12]==b"WEBP":return "image/webp"
    if raw[4:8]==b"ftyp" and raw[8:12] in (b"avif",b"avis"):return "image/avif"
    raise ValueError("Unsupported image format")

def trim_images(limit):
    directory=DB.parent/"images"
    if not directory.exists():return
    with IMAGE_LOCK:
        files=sorted((x for x in directory.iterdir() if x.is_file() and len(x.name)==64),key=lambda x:x.stat().st_mtime,reverse=True)
        size=0
        for f in files:
            size+=f.stat().st_size
            if size>limit*1024*1024:f.unlink(missing_ok=True)

def cached_picture(url,icon=False):
    with db() as c:cfg=features.preferences(c)
    if not cfg["images"] or not advanced.image_url_ok(url):raise ValueError("Images disabled or blocked")
    cache_mb=cfg["image_mb"]
    directory=DB.parent/"images";directory.mkdir(mode=0o700,exist_ok=True)
    key=hashlib.sha256(("webp-v1:"+str(icon)+":"+url).encode()).hexdigest()
    path=directory/key
    with IMAGE_LOCK:
        if cache_mb and path.is_file():
            raw=path.read_bytes();os.utime(path,None);return raw,image_kind(raw)
    if not IMAGE_SLOTS.acquire(timeout=3):raise ValueError("Image busy")
    try:
        with IMAGE_LOCK:
            if IMAGE_FAILURES.get(key,0)>time.monotonic():raise ValueError("Image unavailable")
        try:
            raw,_=fetch(url,image=True,budget=8)
            raw=advanced.compressed_image(raw,icon)
        except Exception:
            with IMAGE_LOCK:
                if len(IMAGE_FAILURES)>=512:IMAGE_FAILURES.clear()
                IMAGE_FAILURES[key]=time.monotonic()+3600
            raise
        if not cache_mb:return raw,"image/webp"
        with IMAGE_LOCK:
            tmp=directory/(key+".tmp");tmp.write_bytes(raw);os.replace(tmp,path)
        trim_images(cache_mb)
        return raw,"image/webp"
    finally:IMAGE_SLOTS.release()

def get_image(item_id):
    with db() as c:r=c.execute("SELECT image FROM items WHERE id=?",(item_id,)).fetchone()
    if not r or not r["image"]:raise ValueError("No image")
    return cached_picture(r["image"])

def media_for_item(item_id,key):
    # Derive a resource from the stored item, never a request-supplied URL.
    with db() as c:
        r=c.execute("SELECT COALESCE(t.blocks,'[]') feed,COALESCE(e.blocks,'[]') extracted,COALESCE(e.content,t.content,i.summary) content,e.item_id IS NOT NULL has_extract FROM items i LEFT JOIN reader_content t ON t.item_id=i.id LEFT JOIN reader_extracted e ON e.item_id=i.id WHERE i.id=?",(item_id,)).fetchone()
        if not r:raise ValueError("Article not found")
        blocks=media_content.combined(r["feed"],r["extracted"],r["content"],r["has_extract"])
        for b in blocks:
            if b["kind"] in media_content.MEDIA_KINDS and media_content.media_key(b)==key:return b
        raise ValueError("Media not found")

MEDIA_SLOTS=threading.BoundedSemaphore(3)
MEDIA_CHUNK=4*1024*1024
MEDIA_LIMIT=32*1024*1024
def get_article_media(item_id,key,range_header=None,check_active=None):
    b=media_for_item(item_id,key);kind=b["kind"]
    if kind in media_content.STREAMS:raise ValueError("Use adaptive stream player")
    if kind=="image":
        raw,mime=cached_picture(b["url"]);return raw,mime,{}
    if not MEDIA_SLOTS.acquire(blocking=False):raise ValueError("Media busy")
    try:
        # Browser clients request open-ended ranges; limit each upstream
        # response to 4 MiB. A non-range origin may return a small full file.
        lo=0;hi=MEDIA_CHUNK-1
        if range_header:
            m=re.fullmatch(r"bytes=(\d{1,15})-(\d{0,15})",range_header)
            if not m:raise ValueError("Unsupported media range")
            lo=int(m[1]);hi=min(lo+MEDIA_CHUNK-1,int(m[2])) if m[2] else lo+MEDIA_CHUNK-1
            if lo>hi or hi>=8*1024**3:raise ValueError("Invalid media range")
        raw,_,meta=fetch(b["url"],budget=25,media_types=media_content.TYPES[kind],max_bytes=MEDIA_LIMIT,check_active=check_active,byte_range=f"bytes={lo}-{hi}")
        return raw,meta["content_type"],meta
    finally:MEDIA_SLOTS.release()

def stream_info(item_id,key):
    b=media_for_item(int(item_id),key)
    if b["kind"] not in media_content.STREAMS:raise ValueError("Not an adaptive stream")
    return json.dumps(b,ensure_ascii=False)

def get_icon(feed_id):
    with db() as c:r=c.execute("SELECT f.url,(SELECT i.url FROM items i WHERE i.feed_id=f.id AND i.url<>'' ORDER BY i.id DESC LIMIT 1) article_url FROM feeds f WHERE f.id=?",(feed_id,)).fetchone()
    if not r:raise ValueError("Feed not found")
    p=urlsplit(r["article_url"] or r["url"])
    return cached_picture(p.scheme+"://"+p.netloc+"/favicon.ico",True)

def extract_article(d):
    item=int(d["id"])
    with db() as c:r=c.execute("SELECT i.url,COALESCE(t.video,0) video FROM items i LEFT JOIN reader_content t ON t.item_id=i.id WHERE i.id=?",(item,)).fetchone()
    if not r or not r["url"] or media_content.youtube(r["url"]) or media_content.kind_of(r["url"]) in ("video","audio",*media_content.STREAMS):raise ValueError("No public article to extract")
    url=advanced.clean_link(r["url"])
    if not FETCH_SLOTS.acquire(blocking=False):raise ValueError("Reader busy; retry")
    try:
        raw,final=fetch(url,html=True,discovery=True)
        content=advanced.extract_html(raw)
        blocks=media_content.html_blocks(raw.decode("utf-8",errors="replace"),final,public=True)
    finally:FETCH_SLOTS.release()
    with db() as c:
        if not c.execute("SELECT 1 FROM items WHERE id=? AND url=?",(item,r["url"])).fetchone():raise ValueError("Article changed")
        c.execute("INSERT OR REPLACE INTO reader_extracted(item_id,content,blocks) VALUES(?,?,?)",(item,content,media_content.encode(blocks)))
        return features.article(c,{"id":item})

class FeedXML:
    """Bounded XML target: retain only the current title or entry subtree.
    Reject DTDs at the parser level, including non-UTF-8 documents."""
    def __init__(self,emit=None):
        self.stack=[]
        self.kind=None
        self.channel=False
        self.root_base=None
        self.channel_base=None
        self.title=""
        self.builder=None
        self.capture_depth=0
        self.capture_kind=None
        self.emit=emit
        self.count=0
    def doctype(self,*args):
        raise ValueError("Unsupported XML declaration or size")
    def start(self,tag,attrs):
        name=local(tag)
        depth=len(self.stack)
        if depth>=256:raise ValueError("Feed XML nesting exceeds limit")
        parent=self.stack[-1] if self.stack else None
        first_channel=depth==1 and name=="channel" and self.kind in ("rss","rdf") and not self.channel
        if depth==0:
            self.kind=name
            if name not in ("feed","rss","rdf"):raise ValueError("URL is not an RSS or Atom feed")
            self.root_base=attrs.get(media_content.XML_BASE)
        if first_channel:
            self.channel=True
            self.channel_base=attrs.get(media_content.XML_BASE)
        # Mark the first direct channel separately; later channels must
        # not supply items or titles (matches the former parser).
        role="channel" if first_channel else name if name!="channel" else "ignored_channel"
        self.stack.append(role)
        if self.builder is None:
            title=(not self.emit and not self.title and name=="title" and
                   (self.kind=="feed" and depth==1 or self.kind in ("rss","rdf") and depth==2 and parent=="channel"))
            entry=(self.emit and self.count<250 and
                   (self.kind=="feed" and depth==1 and name=="entry" or
                    self.kind=="rdf" and depth==1 and name=="item" or
                    self.kind=="rss" and depth==2 and parent=="channel" and name=="item"))
            if title or entry:
                self.builder=ET.TreeBuilder()
                self.capture_depth=depth
                self.capture_kind="title" if title else "entry"
        if self.builder is not None:self.builder.start(tag,attrs)
    def data(self,text):
        if self.builder is not None:self.builder.data(text)
    def end(self,tag):
        if self.builder is not None:
            self.builder.end(tag)
            if len(self.stack)-1==self.capture_depth:
                node=self.builder.close()
                self.builder=None
                if self.capture_kind=="title":self.title="".join(node.itertext()).strip()
                else:
                    self.count+=1
                    self.emit(node)
        self.stack.pop()
    def close(self):
        if self.kind in ("rss","rdf") and not self.channel:raise ValueError("Missing RSS channel")
        return self

def scan_xml(raw,target,check_active=None):
    # Accept a seekable disk-backed source or legacy bytes. Validate
    # every byte, including declarations spanning chunk boundaries.
    stream=io.BytesIO(raw) if isinstance(raw,(bytes,bytearray)) else raw
    stream.seek(0)
    parser=ET.XMLParser(target=target)
    total=0;tail=b""
    try:
        while True:
            if check_active:check_active()
            chunk=stream.read(65536)
            if not chunk:break
            total+=len(chunk)
            if total>MAX_FEED_BYTES or re.search(br"<!DOCTYPE|<!ENTITY",tail+chunk,re.I):
                raise ValueError("Unsupported XML declaration or size")
            tail=chunk[-16:]
            parser.feed(chunk)
        return parser.close()
    except ET.ParseError:raise ValueError("Invalid RSS/Atom XML") from None

def feed_info(raw,base,check_active=None):
    meta=scan_xml(raw,FeedXML(),check_active)
    entry_base=media_content.safe_url(meta.root_base,base) or base
    if meta.kind!="feed":entry_base=media_content.safe_url(meta.channel_base,entry_base) or entry_base
    return plain(meta.title,160) or urlsplit(base).hostname,entry_base

def parse_entry(e,base,entry_base):
    title_i=plain(value(e,"title"),300) or "(Untitled)"
    link=advanced.clean_link(article_link(e,base))
    summary=plain(value(e,"description","summary","content","encoded"),800)
    stamp=date(value(e,"pubdate","published","updated","date"))
    guid=value(e,"guid","id") or link or title_i+"|"+summary
    # Select actual textual content; Media RSS content is an enclosure,
    # not an HTML body. Atom XHTML children retain their markup here.
    raw_content=""
    for tag in ("encoded","content","description","summary"):
        for node in children(e,tag):
            if node.tag.startswith(media_content.MRSS):continue
            raw_content=media_content.inner_html(node)
            if raw_content:break
        if raw_content:break
    if not raw_content:
        raw_content=next((x.text or "" for x in e.iter() if x.tag==media_content.MRSS+"description" and x.text),"")
    content=readable(raw_content)
    if not summary:summary=plain(raw_content,800)
    blocks=media_content.entry_blocks(e,raw_content,entry_base,link)
    if not content:content="\n\n".join(b["text"] for b in blocks if b["kind"]=="text")[:30000]
    video=int(any(b["kind"] in ("video","external",*media_content.STREAMS) for b in blocks) or (urlsplit(link).hostname or "").lower() in advanced.YOUTUBE_HOSTS)
    image=next((b["url"] for b in blocks if b["kind"]=="image"),"") or article_image(e,base)
    return (hashlib.sha256(guid.encode()).hexdigest(),title_i,link,summary,stamp,image,content,video,media_content.encode(blocks))

def parse(raw,base):
    title,entry_base=feed_info(raw,base)
    items=[]
    scan_xml(raw,FeedXML(emit=lambda e:items.append(parse_entry(e,base,entry_base))))
    return title,items

def spool_entries(raw,base,file,check_active=None):
    # Complete validation and conversion before acquiring a database
    # write transaction. A malformed or cancelled tail never commits a partial feed.
    title,entry_base=feed_info(raw,base,check_active)
    def emit(entry):
        if check_active:check_active()
        file.write(json.dumps(parse_entry(entry,base,entry_base),ensure_ascii=False).encode("utf-8")+b"\n")
    scan_xml(raw,FeedXML(emit=emit),check_active)
    file.seek(0)
    return title


class FeedLinks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.links=[];self.channel=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="link" and "alternate" in (a.get("rel") or "").lower().split() and (a.get("type") or "").lower().split(";")[0].strip() in ("application/rss+xml","application/atom+xml","application/rdf+xml"):
            self.links.append((a.get("href"),a.get("title")))
        if tag=="meta" and (a.get("itemprop") or "").lower()=="channelid":
            cid=a.get("content") or ""
            if re.fullmatch(r"UC[A-Za-z0-9_-]{22}",cid):self.channel=cid
        if tag=="link" and ("canonical" in (a.get("rel") or "").lower().split() or (a.get("itemprop") or "").lower()=="url"):
            u=a.get("href") or ""
            m=re.fullmatch(r"https?://(?:www\.)?youtube\.com/channel/(UC[A-Za-z0-9_-]{22})/?",u)
            if m:self.channel=m.group(1)

def discover(d):
    url=d.get("url","").strip()
    p=checked_url(url)
    if p.hostname.lower() in ("youtube.com","www.youtube.com","m.youtube.com"):
        match=re.match(r"^/channel/(UC[A-Za-z0-9_-]{22})(?:/|$)",p.path)
        if match:return {"feeds":[{"url":"https://www.youtube.com/feeds/videos.xml?channel_id="+match.group(1),"title":""}]}
        if p.path.startswith(("/@","/c/","/user/")):
            url="https://www.youtube.com/"+p.path.strip("/").split("/")[0]
            if p.path.startswith(("/c/","/user/")):url="https://www.youtube.com/"+"/".join(p.path.strip("/").split("/")[:2])
    if not FETCH_SLOTS.acquire(blocking=False):raise ValueError("Reader busy; retry")
    try:
        try:raw,final=fetch(url,discovery=True)
        except (OSError,http.client.HTTPException,UnicodeError) as e:raise ValueError(clean(str(e),160) or "Feed discovery failed") from e
        try:
            title,_=feed_info(raw,final);return {"feeds":[{"url":final,"title":title}]}
        except ValueError:pass
        parser=FeedLinks();parser.feed(raw.decode("utf-8",errors="replace"))
        found={}
        for href,title in parser.links:
            if not href:continue
            u=urljoin(final,href)
            try:checked_url(u)
            except ValueError:continue
            found[u]={"url":u,"title":clean(title,160)}
        host=urlsplit(final).hostname or ""
        if host.lower() in ("youtube.com","www.youtube.com","m.youtube.com") and parser.channel:
            u="https://www.youtube.com/feeds/videos.xml?channel_id="+parser.channel
            found[u]={"url":u,"title":""}
        if not found:
            origin=urlsplit(final)
            for suffix in ("/feed","/rss.xml","/feed.xml","/atom.xml","/rss"):
                candidate=origin.scheme+"://"+origin.netloc+suffix
                try:
                    raw,resolved=fetch(candidate,discovery=True,budget=3)
                    title,_=feed_info(raw,resolved)
                    found[resolved]={"url":resolved,"title":title}
                    break
                except (OSError,ValueError,http.client.HTTPException,UnicodeError):pass
        if not found:raise ValueError("No feed found. Enter a direct RSS/Atom URL.")
        return {"feeds":list(found.values())[:20]}
    finally:FETCH_SLOTS.release()

def publication_gap(c,fid):
    dates=[r[0] for r in c.execute("SELECT DISTINCT published FROM items WHERE feed_id=? AND published IS NOT NULL ORDER BY published DESC LIMIT 12",(fid,))]
    gaps=sorted(a-b for a,b in zip(dates,dates[1:]) if a>b)
    return gaps[len(gaps)//2] if len(gaps)>=3 else 0

def background_deadlines(c,cfg):
    for f in c.execute("SELECT f.id,f.last_fetch,v.last_attempt,COALESCE(h.failures,0) failures,COALESCE(h.empty,0) empty FROM feeds f LEFT JOIN reader_validators v ON v.feed_id=f.id LEFT JOIN reader_health h ON h.feed_id=f.id"):
        last=max(f["last_fetch"] or 0,f["last_attempt"] or 0)
        gap=publication_gap(c,f["id"]) if cfg["adaptive"] else 0
        yield f["id"],last+advanced.interval_seconds(cfg["background"],f["failures"],f["empty"],cfg["adaptive"],gap)

def feed_state(c):
    feeds=[dict(r) for r in c.execute("SELECT f.*, (SELECT COUNT(*) FROM items i WHERE i.feed_id=f.id AND i.read=0) unread,(SELECT COUNT(*) FROM items i WHERE i.feed_id=f.id) total,v.last_attempt,COALESCE(h.failures,0) failures,COALESCE(h.empty,0) empty,h.last_new FROM feeds f LEFT JOIN reader_validators v ON v.feed_id=f.id LEFT JOIN reader_health h ON h.feed_id=f.id ORDER BY category COLLATE NOCASE,subcategory COLLATE NOCASE,title COLLATE NOCASE")]
    cfg=features.preferences(c)
    for f in feeds:
        last=max(f["last_fetch"] or 0,f["last_attempt"] or 0)
        gap=publication_gap(c,f["id"])
        f["publication_gap"]=gap
        f["next_foreground"]=last+advanced.interval_seconds(cfg["foreground"],f["failures"],f["empty"],cfg["adaptive"],gap)
        f["next_background"]=last+advanced.interval_seconds(cfg["background"],f["failures"],f["empty"],cfg["adaptive"],gap)
    return feeds

def state():
    with db() as c:
        cfg=features.preferences(c)
        key="CASE WHEN i.url<>'' THEN i.url ELSE 'id:'||i.id END" if cfg["dedup"] else "i.id"
        base="SELECT COUNT(DISTINCT "+key+") total,COUNT(DISTINCT CASE WHEN i.read=0 THEN "+key+" END) unread"+features.JOINS+" WHERE "+features.HIDE
        global_counts=dict(c.execute(base).fetchone())
        cats=features.categories(c)
        groups={(r["category"],r["subcategory"]):dict(r) for r in c.execute(base.replace("SELECT ","SELECT f.category,f.subcategory,",1)+" GROUP BY f.category,f.subcategory")}
        parents={r["category"]:dict(r) for r in c.execute(base.replace("SELECT ","SELECT f.category,",1)+" GROUP BY f.category")}
        for row in cats:
            counts=(groups.get((row["category"],row["subcategory"])) if row["subcategory"] else parents.get(row["category"])) or {"total":0,"unread":0}
            row.update(total=counts["total"],unread=counts["unread"])
        return {"feeds":feed_state(c),"categories":cats,"preferences":cfg,"total":global_counts["total"],"unread":global_counts["unread"],"rules":[dict(r) for r in c.execute("SELECT * FROM reader_rules ORDER BY id")],"bookmarks":c.execute("SELECT COUNT(*) FROM reader_bookmarks").fetchone()[0],"history":c.execute("SELECT COUNT(*) FROM reader_history").fetchone()[0]}
def save_feed(d):
    url=d.get("url","").strip();checked_url(url)
    cat=clean(d.get("category")) or "Uncategorized";sub=clean(d.get("subcategory"))
    title=clean(d.get("title"),160) or urlsplit(url).hostname
    with db() as c:
        features.ensure(c,cat,sub)
        if d.get("id"):
            old=c.execute("SELECT url FROM feeds WHERE id=?",(int(d["id"]),)).fetchone()
            if not old:raise ValueError("Feed not found")
            if old["url"]!=url:
                c.execute("DELETE FROM items WHERE feed_id=?",(int(d["id"]),))
                c.execute("DELETE FROM reader_validators WHERE feed_id=?",(int(d["id"]),))
                c.execute("DELETE FROM reader_health WHERE feed_id=?",(int(d["id"]),))
            c.execute("UPDATE feeds SET url=?,title=?,category=?,subcategory=?,last_fetch=CASE WHEN url=? THEN last_fetch ELSE NULL END,error=NULL WHERE id=?",(url,title,cat,sub,url,int(d["id"])))
            return {"id":int(d["id"])}
        cur=c.execute("INSERT INTO feeds(url,title,category,subcategory) VALUES(?,?,?,?)",(url,title,cat,sub))
        return {"id":cur.lastrowid}
def prune(c,fid):
    cfg=features.preferences(c)
    c.execute("DELETE FROM items WHERE feed_id=? AND id NOT IN (SELECT item_id FROM reader_bookmarks) AND id NOT IN (SELECT id FROM items WHERE feed_id=? ORDER BY COALESCE(published,added) DESC,id DESC LIMIT ?)",(fid,fid,cfg["retention"]))
    if cfg["days"]:c.execute("DELETE FROM items WHERE feed_id=? AND id NOT IN (SELECT item_id FROM reader_bookmarks) AND COALESCE(published,added)<?",(fid,int(time.time())-cfg["days"]*86400))

def refresh(d,check_active=None):
    fid=int(d["id"])
    if check_active:check_active()
    with ACTIVE_LOCK:
        if fid in ACTIVE:return {"id":fid,"new":0,"busy":True}
        ACTIVE.add(fid)
    try:
        result=refresh_one(fid,check_active)
        # Committed refreshes retain durable alerts. Do not start new
        # notification delivery on a cancelled background job.
        if check_active:check_active()
        try:deliver_alerts()
        except sqlite3.Error:pass
        return result
    finally:
        with ACTIVE_LOCK:ACTIVE.discard(fid)

def refresh_one(fid,check_active=None):
    attempt=int(time.time())
    def check():
        if check_active:check_active()
    def record_attempt(c):
        c.execute("INSERT INTO reader_validators(feed_id,last_attempt) VALUES(?,?) ON CONFLICT(feed_id) DO UPDATE SET last_attempt=excluded.last_attempt",(fid,attempt))
    check()
    with db() as c:
        r=c.execute("SELECT * FROM feeds WHERE id=?",(fid,)).fetchone()
        v=c.execute("SELECT * FROM reader_validators WHERE feed_id=?",(fid,)).fetchone()
        validators=dict(v) if v else {}
    if not r:raise ValueError("Feed not found")
    if not FETCH_SLOTS.acquire(blocking=False):raise ValueError("Reader busy; retry")
    spool=download=None
    try:
        try:
            download=tempfile.TemporaryFile()
            raw,final,meta=fetch(r["url"],validators=validators,output=download,check_active=check_active)
            check()
            if raw is None:
                with db() as c:
                    c.execute("BEGIN IMMEDIATE")
                    current=c.execute("SELECT url FROM feeds WHERE id=?",(fid,)).fetchone()
                    if current and current["url"]==r["url"]:
                        check()
                        record_attempt(c)
                        prune(c,fid)
                        advanced.note_health(c,fid,0)
                        c.execute("UPDATE feeds SET last_fetch=?,error=NULL WHERE id=?",(int(time.time()),fid))
                        check()
                return {"id":fid,"new":0,"unchanged":True}
            spool=tempfile.TemporaryFile()
            title=spool_entries(raw,final,spool,check_active)
            del raw
            download.close();download=None
        except (OSError,ValueError,http.client.HTTPException,UnicodeError) as e:
            check()
            msg=clean(str(e),160) or "Fetch failed"
            with db() as c:
                cur=c.execute("UPDATE feeds SET error=? WHERE id=? AND url=?",(msg,fid,r["url"]))
                if cur.rowcount:
                    record_attempt(c)
                    advanced.note_health(c,fid)
                check()
            return {"error":msg,"id":fid}
        now=int(time.time())
        with db() as c:
            c.execute("BEGIN IMMEDIATE")
            current=c.execute("SELECT url,title FROM feeds WHERE id=?",(fid,)).fetchone()
            if not current or current["url"]!=r["url"]:raise ValueError("Feed changed during refresh")
            check()
            record_attempt(c)
            c.execute("UPDATE feeds SET title=? WHERE id=? AND title=? AND title<>?",(title,fid,urlsplit(r["url"]).hostname,title))
            count=0
            for line in spool:
                check()
                guid,t,url,summary,published,image,content,video,blocks=json.loads(line)
                cur=c.execute("INSERT OR IGNORE INTO items(feed_id,guid,title,url,summary,published,added,image) VALUES(?,?,?,?,?,?,?,?)",(fid,guid,t,url,summary,published,now,image));count+=cur.rowcount
                if image:c.execute("UPDATE items SET image=? WHERE feed_id=? AND guid=? AND image<>?",(image,fid,guid,image))
                if cur.rowcount and url and features.preferences(c)["dedup"]:
                    c.execute("UPDATE items SET read=1 WHERE feed_id=? AND guid=? AND EXISTS(SELECT 1 FROM items other WHERE other.url=? AND other.read=1)",(fid,guid,url))
                inserted=bool(cur.rowcount)
                item_id=c.execute("SELECT id FROM items WHERE feed_id=? AND guid=?",(fid,guid)).fetchone()[0]
                c.execute("INSERT OR REPLACE INTO reader_content(item_id,content,video,blocks) VALUES(?,?,?,?)",(item_id,content,video,blocks))
                if inserted:
                    key=hashlib.sha256((url or r["url"]+"|"+guid).encode()).hexdigest()
                    c.execute("INSERT OR IGNORE INTO reader_alerts(key,item_id) SELECT ?,i.id"+features.JOINS+" WHERE i.id=? AND i.read=0 AND "+features.HIDE+" AND "+features.NOTIFY,(key,item_id))
            c.execute("UPDATE reader_validators SET url=?,etag=?,modified=? WHERE feed_id=?",(meta["url"],meta["etag"],meta["modified"],fid))
            prune(c,fid)
            advanced.note_health(c,fid,count)
            c.execute("UPDATE feeds SET last_fetch=?,error=NULL WHERE id=?",(now,fid))
            check()
        return {"id":fid,"new":count}
    finally:
        if spool is not None:spool.close()
        if download is not None:download.close()
        FETCH_SLOTS.release()
def deliver_alerts():
    """Only post committed, unread matches; remember each article across refreshes."""
    if alert_sender is None or not ALERT_LOCK.acquire(blocking=False):return
    try:
        with db() as c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("DELETE FROM reader_alerts WHERE sent=0 AND NOT EXISTS (SELECT 1"+features.JOINS+" WHERE i.id=reader_alerts.item_id AND i.read=0 AND "+features.HIDE+" AND "+features.NOTIFY+")")
            pending=c.execute("SELECT a.key,i.id,i.title,f.title source FROM reader_alerts a JOIN items i ON i.id=a.item_id JOIN feeds f ON f.id=i.feed_id WHERE a.sent=0 ORDER BY i.id").fetchall()
            for row in pending:
                try:
                    if not alert_sender(row["key"],row["id"],row["title"],row["source"]):break
                except Exception:break
                c.execute("UPDATE reader_alerts SET sent=1 WHERE key=?",(row["key"],))
    finally:ALERT_LOCK.release()

def action(name,d):
    try:
        if name=="discover":return discover(d)
        if name=="extract":return extract_article(d)
        if name=="restore":
            with ACTIVE_LOCK:
                if ACTIVE:raise ValueError("Refresh in progress; retry")
                with db() as c:
                    backup=sqlite3.connect(DB.parent/"rss-before-restore.sqlite3")
                    try:c.backup(backup)
                    finally:backup.close()
                    result=advanced.restore_backup(c,d,checked_url)
            trim_images(0)
            return result
        if name=="feed":return save_feed(d)
        if name=="refresh":return refresh(d)
        if name=="preferences":
            with db() as c:cfg=features.settings(c,d)
            if "image_mb" in d:trim_images(cfg["image_mb"])
            return cfg
        with db() as c:
            if name=="backup":return advanced.export_backup(c)
            if name=="rule":return advanced.rule(c,d)
            if name=="category":return features.category_action(c,d)
            if name=="bookmark":return features.bookmark(c,d)
            if name=="query":return features.query(c,d)
            if name=="article":return features.article(c,d)
            if name=="mark_all":
                where=[];args=[]
                for key in ("category","subcategory"):
                    if key in d:where.append(key+"=?");args.append(d[key])
                clause=" WHERE "+" AND ".join(where) if where else ""
                c.execute("UPDATE items SET read=1 WHERE read=0 AND feed_id IN (SELECT id FROM feeds"+clause+")",args)
                return {"ok":True}
            if name=="export":return features.export_opml(c)
            if name=="import":return features.import_opml(c,d,checked_url)
            if name=="delete":c.execute("DELETE FROM feeds WHERE id=?",(int(d["id"]),))
            elif name=="read":
                ids=d.get("ids",[])
                if not isinstance(ids,list) or len(ids)>2000:raise ValueError("Invalid items")
                read=1 if d.get("read",True) else 0
                for i in ids:
                    item_id=int(i)
                    if features.preferences(c)["dedup"]:
                        r=c.execute("SELECT url FROM items WHERE id=?",(item_id,)).fetchone()
                        if r and r["url"]:c.execute("UPDATE items SET read=? WHERE url=?",(read,r["url"]))
                        else:c.execute("UPDATE items SET read=? WHERE id=?",(read,item_id))
                    else:c.execute("UPDATE items SET read=? WHERE id=?",(read,item_id))
            else:raise ValueError("Unknown action")
        return {"ok":True}
    except sqlite3.IntegrityError:raise ValueError("Feed already exists")


def background_allowed(cfg):
    from apps.monitor import backend as monitor
    if cfg["wifi_only"] and monitor.route_info().get("transport")!="Wi-Fi":return False
    if cfg["charging_only"]:
        with monitor.LOCK:b=monitor.cached_android("battery",monitor.battery)
        if not b or b.get("status") not in ("CHARGING","FULL") or not str(b.get("plugged","")).startswith("PLUGGED_"):return False
    return True

def background_loop():
    while True:
        try:
            with db() as c:
                cfg=features.preferences(c)
                due=[f["id"] for f in feed_state(c) if f["next_background"]<=time.time()] if cfg["background"] else []
            for fid in due:
                with db() as c:cfg=features.preferences(c)
                if not cfg["background"] or not background_allowed(cfg):break
                try:refresh({"id":fid})
                except (ValueError,OSError):pass
        except Exception:pass
        time.sleep(60)
