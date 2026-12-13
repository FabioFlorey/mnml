"""Fingerprint access policy for Planner. Only the local Android activity issues grants."""
import hashlib
import sqlite3
import uuid
from . import planner

DENIED = "Unlock with fingerprint first"
BACKUP = "Remove fingerprint protection before exporting or restoring Planner"
native_grants = None


def roots(c: sqlite3.Connection) -> list:
    """Read direct protections, treating a pre-feature database as unprotected."""
    if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='planner_locks'").fetchone():
        return []
    return list(c.execute("SELECT * FROM planner_locks ORDER BY number"))


def portable(c: sqlite3.Connection) -> None:
    """Prevent plaintext export or replacement of a collection with local locks."""
    if roots(c):
        raise ValueError(BACKUP)


def note_grant(key: str, secret: str) -> str:
    """Bind the native approval to one note and one generation of its protection."""
    return hashlib.sha256((secret + ":" + key).encode("ascii")).hexdigest()[:32]


class Access:
    """Resolve inheritance against the same snapshot used for reads or writes."""

    def __init__(self, c: sqlite3.Connection, *, phone: bool = False):
        """Default to no grants, including for paired browsers and scheduled work."""
        rows = roots(c)
        grants = set(native_grants()) if rows and phone and native_grants else set()
        self.direct = {}
        self.locked = []
        self.folders = set()
        self.notes = set()
        self.titles = {}
        self.note_grants = {}
        self.protected = set()
        folder_keys = {}
        direct_keys = {}
        self.records = set()
        self.partial = set()
        self.targets = []
        graph = None
        for row in rows:
            kind = row["kind"]
            key = row["folder"] or row["note"] or row["record"]
            self.direct[kind, key] = row["number"]
            if kind == "note":
                direct_keys[key] = row["grant_id"]
                continue
            if kind == "folder":
                folder_keys[key] = row["grant_id"]
            if row["grant_id"] in grants:
                continue
            self.locked.append(dict(kind=kind, id=key, number=row["number"]))
            if kind == "folder":
                self.folders.add(key)
            else:
                self.records.add(key)
                if kind == "project":
                    if graph is None:
                        graph = planner.records(c)
                    self.records.update(planner.descendants(key, graph))
        # A folder grant allows browsing its index. A body always needs its own grant.
        if folder_keys or direct_keys:
            for key, folder, title in c.execute("""SELECT id,folder,title FROM notes
                    WHERE id IN (SELECT note FROM planner_locks WHERE note IS NOT NULL)
                       OR folder IN (SELECT folder FROM planner_locks WHERE folder IS NOT NULL)"""):
                self.protected.add(key)
                if folder not in self.folders:
                    grant = note_grant(key, direct_keys.get(key) or folder_keys[folder])
                    self.note_grants[key] = grant
                    if grant in grants:
                        continue
                    if phone and native_grants:
                        self.titles[key] = title.strip() or "Untitled"
                self.notes.add(key)
                if key in direct_keys:
                    self.locked.append(dict(kind="note", id=key, number=self.direct["note", key]))
        if self.records:
            owners = planner.graph_check(graph if graph is not None else planner.records(c))
            for key in self.records:
                self.partial.update(planner.ancestors(key, owners))
            self.partial.difference_update(self.records)
            for root in self.locked:
                if root["kind"] not in ("task", "project"):
                    continue
                parents = owners.get(root["id"], ())
                if not any(parent in self.records for parent in parents):
                    self.targets.append({**root, "member": bool(parents)})
        self.blocked = self.notes | self.records

    def bind(self, c: sqlite3.Connection) -> None:
        """Register a filter once before iterating statements that depend on this snapshot."""
        c.create_function("fp_visible", 1, self.visible, deterministic=True)
        c.create_function("fp_listed", 1, self.listed, deterministic=True)

    def listed(self, key: str) -> bool:
        """Permit title-only rows in the local phone index without authorizing content."""
        return self.visible(key) or key in self.titles

    def visible(self, key: str) -> bool:
        """Filter before pagination, full-text matches, tag aggregation and counts."""
        return key not in self.blocked

    def require(self, *values: str) -> None:
        """Reject inaccessible identifiers, including alternate UUID spellings."""
        if not self.blocked and not self.folders:
            return
        for value in values:
            if not value:
                continue
            value = str(value)
            try:
                key = str(uuid.UUID(value))
            except ValueError:
                key = value
            if key in self.blocked or key in self.folders:
                raise ValueError(DENIED)
            if key in self.partial:
                raise ValueError("Unlock protected project members first")

    def guard(self, c: sqlite3.Connection, name: str, data: dict) -> None:
        """Check direct targets and indirect graph edits before applying a phone action."""
        if not self.direct:
            return
        self.require(*(data.get(k) for k in ("id", "note_id", "owner", "newid", "folder")))
        if name == "planner_save" and isinstance(data.get("members"), list):
            self.require(*data["members"])
        if name == "folder" and data.get("operation") == "delete" and data.get("kind", "note") == "note":
            if c.execute("SELECT 1 FROM notes WHERE folder=? AND NOT fp_visible(id)", (data.get("id"),)).fetchone():
                raise ValueError(DENIED)
            if ("folder", data.get("id")) in self.direct:
                raise ValueError("Remove folder protection before deleting it")
        if name == "duplicate" and data.get("id") in self.protected:
            raise ValueError("Remove note protection before duplicating it")
        if name == "planner_examples" and self.locked:
            raise ValueError(DENIED)

    def redact(self, blocks: list) -> list:
        """Mask stored page labels in freshly decoded content, without touching saved text."""
        if self.notes:
            from . import features
            for b in features.walk_blocks(blocks):
                if b["type"] in ("page", "link") and b["id"] in self.notes:
                    b["text"] = self.titles.get(b["id"], "Untitled")
        return blocks

    def bind_search(self, c: sqlite3.Connection, query: str) -> None:
        """Recheck FTS hits on linked documents so a masked label cannot reveal a match."""
        from . import features
        import re
        import unicodedata

        def words(value: str) -> list:
            """Compare visible Unicode prefixes with case and diacritics folded."""
            plain = "".join(ch for ch in unicodedata.normalize("NFD", value.casefold())
                            if not unicodedata.combining(ch))
            return re.findall(r"[^\W_]+", plain)

        prefixes = words(query)[:24]

        def matches(title: str, encoded: str, tags: str) -> bool:
            """Keep SQLite's native verdict unless the result contains a private label."""
            if '"link"' not in encoded and '"page"' not in encoded:
                return True
            blocks = features.decode(encoded)
            if not any(b["type"] in ("page", "link") and b["id"] in self.notes
                       for b in features.walk_blocks(blocks)):
                return True
            visible = words(" ".join((title, features.plain(self.redact(blocks)), tags or "")))
            return all(any(word.startswith(prefix) for word in visible) for prefix in prefixes)

        c.create_function("fp_match", 3, matches, deterministic=True)

    def preserve_links(self, c: sqlite3.Connection, key: str, blocks: list) -> None:
        """Restore masked link labels only from the same saved note on an unrelated edit."""
        from . import features
        if not self.notes:
            return
        masked = [b for b in features.walk_blocks(blocks)
                  if b["type"] in ("page", "link") and b["id"] in self.notes and b["text"] == self.titles.get(b["id"], "Untitled")]
        if not masked:
            return
        row = c.execute("SELECT blocks FROM notes WHERE id=?", (key,)).fetchone()
        if row:
            labels = {(b["type"], b["id"]): b["text"] for b in features.walk_blocks(features.decode(row[0]))
                      if b["type"] in ("page", "link")}
            for b in masked:
                b["text"] = labels.get((b["type"], b["id"]), b["text"])

    def decorate(self, kind: str, row: dict) -> dict:
        """Expose direct lock numbers to the phone without disclosing native grant IDs."""
        number = self.direct.get((kind, row["id"]))
        return {**row, "fingerprint": number} if number else row


def authenticated(c: sqlite3.Connection, operation: str, kind: str, key: str) -> str:
    """Apply one native fingerprint success to one existing item inside a write transaction.

    Return the private grant identifier only for unlock. Never dispatch this via HTTP.
    """
    if not c.in_transaction or kind not in ("note", "folder", "task", "project"):
        raise ValueError("Invalid protection target")
    key = planner.uid(key)
    column = kind if kind in ("note", "folder") else "record"
    table = {"note": "notes", "folder": "folders", "record": "planner_records"}[column]
    row = c.execute("SELECT " + ("kind" if column == "record" else "id") + " FROM " + table + " WHERE id=?", (key,)).fetchone()
    if not row or column == "record" and row[0] != kind:
        raise ValueError("Record unavailable")
    c.execute("""CREATE TABLE IF NOT EXISTS planner_locks(
        number INTEGER PRIMARY KEY AUTOINCREMENT, grant_id TEXT UNIQUE NOT NULL, kind TEXT NOT NULL,
        note TEXT UNIQUE REFERENCES notes(id) ON DELETE CASCADE,
        folder TEXT UNIQUE REFERENCES folders(id) ON DELETE CASCADE,
        record TEXT UNIQUE REFERENCES planner_records(id) ON DELETE CASCADE,
        CHECK((note IS NOT NULL)+(folder IS NOT NULL)+(record IS NOT NULL)=1))""")
    existing = c.execute("SELECT grant_id FROM planner_locks WHERE " + column + "=?", (key,)).fetchone()
    access = Access(c, phone=True)
    if operation == "unlock":
        if kind == "note":
            if key not in access.note_grants:
                raise ValueError("Record unavailable")
            return access.note_grants[key]
        if existing:
            return existing[0]
    access.require(key)
    if operation == "protect" and not existing:
        c.execute("INSERT INTO planner_locks(grant_id, kind, " + column + ") VALUES(?,?,?)",
                  (uuid.uuid4().hex, kind, key))
    elif operation == "remove" and existing:
        c.execute("DELETE FROM planner_locks WHERE grant_id=?", (existing[0],))
    else:
        raise ValueError("Protection changed")
    return ""
