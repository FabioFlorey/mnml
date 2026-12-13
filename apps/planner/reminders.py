"""Local reminder scheduler. Recurrence follows the phone's local calendar."""
import calendar, datetime as dt, hashlib, json, logging, pathlib, shlex, shutil, subprocess, sys, time, uuid
from shared.schedule_contract import epoch, MAX_EPOCH

def validate(b):
    from .features import text,uid
    repeat=b.get("repeat","once")
    if repeat not in ("once","daily","weekly","weekdays","monthly","custom"):raise ValueError("Invalid repetition")
    due=b.get("due")
    if not epoch(due):raise ValueError("Invalid reminder time")
    minutes=b.get("minutes",60)
    if not isinstance(minutes,int) or not 1<=minutes<=525600:raise ValueError("Invalid interval")
    days=b.get("weekdays",[0,1,2,3,4])
    if not isinstance(days,list) or not days or any(type(x) is not int or not 0<=x<=6 for x in days):raise ValueError("Select weekdays")
    end=b.get("end","never")
    if end not in ("never","date","count"):raise ValueError("Invalid end condition")
    until=b.get("until",0);count=b.get("count",10);lead=b.get("lead",0)
    if not epoch(until):raise ValueError("Invalid end date")
    if type(count) is not int or not 1<=count<=100000:raise ValueError("Invalid occurrence count")
    if type(lead) is not int or not 0<=lead<=10080:raise ValueError("Invalid notification offset")
    if end=="date" and until<due:raise ValueError("End date precedes start")
    result={"type":"reminder","id":uid(b["id"]),"title":text(b.get("title",""),200),"description":text(b.get("description",""),2000),"due":due,"repeat":repeat,"minutes":minutes,"enabled":bool(b.get("enabled",False))}
    # Store only relevant options; unchanged existing schedules keep their signature.
    if repeat=="weekdays":result["weekdays"]=sorted(set(days))
    if repeat!="once" and end!="never":
        result["end"]=end;result["until" if end=="date" else "count"]=until if end=="date" else count
    if lead:result["lead"]=lead
    return result

def schema(c):
    c.execute("""CREATE TABLE IF NOT EXISTS note_reminder_state(
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        block_id TEXT NOT NULL, signature TEXT NOT NULL, next_due INTEGER,
        snooze INTEGER, last_sent INTEGER, retry_at INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(note_id,block_id))""")
    # Preserve the historical key/columns for native cold scheduling and old
    # backups. The owner can now be either a note or a Planner record.
    if c.execute("PRAGMA foreign_key_list(note_reminder_state)").fetchone():
        c.execute("ALTER TABLE note_reminder_state RENAME TO reminder_legacy")
        c.execute("""CREATE TABLE note_reminder_state(
            note_id TEXT NOT NULL, block_id TEXT NOT NULL, signature TEXT NOT NULL,
            next_due INTEGER, snooze INTEGER,last_sent INTEGER,retry_at INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(note_id,block_id))""")
        c.execute("INSERT INTO note_reminder_state SELECT * FROM reminder_legacy")
        c.execute("DROP TABLE reminder_legacy")
    c.execute("CREATE TRIGGER IF NOT EXISTS note_reminder_delete AFTER DELETE ON notes BEGIN DELETE FROM note_reminder_state WHERE note_id=OLD.id; END")
    c.execute("CREATE INDEX IF NOT EXISTS reminder_due ON note_reminder_state(next_due,snooze)")
    c.execute("CREATE TABLE IF NOT EXISTS note_reminder_posted(note_id TEXT NOT NULL,block_id TEXT NOT NULL,PRIMARY KEY(note_id,block_id))")

def config(b):
    base=[b["due"],b["repeat"],b["minutes"],b["enabled"]]
    extra={k:b[k] for k in ("weekdays","end","until","count","lead") if k in b}
    if extra:base.append(extra)
    return json.dumps(base,separators=(",",":"))
def first_due(b):
    return occurrence_after(b,b["due"]-b.get("lead",0)*60-1) if b["enabled"] and b["due"] else None
def reconcile(c,nid,blocks,*,resume_future=False):
    ids=set()
    for b in blocks:
        if b["type"]!="reminder":continue
        bid=b["id"];ids.add(bid);sig=config(b)
        old=c.execute("SELECT signature FROM note_reminder_state WHERE note_id=? AND block_id=?",(nid,bid)).fetchone()
        if old is None or old[0]!=sig:
            due=first_due(b)
            if resume_future and old is not None and not json.loads(old[0])[3] and b["enabled"]:
                due=occurrence_after(b,int(time.time()))
            c.execute("""INSERT INTO note_reminder_state(note_id,block_id,signature,next_due) VALUES(?,?,?,?)
             ON CONFLICT(note_id,block_id) DO UPDATE SET signature=excluded.signature,next_due=excluded.next_due,snooze=NULL,last_sent=NULL,retry_at=0""",(nid,bid,sig,due))
    for r in c.execute("SELECT block_id FROM note_reminder_state WHERE note_id=?",(nid,)).fetchall():
        if r[0] not in ids:
            c.execute("DELETE FROM note_reminder_state WHERE note_id=? AND block_id=?",(nid,r[0]))
            if c.execute("SELECT 1 FROM sqlite_master WHERE name='planner_preferences'").fetchone():c.execute("DELETE FROM planner_preferences WHERE key IN (?,?)",("hidden_reminder:"+nid+":"+r[0],"collection:reminder:"+nid+":"+r[0]))

def occurrence_after(b,now):
    # Recurrence, validation, restore and native scheduling share this domain.
    # No generated occurrence may exceed the representable epoch range.
    if now>=MAX_EPOCH:return None
    try:return _occurrence_after(b,now)
    except (OverflowError, OSError):return None
    except ValueError:
        # A monthly step can reach year 10000.
        if now>MAX_EPOCH-366*86400:return None
        raise

def _occurrence_after(b,now):
    """Return next notification epoch, counting scheduled events including missed ones."""
    start=b["due"];repeat=b["repeat"];lead=b.get("lead",0)*60
    threshold=now+lead
    if threshold>=MAX_EPOCH:return None
    anchor=dt.datetime.fromtimestamp(start);local=dt.datetime.fromtimestamp(max(0,threshold))
    def allowed(candidate,ordinal):
        if not epoch(candidate):return None
        if b.get("end")=="count" and ordinal>b["count"]:return None
        if b.get("end")=="date" and candidate>b["until"]:return None
        return max(0,candidate-lead)
    if repeat=="once":return allowed(start,1) if start>threshold else None
    if repeat=="custom":
        step=b["minutes"]*60;k=max(0,(threshold-start)//step+1)
        return allowed(start+k*step,k+1)
    if repeat in ("daily","weekly","weekdays"):
        if repeat=="weekdays":
            days=set(b.get("weekdays",[0,1,2,3,4]))
            k=max(0,(local.date()-anchor.date()).days)
            for _ in range(8):
                date=anchor+dt.timedelta(days=k)
                candidate=int(date.timestamp())
                if date.weekday() in days and candidate>threshold:
                    weeks,remainder=divmod(k+1,7)
                    ordinal=weeks*len(days)+sum((anchor.weekday()+i)%7 in days for i in range(remainder))
                    return allowed(candidate,ordinal)
                k+=1
            return None
        step=1 if repeat=="daily" else 7
        k=max(0,(local.date()-anchor.date()).days//step)
        while True:
            candidate=int((anchor+dt.timedelta(days=k*step)).timestamp())
            if candidate>threshold:return allowed(candidate,k+1)
            k+=1
    k=max(0,(local.year-anchor.year)*12+local.month-anchor.month)
    while True:
        y,m=divmod(anchor.year*12+anchor.month-1+k,12);m+=1
        if y>dt.MAXYEAR:return None
        candidate=int(anchor.replace(year=y,month=m,day=min(anchor.day,calendar.monthrange(y,m)[1])).timestamp())
        if candidate>threshold:return allowed(candidate,k+1)
        k+=1

def next_after(b,now):return occurrence_after(b,now)

def entries(c,keys=None):
    """Build reminder labels without disclosing linked titles in notification fallbacks."""
    from . import privacy
    access=privacy.Access(c)
    from .features import decode,display_title
    from . import planner
    if keys is None:
        states=list(c.execute("SELECT * FROM note_reminder_state"))
    else:
        states=[r for key in dict.fromkeys(keys) if (r:=c.execute("SELECT * FROM note_reminder_state WHERE note_id=? AND block_id=?",key).fetchone()) is not None]
    by_owner={}
    for state in states:by_owner.setdefault(state["note_id"],{})[state["block_id"]]=state
    out=[];all_records=None;owners={}
    prefs={r[0] for r in c.execute("SELECT key FROM planner_preferences WHERE key LIKE 'hidden_reminder:%' OR key LIKE 'hidden_note:%'")}
    def append(b,owner,label,rev,kind="note",project=None):
        state=by_owner[owner].get(b["id"])
        if state is None:return
        row={**b,"note_id":owner,"note_title":label,"owner_revision":rev,**{k:state[k] for k in ("next_due","snooze","last_sent","retry_at")}}
        if kind!="note":row.update(owner_kind=kind,project=project,projects=list(owners.get(owner,())))
        row.update(planner.collection_meta(c,"reminder",owner,b["id"]))
        row["hidden"]="hidden_reminder:"+owner+":"+b["id"] in prefs
        row["owner_hidden"]="hidden_note:"+owner in prefs or (kind!="note" and (all_records[owner]["hidden"] or planner.inherited_hidden(owner,all_records,owners)))
        out.append(row)
    for owner in by_owner:
        note=c.execute("SELECT id,title,blocks,revision FROM notes WHERE id=?",(owner,)).fetchone()
        if note is not None:
            blocks=access.redact(decode(note["blocks"]));label=display_title(note["title"],blocks)
            for b in blocks:
                if b["type"]=="reminder":append(b,owner,label,note["revision"])
            continue
        if all_records is None:all_records=planner.records(c);owners=planner.graph_check(all_records)
        r=all_records.get(owner)
        if not r or r["kind"] not in ("task","event"):continue
        items={i["id"]:i for i in r.get("items",[])}
        project=planner.primary_project(owner,owners)
        for b in r.get("reminders",[]):
            item=items.get(b.get("item"))
            label=r["title"]+(" · "+item["title"] if item else "")
            if len(owners.get(owner,()))==1:label=all_records[project]["title"]+" · "+label
            append(b,owner,label,r["revision"],r["kind"],project)
    return sorted(out,key=lambda r:(r["snooze"] or r["next_due"] or float("inf"),r["title"]))


def control(c,nid,bid,operation,now=None,occurrence=None):
    now=int(time.time()) if now is None else now
    nid=str(uuid.UUID(nid));bid=str(uuid.UUID(bid))
    if not c.in_transaction:c.execute("BEGIN IMMEDIATE")
    row=next(iter(entries(c,[(nid,bid)])),None)
    if not row or not row["enabled"]:raise ValueError("Reminder not enabled")
    if occurrence is not None and occurrence!=(row["snooze"] or row["next_due"]):return {"ok":True,"stale":True}
    if operation=="snooze":
        c.execute("UPDATE note_reminder_state SET snooze=?,retry_at=0 WHERE note_id=? AND block_id=?",(min(MAX_EPOCH,now+600),nid,bid))
    elif operation in ("complete","dismiss"):
        if row["repeat"]=="once":
            from . import planner
            planner.delete_reminder(c,{"owner":nid,"id":bid,"revision":row["owner_revision"],"confirm":True})
            c.execute("DELETE FROM note_reminder_posted WHERE note_id=? AND block_id=?",(nid,bid))
            return {"ok":True,"deleted":True}
        due=row["next_due"]
        if due is not None:
            if due<=now:
                due=next_after(row,now)
            elif operation=="complete" and not (row["snooze"] and row["last_sent"]):
                due=next_after(row,due)
        c.execute("UPDATE note_reminder_state SET snooze=NULL,next_due=?,retry_at=0 WHERE note_id=? AND block_id=?",(due,nid,bid))
    else:raise ValueError("Unknown reminder action")
    c.execute("DELETE FROM note_reminder_posted WHERE note_id=? AND block_id=?",(nid,bid))
    return {"ok":True}

def notification_id(nid,bid):
    return "notes-"+hashlib.sha256((nid+":"+bid).encode()).hexdigest()[:24]

def remove(nid,bid):
    tool=shutil.which("termux-notification-remove")
    if tool:
        try:subprocess.run([tool,notification_id(nid,bid)],timeout=8,check=True,capture_output=True)
        except (OSError,subprocess.SubprocessError):pass

def notify(row):
    nid=str(uuid.UUID(row["note_id"]));bid=str(uuid.UUID(row["id"]))
    tool=shutil.which("termux-notification")
    opener=shutil.which("termux-open-url")
    if not tool or not opener:raise RuntimeError("Termux notification tools unavailable")
    root=pathlib.Path(__file__).resolve().parents[2]
    cmd="cd "+shlex.quote(str(root))+" && "+shlex.quote(sys.executable)+" -m apps.planner.reminders "
    route="/planner/reminders/?owner="+nid+"&id="+bid
    args=[tool,"--id",notification_id(nid,bid),"--title",row["title"] or row["note_title"] or "Reminder","--content",row["description"] or row["note_title"],"--priority","high","--sound","--action",shlex.join([opener,"http://127.0.0.1:8000"+route]),"--button1","Snooze 10 min","--button1-action",cmd+shlex.join(["snooze",nid,bid]),"--button2","Done","--button2-action",cmd+shlex.join(["complete",nid,bid])]
    p=subprocess.run(args,timeout=10,check=True,capture_output=True,text=True)
    if p.stderr.strip():raise RuntimeError(p.stderr.strip()[:160])

def tick(c,now=None,sender=notify,remover=remove):
    now=int(time.time()) if now is None else now
    # Retire completed one-shot reminders left by older versions, without
    # consuming an active notification or any pending snooze.
    from . import planner
    if not c.in_transaction:c.execute("BEGIN IMMEDIATE")
    keys=[tuple(k) for k in c.execute("""SELECT s.note_id,s.block_id FROM note_reminder_state s
        LEFT JOIN note_reminder_posted p USING(note_id,block_id)
        WHERE s.next_due IS NULL AND s.snooze IS NULL AND p.note_id IS NULL""")]
    for b in entries(c,keys):
        if b["enabled"] and b["repeat"]=="once" and b["due"]:
            # Multiple reminders may share one owner. Re-read its revision
            # after deleting the preceding reminder.
            current=next(iter(entries(c,[(b["note_id"],b["id"])])),None)
            if current:planner.delete_reminder(c,{"owner":b["note_id"],"id":b["id"],"revision":current["owner_revision"],"confirm":True})
    c.commit()
    stale=c.execute("""SELECT p.note_id,p.block_id FROM note_reminder_posted p
        LEFT JOIN note_reminder_state s USING(note_id,block_id) WHERE s.last_sent IS NULL""").fetchall()
    for key in stale:
        remover(*key)
        c.execute("DELETE FROM note_reminder_posted WHERE note_id=? AND block_id=?",tuple(key))
    c.commit()

    due_rows=c.execute("""SELECT s.* FROM note_reminder_state s
        WHERE COALESCE(s.snooze,s.next_due)<=? AND s.retry_at<=?
        ORDER BY COALESCE(s.snooze,s.next_due),s.note_id,s.block_id LIMIT 3""",(now,now)).fetchall()
    if not due_rows:return
    configurations={(r["note_id"],r["id"]):r for r in entries(c,[(row["note_id"],row["block_id"]) for row in due_rows])}
    for row in due_rows:
        key=(row["note_id"],row["block_id"])
        block=configurations.get(key)
        if not block or not block["enabled"] or config(block)!=row["signature"]:continue
        match="note_id=? AND block_id=? AND signature=? AND next_due IS ? AND snooze IS ? AND retry_at=?"
        state=(*key,row["signature"],row["next_due"],row["snooze"])
        # A short lease also makes an interrupted delivery retryable after restart.
        lease=now+60
        claimed=c.execute("UPDATE note_reminder_state SET retry_at=? WHERE "+match,(lease,*state,row["retry_at"])).rowcount
        c.commit()
        if not claimed:continue
        try:sender({**block,"delivery":now})
        except Exception as error:
            reminder_diagnostic("Reminder notification failed",error)
            continue
        following=row["next_due"]
        if following is not None and following<=now:following=next_after(block,now)
        updated=c.execute("UPDATE note_reminder_state SET next_due=?,snooze=NULL,last_sent=?,retry_at=0 WHERE "+match,
                          (following,now,*state,lease)).rowcount
        if updated:c.execute("INSERT OR IGNORE INTO note_reminder_posted VALUES(?,?)",key)
        c.commit()
        if not updated:remover(*key)


_reminder_log_times={}
def reminder_diagnostic(operation,error):
    key=(operation,type(error).__name__)
    now=time.monotonic()
    if now-_reminder_log_times.get(key,float("-inf"))<60:return
    if len(_reminder_log_times)>=32:_reminder_log_times.pop(next(iter(_reminder_log_times)))
    _reminder_log_times[key]=now
    logging.warning("%s (%s)",*key)


def loop():
    from . import backend
    while True:
        try:
            with backend.db() as c:tick(c)
        except Exception as error:reminder_diagnostic("Reminder scheduler",error)
        time.sleep(15)

def test_notification():
    tool=shutil.which("termux-notification")
    if not tool:raise ValueError("Termux:API unavailable")
    subprocess.run([tool,"--id","notes-test","--title","Notes","--content","Reminder notification test","--priority","high","--sound"],check=True,timeout=10,capture_output=True)
    return {"ok":True}

if __name__=="__main__":
    from . import backend
    op,nid,bid=sys.argv[1:]
    with backend.db() as c:control(c,nid,bid,"dismiss" if op=="complete" else op)
    remove(nid,bid)
