"""Local reading tools, full-text index, feed health and portable backups."""
import io, json, re, time, warnings
from shared import backup as archive_file
from . import matching
from html.parser import HTMLParser
from urllib.parse import urlsplit, urlunsplit, unquote_plus

# Offline, conservative query stripping. Generic identifiers (id, ref, source,
# token, q, t, s, tag, etc.) are not global trackers. Domain-specific rules
# match DNS label boundaries, not arbitrary substrings.
TRACKERS=frozenset("""
    fbclid gclid dclid msclkid mc_cid mc_eid igshid yclid _hsenc _hsmi mkt_tok
    gclsrc gbraid wbraid gad_source gad_campaignid _ga _gl _gac _gid
    fb_action_ids fb_action_types fb_source fb_ref fbadid
    ttclid twclid li_fat_id sccid rdt_cid epik
    ysclid yadclid _openstat
    vero_id vero_conv ml_subscriber ml_subscriber_hash
    oly_anon_id oly_enc_id rb_clickid wickedid
    bsft_clkid bsft_eid bsft_mid bsft_uid bsft_aaid bsft_ek
    itm_source itm_medium itm_campaign itm_content itm_term
    pk_campaign pk_kwd pk_source pk_medium pk_content pk_cid
    mtm_campaign mtm_source mtm_medium mtm_keyword mtm_content mtm_cid
    mtm_group mtm_placement mtm_clid
    dpg_source dpg_campaign dpg_medium dpg_content
    adj_label adj_campaign adj_creative adjust_campaign adjust_adgroup
    adjust_creative gps_adid unicorn_click_id
    admitad_uid irgwc
    ga_source ga_medium ga_campaign ga_content ga_term
    icid_tracking_id
""".split())
YOUTUBE_HOSTS={"youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtu.be","www.youtu.be"}
YOUTUBE_TRACKERS={"si","is","feature","pp","ab_channel","embeds_referring_euri","embeds_referring_origin"}
DOMAIN_TRACKERS={
    "youtube.com":YOUTUBE_TRACKERS, "youtu.be":YOUTUBE_TRACKERS,
    "instagram.com":{"igsh","igshid"},
    "threads.net":{"xmt"}, "threads.com":{"xmt"},
    "linkedin.com":{"trk","trkinfo","trackingid","lipi","licu"},
    "spotify.com":{"si"},
    "tiktok.com":{"_t","_r","tt_from","share_app_id","share_link_id","sender_device","sender_web_id"},
    "reddit.com":{"share_id","ref_source"}, "redd.it":{"share_id"},
    "pinterest.com":{"epik","nic_v1"}, "pin.it":{"epik"},
    "ebay.com":{"mkcid","mkrid","campid","customid","toolid","mkevt"},
    "ebay.it":{"mkcid","mkrid","campid","customid","toolid","mkevt"},
    "ebay.co.uk":{"mkcid","mkrid","campid","customid","toolid","mkevt"},
    "ebay.de":{"mkcid","mkrid","campid","customid","toolid","mkevt"},
    "ebay.fr":{"mkcid","mkrid","campid","customid","toolid","mkevt"},
}
AMAZON_DOMAINS={"amazon."+suffix for suffix in ("com","it","co.uk","de","fr","es","nl","se","pl","ca","com.au","co.jp","in","com.br","com.mx","ae","sa","sg","com.be","com.tr")}
AMAZON_TRACKERS={"tag","linkcode","linkid","camp","creative","creativeasin","ascsubtag","ref_","ref","pf_rd_p","pf_rd_r","pd_rd_r","pd_rd_w","pd_rd_wg","sp_csd"}
# Do not alter authenticated or signed queries, which may depend on exact
# parameter ordering, escaping and values. Also keep account/action URLs.
PROTECTED_KEYS={"sig","signature","hmac","hash","token","access_token","auth_token","auth","authorization","api_key","apikey","key-pair-id","policy","jwt","expires","expiry","x-amz-signature","x-goog-signature","oauth_token","oauth_signature","code","state","unsubscribe","subscription_token"}
PROTECTED_PATH=re.compile(r"(?:^|[/_.-])(?:unsubscribe|opt[-_]?out|preferences|confirm|activate|verify|verification|reset[-_]?password|password[-_]?reset|oauth2?|login|logout|sign[-_]?in|sign[-_]?out|auth|authenticate)(?:$|[/_.-])",re.I)
RULE_FIELDS=("all","title","body","link","source")
def domain_is(host,domain):
    return host==domain or host.endswith("."+domain)

def clean_link(url):
    try:
        p=urlsplit(url)
        if p.scheme not in ("http","https") or not p.hostname or p.username or p.password:return ""
        if not p.query:return url
        host=p.hostname.lower().rstrip(".")
        parts=p.query.split("&")
        keys=[unquote_plus(part.split("=",1)[0]).lower() for part in parts]
        if (PROTECTED_KEYS.intersection(keys) or any(k.startswith(("x-amz-","x-goog-","oauth_")) for k in keys)
                or PROTECTED_PATH.search(unquote_plus(p.path)) or any("unsubscribe" in k for k in keys)):
            return url
        scoped=set()
        for domain,trackers in DOMAIN_TRACKERS.items():
            if domain_is(host,domain):scoped.update(trackers)
        # Only strip shopping attribution on real Amazon product pages.
        if any(domain_is(host,d) for d in AMAZON_DOMAINS) and re.search(r"/(?:dp|gp/product)/[a-z0-9]{10}(?:/|$)",p.path,re.I):
            scoped.update(AMAZON_TRACKERS)
        if any(domain_is(host,d) for d in ("x.com","twitter.com")) and re.search(r"/status/\d+(?:/|$)",p.path):
            scoped.update(("s","t"))
        kept=[part for part,key in zip(parts,keys) if not (key.startswith("utm_") or key in TRACKERS or key in scoped)]
        if len(kept)==len(parts):return url
        return urlunsplit((p.scheme,p.netloc,p.path,"&".join(part for part in kept if part),p.fragment))
    except ValueError:return ""

def image_url_ok(url):
    p=urlsplit(url)
    return bool(p.hostname) and not re.search(r"(?:^|[/_.-])(?:tracking[-_]?pixel|beacon|spacer|1x1|pixel\.gif)(?:[/_.?-]|$)",p.path.lower())

def compressed_image(raw,icon=False):
    from PIL import Image, ImageOps, features
    with warnings.catch_warnings():
        warnings.simplefilter("error",Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(raw)) as img:
            if img.width*img.height>25_000_000 or min(img.size)<=2:raise ValueError("Image rejected")
            img=ImageOps.exif_transpose(img)
            img.thumbnail((48,48) if icon else (960,720),Image.Resampling.LANCZOS)
            img=img.convert("RGBA" if "A" in img.getbands() else "RGB")
            out=io.BytesIO()
            if features.check("webp"):
                img.save(out,"WEBP",quality=78,method=3)
            elif img.mode=="RGBA" and img.getextrema()[3][0]<255:
                img.save(out,"PNG",optimize=True)
            else:
                img.convert("RGB").save(out,"JPEG",quality=82,optimize=True)
            return out.getvalue()

def schema(c):
    c.execute("CREATE TABLE IF NOT EXISTS reader_history(item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,opened INTEGER NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS reader_extracted(item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,content TEXT NOT NULL)")
    if "blocks" not in [r[1] for r in c.execute("PRAGMA table_info(reader_extracted)")]:
        c.execute("ALTER TABLE reader_extracted ADD COLUMN blocks TEXT NOT NULL DEFAULT '[]'")
    rule_sql="""CREATE TABLE IF NOT EXISTS reader_rules(
        id INTEGER PRIMARY KEY,keyword TEXT NOT NULL,
        mode TEXT NOT NULL CHECK(mode IN ('hide','highlight','notify')),
        kind TEXT NOT NULL DEFAULT 'keyword' CHECK(kind IN ('keyword','regex')),
        field TEXT NOT NULL DEFAULT 'all' CHECK(field IN ('all','title','body','link','source')),
        scope TEXT NOT NULL DEFAULT 'general' CHECK(scope IN ('general','folder','feed')),
        folder_id INTEGER REFERENCES reader_categories(id) ON DELETE CASCADE,
        feed_id INTEGER REFERENCES feeds(id) ON DELETE CASCADE,
        CHECK((scope='general' AND folder_id IS NULL AND feed_id IS NULL) OR
              (scope='folder' AND folder_id IS NOT NULL AND feed_id IS NULL) OR
              (scope='feed' AND feed_id IS NOT NULL AND folder_id IS NULL)))"""
    if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reader_rules'").fetchone():
        columns={r[1] for r in c.execute("PRAGMA table_info(reader_rules)")}
        if not {"scope","folder_id","feed_id"} <= columns:
            c.execute("ALTER TABLE reader_rules RENAME TO reader_rules_legacy")
            c.execute(rule_sql)
            kind="kind" if "kind" in columns else "'keyword'"
            field="field" if "field" in columns else "'all'"
            c.execute("INSERT INTO reader_rules(id,keyword,mode,kind,field) SELECT id,keyword,mode,"+kind+","+field+" FROM reader_rules_legacy")
            c.execute("DROP TABLE reader_rules_legacy")
    else:c.execute(rule_sql)
    # NULL targets denote General, but duplicate general rules are still
    # forbidden. Stable folder/feed IDs survive rename and reorganization.
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS rss_rule_unique ON reader_rules(keyword,mode,kind,field,scope,COALESCE(folder_id,0),COALESCE(feed_id,0))")
    c.execute("CREATE INDEX IF NOT EXISTS rss_rule_mode ON reader_rules(mode,scope)")
    c.execute("CREATE INDEX IF NOT EXISTS rss_rule_folder ON reader_rules(folder_id)")
    c.execute("CREATE INDEX IF NOT EXISTS rss_rule_feed ON reader_rules(feed_id)")
    c.execute("CREATE TABLE IF NOT EXISTS reader_alerts(key TEXT PRIMARY KEY,item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,sent INTEGER NOT NULL DEFAULT 0)")
    c.execute("CREATE INDEX IF NOT EXISTS rss_alert_pending ON reader_alerts(sent,item_id)")
    c.execute("CREATE TABLE IF NOT EXISTS reader_health(feed_id INTEGER PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,failures INTEGER NOT NULL DEFAULT 0,empty INTEGER NOT NULL DEFAULT 0,last_new INTEGER)")
    c.execute("CREATE VIRTUAL TABLE IF NOT EXISTS reader_fts USING fts5(title,summary,content,source,category,subcategory,tokenize='unicode61 remove_diacritics 2')")
    # Reindex only changed rows through fixed triggers; the index can always be rebuilt.
    select="""SELECT i.id,i.title,i.summary,COALESCE(e.content,t.content,''),f.title,f.category,f.subcategory FROM items i JOIN feeds f ON f.id=i.feed_id LEFT JOIN reader_content t ON t.item_id=i.id LEFT JOIN reader_extracted e ON e.item_id=i.id"""
    c.execute("CREATE TRIGGER IF NOT EXISTS rss_fts_insert AFTER INSERT ON items BEGIN INSERT INTO reader_fts(rowid,title,summary,content,source,category,subcategory) "+select+" WHERE i.id=NEW.id; END")
    c.execute("CREATE TRIGGER IF NOT EXISTS rss_fts_delete AFTER DELETE ON items BEGIN DELETE FROM reader_fts WHERE rowid=OLD.id; END")
    for table,key,events in [("items","id",["UPDATE OF title,summary"]),("reader_content","item_id",["INSERT","UPDATE"]),("reader_extracted","item_id",["INSERT","UPDATE"]),("feeds","id",["UPDATE OF title,category,subcategory"])]:
        where="i.feed_id=NEW.id" if table=="feeds" else "i.id=NEW."+key
        for n,event in enumerate(events):
            c.execute("CREATE TRIGGER IF NOT EXISTS rss_fts_"+table+str(n)+" AFTER "+event+" ON "+table+" BEGIN DELETE FROM reader_fts WHERE rowid IN (SELECT i.id FROM items i WHERE "+where+"); INSERT INTO reader_fts(rowid,title,summary,content,source,category,subcategory) "+select+" WHERE "+where+"; END")
    c.execute("INSERT INTO reader_fts(rowid,title,summary,content,source,category,subcategory) "+select+" WHERE NOT EXISTS(SELECT 1 FROM reader_fts z WHERE z.rowid=i.id)")
    c.execute("CREATE INDEX IF NOT EXISTS rss_item_url ON items(url)")
    c.execute("CREATE INDEX IF NOT EXISTS rss_feed_read ON items(feed_id,read,published)")
    c.execute("CREATE INDEX IF NOT EXISTS rss_history_opened ON reader_history(opened)")

def viewed(c,item):
    c.execute("INSERT INTO reader_history VALUES(?,?) ON CONFLICT(item_id) DO UPDATE SET opened=excluded.opened",(item,int(time.time())))

def rule_scope(c,d):
    scope=d.get("scope","general")
    folder,feed=d.get("folder_id"),d.get("feed_id")
    if scope=="general" and folder is None and feed is None:return scope,None,None
    if scope=="folder" and type(folder) is int and folder>0 and feed is None:
        if c.execute("SELECT 1 FROM reader_categories WHERE id=?",(folder,)).fetchone():return scope,folder,None
        raise ValueError("Folder no longer exists")
    if scope=="feed" and type(feed) is int and feed>0 and folder is None:
        if c.execute("SELECT 1 FROM feeds WHERE id=?",(feed,)).fetchone():return scope,None,feed
        raise ValueError("Feed no longer exists")
    raise ValueError("Invalid rule scope")

def rule(c,d):
    if d.get("remove"):
        c.execute("DELETE FROM reader_rules WHERE id=?",(int(d["id"]),))
    else:
        kind=d.get("kind","keyword");field=d.get("field","all")
        if field not in RULE_FIELDS:raise ValueError("Invalid match field")
        term=str(d.get("keyword",""));mode=d.get("mode")
        if kind=="keyword":term=" ".join(term.split())
        matching.validate(term,kind)
        if mode not in ("hide","highlight","notify"):raise ValueError("Invalid rule action")
        scope,folder,feed=rule_scope(c,d)
        values=(term,mode,kind,field,scope,folder,feed)
        if d.get("id") is not None:
            current=c.execute("SELECT 1 FROM reader_rules WHERE id=?",(int(d["id"]),)).fetchone()
            if not current:raise ValueError("Rule no longer exists")
            duplicate=c.execute("SELECT 1 FROM reader_rules WHERE id<>? AND keyword=? AND mode=? AND kind=? AND field=? AND scope=? AND folder_id IS ? AND feed_id IS ?",(int(d["id"]),*values)).fetchone()
            if duplicate:raise ValueError("Rule already exists")
            c.execute("UPDATE reader_rules SET keyword=?,mode=?,kind=?,field=?,scope=?,folder_id=?,feed_id=? WHERE id=?",(*values,int(d["id"])))
        else:
            c.execute("INSERT OR IGNORE INTO reader_rules(keyword,mode,kind,field,scope,folder_id,feed_id) VALUES(?,?,?,?,?,?,?)",values)
    return {"rules":[dict(r) for r in c.execute("SELECT * FROM reader_rules ORDER BY id")]}

def note_health(c,fid,new=None):
    if new is None:
        c.execute("INSERT INTO reader_health(feed_id,failures) VALUES(?,1) ON CONFLICT(feed_id) DO UPDATE SET failures=MIN(12,failures+1)",(fid,))
    else:
        c.execute("INSERT INTO reader_health(feed_id,failures,empty,last_new) VALUES(?,0,?,?) ON CONFLICT(feed_id) DO UPDATE SET failures=0,empty=CASE WHEN excluded.last_new IS NOT NULL THEN 0 ELSE MIN(12,empty+1) END,last_new=COALESCE(excluded.last_new,last_new)",(fid,0 if new else 1,int(time.time()) if new else None))

def interval_seconds(base,failures,empty,adaptive,publication_gap=0):
    seconds=base*60
    if failures:return max(seconds,min(86400,max(seconds,900)*2**min(failures-1,7)))
    if adaptive:return max(seconds,min(21600,max(seconds,publication_gap//4)*2**min(empty//3,4)))
    return seconds

class Readable(HTMLParser):
    """Best-effort extraction of public HTML, without script execution."""
    def __init__(self):
        super().__init__(convert_charrefs=True);self.stack=[];self.blocks=[];self.current=None;self.preferred=False
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs);void=tag in ("area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr")
        parent=self.stack[-1] if self.stack else ("",False,False)
        excluded=parent[1] or tag in ("script","style","nav","footer","header","aside","form","noscript","iframe","svg","button") or attrs.get("aria-hidden")=="true" or "hidden" in attrs
        preferred=parent[2] or tag in ("article","main") or attrs.get("role")=="main"
        if not void:self.stack.append((tag,excluded,preferred))
        if excluded:return
        if tag in ("p","h2","h3","h4","blockquote","li","pre"):
            self.flush();self.current=[];self.preferred=preferred
        elif tag=="br" and self.current is not None:self.current.append(" ")
    def handle_data(self,s):
        if self.current is not None and not (self.stack and self.stack[-1][1]):self.current.append(s)
    def handle_endtag(self,tag):
        if tag in ("p","h2","h3","h4","blockquote","li","pre"):self.flush()
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i][0]==tag:self.stack=self.stack[:i];break
    def flush(self):
        if self.current is not None:
            t=" ".join("".join(self.current).split())
            if len(t)>=25:self.blocks.append((self.preferred,t))
        self.current=None
    def result(self):
        self.flush()
        preferred=[t for p,t in self.blocks if p]
        texts=preferred if sum(map(len,preferred))>=150 else [t for _,t in self.blocks]
        return "\n\n".join(dict.fromkeys(texts))[:30000]

def extract_html(raw):
    p=Readable();p.feed(raw.decode("utf-8",errors="replace"));result=p.result()
    if len(result)<150:raise ValueError("No readable public article found")
    return result

# Fixed data tables, excluding the derived full-text index and disposable image cache.
TABLES=("feeds","items","reader_preferences","reader_categories","reader_bookmarks","reader_content","reader_validators","reader_history","reader_extracted","reader_rules","reader_health")
BACKUP_FORMAT="local-rss-backup"
def export_backup(c,file=None):
    archive_file.snapshot(c)
    if file is not None:return archive_file.write(file,c,BACKUP_FORMAT,TABLES)
    return {"format":"local-rss-backup","version":1,"tables":{t:[dict(r) for r in c.execute("SELECT * FROM "+t)] for t in TABLES}}
def restore_backup(c,d,check_url):
    if d.get("format")!="local-rss-backup" or d.get("version")!=1 or not isinstance(d.get("tables"),dict):raise ValueError("Unsupported RSS backup")
    tables=d["tables"]
    if set(tables)!=set(TABLES):raise ValueError("Incomplete RSS backup")
    if not c.in_transaction:c.execute("BEGIN IMMEDIATE")
    c.execute("DELETE FROM reader_alerts")
    for t in reversed(TABLES):c.execute("DELETE FROM "+t)
    legacy_media=False
    for t in TABLES:
        cols=[r[1] for r in c.execute("PRAGMA table_info("+t+")")]
        rows=tables[t]
        insert="INSERT INTO "+t+"("+",".join(cols)+") VALUES("+",".join("?" for _ in cols)+")"
        for row in archive_file.rows(rows):
            if t=="reader_rules" and isinstance(row,dict):
                legacy={"id","keyword","mode"}
                if legacy<=set(row)<=legacy|{"kind","field"}:
                    row={"kind":"keyword","field":"all",**row,"scope":"general","folder_id":None,"feed_id":None}
            if t in ("reader_content","reader_extracted") and isinstance(row,dict):
                if "blocks" not in row:legacy_media=True
                row={"blocks":"[]",**row}
                from . import media_content
                media_content.decode(row["blocks"])
            if t=="feeds" and isinstance(row,dict):row={"source_kind":"rss","source_rule":"",**row}
            if not isinstance(row,dict) or set(row)!=set(cols) or any(not isinstance(v,(str,int,type(None))) for v in row.values()):raise ValueError("Invalid backup row")
            if t=="reader_rules":
                matching.validate(row["keyword"],row["kind"])
                if row["field"] not in RULE_FIELDS:raise ValueError("Invalid match field")
                rule_scope(c,row)
            if t=="feeds":
                from . import generated
                check_url(row["url"]);generated.validate(row["source_kind"],row["source_rule"])
            if t=="reader_preferences":
                from .features import OPTIONS
                if row["key"] not in OPTIONS or type(row["value"]) is not int or row["value"] not in OPTIONS[row["key"]]:raise ValueError("Invalid backup preference")
            if t=="items":
                if row["url"]:
                    url=clean_link(row["url"])
                    if not url:raise ValueError("Invalid article URL")
                    row={**row,"url":url}
                if row["image"]:check_url(row["image"])
            c.execute(insert,[row[k] for k in cols])
    if legacy_media:c.execute("UPDATE reader_validators SET etag=NULL,modified=NULL")
    if c.execute("PRAGMA foreign_key_check").fetchone():raise ValueError("Invalid backup references")
    return {"feeds":len(tables["feeds"]),"articles":len(tables["items"])}
