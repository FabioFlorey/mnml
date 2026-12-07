"""Validated named note filters, persisted as Planner preferences."""

import json
import uuid

# Named note filters are explicit configuration, not search history.
FILTER_KEY = "note_filters"
MAX_FILTERS = 64


def validate_filters(rows):
    """Validate the entire saved note-filter collection without changing it.

    Args:
        rows: List of dictionaries containing id, name and tag.

    Returns:
        The original validated list.

    Raises:
        ValueError: For invalid fields, duplicate identifiers/names, blank tags
            or more than MAX_FILTERS entries.

    References:
        docs/NOTES_TASKS_PROJECTS.md; docs/COMPONENTS.md (R4).
    """
    if not isinstance(rows, list) or len(rows) > MAX_FILTERS:
        raise ValueError("Invalid saved filters")
    ids, names = set(), set()
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"id", "name", "tag"}:
            raise ValueError("Invalid saved filter")
        for key in ("name", "tag"):
            value = row[key]
            if (
                not isinstance(value, str)
                or not value.strip()
                or value != value.strip()
                or len(value.encode()) > 100
                or any(ord(ch) < 32 for ch in value)
            ):
                raise ValueError("Invalid filter name or tag")
        if not row["tag"].removeprefix("#").strip():
            raise ValueError("Filter tag required")
        if (
            not isinstance(row["id"], str)
            or str(uuid.UUID(row["id"])) != row["id"]
            or row["id"] in ids
            or row["name"].casefold() in names
        ):
            raise ValueError("Duplicate or invalid saved filter")
        ids.add(row["id"])
        names.add(row["name"].casefold())
    return rows


def action(c, d):
    """List, add or delete explicit named note filters.

    Args:
        c: Planner SQLite connection; caller owns commit and rollback.
        d: Operation payload, defaulting to list. Add requires name/tag;
            delete uses a filter id.

    Returns:
        A dictionary with the current validated filters list.

    Raises:
        ValueError: For invalid operations or filter definitions.

    Side effects:
        Acquires a write transaction and replaces the single preference row
        for mutations. Does not persist searches or search history.

    References:
        docs/COMPONENTS.md (R4); apps/planner/planner_backup.py.
    """
    op = d.get("operation", "list")
    if op != "list":
        c.execute("BEGIN IMMEDIATE")
    row = c.execute(
        "SELECT value FROM planner_preferences WHERE key=?", (FILTER_KEY,)
    ).fetchone()
    rows = validate_filters(json.loads(row[0])) if row else []
    if op == "list":
        return {"filters": rows}
    if op == "add":
        name, tag = d.get("name"), d.get("tag")
        if not isinstance(name, str) or not isinstance(tag, str):
            raise ValueError("Filter name and tag required")
        rows.append(
            {"id": str(uuid.uuid4()), "name": name.strip(), "tag": tag.strip()}
        )
    elif op == "delete":
        rows = [row for row in rows if row["id"] != d.get("id")]
    else:
        raise ValueError("Unknown filter action")
    validate_filters(rows)
    c.execute(
        "INSERT OR REPLACE INTO planner_preferences VALUES(?,?)",
        (FILTER_KEY, json.dumps(rows, ensure_ascii=False)),
    )
    return {"filters": rows}
