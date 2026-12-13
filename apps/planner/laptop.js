"use strict";
/** Coordinate ephemeral paired requests and the active laptop editing session. */
(()=>{
 PeaLanguage.applyStatic();
 const media=matchMedia("(prefers-color-scheme: dark)"),applyTheme=()=>document.documentElement.dataset.theme=media.matches?"dark":"light";
 applyTheme();media.addEventListener("change",applyTheme);
 const $=id=>document.getElementById(id),E=AppUI.element;
 const labels={note:"Notes",reminder:"Reminders",calendar:"Calendar",task:"Tasks",project:"Projects"};
 const filters={note:"all",reminder:"active",task:"all",project:"all"};
 const folderScopes={note:"*",reminder:"*",task:"*",project:"*"};
 const icons={note:"file-lines",task:"list-ul",project:"layer-group"};
 let active=false,epoch=0,sessionEpoch=0,section="note",rows=[],dirty=false,busy=false,polling=false,timer=0,current=null,draft=null,reminder=null;
 let recordCache=new Map(),requests=0,connectedUntil=0,clockTimer=0;
 const message=text=>AppUI.status($("message"),String(text));
 function resetEditor(){
  LaptopNotes.clear();
  reminder?.dispose();reminder=null;draft=null;current=null;dirty=false;
  for(const d of document.querySelectorAll("dialog")){d.close();if(d.id!=="view-settings-screen")d.remove();}
  $("view-settings").hidden=!active;
  $("editor").replaceChildren();recordCache.clear();getSelection()?.removeAllRanges();
 }
 function clear(){
  active=false;document.getElementById("view-settings").hidden=true;if(ViewSettings.isOpen)document.getElementById("view-settings-screen").close();for(const k of Object.keys(folderScopes))folderScopes[k]="*";epoch++;sessionEpoch++;clearTimeout(timer);clearInterval(clockTimer);rows=[];busy=false;connectedUntil=0;
  resetEditor();$("records").replaceChildren();$("search").value="";$("pairing-code").textContent="";$("pairing-code").hidden=true;$("approval").textContent="";$("remaining").textContent="";$("workspace").hidden=true;$("disconnect").hidden=true;$("pairing").hidden=false;$("claim").hidden=false;
 }
 /** Bound a paired request and reject responses belonging to a retired session. */
 async function post(path,data={}){
  const session=sessionEpoch;requests++;
  try{
   const timeout=path==="/api/note_update"||path==="/api/note_create"?60000:15000;
   return await AppUI.withDeadline(timeout,null,/** Read and validate session-bound JSON within the deadline. */ async signal=>{
   const res=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),credentials:"same-origin",cache:"no-store",signal});
   if(session!==sessionEpoch)throw Error("Session ended");
   if(res.status===401){clear();throw Error("Session ended or action unavailable. Pair again on the phone.");}
   if(!res.ok)throw Error(res.status===409?"Record changed or operation unavailable. Preserve your edits before reloading.":"Request unavailable");
   const result=await res.json();
   if(session!==sessionEpoch)throw Error("Session ended");
   return result;
   });
  }finally{requests--;}
 }
 const api=(name,data)=>post("/api/"+name,data);
 function action(label,fn,icon){
  const b=E("button",label);b.type="button";if(icon)AppIcons.set(b,icon,label);else b.dataset.noTranslate="";
  b.onclick=async()=>{if(b.disabled||busy)return;b.disabled=true;try{await fn();}catch(e){if(active)message(e.message);}finally{b.disabled=false;}};return b;
 }
 function pending(){return dirty||draft?.pending()||reminder?.changed()||!!document.querySelector('.planner-title-form button[aria-label="'+tr("Save title")+'"]:not([hidden])');}
 async function canLeave(){if(busy||draft?.busy()||reminder?.busy()||document.querySelector("dialog[open]"))return false;return !pending()||!!await AppUI.discard(true);}
 function tickClock(){if(active){if(!connectedUntil)return;const n=Math.max(0,Math.ceil((connectedUntil-performance.now())/1000));if(!n){clear();message("Session ended or action unavailable. Pair again on the phone.");return;}$("remaining").textContent=Math.floor(n/60)+"m "+n%60+"s";}}
 async function heartbeat(){
  if(!active||polling)return;polling=true;
  const session=sessionEpoch;
  try{
   if(!requests||!connectedUntil){const state=await api("status");if(active){connectedUntil=performance.now()+state.remaining*1000;tickClock();if(section==="reminder"&&!current&&!dirty&&!draft&&!reminder){const result=await api("reminders");if(active&&section==="reminder"&&!current&&!dirty){const next=result.reminders;if(JSON.stringify(next)!==JSON.stringify(rows)){rows=next;renderList();}}}}}
  }catch(e){if(session===sessionEpoch){clear();message(e.message);}}
  finally{polling=false;if(active)timer=setTimeout(heartbeat,2000);}
 }
 function connected(remaining=0){
  if(active)return;active=true;epoch++;$("pairing").hidden=true;$("workspace").hidden=false;$("disconnect").hidden=false;$("view-settings").hidden=false;section="note";connectedUntil=remaining?performance.now()+remaining*1000:0;clearInterval(clockTimer);clockTimer=setInterval(tickClock,1000);load().catch(e=>message(e.message));heartbeat();
 }
 async function waitApproval(code){
  $("claim").hidden=true;$("pairing-code").textContent=code||"";$("pairing-code").hidden=!code;
  $("approval").textContent=tr(code?"Enter these two digits on your phone and verify your fingerprint.":"Connecting laptop…");
  const attempt=++epoch;
  for(let i=0;i<120&&attempt===epoch;i++){
   await new Promise(r=>setTimeout(r,500));if(attempt!==epoch)return;
   const s=await post("/poll");if(s.approved){$("pairing-code").textContent="";$("pairing-code").hidden=true;connected();return;}
  }
  clear();message("Approval expired. Start a fresh pairing.");
 }
 $("claim").onsubmit=async e=>{
  e.preventDefault();if(busy)return;busy=true;$("claim").querySelector("button").disabled=true;
  try{const r=await post("/claim");await waitApproval(r.code);}
  catch(e){clear();message(e.message);}finally{busy=false;$("claim").querySelector("button").disabled=false;}
 };
 $("disconnect").onclick=async()=>{if(!await canLeave())return;try{await post("/disconnect");}catch{}clear();message("Disconnected.");};
 for(const b of document.querySelectorAll("#workspace nav button"))b.onclick=async()=>{if(!await canLeave())return;section=b.dataset.section;await load().catch(e=>message(e.message));};
 $("search").oninput=renderList;
 const filterOptions=()=>section==="reminder"?[["active","Active"],["all","All"],...Object.entries(PlannerReminderState.labels).map(([v,x])=>[v,x[1]])]:section==="task"?[["all","All"],["open","To do"],["done","Done"],["checklist","Checklist"],["board","Kanban"]]:section==="project"?[["all","All"],["pert","PERT"],["gert","GERT"]]:[["all","All notes"],["pinned","Pinned"]];
 $("filter").onclick=async()=>{
  const v=await AppUI.choose(tr("Filter"),filterOptions().map(([value,label])=>({value,label:tr(label)})),filters[section]);if(v!==null){filters[section]=v;renderList();}
 };
 $("folders").onclick=async()=>{
  if(!await canLeave())return;
  const kind=section;if(kind==="calendar")return;
  try{
   const {folders}=await api("folders",{kind});
   const choices=[{value:"*",label:tr("All folders")},{value:"",label:tr("Without folder")},...folders.map(f=>({value:f.id,label:f.name})),{value:"new",label:tr("Add folder")},{value:"move",label:tr("Move to folder")},{value:"manage",label:tr("Folder actions")}];
   const selected=await AppUI.choose(tr("Folders"),choices,folderScopes[kind]);
   if(selected===null||kind!==section||!active)return;
   if(selected==="new"){
    const name=await AppUI.ask(tr("Folder name"),"",{title:"New folder",maxLength:100,confirmLabel:"Save"});
    if(name?.trim()){const f=await api("folder",{kind,operation:"add",name});folderScopes[kind]=f.id;await load();}
   }else if(selected==="move"){
    const i=await AppUI.choose(tr("Move to folder"),rows.map((r,i)=>({value:String(i),label:r.title||r.note_title})));
    if(i===null)return;const r=rows[Number(i)];
    const folder=await AppUI.choose(tr("Folders"),choices.slice(1,2+folders.length),r.folder||"");
    if(folder!==null){await api("folder_move",{kind,owner:kind==="reminder"?r.note_id:r.id,...(kind==="reminder"?{id:r.id}:{}),folder:folder||null});await load();}
   }else if(selected==="manage"){
    const id=await AppUI.choose(tr("Folders"),folders.map(f=>({value:f.id,label:f.name})),folderScopes[kind]);
    if(id===null)return;
    const op=await AppUI.choose(tr("Folder actions"),[{value:"rename",label:tr("Rename")},{value:"delete",label:tr("Delete")}]);
    if(op==="rename"){
     const name=await AppUI.ask(tr("Folder name"),folders.find(f=>f.id===id).name,{title:"Rename folder",maxLength:100,confirmLabel:"Save"});
     if(name?.trim())await api("folder",{kind,operation:"rename",id,name});
    }else if(op==="delete"&&await AppUI.ask(tr("Its contents will remain in the collection."),null,{title:"Delete folder",confirmLabel:"Delete"})){
     await api("folder",{kind,operation:"delete",id});if(folderScopes[kind]===id)folderScopes[kind]="*";
    }
    await load();
   }else{folderScopes[kind]=selected;await load();}
  }catch(e){if(active)message(e.message);}
 };
 const newFolder=kind=>folderScopes[kind]&&folderScopes[kind]!=="*"?{folder:folderScopes[kind]}:{};
 $("new").onclick=async()=>{if(!await canLeave())return;await open(null).catch(e=>message(e.message));};
 function nav(){
  for(const b of document.querySelectorAll("#workspace nav button")){if(b.dataset.section===section)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");}
  $("section-title").textContent=tr(labels[section]);$("new").hidden=$("search").hidden=$("filter").hidden=$("folders").hidden=section==="calendar";
  $("folders").setAttribute("aria-pressed",String(folderScopes[section]!==undefined&&folderScopes[section]!=="*"));
  $("workspace").dataset.section=section;
 }
 async function load(){
  const request=++epoch,kind=section;resetEditor();nav();rows=[];$("records").replaceChildren();message("");
  if(kind==="calendar"){await Planner.calendarPage($("editor"));return;}
  const result=await api(kind==="note"?"notes":kind==="reminder"?"reminders":"list");
  if(request!==epoch||!active)return;
  rows=kind==="note"?result.notes:kind==="reminder"?result.reminders:result.records.filter(r=>r.kind===kind);
  renderList();
 }
 const state=r=>PlannerReminderState.classify(r);
 function visible(r){
  const f=filters[section]||"all";
  if(section==="reminder")return PlannerReminderState.visible(r)&&(f==="all"||f==="active"&&PlannerReminderState.active.includes(state(r))||f===state(r));
  if(section==="note")return f==="all"||r.pinned;
  if(section==="task")return f==="all"||f==="open"&&!r.done||f==="done"&&r.done||r.view===f;
  return f==="all"||r.mode===f;
 }
 function renderList(){
  const out=$("records");out.replaceChildren();if(!active||section==="calendar")return;
  const q=$("search").value.toLocaleLowerCase(),list=rows.filter(r=>(folderScopes[section]==="*"||(r.folder||"")===folderScopes[section])&&visible(r)&&[r.title,r.note_title,r.description,r.preview].join(" ").toLocaleLowerCase().includes(q));
  if(section==="reminder")list.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||(a.snooze??a.next_due??a.last_sent??a.due)-(b.snooze??b.next_due??b.last_sent??b.due));
  if(section==="task"||section==="project")list.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.title.localeCompare(b.title));
  for(const r of list){
   const item=E("article",undefined,"desktop-record"),name=action(r.title||r.note_title||tr("Untitled"),async()=>{if(await canLeave())await open(r);});
   item.dataset.id=r.id;item.setAttribute("aria-current",String(current?.id===r.id));
   if(section==="reminder"){const [glyph,label]=PlannerReminderState.labels[state(r)];const s=AppIcons.svg(glyph);s.setAttribute("aria-label",tr(state(r)==="completed"&&r.last_sent?"Sent":label));name.prepend(s);}
   else name.prepend(AppIcons.svg(section==="task"&&r.view==="board"?"table-cells-large":icons[section]));
   item.append(name);
   if(section==="note"&&r.preview)item.append(E("p",r.preview));
   if(section==="task")item.append(E("p",(r.completed??0)+" / "+(r.total??0)));
   if(section==="reminder"){
    const due=r.snooze??r.next_due??r.last_sent;
    if(due!=null)item.append(E("p",new Date(due*1000).toLocaleString(PeaLanguage.locale(),{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false})));
    if(r.enabled&&(r.snooze??r.next_due)!=null){
     const bar=E("div",undefined,"desktop-record-actions");
     const control=(op,label,icon)=>action(label,async()=>{if(!await canLeave())return;await api("reminder_control",{owner:r.note_id,id:r.id,operation:op,occurrence:r.snooze??r.next_due});await load();},icon);
     bar.append(control("snooze","Snooze 10 min","clock-rotate-left"),control("complete","Done","check"));item.append(bar);
    }
   }
   out.append(item);
  }
  if(!list.length)out.append(E("p",tr(section==="reminder"?"No reminders.":"No records"),"notes-muted"));
 }
 function identity(data){return {id:data.id,revision:data.revision};}
 const recordKeys={task:["title","items","view","states","schedule_mode","reminders","start","deadline","duration"],project:["title","members","edges","mode","gert_model","gert_seed","gert_trials","start"]};
 async function planner(name,data){
  if(!active)throw Error("Session ended");
  if(name==="list")return api("list");
  if(name==="get"){const result=await api("get",data);recordCache.set(data.id,result.record);return result;}
  if(name==="save"){
   const old=recordCache.get(data.id),keys=recordKeys[data.kind];
   if(!keys)throw Error("Record unavailable");
   let value={};for(const k of keys)if(Object.hasOwn(data,k)&&(!old||JSON.stringify(old[k])!==JSON.stringify(data[k])))value[k]=data[k];
   if(data.revision===0){
    const saved=await api("record_create",{kind:data.kind,...value,...newFolder(data.kind)});
    return (await planner("get",saved)).record;
   }
   if(!old||old.revision!==data.revision)throw Error("Record changed in another view");
   if(Object.keys(value).length)await api("record_update",{...identity(data),...value});
   return (await planner("get",{id:data.id})).record;
  }
  if(name==="delete")return api("record_delete",data);
  if(name==="calendar")return api("calendar",data);
  throw Error("Operation unavailable");
 }
 window.mnmlLaptop={planner,createOnDay:async(kind,day)=>{if(!await canLeave())return;section=kind;folderScopes[kind]="*";await load();await open(null,day);}};
 async function showReminder(data,day=""){
  const out=$("editor"),host=E("section",undefined,"reminder-page-host"),bar=E("div",undefined,"reminder-page-heading");
  const title=E("h1",tr("Reminder"));bar.append(action("Back",()=>reminder?.cancel(),"arrow-left"),title);
  const draftValue=data||{type:"reminder",id:crypto.randomUUID(),title:"",description:"",due:day?Math.floor(new Date(day+"T09:00:00").getTime()/1000):Math.ceil(Date.now()/60000)*60+300,repeat:"once",minutes:60,enabled:true};
  if(data)bar.append(action("Delete",async()=>{
   if(!await AppUI.ask(tr("Delete this reminder?")))return;
   await api("reminder_delete",{owner:data.note_id,id:data.id,revision:data.owner_revision,confirm:true});reminder?.finish();
  },"trash-can"));
  out.append(bar,host);host.addEventListener("reminder-saved",()=>{if(active)load().catch(e=>message(e.message));},{once:true});
  reminder=ReminderEditor.open(draftValue,async result=>{
   const {id,type,...value}=result;
   await api(data?"reminder_update":"reminder_create",{...(data?{owner:data.note_id,id:data.id,revision:data.owner_revision}:newFolder("reminder")),...value});
  },()=>{if(active)load().catch(e=>message(e.message));},{host});
 }
 async function open(row,day=""){
  const kind=section,request=++epoch;resetEditor();nav();current=row;renderList();
  const out=$("editor");
  if(kind==="note"){
   const data=row?(await api("note",{id:row.id})).record:null;
   if(!active||request!==epoch)return;current=data||null;
   LaptopNotes.open(out,data,{notice:message,changed:()=>dirty=true,notes:async()=>(await api("notes")).notes,
    back:async()=>{if(await canLeave())await load();},remove:async record=>{if(record&&await AppUI.ask("Delete this note permanently?")){await api("note_delete",{...identity(record),confirm:true});await load();}},
    save:async(record,value)=>{if(!active||request!==epoch)throw Error("Session ended");busy=true;try{await api(record?"note_update":"note_create",{...(record?identity(record):newFolder("note")),...value});dirty=false;await load();message("Saved.");}finally{busy=false;}}
   });
   return;
  }
  if(kind==="reminder"){await showReminder(row,day);return;}
  if(kind==="calendar"){await Planner.calendarPage(out);return;}
  if(!row){
   const initial={id:crypto.randomUUID(),revision:0,kind,title:"",...(kind==="task"?{view:"checklist",states:["todo","done"],schedule_mode:"items",items:[],reminders:[]}:{mode:"pert",members:[],edges:[]})};
   const members=kind==="project"?(await api("list")).records.filter(t=>["task","project"].includes(t.kind)):[];
   if(!active||request!==epoch)return;
   out.append(action("Back",async()=>{if(await canLeave())await load();},"arrow-left"));
   draft=Planner.draftEditor(out,initial,async value=>{const saved=await planner("save",value);if(active){await load();await open(saved);}},{projectTasks:members,day});
   return;
  }
  const projection=await planner("get",{id:row.id});
  if(!active||request!==epoch)return;current=projection.record;
  out.append(action("Back",async()=>{if(await canLeave())await load();},"arrow-left"));
  if(kind==="project"&&!Object.hasOwn(projection.record,"gert_model")){
   const form=E("form"),title=E("input"),save=E("button");title.value=current.title;title.setAttribute("aria-label",tr("Title"));title.oninput=()=>dirty=true;save.type="submit";AppIcons.set(save,"check","Save title");form.append(title,save);out.append(form);
   form.onsubmit=async e=>{e.preventDefault();try{await planner("save",{...projection.record,title:title.value});dirty=false;await load();}catch(e){message(e.message);}};
   PlannerProjectUI.gantt(out,projection.record,projection.tasks,null,t=>action(t.title,()=>navigateRecord(t.kind,t.id)));
   out.append(E("p",tr("Edit protected content on the phone"),"notes-muted"));return;
  }
  Planner.mount(out,row.id,{kind,full:true,active:()=>active&&request===epoch});
 }
 async function navigateRecord(kind,id){
  if(!await canLeave())return false;section=kind;await load();if(id)await open(rows.find(r=>r.id===id)||{id,kind});return true;
 }
 window.peaPlannerNavigate=async path=>{
  const u=new URL(path,location.origin);if(u.origin!==location.origin||!active)return false;
  const part=u.pathname.split("/")[2],id=u.searchParams.get("id");
  if(part==="reminders"&&id){
   if(!await canLeave())return false;section="reminder";await load();const row=rows.find(r=>r.id===id&&r.note_id===u.searchParams.get("owner"));if(row)await open(row);return !!row;
  }
  if(part==="edit")return navigateRecord("note",id);
  if(part==="tasks"||part==="projects")return navigateRecord(part==="tasks"?"task":"project",id);
  if(part==="calendar"){if(!await canLeave())return false;section="calendar";await load();return true;}
  return false;
 };
 document.addEventListener("click",e=>{const a=e.target.closest('a[href^="/planner/"]');if(!a)return;e.preventDefault();window.peaPlannerNavigate(a.getAttribute("href")).catch(x=>message(x.message));});
 document.addEventListener("keydown",e=>{if(active&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"&&!document.querySelector("dialog[open]")){e.preventDefault();$("editor").querySelector("form")?.requestSubmit();}});
 window.addEventListener("beforeunload",e=>{if(active&&pending()){e.preventDefault();e.returnValue="";}});
 window.addEventListener("pagehide",clear);
 $("claim").querySelector("button").disabled=true;
 post("/resume").then(async result=>{
  if(result.state==="connected")connected(result.remaining);
  else if(result.state==="pending"||result.state==="approved"){busy=true;await waitApproval(result.code);}
  else if(result.state==="unavailable")message("Start a connection on the phone.");
 }).catch(e=>message(e.message)).finally(()=>{busy=false;$("claim").querySelector("button").disabled=false;});
 $("view-settings").hidden=!active;
 ViewSettings.register(()=>({...(LaptopNotes.settings()||{title:$("section-title").textContent}),admitted:active}));
})();
