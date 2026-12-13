"""Temporary, Wi-Fi-only Planner HTTPS transport. Native service owns admission and approval."""
import hashlib
import hmac
import ipaddress
import json
import re
import secrets
import ssl
import threading
import time
import sqlite3
from pathlib import Path
from http.server import HTTPServer,BaseHTTPRequestHandler
from . import planner

class Denied(Exception):pass
class Conflict(Exception):pass

def elapsed():
    return time.clock_gettime(time.CLOCK_BOOTTIME) if hasattr(time,"CLOCK_BOOTTIME") else time.monotonic()

def digest(s):
    if not isinstance(s,str) or len(s)>256:raise Denied()
    return hashlib.sha256(s.encode()).digest()

def same(a,b):
    return a is not None and hmac.compare_digest(a,digest(b))

class Pairing:
    def __init__(self,clock=elapsed):
        self.clock=clock;self.lock=threading.RLock();self.reset()
    def reset(self):
        with self.lock:
            self.challenge=self.session=None
            self.wait_until=self.approval_until=self.expires=0
            self.code=None;self.peer=None;self.approved=False;self.minutes=60
    def begin(self,minutes=60):
        if type(minutes) is not int or not 1<=minutes<=1440:raise ValueError("Invalid session duration")
        with self.lock:
            if self.status()["state"]!="off":raise Denied()
            self.reset();self.minutes=minutes;self.wait_until=self.clock()+120
    def claim(self,peer=None):
        with self.lock:
            if self.status()["state"]!="waiting":raise Denied()
            self.wait_until=0
            challenge=secrets.token_urlsafe(32);self.challenge=digest(challenge)
            self.code=f"{secrets.randbelow(100):02d}";self.peer=peer;self.approval_until=self.clock()+60
            return challenge,self.code
    def pending(self):
        with self.lock:
            if self.challenge and not self.approved and self.clock()<self.approval_until:
                # A native prompt must bind its result to this exact digest.
                return self.challenge.hex(),self.code
            raise Denied()
    def approve_fingerprint(self,binding,code,*,fingerprint_verified=False):
        with self.lock:
            if fingerprint_verified is not True or not self.challenge or self.approved or self.clock()>=self.approval_until or not isinstance(binding,str) or not hmac.compare_digest(self.challenge.hex(),binding):raise Denied()
            if not isinstance(code,str) or not hmac.compare_digest(self.code,code):
                self.reset()
                raise Denied("Code mismatch. Start a new connection.")
            self.approved=True;self.code=None
    def poll(self,challenge):
        with self.lock:
            if not same(self.challenge,challenge) or self.clock()>=self.approval_until:raise Denied()
            if not self.approved:return None
            session=secrets.token_urlsafe(32);self.session=digest(session);self.challenge=None;self.peer=None;self.expires=self.clock()+self.minutes*60
            return session
    def status(self):
        with self.lock:
            now=self.clock()
            if self.session and now<self.expires:return {"state":"connected","remaining":int(self.expires-now)}
            if self.challenge and now<self.approval_until:
                return {"state":"approved" if self.approved else "pending","remaining":int(self.approval_until-now),**({} if self.approved else {"binding":self.challenge.hex(),"peer":self.peer})}
            if now<self.wait_until:return {"state":"waiting","remaining":int(self.wait_until-now)}
            return {"state":"off"}
    def authorized(self,session):
        if self.clock()>=self.expires or not same(self.session,session):raise Denied()
    def revoke(self):
        self.reset()

def visibility(c):
    """Apply fingerprint restrictions independently of any active phone grants."""
    from . import privacy
    access=privacy.Access(c)
    access.bind(c)
    records=planner.records(c);owners=planner.graph_check(records)
    visible={i for i,r in records.items() if not r["hidden"] and not planner.inherited_hidden(i,records,owners)}
    return records,visible-access.records-access.partial

def privacy_signature(c):
    """Invalidate existing pairings even when only an empty folder was locked."""
    from . import privacy
    records,visible=visibility(c)
    keys=[r[0] for r in c.execute("SELECT key FROM planner_preferences WHERE key LIKE 'hidden_note:%' OR key LIKE 'hidden_reminder:%' ORDER BY key")]
    return hashlib.sha256(json.dumps([keys,sorted(set(records)-visible),privacy.Access(c).locked],separators=(",",":")).encode()).digest()

def project_projection(c,r,records,visible):
    members=[i for i in r["members"] if i in visible]
    result={**r,"members":members,"edges":[e for e in r["edges"] if all(i in visible for i in e)]}
    if not planner.descendants(r["id"],records)<=visible:
        # Never disclose hidden model structure or any partial forecast.
        result.pop("gert_model",None)
        return {"record":result,"tasks":[planner.summary(records[i]) for i in members],"forecast":None}
    return planner.view(c,r["id"])

def visible_reminders(c):
    """Omit reminders of locked owners even while their phone editor is unlocked."""
    from . import privacy
    access=privacy.Access(c)
    from . import reminders,features
    rows=[]
    for r in reminders.entries(c):
        if r["hidden"] or r["owner_hidden"] or not access.visible(r["note_id"]):continue
        row={k:v for k,v in r.items() if k not in ("hidden","owner_hidden","retry_at")}
        note=c.execute("SELECT title,blocks FROM notes WHERE id=?",(r["note_id"],)).fetchone()
        if note:
            # Fallback titles must not derive from omitted reminder blocks.
            row["note_title"]=features.display_title(note["title"],[b for b in features.decode(note["blocks"]) if b["type"]=="text" and all("href" not in run for run in b.get("runs",[]))])
        rows.append(row)
    return rows

def desktop_folders(c,k,records,visible):
    """Exclude locked folders and folders containing only inaccessible items."""
    from . import privacy
    access=privacy.Access(c)
    from . import folders
    candidates=folders.list_folders(c,k)
    used=set();allowed=set()
    if k=="note":
        for row in c.execute("SELECT id,folder,reminder_only(blocks) AS alert FROM notes WHERE folder IS NOT NULL"):
            used.add(row["folder"])
            if access.visible(row["id"]) and not row["alert"] and not c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_note:"+row["id"],)).fetchone():allowed.add(row["folder"])
    else:
        keys={planner.collection_key(k,i) for i in visible if records[i]["kind"]==k} if k!="reminder" else {planner.collection_key(k,b["note_id"],b["id"]) for b in visible_reminders(c)}
        for row in c.execute("SELECT key,value FROM planner_preferences WHERE key LIKE ?",("collection:"+k+":%",)):
            fid=json.loads(row["value"]).get("folder")
            if fid:
                used.add(fid)
                if row["key"] in keys:allowed.add(fid)
    return [f for f in candidates if f["id"] not in access.folders and (f["id"] not in used or f["id"] in allowed)]

def api(c,name,data):
    """Authenticated Planner projection. No bulk export or arbitrary routes.
    All calls occur inside a single database transaction.
    """
    if not isinstance(data,dict):raise Denied()
    records,visible=visibility(c)
    if name=="folders":
        from . import folders
        if set(data)!={"kind"}:raise Denied()
        return {"folders":desktop_folders(c,data["kind"],records,visible)}
    if name=="reminders":
        if data:raise Denied()
        from . import reminders
        # Do not expose owner labels from a hidden parent.
        return {"reminders":visible_reminders(c),"timezone":str(__import__("datetime").datetime.now().astimezone().tzinfo)}
    if name=="calendar":
        if set(data)!={"start","end"}:raise Denied()
        # Calendar entries are built from the same authoritative owner state.
        from . import reminders
        note_ids={r[0] for r in c.execute("SELECT id FROM notes n WHERE fp_visible(n.id) AND NOT reminder_only(n.blocks) AND NOT EXISTS(SELECT 1 FROM planner_preferences p WHERE p.key='hidden_note:'||n.id)")}
        return planner.calendar(c,data,visible_ids=visible,visible_note_ids=note_ids,visible_reminders=visible_reminders(c))
    if name=="notes":
        if data:raise Denied()
        from . import features
        rows=[]
        for r in c.execute("SELECT * FROM notes n WHERE fp_visible(n.id) AND NOT reminder_only(n.blocks) AND NOT EXISTS(SELECT 1 FROM planner_preferences p WHERE p.key='hidden_note:'||n.id) ORDER BY pinned DESC,updated DESC,id"):
            blocks=note_projection(c,r["id"],features.decode(r["blocks"]),visible)
            rows.append({"id":r["id"],"title":features.display_title(r["title"],blocks),"revision":r["revision"],"preview":features.plain(blocks)[:240],"pinned":bool(r["pinned"]),"folder":r["folder"],"updated":r["updated"]})
        return {"notes":rows}
    if name=="note":
        if set(data)!={"id"} or not isinstance(data["id"],str):raise Denied()
        row=note_row(c,data["id"])
        from . import features
        original=features.decode(row["blocks"])
        allowed=note_projection(c,row["id"],original,visible)
        complete=allowed==original
        return {"record":{"id":row["id"],"title":row["title"],"revision":row["revision"],"blocks":allowed,
                          "assets":features.assets(c,row["id"],allowed,include_data=True),
                          "blocks_editable":complete,"text_editable":plain_note_blocks(original)}}
    if name=="list":
        if data:raise Denied()
        return {"records":[{**planner.summary(records[i]),**(planner.collection_meta(c,records[i]["kind"],i) if records[i]["kind"] in ("task","project","event") else {})} for i in sorted(visible)]}
    if name=="get":
        if set(data)!={"id"}:raise Denied()
        id=data["id"]
        if not isinstance(id,str) or id not in visible:raise Denied()
        r=records[id]
        if r["kind"]=="project":return project_projection(c,r,records,visible)
        secret={x[0] for x in c.execute("SELECT key FROM planner_preferences WHERE key LIKE ?",("hidden_reminder:"+id+":%",))}
        return {"record":{**r,"reminders":[b for b in r.get("reminders",[]) if "hidden_reminder:"+id+":"+b["id"] not in secret]}}
    raise Denied()

def note_row(c,id):
    """Reject locked note targets, including links inside nested content."""
    row=c.execute("SELECT * FROM notes n WHERE id=? AND fp_visible(n.id) AND NOT reminder_only(n.blocks) AND NOT EXISTS(SELECT 1 FROM planner_preferences p WHERE p.key='hidden_note:'||n.id)",(id,)).fetchone()
    if row is None:raise Denied()
    return row

from .writing import PORTABLE
DESKTOP_BLOCK_TYPES=PORTABLE | {"text","transcript","h1","h2","h3","bullet","number","task","quote","code","divider","toggle","table","columns","image","photos","web","link","page","task_link","project_link","reminder"}

def note_projection(c,nid,blocks,visible):
    """Filter nested content and private targets before rendering on a paired browser."""
    from . import features
    result=[]
    for b in blocks:
        kind=b.get("type")
        if kind not in DESKTOP_BLOCK_TYPES:continue
        if kind in ("task_link","project_link") and b["target_id"] not in visible:continue
        if kind in ("link","page"):
            try:note_row(c,b["id"])
            except Denied:continue
        if kind=="reminder" and c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_reminder:"+nid+":"+b["id"],)).fetchone():continue
        if "columns" in b:
            columns=[]
            for column in b["columns"]:
                if column and "type" in column[0]:columns.append(note_projection(c,nid,column,visible))
                else:columns.append(column)
            b={**b,"columns":columns}
        result.append(b)
    return result

def desktop_blocks(c,nid,blocks,visible):
    from . import features
    value=features.validate_blocks(blocks)
    if note_projection(c,nid,value,visible)!=value:raise Denied()
    # Do not let a browser manufacture a subpage reference to itself.
    if any(b.get("type")=="page" and b["id"]==nid for b in features.walk_blocks(value)):raise Denied()
    return value

def image_uploads(d):
    values=d.get("assets",[])
    if not isinstance(values,list) or any(not isinstance(a,dict) or set(a)!={"id","mime","data"} or a["mime"] not in ("image/png","image/jpeg","image/webp","image/gif") for a in values):raise Denied()
    return values

def plain_note_blocks(blocks):
    return all(b.get("type")=="text" and set(b)<={"type","runs"} and all(not r.get("marks") and "href" not in r for r in b.get("runs",[])) for b in blocks)

def mutate(c,name,d):
    """All calls require BEGIN IMMEDIATE and verified browser authorization.
    For partial parents, only non-destructive patches are accepted.
    """
    from . import features,backend,reminders
    if not c.in_transaction or not isinstance(d,dict):raise Denied()
    records,visible=visibility(c)
    def folder_target(k,fid):
        if fid and not any(f["id"]==fid for f in desktop_folders(c,k,records,visible)):raise Denied()
    def rev(r):
        if type(d.get("revision")) is not int or d["revision"]!=r["revision"]:raise Conflict()
    if name=="folder":
        from . import folders
        if set(d)-{"kind","operation","id","name"} or "kind" not in d:raise Denied()
        k=folders.kind(d["kind"])
        if d.get("operation") in ("rename","delete"):
            fid=d.get("id")
            if k=="note":
                from . import privacy
                if fid in privacy.Access(c).folders or c.execute("SELECT 1 FROM notes WHERE folder=? AND NOT fp_visible(id)",(fid,)).fetchone():raise Denied()
                if c.execute("SELECT 1 FROM notes n WHERE n.folder=? AND EXISTS(SELECT 1 FROM planner_preferences p WHERE p.key='hidden_note:'||n.id)",(fid,)).fetchone():raise Denied()
            else:
                visible_keys={planner.collection_key(k,i) for i in visible if records[i]["kind"]==k} if k!="reminder" else {planner.collection_key(k,b["note_id"],b["id"]) for b in visible_reminders(c)}
                for row in c.execute("SELECT key,value FROM planner_preferences WHERE key LIKE ?",("collection:"+k+":%",)):
                    if json.loads(row["value"]).get("folder")==fid and row["key"] not in visible_keys:raise Denied()
        return folders.action(c,d)
    if name=="folder_move":
        from . import folders
        if set(d)-{"kind","owner","id","folder"} or not {"kind","owner","folder"}<=set(d):raise Denied()
        k=folders.kind(d["kind"]);owner=planner.uid(d["owner"])
        folder_target(k,d["folder"])
        if k=="note":
            if "id" in d:raise Denied()
            row=note_row(c,owner);folder=folders.validate(c,k,d["folder"])
            if row["folder"]!=folder:
                features.archive(c,owner)
                c.execute("UPDATE notes SET folder=?,revision=revision+1 WHERE id=?",(folder,owner))
            return {"folder":folder}
        if k=="reminder":
            if not any(b["note_id"]==owner and b["id"]==d.get("id") for b in visible_reminders(c)):raise Denied()
        elif owner not in visible or records[owner]["kind"]!=k or "id" in d:raise Denied()
        return planner.set_collection(c,d)
    if name=="note_create":
        if set(d)-{"folder"} not in ({"title","text"},{"title","blocks"},{"title","blocks","assets"}):raise Denied()
        folder_target("note",d.get("folder"))
        id=str(__import__("uuid").uuid4())
        blocks=desktop_blocks(c,id,d["blocks"],visible) if "blocks" in d else [{"type":"text","runs":[{"text":d["text"],"marks":[]}]}]
        r=backend.save_note(c,{"id":id,"revision":0,"title":d["title"],"blocks":blocks,"assets":image_uploads(d),"folder":d.get("folder"),"compact_assets":True})
        return {"id":r["id"]}
    if name in ("note_update","note_delete"):
        if set(d)-{"id","revision","title","text","blocks","assets","confirm"}:raise Denied()
        id=planner.uid(d.get("id"));row=note_row(c,id);rev(row)
        blocks=features.decode(row["blocks"])
        # A plain-text editor cannot safely replace rich/hidden/unsupported blocks.
        # Title-only updates preserve the original document exactly.
        if name=="note_delete":
            if d.get("confirm") is not True or note_projection(c,id,blocks,visible)!=blocks:raise Denied()
            for linked in c.execute("SELECT blocks FROM notes"):
                if any(b.get("type") in ("page","link") and b.get("id")==id for b in features.walk_blocks(features.decode(linked["blocks"]))):raise Denied()
            c.execute("INSERT OR IGNORE INTO deleted_notes VALUES(?,?)",(id,row["revision"]))
            c.execute("DELETE FROM notes WHERE id=?",(id,))
            return {"deleted":id}
        title=backend.field(d,"title",1024,row["title"])
        if "text" in d:
            if not plain_note_blocks(blocks) or "blocks" in d:raise Denied()
            blocks=[{"type":"text","runs":[{"text":d["text"],"marks":[]}]}]
        if "blocks" in d:
            if note_projection(c,id,blocks,visible)!=blocks:raise Denied()
            blocks=desktop_blocks(c,id,d["blocks"],visible)
        elif "assets" in d:raise Denied()
        r=backend.save_note(c,{"id":id,"revision":row["revision"],"title":title,"blocks":blocks,"assets":image_uploads(d),"folder":row["folder"],"compact_assets":True})
        return {"id":r["id"]}
    if name=="record_create":
        if set(d)-{"kind","title","items","view","states","schedule_mode","members","start","deadline","duration","mode","edges","reminders","gert_model","gert_seed","gert_trials","folder"}:raise Denied()
        kind=d.get("kind")
        if kind not in ("task","project"):raise Denied()
        folder_target(kind,d.get("folder"))
        id=str(__import__("uuid").uuid4())
        if kind=="project" and (not set(d.get("members",[]))<=visible or any(not planner.descendants(i,records)<=visible for i in d.get("members",[]))):raise Denied()
        r=planner.save(c,{"id":id,"revision":0,**d})
        return {"id":r["id"]}
    if name in ("record_update","record_delete"):
        id=planner.uid(d.get("id"))
        if id not in visible:raise Denied()
        r=records[id];rev(r)
        if r["kind"] not in ("task","project"):raise Denied()
        if name=="record_delete":
            if set(d)!={"id","revision","confirm"} or d.get("confirm") is not True:raise Denied()
            if r["kind"]=="project" and not planner.descendants(id,records)<=visible:raise Denied()
            if any(p["kind"]=="project" and id in planner.descendants(p["id"],records) and not planner.descendants(p["id"],records)<=visible for p in records.values()):raise Denied()
            if r["kind"]=="task":
                if any(c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_reminder:"+id+":"+b["id"],)).fetchone() for b in r.get("reminders",[])):raise Denied()
            # No destructive changes to references in hidden notes, even if a
            # task itself is visible. Never report hidden reference counts.
            for row in c.execute("SELECT id,blocks FROM notes"):
                if any(b.get("target_id")==id for b in features.walk_blocks(features.decode(row["blocks"]))):raise Denied()
            return planner.delete(c,d)
        keys={"title","start","deadline","duration","items","view","states","schedule_mode","reminders"} if r["kind"]=="task" else {"title","start","members","edges","mode","gert_model","gert_seed","gert_trials"}
        if set(d)-({"id","revision"}|keys):raise Denied()
        if r["kind"]=="project":
            if not planner.descendants(id,records)<=visible and set(d)&{"members","edges","mode","gert_model","gert_seed","gert_trials"}:raise Denied()
            if "members" in d and (not set(d["members"])<=visible or any(not planner.descendants(i,records)<=visible for i in d["members"])):raise Denied()
        if r["kind"]=="task" and "reminders" in d and (not isinstance(d["reminders"],list) or any(not isinstance(b,dict) for b in d["reminders"])):raise Denied()
        if r["kind"]=="task" and "items" in d:
            old_items={i["id"]:i for i in r["items"]}
            if not isinstance(d["items"],list) or any(not isinstance(i,dict) or not isinstance(i.get("id"),str) for i in d["items"]):raise Denied()
            d={**d,"items":[{**{k:v for k,v in old_items.get(i.get("id"),{}).items() if k in ("body","start","deadline","duration")},**i} for i in d["items"]]}
            if r.get("schedule_mode")=="items" and d.get("schedule_mode","items")!="items":raise Denied()
            current={i["id"] for i in d["items"]}
            for b in r.get("reminders",[]):
                if b.get("item") and b["item"] not in current and ("reminders" not in d or any(x.get("id")==b["id"] for x in d["reminders"]) or c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_reminder:"+id+":"+b["id"],)).fetchone()):raise Denied()
        if r["kind"]=="task" and r.get("schedule_mode")=="items" and d.get("schedule_mode","items")!="items":raise Denied()
        if r["kind"]=="task" and "reminders" in d:
            secret=[b for b in r.get("reminders",[]) if c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_reminder:"+id+":"+b["id"],)).fetchone()]
            if not isinstance(d["reminders"],list) or any(not isinstance(b,dict) or b.get("id") in {x["id"] for x in secret} for b in d["reminders"]):raise Denied()
            d={**d,"reminders":[*d["reminders"],*secret]}
        candidate=planner.validate(r["kind"],{**r,**d})
        if r["kind"]=="task":
            secret={b["id"]:b for b in r.get("reminders",[]) if c.execute("SELECT 1 FROM planner_preferences WHERE key=?",("hidden_reminder:"+id+":"+b["id"],)).fetchone()}
            if any(b!=next((x for x in candidate["reminders"] if x["id"]==bid),None) for bid,b in secret.items()):raise Denied()
        result=planner.save(c,{**r,**d})
        return {"id":result["id"]}
    if name=="reminder_create":
        if set(d)-REMINDER_FIELDS-{"folder"} or not {"title","due","repeat"}<=set(d):raise Denied()
        folder_target("reminder",d.get("folder"))
        id=str(__import__("uuid").uuid4());bid=str(__import__("uuid").uuid4())
        cfg=reminders.validate({"enabled":True,**d,"type":"reminder","id":bid})
        backend.save_note(c,{"id":id,"title":d["title"],"revision":0,"blocks":[cfg],"reminder_folder":d.get("folder"),"compact_assets":True})
        return {"id":bid}
    if name=="reminder_control":
        if set(d)!={"owner","id","operation","occurrence"} or d["operation"] not in ("snooze","complete"):raise Denied()
        row=next((x for x in visible_reminders(c) if x["note_id"]==d["owner"] and x["id"]==d["id"]),None)
        if row is None:raise Denied()
        return reminders.control(c,d["owner"],d["id"],d["operation"],occurrence=d["occurrence"])
    if name in ("reminder_update","reminder_delete"):
        if set(d)-({"owner","id","revision","confirm"}|REMINDER_FIELDS):raise Denied()
        owner=planner.uid(d.get("owner"));bid=planner.uid(d.get("id"))
        row=next((r for r in visible_reminders(c) if r["note_id"]==owner and r["id"]==bid),None)
        if row is None:raise Denied()
        rev({"revision":row["owner_revision"]})
        if name=="reminder_delete":
            for note in c.execute("SELECT id,blocks FROM notes"):
                if any(b.get("type") in ("page","link") and b.get("id")==owner for b in features.walk_blocks(features.decode(note["blocks"]))):raise Denied()
            return planner.delete_reminder(c,d)
        updates={k:v for k,v in d.items() if k in REMINDER_FIELDS}
        if "repeat" in updates and "minutes" in updates and "enabled" in updates:
            for k in ("weekdays","end","until","count","lead"):
                if k not in updates:updates[k]=None
        note=c.execute("SELECT * FROM notes WHERE id=?",(owner,)).fetchone()
        if note:
            blocks=features.decode(note["blocks"])
            blocks=[{**reminders.validate({k:v for k,v in {**b,**updates}.items() if v is not None}),**({"color":b["color"]} if "color" in b else {})} if b.get("type")=="reminder" and b["id"]==bid else b for b in blocks]
            backend.save_note(c,{"id":owner,"revision":note["revision"],"title":note["title"],"blocks":blocks,"folder":note["folder"],"compact_assets":True})
        else:
            r=records[owner];r["reminders"]=[{k:v for k,v in {**b,**updates}.items() if v is not None} if b["id"]==bid else b for b in r["reminders"]]
            planner.save(c,r)
        return {"id":bid}
    raise Denied()

REMINDER_FIELDS={"title","description","due","repeat","enabled","minutes","weekdays","end","until","count","lead"}

READS={"list","get","notes","note","reminders","calendar","status","folders"}
WRITES={"folder","folder_move","note_create","note_update","note_delete","record_create","record_update","record_delete","reminder_create","reminder_update","reminder_delete","reminder_control"}

class Listener(HTTPServer):
    """Explicit construction requires a trusted local certificate and network
    identity callback. Use only from the future native session service.
    """
    allow_reuse_address=False
    def __init__(self,address,port,network,cert,key,pairing,db,network_ready):
        self.net=ipaddress.ip_network(network,strict=False)
        ip=ipaddress.ip_address(address)
        if ip.version!=4 or ip.is_loopback or ip.is_unspecified or ip.is_multicast or ip not in self.net or not network_ready():raise Denied()
        self.pairing=pairing;self.db=db;self.network_ready=network_ready;self.privacy=None;self.after_write=lambda:None;self.client=None;self.client_lock=threading.Lock();self.closing=False
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.minimum_version=ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(cert,key)
        super().__init__((str(ip),port),Handler,bind_and_activate=False)
        try:
            self.server_bind();self.server_activate()
            self.context=context;self.origin=f"https://{ip}:{self.server_port}"
        except BaseException:self.server_close();raise
    def get_request(self):
        sock,peer=super().get_request()
        try:
            sock.settimeout(4)
            if ipaddress.ip_address(peer[0]) not in self.net or not self.network_ready():raise Denied()
            tls=self.context.wrap_socket(sock,server_side=True,do_handshake_on_connect=False)
            with self.client_lock:
                if self.closing:tls.close();raise Denied()
                self.client=tls
            tls.do_handshake()
            return tls,peer
        except (Denied,OSError,ssl.SSLError):
            sock.close()
            with self.client_lock:
                if self.client is not None:self.client.close();self.client=None
            raise OSError("Connection rejected") from None
    def shutdown_request(self,request):
        with self.client_lock:
            if self.client is request:self.client=None
        super().shutdown_request(request)
    def stop(self):
        import socket
        with self.client_lock:
            self.closing=True
            if self.client is not None:
                try:self.client.shutdown(socket.SHUT_RDWR)
                except OSError:pass
                self.client.close()
        self.pairing.revoke()
        self.shutdown();self.server_close()

class Handler(BaseHTTPRequestHandler):
    protocol_version="HTTP/1.0"
    def log_message(self,*args):pass
    def response(self,status,data,cookie=None):
        raw=json.dumps(data,ensure_ascii=False,separators=(",",":")).encode()
        self.send_response(status);self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store, private, max-age=0")
        self.send_header("Clear-Site-Data",'"cache", "cookies", "storage"') if status==401 or self.path=="/disconnect" else None
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'")
        self.send_header("Referrer-Policy","no-referrer")
        if cookie:self.send_header("Set-Cookie",cookie)
        self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
    def cookie(self,key):
        raw=self.headers.get_all("Cookie",[])
        if len(raw)!=1:raise Denied()
        matches=[v.strip().partition("=")[2] for v in raw[0].split(";") if v.strip().partition("=")[0]==key]
        if len(matches)!=1:raise Denied()
        return matches[0]
    def do_GET(self):
        """Serve the paired editor and its explicit local asset manifest."""
        if not self.server.network_ready() or self.headers.get_all("Host")!=[self.server.origin[8:]]:return self.response(404,{"error":"Unavailable"})
        assets={"/":("laptop.html","text/html; charset=utf-8"),"/laptop.js":("laptop.js","text/javascript; charset=utf-8"),"/planner-fields.js":("../../shared/planner-fields.js","text/javascript; charset=utf-8"),"/laptop.css":("laptop.css","text/css; charset=utf-8")}
        for path,mime in (
            ("/shared/base.css","text/css; charset=utf-8"),("/shared/ui-transfer.js","text/javascript; charset=utf-8"),
            ("/shared/ui-interaction.js","text/javascript; charset=utf-8"),
            ("/shared/ui-dialogs.js","text/javascript; charset=utf-8"),
            ("/shared/ui-controls.js","text/javascript; charset=utf-8"),
            ("/shared/ui-position.js","text/javascript; charset=utf-8"),("/shared/ui.js","text/javascript; charset=utf-8"),
            ("/shared/view-settings.js","text/javascript; charset=utf-8"),
            ("/shared/icons.js","text/javascript; charset=utf-8"),("/shared/i18n.js","text/javascript; charset=utf-8"),
            ("/shared/fonts/syne-mono-400.ttf","font/ttf"),("/shared/fonts/pixelify-sans-400.ttf","font/ttf"),
            ("/shared/fonts/press-start-2p-400.ttf","font/ttf"),
        ):
            assets[path]=("../.."+path,mime)
        assets["/planner.css"]=("planner.css","text/css; charset=utf-8")
        assets["/notes.css"]=("notes.css","text/css; charset=utf-8")
        for file in ("writing.js","blocks.js","history.js","media.js","reminder-editor.js","laptop-notes.js","planner-controls.js","planner-editors.js","planner-task-view.js","planner-project-view.js","planner-records.js","planner-calendar.js","planner.js"):
            assets["/"+file]=(file,"text/javascript; charset=utf-8")
        if self.path not in assets:return self.response(404,{"error":"Unavailable"})
        file,mime=assets[self.path]
        source=Path(__file__).parent/file
        if source.suffix==".html":
            from shared.views import render_view
            raw=render_view(source)
        else:
            raw=source.read_bytes()
        self.send_response(200);self.send_header("Content-Type",mime);self.send_header("Content-Length",str(len(raw)))
        self.send_header("Cache-Control","no-store, private, max-age=0")
        self.send_header("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        self.send_header("X-Content-Type-Options","nosniff");self.send_header("Referrer-Policy","no-referrer");self.end_headers();self.wfile.write(raw)
    def do_POST(self):
        self.close_connection=True
        try:
            if not self.server.network_ready() or self.headers.get_all("Host")!=[self.server.origin[8:]] or self.headers.get_all("Origin")!=[self.server.origin] or self.headers.get("Sec-Fetch-Site") in ("cross-site","same-site"):raise Denied()
            lengths=self.headers.get_all("Content-Length",[])
            large=self.path in ("/api/note_create","/api/note_update")
            limit=44*1024*1024 if large else 65536
            if self.headers.get_all("Transfer-Encoding") or len(lengths)!=1 or not re.fullmatch(r"[0-9]{1,8}",lengths[0]) or not 1<=int(lengths[0])<=limit or self.headers.get("Content-Type")!="application/json":raise Denied()
            if large:
                self.server.pairing.authorized(self.cookie("__Host-session"))
            raw=self.rfile.read(int(lengths[0]))
            if len(raw)!=int(lengths[0]):raise Denied()
            data=json.loads(raw);p=self.server.pairing
            if not isinstance(data,dict):raise Denied()
            with p.lock:
                if self.path=="/resume" and not data:
                    try:
                        p.authorized(self.cookie("__Host-session"))
                        with self.server.db() as c:
                            if self.server.privacy is None or not hmac.compare_digest(self.server.privacy,privacy_signature(c)):
                                p.revoke();raise Denied()
                        self.response(200,{"state":"connected","remaining":int(p.expires-p.clock())});return
                    except Denied:pass
                    try:
                        if same(p.challenge,self.cookie("__Host-pending")) and p.clock()<p.approval_until:
                            self.response(200,{"state":"approved" if p.approved else "pending","code":p.code});return
                    except Denied:pass
                    self.response(200,{"state":"waiting" if p.status()["state"]=="waiting" else "unavailable"});return
                if self.path=="/claim" and not data:
                    challenge,code=p.claim(self.client_address[0])
                    self.response(200,{"code":code},"__Host-pending="+challenge+"; Path=/; Secure; HttpOnly; SameSite=Strict");return
                if self.path=="/poll" and not data:
                    token=p.poll(self.cookie("__Host-pending"))
                    if token:
                        try:
                            with self.server.db() as c:self.server.privacy=privacy_signature(c)
                            if not self.server.network_ready():raise Denied()
                            p.authorized(token)
                        except Exception:
                            p.revoke();raise
                    self.response(200,{"approved":bool(token)},("__Host-session="+token+"; Path=/; Secure; HttpOnly; SameSite=Strict") if token else None);return
                session=self.cookie("__Host-session");p.authorized(session)
                if self.path=="/disconnect" and not data:
                    p.revoke();self.response(200,{"ok":True});return
                name=self.path.removeprefix("/api/")
                if self.path!="/api/"+name or name not in READS|WRITES:raise Denied()
                with self.server.db() as c:
                    c.execute("BEGIN IMMEDIATE")
                    signature=privacy_signature(c)
                    baseline=getattr(self.server,"privacy",None)
                    if baseline is None:self.server.privacy=signature
                    elif not hmac.compare_digest(baseline,signature):
                        p.revoke();raise Denied()
                    try:
                        result={"remaining":int(p.expires-p.clock())} if name=="status" and not data else mutate(c,name,data) if name in WRITES else api(c,name,data)
                    except (Denied,ValueError,TypeError,KeyError,OverflowError,sqlite3.Error) as e:
                        raise Conflict() from None
                    p.authorized(session)
                    if not self.server.network_ready():raise Denied()
                    if not hmac.compare_digest(signature,privacy_signature(c)):raise Denied()
                if name in WRITES:
                    try:getattr(self.server,"after_write",lambda:None)()
                    except Exception:pass # Commit is authoritative; native reschedule will reconcile.
                p.authorized(session)
                if not self.server.network_ready():raise Denied()
                self.response(200,result)
        except Conflict:
            self.response(409,{"error":"Record changed or operation unavailable; reload before saving"})
        except (Denied,ValueError,TypeError,KeyError,OverflowError,sqlite3.Error):
            self.response(401,{"error":"Unavailable"})
