"""Reader metadata, category organization, search and preferences."""
import time
import re
from . import advanced
import xml.etree.ElementTree as ET

DEFAULTS = {"foreground":15,"background":0,"retention":250,"days":0,"image_mb":40,"images":1,"adaptive":1,"wifi_only":0,"charging_only":0,"dedup":1,"layout":0,"auto_extract":0}
OPTIONS = {"foreground":range(0,10081),"background":range(0,10081),"retention":range(1,10001),"days":range(0,36501),"image_mb":range(0,201),**{k:(0,1) for k in ("images","adaptive","wifi_only","charging_only","dedup","layout","auto_extract")}}
def schema(c):
    c.execute("CREATE TABLE IF NOT EXISTS reader_preferences(key TEXT PRIMARY KEY,value INTEGER NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS reader_categories(id INTEGER PRIMARY KEY,category TEXT NOT NULL,subcategory TEXT NOT NULL DEFAULT '',position INTEGER NOT NULL DEFAULT 0,UNIQUE(category,subcategory))")
    c.execute("CREATE TABLE IF NOT EXISTS reader_bookmarks(item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, saved INTEGER NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS reader_content(item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,content TEXT NOT NULL,video INTEGER NOT NULL DEFAULT 0)")
    if "blocks" not in [r[1] for r in c.execute("PRAGMA table_info(reader_content)")]:
        c.execute("ALTER TABLE reader_content ADD COLUMN blocks TEXT NOT NULL DEFAULT '[]'")
        if c.execute("SELECT 1 FROM sqlite_master WHERE name='reader_validators'").fetchone():
            c.execute("UPDATE reader_validators SET etag=NULL,modified=NULL")
    c.execute("CREATE TABLE IF NOT EXISTS reader_validators(feed_id INTEGER PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,url TEXT,etag TEXT,modified TEXT,last_attempt INTEGER)")
    c.execute("INSERT OR IGNORE INTO reader_categories(category,subcategory) SELECT DISTINCT category,'' FROM feeds")
    c.execute("INSERT OR IGNORE INTO reader_categories(category,subcategory) SELECT DISTINCT category,subcategory FROM feeds WHERE subcategory<>''")
def preferences(c):
    return {**DEFAULTS,**{r[0]:r[1] for r in c.execute("SELECT key,value FROM reader_preferences") if r[0] in DEFAULTS}}
def settings(c,d):
    for key,allowed in OPTIONS.items():
        if key in d:
            v=d[key]
            if type(v) is not int or v not in allowed:raise ValueError("Invalid "+key)
            c.execute("INSERT OR REPLACE INTO reader_preferences VALUES(?,?)",(key,v))
    return preferences(c)
def ensure(c,category,subcategory=""):
    for a,b in [(category,"")]+([(category,subcategory)] if subcategory else []):
        c.execute("INSERT OR IGNORE INTO reader_categories(category,subcategory,position) VALUES(?,?,(SELECT COALESCE(MAX(position),0)+1 FROM reader_categories))",(a,b))
def categories(c):
    return [dict(r) for r in c.execute("SELECT * FROM reader_categories ORDER BY position,id")]
def name(s):
    return " ".join(str(s or "").split())[:200]
def category_action(c,d):
    action=d["operation"];cat=name(d.get("category"));sub=name(d.get("subcategory"))
    if not cat:raise ValueError("Category name required")
    if action=="add":
        ensure(c,cat,sub)
    elif action=="rename":
        new=name(d.get("name"))
        if not new:raise ValueError("Name required")
        if sub:
            c.execute("UPDATE reader_categories SET subcategory=? WHERE category=? AND subcategory=?",(new,cat,sub))
            c.execute("UPDATE feeds SET subcategory=? WHERE category=? AND subcategory=?",(new,cat,sub))
        else:
            c.execute("UPDATE reader_categories SET category=? WHERE category=?",(new,cat))
            c.execute("UPDATE feeds SET category=? WHERE category=?",(new,cat))
    elif action=="move":
        siblings=[r for r in categories(c) if r["category"]==cat and r["subcategory"]] if sub else [r for r in categories(c) if not r["subcategory"]]
        idx=next((i for i,r in enumerate(siblings) if r["category"]==cat and r["subcategory"]==sub),-1)
        target=idx+int(d["direction"])
        if idx>=0 and 0<=target<len(siblings):
            siblings[idx],siblings[target]=siblings[target],siblings[idx]
            for i,r in enumerate(siblings):c.execute("UPDATE reader_categories SET position=? WHERE id=?",(i+1,r["id"]))
    elif action=="remove":
        # Move subscriptions rather than deleting any feed or article.
        if sub:
            c.execute("UPDATE feeds SET subcategory='' WHERE category=? AND subcategory=?",(cat,sub))
            c.execute("DELETE FROM reader_categories WHERE category=? AND subcategory=?",(cat,sub))
        else:
            if cat=="Uncategorized":raise ValueError("Uncategorized is the fallback category")
            ensure(c,"Uncategorized")
            c.execute("UPDATE feeds SET category='Uncategorized',subcategory='' WHERE category=?",(cat,))
            c.execute("DELETE FROM reader_categories WHERE category=?",(cat,))
    else:raise ValueError("Unknown category operation")
    return {"ok":True}
def bookmark(c,d):
    item=int(d["id"])
    if not c.execute("SELECT 1 FROM items WHERE id=?",(item,)).fetchone():raise ValueError("Article not found")
    if d.get("saved",True):c.execute("INSERT OR REPLACE INTO reader_bookmarks VALUES(?,?)",(item,int(time.time())))
    else:c.execute("DELETE FROM reader_bookmarks WHERE item_id=?",(item,))
    return {"ok":True}
BODY="i.summary||' '||COALESCE(e.content,t.content,'')"
TEXT="i.title||' '||"+BODY+"||' '||f.title"
RULE_TEXT="CASE r.field WHEN 'title' THEN i.title WHEN 'body' THEN "+BODY+" WHEN 'link' THEN i.url WHEN 'source' THEN f.title ELSE "+TEXT+" END"
FIELDS="i.id,i.feed_id,i.title,i.url,i.summary,i.published,i.added,i.read,i.image,CASE WHEN b.item_id IS NULL THEN 0 ELSE 1 END bookmarked,COALESCE(t.video,0) video"
JOINS=" FROM items i JOIN feeds f ON f.id=i.feed_id LEFT JOIN reader_bookmarks b ON b.item_id=i.id LEFT JOIN reader_content t ON t.item_id=i.id LEFT JOIN reader_extracted e ON e.item_id=i.id LEFT JOIN reader_history h ON h.item_id=i.id"
# Parent folder rules cover all descendants; a subfolder rule is exact.
# CASE keeps expensive regex matching out of unrelated subscriptions.
RULE_SCOPE="""(r.scope='general' OR (r.scope='feed' AND r.feed_id=f.id) OR
    (r.scope='folder' AND EXISTS(SELECT 1 FROM reader_categories rc
        WHERE rc.id=r.folder_id AND rc.category=f.category
        AND (rc.subcategory='' OR rc.subcategory=f.subcategory))))"""
RULE_MATCH="CASE WHEN "+RULE_SCOPE+" THEN rss_matches(r.keyword,r.kind,"+RULE_TEXT+") ELSE 0 END=1"
HIGHLIGHT="EXISTS(SELECT 1 FROM reader_rules r WHERE r.mode='highlight' AND "+RULE_MATCH+")"
HIDE="NOT EXISTS(SELECT 1 FROM reader_rules r WHERE r.mode='hide' AND "+RULE_MATCH+")"
NOTIFY="EXISTS(SELECT 1 FROM reader_rules r WHERE r.mode='notify' AND "+RULE_MATCH+")"
def query(c,d):
    where=[];params=[]
    if d.get("bookmarked"):where.append("b.item_id IS NOT NULL")
    if d.get("history"):where.append("h.item_id IS NOT NULL")
    anchor=int(d.get("anchor") or 0)
    if d.get("unread"):
        if anchor:
            where.append("(i.read=0 OR i.id=?)");params.append(anchor)
        else:where.append("i.read=0")
    if not (d.get("history") or d.get("bookmarked") or d.get("include_hidden")):where.append(HIDE)
    for key in ("category","subcategory"):
        if key in d or (key=="subcategory" and "category" in d):
            where.append("f."+key+"=?");params.append(d.get(key,""))
    words=re.findall(r"[^\W_]+",name(d.get("q")),flags=re.UNICODE)[:12]
    if words:
        where.append("i.id IN (SELECT rowid FROM reader_fts WHERE reader_fts MATCH ?)")
        params.append(" AND ".join('"'+w.replace('"','""')+'"' for w in words))
    elif d.get("q"):where.append("0")
    clause=" WHERE "+" AND ".join(where) if where else ""
    fields=(FIELDS.replace("i.summary,","SUBSTR(i.summary,1,181) summary,") if d.get("preview") else FIELDS)+",f.title source,h.opened,"+HIGHLIGHT+" highlighted"
    dedup=preferences(c)["dedup"] and not (d.get("history") or d.get("bookmarked"))
    if dedup:
        fields+=",ROW_NUMBER() OVER(PARTITION BY CASE WHEN i.url<>'' THEN i.url ELSE 'id:'||i.id END ORDER BY i.read ASC,bookmarked DESC,COALESCE(i.published,i.added) DESC,i.id DESC) dup_rank"
        # Window expressions use the underlying bookmark column, not the select-list alias.
        fields=fields.replace("i.read ASC,bookmarked DESC","i.read ASC,(b.item_id IS NOT NULL) DESC")
        if anchor:fields=fields.replace("ORDER BY i.read ASC",f"ORDER BY CASE WHEN i.id={anchor} THEN 0 ELSE 1 END,i.read ASC")
    base="WITH filtered AS (SELECT "+fields+JOINS+clause+") "
    extra=" WHERE dup_rank=1" if dedup else ""
    order={"oldest":"COALESCE(published,added),id","source":"source COLLATE NOCASE,COALESCE(published,added) DESC,id DESC","newest":"COALESCE(published,added) DESC,id DESC"}.get(d.get("sort"),"COALESCE(published,added) DESC,id DESC")
    if d.get("history") and not d.get("sort"):order="opened DESC,id DESC"
    if anchor:
        # Keep the opened article as an anchor even after it was marked read.
        # Neighbours use the same filter/order as the originating list.
        row=c.execute(base+", neighbors AS (SELECT id,LAG(id) OVER (ORDER BY "+order+") previous,LEAD(id) OVER (ORDER BY "+order+") next FROM filtered"+extra+") SELECT previous,next FROM neighbors WHERE id=?",params+[anchor]).fetchone()
        return dict(row) if row else {"previous":None,"next":None}
    total=c.execute(base+"SELECT COUNT(*) FROM filtered"+extra,params).fetchone()[0]
    limit=min(100,max(1,int(d.get("limit",40))));offset=max(0,int(d.get("offset",0)))
    items=[dict(r) for r in c.execute(base+"SELECT * FROM filtered"+extra+" ORDER BY "+order+" LIMIT ? OFFSET ?",params+[limit,offset])]
    return {"items":items,"total":total}
def article(c,d):
    if "alert" in d and not c.execute("SELECT 1 FROM reader_alerts WHERE key=? AND item_id=?",(str(d["alert"]),int(d["id"]))).fetchone():
        raise ValueError("This notification's article is no longer available")
    r=c.execute("SELECT "+FIELDS+",COALESCE(e.content,t.content,i.summary) content,COALESCE(t.blocks,'[]') feed_blocks,COALESCE(e.blocks,'[]') extracted_blocks,(e.item_id IS NOT NULL) extracted,f.title source,f.category,f.subcategory"+JOINS+" WHERE i.id=?",(int(d["id"]),)).fetchone()
    if not r:raise ValueError("Article not found")
    result=dict(r)
    from . import media_content
    result["blocks"]=media_content.combined(result.pop("feed_blocks"),result.pop("extracted_blocks"),result["content"],result["extracted"])
    # Older stored items may predate structured YouTube media blocks.
    video_url=media_content.youtube(result["url"])
    if video_url and not any(b["kind"]=="external" and b["url"]==video_url for b in result["blocks"]):
        result["blocks"]=media_content.bounded([media_content.media_block("external",video_url),*result["blocks"]])
    for block in result["blocks"]:
        if block["kind"] in media_content.MEDIA_KINDS:block["key"]=media_content.media_key(block)
    advanced.viewed(c,r["id"])
    # Neighbors in the same category/subcategory in chronological order.
    stamp=r["published"] or r["added"]
    for label,op,order in (("previous",">","ASC"),("next","<","DESC")):
        x=c.execute("SELECT i.id"+JOINS+" WHERE "+HIDE+" AND f.category=? AND f.subcategory=? AND (COALESCE(i.published,i.added),i.id) "+op+" (?,?) ORDER BY COALESCE(i.published,i.added) "+order+",i.id "+order+" LIMIT 1",(r["category"],r["subcategory"],stamp,r["id"])).fetchone()
        result[label]=x[0] if x else None
    return result
def export_opml(c):
    root=ET.Element("opml",version="2.0");head=ET.SubElement(root,"head");ET.SubElement(head,"title").text="Local RSS";body=ET.SubElement(root,"body")
    nodes={}
    for r in categories(c):
        cat,sub=r["category"],r["subcategory"]
        if not sub:nodes[(cat,"")]=ET.SubElement(body,"outline",text=cat,title=cat)
    for r in categories(c):
        cat,sub=r["category"],r["subcategory"]
        if sub:nodes[(cat,sub)]=ET.SubElement(nodes[(cat,"")],"outline",text=sub,title=sub)
    for f in c.execute("SELECT * FROM feeds ORDER BY title"):
        parent=nodes.get((f["category"],f["subcategory"]),body)
        attrs={"text":f["title"],"title":f["title"],"type":"rss","xmlUrl":f["url"]}
        if f["source_kind"]!="rss":attrs.update(htmlUrl=f["url"],mnmlSource=f["source_kind"],mnmlRule=f["source_rule"])
        ET.SubElement(parent,"outline",**attrs)
    return {"xml":ET.tostring(root,encoding="unicode",xml_declaration=True)}
def import_opml(c,d,check_url):
    xml=d.get("xml","")
    if not isinstance(xml,str) or len(xml.encode())>1024*1024 or "<!DOCTYPE" in xml.upper() or "<!ENTITY" in xml.upper():raise ValueError("Invalid OPML size or declaration")
    try:root=ET.fromstring(xml)
    except ET.ParseError:raise ValueError("Invalid OPML")
    if root.tag.lower()!="opml":raise ValueError("Not an OPML file")
    result={"added":0,"existing":0,"skipped":0}
    def visit(n,parts):
        for x in n:
            if x.tag.lower()!="outline":continue
            url=x.get("xmlUrl")
            title=name(x.get("title") or x.get("text"))
            if url:
                try:check_url(url)
                except ValueError:result["skipped"]+=1;continue
                cat=parts[0] if parts else "Uncategorized";sub=" / ".join(parts[1:])[:200]
                ensure(c,cat,sub)
                from . import generated
                kind=x.get("mnmlSource","rss");rule=x.get("mnmlRule","")
                try:generated.validate(kind,rule)
                except ValueError:result["skipped"]+=1;continue
                cur=c.execute("INSERT OR IGNORE INTO feeds(url,title,category,subcategory,source_kind,source_rule) VALUES(?,?,?,?,?,?)",(url,title or url,cat,sub,kind,rule))
                result["added" if cur.rowcount else "existing"]+=1
            elif len(parts)<16:
                next_parts=parts+[title or "Uncategorized"]
                if len(next_parts)<=2:ensure(c,next_parts[0],next_parts[1] if len(next_parts)==2 else "")
                visit(x,next_parts)
    body=root.find("body")
    if body is None:raise ValueError("OPML has no body")
    visit(body,[])
    return result
