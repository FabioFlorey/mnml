"""Schema-aware SQL used by both scheduling implementations."""
import datetime as dt

NOTES_SCHEMA = 8
# Date-only values use the full ISO four-digit year range. Leave one day
# of headroom for local time-zone conversion at the datetime boundary.
MIN_CIVIL = dt.date.min.isoformat()
MAX_CIVIL = dt.date.max.isoformat()
MAX_EPOCH = (dt.datetime.max.replace(tzinfo=dt.timezone.utc)-dt.timedelta(days=1)-dt.datetime(1970,1,1,tzinfo=dt.timezone.utc)).days*86400+86399
MAX_DURATION_DAYS = (dt.date.max-dt.date.min).days

def epoch(value):
    """Return whether value is an integer UTC epoch within the supported scheduling range; reject booleans."""
    return type(value) is int and 0<=value<=MAX_EPOCH

NEXT_REMINDER = 'SELECT MIN(MAX(COALESCE(snooze,next_due),retry_at)) FROM note_reminder_state WHERE COALESCE(snooze,next_due) IS NOT NULL'
DUE_REMINDER = "SELECT 1 FROM note_reminder_state WHERE COALESCE(snooze,next_due)<=CAST(? AS INTEGER) AND retry_at<=CAST(? AS INTEGER) LIMIT 1"
ORPHAN_REMINDER = "SELECT 1 FROM note_reminder_posted p LEFT JOIN note_reminder_state s USING(note_id,block_id) WHERE s.last_sent IS NULL LIMIT 1"
RSS_PREFERENCES = "SELECT key,value FROM reader_preferences WHERE key IN ('background','wifi_only','charging_only')"
UNSENT_RSS = "SELECT 1 FROM reader_alerts WHERE sent=0 LIMIT 1"


def browser_limits_source():
    """Serialize the canonical civil-date and epoch limits as a generated JavaScript declaration."""
    import json
    values={"minDate":MIN_CIVIL,"maxDate":MAX_CIVIL,"maxEpoch":MAX_EPOCH,"maxDurationDays":MAX_DURATION_DAYS}
    return " const limits=Object.freeze("+json.dumps(values,separators=(",",":"))+");"

def check_browser(root,write=False):
    """Check the browser scheduling limits against this module.

    Args:
        root: Source repository root.
        write: Replace the generated region if true; otherwise validate only.

    Raises:
        ValueError: If generated browser limits are stale and write is false.

    Side effects:
        Rewrites shared/planner-fields.js only when requested.
    """
    path=root/"shared/planner-fields.js"
    source=path.read_text()
    start=" // BEGIN GENERATED LIMITS\n"
    end="\n // END GENERATED LIMITS"
    prefix,rest=source.split(start,1);old,suffix=rest.split(end,1)
    expected=browser_limits_source()
    if old!=expected:
        if not write:raise ValueError("Stale generated browser schedule limits")
        path.write_text(prefix+start+expected+end+suffix)
