"""One scheduling graph for deterministic and realized probabilistic work.

A reference does not create another execution. Explicit repeat scopes do.
A precedence edge between member groups gates new successor work, while work
shared with the predecessor is already accounted for. Conflicting nested
constraints are reported as conflicts, never silently dropped.
"""
from collections import deque
import math

EPS=1e-8

class DependencyConflict(ValueError):pass
class EvaluationLimit(Exception):pass

class Graph:
    def __init__(self,spend=lambda n:None):
        self.duration={}
        self.prev={}
        self.next={}
        self.barriers=0
        self.spend=spend

    def add(self,id,duration):
        if id not in self.duration:
            self.spend(1)
            self.duration[id]=duration
            self.prev[id]={};self.next[id]={}
        return id

    def edge(self,a,b):
        if a==b:return
        if b not in self.next[a]:
            self.spend(1)
            self.next[a][b]=None;self.prev[b][a]=None

    def connect(self,left,right):
        """All predecessor work before any successor-only work."""
        remaining=set(right)-set(left)
        if not left or not remaining:return
        self.barriers+=1
        barrier=self.add(("barrier",self.barriers),0)
        for a in sorted(left):self.edge(a,barrier)
        for b in sorted(remaining):self.edge(barrier,b)

    def evaluate(self):
        self.spend(len(self.duration))
        degree={i:len(p) for i,p in self.prev.items()}
        queue=deque(i for i,d in degree.items() if not d)
        topo=[];early={};finish={};path_prev={}
        while queue:
            i=queue.popleft();topo.append(i)
            p=max(self.prev[i],key=lambda j:finish[j],default=None)
            early[i]=finish[p] if p is not None else 0
            finish[i]=early[i]+self.duration[i];path_prev[i]=p
            for j in self.next[i]:
                degree[j]-=1
                if not degree[j]:queue.append(j)
        if len(topo)!=len(self.duration):raise DependencyConflict("Conflicting shared work dependencies")
        total=max(finish.values(),default=0)
        if not math.isfinite(total):raise EvaluationLimit()
        late={};latest_finish={}
        for i in reversed(topo):
            latest_finish[i]=min((late[j] for j in self.next[i]),default=total)
            late[i]=latest_finish[i]-self.duration[i]
        rows={i:{"duration":self.duration[i],"early":early[i],"finish":finish[i],"late":late[i],
                 "latest_finish":latest_finish[i],"float":max(0,late[i]-early[i]),"critical":abs(late[i]-early[i])<=EPS} for i in topo}
        path=[]
        i=max(topo,key=lambda j:finish[j],default=None)
        while i is not None:
            path.append(i);i=path_prev[i]
        return total,rows,list(reversed(path))
