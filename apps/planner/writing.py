"""Portable values for the Notes editor. External actions are never executed on import."""
import datetime
import math
import re
import uuid
from urllib.parse import unquote, urlsplit

TYPES = {"callout", "attachment", "document", "sketch", "contact", "event", "route",
         "source", "formula", "outline", "fragment", "collection"}
PORTABLE = {"callout", "sketch", "contact", "event", "source", "formula", "outline"}
FIELDS = {
    "contact": ("label", "phone", "email"),
    "event": ("label", "start", "end", "place", "zone"),
    "sketch": ("label",),
    "formula": ("text", "unit"),
    "attachment": ("label",),
    "document": ("label", "text"),
    "source": ("label", "text"),
    "collection": ("text",),
    "fragment": (), "outline": (), "route": ("label",),
}
PHONE = re.compile(r"\+?[0-9]{3,15}")
EMAIL = re.compile(r"[a-zA-Z0-9_.+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}")


def destination(value: str, *, external: bool = False) -> str:
    """Accept bounded web destinations and only the explicitly supported action formats."""
    if not isinstance(value, str) or not value or len(value.encode()) > 8192:
        raise ValueError("Invalid link URL")
    if re.search(r"[\x00-\x1f\x7f\\]", unquote(value)):
        raise ValueError("Invalid link URL")
    u = urlsplit(value)
    if u.scheme in ("https", "http") and u.hostname and "@" not in u.netloc and not re.search(r"\s", u.netloc):
        return value
    if not external:
        if u.scheme in ("tel", "sms") and PHONE.fullmatch(value.split(":", 1)[1]):
            return value
        if u.scheme == "mailto" and EMAIL.fullmatch(value[7:]) and "%" not in value:
            return value
        if re.fullmatch(r"geo:-?[0-9.]+,-?[0-9.]+(?:\?q=[^#]{1,512})?", value):
            a, b = map(float, u.path.split(","))
            if -90 <= a <= 90 and -180 <= b <= 180:
                return value
        if re.fullmatch(r"mnml:(?:note|point|task|project)/[a-f0-9-]{36}(?:#[a-f0-9-]{36})?",value):
            for part in value.split("/",1)[1].split("#"):
                uuid.UUID(part)
            return value
    raise ValueError("Invalid link URL")


def bounded(value: str, limit: int = 1024) -> str:
    """Bound field sizes in storage bytes and exclude embedded nulls."""
    if not isinstance(value, str) or len(value.encode()) > limit or "\x00" in value:
        raise ValueError("Invalid note field")
    return value


def strokes(lines: list) -> list:
    """Validate normalized, finite ink coordinates before building any SVG path."""
    if not isinstance(lines, list) or len(lines) > 500:
        raise ValueError("Invalid drawing")
    total = 0
    for line in lines:
        if not isinstance(line, list) or len(line) < 2 or len(line) % 2:
            raise ValueError("Invalid stroke")
        total += len(line)
        if total > 100000 or any(type(v) not in (int,float) or not 0 <= v <= 1 or not math.isfinite(v) for v in line):
            raise ValueError("Drawing exceeds limits")
    return lines


def attributes(b: dict) -> dict:
    """Project approved fields only. Validate references without disclosing target data."""
    kind = b["type"]
    result = {key: bounded(b.get(key, ""), 65536 if key == "text" else 1024) for key in FIELDS[kind]}
    if kind in ("attachment","document"):
        result["asset"] = str(uuid.UUID(str(b["asset"])))
        if kind == "document":
            page = b.get("page", 1)
            if type(page) is not int or not 1 <= page <= 100000:
                raise ValueError("Invalid page")
            result["page"] = page
    elif kind == "sketch":
        result["strokes"] = strokes(b.get("strokes", []))
    elif kind == "contact":
        for key, prefix in (("phone","tel:"),("email","mailto:")):
            if result[key]:
                destination(prefix + result[key])
    elif kind == "event":
        dates = [datetime.datetime.fromisoformat(result[key]) for key in ("start","end")]
        if dates[0].tzinfo is None or dates[1].tzinfo is None or dates[1] <= dates[0]:
            raise ValueError("Invalid event dates")
    elif kind == "route":
        stops = b.get("stops")
        if not isinstance(stops,list) or not 1 <= len(stops) <= 100:
            raise ValueError("Invalid itinerary")
        result["stops"] = [{"id":str(uuid.UUID(str(s["id"]))),"text":bounded(s.get("text",""))} for s in stops]
    elif kind == "fragment":
        result["id"] = str(uuid.UUID(str(b["id"])))
        if b.get("target"):
            result["target"] = str(uuid.UUID(str(b["target"])))
    elif kind == "collection":
        if b.get("kind") not in ("note","task","project","point"):
            raise ValueError("Invalid collection")
        result.update(kind=b["kind"], reverse=bool(b.get("reverse")), view="grid" if b.get("view")=="grid" else "list")
    elif kind == "outline":
        if b.get("depth",3) not in (1,2,3):
            raise ValueError("Invalid outline")
        result.update(depth=b.get("depth",3), media=bool(b.get("media")))
    return result
