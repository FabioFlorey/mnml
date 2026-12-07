"""Planner backup validation and revision-safe restore finalization."""

import json

from .record_model import uid, day, validate
from .record_store import revision, storage_data, collection_key, records
from .project_forecast import graph_check
from .planner_calendar import HOLIDAY_REGIONS, holiday_rules


def backup_row(table, row, previous):
    if table == "planner_records":
        id = uid(row["id"])
        kind = row["kind"]
        rev = revision(row["revision"])
        if rev < 1:
            raise ValueError("Invalid revision")
        return {
            "id": id,
            "kind": kind,
            "revision": max(rev, previous.get(id, 0) + 1),
            "data": json.dumps(
                storage_data(kind, validate(kind, json.loads(row["data"]))),
                ensure_ascii=False,
                separators=(",", ":"),
            ),
        }
    if table == "planner_deleted":
        return {"id": uid(row["id"]), "revision": revision(row["revision"])}
    if table == "planner_note_dates":
        v = day(row["day"])
        if not v:
            raise ValueError("Invalid calendar date")
        return {"note_id": uid(row["note_id"]), "day": v}
    if table == "planner_preferences":
        key, value = row["key"], row["value"]
        if key == "holiday_region" and value in (*HOLIDAY_REGIONS, "FR", "DE"):
            if value not in HOLIDAY_REGIONS:
                row = {**row, "value": "IT"}
        elif key == "note_filters":
            from .note_filters import validate_filters

            row = {**row, "value": json.dumps(validate_filters(json.loads(value)), ensure_ascii=False)}
        elif key == "optional_holidays":
            row = {
                **row,
                "value": json.dumps(
                    holiday_rules(json.loads(value)), ensure_ascii=False
                ),
            }
        elif (
            key == "laptop_minutes"
            and isinstance(value, str)
            and value.isascii()
            and value.isdigit()
            and len(value) <= 4
            and 1 <= int(value) <= 1440
        ):
            pass
        elif (
            isinstance(key, str)
            and key.startswith("hidden_note:")
            and uid(key[12:]) == key[12:]
            and value == "1"
        ):
            pass
        elif isinstance(key, str) and key.startswith("collection:"):
            parts = key.split(":")
            if (
                len(parts) not in (3, 4)
                or collection_key(
                    parts[1], parts[2], parts[3] if len(parts) == 4 else None
                )
                != key
            ):
                raise ValueError("Invalid collection metadata")
            meta = json.loads(value)
            if (
                set(meta) != {"pinned", "folder"}
                or type(meta["pinned"]) is not bool
                or meta["folder"] is not None
                and uid(meta["folder"]) != meta["folder"]
            ):
                raise ValueError("Invalid collection metadata")
        elif (
            isinstance(key, str)
            and key.startswith("hidden_reminder:")
            and value == "1"
        ):
            parts = key.split(":")
            if len(parts) != 3 or any(uid(v) != v for v in parts[1:]):
                raise ValueError("Invalid reminder privacy")
        else:
            raise ValueError("Invalid Planner preference")
    return row


def finish_restore(c, previous):
    all_records = records(c)
    graph_check(all_records)
    if c.execute(
        "SELECT 1 FROM planner_preferences p LEFT JOIN notes n ON n.id=substr(p.key,13) WHERE p.key LIKE 'hidden_note:%' AND n.id IS NULL"
    ).fetchone():
        raise ValueError("Invalid note visibility reference")
    if c.execute(
        "SELECT 1 FROM planner_records JOIN notes USING(id)"
    ).fetchone():
        raise ValueError("Duplicate owner ID")
    if c.execute(
        "SELECT 1 FROM planner_deleted JOIN planner_records USING(id)"
    ).fetchone():
        raise ValueError("Invalid deleted record")
    for row in c.execute(
        "SELECT key FROM planner_preferences WHERE key LIKE 'collection:%'"
    ).fetchall():
        key = row[0]
        _, kind, id, *rest = key.split(":")
        if kind == "reminder":
            # Reminder state for planner records is restored immediately after
            # this function; verify actual configurations rather than state.
            owner = all_records.get(id)
            if owner:
                valid = any(
                    b["id"] == rest[0] for b in owner.get("reminders", [])
                )
            else:
                valid = bool(
                    c.execute(
                        "SELECT 1 FROM note_reminder_state WHERE note_id=? AND block_id=?",
                        (id, rest[0]),
                    ).fetchone()
                )
        else:
            valid = id in all_records and all_records[id]["kind"] == kind
        if not valid:
            c.execute("DELETE FROM planner_preferences WHERE key=?", (key,))
    for id, rev in previous.items():
        if id not in all_records:
            c.execute(
                "INSERT INTO planner_deleted VALUES(?,?) ON CONFLICT(id) DO UPDATE SET revision=MAX(revision,excluded.revision)",
                (id, rev),
            )
