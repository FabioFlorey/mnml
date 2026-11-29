"""Explicitly saved derived measurements; raw microphone/camera data never stored."""
import json
import math
import time
import uuid

TABLE="measurement_results"
KINDS={"room","voice","pulse","breath"}
ACTIVE_KINDS=KINDS-{"breath"}  # Read/restore old captures, never create new ones.
FLAGS={"experimental","unprocessed_reported","microphone_processed","motion_sensor","image_motion_only","three_claps","yin","regional_agreement","optical_flow"}

def schema(c):
    c.execute("CREATE TABLE IF NOT EXISTS measurement_results(id TEXT PRIMARY KEY,kind TEXT NOT NULL,created INTEGER NOT NULL,result TEXT NOT NULL)")

def num(value,lo,hi):
    if type(value) not in (int,float) or not math.isfinite(value) or not lo<=value<=hi:raise ValueError("Invalid measurement")
    return value

def clean(kind,d):
    if kind not in KINDS or not isinstance(d,dict):raise ValueError("Invalid measurement")
    flags=d.get("flags")
    if not isinstance(flags,list) or len(flags)>len(FLAGS) or any(not isinstance(x,str) or x not in FLAGS for x in flags):raise ValueError("Invalid measurement flags")
    result={"flags":sorted(set(flags))}
    if kind=="room":
        result.update(duration=num(d["duration"],.15,8),low=num(d["low"],.15,8),high=num(d["high"],.15,8))
        if abs(result["duration"]-(result["low"]+result["high"])/2)>.001:raise ValueError("Invalid band average")
    elif kind=="voice":result.update(duration=num(d["duration"],.5,120),pitch=num(d["pitch"],50,500))
    else:result.update(rate=num(d["rate"],40 if kind=="pulse" else 6,200 if kind=="pulse" else 40),cycles=num(d["cycles"],1,400))
    if "times" in d:
        times=d["times"]
        if not isinstance(times,list) or not 1<=len(times)<=2400:raise ValueError("Invalid trace")
        result["times"]=[num(t,0,125) for t in times]
        if any(b<=a for a,b in zip(times,times[1:])):raise ValueError("Invalid trace time")
        for key in ("trace","trace2"):
            if key not in d:
                if key=="trace":raise ValueError("Missing trace")
                continue
            values=d[key]
            if not isinstance(values,list) or len(values)!=len(times):raise ValueError("Invalid trace")
            result[key]=[None if v is None else num(v,-100000,100000) for v in values]
        if "markers" in d:
            markers=d["markers"]
            if not isinstance(markers,list) or len(markers)>400:raise ValueError("Invalid markers")
            result["markers"]=[num(t,times[0],times[-1]) for t in markers]
    return result

def validate_row(row):
    row["id"]=str(uuid.UUID(str(row["id"])))
    if type(row["created"]) is not int or not 0<row["created"]<=253402300799999:raise ValueError("Invalid measurement date")
    if not isinstance(row["result"],str) or len(row["result"])>256*1024:raise ValueError("Invalid measurement result")
    row["result"]=json.dumps(clean(row["kind"],json.loads(row["result"])),separators=(",",":"),allow_nan=False)
    return row

def action(c,op,d):
    if op=="measurement_list":
        return [{**dict(r),"result":json.loads(r["result"])} for r in c.execute("SELECT * FROM measurement_results ORDER BY created DESC,id")]
    if op=="measurement_save":
        if d["kind"] not in ACTIVE_KINDS:raise ValueError("Measurement unavailable")
        result=clean(d["kind"],d["result"])
        row={"id":str(uuid.uuid4()),"kind":d["kind"],"created":int(time.time()*1000),"result":json.dumps(result,separators=(",",":"),allow_nan=False)}
        c.execute("INSERT INTO measurement_results VALUES(:id,:kind,:created,:result)",row)
        return {"id":row["id"]}
    if op=="measurement_delete":
        c.execute("DELETE FROM measurement_results WHERE id=?",(str(uuid.UUID(str(d["id"]))),))
        return {"ok":True}
    raise ValueError("Unknown measurement action")
