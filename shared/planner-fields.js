"use strict";
// Generated limit declaration is checked by shared.schedule_contract.
const PlannerFields=(()=>{
 // BEGIN GENERATED LIMITS
 const limits=Object.freeze({"minDate":"0001-01-01","maxDate":"9999-12-31","maxEpoch":253402214399,"maxDurationDays":3652058});
 // END GENERATED LIMITS
 const defaultStates=Object.freeze(["todo","progress","done"]);
 const stateName=s=>s==="todo"?"To do":s==="progress"?"In progress":s==="done"?"Done":s;
 const workflow=r=>r.states||(r.view==="board"?defaultStates:["todo","done"]);
 const validateStates=values=>{
  if(!Array.isArray(values)||values.length<2||values[0]!=="todo"||values.at(-1)!=="done"||new Set(values).size!==values.length||values.some(s=>typeof s!=="string"||!s.trim()||s!==s.trim()||new TextEncoder().encode(s).length>80||/[\x00-\x1f]/.test(s)))throw Error("Invalid workflow states");
  return values;
 };
 const statesFromText=text=>validateStates(["todo",...text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),"done"]);
 const pad=n=>String(n).padStart(2,"0");
 const dateString=d=>[String(d.getFullYear()).padStart(4,"0"),pad(d.getMonth()+1),pad(d.getDate())].join("-");
 function validCivil(d){
  if(typeof d!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<limits.minDate||d>limits.maxDate)return false;
  const x=new Date(d+"T12:00:00Z");return Number.isFinite(x.getTime())&&x.toISOString().slice(0,10)===d;
 }
 function shift(d,n){
  const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);
  const y=x.getUTCFullYear();
  if(y<1||y>9999)return null;
  return x.toISOString().slice(0,10);
 }
 function shiftMonth(d,n){
  const x=new Date(d.slice(0,7)+"-01T12:00:00Z");x.setUTCMonth(x.getUTCMonth()+n);
  return x.getUTCFullYear()>=1&&x.getUTCFullYear()<=9999?x.toISOString().slice(0,10):null;
 }
 function monthEnd(d){
  const x=new Date(d.slice(0,7)+"-01T12:00:00Z");x.setUTCMonth(x.getUTCMonth()+1,0);return x.toISOString().slice(0,10);
 }
 const validEpoch=n=>Number.isSafeInteger(n)&&n>=0&&n<=limits.maxEpoch;
 function scheduleFields(form,record,field){
  const a=field(form,"Start date","date",record.start),b=field(form,"Deadline","date",record.deadline);
  for(const n of [a,b]){n.min=limits.minDate;n.max=limits.maxDate;}
  const inputs=["Optimistic days","Most likely days","Pessimistic days"].map((name,i)=>{
   const n=field(form,name,"number",record.duration?.[i]);n.min="0";n.max=String(limits.maxDurationDays);n.step="any";return n;
  });
  return ()=>{
   if([a,b].some(n=>n.value&&!validCivil(n.value)))throw Error("Invalid date");
   if(a.value&&b.value&&b.value<a.value)throw Error("Deadline precedes start");
   if(inputs.some(n=>n.value!=="")&&!inputs.every(n=>n.value!==""))throw Error("Enter all three durations or leave all blank");
   const duration=inputs.every(n=>n.value!=="")?inputs.map(n=>n.valueAsNumber):null;
   if(duration&&(!duration.every(n=>Number.isFinite(n)&&n>=0&&n<=limits.maxDurationDays)||duration[0]>duration[1]||duration[1]>duration[2]))throw Error("Expected O ≤ M ≤ P");
   return {start:a.value||null,deadline:b.value||null,duration};
  };
 }
 return {limits,defaultStates,stateName,workflow,validateStates,statesFromText,dateString,validCivil,validEpoch,shift,shiftMonth,monthEnd,scheduleFields};
})();
if(typeof module!=="undefined")module.exports=PlannerFields;

// Shared project editor and forecast presentation. Only named work appears in
// the interface; UUIDs and the structured scheduling model remain internal.
const PlannerProjectUI=(()=>{
 const T=s=>typeof PeaLanguage==="undefined"?s:PeaLanguage.t(s);
 const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const action=(icon,label,fn)=>{const b=E("button");b.type="button";AppIcons.set(b,icon,label);b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}finally{b.disabled=false;}};return b;};
 const types=[["task","Task or project"],["sequence","In order"],["parallel","At the same time"],["choice","Alternative paths"],["repeat","Repeat work"],["failure","Stop without completion"]];
 const name=k=>T(types.find(x=>x[0]===k)?.[1]||"Task or project");
 function number(parent,label,value,{min=0,max,step="any",change=()=>{}}={}){
  const l=E("label",T(label),"app-field"),n=E("input");n.type="number";n.min=String(min);if(max!==undefined)n.max=String(max);n.step=String(step);n.value=String(value);n.setAttribute("aria-label",T(label));n.oninput=change;l.append(n);parent.append(l);return n;
 }
 function choice(parent,label,options,value,change){
  const n=E("select");n.setAttribute("aria-label",T(label));
  for(const [v,title,user] of options){const o=E("option",user?title:T(title));o.value=v;if(user)o.dataset.noTranslate="";n.append(o);}
  n.value=value;n.onchange=()=>change(n.value);parent.append(n);return n;
 }
 function modelEditor(parent,record,members,onChange=()=>{}){
  const shell=E("div",undefined,"project-model"),tree=E("div"),advanced=E("details",undefined,"project-model-advanced");
  const names=new Map(members.map(t=>[t.id,t.title])),clone=x=>JSON.parse(JSON.stringify(x));
  const leaf=()=>({type:"task",id:""});
  const initial=record.gert_model||{type:"sequence",children:members.length?members.map(t=>({type:"task",id:t.id})):[leaf()]};
  let model=clone(initial);
  const numberReaders=[];
  const dirty=()=>onChange();
  function fresh(type){
   if(type==="task")return leaf();
   if(type==="sequence"||type==="parallel")return {type,children:[leaf()]};
   if(type==="choice")return {type,options:[{probability:.5,node:leaf()},{probability:.5,node:leaf()}]};
   if(type==="repeat")return {type,max_visits:2,repeat_probability:.25,on_limit:"failure",node:leaf()};
   return {type:"failure"};
  }
  function used(node,out=new Set()){
   if(node.type==="task"&&node.id)out.add(node.id);
   for(const c of node.children||[])used(c,out);
   for(const c of node.options||[])used(c.node,out);
   if(node.node)used(node.node,out);
   return out;
  }
  function readNumber(input,convert,assign){
   // Do not round-trip an untouched fractional probability through a
   // percentage conversion; retain the exact stored value.
   let changed=false;
   input.addEventListener("input",()=>{changed=true;dirty();});
   numberReaders.push(()=>{if(!input.checkValidity()||input.value==="")throw Error(T("Invalid model value"));if(changed)assign(convert(input.valueAsNumber));});
  }
  function draw(){
   // Commit edited numeric fields before rebuilding the DOM. An incomplete
   // numeric edit must be corrected, not silently discarded.
   for(const read of numberReaders)read();
   numberReaders.length=0;tree.replaceChildren(render(model,n=>{model=n;},null));
  }
  async function changeTree(fn){try{for(const read of numberReaders)read();numberReaders.length=0;fn();draw();dirty();}catch(e){await AppUI.ask(e.message);}}
  function render(node,replace,controls){
   const wrap=E("div",undefined,"project-model-node"),row=E("div",undefined,"project-model-row");
   const kind=E("button",name(node.type),"project-model-kind");kind.type="button";kind.setAttribute("aria-label",T("Change operation")+": "+name(node.type));
   kind.onclick=async()=>{
    const chosen=await AppUI.choose(T("Operation"),types.map(([value,label])=>({value,label:T(label)})),node.type);
    if(chosen==null||chosen===node.type)return;
    const composite=!!(node.children||node.options||node.node),nonempty=composite||node.type==="task"&&!!node.id;
    if(chosen==="repeat"&&node.type!=="failure"){await changeTree(()=>replace({...fresh("repeat"),node}));return;}
    if(["sequence","parallel"].includes(chosen)){
     await changeTree(()=>replace({type:chosen,children:node.children||[node]}));return;
    }
    if(chosen==="choice"&&node.type!=="failure"){await changeTree(()=>replace({type:"choice",options:[{probability:.5,node},{probability:.5,node:leaf()}]}));return;}
    if(nonempty&&!await AppUI.ask(T("Replace this part of the model?")))return;
    await changeTree(()=>replace(fresh(chosen)));
   };
   if(node.type==="task"){
    const pick=E("button",names.get(node.id)||T("Choose member"),"project-model-kind");pick.type="button";pick.dataset.noTranslate="";pick.setAttribute("aria-label",T("Choose member"));
    pick.onclick=async()=>{const taken=used(model),id=await AppUI.choose(T("Choose member"),members.filter(t=>t.id===node.id||!taken.has(t.id)).map(t=>({value:t.id,label:t.title})),node.id);if(id!=null)await changeTree(()=>node.id=id);};
    row.append(pick);kind.classList.remove("project-model-kind");AppIcons.set(kind,"layer-group","Change operation");row.append(kind);
   }else row.append(kind);
   if(controls)row.append(...controls);
   wrap.append(row);
   if(node.children||node.options){
    const list=node.children||node.options,children=E("div",undefined,"project-model-children");
    list.forEach((value,i)=>{
     const branch=E("div",undefined,"project-model-branch");
     const move=delta=>action(delta<0?"chevron-up":"chevron-down",delta<0?"Move up":"Move down",()=>changeTree(()=>{const j=i+delta;[list[i],list[j]]=[list[j],list[i]];}));
     const tools=[];if(i>0)tools.push(move(-1));if(i<list.length-1)tools.push(move(1));
     if(list.length>(node.options?2:1))tools.push(action("trash-can","Remove operation",async()=>{if(await AppUI.ask(T("Remove this operation?")))await changeTree(()=>list.splice(i,1));}));
     if(node.options){const n=number(branch,"Probability (%)",value.probability*100,{min:0,max:100});readNumber(n,v=>v/100,v=>value.probability=v);}
     branch.append(render(node.options?value.node:value,n=>{if(node.options)value.node=n;else list[i]=n;},tools));children.append(branch);
    });
    children.append(action("plus",node.options?"Add alternative":"Add operation",()=>changeTree(()=>list.push(node.options?{probability:1/(list.length+1),node:leaf()}:leaf()))));wrap.append(children);
   }else if(node.type==="repeat"){
    const fields=E("div",undefined,"project-model-fields"),count=number(fields,"Maximum visits",node.max_visits,{min:1,max:20,step:1}),prob=number(fields,"Repeat probability (%)",node.repeat_probability*100,{max:100});
    readNumber(count,v=>v,v=>node.max_visits=v);readNumber(prob,v=>v/100,v=>node.repeat_probability=v);
    const outcome=E("label",T("When the limit is reached"),"app-field");choice(outcome,"When the limit is reached",[["success","Finish"],["failure","Fail"],["truncated","Incomplete"]],node.on_limit,v=>{node.on_limit=v;dirty();});fields.append(outcome);wrap.append(fields);
    const children=E("div",undefined,"project-model-children");children.append(render(node.node,n=>node.node=n,null));wrap.append(children);
   }
   return wrap;
  }
  advanced.append(E("summary",T("Simulation settings")));
  const fields=E("div",undefined,"project-model-fields"),seed=number(fields,"Random seed",record.gert_seed??42,{max:4294967295,step:1,change:dirty}),trials=number(fields,"Simulation trials",record.gert_trials??1000,{min:1,max:2000,step:1,change:dirty});advanced.append(fields);
  shell.append(tree,advanced);parent.append(shell);draw();
  return ()=>{
   for(const read of numberReaders)read();
   if(!seed.checkValidity()||seed.value===""||!trials.checkValidity()||trials.value==="")throw Error(T("Invalid simulation settings"));
   const seen=new Set();
   function check(n){
    if(n.type==="task"){if(!names.has(n.id)||seen.has(n.id))throw Error(T("Include each project task exactly once"));seen.add(n.id);}
    for(const c of n.children||[])check(c);
    if(n.options){if(n.options.some(x=>x.probability<=0)||Math.abs(n.options.reduce((s,x)=>s+x.probability,0)-1)>1e-8)throw Error(T("Branch probabilities must sum to 100%"));for(const c of n.options)check(c.node);}
    if(n.node)check(n.node);
   }
   check(model);if(seen.size!==names.size)throw Error(T("Include each project task exactly once"));
   return {gert_model:clone(model),gert_seed:seed.valueAsNumber,gert_trials:trials.valueAsNumber};
  };
 }
 function dependencies(parent,edges,members,onChange=()=>{}){
  const list=E("div"),map=new Map(members.map(t=>[t.id,t.title]));let values=edges.map(x=>[...x]);
  function draw(){
   list.replaceChildren();
   for(const [i,e] of values.entries()){
    if(!map.has(e[0])||!map.has(e[1]))continue;
    const row=E("div",undefined,"project-dependency-row");row.append(E("span",map.get(e[0])+" → "+map.get(e[1])),action("trash-can","Remove dependency",()=>{values.splice(i,1);draw();onChange();}));list.append(row);
   }
  }
  parent.append(list,action("plus","Add dependency",async()=>{
   const a=await AppUI.choose(T("Predecessor"),members.map(t=>({value:t.id,label:t.title})));if(a==null)return;
   const b=await AppUI.choose(T("Successor"),members.filter(t=>t.id!==a&&!values.some(e=>e[0]===a&&e[1]===t.id)).map(t=>({value:t.id,label:t.title})));if(b==null)return;
   values.push([a,b]);draw();onChange();
  }));draw();
  return ()=>values.map(x=>[...x]);
 }
 function forecast(parent,f,tasks){
  if(!f)return;
  const panel=E("section",undefined,"project-forecast"),metrics=E("dl"),details=E("details",undefined,"project-forecast-details"),extra=E("div");
  const num=n=>typeof n==="number"?new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(n):T("Unavailable");
  const metric=(where,label,value)=>{const row=E("div");row.append(E("dt",T(label)),E("dd",value));where.append(row);};
  const day=n=>num(n)+" "+T("days");
  if(f.counts){
   metric(metrics,"Completion rate",f.completion_rate==null?T("Unavailable"):num(f.completion_rate*100)+"%");
   if("mean" in f){metric(metrics,"Mean",day(f.mean));metric(metrics,"P90",day(f.p90));}
   if(f.status==="partial")panel.append(E("p",T("Partial successful sample"),"planner-muted"));
   if(f.not_run)panel.append(E("p",T("Not evaluated (computation limit)")+": "+f.not_run,"planner-muted"));
   if(f.invalid_trials)panel.append(E("p",T("Conflicting shared work dependencies")+": "+f.invalid_trials,"planner-muted"));
   const stats=E("dl");metric(stats,"Simulation trials",f.evaluated_trials+" / "+f.trials);metric(stats,"Random seed",String(f.seed));
   for(const k of ["success","failure","truncated"])metric(stats,k[0].toUpperCase()+k.slice(1),String(f.counts[k]));
   if("mean" in f){
    metric(stats,"Median",day(f.median));extra.append(E("p",T("Successful trials only")));
    for(const t of tasks)if(f.criticality?.[t.id]!=null)metric(stats,t.title,num(f.criticality[t.id]*100)+"% "+T("Criticality"));
    const names=new Map(tasks.map(t=>[t.id,t.title]));if(f.example?.path)extra.append(E("p",T("Example critical path")+": "+f.example.path.map(([i,visit])=>names.get(i)+" #"+visit).join(" → ")));
   }
   details.append(E("summary",T("Forecast details")),stats,extra);
  }else if(f.status==="ready"){metric(metrics,"Baseline forecast",day(f.duration));details.append(E("summary",T("Forecast details")),E("p",T("Parallel work assumed")),E("p",T("Forecast dates rounded to calendar days")));}
  else panel.append(E("p",T(f.status==="dependency_conflict"?"Conflicting shared work dependencies":"Forecast incomplete"),"planner-muted"));
  if(f.shared_members){if(!details.children.length)details.append(E("summary",T("Forecast details")));details.append(E("p",T("Shared work is counted once; explicit rework creates new executions.")));}
  if(metrics.children.length)panel.prepend(metrics);if(details.children.length)panel.append(details);parent.append(panel);
 }
 const today=()=>PlannerFields.dateString(new Date());
 const plus=(d,n)=>PlannerFields.shift(d,n)||(n<0?PlannerFields.limits.minDate:PlannerFields.limits.maxDate);
 const distance=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
 const num=n=>new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(n);
 function gantt(out,r,tasks,forecast,memberLink){
  let start=tasks.flatMap(t=>[t.start,t.deadline].filter(Boolean)).sort()[0]||r.start||today();
  const panel=E("section",undefined,"planner-gantt"),nav=E("div",undefined,"planner-actions"),heading=E("output"),plot=E("div",undefined,"planner-timeline"),list=E("div",undefined,"planner-gantt-list");
  function draw(){
   heading.textContent=start+" – "+plus(start,29);plot.replaceChildren();
   const grid=E("div",undefined,"planner-grid"),head=E("div",undefined,"planner-grid-row");head.append(E("span",T("Task")));
   for(let i=0;i<30;i++)head.append(E("span",PlannerFields.shift(start,i)?.slice(8)||"","planner-day"));grid.append(head);
   for(const t of tasks){
    const row=E("div",undefined,"planner-grid-row");const label=memberLink(t);label.classList.add("planner-row-name");row.append(label);
    const track=E("div",undefined,"planner-track"),a=t.start||t.deadline,b=t.deadline||t.start;
    if(a&&b&&b>=start&&a<=plus(start,29)){
     const bar=E("span",t.start&&t.deadline?"":"◆","planner-bar"),l=Math.max(0,distance(start,a)),end=Math.min(29,distance(start,b));
     bar.style.left=(l/30*100)+"%";bar.style.width=((end-l+1)/30*100)+"%";bar.title=t.title+" "+a+" – "+b;
     if(forecast?.rows?.[t.id]?.critical)bar.classList.add("critical");track.append(bar);
    }
    const now=distance(start,today());if(now>=0&&now<30){const marker=E("span",undefined,"planner-today");marker.style.left=(now/30*100)+"%";track.append(marker);}
    row.append(track);grid.append(row);
   }
   plot.append(grid);
  }
  nav.append(action("chevron-left","Previous",()=>{start=plus(start,-30);draw();}),heading,action("chevron-right","Next",()=>{start=plus(start,30);draw();}),action("calendar-days","Today",()=>{start=today();draw();}));
  panel.append(nav,plot);out.append(panel);draw();
  const map=new Map(tasks.map(t=>[t.id,t.title]));
  for(const t of tasks){
   const f=forecast?.rows?.[t.id],p=E("section",undefined,"planner-row");
   const a=memberLink(t);a.dataset.noTranslate="";p.append(a,E("small",(t.start||"—")+" → "+(t.deadline||"—")+(t.done?" · "+T("Done"):t.deadline&&t.deadline<today()?" · "+T("Overdue"):"")));
   const dependencies=r.edges.filter(e=>e[1]===t.id).map(e=>map.get(e[0]));
   if(dependencies.length)p.append(E("small",T("After")+": "+dependencies.join(", ")));
   if(f){
    p.append(E("small",T("Forecast")+": "+num(f.early)+" – "+num(f.finish)+" "+T("days")+" · "+T("Float")+" "+num(f.float)+(f.critical?" · "+T("Critical"):"")));
    if(f.forecast_start)p.append(E("small",T("Forecast dates")+": "+f.forecast_start+" → "+f.forecast_end+(f.overrun_days? " · "+T("Deadline overrun")+": "+f.overrun_days+" "+T("days"):"")));
   }
   list.append(p);
  }
  const detail=E("details",undefined,"project-edit-section");detail.append(E("summary",T("Member details")),list);out.append(detail);
 }
 return {modelEditor,dependencies,forecast,gantt,action};
})();

const PlannerReminderState=Object.freeze({
 visible:r=>!(r.repeat==="once"&&r.enabled&&r.next_due==null&&r.snooze==null),
 classify:(r,now=Math.floor(Date.now()/1000))=>!r.enabled?"disabled":r.snooze?"snoozed":r.next_due==null?"completed":r.next_due<=now?"overdue":"upcoming",
 active:["upcoming","overdue","snoozed"],
 labels:{upcoming:["clock","Upcoming"],overdue:["bell","Overdue"],snoozed:["clock-rotate-left","Snoozed"],completed:["circle-check","Completed"],disabled:["pause","Disabled"]}
});
