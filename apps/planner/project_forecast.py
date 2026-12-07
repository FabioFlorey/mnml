"""Pure membership graph, visibility and project forecast calculations."""

import datetime as dt
import math
from collections import deque

from .record_model import done, item_rollup, order


def pert(project, tasks):
    ids = project["members"]
    if not ids:
        return {"status": "empty"}
    missing = [i for i in ids if tasks[i]["duration"] is None]
    if missing:
        return {"status": "incomplete", "missing": missing}
    from .project_graph import Graph, EvaluationLimit, EPS

    graph = Graph()
    for i in ids:
        a, m, b = tasks[i]["duration"]
        graph.add(i, (a + 4 * m + b) / 6)
    for a, b in project["edges"]:
        graph.edge(a, b)
    try:
        total, rows, _ = graph.evaluate()
    except EvaluationLimit:
        return {"status": "limit"}
    critical_edges = [
        [a, b]
        for a, b in project["edges"]
        if rows[a]["critical"]
        and rows[b]["critical"]
        and abs(rows[a]["finish"] - rows[b]["early"]) <= EPS
    ]
    forecast_dates(project, tasks, rows)
    return {
        "status": "ready",
        "duration": total,
        "rows": rows,
        "critical_edges": critical_edges,
    }


def forecast_dates(project, tasks, rows):
    # Use day-zero offsets; date forecasts are separately labelled and never
    # overwrite entered dates. Round starts down and finishes up to boundaries.
    anchor = (
        dt.date.fromisoformat(project["start"])
        if project.get("start")
        else None
    )
    for i, row in rows.items():
        if anchor and row["finish"] <= (dt.date.max - anchor).days:
            row["forecast_start"] = (
                anchor + dt.timedelta(days=math.floor(row["early"]))
            ).isoformat()
            row["forecast_end"] = (
                anchor
                + dt.timedelta(
                    days=max(
                        math.floor(row["early"]), math.ceil(row["finish"]) - 1
                    )
                )
            ).isoformat()
            deadline = tasks[i].get("deadline")
            row["overrun_days"] = (
                max(
                    0,
                    (
                        dt.date.fromisoformat(row["forecast_end"])
                        - dt.date.fromisoformat(deadline)
                    ).days,
                )
                if deadline
                else None
            )


def graph_check(all_records):
    """Membership is a DAG; each record may have any number of parents."""
    owners = {}
    edges = []
    for p in all_records.values():
        if p["kind"] != "project":
            continue
        for i in p["members"]:
            if i not in all_records or all_records[i]["kind"] not in (
                "task",
                "project",
            ):
                raise ValueError("Project member unavailable")
            owners.setdefault(i, []).append(p["id"])
            edges.append([p["id"], i])
    order(list(all_records), edges)
    return {i: tuple(sorted(parents)) for i, parents in owners.items()}


def ancestors(id, owners):
    queue = deque(owners.get(id, ()))
    seen = {id, *queue}
    while queue:
        parent = queue.popleft()
        yield parent
        for ancestor in owners.get(parent, ()):
            if ancestor not in seen:
                seen.add(ancestor)
                queue.append(ancestor)


def primary_project(id, owners):
    """Compatibility label only; membership/filtering uses every parent."""
    parents = owners.get(id, ())
    return parents[0] if parents else None


def inherited_hidden(id, all_records, owners):
    return any(all_records[p]["hidden"] for p in ancestors(id, owners))


def descendants(id, all_records):
    stack = list(all_records[id].get("members", []))
    seen = set()
    while stack:
        i = stack.pop()
        if i in seen:
            continue
        seen.add(i)
        stack.extend(all_records[i].get("members", []))
    return seen


def shared_members(id, all_records):
    reachable = descendants(id, all_records) | {id}
    edges = [
        [p, i] for p in reachable for i in all_records[p].get("members", [])
    ]
    topo, _, following = order(sorted(reachable), edges)
    paths = {id: 1}
    for p in topo:
        for i in following[p]:
            paths[i] = min(2, paths.get(i, 0) + paths.get(p, 0))
    return any(n > 1 for n in paths.values())


def shared_pert(project, all_records, tasks):
    from .project_graph import Graph, DependencyConflict, EvaluationLimit, EPS

    root = project["id"]
    reachable = descendants(root, all_records) | {root}
    edges = [
        [p, i] for p in reachable for i in all_records[p].get("members", [])
    ]
    topo, _, _ = order(sorted(reachable), edges)
    graph = Graph()
    groups = {}
    missing = []
    for id in reversed(topo):
        r = all_records[id]
        if r["kind"] == "task":
            estimate = r.get("duration")
            if estimate is None:
                missing.append(id)
                continue
            a, m, b = estimate
            graph.add(id, (a + 4 * m + b) / 6)
            groups[id] = {id}
        else:
            if (
                r["mode"] == "gert"
                or not r["members"]
                or any(i not in groups for i in r["members"])
            ):
                missing.append(id)
                continue
            groups[id] = set().union(*(groups[i] for i in r["members"]))
            for a, b in r["edges"]:
                graph.connect(groups[a], groups[b])
    if missing:
        return {"status": "incomplete", "missing": missing}
    try:
        total, leaves, _ = graph.evaluate()
    except DependencyConflict:
        return {"status": "dependency_conflict"}
    except EvaluationLimit:
        return {"status": "limit"}
    rows = {}
    for i in project["members"]:
        members = [leaves[k] for k in groups[i]]
        early = min(r["early"] for r in members)
        finish = max(r["finish"] for r in members)
        rows[i] = {
            "duration": finish - early,
            "early": early,
            "finish": finish,
            "late": min(r["late"] for r in members),
            "latest_finish": max(r["latest_finish"] for r in members),
            "float": min(r["float"] for r in members),
            "critical": any(r["critical"] for r in members),
        }
    critical_edges = []
    for a, b in project["edges"]:
        rest = groups[b] - groups[a]
        boundary = max(leaves[k]["finish"] for k in groups[a])
        if (
            rest
            and any(
                leaves[i]["critical"]
                and abs(leaves[i]["finish"] - boundary) <= EPS
                for i in groups[a]
            )
            and any(
                leaves[i]["critical"]
                and abs(leaves[i]["early"] - boundary) <= EPS
                for i in rest
            )
        ):
            critical_edges.append([a, b])
    forecast_dates(project, tasks, rows)
    return {
        "status": "ready",
        "duration": total,
        "rows": rows,
        "critical_edges": critical_edges,
        "unique_work": len(groups[root]),
        "shared_members": True,
    }


def project_rollups(all_records, *, forecasts=True):
    result = {}
    edges = [
        [p["id"], i]
        for p in all_records.values()
        if p["kind"] == "project"
        for i in p["members"]
    ]
    topo, _, _ = order(list(all_records), edges)
    for id in reversed(topo):
        r = all_records[id]
        if r["kind"] != "project":
            result[id] = r
            continue
        members = {i: result[i] for i in r["members"]}
        dates = item_rollup(list(members.values()))
        f = (
            (
                shared_pert(r, all_records, members)
                if shared_members(id, all_records)
                else pert(r, members)
            )
            if forecasts and r["mode"] != "gert"
            else None
        )
        estimate = [f["duration"]] * 3 if f and f["status"] == "ready" else None
        result[id] = {
            **r,
            "start": dates["start"],
            "deadline": dates["deadline"],
            "duration": estimate,
            "done": bool(members)
            and all(
                done(x) if x["kind"] == "task" else x.get("done", False)
                for x in members.values()
            ),
        }
    return result
