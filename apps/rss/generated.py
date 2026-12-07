"""Website feed extraction. No browser, network or executable markup here."""
from collections import defaultdict
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit
import re
import xml.etree.ElementTree as ET
from shared.public_http import checked_url
from .advanced import clean_link

KINDS=("rss","static","javascript")
VOID=set("area base br col embed hr img input link meta param source track wbr".split())
IGNORE=set("script style template noscript svg iframe object nav footer aside form button".split())
HEADINGS={"h1","h2","h3","h4","h5","h6"}
MAX_NODES=60000
MAX_GROUPS=12
MAX_ITEMS=200

def norm(s,n=300):return " ".join(str(s or "").split())[:n]

class Node:
    __slots__=("tag","a","parent","children","parts")
    def __init__(self,tag,a,parent=None):
        self.tag=tag;self.a=a;self.parent=parent;self.children=[];self.parts=[]
    def walk(self):
        stack=[self]
        while stack:
            n=stack.pop();yield n;stack.extend(reversed(n.children))
    def text(self,n=800):
        return norm(" ".join(" ".join(x.parts) for x in self.walk()),n)
    def signature(self):
        # CSS-like stable identifiers; never evaluate user input as code.
        cls=sorted(x for x in self.a.get("class","").split() if re.fullmatch(r"[A-Za-z_][\w-]{0,80}",x) and not re.search(r"\d{3,}",x))[:3]
        return self.tag+("."+ ".".join(cls) if cls else "")
    def key(self):
        path=[];n=self
        while n and len(path)<8:
            path.append(n.signature());n=n.parent
        return ">".join(reversed(path))

class DOM(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.root=Node("document",{});self.stack=[self.root];self.count=0;self.skip=[]
    def handle_starttag(self,tag,attrs):
        if self.skip:
            if tag not in VOID:self.skip.append(tag)
            return
        a={k:v or "" for k,v in attrs}
        if tag in IGNORE or a.get("role") in ("navigation","banner","contentinfo","menu") or "hidden" in a or a.get("aria-hidden")=="true":
            if tag not in VOID:self.skip.append(tag)
            return
        self.count+=1
        if self.count>MAX_NODES or len(self.stack)>128:raise ValueError("Website structure exceeds extraction budget")
        # Handle common omitted closing tags in real pages.
        if tag in ("li","p","dt","dd") and self.stack[-1].tag==tag:self.stack.pop()
        parent=self.stack[-1];n=Node(tag,a,parent);parent.children.append(n)
        if tag not in VOID:self.stack.append(n)
    def handle_startendtag(self,tag,attrs):
        self.handle_starttag(tag,attrs)
        if tag not in VOID:self.handle_endtag(tag)
    def handle_endtag(self,tag):
        if self.skip:
            if tag in self.skip:
                i=len(self.skip)-1-self.skip[::-1].index(tag);del self.skip[i:]
            return
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i].tag==tag:del self.stack[i:];break
    def handle_data(self,data):
        if not self.skip:self.stack[-1].parts.append(data)

def link(base,value):
    if not value:return ""
    try:
        u=urljoin(base,value).split("#",1)[0];checked_url(u);return clean_link(u)
    except (ValueError,TypeError):return ""

def article(n,base):
    nodes=[]
    for child in n.walk():
        nodes.append(child)
        if len(nodes)>768:return None
    headings=[h for h in nodes if h.tag in HEADINGS]
    anchors=[a for a in nodes if a.tag=="a" and a.a.get("href")]
    candidates=[]
    for a in anchors[:128]:
        u=link(base,a.a["href"])
        if not u or u==link(base,base):continue
        text=a.text()
        h=next((x for x in a.walk() if x.tag in HEADINGS),None)
        parent=a.parent
        while parent and parent is not n and parent.tag not in HEADINGS:parent=parent.parent
        if h:text=h.text()
        elif parent and parent.tag in HEADINGS:text=parent.text()
        elif not text:text=norm(a.a.get("aria-label") or a.a.get("title"))
        if len(text)<8 or text.lower() in ("read more","continue reading","learn more","leggi tutto","read article"):continue
        score=100 if h or parent and parent.tag in HEADINGS else 0
        score+=min(len(text),100)/10
        if urlsplit(u).hostname==urlsplit(base).hostname:score+=10
        candidates.append((score,text,u))
    if not candidates:return None
    score,title,url=max(candidates)
    if headings and score<100:
        heading=max((h.text() for h in headings),key=len,default="")
        if len(heading)>=8:title=heading;score+=60
    description=max((p.text() for p in nodes if p.tag=="p"),key=len,default="")
    img=next((link(base,i.a.get("data-src") or i.a.get("data-lazy-src") or i.a.get("src")) for i in nodes if i.tag=="img" and (i.a.get("src") or i.a.get("data-src"))),"")
    stamp=next((norm(i.a.get("datetime"),100) for i in nodes if i.tag=="time" and i.a.get("datetime")),"")
    return {"title":title,"url":url,"summary":description[:800],"image":img,"date":stamp},score+(30 if n.tag=="article" else 0)+(5 if description else 0)

def extract(raw,base,rule=None):
    if not isinstance(raw,(str,bytes)):raise ValueError("Invalid website document")
    parser=DOM();parser.feed(raw.decode("utf-8","replace") if isinstance(raw,bytes) else raw);parser.close()
    nodes=list(parser.root.walk())
    title=next((n.text(160) for n in nodes if n.tag=="title"),"") or urlsplit(base).hostname
    groups=defaultdict(list)
    for n in nodes:
        if n.tag in ("article","li","section","div","tr","a") and n.parent:
            groups[n.key()].append(n)
    ranked=[]
    for key,group in groups.items():
        if rule is not None and key!=rule:continue
        if rule is None and len(group)<2:continue
        items={};scores=[]
        for n in group[:MAX_ITEMS]:
            v=article(n,base)
            if v:
                item,score=v
                if item["url"] not in items:items[item["url"]]=item;scores.append(score)
        if rule is not None:
            if items:return title,[{"rule":key,"items":list(items.values())}]
            continue
        if len(items)<2 or len(items)<len(group[:MAX_ITEMS])*.5:continue
        # Reject ordinary link lists without article evidence. Semantic
        # headings/article wrappers or descriptive text must be present.
        if sum(scores)/len(scores)<55:continue
        ranked.append((sum(scores)/len(scores)+min(len(items),30),key,list(items.values())))
    ranked.sort(key=lambda x:(-x[0],x[1]))
    result=[];seen=set()
    for _,key,items in ranked:
        signature=frozenset(i["url"] for i in items)
        if signature in seen:continue
        seen.add(signature);result.append({"rule":key,"items":items})
        if len(result)>=MAX_GROUPS:break
    return title,result

def validate(kind,rule):
    if kind not in KINDS or not isinstance(rule,str) or len(rule)>2048 or (kind=="rss")!= (rule==""):raise ValueError("Invalid feed source")

def feed_xml(title,base,items):
    root=ET.Element("rss",version="2.0",attrib={"xmlns:media":"http://search.yahoo.com/mrss/"})
    ch=ET.SubElement(root,"channel");ET.SubElement(ch,"title").text=title;ET.SubElement(ch,"link").text=base
    ET.SubElement(ch,"description").text="Generated website feed"
    for item in items:
        e=ET.SubElement(ch,"item")
        for tag,k in (("title","title"),("link","url"),("guid","url"),("description","summary"),("pubDate","date")):
            if item.get(k):ET.SubElement(e,tag).text=item[k]
        if item.get("image"):ET.SubElement(e,"media:thumbnail",url=item["image"])
    return ET.tostring(root,encoding="utf-8")
