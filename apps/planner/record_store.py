"""Planner record persistence, revision checks and collection transactions."""

import datetime as dt
import json

from .record_model import (
    STATUSES,
    uid,
    day,
    hidden,
    workflow,
    schedule,
    item_rollup,
    validate,
    done,
)
from .project_forecast import (
    graph_check,
    ancestors,
    descendants,
    project_rollups,
    shared_members,
    shared_pert,
    pert,
)

TABLES = (
    "planner_records",
    "planner_deleted",
    "planner_note_dates",
    "planner_preferences",
)


def schema(c):
    c.execute(
        """CREATE TABLE IF NOT EXISTS planner_records(
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL)"""
    )
    c.execute(
        """CREATE TABLE IF NOT EXISTS planner_deleted(
        id TEXT PRIMARY KEY, revision INTEGER NOT NULL)"""
    )
    c.execute(
        """CREATE TABLE IF NOT EXISTS planner_note_dates(
        note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
        day TEXT NOT NULL)"""
    )
    c.execute(
        "CREATE TABLE IF NOT EXISTS planner_preferences(key TEXT PRIMARY KEY,value TEXT NOT NULL)"
    )
    c.execute(
        "CREATE TRIGGER IF NOT EXISTS planner_note_privacy_delete AFTER DELETE ON notes BEGIN DELETE FROM planner_preferences WHERE key='hidden_note:'||OLD.id; END"
    )
    c.execute(
        "CREATE TRIGGER IF NOT EXISTS planner_reminder_delete AFTER DELETE ON planner_records BEGIN DELETE FROM note_reminder_state WHERE note_id=OLD.id; END"
    )
    # v6: remove formerly persisted projections, preserving every stable ID,
    # revision, entered item schedule and the untouched legacy aggregate.
    for row in c.execute(
        "SELECT * FROM planner_records WHERE kind IN ('task','event')"
    ).fetchall():
        record = unpack(row)
        data = storage_data(
            row["kind"],
            {
                k: v
                for k, v in record.items()
                if k not in ("id", "kind", "revision")
            },
        )
        c.execute(
            "UPDATE planner_records SET data=? WHERE id=?",
            (
                json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                row["id"],
            ),
        )


def unpack(row):
    data = json.loads(row["data"])
    if row["kind"] in ("task", "event"):
        data.setdefault("reminders", [])
    if row["kind"] == "task":
        data.setdefault("states", workflow(data))
        data["view"] = "checklist" if len(data["states"]) == 2 else "board"
        data.setdefault("schedule_mode", "legacy")
        if data["schedule_mode"] == "items":
            data.update(item_rollup(data["items"]))
    if row["kind"] == "event" and data.get("clock"):
        clock = data["clock"]
        data.update(
            start=dt.datetime.fromtimestamp(clock["due"]).date().isoformat(),
            deadline=dt.datetime.fromtimestamp(
                clock["due"] + clock["seconds"] - 1
            )
            .date()
            .isoformat(),
        )
    if row["kind"] == "project":
        if data.get("mode", "gantt") == "gantt":
            data["mode"] = "pert"
        data.setdefault("gert_model", None)
        data.setdefault("gert_seed", 42)
        data.setdefault("gert_trials", 1000)
    return {
        "id": row["id"],
        "kind": row["kind"],
        "revision": row["revision"],
        **data,
    }


def records(c):
    return {
        r["id"]: unpack(r)
        for r in c.execute("SELECT * FROM planner_records ORDER BY id")
    }


def get(c, id):
    row = c.execute(
        "SELECT * FROM planner_records WHERE id=?", (uid(id),)
    ).fetchone()
    if row is None:
        raise ValueError("Record unavailable")
    return unpack(row)


def revision(v):
    if type(v) is not int or not 0 <= v < 9007199254740991:
        raise ValueError("Invalid revision")
    return v


def storage_data(kind, data):
    result = dict(data)
    if kind == "task":
        result.pop("view", None)
        if result.get("schedule_mode") == "items":
            for k in ("start", "deadline", "duration"):
                result.pop(k, None)
    if kind == "event" and result.get("clock"):
        for k in ("start", "deadline"):
            result.pop(k, None)
    return result


def write(c, id, kind, rev, data):
    c.execute(
        "INSERT INTO planner_records(id,kind,revision,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data",
        (
            id,
            kind,
            rev,
            json.dumps(
                storage_data(kind, data),
                ensure_ascii=False,
                separators=(",", ":"),
            ),
        ),
    )


def touch_project(c, member_id, all_records, remove=False):
    owners = graph_check(all_records)
    direct = set(owners.get(member_id, ()))
    for id in ancestors(member_id, owners):
        p = all_records[id]
        if remove and id in direct:
            p = {
                **p,
                "members": [i for i in p["members"] if i != member_id],
                "edges": [e for e in p["edges"] if member_id not in e],
                "gert_model": None,
            }
        write(
            c,
            id,
            "project",
            revision(p["revision"] + 1),
            validate("project", p),
        )


def save(c, d):
    if not c.in_transaction:
        c.execute("BEGIN IMMEDIATE")
    id = uid(d.get("id"))
    kind = d.get("kind")
    rev = revision(d.get("revision"))
    if c.execute(
        "SELECT 1 FROM notes WHERE id=? UNION SELECT 1 FROM deleted_notes WHERE id=?",
        (id, id),
    ).fetchone():
        raise ValueError("Record ID unavailable")
    all_records = records(c)
    old = all_records.get(id)
    if (
        kind == "task"
        and old
        and isinstance(d.get("items"), list)
        and isinstance(d.get("reminders"), list)
    ):
        items = {
            i.get("id")
            for i in d["items"]
            if isinstance(i, dict) and isinstance(i.get("id"), str)
        }
        d = {
            **d,
            "reminders": [
                b
                for b in d["reminders"]
                if not isinstance(b, dict)
                or b.get("item") is None
                or b.get("item") in items
            ],
        }
    if (
        kind == "task"
        and old
        and d.get("states") == old.get("states")
        and d.get("view", old["view"]) != old["view"]
    ):
        d = {
            **d,
            "states": (
                list(STATUSES) if d["view"] == "board" else ["todo", "done"]
            ),
        }
    if (
        kind == "task"
        and old
        and old.get("schedule_mode") == "items"
        and d.get("schedule_mode", "items") != "items"
    ):
        raise ValueError(
            "Item scheduling cannot revert to task-level scheduling"
        )
    if kind == "task" and old and old.get("schedule_mode") == "items":
        d = {**d, "schedule_mode": "items"}
    has_item_dates = isinstance(d.get("items"), list) and any(
        isinstance(i, dict)
        and any(k in i for k in ("start", "deadline", "duration"))
        for i in d["items"]
    )
    if (
        kind == "task"
        and old
        and old.get("schedule_mode", "legacy") == "legacy"
        and (d.get("schedule_mode") == "items" or has_item_dates)
    ):
        # Preserve old aggregate values separately; no invented allocation.
        if (
            any(
                old.get(k) is not None
                for k in ("start", "deadline", "duration")
            )
            and "legacy_schedule" not in d
        ):
            d = {**d, "legacy_schedule": schedule(old)}
    data = validate(kind, d)
    if old:
        if old["kind"] != kind or old["revision"] != rev:
            raise ValueError("Record changed in another view")
    elif (
        rev
        or c.execute(
            "SELECT 1 FROM planner_deleted WHERE id=?", (id,)
        ).fetchone()
    ):
        raise ValueError("Record unavailable or deleted")
    all_records[id] = {"id": id, "kind": kind, "revision": rev + 1, **data}
    graph_check(all_records)
    write(c, id, kind, rev + 1, data)
    if kind in ("task", "event"):
        from . import reminders

        reminders.reconcile(c, id, data["reminders"], resume_future=True)
    if kind in ("task", "project"):
        touch_project(c, id, all_records)
    if not old and "folder" in d:
        set_collection(
            c, {"kind": kind, "owner": id, "folder": d["folder"]}
        )
    return get(c, id)


def delete(c, d):
    if not c.in_transaction:
        c.execute("BEGIN IMMEDIATE")
    id = uid(d.get("id"))
    r = get(c, id)
    if (
        d.get("confirm") is not True
        or revision(d.get("revision")) != r["revision"]
    ):
        raise ValueError("Confirm current record deletion")
    if r["kind"] in ("task", "project"):
        touch_project(c, id, records(c), True)
    c.execute(
        "DELETE FROM planner_preferences WHERE key LIKE ?",
        ("hidden_reminder:" + id + ":%",),
    )
    c.execute(
        "DELETE FROM planner_preferences WHERE key=? OR key LIKE ?",
        (
            (
                collection_key(r["kind"], id)
                if r["kind"] in ("task", "project", "event")
                else ""
            ),
            "collection:reminder:" + id + ":%",
        ),
    )
    c.execute("DELETE FROM planner_records WHERE id=?", (id,))
    c.execute("INSERT INTO planner_deleted VALUES(?,?)", (id, r["revision"]))
    return {"deleted": id}


def summary(r):
    result = {
        k: v
        for k, v in r.items()
        if k not in ("items", "edges", "members", "reminders", "gert_model")
    }
    if r["kind"] == "task":
        result.update(
            done=done(r),
            completed=sum(i["status"] == "done" for i in r["items"]),
            total=len(r["items"]),
            item_states=sorted({i["status"] for i in r["items"]}),
        )
    return result


def view(c, id):
    all_records = records(c)
    r = all_records.get(uid(id))
    if not r:
        raise ValueError("Record unavailable")
    if r["kind"] == "project":
        scope = descendants(r["id"], all_records) | {r["id"]}
        rollups = project_rollups({i: all_records[i] for i in scope})
        tasks = {i: rollups[i] for i in r["members"]}
        from . import gert

        anchor = r.get("start") or rollups[r["id"]]["start"]
        forecast = (
            (
                shared_pert({**r, "start": anchor}, all_records, tasks)
                if shared_members(r["id"], all_records)
                else pert({**r, "start": anchor}, tasks)
            )
            if r["mode"] == "pert"
            else gert.forecast(r, all_records) if r["mode"] == "gert" else None
        )
        if forecast is not None:
            forecast = {
                **forecast,
                "shared_members": shared_members(r["id"], all_records),
            }
        return {
            "record": r,
            "tasks": [summary(t) for t in tasks.values()],
            "forecast": forecast,
        }
    return {"record": r}


def references(c, id):
    from . import features

    r = get(c, id)
    kind = r["kind"]
    if kind not in ("task", "project"):
        return {"notes": 0, "projects": 0}
    count = 0
    for row in c.execute("SELECT blocks FROM notes"):
        if any(
            b.get("type") == kind + "_link" and b.get("target_id") == id
            for b in features.walk_blocks(features.decode(row["blocks"]))
        ):
            count += 1
    return {
        "notes": count,
        "projects": sum(
            p["kind"] == "project" and id in p["members"]
            for p in records(c).values()
        ),
    }


def collection_key(kind, id, rid=None):
    if kind not in ("task", "project", "reminder", "event"):
        raise ValueError("Invalid collection")
    return (
        "collection:"
        + kind
        + ":"
        + uid(id)
        + (":" + uid(rid) if kind == "reminder" else "")
    )


def collection_meta(c, kind, id, rid=None):
    key = collection_key(kind, id, rid)
    row = c.execute(
        "SELECT value FROM planner_preferences WHERE key=?", (key,)
    ).fetchone()
    meta = json.loads(row[0]) if row else {}
    from . import folders

    folder = meta.get("folder")
    if folder and not folders.exists(c, kind, folder):
        folder = None
    return {"pinned": bool(meta.get("pinned")), "folder": folder}


def set_collection(c, d):
    kind = d.get("kind")
    id = uid(d.get("owner"))
    rid = d.get("id")
    key = collection_key(kind, id, rid)
    if kind == "reminder":
        if not c.execute(
            "SELECT 1 FROM note_reminder_state WHERE note_id=? AND block_id=?",
            (id, uid(rid)),
        ).fetchone():
            raise ValueError("Reminder unavailable")
    elif get(c, id)["kind"] != kind:
        raise ValueError("Record unavailable")
    meta = collection_meta(c, kind, id, rid)
    if "pinned" in d:
        meta["pinned"] = hidden(d["pinned"])
    if "folder" in d:
        from . import folders

        meta["folder"] = folders.validate(c, kind, d["folder"])
    c.execute(
        "INSERT OR REPLACE INTO planner_preferences VALUES(?,?)",
        (key, json.dumps(meta)),
    )
    return meta


def delete_reminder(c, d):
    from . import features, reminders

    owner = uid(d.get("owner"))
    rid = uid(d.get("id"))
    if d.get("confirm") is not True:
        raise ValueError("Confirm reminder deletion")
    if not c.execute(
        "SELECT 1 FROM note_reminder_state WHERE note_id=? AND block_id=?",
        (owner, rid),
    ).fetchone():
        raise ValueError("Reminder unavailable")
    row = c.execute(
        "SELECT blocks,revision FROM notes WHERE id=?", (owner,)
    ).fetchone()
    if row:
        if row["revision"] != revision(d.get("revision")):
            raise ValueError("Record changed in another view")
        blocks = features.decode(row["blocks"])
        if (
            features.reminder_only(row["blocks"])
            and sum(b["type"] == "reminder" for b in blocks) == 1
        ):
            c.execute(
                "INSERT OR IGNORE INTO deleted_notes SELECT id,revision FROM notes WHERE id=?",
                (owner,),
            )
            c.execute("DELETE FROM notes WHERE id=?", (owner,))
        else:
            features.archive(c, owner)
            blocks = [
                b
                for b in blocks
                if not (b["type"] == "reminder" and b["id"] == rid)
            ]
            import time

            c.execute(
                "UPDATE notes SET blocks=?,revision=revision+1,updated=? WHERE id=?",
                (features.encode(blocks), int(time.time() * 1000), owner),
            )
            features.index(c, owner)
    else:
        r = get(c, owner)
        if r["revision"] != revision(d.get("revision")):
            raise ValueError("Record changed in another view")
        r["reminders"] = [b for b in r["reminders"] if b["id"] != rid]
        write(c, owner, r["kind"], r["revision"] + 1, validate(r["kind"], r))
        reminders.reconcile(c, owner, r["reminders"])
    c.execute(
        "DELETE FROM planner_preferences WHERE key IN (?,?)",
        (
            "hidden_reminder:" + owner + ":" + rid,
            collection_key("reminder", owner, rid),
        ),
    )
    return {"deleted": rid}
