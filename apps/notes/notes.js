"use strict";
const $=id=>document.getElementById(id),view=document.body.dataset.view,params=new URLSearchParams(location.search);
const scope=params.get("scope")||"all";
const deletedHere=new Set(),erasedAudio=new Set();
let audioSync=null,recordingUpload=false;
const recordingIds=new WeakMap();
const deletionChannel=typeof BroadcastChannel==="function"?new BroadcastChannel("notes-deletion"):null;
let draftKey=null,attachments=new Map(),undoStack=[],redoStack=[],lastBody="[]",offline=false,draftStored=false,conflict=false,localWrite=Promise.resolve();
const plainBlocks=blocks=>blocks.map(b=>b.type==="table"?b.rows.flat().join(" "):[b.runs?.map(r=>r.text).join(""),b.text,b.content,b.alt,b.label,b.url,b.title,b.description].filter(Boolean).join(" ")).join("\n").trim();
const draftTitle=d=>d.title.trim()||plainBlocks(d.blocks).split("\n").find(x=>x.trim())?.trim().slice(0,100)||"Untitled";
let currentBlocks=[];
let state={folders:[]},offset=0,version=0,note=null,dirty=false,saving=null,timer,ready=false,leaving=false;
const status=t=>{const n=$("status");n.dataset.quiet=String(view==="edit"&&["NEW","SAVED","SAVING","UNSAVED"].includes(t));n.dataset.state=t;const label=t.replace(/\b(?:NEW|SAVED|SAVING|UNSAVED|OFFLINE|CONFLICT|DRAFT KEPT|RECOVERED DRAFT|RECORDING PERMANENTLY DELETED|RECORDING REMOVED LOCALLY|DELETION PENDING|RECOVERY STORAGE FULL|ADDING IMAGE|TEMPLATE SAVED|TEST REQUESTED)\b/g,s=>s[0]+s.slice(1).toLowerCase());n.textContent=label==="Saved"&&PeaLanguage.current()==="it"?"Salvata":tr(label);AppUI.report(n,n.dataset.quiet==="true"?"":label);};
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
const noteActionIcons={"Pin":"thumbtack","Unpin":"thumbtack","Delete permanently":"trash-can",DELETE:"trash-can",RENAME:"pen",RESTORE:"clock-rotate-left","Snooze 10 min":"clock",Done:"check"};
function button(text,fn){const b=el("button",tr(text));b.type="button";if(noteActionIcons[text])AppIcons.set(b,noteActionIcons[text],text,!["DELETE","RENAME"].includes(text));b.onclick=()=>Promise.resolve().then(fn).catch(e=>status(e.message));return b;}
async function api(name,body,signal){
 const opts={headers:{"X-Local-Notes":"1"},cache:"no-store",signal:name==="transcribe"?(signal||new AbortController().signal):AbortSignal.timeout(["save","backup","restore_backup"].includes(name)?90000:15000)};
 if(signal&&name!=="transcribe")opts.signal=AbortSignal.any([opts.signal,signal]);
 if(body!==undefined){opts.method="POST";opts.headers["Content-Type"]="application/json";opts.body=JSON.stringify(body);}
 let r;try{r=await fetch("/api/notes/"+name,opts);}catch(e){if(signal?.aborted)throw Error("Transcription cancelled");if(e.name==="TimeoutError")throw Error("Request timed out");offline=true;throw Error("Server unavailable");}
 const d=await r.json();if(!r.ok){const error=Error(d.error||"Request failed");error.http=r.status;throw error;}offline=false;return d;
}
function cleanAudio(value){return NotesLocal.clean(value,erasedAudio);}
function applyAudio(item,ack=null){
 const aid=item.asset;
 erasedAudio.add(aid);
 if(note?.id!==item.id)return;
 attachments.delete(aid);
 note=cleanAudio(note);
 const clean=blocks=>blocks.filter(b=>b.type!=="audio"||b.asset!==aid);
 currentBlocks=clean(currentBlocks);
 const scrub=stack=>stack.map(x=>JSON.stringify(clean(JSON.parse(x))));
 undoStack=scrub(undoStack);redoStack=scrub(redoStack);lastBody=JSON.stringify(clean(JSON.parse(lastBody)));
 if(ready){NoteBlocks.removeAudio(aid);updateCounts();}
 if(ack&&note.revision===ack.previous)note.revision=ack.revision;
}
async function syncAudio(){
 if(audioSync)return audioSync;
 audioSync=(async()=>{
  for(const item of await NotesLocal.markers())applyAudio(item);
  const known=await NotesLocal.noteMarkers();
  for(const id of known)deletedHere.add(id);
  const remote=await api("deleted_audio",{include_notes:true});
  const deleted=new Set(remote.deleted_notes||[]),removed=[...deleted].filter(id=>!known.includes(id));
  // An explicit server-side backup restore may restore a note (not erased audio).
  const restored=known.filter(id=>!deleted.has(id));
  if(restored.length){await NotesLocal.allowRestoredNotes(restored);for(const id of restored)deletedHere.delete(id);}
  if(removed.length)await NotesLocal.forgetNotes(removed);
  for(const id of deleted)deletedHere.add(id);
  if(note&&deletedHere.has(note.id)&&!leaving){
   ready=false;dirty=false;leaving=true;clearTimeout(timer);
   await localWrite.catch(()=>{});await NotesLocal.forgetNotes([note.id]);location.replace("/notes/");
  }
  for(const item of remote.deleted){
   if(!erasedAudio.has(item.asset)){await NotesLocal.remember(item);applyAudio(item);deletionChannel?.postMessage({audio:item});}
  }
  for(const item of await NotesLocal.markers()){
   if(!item.pending)continue;
   const ack=await api("delete_audio",{id:item.id,asset:item.asset});
   await NotesLocal.remember(item,false,ack);applyAudio(item,ack);
   deletionChannel?.postMessage({audio:item,ack});
  }
 })();
 try{return await audioSync;}finally{audioSync=null;}
}
async function deleteAudio(aid){
 if(!ready)return;
 const item={id:note.id,asset:aid};
 // Durable intent and scrubbing precede any network operation or UI removal.
 await NotesLocal.remember(item,true);applyAudio(item);
 deletionChannel?.postMessage({audio:item});
 if(dirty)await keepDraft();
 try{
  if(saving)await saving;
  await syncAudio();
  if((await NotesLocal.markers()).some(x=>x.asset===aid&&x.pending))await syncAudio();
  if((await NotesLocal.markers()).some(x=>x.asset===aid&&x.pending))throw Error("Deletion pending");
  status("RECORDING PERMANENTLY DELETED");
 }catch(e){status("RECORDING REMOVED LOCALLY · DELETION PENDING");}
}
async function loadState(){
 try{state=await api("state");await NotesLocal.put("cache","state",state).catch(()=>{});}
 catch(e){state=await NotesLocal.get("cache","state").catch(()=>null)||{folders:[],tags:[],active:0,pinned:0,unfiled:0};}
 collections();
}
async function cachedNote(id){
 if(deletedHere.has(id))throw Error("Note permanently deleted");
 try{const n=cleanAudio(await api("get",{id}));await NotesLocal.put("cache","note:"+id,n).catch(()=>{});return n;}
 catch(e){if(e.http)throw e;const n=await NotesLocal.get("cache","note:"+id);if(!n)throw Error("This note is not available offline");return n;}
}
async function sendDraft(d){
 if(deletedHere.has(d.id))throw Error("Note permanently deleted");
 d=cleanAudio(d);
 try{return await api("save",d);}catch(error){
  if(!error.http)throw error;
  let current;try{current=await api("get",{id:d.id});}catch{}
  if(current&&current.revision===d.revision+1&&current.title===d.title.trim()&&JSON.stringify(current.blocks)===JSON.stringify(d.blocks)&&(current.folder||"")===d.folder&&JSON.stringify([...current.tags].sort())===JSON.stringify([...new Set(d.tags)].sort()))return current;
  throw error;
 }
}
async function recoveries(sync=false){
 if(sync)try{await syncAudio();}catch{sync=false;}
 const drafts=await NotesLocal.all("drafts").catch(()=>[]);
 const out=$("recovery");if(!out)return;
 out.replaceChildren();
 for(const d of drafts){
  if(deletedHere.has(d.payload.id))continue;
  if(sync&&!offline&&Date.now()-d.savedAt>4000){
   try{const result=await sendDraft(d.payload);await NotesLocal.put("cache","note:"+result.id,result);const current=await NotesLocal.get("drafts",d.key);if(current?.savedAt===d.savedAt)await NotesLocal.remove("drafts",d.key);continue;}catch{}
  }
  const a=el("a","RECOVER · "+draftTitle(d.payload));a.href="/notes/edit/?id="+encodeURIComponent(d.payload.id)+"&draft="+encodeURIComponent(d.key);out.append(a);
 }
 const recordings=await NotesLocal.recordingEntries().catch(()=>[]);
 for(const r of recordings){
  if(!r.parts||deletedHere.has(r.note)||!r.note)continue;
  const a=el("a","RECOVER · Voice note");a.href="/notes/edit/?id="+encodeURIComponent(r.note)+"&recording=1";out.append(a);
 }
 out.hidden=!out.childElementCount;
}

function options(select,all=false,selected=""){
 select.replaceChildren();if(all){const x=el("option",tr("All folders"));x.value="*";select.append(x);}
 const empty=el("option",tr("Unfiled"));empty.value="";select.append(empty);
 for(const f of state.folders){const x=el("option",f.name);x.value=f.id;select.append(x);}
 if(selected&&selected!=="*"&&!Array.from(select.options).some(o=>o.value===selected)){const x=el("option",tr("Unavailable folder"));x.value=selected;select.append(x);}
 select.value=selected;if(select.selectedIndex<0)select.value=all?"*":"";
}
const stamp=t=>new Date(t).toLocaleString(PeaLanguage.locale(),{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
function highlight(parent,text){
 const words=($("search")?.value||"").trim().split(/\s+/).filter(Boolean).slice(0,24);
 if(!words.length){parent.textContent=text;return;}
 const lower=text.toLocaleLowerCase(),ranges=[];
 for(const w of words){const needle=w.toLocaleLowerCase();let i=0;while((i=lower.indexOf(needle,i))>=0){ranges.push([i,i+needle.length]);i+=needle.length;}}
 ranges.sort((a,b)=>a[0]-b[0]);const merged=[];for(const r of ranges){if(merged.length&&r[0]<=merged.at(-1)[1])merged.at(-1)[1]=Math.max(merged.at(-1)[1],r[1]);else merged.push(r);}
 let at=0;for(const [a,b] of merged){parent.append(document.createTextNode(text.slice(at,a)),el("mark",text.slice(a,b)));at=b;}parent.append(document.createTextNode(text.slice(at)));
}
function collection(label,count,href){
 const a=el("a",undefined,"notes-collection"),name=el("span",undefined,"notes-collection-name"),end=el("span",undefined,"notes-collection-end");
 a.href=href;const glyph=AppIcons.svg(label.startsWith("#")?"tag":"folder");glyph.classList.add("list-identity");name.append(glyph,el("span",label));const arrow=AppIcons.svg("chevron-right");arrow.classList.add("list-chevron");end.append(el("span",String(count)),arrow);a.append(name,end);return a;
}
function collections(){
 const out=$("note-scope");if(!out)return;
 const scopedFolder=params.has("folder")||params.has("tag");
 const current=view==="list"?(scopedFolder?"folders":"all"):view;
 for(const a of out.querySelectorAll("[data-note-view]")){
  if(a.dataset.noteView===current)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
 }
 const filters=$("note-filters");
 if(!filters)return;
 // Folder/tag views retain their scope and do not imply a global filter.
 filters.hidden=scopedFolder;
 for(const a of filters.querySelectorAll("[data-note-filter]")){
  const key=a.dataset.noteFilter,n={all:state.active,pinned:state.pinned,unfiled:state.unfiled}[key];
  if(key===scope&&!scopedFolder)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
  $("scope-"+key).textContent=Number.isInteger(n)?" "+n:"";
  a.setAttribute("aria-label",tr({all:"All notes",pinned:"Pinned notes",unfiled:"Unfiled notes"}[key])+(Number.isInteger(n)?", "+n:""));
 }
}
function actionMenu(label,buttons){
 const menu=AppUI.menu(label,buttons);menu.classList.add("row-menu");menu.lastChild.classList.add("row-menu-panel");return menu;
}
document.addEventListener("click",e=>{for(const d of document.querySelectorAll(".nav-menu[open],.row-menu[open]"))if(!d.contains(e.target))d.open=false;});
document.addEventListener("keydown",e=>{if(e.key==="Escape")for(const d of document.querySelectorAll(".nav-menu[open],.row-menu[open]"))d.open=false;});
document.addEventListener("toggle",e=>{const d=e.target;if(d.open&&d.matches(".nav-menu,.row-menu"))for(const other of document.querySelectorAll(".nav-menu[open],.row-menu[open]"))if(other!==d)other.open=false;},true);
function holdNote(item,link,menu){
 const summary=menu.querySelector("summary"),panel=menu.querySelector(".app-menu-panel");
 summary.hidden=true;summary.tabIndex=-1;
 let press=null,timer=0,suppress=0;
 const stop=()=>{clearTimeout(timer);press=null;};
 const open=(x,y)=>{
  if(!item.isConnected||document.querySelector("dialog[open]"))return;
  menu.open=true;
  const v=window.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,w=v?.width||innerWidth,h=v?.height||innerHeight;
  panel.style.maxWidth=Math.max(0,w-16)+"px";panel.style.maxHeight=Math.max(44,h-16)+"px";
  const r=panel.getBoundingClientRect(),up=top+h-y-8<r.height&&y-top>top+h-y;
  panel.style.left=Math.max(left+8,Math.min(x-r.width,left+w-r.width-8))+"px";
  panel.style.top=Math.max(top+8,Math.min(up?y-r.height:y,top+h-r.height-8))+"px";
  panel.querySelector("button")?.focus({preventScroll:true});
 };
 item.addEventListener("pointerdown",e=>{
  if(menu.contains(e.target))return;
  stop();if(!e.isPrimary||e.button!==0)return;
  suppress=0;press={x:e.clientX,y:e.clientY,id:e.pointerId};
  timer=setTimeout(()=>{if(press){const {x,y}=press;stop();suppress=performance.now()+1200;open(x,y);}},500);
 });
 item.addEventListener("pointermove",e=>{if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)stop();});
 for(const type of ["pointerup","pointercancel","pointerleave","lostpointercapture"])item.addEventListener(type,stop);
 item.addEventListener("touchstart",e=>{if(e.touches.length!==1)stop();},{passive:true});
 item.addEventListener("contextmenu",e=>{if(menu.contains(e.target))return;e.preventDefault();stop();suppress=performance.now()+1200;if(!menu.open)open(e.clientX,e.clientY);});
 item.addEventListener("keydown",e=>{if(!menu.contains(e.target)&&(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10")){e.preventDefault();const r=link.getBoundingClientRect();open(r.right,r.bottom);}});
 item.addEventListener("click",e=>{
  if(menu.contains(e.target))return;
  if(performance.now()<suppress){e.preventDefault();e.stopImmediatePropagation();suppress=0;return;}
  if(menu.open){e.preventDefault();e.stopImmediatePropagation();menu.open=false;return;}
  // Explicit tag links retain their filtering behavior.
  if(!e.target.closest("a,button,input"))link.click();
 },true);
}
document.addEventListener("scroll",e=>{for(const menu of document.querySelectorAll(".note-row>.row-menu[open]"))if(!menu.contains(e.target))menu.open=false;},true);
window.addEventListener("resize",()=>{for(const menu of document.querySelectorAll(".note-row>.row-menu[open]"))menu.open=false;});
function row(n){
 const item=el("article",undefined,"note-row app-list-row"),a=el("a",undefined,"app-list-title");highlight(a,n.display_title||n.title||"Untitled");a.href="/notes/edit/?id="+encodeURIComponent(n.id);item.dataset.id=n.id;
 a.onclick=()=>{try{sessionStorage.setItem("notes-reading-order",JSON.stringify([...$("note-list").querySelectorAll(".note-row")].map(x=>x.dataset.id)));sessionStorage.setItem("notes-return",location.pathname+location.search);}catch{}};
 const meta=el("div",undefined,"note-meta app-list-meta");meta.append(el("span",state.folders.find(f=>f.id===n.folder)?.name||tr("Unfiled")),el("span",stamp(n.updated)));
 item.append(a,meta);if(n.pinned){const pin=el("span",undefined,"note-meta pin");AppIcons.set(pin,"thumbtack","Pinned note");item.append(pin);}if(n.preview){const p=el("p");highlight(p,n.preview+(n.preview.length>=240?"…":""));item.append(p);}
 if(n.tags?.length){const p=el("div",undefined,"note-tags");for(const tag of n.tags){const a=el("a","#"+tag+" ");a.href="/notes/?tag="+encodeURIComponent(tag);p.append(a);}item.append(p);}
 const controls=actionMenu("Note actions",[button(n.pinned?"Unpin":"Pin",async()=>{await api("pin",{id:n.id,pinned:!n.pinned});await loadState();await list(true);}),button("Delete permanently",async()=>{
  if(!await AppUI.ask("Delete this note permanently?")||!item.isConnected)return;
  await api("delete",{id:n.id});item.remove();await forgetDeleted(n.id);await loadState();await list(true);
 })]);controls.lastChild.lastChild.classList.add("danger-action");
 item.append(controls);holdNote(item,a,controls);return item;
}
async function forgetDeleted(id,notify=true){
 deletedHere.add(id);
 if(notify)deletionChannel?.postMessage({id});
 await NotesLocal.forgetNotes([id]);
}
if(deletionChannel)deletionChannel.onmessage=async e=>{
 if(e.data?.audio){const item=e.data.audio;await NotesLocal.remember(item,false,e.data.ack||null);applyAudio(item,e.data.ack);if(dirty)await keepDraft().catch(()=>{});return;}
 const id=e.data?.id;if(!id)return;
 deletedHere.add(id);
 if(note?.id===id){ready=false;dirty=false;leaving=true;clearTimeout(timer);await localWrite.catch(()=>{});await forgetDeleted(id,false);location.replace("/notes/");}
 else{await forgetDeleted(id,false);if(view==="list"||view==="search"){await loadState();await list(true);}}
};
async function list(reset=true){
 const v=++version,query={q:$("search")?.value||"",sort:$("sort").value,offset:reset?0:offset,limit:40};
 if(params.has("folder"))query.folder=params.get("folder");else if(scope==="unfiled")query.folder="";
 if(scope==="pinned")query.pinned=true;if(params.has("tag"))query.tag=params.get("tag");
 let d;const key="list:"+JSON.stringify(query);
 try{d=await api("list",query);await NotesLocal.put("cache",key,d).catch(()=>{});}catch(e){d=await NotesLocal.get("cache",key).catch(()=>null);if(!d)d={notes:[],total:0};}
 if(v!==version)return;
 if(reset){$("note-list").replaceChildren();offset=0;collections();}
 $("note-list").append(...d.notes.map(row));offset+=d.notes.length;$("more").hidden=offset>=d.total;status(offline?"OFFLINE · "+d.total:String(d.total));
 if(!d.total)$("note-list").append(el("p",tr(offline?"No cached notes in this view.":"No notes."),"notes-muted"));
}
function snapshot(){
 const blocks=structuredClone(currentBlocks.filter(b=>b.type!=="audio"||!erasedAudio.has(b.asset))),refs=new Set(blocks.filter(b=>["image","audio"].includes(b.type)&&b.asset).map(b=>b.asset));
 return {id:note.id,revision:note.revision,title:$("title").value,blocks,folder:$("folder").value,tags:[...new Set($("tags").value.split(",").map(s=>s.trim()).filter(Boolean))],assets:[...attachments.values()].filter(a=>refs.has(a.id))};
}
function updateCounts(){
 const text=plainBlocks(currentBlocks);$("counts").textContent=(text?text.split(/\s+/).length:0)+" words · "+[...text].length+" characters";
}
function keepDraft(){
 if(!ready||!dirty)return Promise.resolve();
 const d={key:draftKey,savedAt:Date.now(),payload:snapshot(),pinned:note.pinned||0};
 draftStored=false;
 localWrite=localWrite.catch(()=>{}).then(()=>NotesLocal.put("drafts",draftKey,d)).then(()=>{draftStored=true;}).catch(e=>{draftStored=false;status("RECOVERY STORAGE FULL");throw e;});
 return localWrite;
}
function changed(){
 if(!ready)return;
 const value=JSON.stringify(currentBlocks);if(value!==lastBody){undoStack.push(lastBody);if(undoStack.length>100)undoStack.shift();redoStack=[];lastBody=value;}
 dirty=true;
 if(!params.has("id")){params.set("id",note.id);history.replaceState(null,"","/notes/edit/?"+params);}
 updateCounts();status("UNSAVED");clearTimeout(timer);keepDraft().catch(()=>{});
 timer=setTimeout(()=>save().catch(()=>{}),750);
}
function undoRedo(redo=false){
 const from=redo?redoStack:undoStack,to=redo?undoStack:redoStack;if(!from.length)return;
 to.push(JSON.stringify(currentBlocks));lastBody=from.pop();currentBlocks=cleanAudio({blocks:JSON.parse(lastBody)}).blocks;NoteBlocks.load(currentBlocks);changed();
}
function fileData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",",2)[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(file);});}
async function addImages(files){
 if(!ready)return;
 status("ADDING IMAGE");let size=[...snapshot().assets].filter(a=>a.mime!=="audio/webm").reduce((n,a)=>n+a.data.length*3/4,0);
 const staged=[];
 for(const file of files){
  if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type))throw Error("Use PNG, JPEG, WebP or GIF images");
  if(file.size>8*1024*1024||size+file.size>24*1024*1024)throw Error("Attachment limit: 8 MiB each, 24 MiB per note");
  const id=crypto.randomUUID();staged.push({id,mime:file.type,data:await fileData(file)});size+=file.size;
 }
 for(const a of staged)attachments.set(a.id,a);
 for(const a of staged)NoteBlocks.insertMedia({type:"image",asset:a.id,alt:"Image",size:"full"});
 await keepDraft();
}
function setFields(n){
 n=cleanAudio(n);note=n;attachments=new Map((n.assets||[]).map(a=>[a.id,a]));$("title").value=n.title||"";
 currentBlocks=structuredClone(n.blocks);lastBody=JSON.stringify(currentBlocks);undoStack=[];redoStack=[];
 options($("folder"),false,n.folder||"");$("tags").value=(n.tags||[]).join(", ");updateCounts();
 NoteBlocks.load(currentBlocks);AppIcons.set($("pin"),"thumbtack",n.pinned?"Unpin":"Pin",true);$("pin").setAttribute("aria-pressed",String(!!n.pinned));
}
async function save(){
 if(recordingUpload)return false;
 clearTimeout(timer);
 try{await syncAudio();}catch(e){if(ready&&dirty){await keepDraft().catch(()=>{});$("draft-actions").hidden=false;status(offline?"OFFLINE · DRAFT KEPT":e.message);}return false;}
 if(recordingUpload||!ready||deletedHere.has(note.id)||conflict)return false;
 if(saving){await saving;if(dirty&&!conflict&&!offline)return save();return !dirty;}
 if(!dirty&&note.revision>0)return true;
 if(!dirty&&!$("title").value.trim()&&!currentBlocks.length)return true;
 const d=snapshot();dirty=false;status("SAVING");
 saving=(async()=>{
  try{
   const result=await sendDraft(d);
   if(deletedHere.has(d.id))return false;
   note=cleanAudio(result);for(const a of note.assets||[])attachments.set(a.id,a);
   await NotesLocal.put("cache","note:"+note.id,note).catch(()=>{});
   if(!params.has("id")){params.set("id",note.id);history.replaceState(null,"","/notes/edit/?"+params);}
   await localWrite.catch(()=>{});
   if(dirty)await keepDraft().catch(()=>{});else await NotesLocal.remove("drafts",draftKey).catch(()=>{});
   $("draft-actions").hidden=true;status(dirty?"UNSAVED":"SAVED");
   return true;
  }catch(e){
   dirty=true;conflict=Boolean(e.http===409||/changed in another view/i.test(e.message));await keepDraft().catch(()=>{});
   $("draft-actions").hidden=false;status(conflict?"CONFLICT · DRAFT KEPT":offline?"OFFLINE · DRAFT KEPT":e.message);return false;
  }finally{saving=null;}
 })();
 const ok=await saving;
 if(ok&&dirty)return save();return ok;
}
async function requireSaved(){
 if(!(await save())||dirty||!note.revision)throw Error("Save or resolve the draft first");
}
async function copyDraft(){
 await syncAudio();
 if(!ready||deletedHere.has(note.id))return;
 const d=snapshot();
 d.id=crypto.randomUUID();d.revision=0;for(const b of d.blocks)if(b.type==="reminder"){b.id=crypto.randomUUID();b.enabled=false;}d.title=(d.title||draftTitle(d))+" (copy)";
 d.assets=d.assets.map(a=>({...a}));for(const a of d.assets){const old=a.id;if(a.mime==="audio/webm")a.source_asset=old;a.id=crypto.randomUUID();for(const b of d.blocks)if(b.asset===old)b.asset=a.id;}
 const result=await api("save",d);await NotesLocal.remove("drafts",draftKey);dirty=false;leaving=true;location.href="/notes/edit/?id="+result.id;
}
async function templates(){
 const out=$("templates");if(!out)return;
 let d;try{d=await api("templates",{});await NotesLocal.put("cache","templates",d).catch(()=>{});}catch{d=await NotesLocal.get("cache","templates").catch(()=>null)||{templates:[]};}
 out.replaceChildren();
 if(!d.templates.length){out.append(el("p",tr("No templates."),"notes-muted"));return;}
 for(const t of d.templates){
  const row=el("div",undefined,"collection-row"),use=el("button",t.name,"template-use");
  use.type="button";use.onclick=async()=>{
   if(!ready||((currentBlocks.length||$("title").value)&&!(await AppUI.ask("Replace the editor text with this template?"))))return;
   $("title").value=t.title;currentBlocks=structuredClone(t.blocks);for(const b of currentBlocks)if(b.type==="reminder"){b.id=crypto.randomUUID();b.enabled=false;}NoteBlocks.load(currentBlocks);changed();$("page-menu").close();
  };
  const remove=button("DELETE",async()=>{if((await AppUI.ask("Delete template?"))){await api("template",{id:t.id,remove:true});await templates();}});
  remove.setAttribute("aria-label","Delete template "+t.name);
  row.append(use,remove);out.append(row);
 }
}
async function revisionList(){
 await requireSaved();const out=$("revisions");out.hidden=!out.hidden;if(out.hidden)return;
 const d=await api("history",{id:note.id});out.replaceChildren();if(!d.revisions.length)out.append(el("p",tr("No previous versions."),"notes-muted"));
 for(const r of d.revisions){
  const row=el("div",undefined,"folder-row");row.append(el("strong","Version "+r.revision+" · "+stamp(r.updated)),el("p",r.preview,"notes-muted"));
  row.append(button("RESTORE",async()=>{if(!(await AppUI.ask("Restore this version? The current version will be kept in history.")))return;await requireSaved();setFields(await api("revision",{id:note.id,revision:r.revision,current:note.revision,restore:true}));await NotesLocal.put("cache","note:"+note.id,note);status("RESTORED");out.hidden=true;}));out.append(row);
 }
}
function neighbors(){
 const out=$("note-neighbors");out.replaceChildren();let order=[];
 try{order=JSON.parse(sessionStorage.getItem("notes-reading-order")||"[]");}catch{}
 const idx=order.indexOf(note.id);if(idx<0)return;
 for(const [label,id] of [["← PREVIOUS",order[idx-1]],["NEXT →",order[idx+1]]])if(id){const a=el("a",label,"notes-button");a.href="/notes/edit/?id="+id;out.append(a);}

}
async function pageRelations(){
 if(!note?.revision)return;
 const out=$("page-relations"),r=await api("relations",{id:note.id});out.replaceChildren();
 for(const [label,items] of [["Parent pages",r.parents],["Subpages",r.children],["Backlinks",r.backlinks]]){
  if(!items.length)continue;
  out.append(el("h3",label));for(const item of items){const a=el("a",item.title||"Untitled");a.href="/notes/edit/?id="+encodeURIComponent(item.id);out.append(a);}
 }
 out.hidden=!out.childElementCount;
}
async function createChild(row){
 const title=await AppUI.ask("Subpage title","");if(title===null)return;
 const id=crypto.randomUUID(),child=await api("save",{id,revision:0,title:title.trim(),blocks:[],folder:$("folder").value,tags:[],assets:[]});
 NoteBlocks.child(child.id,child.display_title,row);
 await requireSaved();await pageRelations();
}
async function editor(){
 const id=params.get("id"),recovery=params.get("draft");
 if(id&&deletedHere.has(id)){location.replace("/notes/");return;}
 let saved=recovery?await NotesLocal.get("drafts",recovery).catch(()=>null):null;
 if(!saved&&id){const all=await NotesLocal.all("drafts").catch(()=>[]);saved=all.filter(x=>x.payload.id===id).sort((a,b)=>b.savedAt-a.savedAt)[0];}
 if(saved&&deletedHere.has(saved.payload.id)){location.replace("/notes/");return;}
 if(saved){draftKey=saved.key;note={...saved.payload,pinned:saved.pinned||0};dirty=true;draftStored=true;}
 else{note=id?await cachedNote(id):{id:crypto.randomUUID(),revision:0,title:"",blocks:[],folder:params.get("folder")||"",pinned:0,tags:[],assets:[]};draftKey=note.id+":"+crypto.randomUUID();}
 NoteBlocks.init($("blocks"),{
  update:blocks=>{currentBlocks=blocks;changed();},
  asset:id=>attachments.get(id),images:files=>addImages(files).catch(e=>status(e.message)),
  file:()=>$("image-file").click(),
  recordingOptions:()=>({noteId:note.id,prepare:async()=>{if(!note.revision){dirty=true;await keepDraft();await requireSaved();}},hasAsset:async id=>{if(attachments.has(id))return true;const n=await api("get",{id:note.id}).catch(()=>null);return !!n?.assets?.some(a=>a.id===id);}}),
  audio:async(blob,duration,row,insert,transcript,plan,recordingId)=>{
   if(!ready||!row.isConnected)throw Error("Note is no longer open");
   if(typeof window.PeaNative?.setNotesAwake==="function"){
    // Freeze ordinary autosave, then atomically save metadata and the
    // disk-backed recording. The editor remains unchanged on failure.
    recordingUpload=true;clearTimeout(timer);
    if(saving)await saving;
    const id=recordingId||recordingIds.get(blob)||crypto.randomUUID();recordingIds.set(blob,id);
    try{
     if(!ready||!row.isConnected||deletedHere.has(note.id))throw Error("Note is no longer open");
     const d=snapshot();d.blocks=plan({type:"audio",asset:id,label:"Voice note",duration},transcript);
     const meta=new TextEncoder().encode(JSON.stringify({note:d,asset:id}));
     const head=new Uint8Array(4);new DataView(head.buffer).setUint32(0,meta.length,true);
     window.PeaNative.setNotesAwake("recording",true);
     let result;
     try{
      const response=await fetch("/api/notes/audio_save",{method:"POST",cache:"no-store",headers:{"X-Local-Notes":"1","Content-Type":"application/octet-stream"},body:new Blob([head,meta,blob],{type:"application/octet-stream"})});
      result=await response.json();if(!response.ok)throw Error(result.error||"Could not save recording");
     }catch(e){
      // A lost response must not duplicate a successfully committed recording.
      const current=await api("get",{id:d.id}).catch(()=>null);
      if(!current?.blocks.some(b=>b.type==="audio"&&b.asset===id))throw e;
      result=current;
     }
     if(!ready||deletedHere.has(result.id))return;
     setFields(result);dirty=false;conflict=false;status("SAVED");
     if(!params.has("id")){params.set("id",note.id);history.replaceState(null,"","/notes/edit/?"+params);}
     await localWrite.catch(()=>{});await NotesLocal.put("cache","note:"+note.id,note).catch(()=>{});await NotesLocal.remove("drafts",draftKey).catch(()=>{});
     $("draft-actions").hidden=true;
     return;
    }finally{recordingUpload=false;window.PeaNative.setNotesAwake("recording",false);if(dirty)timer=setTimeout(()=>save().catch(()=>{}),750);}
   }
   const items=snapshot().assets,size=items.reduce((n,a)=>n+(a.data?.length||0)*3/4,0);
   if(!blob.size||blob.size>8*1024*1024||size+blob.size>24*1024*1024||items.length>=40)throw Error("Attachment limit: 8 MiB each, 24 MiB per note, 40 attachments");
   const id=crypto.randomUUID(),data=await fileData(blob);
   if(!ready||!row.isConnected)throw Error("Note changed during recording");
   attachments.set(id,{id,mime:"audio/webm",data});
   insert({type:"audio",asset:id,label:"Voice note",duration});
   await keepDraft().catch(()=>{});
  },
  deleteAudio:asset=>deleteAudio(asset).catch(e=>status(e.message)),
  transcribe:async(asset,row,signal)=>{
   await requireSaved();
   if(!ready||!row.isConnected)throw Error("Voice note is no longer open");
   signal?.throwIfAborted();
   const result=await api("transcribe",{id:note.id,asset},signal);
   signal?.throwIfAborted();
   if(!ready||!row.isConnected||erasedAudio.has(asset))throw Error("Voice note changed during transcription");
   return result.text;
  },
  child:row=>createChild(row).catch(e=>status(e.message))
 });
 setFields(note);ready=true;
 const pageMenu=$("page-menu");
 $("page-actions").onclick=()=>{if(!pageMenu.open)pageMenu.showModal();pageRelations().catch(()=>{});};
 $("close-page-menu").onclick=()=>pageMenu.close();
 pageMenu.addEventListener("click",e=>{if(e.target===pageMenu)pageMenu.close();});
 for(const id of ["undo","redo","image","paste-image","link","focus"])$(id).addEventListener("click",()=>pageMenu.close());
 pageRelations().catch(()=>{});
try{const back=sessionStorage.getItem("notes-return");if(back&&back.startsWith("/notes/")&&!back.startsWith("//"))$("back").href=back;}catch{}
 status((await NotesLocal.markers()).some(x=>x.id===note.id&&x.pending)?"RECORDING REMOVED LOCALLY · DELETION PENDING":saved?"RECOVERED DRAFT":offline?"OFFLINE":note.revision?"SAVED":"NEW");if(saved){$("draft-actions").hidden=false;setTimeout(()=>save().catch(()=>{}),0);}
 for(const k of ["title","folder","tags"])$(k).addEventListener("input",changed);
 $("editor").onsubmit=e=>e.preventDefault();
 $("focus").onclick=()=>{const on=document.body.classList.toggle("notes-focus");$("focus").setAttribute("aria-pressed",String(on));AppIcons.set($("focus"),on?"compress":"expand",on?"Exit focus":"Focus mode",true);};
 $("undo").onclick=()=>undoRedo(false);$("redo").onclick=()=>undoRedo(true);
 $("image").onclick=()=>$("image-file").click();
 $("paste-image").onclick=async()=>{try{
  if(!navigator.clipboard?.read)throw Error("Clipboard image access unavailable; use + IMG");
  const files=[];for(const item of await navigator.clipboard.read()){const mime=item.types.find(t=>["image/png","image/jpeg","image/webp","image/gif"].includes(t));if(mime)files.push(await item.getType(mime));}
  if(!files.length)throw Error("No image on clipboard");await addImages(files);
 }catch(e){status(e.message||"Clipboard access denied");}};
$("image-file").onchange=async e=>{try{await addImages([...e.target.files]);}catch(err){status(err.message);}finally{e.target.value="";}};
 $("link").onclick=async()=>{try{
  const q=await AppUI.ask("Find a note to link","",{inputMode:"search"});if(!q?.trim())return;
  const r=await api("list",{q:q.trim(),limit:20});
  if(!r.notes.length)throw Error("No matching notes");
  const chosen=r.notes.length===1?r.notes[0].id:await AppUI.choose(tr("Find a note to link"),r.notes.map(n=>({value:n.id,label:n.display_title})));const n=r.notes.find(n=>n.id===chosen);
  if(n)NoteBlocks.insertMedia({type:"link",id:n.id,text:n.display_title});
 }catch(e){status(e.message);}};
 $("retry").onclick=()=>{conflict=false;save().catch(()=>{});};$("copy-draft").onclick=()=>copyDraft().catch(e=>status(e.message));
 $("pin").onclick=async()=>{try{await requireSaved();note=await api("pin",{id:note.id,pinned:!note.pinned});AppIcons.set($("pin"),"thumbtack",note.pinned?"Unpin":"Pin",true);$("pin").setAttribute("aria-pressed",String(!!note.pinned));}catch(e){status(e.message);}};
 $("duplicate").onclick=async()=>{try{await requireSaved();const n=await api("duplicate",{id:note.id,newid:crypto.randomUUID()});location.href="/notes/edit/?id="+n.id;}catch(e){status(e.message);}};
 $("history").onclick=()=>revisionList().catch(e=>status(e.message));
 $("save-template").onclick=async()=>{const name=await AppUI.ask("Template name","");if(name?.trim())try{await api("template",{name,title:$("title").value,blocks:structuredClone(currentBlocks)});await templates();status("TEMPLATE SAVED");}catch(e){status(e.message);}};
 $("delete").onclick=async()=>{
  const id=note.id;ready=false;clearTimeout(timer);
  try{
   if(saving)await saving;
   await api("delete",{id});
   dirty=false;leaving=true;
   await localWrite.catch(()=>{});await forgetDeleted(id);
   location.replace("/notes/");
  }catch(e){ready=true;status(e.message);}
 };
 window.addEventListener("beforeunload",e=>{if((typeof NotesAudio!=="undefined"&&NotesAudio.busy())||!leaving&&(dirty||saving)&&!draftStored){e.preventDefault();e.returnValue="";}});
 document.addEventListener("click",async e=>{const a=e.target.closest("a");if(!a||a.target==="_blank"||a.origin!==location.origin||!(dirty||saving)||leaving)return;e.preventDefault();try{if(dirty)await keepDraft();await save();if(dirty&&!draftStored)throw Error("Draft not safely stored");leaving=true;location.href=a.href;}catch(err){status(err.message);}});
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&dirty){keepDraft().catch(()=>{});save().catch(()=>{});}});
 window.addEventListener("online",()=>{syncAudio().then(()=>{if(dirty&&!conflict)return save();}).catch(()=>{});});
 setInterval(()=>{if(!document.hidden)syncAudio().then(()=>{if(dirty&&!saving&&!conflict)return save();}).catch(()=>{});},15000);
 neighbors();templates().catch(()=>{});
 if(!id&&!saved&&params.get("new")==="reminder"){
  $("back").href="/notes/reminders/";
  const draft={type:"reminder",id:crypto.randomUUID(),title:"",description:"",due:Math.ceil(Date.now()/60000)*60+300,repeat:"once",minutes:60,enabled:true};
  ReminderEditor.open(draft,result=>{
   params.delete("new");currentBlocks=[result];NoteBlocks.load(currentBlocks);changed();
  },()=>{if(!dirty&&!note.revision)location.replace("/notes/reminders/");});
 }else if(params.get("recording")==="1"){params.delete("recording");history.replaceState(null,"","/notes/edit/?"+params);NoteBlocks.recoverAudio();}
 else if(!id&&!saved)NoteBlocks.focus();
}
async function settings(){
 await loadState();
 if(typeof window.PeaNative?.setNotesAwake==="function")$("recording-settings").hidden=true;
 else for(const [key,fallback,max] of [["notes-record-seconds",600,86400],["notes-record-mib",8,8]]){
  const field=$(key);field.value=AppUI.number(key,fallback,1,max);
  field.onchange=()=>{const value=field.valueAsNumber;if(!field.checkValidity()||!Number.isInteger(value)){field.value=AppUI.number(key,fallback,1,max);status("Enter a whole number between 1 and "+max+".");return;}try{localStorage.setItem(key,String(value));status("");}catch{status("Unable to save setting.");}};
 }
 dataActions();
 $("font-size").value=document.body.dataset.noteFont||"normal";
 $("font-size").onchange=()=>{document.body.dataset.noteFont=$("font-size").value;try{localStorage.setItem("notes-font",$("font-size").value);}catch{}};
}
function dataActions(){
 if(!$("backup"))return;
 const report=t=>{const out=$("data-status");out.textContent=tr(t);out.hidden=!t;};
 let working=false;const busy=value=>{working=value;$("backup").disabled=$("restore-backup").disabled=value;};
 $("restore-backup").onclick=()=>$("restore-file").click();
 $("restore-file").onchange=async e=>{const f=e.target.files[0];if(!f||working)return;busy(true);try{
  if((await NotesLocal.all("drafts")).length||(await NotesLocal.recordingEntries()).some(x=>x.parts))throw Error("Resolve recovery drafts and unsaved recordings before restoring");
  if(!await AppUI.ask("Restore replaces Notes and, if included, Points and saved measurements. Export your current backup first.",null,{title:"Restore backup",confirmLabel:"Restore"}))return;
  busy(true);report("Restoring…");const result=await LocalBackup.restore("Notes",f);
  await NotesLocal.clear("cache");await syncAudio();await loadState();
  report(result.notes+" "+tr("notes restored"));
 }catch(err){report(err.message);}finally{busy(false);e.target.value="";}};
 $("backup").onclick=async()=>{if(working)return;try{busy(true);report("Preparing backup…");const saved=await LocalBackup.save("Notes");report(saved?(window.PeaNative?.beginExport?"Backup exported.":"Backup download started."):"Export cancelled.");}catch(e){report(e.message);}finally{busy(false);}};
}
let reminderTestPending=false;
async function reminderView(){
 const out=$("reminder-list"),data=await api("reminders",{}),now=Math.floor(Date.now()/1000);
 out.replaceChildren();const groups={"Overdue":[],"Upcoming":[],"Completed / sent":[],"Disabled":[]};
 for(const r of data.reminders){const due=r.snooze||r.next_due;groups[!r.enabled?"Disabled":due==null?"Completed / sent":due<=now?"Overdue":"Upcoming"].push(r);}
 for(const [label,rows] of Object.entries(groups)){
  if(!rows.length)continue;out.append(el("h2",label));
  for(const r of rows){
   const card=el("article",undefined,"note-row reminder-row"),link=el("a",r.title||r.note_title);link.href="/notes/edit/?id="+r.note_id;card.append(link);
   const due=r.snooze||r.next_due,details=due!=null?stamp(due*1000)+(r.snooze?" · Snoozed":""):r.last_sent?"Sent "+stamp(r.last_sent*1000):"Not scheduled";
   card.append(el("div",details+" · "+r.note_title,"notes-muted"));
   if(r.enabled)card.append(actionMenu("Reminder actions",[button("Snooze 10 min",async()=>{await api("reminder_control",{note_id:r.note_id,id:r.id,operation:"snooze"});await reminderView();}),button("Done",async()=>{await api("reminder_control",{note_id:r.note_id,id:r.id,operation:"complete",occurrence:due});await reminderView();})]));
   out.append(card);
  }
 }
 if(!data.reminders.length)out.append(el("p",tr("No reminders. Add a Reminder block to a note."),"notes-muted"));
 status(String(data.reminders.length));
 const testNotification=()=>api("reminder_test",{}).then(()=>status("TEST REQUESTED")).catch(e=>status(e.message));
 const native=window.PeaNative;
 function capabilities(){if(!native)return;const ready=native.notificationsReady(),exact=native.exactAlarmsReady();$("notification-permissions").hidden=ready&&exact;$("notification-status").textContent=!ready?"Notifications disabled. Enable them to receive reminders.":"Precise alarms disabled. Android may delay reminders.";$("enable-notifications").hidden=$("notification-settings").hidden=ready;$("precise-alarms").hidden=exact;if(ready&&reminderTestPending){reminderTestPending=false;testNotification();}}
 window.peaReminderCapabilities=capabilities;
 if(native){$("enable-notifications").onclick=()=>native.requestNotifications();$("notification-settings").onclick=()=>native.notificationSettings();$("precise-alarms").onclick=()=>native.requestExactAlarms();capabilities();}
 window.peaNotificationPermission=ok=>{if(!ok){reminderTestPending=false;status("Notifications disabled");}capabilities();};
 $("test-notification").onclick=()=>{if(native&&!native.notificationsReady()){reminderTestPending=true;native.requestNotifications();return;}testNotification();};
}
async function folderView(){
 await loadState();
 const out=$("folder-links"),tags=$("tag-links");out.replaceChildren();if(!state.folders.length)out.append(el("p",tr("No folders."),"notes-muted"));
 for(const f of state.folders){
  const row=el("div",undefined,"collection-row"),link=collection(f.name,f.count,"/notes/?folder="+encodeURIComponent(f.id));
  const menu=actionMenu("Folder actions",[button("RENAME",async()=>{const name=await AppUI.ask("Folder name",f.name,{title:"Rename folder",maxLength:100,confirmLabel:"Save"});if(name?.trim()){await api("folder",{operation:"rename",id:f.id,name});await folderView();}}),button("DELETE",async()=>{if(await AppUI.ask("Its notes will become unfiled.",null,{title:"Delete folder",confirmLabel:"Delete"})){await api("folder",{operation:"delete",id:f.id});await folderView();}})]);
  row.append(link,menu);out.append(row);
 }
 $("add-folder").onclick=async()=>{const name=await AppUI.ask("Folder name","",{title:"New folder",maxLength:100,confirmLabel:"Save"});if(name?.trim())try{await api("folder",{operation:"add",name});await folderView();}catch(e){status(e.message);}};
 tags.replaceChildren();if(state.tags?.length){tags.append(el("h2",tr("Tags")));for(const t of state.tags)tags.append(collection("#"+t.name,t.count,"/notes/?tag="+encodeURIComponent(t.name)));}
 status(offline?"OFFLINE":"");
}
(async()=>{try{
 try{document.body.dataset.noteFont=localStorage.getItem("notes-font")||"normal";}catch{}
 collections();
 try{await syncAudio();}catch(e){if(!offline)throw e;}
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncAudio().catch(()=>{});});
 window.addEventListener("online",()=>syncAudio().catch(()=>{}));
 const paths={list:"/notes/",search:"/notes/search/",folders:"/notes/folders/",reminders:"/notes/reminders/",edit:"/notes/",settings:"/notes/settings/"};
 for(const a of document.querySelectorAll(".notes-nav a")){a.removeAttribute("aria-current");if(a.getAttribute("href")===paths[view])a.setAttribute("aria-current","page");}
 if(view==="list"||view==="search"){
  await loadState();if(params.has("folder")){document.querySelector("h1").textContent=state.folders.find(f=>f.id===params.get("folder"))?.name||"Folder";$("new-note").href="/notes/edit/?folder="+encodeURIComponent(params.get("folder"));}
  else if(params.has("tag"))document.querySelector("h1").textContent="#"+params.get("tag");
  else if(scope==="pinned")document.querySelector("h1").textContent=tr("Pinned");
  else if(scope==="unfiled")document.querySelector("h1").textContent=tr("Unfiled");
  if($("search")){$("search").value=params.get("q")||"";let debounce;$("search").oninput=()=>{clearTimeout(debounce);debounce=setTimeout(()=>list(true).catch(e=>status(e.message)),200);};}
  const sort=$("sort"),sortButton=$("note-sort");
  const sortLabel=()=>sortButton.setAttribute("aria-label",tr("Sort notes")+": "+tr(sort.selectedOptions[0]?.textContent||""));
  sort.onchange=()=>{sortLabel();list(true).catch(e=>status(e.message));};sortLabel();
  let sorting=false;
  sortButton.onclick=async()=>{
   if(sorting)return;sorting=true;
   try{
    const value=await AppUI.choose(tr("Sort notes"),[...sort.options].map(o=>({value:o.value,label:tr(o.textContent)})),sort.value);
    if(value!==null&&value!==sort.value&&[...sort.options].some(o=>o.value===value)){
     sort.value=value;sort.dispatchEvent(new Event("change",{bubbles:true}));
    }
   }finally{sorting=false;sortButton.focus({preventScroll:true});}
  };
$("more").onclick=()=>list(false).catch(e=>status(e.message));
  await list();await recoveries(true);await loadState();await list();
  const sync=async()=>{await loadState();if(!offline){await recoveries(true);await loadState();await list();}};
  window.addEventListener("online",()=>sync().catch(()=>{}));setInterval(()=>{if(!document.hidden&&offline)sync().catch(()=>{});},20000);
 }else if(view==="edit"){await loadState();await editor();}else if(view==="folders")await folderView();else if(view==="reminders"){await loadState();await reminderView();setInterval(()=>{if(!document.hidden&&!document.querySelector(".row-menu[open]"))reminderView().catch(e=>status(e.message));},30000);}else await settings();
}catch(e){status(e.message);}})();
