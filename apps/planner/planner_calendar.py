"""Civil calendar, holidays and bounded occurrence expansion."""

import datetime as dt
import json

from shared.schedule_contract import epoch, MAX_EPOCH
from .record_model import day, done, hidden, title, uid
from .project_forecast import ancestors, graph_check, primary_project

HOLIDAY_REGIONS = ("", "IT", "IT-BR", "IT-MI", "IT-BR-MI")


def easter(y):
    a = y % 19
    b = y // 100
    c = y % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    x = h + l - 7 * m + 114
    return dt.date(y, x // 31, x % 31 + 1)


def holidays(y, region="IT"):
    fixed = {
        (1, 1): "Capodanno",
        (1, 6): "Epifania",
        (4, 25): "Festa della Liberazione",
        (5, 1): "Festa dei Lavoratori",
        (6, 2): "Festa della Repubblica",
        (8, 15): "Ferragosto",
        (11, 1): "Ognissanti",
        (12, 8): "Immacolata Concezione",
        (12, 25): "Natale",
        (12, 26): "Santo Stefano",
    }
    if y >= 2026:
        fixed[(10, 4)] = "San Francesco d’Assisi"
    if region in ("IT-MI", "IT-BR-MI"):
        fixed[(12, 7)] = "Sant’Ambrogio (Milano)"
    if region in ("IT-BR", "IT-BR-MI"):
        # Patronal public-office closure is normally the Monday following
        # the first Sunday in September, subject to annual municipal order.
        first = dt.date(y, 9, 1)
        yield first + dt.timedelta(
            days=(6 - first.weekday()) % 7 + 1
        ), "Santi Patroni (Brindisi)"
    e = easter(y)
    yield e, "Pasqua"
    yield e + dt.timedelta(days=1), "Pasquetta"
    for (m, d), name in fixed.items():
        yield dt.date(y, m, d), name


def region(c):
    r = c.execute(
        "SELECT value FROM planner_preferences WHERE key='holiday_region'"
    ).fetchone()
    if not r:
        return "IT"
    return r[0] if r[0] in HOLIDAY_REGIONS else "IT"


def holiday_rules(value):
    if not isinstance(value, list) or len(value) > 100:
        raise ValueError("Too many optional holidays")
    result = []
    ids = set()
    for r in value:
        if not isinstance(r, dict):
            raise ValueError("Invalid holiday rule")
        i = uid(r.get("id"))
        kind = r.get("kind")
        if i in ids:
            raise ValueError("Duplicate holiday")
        ids.add(i)
        out = {
            "id": i,
            "title": title(r.get("title")),
            "kind": kind,
            "enabled": hidden(r.get("enabled", True)),
        }
        if kind == "once":
            out["date"] = day(r.get("date"))
            if not out["date"]:
                raise ValueError("Invalid holiday date")
        elif kind == "annual":
            m, d = r.get("month"), r.get("day")
            if type(m) is not int or type(d) is not int:
                raise ValueError("Invalid holiday date")
            dt.date(2000, m, d)
            out.update(month=m, day=d)
        elif kind == "easter":
            offset = r.get("offset")
            if type(offset) is not int or not -90 <= offset <= 90:
                raise ValueError("Invalid Easter offset")
            out["offset"] = offset
        else:
            raise ValueError("Invalid holiday rule")
        result.append(out)
    return result


def optional_holidays(c):
    r = c.execute(
        "SELECT value FROM planner_preferences WHERE key='optional_holidays'"
    ).fetchone()
    return holiday_rules(json.loads(r[0])) if r else []


def optional_occurrences(r, y):
    if r["kind"] == "once":
        d = dt.date.fromisoformat(r["date"])
        if d.year == y:
            yield d
    elif r["kind"] == "annual":
        try:
            yield dt.date(y, r["month"], r["day"])
        except ValueError:
            pass  # February 29 only in leap years.
    else:
        try:
            yield easter(y) + dt.timedelta(days=r["offset"])
        except OverflowError:
            pass


def build_calendar(
    c,
    d,
    *,
    load_records,
    visible_ids=None,
    visible_note_ids=None,
    visible_reminders=None
):
    start, end = day(d.get("start")), day(d.get("end"))
    if (
        not start
        or not end
        or not 0
        <= (dt.date.fromisoformat(end) - dt.date.fromisoformat(start)).days
        <= 366
    ):
        raise ValueError("Invalid calendar range")
    all_records = load_records(c)
    owners = graph_check(all_records)
    entries = []
    if visible_ids is not None:
        all_records = {i: r for i, r in all_records.items() if i in visible_ids}
    for r in all_records.values():
        if r["kind"] not in ("task", "event"):
            continue
        if r["kind"] == "event" and r.get("clock"):
            continue
        if r["kind"] == "task" and r.get("schedule_mode") == "items":
            for item in r["items"]:
                a = item.get("start") or item.get("deadline")
                b = item.get("deadline") or a
                if a and a <= end and b >= start:
                    entries.append(
                        {
                            "id": r["id"],
                            "item": item["id"],
                            "kind": "task",
                            "title": item["title"],
                            "start": a,
                            "end": b,
                            "project": primary_project(r["id"], owners),
                            "done": item["status"] == "done",
                        }
                    )
            continue
        a = r.get("start") or r.get("deadline")
        b = r.get("deadline") or a
        if a and a <= end and b >= start:
            entries.append(
                {
                    "id": r["id"],
                    "kind": r["kind"],
                    "title": r["title"],
                    "start": a,
                    "end": b,
                    "project": primary_project(r["id"], owners),
                    "done": done(r) if r["kind"] == "task" else False,
                }
            )
    from . import features

    for r in c.execute(
        "SELECT n.id,n.title,n.blocks,d.day FROM planner_note_dates d JOIN notes n ON n.id=d.note_id WHERE d.day BETWEEN ? AND ?",
        (start, end),
    ):
        if visible_note_ids is not None and r["id"] not in visible_note_ids:
            continue
        blocks = features.decode(r["blocks"])
        if visible_note_ids is not None:
            blocks = [
                b
                for b in blocks
                if b["type"] == "text"
                and all("href" not in run for run in b.get("runs", []))
            ]
        entries.append(
            {
                "id": r["id"],
                "kind": "note",
                "title": features.display_title(r["title"], blocks),
                "start": r["day"],
                "end": r["day"],
            }
        )
    from . import reminders

    first = dt.date.fromisoformat(start)
    last = dt.date.fromisoformat(end)
    # Timed occurrences are nonnegative Unix epochs. Avoid converting civil
    # year 1 or overflowing date.max when a user browses an extreme year.
    lo = (
        int(dt.datetime.combine(first, dt.time()).timestamp())
        if first.year >= 1969
        else -86400
    )
    hi = (
        MAX_EPOCH + 1
        if last == dt.date.max
        else (
            (
                int(dt.datetime.combine(last, dt.time(23, 59, 59)).timestamp())
                + 1
            )
            if last.year >= 1969
            else -86400
        )
    )
    hi = min(hi, MAX_EPOCH + 1)
    truncated = False
    for r in all_records.values():
        clock = r.get("clock")
        if r["kind"] != "event" or not clock:
            continue
        cursor = lo - clock["seconds"] - 1
        while len(entries) < 5000:
            due = reminders.occurrence_after(clock, cursor)
            if (
                due is None
                or due >= hi
                or not epoch(due + clock["seconds"] - 1)
            ):
                break
            cursor = due
            finish = due + clock["seconds"]
            if finish <= lo:
                continue
            entries.append(
                {
                    "id": r["id"],
                    "kind": "event",
                    "title": r["title"],
                    "start": dt.datetime.fromtimestamp(due).date().isoformat(),
                    "end": dt.datetime.fromtimestamp(finish - 1)
                    .date()
                    .isoformat(),
                    "time": due,
                    "end_time": finish,
                }
            )
        if len(entries) >= 5000:
            truncated = True
            break
    for b in (
        reminders.entries(c) if visible_reminders is None else visible_reminders
    ):
        if not b["enabled"]:
            continue
        lead = b.get("lead", 0) * 60
        # Delivery state is authoritative. A past, completed or delivered
        # occurrence must not be reconstructed from the original anchor.
        next_due = b.get("next_due")
        cursor = (
            max(lo - lead - 1, next_due - 1) if next_due is not None else None
        )
        while cursor is not None and len(entries) < 5000:
            due = reminders.occurrence_after(b, cursor)
            if due is None or due + lead >= hi:
                break
            event = due + lead
            stamp = dt.datetime.fromtimestamp(event).date().isoformat()
            entries.append(
                {
                    "id": b["note_id"],
                    "reminder_id": b["id"],
                    "owner_kind": b.get("owner_kind", "note"),
                    "project": b.get("project"),
                    "item": b.get("item"),
                    "kind": "reminder",
                    "title": b["title"] or b["note_title"],
                    "start": stamp,
                    "end": stamp,
                    "time": event,
                    "alert": due,
                }
            )
            cursor = due
        if len(entries) >= 5000:
            truncated = True
            break
        snooze = b.get("snooze")
        if snooze is not None and lo <= snooze < hi:
            stamp = dt.datetime.fromtimestamp(snooze).date().isoformat()
            entries.append(
                {
                    "id": b["note_id"],
                    "reminder_id": b["id"],
                    "owner_kind": b.get("owner_kind", "note"),
                    "project": b.get("project"),
                    "item": b.get("item"),
                    "kind": "snooze",
                    "title": b["title"] or b["note_title"],
                    "start": stamp,
                    "end": stamp,
                    "time": snooze,
                }
            )
    selected = region(c)
    custom = optional_holidays(c)
    marks = []
    for y in range(first.year, last.year + 1):
        if selected:
            marks.extend(
                (d, name, selected) for d, name in holidays(y, selected)
            )
        for rule in custom:
            if rule["enabled"]:
                marks.extend(
                    (d, rule["title"], "optional")
                    for d in optional_occurrences(rule, y)
                )
    if last.year < dt.MAXYEAR:
        for rule in custom:
            if (
                rule["enabled"]
                and rule["kind"] == "easter"
                and rule["offset"] < 0
            ):
                marks.extend(
                    (d, rule["title"], "optional")
                    for d in optional_occurrences(rule, last.year + 1)
                )
    for date, name, source in marks:
        stamp = date.isoformat()
        if start <= stamp <= end:
            entries.append(
                {
                    "id": stamp,
                    "kind": "holiday",
                    "title": name,
                    "start": stamp,
                    "end": stamp,
                    "region": source,
                }
            )
    for entry in entries:
        if entry["id"] in owners:
            entry["projects"] = list(owners[entry["id"]])
            entry["project_path"] = list(ancestors(entry["id"], owners))
    return {
        "entries": sorted(
            entries, key=lambda r: (r["start"], r["kind"], r["id"])
        ),
        "timezone": str(dt.datetime.now().astimezone().tzinfo),
        "holiday_region": selected,
        "truncated": truncated,
    }
