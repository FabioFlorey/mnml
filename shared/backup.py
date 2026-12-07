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
    if not connection.in_transaction:
        connection.execute("BEGIN")


def rows(value):
    if not isinstance(value, (list, TableRows)) or len(value) > MAX_ROWS:
        raise ValueError("Invalid backup table")
    return value


def encoded(value):
    data = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    if len(data) > MAX_ROW:
        raise ValueError("Backup record too large")
    return data


def write(file, connection, format_name, tables, convert=dict, reminders=False):
    snapshot(connection)

    def emit(data):
        if file.tell() + len(data) > MAX_BYTES:
            raise ValueError("Backup exceeds the 1 GiB file limit")
        file.write(data)

    def table(name):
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
        self.data = data
        self.pos = pos

    def take(self, token):
        self.pos = SPACE.match(self.data, self.pos).end()
        if self.data[self.pos:self.pos+1] == token:
            self.pos += 1
            return True
        return False

    def need(self, token):
        if not self.take(token):
            raise ValueError("Invalid backup structure")

    def value(self):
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
        self.data = cursor.data
        self.start = cursor.pos
        self.count = 0
        for _ in cursor.records():
            self.count += 1
            if self.count > MAX_ROWS:
                raise ValueError("Too many backup records")

    def __len__(self):
        return self.count

    def __iter__(self):
        return Cursor(self.data, self.start).records()


@contextmanager
def read(file, format_name, tables, reminders=False, optional_tables=()):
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
