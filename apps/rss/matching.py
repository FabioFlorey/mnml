"""Case-insensitive RSS rule matching with a bounded regex engine."""
from functools import lru_cache
import re

@lru_cache(maxsize=128)
def compiled(pattern):
    # Protect compilation as well as matching from oversized counted repeats.
    complexity=1
    for lower,upper in re.findall(r"\{(\d*)(?:,(\d*))?\}",pattern):
        count=max(int(lower or 0),int(upper or 0),1)
        complexity*=count
        if count>1000 or complexity>10000:raise ValueError("Counted repetition is too large.")
    try:
        import regex
    except ImportError:
        raise ValueError("Regular expressions require the regex package.") from None
    try:
        return regex.compile(pattern,regex.IGNORECASE | regex.VERSION1)
    except (regex.error,OverflowError,RecursionError) as e:
        raise ValueError("Invalid regular expression: "+str(e)) from None

def validate(pattern,kind):
    if kind not in ("keyword","regex"):raise ValueError("Invalid match type")
    if not isinstance(pattern,str) or not pattern.strip() or len(pattern)>150:
        raise ValueError("Enter a pattern of 1–150 characters.")
    if kind=="regex":compiled(pattern)

def matches(pattern,kind,text):
    if kind=="keyword":return int(pattern.casefold() in text.casefold())
    try:return int(compiled(pattern).search(text,timeout=.025) is not None)
    except (TimeoutError,ValueError):return 0
