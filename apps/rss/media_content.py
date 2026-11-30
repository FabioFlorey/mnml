"""Bounded RSS article blocks. Never store or render publisher HTML."""
import html
import hashlib
import ipaddress
import json
import re
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit,urlunsplit,parse_qs

MAX_BLOCKS=160
MAX_MEDIA=24
MAX_TEXT=30000
MAX_JSON=160000
TYPES={
    "image": {"image/jpeg","image/png","image/webp","image/gif","image/avif","image/bmp","image/tiff"},
    "video": {"video/mp4","video/webm","video/ogg","video/quicktime","video/x-m4v","video/mpeg"},
    "audio": {"audio/mpeg","audio/mp4","audio/x-m4a","audio/aac","audio/ogg","audio/webm","audio/wav","audio/x-wav","audio/flac","audio/x-flac","audio/opus"},
}
STREAMS={"hls","dash"}
MEDIA_KINDS=set(TYPES)|STREAMS
STREAM_TYPES={"application/vnd.apple.mpegurl":"hls","application/x-mpegurl":"hls","application/mpegurl":"hls","audio/mpegurl":"hls","audio/x-mpegurl":"hls","application/dash+xml":"dash"}
EXT={"image":{".jpg",".jpeg",".png",".webp",".gif",".avif",".bmp",".tif",".tiff"},"video":{".mp4",".m4v",".webm",".ogv",".mov",".mpeg",".mpg"},"audio":{".mp3",".m4a",".aac",".oga",".ogg",".wav",".flac",".opus"}}
XML_BASE="{http://www.w3.org/XML/1998/namespace}base"
MRSS="{http://search.yahoo.com/mrss/}"
def safe_url(raw,base=""):
    try:
        if not isinstance(raw,str) or not raw.strip():return ""
        p=urlsplit(urljoin(base,raw.strip()))
        u=urlunsplit((p.scheme,p.netloc,p.path,p.query,""))
        if p.scheme not in ("http","https") or not p.hostname or p.username or p.password or p.port not in (None,80,443) or len(u)>2048 or any(ord(c)<32 or c.isspace() for c in u):return ""
        host=p.hostname.lower().rstrip(".")
        if host=="localhost" or host.endswith((".localhost",".local",".internal",".home.arpa")):return ""
        try:
            ip=ipaddress.ip_address(host)
            if not ip.is_global or ip.is_multicast:return ""
        except ValueError:pass
        return u
    except (ValueError,TypeError):return ""

def kind_of(url,mime="",medium=""):
    mime=(mime or "").split(";")[0].strip().lower()
    if mime in STREAM_TYPES:return STREAM_TYPES[mime]
    path=urlsplit(url).path.lower()
    if path.endswith(".m3u8"):return "hls"
    if path.endswith(".mpd"):return "dash"
    for k,types in TYPES.items():
        if mime in types:return k
    if mime and mime not in ("application/octet-stream","binary/octet-stream"):return ""
    if medium in TYPES:return medium
    path=urlsplit(url).path.lower()
    for k,ext in EXT.items():
        if any(path.endswith(e) for e in ext):return k
    return ""

def youtube(raw,base=""):
    u=safe_url(raw,base)
    if not u:return ""
    p=urlsplit(u);host=p.hostname.lower();parts=p.path.strip("/").split("/")
    key=""
    if host in ("youtu.be","www.youtu.be"):key=parts[0]
    elif host in ("youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"):
        if p.path=="/watch":key=parse_qs(p.query).get("v",[""])[0]
        elif len(parts)>1 and parts[0] in ("embed","shorts","live"):key=parts[1]
    return "https://www.youtube.com/watch?v="+key if re.fullmatch(r"[A-Za-z0-9_-]{11}",key) else ""

def media_block(kind,url,label=""):
    return {"kind":kind,"url":url,"label":" ".join(str(label or "").split())[:300]}

def bounded(blocks):
    out=[];seen=set();count=0;text_left=MAX_TEXT
    for b in blocks:
        if len(out)>=MAX_BLOCKS:break
        if b.get("kind")=="text":
            text=str(b.get("text",""))[:text_left].strip()
            if text:out.append({"kind":"text","text":text});text_left-=len(text)
        elif count<MAX_MEDIA and b.get("kind") in (*MEDIA_KINDS,"external"):
            u=safe_url(b.get("url"))
            if not u or u in seen:continue
            if b["kind"]=="external":
                u=youtube(u)
                if not u or u in seen:continue
            if b["kind"]=="image":
                from .advanced import image_url_ok
                if not image_url_ok(u):continue
            seen.add(u);out.append(media_block(b["kind"],u,b.get("label")));count+=1
    return out

def encode(blocks):
    return json.dumps(bounded(blocks),ensure_ascii=False,separators=(",",":"))

def decode(raw):
    if not isinstance(raw,str) or len(raw)>MAX_JSON:raise ValueError("Invalid article media")
    try:b=json.loads(raw)
    except (ValueError,RecursionError):raise ValueError("Invalid article media")
    if not isinstance(b,list) or len(b)>MAX_BLOCKS:raise ValueError("Invalid article media")
    for x in b:
        if not isinstance(x,dict):raise ValueError("Invalid article media")
        if x.get("kind")=="text":
            if set(x)!={"kind","text"} or not isinstance(x["text"],str):raise ValueError("Invalid article text")
        elif x.get("kind") in (*MEDIA_KINDS,"external"):
            if set(x)!={"kind","url","label"} or not all(isinstance(v,str) for v in x.values()):raise ValueError("Invalid article media")
        else:raise ValueError("Invalid article block")
    if bounded(b)!=b:raise ValueError("Invalid article media bounds or URL")
    return b

def inner_html(node):
    # Atom XHTML is actual XML children, not escaped HTML. Convert local
    # tag/attribute names to a string consumed only by our block parser.
    def convert(n):
        tag=n.tag.rsplit("}",1)[-1]
        attrs="".join(" "+k.rsplit("}",1)[-1]+'="'+html.escape(v,quote=True)+'"' for k,v in n.attrib.items())
        return "<"+tag+attrs+">"+html.escape(n.text or "")+"".join(convert(x)+html.escape(x.tail or "") for x in n)+"</"+tag+">"
    if not len(node):return node.text or ""
    try:return html.escape(node.text or "")+"".join(convert(x)+html.escape(x.tail or "") for x in node)
    except RecursionError:raise ValueError("Article nesting exceeds limit")

class Blocks(HTMLParser):
    VOID={"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}
    SKIP={"script","style","nav","footer","header","aside","form","noscript","svg","button","object","template"}
    BREAK={"p","div","section","article","main","h1","h2","h3","h4","li","blockquote","pre","figcaption","br","hr"}
    def __init__(self,base,public=False):
        super().__init__(convert_charrefs=True);self.base=base;self.public=public;self.stack=[];self.blocks=[];self.parts=[];self.media_parent=None;self.preferred=False
    def flush(self):
        text=" ".join("".join(self.parts).split());self.parts=[]
        if text and len(self.blocks)<MAX_BLOCKS*2:self.blocks.append((self.preferred,{"kind":"text","text":text[:MAX_TEXT]}))
    def add_media(self,kind,raw,label=""):
        url=youtube(raw,self.base) if kind=="external" else safe_url(raw,self.base)
        if not url:return
        self.flush()
        if len(self.blocks)<MAX_BLOCKS*2:self.blocks.append((self.preferred,media_block(kind,url,label)))
    def handle_starttag(self,tag,attrs):
        a=dict(attrs);parent=self.stack[-1] if self.stack else ("",False,False)
        excluded=parent[1] or tag in self.SKIP or "hidden" in a or a.get("aria-hidden")=="true"
        preferred=parent[2] or tag in ("article","main") or a.get("role")=="main"
        if tag in self.BREAK and not parent[1]:self.flush()
        if tag not in self.VOID:self.stack.append((tag,excluded or tag=="iframe",preferred))
        if excluded:return
        self.preferred=preferred
        if tag=="img":
            try:
                if any(a.get(k) and int(a[k])<=2 for k in ("width","height")):return
            except ValueError:pass
            src=a.get("data-src") or a.get("data-original") or a.get("src")
            if not src and a.get("srcset"):
                choices=a["srcset"].split(",")[0].strip().split();src=choices[0] if choices else ""
            self.add_media("image",src,a.get("alt"))
        elif tag in ("video","audio"):
            self.media_parent={"kind":tag,"added":False}
            src=a.get("src") or a.get("data-src")
            if src:
                k=kind_of(safe_url(src,self.base))
                self.add_media(k if k in STREAMS else tag,src,a.get("title"));self.media_parent["added"]=True
        elif tag=="source" and self.media_parent and not self.media_parent["added"]:
            src=a.get("src")
            k=kind_of(safe_url(src,self.base),a.get("type"))
            if src and (not a.get("type") or k==self.media_parent["kind"] or k in STREAMS):
                self.add_media(k if k in STREAMS else self.media_parent["kind"],src);self.media_parent["added"]=True
        elif tag=="iframe":self.add_media("external",a.get("src"),a.get("title"))
        elif tag=="a":
            u=safe_url(a.get("href"),self.base);kind=kind_of(u)
            if kind in ("video","audio",*STREAMS):self.add_media(kind,u,a.get("title"))
    def handle_startendtag(self,tag,attrs):
        self.handle_starttag(tag,attrs)
        if tag not in self.VOID:self.handle_endtag(tag)
    def handle_data(self,data):
        if not (self.stack and self.stack[-1][1]) and self.media_parent is None:
            self.preferred=self.stack[-1][2] if self.stack else False;self.parts.append(data)
    def handle_endtag(self,tag):
        if tag in self.BREAK and not (self.stack and self.stack[-1][1]):self.flush()
        if tag in ("video","audio"):self.media_parent=None
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i][0]==tag:self.stack=self.stack[:i];break
    def result(self):
        self.flush()
        preferred=[b for p,b in self.blocks if p]
        source=preferred if self.public and sum(len(b.get("text","")) for b in preferred)>=150 else [b for _,b in self.blocks]
        return bounded(source)

def html_blocks(raw,base,public=False):
    p=Blocks(base,public)
    try:p.feed(raw or "");return p.result()
    except (ValueError,IndexError,RecursionError):return []

def entry_blocks(entry,raw,base,link):
    html_base=safe_url(entry.get(XML_BASE),base) or link or base
    blocks=html_blocks(raw,html_base)
    def visit(n,parent_base):
        here=safe_url(n.get(XML_BASE),parent_base) or parent_base
        tag=n.tag.rsplit("}",1)[-1].lower()
        media=n.tag.startswith(MRSS)
        if tag=="enclosure" or tag=="link" and n.get("rel")=="enclosure" or media and tag=="content":
            u=safe_url(n.get("url") or n.get("href"),here);k=kind_of(u,n.get("type"),n.get("medium")) if u else ""
            if k:blocks.append(media_block(k,u,n.get("title")))
        elif media and tag in ("thumbnail","player"):
            if tag=="player":
                u=youtube(n.get("url"),here)
                if u:blocks.append(media_block("external",u))
            else:
                u=safe_url(n.get("url"),here)
                if u:blocks.append(media_block("image",u))
        for child in n:visit(child,here)
    try:visit(entry,base)
    except RecursionError:raise ValueError("Article nesting exceeds limit")
    direct=kind_of(link)
    if direct in ("video","audio",*STREAMS):blocks.append(media_block(direct,link))
    yt=youtube(link)
    if yt:blocks.append(media_block("external",yt))
    return bounded(blocks)


def combined(feed_raw,extracted_raw,content,has_extract):
    feed=decode(feed_raw)
    extracted=decode(extracted_raw)
    if has_extract:
        return bounded((extracted or [{"kind":"text","text":content}])+[b for b in feed if b["kind"]!="text"])
    return feed

def media_key(b):
    return hashlib.sha256((b["kind"]+"\0"+b["url"]).encode()).hexdigest()[:32]
