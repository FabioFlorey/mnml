"""Planner persistence, revisions and action dispatch.

Validation, forecasting and calendar helpers remain available here for
existing callers; their implementations live in focused modules.
"""

import json
import uuid
import datetime as dt

from .record_model import (
    KINDS,
    STATUSES,
    MAX_ITEMS,
    MAX_MEMBERS,
    MAX_EDGES,
    uid,
    title,
    day,
    hidden,
    duration,
    workflow,
    schedule,
    item_rollup,
    validate,
    order,
    done,
)
from .project_forecast import (
    pert,
    forecast_dates,
    graph_check,
    ancestors,
    primary_project,
    inherited_hidden,
    descendants,
    shared_members,
    shared_pert,
    project_rollups,
)
from .planner_calendar import (
    HOLIDAY_REGIONS,
    easter,
    holidays,
    region,
    holiday_rules,
    optional_holidays,
    optional_occurrences,
    build_calendar,
)

from shared.schedule_contract import epoch, MAX_EPOCH, MAX_DURATION_DAYS

# Stable facade for existing API, reminder, backup and laptop callers.
from .record_store import (
    TABLES,
    schema,
    unpack,
    records,
    get,
    revision,
    storage_data,
    write,
    touch_project,
    save,
    delete,
    summary,
    view,
    references,
    collection_key,
    collection_meta,
    set_collection,
    delete_reminder,
)
from .planner_backup import backup_row, finish_restore


# Italy national calendar based on statutory rules in force from 2026.
# https://www.normattiva.it/eli/id/1949/05/31/049U0260/CONSOLIDATED/20260101
# https://www.normattiva.it/eli/id/2025/10/10/25G00153/CONSOLIDATED/20260925
def calendar(
    c, d, *, visible_ids=None, visible_note_ids=None, visible_reminders=None
):
    return build_calendar(
        c,
        d,
        load_records=records,
        visible_ids=visible_ids,
        visible_note_ids=visible_note_ids,
        visible_reminders=visible_reminders,
    )


def examples(c):
    # Explicit, idempotent demonstration records; never seed on app start.
    from . import features, reminders
    import time

    ns = uuid.UUID("f2b61a94-4a46-49de-b37d-ec03f8ff094a")
    ids = {
        k: str(uuid.uuid5(ns, k))
        for k in (
            "note",
            "reminder",
            "alert",
            "task",
            "project",
            "item1",
            "item2",
        )
    }
    now = int(time.time() * 1000)
    today = dt.date.today().isoformat()
    created = []
    for kind, label, blocks in [
        (
            "note",
            "Example note",
            [
                {
                    "type": "text",
                    "runs": [
                        {
                            "text": "A sample note. Edit this text or delete the example.",
                            "marks": [],
                        }
                    ],
                }
            ],
        ),
        (
            "reminder",
            "Example reminder",
            [
                {
                    "type": "reminder",
                    "id": ids["alert"],
                    "title": "Example reminder",
                    "description": "Sample reminder for tomorrow",
                    "due": int(time.time()) + 86400,
                    "repeat": "once",
                    "enabled": True,
                }
            ],
        ),
    ]:
        id = ids[kind]
        if not c.execute(
            "SELECT 1 FROM notes WHERE id=? UNION SELECT 1 FROM deleted_notes WHERE id=? UNION SELECT 1 FROM planner_records WHERE id=? UNION SELECT 1 FROM planner_deleted WHERE id=?",
            (id, id, id, id),
        ).fetchone():
            c.execute(
                "INSERT INTO notes(id,title,blocks,created,updated) VALUES(?,?,?,?,?)",
                (
                    id,
                    label,
                    features.encode(features.validate_blocks(blocks)),
                    now,
                    now,
                ),
            )
            features.index(c, id)
            created.append(kind)
    for kind, data in [
        (
            "task",
            {
                "title": "Example task",
                "states": ["todo", "done"],
                "schedule_mode": "items",
                "items": [
                    {
                        "id": ids["item1"],
                        "title": "Prepare materials",
                        "status": "done",
                        "start": today,
                        "deadline": today,
                        "duration": [0.5, 0.5, 0.5],
                    },
                    {
                        "id": ids["item2"],
                        "title": "Review checklist",
                        "status": "todo",
                        "start": today,
                        "deadline": today,
                        "duration": [0.5, 0.5, 0.5],
                    },
                ],
            },
        ),
        (
            "project",
            {
                "title": "Example project",
                "members": [],
                "start": today,
                "mode": "pert",
            },
        ),
    ]:
        id = ids[kind]
        if not c.execute(
            "SELECT 1 FROM planner_records WHERE id=? UNION SELECT 1 FROM planner_deleted WHERE id=? UNION SELECT 1 FROM notes WHERE id=? UNION SELECT 1 FROM deleted_notes WHERE id=?",
            (id, id, id, id),
        ).fetchone():
            if kind == "project":
                current = records(c)
                if ids["task"] in current and not any(
                    ids["task"] in p.get("members", [])
                    for p in current.values()
                ):
                    data["members"] = [ids["task"]]
            write(c, id, kind, 1, validate(kind, data))
            created.append(kind)
    return {"created": created}


def action(c, name, d):
    """Filter phone projections and authorize changes within their database transaction."""
    if not isinstance(d, dict):
        raise ValueError("Invalid request")
    from . import privacy
    if name == "planner_note_filters":
        from . import note_filters
        return note_filters.action(c, d)
    read = name in ("planner_list", "planner_get", "planner_calendar", "planner_get_note_date",
                    "planner_references", "planner_folders") or not d
    c.execute("BEGIN" if read else "BEGIN IMMEDIATE")
    access = privacy.Access(c, phone=True)
    access.bind(c)
    access.guard(c, name, d)
    if name in (
        "planner_collection",
        "planner_delete_reminder",
        "planner_examples",
    ):
        return (
            set_collection(c, d)
            if name == "planner_collection"
            else (
                delete_reminder(c, d)
                if name == "planner_delete_reminder"
                else examples(c)
            )
        )
    if name == "planner_folders":
        from . import folders

        return {"folders": [r for r in folders.list_folders(c, d.get("kind", "note"))
                            if r["id"] not in access.folders]}
    if name == "planner_list":
        all_records = records(c)
        owners = graph_check(all_records)
        unavailable = access.records | access.partial
        complete = {i: r for i, r in all_records.items() if i not in unavailable}
        rollups = project_rollups(complete, forecasts=False)
        return {
            **({"protected_records": access.targets} if access.targets else {}),
            "records": [
                access.decorate(r["kind"], {
                    **summary(rollups[r["id"]]),
                    **(
                        collection_meta(c, r["kind"], r["id"])
                        if r["kind"] in ("task", "project", "event")
                        else {}
                    ),
                    "inherited_hidden": inherited_hidden(
                        r["id"], all_records, owners
                    ),
                    "parent": primary_project(r["id"], owners),
                    "parents": list(owners.get(r["id"], ())),
                    "ancestors": list(ancestors(r["id"], owners)),
                })
                for r in complete.values()
            ]
        }
    if name == "planner_laptop_settings":
        if not d:
            row = c.execute(
                "SELECT value FROM planner_preferences WHERE key='laptop_minutes'"
            ).fetchone()
            return {
                "minutes": int(row[0]) if row else 60,
                "available": False,
                "reason": "Open Connect laptop on the phone to provision HTTPS and approve a browser.",
            }
        minutes = d.get("minutes")
        if type(minutes) is not int or not 1 <= minutes <= 1440:
            raise ValueError("Invalid session duration")
        c.execute(
            "INSERT INTO planner_preferences VALUES('laptop_minutes',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (str(minutes),),
        )
        return {
            "minutes": minutes,
            "available": False,
            "reason": "Open Connect laptop on the phone to provision HTTPS and approve a browser.",
        }
    if name == "planner_reminder_privacy":
        owner = uid(d.get("owner"))
        rid = uid(d.get("id"))
        if not c.execute(
            "SELECT 1 FROM note_reminder_state WHERE note_id=? AND block_id=?",
            (owner, rid),
        ).fetchone():
            raise ValueError("Reminder unavailable")
        key = "hidden_reminder:" + owner + ":" + rid
        if hidden(d.get("hidden")):
            c.execute(
                "INSERT OR REPLACE INTO planner_preferences VALUES(?, '1')",
                (key,),
            )
        else:
            c.execute("DELETE FROM planner_preferences WHERE key=?", (key,))
        return {"hidden": d["hidden"]}
    if name == "planner_record_privacy":
        id = uid(d.get("id"))
        r = get(c, id)
        if r["revision"] != revision(d.get("revision")):
            raise ValueError("Record changed in another view")
        r["hidden"] = hidden(d.get("hidden"))
        write(c, id, r["kind"], r["revision"] + 1, validate(r["kind"], r))
        if r["kind"] in ("task", "project"):
            touch_project(c, id, records(c))
        return get(c, id)
    if name == "planner_note_privacy":
        id = uid(d.get("id"))
        if not c.execute("SELECT 1 FROM notes WHERE id=?", (id,)).fetchone():
            raise ValueError("Save the note first")
        key = "hidden_note:" + id
        if "hidden" in d:
            if hidden(d["hidden"]):
                c.execute(
                    "INSERT OR REPLACE INTO planner_preferences VALUES(?, '1')",
                    (key,),
                )
            else:
                c.execute("DELETE FROM planner_preferences WHERE key=?", (key,))
        return {
            "hidden": bool(
                c.execute(
                    "SELECT 1 FROM planner_preferences WHERE key=?", (key,)
                ).fetchone()
            )
        }
    if name == "planner_holidays":
        if not d:
            return {"region": region(c), "optional": optional_holidays(c)}
        value = d.get("region")
        if value not in HOLIDAY_REGIONS:
            raise ValueError("Unsupported holiday region")
        if "expected" in d and holiday_rules(
            d["expected"]
        ) != optional_holidays(c):
            raise ValueError("Record changed in another view")
        c.execute(
            "INSERT INTO planner_preferences VALUES('holiday_region',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (value,),
        )
        if "optional" in d:
            rules = holiday_rules(d["optional"])
            legacy = {
                r["id"]: r
                for r in optional_holidays(c)
                if r["kind"] == "easter"
            }
            for rule in rules:
                if rule["kind"] == "easter" and (
                    rule["id"] not in legacy
                    or {k: v for k, v in rule.items() if k != "enabled"}
                    != {
                        k: v
                        for k, v in legacy[rule["id"]].items()
                        if k != "enabled"
                    }
                ):
                    raise ValueError("Easter rules are read-only")
            c.execute(
                "INSERT INTO planner_preferences VALUES('optional_holidays',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (json.dumps(rules, ensure_ascii=False),),
            )
        return {"region": value, "optional": optional_holidays(c)}
    if name == "planner_get":
        return view(c, d.get("id"))
    if name == "planner_references":
        return references(c, uid(d.get("id")))
    if name == "planner_save":
        return save(c, d)
    if name == "planner_delete":
        return delete(c, d)
    if name == "planner_calendar":
        if access.blocked:
            from . import reminders
            ids = {r[0] for r in c.execute("SELECT id FROM planner_records")} - access.records - access.partial
            notes = {r[0] for r in c.execute("SELECT id FROM notes WHERE fp_visible(id)")}
            return calendar(c, d, visible_ids=ids, visible_note_ids=notes,
                            visible_reminders=[r for r in reminders.entries(c) if access.visible(r["note_id"])])
        return calendar(c, d)
    if name == "planner_note_date":
        id = uid(d.get("id"))
        v = day(d.get("day"))
        if not c.execute("SELECT 1 FROM notes WHERE id=?", (id,)).fetchone():
            raise ValueError("Save the note first")
        existing = c.execute(
            "SELECT day FROM planner_note_dates WHERE note_id=?", (id,)
        ).fetchone()
        if "expected" in d and day(d["expected"]) != (
            existing[0] if existing else None
        ):
            raise ValueError("Record changed in another view")
        if v:
            c.execute(
                "INSERT INTO planner_note_dates VALUES(?,?) ON CONFLICT(note_id) DO UPDATE SET day=excluded.day",
                (id, v),
            )
        else:
            c.execute("DELETE FROM planner_note_dates WHERE note_id=?", (id,))
        return {"day": v}
    if name == "planner_get_note_date":
        r = c.execute(
            "SELECT day FROM planner_note_dates WHERE note_id=?",
            (uid(d.get("id")),),
        ).fetchone()
        return {"day": r[0] if r else None}
    raise ValueError("Unknown Planner action")
