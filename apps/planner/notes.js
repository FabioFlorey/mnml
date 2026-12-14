"use strict";
const $=id=>document.getElementById(id),view=document.body.dataset.view,params=new URLSearchParams(location.search);
const listRoute=location.pathname+location.search;
const noteListView=view==="list"||view==="search";
const listPosition=noteListView?AppUI.position.get(listRoute):null;
let listRestoring=!!listPosition,listInitialized=false;
function noteRows(){return $("note-list")?.querySelectorAll(".note-row")||[];}
function rememberList(){
 if(!noteListView||!listInitialized||listRestoring)return;
 AppUI.position.put(listRoute,AppUI.position.capture(noteRows(),{q:$("search")?.value??params.get("q")??"",sort:$("sort").value,count:offset}));
}
if(noteListView)window.addEventListener("pagehide",rememberList);
// Native history and manual anchor restoration must not compete.
if(noteListView&&"scrollRestoration" in history)history.scrollRestoration="manual";
async function revealNoteList(){
 const list=$("note-list");
 // Resolve the actual font faces used by the initial rows before presenting
 // them. Visibility preserves layout so anchor restoration works offscreen.
 if(document.fonts)await document.fonts.ready;
 if(listPosition&&listInitialized)await AppUI.position.restore(listPosition,noteRows);
 list?.removeAttribute("data-initializing");
 document.body.dataset.notesReady="true";
 window.PeaNative?.plannerListReady?.(location.href);
}

const scope=params.get("scope")||"all";
const deletedHere=new Set(),erasedAudio=new Set();
let audioSync=null,recordingUpload=false;
const recordingIds=new WeakMap();
const deletionChannel=typeof BroadcastChannel==="function"?new BroadcastChannel("notes-deletion"):null;
let attachments=new Map(),persistedAssets=new Set(),editHistory=view==="edit"?NotesHistory.create():null,offline=false,conflict=false;
const columnItems=column=>column.length&&column[0].type?column:[{type:"text",runs:column}];
/** Enumerate structural and attached blocks for drafts, saves and conflict copies. */
const walkBlocks=blocks=>blocks.flatMap(/** Keep grouped photos reachable during ID substitution. */ b=>b.type==="photos"?[b,...b.images]:b.columns?[b,...walkBlocks(b.columns.flatMap(columnItems))]:[b]);
/** Flatten text and group descriptions for local note titles and word counts. */
const plainBlocks=blocks=>blocks.map(/** Visit every photo description in reading order. */ b=>b.type==="photos"?plainBlocks(b.images):b.columns?[b.runs?.map(/** Include the title. */ r=>r.text).join(""),...b.columns.map(/** Walk every track. */ column=>plainBlocks(columnItems(column)))].filter(Boolean).join("\n"):b.type==="table"?b.rows.flat().map(NoteBlocks.cellText).join(" "):[b.runs?.map(r=>r.text).join(""),b.text,b.content,b.alt,b.label,b.url,b.title,b.description,b.phone,b.email,b.place,b.unit,b.caption&&NoteBlocks.cellText(b.caption)].filter(Boolean).join(" ")).join("\n").trim();
const draftTitle=d=>d.title.trim()||plainBlocks(d.blocks).split("\n").find(x=>x.trim())?.trim().slice(0,100)||"Untitled";
let currentBlocks=[],editorMessage="";
let state={folders:[]},offset=0,version=0,note=null,dirty=false,saving=null,timer,ready=false,leaving=false;
function saveIndicator(){
 const b=$("save-note");if(!b)return;
 b.dataset.saveState=saving?"saving":editorMessage?"error":dirty?"dirty":"clean";
 b.setAttribute("aria-label",tr(saving?"Saving note":dirty?"Save note — changes pending":"Save note — no changes")+(editorMessage?": "+editorMessage:""));
 b.setAttribute("aria-busy",String(!!saving));if($("copy-draft"))$("copy-draft").hidden=!conflict;b.disabled=!!saving||(!ready&&!editorMessage)||recordingUpload;
}
const status=t=>{
 const n=$("status"),label=t.replace(/\b(?:NEW|SAVED|SAVING|UNSAVED|OFFLINE|RECORDING PERMANENTLY DELETED|RECORDING REMOVED LOCALLY|DELETION PENDING|ADDING IMAGE|TEMPLATE SAVED|TEST REQUESTED)\b/g,v=>v[0]+v.slice(1).toLowerCase());
 if(view==="edit"){
  editorMessage=["","NEW","SAVED","SAVING","UNSAVED","ADDING IMAGE","TEMPLATE SAVED","RECORDING PERMANENTLY DELETED"].includes(t)?"":tr(label);
  n.textContent="";n.hidden=true;AppUI.report(n,"");saveIndicator();
  return;
 }
 n.textContent=tr(label);AppUI.report(n,label);
};
const el=AppUI.element;
const noteActionIcons={"Pin":"thumbtack","Unpin":"thumbtack","Delete permanently":"trash-can",DELETE:"trash-can",RENAME:"pen",RESTORE:"clock-rotate-left","Snooze 10 min":"clock",Done:"check"};
function button(text,fn){return AppUI.actionButton(text,fn,status,noteActionIcons[text]?[noteActionIcons[text],text,!["DELETE","RENAME"].includes(text)]:null);}
function request(name,body,signal){
 return AppUI.request("Planner",name,body,{signal,timeout:name==="transcribe"?null:["save","backup","restore_backup"].includes(name)?90000:15000});
}
// Preload only read-only responses. Apply their cache/offline effects later,
// after deletion recovery has completed. Rejections are handled immediately.
function preloadRead(name,body){return request(name,body).then(value=>({value}),error=>({error}));}
/** Apply live or preloaded responses. Route denied list actions through the matching editor. */
async function api(name,body,signal,preloaded=null){
 try{
  let result;
  if(preloaded){const read=await preloaded;if(read.error)throw read.error;result=read.value;}
  else result=await request(name,body,signal);
  offline=false;return result;
 }catch(e){
  if(noteListView&&body?.id&&e.message==="Unlock with fingerprint first"&&["pin","planner_note_privacy","delete"].includes(name)){
   rememberList();location.assign("/planner/edit/?id="+encodeURIComponent(body.id)+(name==="delete"?"":"&settings=1"));
   throw Error(tr("Open note"));
  }
  if(e.transport){if(signal?.aborted)throw Error("Transcription cancelled");if(e.name==="TimeoutError")throw Error("Request timed out");offline=true;throw Error("Server unavailable");}
  throw e;
 }
}
function cleanAudio(value){return NotesLocal.clean(value,erasedAudio);}
function applyAudio(item,ack=null){
 const aid=item.asset,known=erasedAudio.has(aid);
 erasedAudio.add(aid);
 if(note?.id!==item.id)return;
 attachments.delete(aid);persistedAssets.delete(aid);
 note=cleanAudio(note);
 const clean=blocks=>blocks.filter(b=>b.type!=="audio"||b.asset!==aid);
 currentBlocks=clean(currentBlocks);
 // Permanent audio deletion invalidates undo patches: never retain or resurrect its metadata.
 if(!known)editHistory?.reset(currentBlocks);
 if(ready){NoteBlocks.removeAudio(aid);updateCounts();}
 if(ack&&note.revision===ack.previous)note.revision=ack.revision;
}
/** Reconcile durable deletion markers before accepting data or committing a draft. */
async function syncAudio(onRead=null){
 if(audioSync)return audioSync;
 audioSync=(/** Share one reconciliation among concurrent foreground callers. */ async()=>{
  const [markers,known]=await Promise.all([NotesLocal.markers(),NotesLocal.noteMarkers()]);
  for(const item of markers)applyAudio(item);
  for(const id of known)deletedHere.add(id);
  // A pending local deletion may change note text, order or membership.
  // Never prefetch its potentially stale list. Ordinary read-only recovery
  // can overlap the list and state requests.
  if(!markers.some(item=>item.pending))onRead?.();
  const remote=await api("deleted_audio",{include_notes:true});
  const knownIds=new Set(known),deleted=new Set(remote.deleted_notes||[]);
  const removed=[...deleted].filter(/** Only scrub newly learned deletions. */ id=>!knownIds.has(id));
  // An explicit server-side backup restore may restore a note (not erased audio).
  const restored=known.filter(id=>!deleted.has(id));
  let changed=!!(removed.length||restored.length);
  if(restored.length){await NotesLocal.allowRestoredNotes(restored);for(const id of restored)deletedHere.delete(id);}
  if(removed.length)await NotesLocal.forgetNotes(removed);
  for(const id of deleted)deletedHere.add(id);
  if(note&&deletedHere.has(note.id)&&!leaving){
   ready=false;dirty=false;leaving=true;clearTimeout(timer);
   await NotesLocal.forgetNotes([note.id]);location.replace("/planner/");
  }
  for(const item of remote.deleted){
   if(!erasedAudio.has(item.asset)){changed=true;await NotesLocal.remember(item);applyAudio(item);deletionChannel?.postMessage({audio:item});}
  }
  for(const item of await NotesLocal.markers()){
   if(!item.pending)continue;
   changed=true;
   const ack=await api("delete_audio",{id:item.id,asset:item.asset});
   await NotesLocal.remember(item,false,ack);applyAudio(item,ack);
   deletionChannel?.postMessage({audio:item,ack});
  }
  return changed;
 })();
 try{return await audioSync;}finally{audioSync=null;}
}
async function deleteAudio(aid){
 if(!ready)return;
 const item={id:note.id,asset:aid};
 // Durable intent and scrubbing precede any network operation or UI removal.
 await NotesLocal.remember(item,true);applyAudio(item);
 deletionChannel?.postMessage({audio:item});

 try{
  if(saving)await saving;
  await syncAudio();
  if((await NotesLocal.markers()).some(x=>x.asset===aid&&x.pending))await syncAudio();
  if((await NotesLocal.markers()).some(x=>x.asset===aid&&x.pending))throw Error("Deletion pending");
  status("RECORDING PERMANENTLY DELETED");
 }catch(e){status("RECORDING REMOVED LOCALLY · DELETION PENDING");}
}
async function loadState(preloaded=null){
 try{state=await api("state",undefined,undefined,preloaded);await NotesLocal.put("cache","state",state).catch(()=>{});}
 catch(e){state=await NotesLocal.get("cache","state").catch(()=>null)||{folders:[],tags:[],active:0,pinned:0,unfiled:0};}
 collections();
}
/** Retry a denied editor read only after the native reader has authorized this exact route. */
async function approveNote(id){
 if(!window.PeaNative?.plannerFingerprintAvailable?.()||params.get("id")!==id||window.mnmlNoteApproval)return false;
 return new Promise(/** Keep only the pending continuation here. The server verifies the grant. */ resolve=>{
  window.mnmlNoteApproval=/** Consume the callback once. */ ok=>{delete window.mnmlNoteApproval;resolve(ok===true);};
  try{window.PeaNative.plannerFingerprint("unlock","note",id);}
  catch{window.mnmlNoteApproval(false);}
 });
}
/** Recover public notes offline without treating a denied server read as an outage. */
async function cachedNote(id){
 if(deletedHere.has(id))throw Error("Note permanently deleted");
 try{const n=cleanAudio(await api("get",{id}));await NotesLocal.put("cache","note:"+id,n).catch(()=>{});return n;}
 catch(e){if(e.http)throw e;const n=await NotesLocal.get("cache","note:"+id);if(!n)throw Error("This note is not available offline");return n;}
}
async function sendDraft(d,compact=false){
 if(deletedHere.has(d.id))throw Error("Note permanently deleted");
 d=cleanAudio(d);
 const payload=compact?{...d,compact_assets:true,assets:d.assets.filter(a=>!persistedAssets.has(a.id))}:d;
 try{
  const result=await api("save",payload);
  if(!compact)return result;
  // Saved attachment IDs are immutable and note-scoped. Keep existing
  // local bytes for offline reading and duplication, without resending them.
  const source=new Map(d.assets.map(a=>[a.id,a]));
  result.assets=result.assets.map(a=>{
   if(a.stream||typeof a.data==="string")return a;
   const local=source.get(a.id);
   if(local?.mime===a.mime&&typeof local.data==="string")return local;
   throw Error("Attachment metadata unavailable");
  });
  return result;
 }catch(error){
  if(!error.http)throw error;
  let current;try{current=await api("get",{id:d.id});}catch{}
  if(current&&current.revision===d.revision+1&&current.title===d.title.trim()&&JSON.stringify(current.blocks)===JSON.stringify(d.blocks)&&(current.folder||"")===d.folder&&JSON.stringify([...current.tags].sort())===JSON.stringify([...new Set(d.tags)].sort()))return current;
  throw error;
 }
}
function options(select,all=false,selected=""){
 select.replaceChildren();if(all){const x=el("option",tr("All folders"));x.value="*";select.append(x);}
 const empty=el("option",tr("No folder"));empty.value="";select.append(empty);
 for(const f of state.folders){const x=el("option",f.name);x.value=f.id;select.append(x);}
 if(selected&&selected!=="*"&&!Array.from(select.options).some(o=>o.value===selected)){const x=el("option",tr("Unavailable folder"));x.value=selected;select.append(x);}
 select.value=selected;if(select.selectedIndex<0)select.value=all?"*":"";
}
const noteDateFormat=new Intl.DateTimeFormat(PeaLanguage.locale(),{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
const stamp=t=>noteDateFormat.format(new Date(t));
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
 a.href=href;const glyph=AppIcons.svg(label.startsWith("#")?"tag":"folder");glyph.classList.add("list-identity");name.append(glyph,el("span",label));const arrow=AppIcons.svg("chevron-right");arrow.classList.add("list-chevron");const labelCount=el("span",undefined,"notes-row-count");labelCount.append(el("span",String(count)),el("small",tr(count===1?"note":"notes")));end.append(labelCount,arrow);a.append(name,end);return a;
}
function collections(){
 if($("folder-up"))$("folder-up").hidden=!(params.has("folder")||params.has("tag"));
}
function actionMenu(label,buttons){
 const menu=AppUI.menu(label,buttons);menu.classList.add("row-menu");menu.lastChild.classList.add("row-menu-panel");return menu;
}
document.addEventListener("click",e=>{for(const d of document.querySelectorAll(".nav-menu[open],.row-menu[open]"))if(!d.contains(e.target))d.open=false;});
document.addEventListener("keydown",e=>{if(e.key==="Escape")for(const d of document.querySelectorAll(".nav-menu[open],.row-menu[open]"))d.open=false;});
document.addEventListener("toggle",e=>{const d=e.target;if(d.open&&d.matches(".nav-menu,.row-menu"))for(const other of document.querySelectorAll(".nav-menu[open],.row-menu[open]"))if(other!==d)other.open=false;},true);
/** Present an authorized note and keep fingerprint policy separate from laptop visibility. */
function row(n){
 const item=el("article",undefined,"note-row app-list-row"),a=el("a",undefined,"app-list-title");highlight(a,n.display_title||n.title||"Untitled");a.href="/planner/edit/?id="+encodeURIComponent(n.id);item.dataset.id=n.id;
 a.onclick=()=>{rememberList();try{sessionStorage.setItem("notes-reading-order",JSON.stringify([...$("note-list").querySelectorAll(".note-row")].map(x=>x.dataset.id)));sessionStorage.setItem("notes-return",location.pathname+location.search);}catch{}};
 const folder=n.folder&&params.get("folder")!==n.folder?state.folders.find(f=>f.id===n.folder)?.name:null;
 const meta=Planner.collectionMeta({folder,date:stamp(n.updated)});
 meta.classList.add("note-meta");
 // Status glyphs belong to the title, not the folder/date metadata row.
 const flags=el("span",undefined,"note-title-flags");
 if(n.pinned)flags.append(Planner.pinIcon());
 if(n.hidden)flags.append(Planner.secretIcon());
 if(flags.childElementCount)a.prepend(flags);
 item.append(a,meta);
 // Drop a complete repeated line only. Keep continuations of truncated titles.
 let preview=(n.preview||"").trimStart();
 const first=preview.split(/[\r\n]/,1)[0];
 if(first.trim()===(n.display_title||n.title))preview=preview.slice(first.length).trimStart();
 if(preview){const p=el("p");highlight(p,preview+(n.preview.length>=240?"…":""));item.append(p);}
 if(n.tags?.length){const p=el("div",undefined,"note-tags");for(const tag of n.tags){const a=el("a","#"+tag+" ");a.href="/planner/?tag="+encodeURIComponent(tag);p.append(a);}item.append(p);}
 const settings=window.PeaNative?.plannerFingerprintAvailable?.()?[button("Note settings",/** Open settings through the same admission as the title link. */ ()=>{rememberList();location.assign(a.href+"&settings=1");})]:[];
 const controls=actionMenu("Note actions",[...settings,Planner.pinButton(n.pinned,async pinned=>{await api("pin",{id:n.id,pinned});await loadState();await list(true);}),Planner.secretButton(n.hidden,async hidden=>{await api("planner_note_privacy",{id:n.id,hidden});await list(true);}),button("Delete permanently",async()=>{
  if(!await AppUI.ask("Delete this note permanently?")||!item.isConnected)return;
  await api("delete",{id:n.id});item.remove();await forgetDeleted(n.id);await loadState();await list(true);
 })]);controls.lastChild.lastChild.classList.add("danger-action");
 item.append(controls);Planner.holdRow(item,a,controls);return item;
}
async function forgetDeleted(id,notify=true){
 deletedHere.add(id);
 if(notify)deletionChannel?.postMessage({id});
 await NotesLocal.forgetNotes([id]);
}
if(deletionChannel)deletionChannel.onmessage=async e=>{
 if(e.data?.audio){const item=e.data.audio;await NotesLocal.remember(item,false,e.data.ack||null);applyAudio(item,e.data.ack);return;}
 const id=e.data?.id;if(!id)return;
 deletedHere.add(id);
 if(note?.id===id){ready=false;dirty=false;leaving=true;clearTimeout(timer);await forgetDeleted(id,false);location.replace("/planner/");}
 else{await forgetDeleted(id,false);if(view==="list"||view==="search"){await loadState();await list(true);}}
};
function listQuery(reset=true){
 const query={q:$("search")?.value??params.get("q")??"",sort:$("sort").value,offset:reset?0:offset,limit:40};
 if(params.has("folder"))query.folder=params.get("folder");else if(scope==="unfiled")query.folder="";
 if(scope==="pinned")query.pinned=true;if(params.has("tag")){query.tag=params.get("tag");if(params.has("filter"))query.named_filter=true;}
 return query;
}
/** Read one result window. Persist text searches only on explicit submission. */
async function list(reset=true,initial=null,commitSearch=false){
 const v=++version,query=listQuery(reset);
 let d;const key="list:"+JSON.stringify(query);
 const preloaded=initial&&initial.key===key?initial.response:null;
 let message="";
 try{
  d=await api("list",query,undefined,preloaded);
  if(v!==version)return;
  if(!query.q||commitSearch)await NotesLocal.put("cache",key,d).catch(/** Live results remain available on quota failure. */ ()=>{});
 }catch(e){
  d=await NotesLocal.readPage(key).catch(/** Propagate absence to the visible failure state. */ ()=>null);
  if(v!==version)return;
  message=tr("Unable to load notes.")+" "+tr(e.message||"Server unavailable");
  if(!d){
   if(reset){$("note-list").replaceChildren();offset=0;$("more").hidden=true;}
   status(message);return;
  }
  message+=" · "+tr("Cached results");
 }
 if(v!==version)return;
 if(reset){$("note-list").replaceChildren();offset=0;collections();}
 $("note-list").append(...d.notes.map(row));offset+=d.notes.length;$("more").hidden=offset>=d.total;status(message);
 if(!d.total&&!message)$("note-list").append(el("p",tr("No notes."),"notes-muted"));
 listInitialized=true;
}
/** Collect reachable assets before publishing a revision. */
function snapshot(){
 const blocks=structuredClone(currentBlocks.filter(b=>b.type!=="audio"||!erasedAudio.has(b.asset))),refs=new Set(walkBlocks(blocks).filter(/** Include opaque files as well as media. */ b=>b.asset).map(b=>b.asset));
 return {id:note.id,revision:note.revision,title:$("title").value,blocks,folder:$("folder").value,tags:[...new Set($("tags").value.split(",").map(s=>s.trim()).filter(Boolean))],assets:[...attachments.values()].filter(a=>refs.has(a.id))};
}
function updateCounts(){
 const text=plainBlocks(currentBlocks);$("counts").textContent=(text?text.split(/\s+/).length:0)+" words · "+[...text].length+" characters";
}
let editGeneration=0,copying=false,copyAttempt=null;
/** Record an edit and invalidate retries which belong to an older snapshot. */
function changed(group=null,record=true){
 if(!ready)return;
 editGeneration++;copyAttempt=null;
 if(record)editHistory.record(currentBlocks,group);
 dirty=true;
 updateCounts();status("UNSAVED");clearTimeout(timer);
 NoteBlocks.refresh();
}
/** Stop speech before changing document history and restoring the caret. */
function undoRedo(redo=false){
 NotesAudio.stopDictation(true);
 const next=redo?editHistory.redo():editHistory.undo();if(!next)return;
 const cursor=NoteBlocks.cursor();currentBlocks=cleanAudio({blocks:next}).blocks;
 NoteBlocks.load(currentBlocks);NoteBlocks.restoreCursor(cursor);changed(null,false);
}
function fileData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",",2)[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(file);});}
const imageBytes=a=>{const data=a.data||"";return data.length*3/4-(data.endsWith("==")?2:data.endsWith("=")?1:0);};
let pendingImageTarget=null;
async function pasteNoteImage(target){
 try{
  if(!navigator.clipboard?.read)throw Error(tr("Clipboard image access unavailable; use + IMG"));
  const files=[];for(const item of await navigator.clipboard.read()){const mime=item.types.find(t=>["image/png","image/jpeg","image/webp","image/gif"].includes(t));if(mime)files.push(await item.getType(mime));}
  if(!files.length)throw Error(tr("No image on clipboard"));
  if(target.valid())await addImages(files,target);
 }catch(e){status(e.message||"Clipboard access denied");}
}
/** Resolve a chosen note without loading its body. */
async function findNote(){
  const q=await AppUI.ask("Find a note to link","",{inputMode:"search"});if(!q?.trim())return;
  const r=await api("list",{q:q.trim(),limit:20});
  if(!r.notes.length)throw Error("No matching notes");
  const chosen=r.notes.length===1?r.notes[0].id:await AppUI.choose(tr("Find a note to link"),r.notes.map(n=>({value:n.id,label:n.display_title})));return r.notes.find(n=>n.id===chosen);
}
/** Insert a note reference at the frozen selection. */
async function insertNoteLink(target){try{
  const n=await findNote();
  if(n&&target.valid())target.insert([{type:"link",id:n.id,text:n.display_title}]);
 }catch(e){status(e.message);}};

/** Save the confirmed source and commit both note revisions before changing visible rows. */
async function transferBlocks(indices,move){
 const generation=editGeneration,n=await findNote();
 if(!n||n.id===note.id||generation!==editGeneration)return false;
 const target=await api("get",{id:n.id,compact_assets:true});
 if(!await AppUI.ask(tr(move?"Save and move to":"Save and copy to")+" "+n.display_title+"?"))return false;
 if(generation!==editGeneration||!await save()||dirty||!ready||generation!==editGeneration)return false;
 const root=$("blocks");root.inert=true;copying=true;saveIndicator();
 try{
  const result=await api("transfer_blocks",{id:note.id,newid:n.id,indices,revision:note.revision,target_revision:target.revision,move});
  await NotesLocal.remove("cache","note:"+n.id).catch(/** A successful transfer must survive unavailable browser storage. */ ()=>{});
  if(move){
   note.revision=result.revision;const removed=new Set(indices);
   note.blocks=note.blocks.filter(/** Remove committed siblings by their original positions. */ (_,i)=>!removed.has(i));
   const wanted=new Set(walkBlocks(note.blocks).map(/** Keep only surviving references in the cache. */ b=>b.asset));
   note.assets=note.assets.filter(/** Drop transferred files from this saved snapshot. */ a=>wanted.has(a.id));
   await cacheCommit(note);
  }
  return true;
 }finally{root.inert=false;copying=false;saveIndicator();}
}
async function addImages(files,target=NoteBlocks.captureInsertion()){
 if(!ready||!files.length)return;
 status("ADDING IMAGE");let size=[...snapshot().assets].filter(a=>a.mime!=="audio/webm").reduce((n,a)=>n+imageBytes(a),0);
 const staged=[],existing=snapshot().assets.filter(a=>a.mime!=="audio/webm").length;
 if(existing+files.length>40)throw Error("Note images exceed attachment limit");
 for(const file of files){
  if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type))throw Error("Use PNG, JPEG, WebP or GIF images");
  if(file.size>8*1024*1024||size+file.size>24*1024*1024)throw Error("Attachment limit: 8 MiB each, 24 MiB per note");
  const id=crypto.randomUUID();staged.push({id,mime:file.type,data:await fileData(file)});size+=file.size;
 }
 admitImages(staged,target);
}
function admitImages(staged,target){
 if(!ready||!target.valid())throw Error("Image insertion target changed");
 // A second import may have completed while these files were being read.
 // Check the current note again before admitting any staged bytes.
 const current=snapshot().assets.filter(a=>a.mime!=="audio/webm");
 const total=current.reduce((n,a)=>n+imageBytes(a),0)+staged.reduce((n,a)=>n+imageBytes(a),0);
 if(current.length+staged.length>40||total>24*1024*1024)throw Error("Note images exceed attachment limit");
 for(const a of staged)attachments.set(a.id,a);
 try{target.insert(staged.map(a=>({type:"image",asset:a.id,alt:"Image",size:"full"})));}
 catch(e){for(const a of staged)attachments.delete(a.id);throw e;}

}
async function addRemoteImage(url,target){
 if(!ready||!target.valid())throw Error("Image insertion target changed");
 const item=NotesMedia.classify(url,true);
 if(!item||item.kind!=="image")throw Error(tr("Invalid image URL"));
 const nid=note.id;
 // Explicit import only. The server verifies the content and restricts
 // redirects/DNS to public HTTP(S) hosts; no direct WebView requests.
 status("ADDING IMAGE");
 const result=await api("image_import",{url:item.url.split("#")[0]});
 if(!ready||leaving||note.id!==nid||!target.valid())throw Error("Image insertion target changed");
 const a={id:crypto.randomUUID(),mime:result.mime,data:result.data};
 if(!["image/png","image/jpeg","image/webp","image/gif"].includes(a.mime)||typeof a.data!=="string"||imageBytes(a)<=0||imageBytes(a)>8*1024*1024)throw Error(tr("Image unavailable"));
 admitImages([a],target);
}
// Preserve a native, editable single-line input. Measure the actual
// system-font glyphs (not character count); shrink from the original
// heading size, with a readable lower limit for exceptionally long titles.
let titleMeasure=null;
function fitNoteTitle(){
 const title=$("title");if(!title)return;
 const style=getComputedStyle(title),rem=parseFloat(getComputedStyle(document.documentElement).fontSize)||16;
 const max=1.8*rem,min=.75*rem,width=title.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-2;
 if(!(width>0))return;
 const value=title.value;
 let size=max;
 if(value){
  titleMeasure ||= document.createElement("canvas").getContext("2d");
  if(!titleMeasure)return;
  const measure=px=>{titleMeasure.font=style.fontWeight+" "+px+"px "+style.fontFamily;return titleMeasure.measureText(value).width;};
  if(measure(max)>width){
   let lo=min,hi=max;
   for(let i=0;i<14;i++){const mid=(lo+hi)/2;if(measure(mid)<=width)lo=mid;else hi=mid;}
   size=Math.max(min,Math.floor(lo*100)/100);
  }
 }
 const fitted=size+"px";
 if(title.style.getPropertyValue("--note-title-fit")!==fitted)title.style.setProperty("--note-title-fit",fitted);
 if(document.activeElement!==title||size>min)title.scrollLeft=0;
}
function setupTitleFit(){
 const title=$("title");title.addEventListener("input",fitNoteTitle);
 // Observe the available width, including orientation and split-screen
 // changes. Font loading and restoration do not mark the note dirty.
 if(typeof ResizeObserver==="function"){const observer=new ResizeObserver(fitNoteTitle);observer.observe(title);}
 window.addEventListener("resize",fitNoteTitle);
 window.addEventListener("pageshow",fitNoteTitle);
 document.fonts?.ready.then(fitNoteTitle);
}
function setFields(n,persisted=true){
 n=cleanAudio(n);note=n;attachments=new Map((n.assets||[]).map(a=>[a.id,a]));persistedAssets=new Set(persisted?(n.assets||[]).map(a=>a.id):[]);$("title").value=n.title||"";fitNoteTitle();
 currentBlocks=structuredClone(n.blocks);editHistory.reset(currentBlocks);
 options($("folder"),false,n.folder||"");$("tags").value=(n.tags||[]).join(", ");updateCounts();
 NoteBlocks.load(currentBlocks);if(persisted&&n.revision)NoteBlocks.markPlannerRows(NoteBlocks.plannerRows());$("pin").checked=!!n.pinned;
}
/** Store a committed detail and its lightweight list representation without copying attachments into lists. */
async function cacheCommit(saved){
 const {blocks,assets,...summary}=saved;
 summary.preview=plainBlocks(blocks).slice(0,240);
 summary.reminderOnly=blocks.some(/** Detect standalone reminders. */ b=>b.type==="reminder")&&
  blocks.every(/** Ignore empty text padding from the editor. */ b=>b.type==="reminder"||b.type==="text"&&!plainBlocks([b]));
 try{await NotesLocal.put("cache","note:"+saved.id,saved,summary);}catch{/* Server commit succeeded. */}
}
/** A new or moved note can inherit a folder rule on commit. Keep its saved body out of recovery. */
async function admitSavedNote(){
 if(!note.needs_approval)return true;
 await NotesLocal.clear("cache");
 if(await approveNote(note.id)){delete note.needs_approval;return true;}
 if(!dirty){leaving=true;location.replace("/planner/");}
 return false;
}
/** Persist a guarded editor snapshot, preserving later changes as unsaved. */
async function save(){
 if(recordingUpload||copying)return false;
 await NotesAudio.finishDictation();
 clearTimeout(timer);
 try{await syncAudio();}catch(e){if(ready&&dirty){status(offline?"Server unavailable":e.message);}return false;}
 if(recordingUpload||!ready||deletedHere.has(note.id)||conflict)return false;
 if(saving)return saving;
 if(note.needs_approval&&!await admitSavedNote())return false;
 if(!dirty)return true;
 saving=(/** Share a single commit while its response and recovery write are pending. */ async()=>{
  try{

   if(!ready||deletedHere.has(note.id))return false;
   const d=snapshot(),plannerRows=NoteBlocks.plannerRows();dirty=false;status("SAVING");
   const result=await sendDraft(d,true);
   if(deletedHere.has(d.id))return false;
   note=cleanAudio(result);NoteBlocks.markPlannerRows(plannerRows);for(const a of note.assets||[]){attachments.set(a.id,a);persistedAssets.add(a.id);}
   await cacheCommit(note);
   if(!params.has("id")){params.set("id",note.id);history.replaceState(null,"","/planner/edit/?"+params);}


   if(!await admitSavedNote())return false;
   status(dirty?"UNSAVED":"SAVED");
   return true;
  }catch(e){
   dirty=true;conflict=Boolean(e.http===409||/changed in another view/i.test(e.message));
   status(conflict?"Note changed in another view. Save as copy or reopen the saved note.":offline?"Server unavailable":e.message);return false;
  }finally{saving=null;saveIndicator();}
 })();
 return await saving;
}
async function requireSaved(){
 if(saving)await saving;
 if(dirty||!note.revision)throw Error(tr("Save the note first using the circle."));
}
/** Map draft-local identities once so retries cannot create another copy after a lost response. */
function copySnapshot(){
 const draft=snapshot(),ids=new Map(),originalTitle=draft.title;
 draft.id=crypto.randomUUID();draft.revision=0;
 draft.title=(draft.title||draftTitle(draft))+" (copy)";
 draft.assets=structuredClone(draft.assets);
 for(const a of draft.assets){
  const old=a.id;
  if(a.mime==="audio/webm")a.source_asset=old;
  a.id=crypto.randomUUID();ids.set(old,a.id);
 }
 for(const b of walkBlocks(draft.blocks)){
  if(b.type==="reminder"){const old=b.id;b.id=crypto.randomUUID();ids.set(old,b.id);b.enabled=false;}
  if(ids.has(b.asset))b.asset=ids.get(b.asset);
 }
 return {draft,ids,originalTitle,generation:editGeneration};
}
/** Keep edits typed while saving a conflict copy on the new revision, including unsent attachments. */
function continueCopy(result,attempt){
 const latest=snapshot(),{ids,originalTitle}=attempt;
 for(const b of walkBlocks(latest.blocks)){
  if(ids.has(b.asset))b.asset=ids.get(b.asset);
  if(b.type==="reminder"&&ids.has(b.id)){b.id=ids.get(b.id);b.enabled=false;}
 }
 const pending=latest.assets.filter(/** Keep attachments added after submission. */ a=>!ids.has(a.id));
 const title=latest.title===originalTitle?result.title:latest.title;
 setFields({...result,title,blocks:latest.blocks,folder:latest.folder,tags:latest.tags,assets:[...result.assets,...pending]});
 note=result;
 for(const a of pending)persistedAssets.delete(a.id);
 params.set("id",result.id);history.replaceState(null,"","/planner/edit/?"+params);
 dirty=true;conflict=false;status("UNSAVED");
 AppUI.report($("status"),tr("Copy saved. Newer edits are still unsaved."));
}
/** Serialize conflict resolution, retry the same snapshot and leave only if no intervening edits occurred. */
async function copyDraft(){
 if(copying||saving||recordingUpload||!conflict||!ready||leaving)return;
 copying=true;$("copy-draft").disabled=true;
 try{
  await syncAudio();
  if(!ready||deletedHere.has(note.id)||leaving)return;
  const attempt=copyAttempt??=copySnapshot();
  const result=await sendDraft(attempt.draft);
  await cacheCommit(result);
  if(!ready||leaving||deletedHere.has(note.id))return;
  copyAttempt=null;
  if(attempt.generation!==editGeneration){continueCopy(result,attempt);return;}
  dirty=false;leaving=true;location.href="/planner/edit/?id="+result.id;
 }finally{copying=false;$("copy-draft").disabled=false;saveIndicator();}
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
   $("title").value=t.title;fitNoteTitle();currentBlocks=structuredClone(t.blocks);for(const b of currentBlocks)if(b.type==="reminder"){b.id=crypto.randomUUID();b.enabled=false;}NoteBlocks.load(currentBlocks);changed();$("page-menu").close();
  };
  const remove=button("DELETE",async()=>{if((await AppUI.ask("Delete template?"))){await api("template",{id:t.id,remove:true});await templates();}});
  remove.setAttribute("aria-label","Delete template "+t.name);
  row.append(use,remove);out.append(row);
 }
}
/** Load prior revisions and reconcile offline rows after an explicit restore. */
async function revisionList(){
 await requireSaved();const out=$("revisions");out.hidden=!out.hidden;if(out.hidden)return;
 const d=await api("history",{id:note.id});out.replaceChildren();if(!d.revisions.length)out.append(el("p",tr("No previous versions."),"notes-muted"));
 for(const r of d.revisions){
  const row=el("div",undefined,"folder-row");row.append(el("strong","Version "+r.revision+" · "+stamp(r.updated)),el("p",r.preview,"notes-muted"));
  row.append(button("RESTORE",/** Confirm restoration against the current saved revision. */ async()=>{if(!(await AppUI.ask("Restore this version? The current version will be kept in history.")))return;await requireSaved();setFields(await api("revision",{id:note.id,revision:r.revision,current:note.revision,restore:true}));await cacheCommit(note);status("RESTORED");out.hidden=true;}));out.append(row);
 }
}
function neighbors(){
 const out=$("note-neighbors");out.replaceChildren();let order=[];
 try{order=JSON.parse(sessionStorage.getItem("notes-reading-order")||"[]");}catch{}
 const idx=order.indexOf(note.id);if(idx<0)return;
 for(const [label,id] of [["← PREVIOUS",order[idx-1]],["NEXT →",order[idx+1]]])if(id){const a=el("a",label,"notes-button");a.href="/planner/edit/?id="+id;out.append(a);}

}
async function pageRelations(){
 if(!note?.revision)return;
 const out=$("page-relations"),r=await api("relations",{id:note.id});out.replaceChildren();
 for(const [label,items] of [["Parent pages",r.parents],["Subpages",r.children],["Backlinks",r.backlinks]]){
  if(!items.length)continue;
  out.append(el("h3",label));for(const item of items){const a=el("a",item.title||"Untitled");a.href="/planner/edit/?id="+encodeURIComponent(item.id);out.append(a);}
 }
 out.hidden=!out.childElementCount;
}
async function createChild(row){
 const title=await AppUI.ask("Subpage title","");if(title===null)return;
 const id=crypto.randomUUID(),child=await api("save",{id,revision:0,title:title.trim(),blocks:[],folder:$("folder").value,tags:[],assets:[]});
 NoteBlocks.child(child.id,child.display_title,row);
 await pageRelations();
}
let lastEditorCursor=null;
function editorPosition(){
 if(view!=="edit"||!ready)return null;
 const title=$("title"),cursor=document.activeElement===title?{title:true,start:title.selectionStart,end:title.selectionEnd}:NoteBlocks.cursor();
 if(cursor)lastEditorCursor=cursor;
 return {id:note.id,y:Math.max(0,scrollY),revision:note.revision,cursor:lastEditorCursor,at:Date.now()};
}
/** Build a speech snapshot from the current draft. Never fetch linked content or read hidden URLs. */
function spokenNote(title,blocks){
 const lines=[];
 /** Keep headings, line breaks and table rows audible as separate phrases. */
 function say(value){
  if(typeof value!=="string")return;
  const text=value.replace(/[\u0000-\u0009\u000b-\u001f]/g," ").trim();
  if(text)lines.push(text);
 }
 /** Descend through each column and caption without including editor labels or asset identifiers. */
 function visit(items){
  for(const b of items){
   if(b.type==="table"){
    for(const row of b.rows)say(row.map(NoteBlocks.cellText).filter(Boolean).join(", "));
    continue;
   }
   if(b.type==="photos"){visit(b.images);continue;}
   const runs=NoteBlocks.cellText(b.runs);
   if(runs)say(runs);
   else{
    say(b.title||b.label);
    say(b.text||b.content||b.alt||b.description);
    if(b.type==="event")say(b.place);
    if(b.type==="contact"){say(b.phone);say(b.email);}
   }
   if(b.caption)say(NoteBlocks.cellText(b.caption));
   if(b.columns)for(const column of b.columns)visit(columnItems(column));
  }
 }
 say(title);
 visit(blocks);
 return lines.join("\n");
}

/** Attach offline playback to an authorized note without saving or disturbing the caret. */
function installNarration(menu,closeMenu){
 const reader=createNarration(/** Include the latest unsaved edits only when the editor is available. */ ()=>{
  if(!ready||leaving||$("editor").inert||NotesAudio.busy()||recordingUpload)return null;
  return spokenNote($("title").value,currentBlocks);
 },closeMenu);
 if(!reader)return;
 const choices=el("details",undefined,"page-menu-section note-voices");
 const summary=el("summary");
 Writing.paint(summary,"Speech","Read aloud");Writing.caption(summary);
 choices.append(summary,reader.fields);menu.querySelector(".editor-command-list").prepend(choices);
 document.addEventListener("input",/** A real edit ends the snapshot. Tapping or selecting text does not. */ e=>{
  if(e.target.matches("#title,#blocks [contenteditable=true]"))reader.stop();
 });
 return reader.stop;
}

/** Initialize the editor while inert. Only enable input after recovery and save handlers are ready. */
async function editor(){
 const id=params.get("id");
 if(!id&&params.get("new")==="reminder"){location.replace("/planner/reminders/?new=1");return;}
 const legacy=params.has("draft")||params.has("recording");
 params.delete("draft");params.delete("recording");
 if(legacy)history.replaceState(null,"","/planner/edit/"+(params.size?"?"+params:""));
 if(id&&deletedHere.has(id)){location.replace("/planner/");return;}
 if(id){
  try{note=await cachedNote(id);}catch(e){
   if(e.http===404||/not found/i.test(e.message)){location.replace("/planner/");return;}
   if(e.message!=="Unlock with fingerprint first")throw e;
   if(!await approveNote(id)){location.replace("/planner/");return;}
   note=await api("get",{id});
   await loadState();
  }
 }else note={id:crypto.randomUUID(),revision:0,title:"",blocks:[],folder:params.get("folder")||"",pinned:0,tags:[],assets:[]};
 let stopReading;
 NoteBlocks.init($("blocks"),{
  dictate:NotesAudio.canDictate()?/** Keep speech local and bound to this live editor. */ plan=>{
   if(!ready||leaving||copying||recordingUpload||$("editor").inert||NotesAudio.busy())return;
   const owner=note.id;
   stopReading?.();
   for(const media of $("blocks").querySelectorAll("audio,video"))media.pause();
   NotesAudio.dictate(/** Reject results after navigation or a note replacement. */ text=>
    ready&&!leaving&&note.id===owner&&!$("editor").inert?plan(text):"Insertion target changed",status);
  }:null,
  stopDictation:NotesAudio.stopDictation,
  transferred:/** Reflect an already persisted move without a redundant save. */ blocks=>{currentBlocks=blocks;editGeneration++;editHistory.record(blocks,null);updateCounts();saveIndicator();},
  transfer:transferBlocks,request:api,id:/** Identify the owner of an anchor. */ ()=>note.id,
  chooseNote:/** Resolve a chosen source by ID. */ async()=>(await findNote())?.id,
  internal:/** Resolve each target using the normal authorization-aware chooser. */ async kind=>{
   const id=kind==="note"?(await findNote())?.id:kind==="point"?await Writing.pickPoint({request:api}):await Planner.choose(kind);
   return id?"mnml:"+kind+"/"+id:null;
  },
  stageFile:/** Enforce note-wide limits before modifying the editor. */ (a,old)=>{
   const keep=walkBlocks(currentBlocks).filter(/** Account for other occurrences of a shared asset. */ b=>b.asset===old).length>1;
   const files=snapshot().assets.filter(/** Exclude recordings and a singly owned replaced file. */ f=>f.mime!=="audio/webm"&&(keep||f.id!==old));
   if(files.length>=40||files.reduce(/** Count decoded bytes. */ (n,file)=>n+imageBytes(file),imageBytes(a))>24*1024*1024)throw Error(tr("Attachment limit: 8 MiB each, 24 MiB per note, 40 attachments"));
   attachments.set(a.id,a);
  },
  update:(blocks,group)=>{currentBlocks=blocks;changed(group);},notice:status,
  openReminder:b=>{if(!note.revision||!note.blocks.some(x=>x.type==="reminder"&&x.id===b.id))return false;leaveEditor(Planner.reminderLink(note.id,b.id,null,"note")).catch(e=>status(e.message));return true;},
  history:{undo:()=>undoRedo(false),redo:()=>undoRedo(true),state:()=>editHistory.stats(),breakGroup:()=>editHistory.breakGroup()},
  asset:id=>attachments.get(id),remoteImage:addRemoteImage,images:(files,target)=>addImages(files,target).catch(e=>status(e.message)),
  file:target=>{pendingImageTarget=target||NoteBlocks.captureInsertion();$("image-file").click();},
  pasteImage:pasteNoteImage,noteLink:insertNoteLink,
  recordingOptions:()=>({noteId:note.id,prepare:async()=>{if(!note.revision){dirty=true;if(!await save())throw Error(tr("Save the note first using the circle."));}},hasAsset:async id=>{if(attachments.has(id))return true;const n=await api("get",{id:note.id}).catch(()=>null);return !!n?.assets?.some(a=>a.id===id);}}),
  audio:/** Commit native recording metadata and refresh offline state before releasing the upload guard. */ async(blob,duration,row,insert,transcript,plan,recordingId)=>{
   if(!ready||!row.isConnected)throw Error("Note is no longer open");
   if(typeof window.PeaNative?.setNotesAwake==="function"){
    // Freeze the editor, then atomically save metadata and the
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
      const response=await fetch("/api/planner/audio_save",{method:"POST",cache:"no-store",headers:{"X-Local-Planner":"1","Content-Type":"application/octet-stream"},body:new Blob([head,meta,blob],{type:"application/octet-stream"})});
      result=await response.json();if(!response.ok)throw Error(result.error||"Could not save recording");
     }catch(e){
      // A lost response must not duplicate a successfully committed recording.
      const current=await api("get",{id:d.id}).catch(()=>null);
      if(!current?.blocks.some(b=>b.type==="audio"&&b.asset===id))throw e;
      result=current;
     }
     if(!ready||deletedHere.has(result.id))return;
     setFields(result);dirty=false;conflict=false;status("SAVED");
     if(!params.has("id")){params.set("id",note.id);history.replaceState(null,"","/planner/edit/?"+params);}
     await cacheCommit(note);
     await admitSavedNote();
     return;
    }finally{recordingUpload=false;window.PeaNative.setNotesAwake("recording",false);saveIndicator();}
   }
   const items=snapshot().assets,size=items.reduce((n,a)=>n+(a.data?.length||0)*3/4,0);
   if(!blob.size||blob.size>8*1024*1024||size+blob.size>24*1024*1024||items.length>=40)throw Error("Attachment limit: 8 MiB each, 24 MiB per note, 40 attachments");
   const id=crypto.randomUUID(),data=await fileData(blob);
   if(!ready||!row.isConnected)throw Error("Note changed during recording");
   attachments.set(id,{id,mime:"audio/webm",data});
   insert({type:"audio",asset:id,label:"Voice note",duration});

  },
  deleteAudio:asset=>deleteAudio(asset).catch(e=>status(e.message)),
  transcribe:async(asset,row,signal)=>{
   if(saving)await saving;
   signal?.throwIfAborted();
   const nid=note.id;
   const valid=()=>ready&&!leaving&&note.id===nid&&row.isConnected&&row.block?.type==="audio"&&row.block.asset===asset&&!erasedAudio.has(asset);
   if(!valid())throw Error("Voice note is no longer open");
   // Only the source recording needs to be saved. Previously generated
   // transcripts and other edits may remain unsaved until the user saves.
   if(!note.revision||!note.blocks.some(b=>b.type==="audio"&&b.asset===asset)||!persistedAssets.has(asset))
    throw Error(tr("Save the note first using the circle."));
   const result=await api("transcribe",{id:nid,asset},signal);
   signal?.throwIfAborted();
   if(!valid())throw Error("Voice note changed during transcription");
   if(typeof result.text!=="string")throw Error(tr("Transcription failed"));
   return result.text;
  },
  child:row=>createChild(row).catch(e=>status(e.message))
 });
 setupTitleFit();setFields(note,!offline);
 const editRoute="/planner/edit/?id="+encodeURIComponent(note.id);
 const editPosition=id?[AppUI.position.get(editRoute),await NotesLocal.get("cache","position:"+note.id).catch(()=>null)].filter(x=>x&&x.revision===note.revision).sort((a,b)=>(b.at||0)-(a.at||0))[0]:null;
 let positionTimer=0;
 /** Save only committed cursor positions under the current identity, including conflict copies. */
 const rememberEditor=()=>{if(ready&&!dirty&&note.revision&&!deletedHere.has(note.id)){
  const position=editorPosition();if(!position)return;
  AppUI.position.put("/planner/edit/?id="+encodeURIComponent(note.id),position);NotesLocal.put("cache","position:"+note.id,position).catch(()=>{});
 }};
 const rememberSoon=()=>{if(!ready)return;editorPosition();clearTimeout(positionTimer);positionTimer=setTimeout(rememberEditor,500);};
 document.addEventListener("selectionchange",rememberSoon);
 $("title").addEventListener("keyup",rememberSoon);
 window.addEventListener("scroll",rememberSoon,{passive:true});
 window.addEventListener("pagehide",rememberEditor);
 window.addEventListener("pagehide",/** Conceal a protected editor before it can enter the navigation cache. */ ()=>{
  if(note?.private_note)document.documentElement.style.visibility="hidden";
 });
 window.addEventListener("pageshow",/** Recheck access after history restoration instead of reusing visible pixels. */ e=>{
  if(e.persisted&&note?.private_note)location.reload();
 });
 document.addEventListener("visibilitychange",()=>{if(document.hidden)rememberEditor();});
 /** Restore the cursor after controls become focusable. */
 async function restoreEditorPosition(){
 if(editPosition&&editPosition.revision===note.revision){
  const c=editPosition.cursor;
  if(c?.title){$("title").focus({preventScroll:true});$("title").setSelectionRange(c.start,c.end);}
  else if(c)NoteBlocks.restoreCursor(c);
  lastEditorCursor=c||null;
  await AppUI.position.restore(editPosition,[]);
 }
 }

 const pageMenu=$("page-menu");
 for(const id of ["duplicate","history","save-template","delete","copy-draft","planner-note-date"]){
  const button=$(id);
  if(!button.classList.contains("writing-command"))AppIcons.set(button,button.dataset.fa,button.dataset.faLabel,true);
 }

 $("view-settings").addEventListener("pointerdown",e=>e.preventDefault());
 let pageCursor=null,pageBlocks=null;
 stopReading=installNarration(pageMenu,/** Suppress caret restoration while listening. */ ()=>{
  pageCursor=null;pageBlocks=null;pageMenu.close();
 });
 $("page-actions").addEventListener("pointerdown",e=>e.preventDefault());
 $("page-actions").onclick=()=>{
  if(pageMenu.open)return;
  pageCursor=document.activeElement?.id==="title"?{title:true,start:$("title").selectionStart,end:$("title").selectionEnd}:NoteBlocks.cursor();
  pageBlocks=currentBlocks;pageMenu.showModal();pageRelations().catch(()=>{});
 };
 pageMenu.addEventListener("close",()=>{
  if(!document.hidden&&!leaving&&ready&&pageBlocks===currentBlocks&&!document.querySelector("dialog[open]")){
   if(pageCursor?.title){$("title").focus({preventScroll:true});$("title").setSelectionRange(pageCursor.start,pageCursor.end);}
   else if(pageCursor)NoteBlocks.restoreCursor(pageCursor);
  }
  pageCursor=null;pageBlocks=null;NoteBlocks.refresh();
 });
 $("close-page-menu").onclick=()=>pageMenu.close();
 pageMenu.addEventListener("click",e=>{if(e.target===pageMenu)pageMenu.close();});
 pageRelations().catch(()=>{});
try{const back=sessionStorage.getItem("notes-return");if(back&&back.startsWith("/planner/")&&!back.startsWith("//"))$("back").href=back;}catch{}
 status((await NotesLocal.markers()).some(x=>x.id===note.id&&x.pending)?"RECORDING REMOVED LOCALLY · DELETION PENDING":offline?"OFFLINE":note.revision?"SAVED":"NEW");
 for(const k of ["title","folder","tags"])$(k).addEventListener("input",()=>{editHistory.breakGroup();changed();});
 $("editor").onsubmit=e=>e.preventDefault();
 $("title").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();NoteBlocks.focus();}});
 $("save-note").addEventListener("pointerdown",e=>e.preventDefault());
 $("save-note").onclick=/** Reject concurrent submissions and explain a failed save. */ async()=>{
  if(ready&&!copying&&!recordingUpload)await NotesAudio.finishDictation();
  if(ready&&dirty&&!saving&&!copying&&!recordingUpload){conflict=false;const ok=await save().catch(e=>{status(e.message);return false;});if(!ok&&editorMessage)await AppUI.ask(editorMessage,null,{title:"Save failed",confirmLabel:"Close"});}
  else if(editorMessage)await AppUI.ask(editorMessage,null,{title:"Note status",confirmLabel:"Close"});
 };
 AppUI.explain($("save-note"),"Save note",()=>editorMessage||tr("Tap the circle to save changes without leaving. A filled circle means there are unsaved changes."));
 document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"&&!document.querySelector("dialog[open]")){e.preventDefault();$("save-note").click();}});
 saveIndicator();
 let navigating=false;
 /** Avoid navigation races and confirm discarding outstanding manual edits. */
 async function leaveEditor(path){
  NotesAudio.stopDictation(true);
  if(navigating||leaving||copying||recordingUpload||NotesAudio.busy())return false;
  navigating=true;
  try{
   if(saving)await saving;
   if(dirty&&!await AppUI.ask("Discard unsaved changes?",null,{title:"Unsaved changes",confirmLabel:"Discard"}))return false;
   leaving=true;location.assign(path);return true;
  }finally{navigating=false;}
 }
 window.peaPlannerNavigate=leaveEditor;
 window.peaNotesOpenCapture=ticket=>{
  if(!ready)return false;
  const cancel=()=>window.PeaNative?.notesCaptureCancelled?.(ticket);
  leaveEditor("/planner/edit/?capture=1").then(ok=>{if(!ok)cancel();}).catch(e=>{cancel();status(e.message);});
  return true;
 };
 // Settings host the actual metadata inputs. Pin/privacy remain explicit
 // saved-record operations; no implicit save or optimistic disclosure.
 let settingsEpoch=0, settingsBusy=false, privacyKnown=false, privacyHidden=false, protection=null;
 const settingsStatus=message=>{const out=$("note-settings-status");out.textContent=message||"";out.hidden=!message;};
 /** Keep saved-note commands disabled while the displayed draft differs from storage. */
 const syncSettings=()=>{
  const locked=settingsBusy||dirty||!note?.revision||!!saving||recordingUpload;
  $("pin").checked=!!note?.pinned;
  $("pin").disabled=locked;
  $("planner-laptop-privacy").checked=privacyHidden;
  $("planner-laptop-privacy").disabled=locked||!privacyKnown;
  $("planner-note-date").disabled=locked;
  if(protection)protection.disabled=locked;
 };
 const settingsWrite=async(write)=>{
  if(settingsBusy){syncSettings();return;}
  settingsBusy=true;syncSettings();settingsStatus("");
  try{await requireSaved();await write();}
  catch(e){if(ViewSettings.isOpen)settingsStatus(e.message);else status(e.message);}
  finally{settingsBusy=false;syncSettings();}
 };
 $("focus").onchange=()=>document.body.classList.toggle("notes-focus",$("focus").checked);
 $("pin").onchange=()=>{const pinned=$("pin").checked;settingsWrite(async()=>{const result=await api("pin",{id:note.id,pinned});note.pinned=result.pinned;});};
 $("planner-laptop-privacy").onchange=()=>{const hidden=$("planner-laptop-privacy").checked;settingsWrite(async()=>{privacyHidden=(await api("planner_note_privacy",{id:note.id,hidden})).hidden;privacyKnown=true;});};
 $("planner-note-date").onclick=()=>settingsWrite(()=>Planner.dateNote(note.id));
 for(const id of ["folder","tags"])$(id).addEventListener("input",syncSettings);
 let settingsCursor=null;
 ViewSettings.register(/** Resolve controls for the active note only. */ ()=>({title:tr("Note"),before:()=>{
  settingsCursor=document.activeElement?.id==="title"?{title:true,start:$("title").selectionStart,end:$("title").selectionEnd}:NoteBlocks.cursor();
  if(!settingsBusy){privacyKnown=false;privacyHidden=false;}syncSettings();settingsStatus("");
 },rows:/** Create the current note controls after successful editor admission. */ ()=>{
  const epoch=++settingsEpoch;
  const rows=["focus","pin","planner-laptop-privacy","folder","tags","planner-note-date","note-settings-status"].map(id=>ViewSettings.host($(id).closest("label")||$(id)));
  protection=Planner.fingerprintButtons("note",note)[0];
  if(protection){
   protection.classList.add("settings-row");rows.splice(3,0,protection);syncSettings();
  }
  if(note.revision&&!settingsBusy)api("planner_note_privacy",{id:note.id}).then(result=>{
   if(epoch!==settingsEpoch)return;
   privacyHidden=result.hidden;privacyKnown=true;syncSettings();
  }).catch(e=>{if(epoch===settingsEpoch)settingsStatus(e.message);});
  return [ViewSettings.group("",rows)];
 },after:()=>{
  settingsEpoch++;settingsStatus("");
  if(!document.hidden&&settingsCursor?.title){$("title").focus({preventScroll:true});$("title").setSelectionRange(settingsCursor.start,settingsCursor.end);}
  else if(!document.hidden&&settingsCursor)NoteBlocks.restoreCursor(settingsCursor);
  settingsCursor=null;NoteBlocks.refresh();
 }}));
 AppUI.explain($("pin"),"Pinned","Save the note first to change its pin.");
 AppUI.explain($("planner-laptop-privacy"),"Hidden from laptop","Save the note first to change its laptop visibility.");
$("image-file").addEventListener("cancel",()=>{pendingImageTarget=null;});
$("image-file").onchange=async e=>{try{await addImages([...e.target.files],pendingImageTarget||NoteBlocks.captureInsertion());}catch(err){status(err.message);}finally{pendingImageTarget=null;e.target.value="";}};
 $("copy-draft").onclick=()=>copyDraft().catch(e=>status(e.message));
 $("duplicate").onclick=async()=>{try{await requireSaved();const n=await api("duplicate",{id:note.id,newid:crypto.randomUUID()});location.href="/planner/edit/?id="+n.id;}catch(e){status(e.message);}};
 $("history").onclick=()=>revisionList().catch(e=>status(e.message));
 $("save-template").onclick=async()=>{const name=await AppUI.ask("Template name","");if(name?.trim())try{await api("template",{name,title:$("title").value,blocks:structuredClone(currentBlocks)});await templates();status("TEMPLATE SAVED");}catch(e){status(e.message);}};
 $("delete").onclick=async()=>{
  if(!await AppUI.ask("Permanently delete this note and its history? This cannot be undone.",null,{title:"Delete permanently",confirmLabel:"Delete"}))return;
  const id=note.id;ready=false;clearTimeout(timer);
  try{
   if(saving)await saving;
   await api("delete",{id});
   dirty=false;leaving=true;
   await forgetDeleted(id);
   location.replace("/planner/");
  }catch(e){ready=true;status(e.message);}
 };
 window.addEventListener("beforeunload",e=>{if((typeof NotesAudio!=="undefined"&&NotesAudio.busy())||!leaving&&(dirty||saving)){e.preventDefault();e.returnValue="";}});
 document.addEventListener("click",e=>{const a=e.target.closest("a");if(!a||a.target==="_blank"||a.origin!==location.origin||!(dirty||saving||recordingUpload||NotesAudio.busy())||leaving)return;e.preventDefault();leaveEditor(a.href).catch(err=>status(err.message));});
 window.addEventListener("online",()=>{syncAudio().catch(()=>{});});
 setInterval(()=>{if(!document.hidden)syncAudio().catch(()=>{});},15000);
 $("editor").removeAttribute("inert");$("title").disabled=false;
 ready=true;saveIndicator();await restoreEditorPosition();NoteBlocks.revealAnchor?.(location.hash.slice(1));
 if(params.has("settings")){
  params.delete("settings");history.replaceState(null,"",location.pathname+"?"+params);ViewSettings.open();
 }
 neighbors();templates().catch(()=>{});
 if(!id){
  if(params.get("capture")==="1"){
   $("back").href="/planner/";
   const value=window.PeaNative?.notesCaptureText?.()||"";
   params.delete("capture");
   if(value){
    const parts=[];for(let start=0;start<value.length;){let end=Math.min(start+24000,value.length);if(end<value.length&&/[\uDC00-\uDFFF]/.test(value[end]))end--;parts.push({type:"text",runs:[{text:value.slice(start,end),marks:[]}]});start=end;}
    currentBlocks=parts;NoteBlocks.load(currentBlocks);changed();
   }
   history.replaceState(null,"","/planner/edit/"+(params.size?"?"+params:""));
   window.PeaNative?.notesCaptureConsumed?.();
  }
  $("title").focus({preventScroll:true});
  window.PeaNative?.notesKeyboard?.(true);
 }
}
function durationLabel(seconds){
 if(seconds%3600===0)return seconds/3600+" "+tr(seconds===3600?"hour":"hours");
 if(seconds%60===0)return seconds/60+" min";
 return seconds+" s";
}
// Local preferences commit synchronously. The selected control itself
// confirms success; do not generate a moving status row or modal notice.
function preferenceSaved(){status("");}
async function settings(){
 await loadState();
 if(typeof window.PeaNative?.setNotesAwake==="function")$("recording-settings").hidden=true;
 else for(const [key,fallback,max,presets,title,format,unit] of [
  ["notes-record-seconds",600,86400,[1,30,60,120,300,600,900,1800,3600,7200,14400,28800,86400],"Recording duration",durationLabel,"s"],
  ["notes-record-mib",8,8,[1,2,3,4,5,6,7,8],"Recording size",n=>n+" MiB","MiB"]]){
  const field=$(key);let persisted=AppUI.number(key,fallback,1,max);field.value=persisted;
  field.onchange=()=>{
   const value=field.valueAsNumber;if(value===persisted)return;
   try{if(!Number.isInteger(value)||value<1||value>max)throw Error(tr("Enter a valid whole number."));localStorage.setItem(key,String(value));persisted=value;preferenceSaved();}
   catch(e){field.value=persisted;status(e.message);}
  };
  AppUI.bounded(field,{title,presets,format,unit,help:"Limit the duration or size of browser voice recordings."});
 }
 dataActions();
 const font=$("font-size"),preview=$("notes-font-preview");
 font.value=document.body.dataset.noteFont||"normal";
 const render=()=>{preview.dataset.previewSize=font.value;preview.textContent=tr("Sample note text");};
 render();
 font.onchange=()=>{
  const previous=document.body.dataset.noteFont;if(font.value===previous)return;
  try{if(!["small","normal","large","xlarge"].includes(font.value))throw Error("Invalid text size");localStorage.setItem("notes-font",font.value);document.body.dataset.noteFont=font.value;preferenceSaved();}
  catch{font.value=previous;status("Unable to save setting.");}render();
 };
 for(const b of document.querySelectorAll("#font-size+.app-selection button"))AppUI.explain(b,()=>b.textContent,"Change the text size in the note editor.");
}
function dataActions(){
 if(!$("backup"))return;
 const report=t=>{const out=$("data-status");out.textContent=tr(t);out.hidden=!t;};
 let working=false;const busy=value=>{working=value;$("backup").disabled=$("restore-backup").disabled=value;};
 $("restore-backup").onclick=()=>$("restore-file").click();
 $("restore-file").onchange=async e=>{const f=e.target.files[0];if(!f||working)return;busy(true);try{
  if((await NotesLocal.recordingEntries()).some(x=>x.parts))throw Error("Finish or discard unsaved recordings before restoring");
  if(!await AppUI.ask("Restore replaces Planner records and, if included, Points. Export your current backup first.",null,{title:"Restore backup",confirmLabel:"Restore"}))return;
  busy(true);report("Restoring…");const result=await LocalBackup.restore("Planner",f);
  await NotesLocal.clear("cache");await syncAudio();await loadState();
  report(result.notes+" "+tr("notes restored"));
 }catch(err){report(err.message);}finally{busy(false);e.target.value="";}};
 $("backup").onclick=async()=>{if(working)return;try{busy(true);report("Preparing backup…");const saved=await LocalBackup.save("Planner");report(saved?(window.PeaNative?.beginExport?"Backup exported.":"Backup download started."):"Export cancelled.");}catch(e){report(e.message);}finally{busy(false);}};
}
let reminderTestPending=false,reminderVersion=0,reminderTools=null;
const reminderState=PlannerReminderState.classify;
const reminderStates=PlannerReminderState.labels;
/** Open the reminder editor and reconcile committed note content without replacing cached assets with metadata. */
async function reminderPage(){
 const main=document.querySelector("main"),host=el("section",undefined,"reminder-page-host");
 const owner=params.get("owner"),id=params.get("id"),item=params.get("item"),from=params.get("from"),creating=params.get("new")==="1";
 const back=from==="note"&&owner?"/planner/edit/?id="+encodeURIComponent(owner):["task","event"].includes(from)&&owner?"/planner/"+(from==="task"?"tasks":"calendar")+"/?id="+encodeURIComponent(owner)+(item?"&item="+encodeURIComponent(item):""):params.has("date")?"/planner/calendar/":"/planner/reminders/";
 let record=null,original=null,kind="note",entry=null;
 if(owner){
  if(id){
   const rows=(await api("reminders",{})).reminders,row=rows.find(x=>x.note_id===owner&&x.id===id);
   if(!row)throw Error(tr("Reminder unavailable"));entry=row;kind=row.owner_kind||"note";
  }else if(creating&&["task","event"].includes(from))kind=from;
  else throw Error(tr("Reminder unavailable"));
  record=kind==="note"?await api("get",{id:owner,compact_assets:true}):(await api("planner_get",{id:owner})).record;
  if(id)original=(kind==="note"?record.blocks:record.reminders).find(b=>b.type==="reminder"&&b.id===id);
  if(id&&!original)throw Error(tr("Reminder unavailable"));
  if(item&&kind==="task"&&!record.items.some(x=>x.id===item))throw Error(tr("Record unavailable"));
 }else if(!creating)throw Error(tr("Reminder unavailable"));
 const itemId=original?.item||item,card=itemId&&record?.items?.find(x=>x.id===itemId),finished=kind==="task"&&(card?.status==="done"||record.items.length&&record.items.every(x=>x.status==="done"));
 const deadline=card?.deadline||(!item&&record?.deadline),stamp=deadline?new Date(deadline+"T09:00:00").getTime()/1000:0;
 const calendarDate=params.get("date"),calendarStamp=PlannerFields.validCivil(calendarDate)?new Date(calendarDate+"T09:00:00").getTime()/1000:0;
 const draft=original||{type:"reminder",id:crypto.randomUUID(),title:(card?.title||record?.title||"").slice(0,100),description:"",due:calendarStamp|| (stamp>Date.now()/1000?stamp:Math.ceil(Date.now()/60000)*60+300),repeat:"once",minutes:60,enabled:!finished};
 main.replaceChildren(host);const pageStatus=el("p",undefined,"planner-status");pageStatus.id="status";pageStatus.setAttribute("role","status");host.append(pageStatus);
 const bar=el("div",undefined,"topline reminder-page-heading"),head=el("h1",tr("Reminder"));bar.append(head);
 const exit=el("button");exit.type="button";AppIcons.set(exit,"arrow-left","Back");bar.prepend(exit);main.prepend(bar);
 const leave=()=>location.replace(back);
 const editor=ReminderEditor.open(draft,/** Commit the edited reminder through its owning note or planner record. */ async value=>{
  if(kind==="note"){
   const blocks=record?record.blocks.map(b=>b.type==="reminder"&&b.id===id?{...value,...(b.color?{color:b.color}:{})}:b):[value];
   const saved=await api("save",{id:record?.id||crypto.randomUUID(),revision:record?.revision||0,title:record?.title||"",folder:record?.folder||"",...(!record&&params.get("folder")?{reminder_folder:params.get("folder")}:{}) ,blocks,assets:[],compact_assets:true});
   // Merge metadata with any complete cached attachment bytes; never cache
   // a metadata-only response as an offline copy of a rich note.
   const cached=await NotesLocal.get("cache","note:"+saved.id).catch(()=>null);
   if(cached&&cached.revision===record?.revision){
    const assets=new Map((cached.assets||[]).map(a=>[a.id,a]));
    const merged=(saved.assets||[]).map(a=>assets.get(a.id)||a);
    if(merged.every(a=>a.stream||typeof a.data==="string"))await cacheCommit({...saved,assets:merged});
   }else if(!saved.assets?.length)await cacheCommit(saved);
  }else{
   await api("planner_save",{...record,reminders:[...record.reminders.filter(b=>b.id!==id),{...value,enabled:!finished&&value.enabled,...(original?.item||item?{item:original?.item||item}:{})}]});
  }
 },leave,{host});
 host.addEventListener("reminder-saved",leave,{once:true});
 exit.onclick=()=>editor.cancel();
 window.peaAppBack=()=>{editor.cancel();return true;};
 document.querySelectorAll("header a").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();editor.cancel();}));
 if(original){
  const flags=el("span",undefined,"reminder-record-flags"),actions=AppUI.menu(tr("Reminder actions"),[]);
  function drawFlags(){
   flags.replaceChildren();if(entry.pinned)flags.append(Planner.pinIcon());if(entry.hidden||entry.owner_hidden)flags.append(Planner.secretIcon());
   const pin=Planner.pinButton(entry.pinned,async pinned=>{await api("planner_collection",{kind:"reminder",owner,id,pinned});entry.pinned=pinned;drawFlags();});
   const secret=Planner.secretButton(entry.hidden,async hidden=>{await api("planner_reminder_privacy",{owner,id,hidden});entry.hidden=hidden;drawFlags();});
   const del=button("Delete permanently",async()=>{
    if(editor.busy())return;
    if(await AppUI.ask(tr("Delete this reminder?"))){await api("planner_delete_reminder",{owner,id,revision:record.revision,confirm:true});editor.finish();}
   });
   const replacement=AppUI.menu(tr("Reminder actions"),[pin,secret,del]);actions.lastChild.replaceChildren(...replacement.lastChild.children);
  }
  drawFlags();bar.append(flags,actions);
 }
}
async function reminderView(){
 const out=$("reminder-list"),epoch=++reminderVersion,data=await api("reminders",{}),now=Math.floor(Date.now()/1000);
 if(epoch!==reminderVersion)return;
 if(!reminderTools)reminderTools=Planner.collectionTools("Reminder views",[
  ["active","Active"],["all","All"],...Object.entries(reminderStates).map(([v,x])=>[v,x[1]]),["secret","Secret"]
 ],"active",reminderView,[["due","Scheduled time"],["recent","Most recent"],["title","Title"]],"reminder");

 const tools=reminderTools.state;
 const rows=data.reminders.filter(r=>{
  const st=reminderState(r,now);
  return PlannerReminderState.visible(r)&& (tools.scope==="all"||tools.scope==="pinned"&&r.pinned||tools.scope==="folder"&&r.folder===tools.folder)&&(tools.filter==="all"||tools.filter===st||tools.filter==="active"&&PlannerReminderState.active.includes(st)||tools.filter==="secret"&&(r.hidden||r.owner_hidden))
   &&[r.title,r.note_title,r.description].join(" ").toLocaleLowerCase().includes(tools.q.toLocaleLowerCase());
 });
 const time=r=>r.snooze??r.next_due??r.last_sent??r.due;
 rows.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||(tools.sort==="title"?(a.title||a.note_title).localeCompare(b.title||b.note_title):tools.sort==="recent"?time(b)-time(a):time(a)-time(b)));
 out.replaceChildren();
 for(const r of rows){
   const card=el("article",undefined,"note-row reminder-row app-list-row"),link=el("a",r.title||r.note_title,"app-list-title");link.href=Planner.reminderLink(r.note_id,r.id);
   const state=reminderState(r,now),glyph=el("span",undefined,"planner-row-state");const label=state==="completed"&&r.last_sent?"Sent":reminderStates[state][1];AppIcons.set(glyph,reminderStates[state][0],label);glyph.dataset.status=state;glyph.setAttribute("role","img");link.prepend(glyph);card.append(link);
   const due=r.snooze??r.next_due,details=due!=null?stamp(due*1000):r.last_sent?stamp(r.last_sent*1000):"";
   const meta=Planner.collectionMeta({context:r.title&&r.note_title!==r.title?r.note_title:null,date:details});
   meta.classList.add("note-meta");
   const flags=el("span",undefined,"note-title-flags");
   if(r.pinned)flags.append(Planner.pinIcon());if(r.hidden||r.owner_hidden)flags.append(Planner.secretIcon());
   if(flags.childElementCount)link.prepend(flags);
   card.append(meta);
   const actions=[Planner.pinButton(r.pinned,async pinned=>{await api("planner_collection",{kind:"reminder",owner:r.note_id,id:r.id,pinned});await reminderView();}),Planner.secretButton(r.hidden,async hidden=>{await api("planner_reminder_privacy",{owner:r.note_id,id:r.id,hidden});await reminderView();}),button("Delete permanently",async()=>{
    if(await AppUI.ask(tr("Delete this reminder?"))){await api("planner_delete_reminder",{owner:r.note_id,id:r.id,revision:r.owner_revision,confirm:true});await reminderView();}
   })];
   if(r.enabled&&due!=null){
    const schedule=button("Reminder actions",async()=>{
     const op=await AppUI.choose(tr("Reminder actions"),[{value:"snooze",label:tr("Snooze 10 min")},{value:"complete",label:tr("Done")}],"");
     if(op!==null){await api("reminder_control",{note_id:r.note_id,id:r.id,operation:op,occurrence:due});await reminderView();}
    });
    AppIcons.set(schedule,"clock-rotate-left","Reminder actions");schedule.classList.add("reminder-schedule-action");card.append(schedule);
   }
   const menu=actionMenu("Reminder actions",actions);card.append(menu);Planner.holdRow(card,link,menu);
   out.append(card);
 }
 if(!rows.length)out.append(el("p",tr("No reminders."),"notes-muted"));
 status("");
 const testNotification=()=>api("reminder_test",{}).then(()=>status("TEST REQUESTED")).catch(e=>status(e.message));
 const native=window.PeaNative;
 if(!$("planner-settings").dataset.reminderSettings){
  $("planner-settings").dataset.reminderSettings="true";
  $("planner-settings").onclick=()=>ViewSettings.open();
  ViewSettings.register(()=>({title:tr("Reminders"),rows:()=>{
   const panel=$("reminder-diagnostics-panel");panel.hidden=false;
   const general=button("Planner settings",()=>location.assign(ViewSettings.destination("/planner/settings/")));
   return [ViewSettings.group(tr("Notification diagnostics"),[ViewSettings.host(panel)]),ViewSettings.group("",[general])];
  },after:()=>{$("reminder-diagnostics-panel").hidden=true;}}));
 }
 function capabilities(){if(!native)return;const ready=native.notificationsReady(),exact=native.exactAlarmsReady();$("notification-permissions").hidden=ready&&exact;$("notification-status").textContent=!ready?"Notifications disabled. Enable them to receive reminders.":"Precise alarms disabled. Android may delay reminders.";$("enable-notifications").hidden=$("notification-settings").hidden=ready;$("precise-alarms").hidden=exact;if(ready&&reminderTestPending){reminderTestPending=false;testNotification();}}
 window.peaReminderCapabilities=capabilities;
 if(native){$("enable-notifications").onclick=()=>native.requestNotifications();$("notification-settings").onclick=()=>native.notificationSettings();$("precise-alarms").onclick=()=>native.requestExactAlarms();capabilities();}
 window.peaNotificationPermission=ok=>{if(!ok){reminderTestPending=false;status("Notifications disabled");}capabilities();};
 $("test-notification").onclick=()=>{if(native&&!native.notificationsReady()){reminderTestPending=true;native.requestNotifications();return;}testNotification();};
}
/** Show locked folders only as fingerprint targets, never as move destinations. */
async function folderView(){
 await loadState();
 const out=$("folder-links"),tags=$("tag-links");out.replaceChildren();Planner.fingerprintRows(out,state.protected_folders);if(!state.folders.length&&!state.protected_folders?.length)out.append(el("p",tr("No folders."),"notes-muted"));
 for(const f of state.folders){
  const row=el("div",undefined,"collection-row"),link=collection(f.name,f.count,"/planner/?folder="+encodeURIComponent(f.id));
  if(f.fingerprint)link.prepend(AppIcons.svg("fingerprint"));
  const menu=actionMenu("Folder actions",[...Planner.fingerprintButtons("folder",f),button("RENAME",async()=>{const name=await AppUI.ask("Folder name",f.name,{title:"Rename folder",maxLength:100,confirmLabel:"Save"});if(name?.trim()){await api("folder",{operation:"rename",id:f.id,name});await folderView();}}),button("DELETE",async()=>{if(await AppUI.ask("Its notes will remain in Notes.",null,{title:"Delete folder",confirmLabel:"Delete"})){await api("folder",{operation:"delete",id:f.id});await folderView();}})]);
  row.append(link,menu);Planner.holdRow(row,link,menu);out.append(row);
 }

 tags.replaceChildren();if(state.tags?.length){tags.append(el("h2",tr("Tags")));for(const t of state.tags)tags.append(collection("#"+t.name,t.count,"/planner/?tag="+encodeURIComponent(t.name)));}
 status(offline?"OFFLINE":"");
}
function setupNotesControls(){
 const descriptions={
 all:["All notes","Browse all saved notes."],folders:["Folders","Browse notes by folder or tag."],search:["Search","Find notes by title, text or tags."],reminders:["Reminders","Review upcoming, overdue and completed reminders."],settings:["Settings","Change editor preferences and manage backups."],
 pinned:["Pinned notes","Show only pinned notes."],unfiled:["Unfiled notes","Show notes that do not belong to a folder."]
 };
 for(const b of document.querySelectorAll("button[data-route]:not([data-planner-section],#planner-settings)")){
  b.onclick=()=>{location.assign(b.dataset.route);};
  const d=descriptions[b.dataset.noteFilter]||(b.id==="new-reminder"?["New reminder","Create a note with a scheduled reminder."]:["New","Create a note, task or project."]);
  AppUI.explain(b,...d);
 }
 const definitions={
 "folder-up":["Parent folder","Return to Folders."],"note-sort":["Sort notes",()=>tr("Choose the ordering of notes.")+" "+($("sort")?.selectedOptions[0]?.textContent||"")],
 "add-folder":["Add folder","Create a folder for organizing notes."],"more":["More notes","Load the next group of notes."],"reminder-diagnostics":["Notification diagnostics","Show notification testing controls."],"test-notification":["Test notification","Request a test notification without changing reminders."],
 backup:["Export backup","Export Planner, Points."],"restore-backup":["Restore backup","Restore Planner and, if included, Points after confirmation."],
 back:["Back to notes","Return to the originating notes view."],"page-actions":["Page actions","Open commands and information for this note."],"add-block":["Add block","Insert a new block in this note."],duplicate:["Duplicate","Create a separate copy of the note."],history:["History","Inspect earlier saved versions of this note."],"save-template":["Save as template","Save the current note as a reusable template."],
 delete:["Delete permanently","Delete this note permanently after confirmation."]
 };
 for(const [id,d] of Object.entries(definitions))AppUI.explain($(id),...d);
 if($("folder-up"))$("folder-up").onclick=()=>location.assign("/planner/folders/");
}
setupNotesControls();
if($("new-note"))$("new-note").onclick=()=>{
 rememberList();try{sessionStorage.setItem("notes-return",location.pathname+location.search);}catch{}
 location.assign("/planner/edit/"+(params.has("folder")?"?folder="+encodeURIComponent(params.get("folder")):""));
};

if($("planner-examples"))$("planner-examples").onclick=async()=>{try{const result=await api("planner_examples",{});status(result.created.length+" "+tr("examples added"));await loadState();}catch(e){status(e.message);}};
if($("planner-laptop-connect")){const b=$("planner-laptop-connect");b.disabled=!window.PeaNative?.laptopOpen;b.onclick=()=>window.PeaNative.laptopOpen();}
if($("planner-laptop-settings"))$("planner-laptop-settings").onclick=()=>Planner.laptopSettings().catch(e=>status(e.message));
/** Start the selected Planner view behind its recovery barrier. */
(async()=>{try{
 try{document.body.dataset.noteFont=localStorage.getItem("notes-font")||"normal";}catch{}
 collections();
 // Layout depends on the route, not on asynchronous database or audio work.
 // Commit the final toolbar geometry before the first await.
 if(noteListView){
  const sort=$("sort");
  const initialSort=params.get("sort")||listPosition?.sort;if([...sort.options].some(o=>o.value===initialSort))sort.value=initialSort;
  if(params.has("tag"))document.querySelector("h1").textContent="#"+params.get("tag");
  else if(scope==="pinned")document.querySelector("h1").textContent=tr("Pinned");

  if($("search"))$("search").value=params.has("q")?params.get("q"):(listPosition?.q||"");
 }
 const freshEditor=view==="edit"&&!params.has("id");
 let initialReads=null;
 const startReads=noteListView?()=>{
  const query=listQuery();
  initialReads={state:preloadRead("state"),list:{key:"list:"+JSON.stringify(query),response:preloadRead("list",query)}};
 }:null;
 if(!freshEditor)try{
  if(await syncAudio(startReads))initialReads=null;
 }catch(e){initialReads=null;if(!offline)throw e;}
 // No duplicate reads in the ordinary startup path. If recovery had to
 // reconcile a newly learned deletion or replay a write, fetch fresh state
 // after reconciliation so a preloaded response cannot resurrect stale content.
 if(noteListView&&!initialReads&&!offline)startReads();
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncAudio().catch(()=>{});});
 window.addEventListener("online",()=>syncAudio().catch(()=>{}));
 const paths={list:"/planner/",search:"/planner/search/",folders:"/planner/folders/",reminders:"/planner/reminders/",edit:"/planner/",settings:"/planner/settings/"};
 for(const a of document.querySelectorAll(".notes-nav a")){a.removeAttribute("aria-current");if(a.getAttribute("href")===paths[view])a.setAttribute("aria-current","page");}
 if(view==="list"||view==="search"){
  await loadState(initialReads?.state);if(params.has("folder")){document.querySelector("h1").textContent=state.folders.find(f=>f.id===params.get("folder"))?.name||"Folder";}
  if($("search")){
   let debounce;
   $("search").oninput=/** Debounce display updates without retaining partial search keys. */ ()=>{
    clearTimeout(debounce);debounce=setTimeout(/** Refresh current typed text only. */ ()=>list(true).catch(e=>status(e.message)),200);
   };
   $("search").onkeydown=/** Enter explicitly commits the search for offline use. */ e=>{
    if(e.key!=="Enter"||e.isComposing)return;
    e.preventDefault();clearTimeout(debounce);list(true,null,true).catch(/** Surface storage or rendering errors. */ err=>status(err.message));
   };
  }
  const sort=$("sort"),sortButton=$("note-sort");
  const sortLabel=()=>sortButton.setAttribute("aria-label",tr("Sort notes")+": "+tr(sort.selectedOptions[0]?.textContent||""));
  const syncSort=sortLabel;
  sort.onchange=()=>{syncSort();list(true).catch(e=>status(e.message));};syncSort();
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
  await list(true,initialReads?.list,params.has("q"));
  if(listPosition){
   const wanted=Math.min(240,Math.max(40,Number(listPosition.count)||40));
   while(offset<wanted&&!$("more").hidden){const before=offset;await list(false);if(offset<=before)break;}
  }
  await revealNoteList();
  listRestoring=false;
  const sync=async()=>{await syncAudio();await loadState();if(!offline)await list();};
  window.addEventListener("online",()=>sync().catch(()=>{}));setInterval(()=>{if(!document.hidden&&offline)sync().catch(()=>{});},20000);
 }else if(view==="edit"){
  if(freshEditor){
   state=await NotesLocal.get("cache","state").catch(()=>null)||state;
   await editor();
   loadState().then(()=>{if(ready)options($("folder"),false,$("folder").value);}).catch(()=>{});
   syncAudio().catch(()=>{});
  }else{await loadState();await editor();}
 }else if(view==="folders")await folderView();else if(view==="reminders"&&(params.has("new")||params.has("id"))){await reminderPage();}else if(view==="reminders"){await loadState();await reminderView();setInterval(()=>{if(!document.hidden&&!document.querySelector(".row-menu[open],dialog[open],.planner-context-row[data-holding]"))reminderView().catch(e=>status(e.message));},30000);}else await settings();
}catch(e){
 if(view==="edit"&&!ready){
  const message=tr("Unable to open note.")+" "+tr(e.message||"Server unavailable");
  $("status").hidden=false;$("status").textContent=message;AppUI.report($("status"),message);
  $("retry-editor").hidden=false;
  $("retry-editor").onclick=/** Restart the entire recovery sequence before permitting edits. */ ()=>location.reload();
 }else status(e.message);
 if(noteListView)await revealNoteList();
}})();
