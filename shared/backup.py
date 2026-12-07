"""Portable JSON backups with a bounded working set on the phone."""
import codecs
import json
import mmap
import re
from contextlib import contextmanager

MAX_BYTES = 1024 * 1024 * 1024
MAX_ROW = 16 * 1024 * 1024
MAX_ROWS = 100000
SPACE = re.compile(rb"[ \t\r\n]*")
DECODER = json.JSONDecoder()


def snapshot(connection):
    """Start a read transaction if needed so all exported tables share one SQLite snapshot."""
    if not connection.in_transaction:
        connection.execute("BEGIN")


def rows(value):
    """Validate the backup table representation and row limit; return it unchanged."""
    if not isinstance(value, (list, TableRows)) or len(value) > MAX_ROWS:
        raise ValueError("Invalid backup table")
    return value


def encoded(value):
    """Encode one backup value as compact finite UTF-8 JSON, rejecting oversized records."""
    data = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    if len(data) > MAX_ROW:
        raise ValueError("Backup record too large")
    return data


def write(file, connection, format_name, tables, convert=dict, reminders=False):
    """Stream a portable version-1 JSON backup from a consistent database snapshot.

    Args:
        file: Writable binary stream supporting tell().
        connection: SQLite connection; caller owns its transaction.
        format_name: Backup format identifier.
        tables: Trusted table-name sequence, never user-supplied SQL.
        convert: Callable converting a SQLite row to a JSON-compatible value.
        reminders: Include note_reminder_state outside the table dictionary.

    Side effects:
        Starts a read transaction when necessary and writes to file without
        closing it. Rejects oversized records, tables and backup files.

    References:
        docs/BEHAVIOR.md; apps/planner/planner_backup.py.
    """
    snapshot(connection)

    def emit(data):
        """Write a byte chunk only if the total backup will remain within MAX_BYTES."""
        if file.tell() + len(data) > MAX_BYTES:
            raise ValueError("Backup exceeds the 1 GiB file limit")
        file.write(data)

    def table(name):
        """Stream one allowlisted SQLite table as a bounded JSON array."""
        emit(b"[")
        for index, row in enumerate(connection.execute("SELECT * FROM " + name)):
            if index >= MAX_ROWS:
                raise ValueError("Too many rows in backup table " + name)
            if index:
                emit(b",")
            emit(encoded(convert(row)))
        emit(b"]")

    emit(b'{"format":' + encoded(format_name) + b',"version":1,"tables":{')
    for index, name in enumerate(tables):
        if index:
            emit(b",")
        emit(encoded(name) + b":")
        table(name)
    emit(b"}")
    if reminders:
        emit(b',"reminder_state":')
        table("note_reminder_state")
    emit(b"}")


class Cursor:
    """Read JSON delimiters and let the standard decoder parse each complete record."""
    def __init__(self, data, pos=0):
        """Initialize a cursor over the mapped backup bytes at the supplied offset."""
        self.data = data
        self.pos = pos

    def take(self, token):
        """Skip JSON whitespace and consume token if present; return whether it was found."""
        self.pos = SPACE.match(self.data, self.pos).end()
        if self.data[self.pos:self.pos+1] == token:
            self.pos += 1
            return True
        return False

    def need(self, token):
        """Consume the required JSON token or raise ValueError for invalid structure."""
        if not self.take(token):
            raise ValueError("Invalid backup structure")

    def value(self):
        """Decode one bounded UTF-8 JSON value, advancing by its consumed byte length."""
        self.pos = SPACE.match(self.data, self.pos).end()
        size = min(4096, MAX_ROW)
        while True:
            chunk = self.data[self.pos:self.pos+size]
            text = codecs.utf_8_decode(chunk, "strict", False)[0]
            try:
                value, end = DECODER.raw_decode(text)
            except json.JSONDecodeError:
                if len(chunk) < size or size == MAX_ROW:
                    raise ValueError("Invalid or oversized backup record") from None
                size = min(size * 2, MAX_ROW)
                continue
            self.pos += len(text[:end].encode())
            return value

    def members(self):
        """Yield unique JSON object member names; callers consume each corresponding value."""
        self.need(b"{")
        if self.take(b"}"):
            return
        seen = set()
        while True:
            key = self.value()
            if not isinstance(key, str) or key in seen:
                raise ValueError("Invalid or duplicate backup field")
            seen.add(key)
            self.need(b":")
            yield key
            if self.take(b"}"):
                return
            self.need(b",")

    def records(self):
        """Yield object records in the current JSON array, rejecting other row shapes."""
        self.need(b"[")
        if self.take(b"]"):
            return
        while True:
            if not self.take(b"{"):
                raise ValueError("Invalid backup row")
            self.pos -= 1
            yield self.value()
            if self.take(b"]"):
                return
            self.need(b",")


class TableRows:
    def __init__(self, cursor):
        """Index a table by scanning its row count and starting offset without retaining decoded records."""
        self.data = cursor.data
        self.start = cursor.pos
        self.count = 0
        for _ in cursor.records():
            self.count += 1
            if self.count > MAX_ROWS:
                raise ValueError("Too many backup records")

    def __len__(self):
        """Return the validated number of records in this backed-up table."""
        return self.count

    def __iter__(self):
        """Decode records lazily from the saved mmap offset while the backing mapping is open."""
        return Cursor(self.data, self.start).records()


@contextmanager
def read(file, format_name, tables, reminders=False, optional_tables=()):
    """Open a bounded backup and expose validated, lazily decoded tables.

    Args:
        file: Seekable binary file with a file descriptor.
        format_name: Required backup format identifier.
        tables: Required table-name allowlist.
        reminders: Allow the optional reminder-state section.
        optional_tables: Additional permitted table names.

    Yields:
        Backup metadata and TableRows iterables valid only inside this context.

    Raises:
        ValueError: For invalid size, schema, version, fields or record bounds.

    Side effects:
        Seeks the file and opens a read-only mmap, released when the context exits.

    References:
        docs/BEHAVIOR.md; apps/planner/planner_backup.py.
    """
    if not 0 < file.seek(0, 2) <= MAX_BYTES:
        raise ValueError("Invalid backup size")
    with mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as data:
        cur = Cursor(data)
        result = {}
        for key in cur.members():
            if key == "tables":
                result[key] = {}
                for name in cur.members():
                    if name not in tables and name not in optional_tables:
                        raise ValueError("Unknown backup table")
                    result[key][name] = TableRows(cur)
            elif key == "reminder_state" and reminders:
                result[key] = TableRows(cur)
            elif key in ("format", "version"):
                result[key] = cur.value()
            else:
                raise ValueError("Unknown backup field")
        if SPACE.match(data, cur.pos).end() != len(data) or result.get("format") != format_name or result.get("version") != 1:
            raise ValueError("Unsupported backup")
        if not set(tables)<=set(result.get("tables", {}))<=set(tables)|set(optional_tables):
            raise ValueError("Incomplete backup")
        yield result
