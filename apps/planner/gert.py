"""Structured GERT: exclusive choices, all-required parallel joins and bounded rework.

The tree is a deliberately constrained network representation: branches merge at
the end of their subtree, and loops repeat a whole subtree. This avoids
ambiguous token joins. Every direct member occurs once in its static model; shared references reuse
work. Explicit repeat visits create additional executions.
"""
import math
import random
import statistics
import functools
import json

MAX_TRIALS=2000
MAX_VISITS=20
MAX_NODES=400
MAX_DEPTH=16
MAX_WORK=200000
EPS=1e-8

def validate(model,members):
    seen=set();nodes=0
    def walk(node,depth=0):
        nonlocal nodes
        nodes+=1
        if depth>MAX_DEPTH or nodes>MAX_NODES or not isinstance(node,dict):raise ValueError("GERT model too complex")
        kind=node.get("type")
        if kind=="task":
            id=node.get("id")
            if not isinstance(id,str) or id not in members or id in seen:raise ValueError("Invalid or repeated GERT task")
            seen.add(id);return {"type":kind,"id":id}
        if kind=="failure":return {"type":kind}
        if kind in ("sequence","parallel"):
            children=node.get("children")
            if not isinstance(children,list) or not 1<=len(children)<=200:raise ValueError("Invalid GERT children")
            return {"type":kind,"children":[walk(c,depth+1) for c in children]}
        if kind=="choice":
            options=node.get("options")
            if not isinstance(options,list) or not 2<=len(options)<=200:raise ValueError("Invalid GERT alternatives")
            branches=[]
            for opt in options:
                if not isinstance(opt,dict):raise ValueError("Invalid GERT alternative")
                p=opt.get("probability")
                if type(p) not in (int,float) or not 0<p<=1:raise ValueError("Invalid branch probability")
                branches.append({"probability":float(p),"node":walk(opt.get("node"),depth+1)})
            if abs(sum(x["probability"] for x in branches)-1)>EPS:raise ValueError("Branch probabilities must sum to 1")
            return {"type":kind,"options":branches}
        if kind=="repeat":
            visits=node.get("max_visits");p=node.get("repeat_probability");limit=node.get("on_limit")
            if type(visits) is not int or not 1<=visits<=MAX_VISITS or type(p) not in (int,float) or not 0<=p<=1 or limit not in ("success","failure","truncated"):
                raise ValueError("Invalid bounded rework")
            return {"type":kind,"max_visits":visits,"repeat_probability":float(p),"on_limit":limit,"node":walk(node.get("node"),depth+1)}
        raise ValueError("Unsupported GERT node")
    result=walk(model)
    if seen!=set(members):raise ValueError("Include each project task exactly once")
    def possible(n):
        k=n["type"]
        if k=="failure":return False
        if k=="task":return True
        if k=="choice":return any(possible(x["node"]) for x in n["options"])
        if k=="repeat":return possible(n["node"]) and (n["repeat_probability"]<1 or n["on_limit"]=="success")
        return all(possible(x) for x in n["children"])
    if not possible(result):raise ValueError("No reachable successful finish")
    return result

def estimate(values,rng):
    a,m,b=values
    if a==b:return float(a)
    return a+(b-a)*rng.betavariate(1+4*(m-a)/(b-a),1+4*(b-m)/(b-a))

# Bound simulation effort, not the number of reusable project references.
# Budget exhaustion is computational, distinct from a modeled rework cutoff.
MAX_EXEC_DEPTH=128
MAX_EXAMPLE_PATH=256

@functools.lru_cache(maxsize=12)
def cached(project_id,network_json,seed,trials,budget):
    from .project_graph import Graph,DependencyConflict,EvaluationLimit
    network=json.loads(network_json)
    root=network[project_id]
    missing=[];missing_models=[];distributions={}
    for id,r in network.items():
        if r["kind"]=="task":
            estimates=r["estimates"]
            if not estimates or any(v is None for v in estimates):missing.append(id)
            else:
                fixed=sum(v[0] for v in estimates if v[0]==v[2])
                distributions[id]=(fixed,[v for v in estimates if v[0]!=v[2]])
        elif not r["members"] or r["mode"]=="gert" and not r["model"]:missing_models.append(id)
    if missing or missing_models:return {"status":"incomplete","missing":missing,"missing_models":missing_models,"missing_model":project_id in missing_models}
    rng=random.Random(seed);work=0
    counts={"success":0,"failure":0,"truncated":0}
    samples=[];critical={i:0 for i in root["members"]};example=None;invalid=0;not_run=0
    def spend(n=1):
        nonlocal work
        if work+n>budget:raise EvaluationLimit()
        work+=n
    def realize():
        graph=Graph(spend);memo={};root_visits={};tags={};visits={}
        def check(depth):
            if depth>MAX_EXEC_DEPTH:raise EvaluationLimit()
            spend()
        def combine(parts):
            if any(status=="failure" for status,_ in parts):return "failure",set()
            if any(status=="truncated" for status,_ in parts):return "truncated",set()
            return "success",set().union(*(nodes for _,nodes in parts))
        def member(id,scope,owner,depth):
            check(depth)
            key=(id,scope)
            if key not in memo:
                r=network[id]
                if r["kind"]=="task":
                    fixed,random_parts=distributions[id];spend(len(random_parts))
                    d=fixed+sum(estimate(v,rng) for v in random_parts)
                    memo[key]=("success",{graph.add(("task",id,scope),d)})
                else:memo[key]=project_run(id,scope,depth+1)
            status,nodes=memo[key]
            if owner==project_id and status=="success" and key not in root_visits:
                visits[id]=visits.get(id,0)+1;tag=(id,visits[id]);root_visits[key]=tag
                for leaf in nodes:
                    spend();tags.setdefault(leaf,[]).append(tag)
            return status,nodes
        def project_run(id,scope,depth):
            check(depth);r=network[id]
            if r["mode"]=="gert":return run(r["model"],scope,id,(),depth+1)
            # All members in a Gantt/PERT child are required. The same leaf
            # reached through different children is sampled only once.
            results={i:member(i,scope,id,depth+1) for i in r["members"]}
            status,nodes=combine(list(results.values()))
            if status=="success":
                for a,b in r["edges"]:
                    spend();graph.connect(results[a][1],results[b][1])
            return status,nodes
        def run(node,scope,owner,path,depth):
            check(depth);k=node["type"]
            if k=="task":return member(node["id"],scope,owner,depth+1)
            if k=="failure":return "failure",set()
            if k=="choice":
                pick=rng.random();acc=0
                for i,opt in enumerate(node["options"]):
                    acc+=opt["probability"]
                    if pick<acc:return run(opt["node"],scope,owner,path+(i,),depth+1)
                return run(node["options"][-1]["node"],scope,owner,path+(len(node["options"])-1,),depth+1)
            if k=="repeat":
                previous=set()
                for visit in range(node["max_visits"]):
                    # Only explicit repeat visits after the first create new
                    # execution identities. The first is ordinary shared work.
                    visit_scope=scope if visit==0 else scope+((owner,path,visit),)
                    status,nodes=run(node["node"],visit_scope,owner,path+(0,),depth+1)
                    if status!="success":return status,set()
                    graph.connect(previous,nodes);previous.update(nodes)
                    if rng.random()>=node["repeat_probability"]:return "success",previous
                return node["on_limit"],previous
            if k=="sequence":
                previous=set()
                for i,child in enumerate(node["children"]):
                    status,nodes=run(child,scope,owner,path+(i,),depth+1)
                    if status!="success":return status,set()
                    graph.connect(previous,nodes);previous.update(nodes)
                return "success",previous
            return combine([run(child,scope,owner,path+(i,),depth+1) for i,child in enumerate(node["children"])])
        status,_=project_run(project_id,(),0)
        if status!="success":return status,0,set(),[]
        total,rows,path=graph.evaluate()
        critical_ids={tag[0] for leaf,row in rows.items() if row["critical"] for tag in tags.get(leaf,())}
        # A representative leaf path is mapped back to direct member visits.
        # Overlapping members may be on the same work node, not two durations.
        example_path=[];seen=set()
        for leaf in path:
            for tag in tags.get(leaf,()):
                if tag not in seen:
                    seen.add(tag);example_path.append(list(tag))
        return status,total,critical_ids,example_path[:MAX_EXAMPLE_PATH]
    for n in range(trials):
        try:status,d,crit,path=realize()
        except EvaluationLimit:
            not_run=trials-n;break
        except DependencyConflict:
            invalid+=1;continue
        counts[status]+=1
        if status=="success":
            samples.append(d)
            for i in crit:critical[i]+=1
            if example is None:example={"trial":n+1,"duration":d,"path":path}
    evaluated=sum(counts.values())
    result={"status":"dependency_conflict" if invalid else "partial" if not_run else "ready" if samples else "no_success",
            "counts":counts,"seed":seed,"trials":trials,"max_work":budget,
            "evaluated_trials":evaluated,"not_run":not_run,"invalid_trials":invalid,
            "completion_rate":counts["success"]/evaluated if evaluated and not not_run and not invalid else None,
            "observed_completion_rate":counts["success"]/evaluated if evaluated else None,
            "distribution":"beta-PERT (weight 4; one sample per unique item execution)",
            "work_limit_reached":bool(not_run)}
    if samples and not invalid:
        samples.sort()
        result.update(mean=statistics.fmean(samples),median=statistics.median(samples),p90=samples[math.ceil(.9*len(samples))-1],
                      criticality={i:n/len(samples) for i,n in critical.items()},example=example)
    return result

def forecast(project,records):
    """Compile the reachable hierarchy once; cache includes descendant models
    and item estimates. Child seeds/trial counts are for standalone forecasts;
    a parent's seeded RNG drives the entire realization coherently.
    """
    from . import planner
    if not project.get("gert_model"):return {"status":"incomplete","missing_model":True}
    reachable=planner.descendants(project["id"],records)|{project["id"]}
    network={}
    for id in sorted(reachable):
        r=records[id]
        if r["kind"]=="task":
            estimates=[i.get("duration") for i in r["items"]] if r.get("schedule_mode")=="items" else [r.get("duration")]
            network[id]={"kind":"task","estimates":estimates}
        else:
            network[id]={"kind":"project","members":r["members"],"edges":r["edges"],"mode":r["mode"],"model":r.get("gert_model")}
    result=cached(project["id"],json.dumps(network,sort_keys=True,separators=(",",":")),project["gert_seed"],project["gert_trials"],MAX_WORK)
    return result
