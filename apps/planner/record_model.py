"""Planner record validation, entered schedules and dependency ordering."""

import datetime as dt
import json
import math
import uuid
from collections import deque

from shared.schedule_contract import epoch, MAX_DURATION_DAYS

KINDS = ("task", "project", "event")
STATUSES = ("todo", "progress", "done")
MAX_ITEMS = 200
MAX_MEMBERS = 200
MAX_EDGES = 2000


def uid(v):
    if not isinstance(v, str):
        raise ValueError("Invalid record ID")
    return str(uuid.UUID(v))


def title(v):
    if not isinstance(v, str) or not v.strip() or len(v.encode()) > 1024:
        raise ValueError("Invalid title")
    return v.strip()


def day(v):
    if v is None or v == "":
        return None
    if not isinstance(v, str):
        raise ValueError("Invalid date")
    d = dt.date.fromisoformat(v)
    if d.isoformat() != v:
        raise ValueError("Invalid date")
    return v


def hidden(v):
    if type(v) is not bool:
        raise ValueError("Invalid visibility")
    return v


def duration(v):
    if v is None:
        return None
    if (
        not isinstance(v, list)
        or len(v) != 3
        or any(
            type(x) not in (int, float)
            or not 0 <= x <= MAX_DURATION_DAYS
            or not math.isfinite(x)
            for x in v
        )
    ):
        raise ValueError("Invalid duration")
    if not v[0] <= v[1] <= v[2]:
        raise ValueError("Expected O ≤ M ≤ P")
    return v


def workflow(d):
    states = d.get("states")
    if states is None:
        states = (
            list(STATUSES)
            if d.get("view", "checklist") == "board"
            or isinstance(d.get("items"), list)
            and any(
                i.get("status") == "progress"
                for i in d["items"]
                if isinstance(i, dict)
            )
            else ["todo", "done"]
        )
    if (
        not isinstance(states, list)
        or len(states) < 2
        or states[0] != "todo"
        or states[-1] != "done"
        or any(
            not isinstance(s, str)
            or not s.strip()
            or s != s.strip()
            or len(s.encode()) > 80
            or any(ord(ch) < 32 for ch in s)
            for s in states
        )
        or len(set(states)) != len(states)
    ):
        raise ValueError("Invalid workflow states")
    return states


def schedule(d):
    start, end = day(d.get("start")), day(d.get("deadline"))
    if start and end and end < start:
        raise ValueError("Deadline precedes start")
    return {
        "start": start,
        "deadline": end,
        "duration": duration(d.get("duration")),
    }


def item_rollup(items):
    starts = [
        i.get("start") or i.get("deadline")
        for i in items
        if i.get("start") or i.get("deadline")
    ]
    ends = [
        i.get("deadline") or i.get("start")
        for i in items
        if i.get("deadline") or i.get("start")
    ]
    estimates = [i.get("duration") for i in items]
    # Items are sequential within a task unless a future explicit item DAG exists.
    return {
        "start": min(starts, default=None),
        "deadline": max(ends, default=None),
        "duration": (
            [sum(v[j] for v in estimates) for j in range(3)]
            if estimates and all(v is not None for v in estimates)
            else None
        ),
    }


def validate(kind, d):
    if not isinstance(d, dict):
        raise ValueError("Invalid record")
    out = {
        "title": title(d.get("title")),
        "hidden": hidden(d.get("hidden", False)),
    }
    if kind == "task":
        view = d.get("view", "checklist")
        if view not in ("checklist", "board"):
            raise ValueError("Invalid task view")
        states = workflow(d)
        items = d.get("items", [])
        if not isinstance(items, list) or len(items) > MAX_ITEMS:
            raise ValueError("Too many items")
        checked = []
        ids = set()
        for x in items:
            if not isinstance(x, dict):
                raise ValueError("Invalid item")
            i = uid(x.get("id"))
            status = x.get("status", "todo")
            if i in ids or status not in states:
                raise ValueError("Invalid item status or ID")
            body = x.get("body", "")
            if not isinstance(body, str) or len(body.encode()) > 16000:
                raise ValueError("Invalid item body")
            ids.add(i)
            entry = {"id": i, "title": title(x.get("title")), "status": status}
            # Omit an empty body to preserve the legacy record shape.
            if body:
                entry["body"] = body
            if any(k in x for k in ("start", "deadline", "duration")):
                entry.update(schedule(x))
            checked.append(entry)
        mode = d.get(
            "schedule_mode",
            (
                "items"
                if any(
                    any(k in i for k in ("start", "deadline", "duration"))
                    for i in checked
                )
                else "legacy"
            ),
        )
        if mode not in ("legacy", "items"):
            raise ValueError("Invalid schedule mode")
        if any("duration" in i for i in checked):
            mode = "items"
        legacy = d.get("legacy_schedule")
        if legacy is not None:
            legacy = schedule(legacy)
        if mode == "legacy":
            rollup = schedule(d)
        else:
            rollup = item_rollup(checked)
        out.update(
            view="checklist" if len(states) == 2 else "board",
            states=states,
            items=checked,
            schedule_mode=mode,
            **rollup
        )
        if legacy and any(v is not None for v in legacy.values()):
            out["legacy_schedule"] = legacy
    elif kind == "project":
        members = d.get("members", [])
        edges = d.get("edges", [])
        if (
            not isinstance(members, list)
            or len(members) > MAX_MEMBERS
            or not isinstance(edges, list)
            or len(edges) > MAX_EDGES
        ):
            raise ValueError("Project too large")
        members = list(map(uid, members))
        if len(set(members)) != len(members):
            raise ValueError("Duplicate task")
        links = []
        for edge in edges:
            if not isinstance(edge, list) or len(edge) != 2:
                raise ValueError("Invalid dependency")
            a, b = map(uid, edge)
            if a not in members or b not in members or a == b:
                raise ValueError("Invalid dependency")
            links.append([a, b])
        if len({tuple(e) for e in links}) != len(links):
            raise ValueError("Duplicate dependency")
        order(members, links)
        mode = d.get("mode", "pert")
        if mode == "gantt":
            mode = "pert"
        if mode not in ("pert", "gert"):
            raise ValueError("Unsupported planning mode")
        from . import gert

        model = d.get("gert_model")
        seed = d.get("gert_seed", 42)
        trials = d.get("gert_trials", 1000)
        if (
            type(seed) is not int
            or not 0 <= seed <= 2**32 - 1
            or type(trials) is not int
            or not 1 <= trials <= gert.MAX_TRIALS
        ):
            raise ValueError("Invalid simulation settings")
        if model is not None:
            model = gert.validate(model, members)
        out.update(
            members=members,
            edges=links,
            mode=mode,
            start=day(d.get("start")),
            gert_model=model,
            gert_seed=seed,
            gert_trials=trials,
        )
    elif kind == "event":
        from . import reminders

        clock = d.get("clock")
        if clock is not None:
            if not isinstance(clock, dict):
                raise ValueError("Invalid event time")
            due = clock.get("due")
            length = clock.get("seconds")
            if (
                not epoch(due)
                or type(length) is not int
                or not 1 <= length <= 31 * 86400
                or not epoch(due + length - 1)
            ):
                raise ValueError("Invalid event interval")
            # Timed events have elapsed-duration intervals and recurrence uses
            # the same calendar arithmetic as reminder schedules.
            rule = reminders.validate(
                {
                    **clock,
                    "id": "00000000-0000-0000-0000-000000000000",
                    "title": "",
                    "description": "",
                    "enabled": True,
                    "lead": 0,
                }
            )
            out["clock"] = {
                k: v
                for k, v in rule.items()
                if k not in ("type", "id", "title", "description", "enabled")
            }
            out["clock"]["seconds"] = length
            out.update(
                start=dt.datetime.fromtimestamp(due).date().isoformat(),
                deadline=dt.datetime.fromtimestamp(due + length - 1)
                .date()
                .isoformat(),
            )
        else:
            start, end = day(d.get("start")), day(d.get("deadline"))
            if start is None or end and end < start:
                raise ValueError("Invalid event dates")
            out.update(start=start, deadline=end, clock=None)
    else:
        raise ValueError("Invalid record kind")
    if kind in ("task", "event"):
        from . import reminders

        raw = d.get("reminders", [])
        if not isinstance(raw, list) or len(raw) > MAX_ITEMS + 1:
            raise ValueError("Too many reminders")
        result = []
        keys = set()
        ids = set()
        for b in raw:
            if not isinstance(b, dict):
                raise ValueError("Invalid reminder")
            item = b.get("item")
            if item is not None:
                item = uid(item)
                if kind != "task" or not any(
                    i["id"] == item for i in out["items"]
                ):
                    raise ValueError("Reminder item unavailable")
            if item in keys:
                raise ValueError("Duplicate reminder owner")
            checked = reminders.validate(b)
            if checked["id"] in ids:
                raise ValueError("Duplicate reminder ID")
            keys.add(item)
            ids.add(checked["id"])
            if item:
                checked["item"] = item
            if kind == "task" and (
                done(out)
                or any(
                    i["id"] == item and i["status"] == "done"
                    for i in out["items"]
                )
            ):
                checked["enabled"] = False
            result.append(checked)
        out["reminders"] = result
    if len(json.dumps(out, ensure_ascii=False).encode()) > 65536:
        raise ValueError("Record too large")
    return out


def order(ids, edges):
    previous = {i: [] for i in ids}
    following = {i: [] for i in ids}
    for a, b in edges:
        previous[b].append(a)
        following[a].append(b)
    degree = {i: len(previous[i]) for i in ids}
    queue = deque(i for i in ids if not degree[i])
    result = []
    while queue:
        i = queue.popleft()
        result.append(i)
        for j in following[i]:
            degree[j] -= 1
            if degree[j] == 0:
                queue.append(j)
    if len(result) != len(ids):
        raise ValueError("Dependency cycle")
    return result, previous, following


def done(task):
    return bool(task["items"]) and all(
        i["status"] == "done" for i in task["items"]
    )
