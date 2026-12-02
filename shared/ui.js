"use strict";
const AppUI=(()=>{
 function formatTime(s,precision=3){const ms=Math.round(Math.max(0,Number.isFinite(s)?s:0)*1000);return Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0")+(precision?"."+String(ms%1000).padStart(3,"0"):"");}
 function parseTime(value){
  const text=value.trim().replace(",",".");
  if(/^\d+(?:\.\d{1,3})?$/.test(text))return Number(text);
  const match=text.match(/^(?:(\d+):)?(\d+):([0-5]?\d)(?:\.(\d{1,3}))?$/);
  if(!match||match[1]&&Number(match[2])>=60)return NaN;
  return Number(match[1]||0)*3600+Number(match[2])*60+Number(match[3])+Number("0."+(match[4]||"0"));
 }
 function nearingLimit(bytes,chunk,limit){return bytes+Math.max(64*1024,2*chunk)>=limit;}
 let nativeExport=null;
 async function download(blob,name){
  if(typeof window!=="undefined"&&window.PeaNative?.beginExport){
   if(nativeExport)throw Error("Another export is in progress.");
   const token=PeaNative.beginExport(name,blob.type||"application/octet-stream",blob.size);
   if(!token)throw Error("Unable to start export.");
   // Register immediately, before the first asynchronous Blob read.
   // A single owner protects preparation as well as picker completion.
   const pending={token,phase:"preparing",resolve:null,reject:null};
   nativeExport=pending;
   try{
    for(let offset=0;offset<blob.size;offset+=262144){
     const bytes=new Uint8Array(await blob.slice(offset,offset+262144).arrayBuffer());
     if(nativeExport!==pending)return false;
     let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
     if(!PeaNative.appendExport(token,btoa(binary)))throw Error("Unable to prepare export.");
    }
    if(nativeExport!==pending)return false;
    return await new Promise((resolve,reject)=>{
     pending.phase="waiting";pending.resolve=resolve;pending.reject=reject;
     if(!PeaNative.finishExport(token))reject(Error("Unable to open export."));
    });
   }catch(error){
    if(nativeExport!==pending&&pending.phase==="abandoned")return false;
    PeaNative.cancelExport(token);throw error;
   }finally{if(nativeExport===pending)nativeExport=null;}
  }
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);return true;
 }
 if(typeof window!=="undefined"){
  window.peaDownloadComplete=(token,ok,message)=>{
   if(nativeExport?.token!==token||nativeExport.phase!=="waiting")return;
   const pending=nativeExport;nativeExport=null;
   if(ok)pending.resolve(true);else if(message==="Export cancelled.")pending.resolve(false);else pending.reject(Error(message));
  };
  window.addEventListener("pagehide",()=>{
   const pending=nativeExport;if(!pending)return;
   nativeExport=null;pending.phase="abandoned";
   try{PeaNative.cancelExport(pending.token);}finally{pending.resolve?.(false);}
  });
 }
 function offerOriginal(dialog,status,blob,name){
  const link=document.createElement("a"),url=URL.createObjectURL(blob);
  link.href=url;link.download=name;AppIcons.set(link,"download","Save original recording",true);
  if(window.PeaNative?.beginExport)link.onclick=async e=>{e.preventDefault();try{await download(blob,name);}catch(error){status.textContent=error.message;}};
  status.replaceChildren(document.createTextNode("Save the original recording. "),link);
  const dispose=()=>{link.remove();URL.revokeObjectURL(url);};dialog.addEventListener("close",dispose,{once:true});return dispose;
 }
 function number(key,fallback,min,max){
  try{const value=localStorage.getItem(key),n=Number(value);return value!==null&&Number.isInteger(n)&&n>=min&&n<=max?n:fallback;}catch{return fallback;}
 }
 let notice=null;
 function dismiss(){
  if(!notice)return;
  notice.source.classList.remove("app-status-obscured");
  notice.element.remove();notice=null;
 }
 function report(source,text){
  if(notice?.source===source)dismiss();
  if(!text)return;
  const modal=[...document.querySelectorAll("dialog[open]")].at(-1);
  const rect=source.getBoundingClientRect();
  if((!modal||modal.contains(source))&&rect.bottom>0&&rect.top<innerHeight&&!source.hidden)return;
  dismiss();
  const element=document.createElement("div"),message=document.createElement("span"),close=document.createElement("button");
  element.className="app-notice";element.setAttribute("role","status");message.textContent=typeof tr==="function"?tr(text):text;
  close.type="button";AppIcons.set(close,"xmark","Dismiss message");close.onclick=dismiss;
  element.append(message,close);(modal||document.body).append(element);
  source.classList.add("app-status-obscured");notice={source,element};
  if(modal)modal.addEventListener("close",()=>{if(notice?.element===element)dismiss();},{once:true});
 }
 function menu(label,buttons){
  const details=document.createElement("details"),summary=document.createElement("summary"),panel=document.createElement("div");
  details.className="app-action-menu";panel.className="app-menu app-menu-panel";AppIcons.set(summary,"ellipsis",label);
  for(const button of buttons){
   const label=button.getAttribute("aria-label")||button.textContent;
   if(button.classList.contains("icon-only")){button.classList.remove("icon-only");button.classList.add("icon-label");button.append(document.createTextNode(label));}
   panel.append(button);
  }
  details.append(summary,panel);
  panel.addEventListener("click",e=>{if(e.target.closest("button"))details.open=false;});
  return details;
 }
 if(typeof document!=="undefined"&&document.addEventListener){
  document.addEventListener("click",e=>{for(const menu of document.querySelectorAll(".app-action-menu[open]"))if(!menu.contains(e.target))menu.open=false;});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")for(const menu of document.querySelectorAll(".app-action-menu[open]")){menu.open=false;menu.firstElementChild.focus();}});
  document.addEventListener("toggle",e=>{if(e.target.open&&e.target.matches?.(".app-action-menu"))for(const menu of document.querySelectorAll(".app-action-menu[open]"))if(menu!==e.target)menu.open=false;},true);
 }
 // Shared, theme-aware dialogs for local app interactions.
 function ask(message,value=null,{title="",maxLength=240,confirmLabel="Confirm",inputMode="text"}={}){
  if(typeof tr==="function"){message=tr(message);title=tr(title);confirmLabel=tr(confirmLabel);}
  return new Promise(resolve=>{
   const dialog=document.createElement("dialog"),form=document.createElement("form"),head=document.createElement("div"),heading=document.createElement("h2"),close=document.createElement("button"),body=document.createElement("div"),actions=document.createElement("div"),ok=document.createElement("button");
   dialog.className="app-question";dialog.setAttribute("aria-label",title||message);
   head.className="app-dialog-head";heading.textContent=title||(value===null?(typeof tr==="function"?tr("Confirm"):"Confirm"):message);
   close.type="button";AppIcons.set(close,"xmark","Cancel");close.onclick=()=>dialog.close();
   head.append(heading,close);form.append(head);
   let input=null;
   if(value!==null){
    const label=document.createElement("label");label.className="app-field";label.textContent=title?message:(typeof tr==="function"?tr("Name"):"Name");
    input=document.createElement("input");input.type="text";input.inputMode=inputMode;input.maxLength=maxLength;input.autocomplete="off";input.value=value;label.append(input);form.append(label);
   }else{body.textContent=message;body.className="app-question-message";form.append(body);}
   actions.className="action-group app-question-actions";ok.type="submit";AppIcons.set(ok,"check",confirmLabel,true);actions.append(ok);form.append(actions);dialog.append(form);document.body.append(dialog);
   let answer=null;form.onsubmit=e=>{e.preventDefault();answer=input?input.value:true;dialog.close();};
   dialog.addEventListener("close",()=>{dialog.remove();resolve(answer);},{once:true});
   dialog.showModal();if(input){input.focus();input.select();}
  });
 }
 // A single theme-aware choice dialog, including nested modal workflows.
 function choose(title,options,selected=""){
  return new Promise(resolve=>{
   const dialog=document.createElement("dialog"),head=document.createElement("div"),h=document.createElement("h2"),close=document.createElement("button"),list=document.createElement("div");
   dialog.className="app-choice-dialog";dialog.setAttribute("aria-label",title);head.className="app-dialog-head";h.textContent=title;
   close.type="button";AppIcons.set(close,"xmark","Cancel");close.onclick=()=>dialog.close();head.append(h,close);list.className="app-choice-list";
   let answer=null,focus=null;
   for(const option of options){
    const row=document.createElement("button");row.type="button";row.className="app-choice-row";row.textContent=option.label;row.disabled=!!option.disabled;
    row.setAttribute("aria-pressed",String(option.value===selected));if(option.value===selected&&!row.disabled)focus=row;
    row.onclick=()=>{answer=option.value;dialog.close();};list.append(row);
   }
   dialog.append(head,list);lightDismiss(dialog);document.body.append(dialog);
   dialog.addEventListener("close",()=>{dialog.remove();resolve(answer);},{once:true});
   dialog.showModal();(focus||list.querySelector("button:not(:disabled)")||close).focus();
  });
 }
 // Existing select elements remain the source of truth for application
 // state, persistence, form submission and change handlers. They are never
 // presented as native dropdowns. Hidden backing selects already paired
 // with a bespoke visual selector are deliberately left alone.
 const managed=new WeakMap(),segmented=new Set(["game-speed","game-sensitivity","pref-layout","font-size","scan-retail","card-ecc","code-ecc"]);
 function selectionLabel(n){
  const explicit=n.getAttribute("aria-label");if(explicit)return explicit;
  const label=n.labels?.[0];if(label){const copy=label.cloneNode(true);copy.querySelectorAll("select,input,button,.app-selection").forEach(x=>x.remove());const text=copy.textContent.trim();if(text)return text;}
  return typeof tr==="function"?tr("Choose"):"Choose";
 }
 function choiceOptions(n){return [...n.options].map(o=>({value:o.value,label:o.textContent,disabled:o.disabled||!!o.closest("optgroup[disabled]")}));}
 function watchValue(n,key,refresh){
  const p=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n),key);
  if(!p?.get||!p.set)return;
  Object.defineProperty(n,key,{configurable:true,get(){return p.get.call(this);},set(value){p.set.call(this,value);refresh();}});
 }
 function applyChoice(n,value){
  if(!n.isConnected||n.disabled||n.closest("[hidden]")||value===null||!choiceOptions(n).some(o=>o.value===value&&!o.disabled)||n.value===value)return;
  n.value=value;n.dispatchEvent(new Event("input",{bubbles:true}));n.dispatchEvent(new Event("change",{bubbles:true}));
 }
 function attachSelect(n){
  if(managed.has(n)||n.hidden||n.multiple)return;
  const box=document.createElement("span"),tabs=segmented.has(n.id),label=selectionLabel(n);
  box.className="app-selection "+(tabs?"app-segments":"app-selection-launch");box.setAttribute("role","group");box.setAttribute("aria-label",label);n.classList.add("app-select-backing");n.after(box);
  if(tabs&&n.parentElement.matches(".settings-row"))n.parentElement.classList.add("app-segment-setting");
  let signature="",opening=false;
  function refresh(){
   if(!n.isConnected)return;
   const options=choiceOptions(n),sig=JSON.stringify([options,n.value,n.disabled,n.hidden]);
   box.hidden=n.hidden;
   if(signature===sig)return;signature=sig;
   if(tabs){
    // Reuse focusable controls when only value/disabled state changes.
    if(box.children.length!==options.length||options.some((o,i)=>box.children[i]?.dataset.choice!==o.value||box.children[i]?.textContent!==o.label)){
     box.replaceChildren(...options.map(o=>{const b=document.createElement("button");b.type="button";b.dataset.choice=o.value;b.textContent=o.label;b.onclick=()=>applyChoice(n,o.value);return b;}));
    }
    options.forEach((o,i)=>{const b=box.children[i];b.disabled=n.disabled||o.disabled;b.setAttribute("aria-pressed",String(n.value===o.value));});
   }else{
    let b=box.firstElementChild;
    if(!b){b=document.createElement("button");b.type="button";b.className="app-selection-button";b.setAttribute("aria-haspopup","dialog");b.onclick=async()=>{if(opening||n.disabled)return;opening=true;try{applyChoice(n,await choose(selectionLabel(n),choiceOptions(n),n.value));}finally{opening=false;}};box.append(b);}
    b.textContent=options.find(o=>o.value===n.value)?.label||"—";b.setAttribute("aria-label",label+": "+b.textContent);b.disabled=n.disabled||!options.length;
   }
  }
  managed.set(n,refresh);watchValue(n,"value",refresh);watchValue(n,"selectedIndex",refresh);
  n.addEventListener("input",refresh);n.addEventListener("change",refresh);refresh();
 }
 function attachDate(n){
  if(managed.has(n)||n.hidden)return;
  const b=document.createElement("button");b.type="button";b.className="app-selection-button app-date-button";b.setAttribute("aria-haspopup","dialog");
  n.classList.add("app-select-backing");n.after(b);
  function refresh(){b.textContent=n.value||"—";b.disabled=n.disabled;b.hidden=n.hidden;b.setAttribute("aria-label",selectionLabel(n)+": "+b.textContent);}
  b.onclick=async()=>{
   const initial=n.value,answer=await calendar(selectionLabel(n),initial,n.min,n.max);
   if(answer===null||!n.isConnected||n.disabled||n.closest("[hidden]")||n.value!==initial)return;
   n.value=answer;n.dispatchEvent(new Event("input",{bubbles:true}));n.dispatchEvent(new Event("change",{bubbles:true}));
  };
  managed.set(n,refresh);watchValue(n,"value",refresh);n.addEventListener("change",refresh);refresh();
 }
 function calendar(title,value,min="",max=""){
  return new Promise(resolve=>{
   const date=value?new Date(value+"T12:00:00"):new Date(),month=new Date(date.getFullYear(),date.getMonth(),1),dialog=document.createElement("dialog"),head=document.createElement("div"),h=document.createElement("h2"),close=document.createElement("button"),nav=document.createElement("div"),prev=document.createElement("button"),next=document.createElement("button"),caption=document.createElement("span"),grid=document.createElement("div");
   dialog.className="app-choice-dialog";dialog.setAttribute("aria-label",title);head.className="app-dialog-head";h.textContent=title;close.type=prev.type=next.type="button";
   AppIcons.set(close,"xmark","Cancel");AppIcons.set(prev,"chevron-left","Previous month");AppIcons.set(next,"chevron-right","Next month");
   close.onclick=()=>dialog.close();prev.onclick=()=>{month.setMonth(month.getMonth()-1);draw();};next.onclick=()=>{month.setMonth(month.getMonth()+1);draw();};
   head.append(h,close);nav.className="app-calendar-nav";nav.append(prev,caption,next);grid.className="app-calendar-grid";let answer=null;
   function draw(){
    const locale=typeof PeaLanguage!=="undefined"?PeaLanguage.locale():undefined;
    caption.textContent=month.toLocaleDateString(locale,{month:"long",year:"numeric"});grid.replaceChildren();
    for(let i=0;i<7;i++){const span=document.createElement("span");span.textContent=new Date(2024,0,1+i).toLocaleDateString(locale,{weekday:"narrow"});grid.append(span);}
    for(let i=0;i<(month.getDay()+6)%7;i++)grid.append(document.createElement("span"));
    for(let day=1;day<=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();day++){
     const d=new Date(month.getFullYear(),month.getMonth(),day),key=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(day).padStart(2,"0")].join("-"),b=document.createElement("button");
     b.type="button";b.textContent=String(day);b.disabled=!!(min&&key<min||max&&key>max);b.setAttribute("aria-pressed",String(key===value));b.setAttribute("aria-label",d.toLocaleDateString(locale,{dateStyle:"full"}));b.onclick=()=>{answer=key;dialog.close();};grid.append(b);
    }
   }
   draw();dialog.append(head,nav,grid);dialog.classList.add("app-calendar-dialog");lightDismiss(dialog);document.body.append(dialog);dialog.addEventListener("close",()=>{dialog.remove();resolve(answer);},{once:true});dialog.showModal();
  });
 }
 if(typeof document!=="undefined"){
  const selector="select:not([hidden]),input[type=date]:not([hidden])";
  function scan(root){if(root.matches?.(selector))root.tagName==="SELECT"?attachSelect(root):attachDate(root);for(const n of root.querySelectorAll?.(selector)||[])n.tagName==="SELECT"?attachSelect(n):attachDate(n);}
  function init(){
   scan(document);
   const observer=new MutationObserver(records=>{
    const dirty=new Set();
    for(const r of records){
     const n=r.target.nodeType===1?r.target:r.target.parentElement,source=n?.closest("select,input[type=date]");
     if(source){if(managed.has(source))dirty.add(source);else if(source.matches(selector))scan(source);}
     if(r.type==="childList")for(const a of r.addedNodes)if(a.nodeType===1)scan(a);
    }
    for(const n of dirty)managed.get(n)?.();
   });
   observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["hidden","disabled","selected","value","label"]});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
 }
 async function discard(edited){return !edited||!!(await ask("Discard unsaved edits?"));}
 // When a hold opens a dialog under the finger, Android/Chromium may
 // retarget the eventual synthetic click to a button in that dialog.
 // Consume that click globally, but disarm on a new intentional press.
 let heldClick=false;
 if(typeof document!=="undefined"){
  document.addEventListener("pointerdown",()=>{heldClick=false;},true);
  document.addEventListener("click",e=>{
   if(!heldClick)return;
   heldClick=false;
   if(e.detail!==0||e.pointerType==="touch"){e.preventDefault();e.stopImmediatePropagation();}
  },true);
 }
 // Context actions on touch hold, mouse context menu and keyboard.
 function holdAction(node,callback){
  let timer=0,point=null,suppressed=false;
  const cancel=()=>{clearTimeout(timer);timer=0;point=null;};
  const open=()=>{if(point)heldClick=true;cancel();suppressed=true;callback();};
  node.addEventListener("pointerdown",e=>{
   cancel();const control=e.target.closest("button,a,input,select,textarea,summary");if(control&&control!==node)return;
   suppressed=false;if(e.isPrimary&&e.button===0){point=[e.clientX,e.clientY];timer=setTimeout(open,500);}
  });
  node.addEventListener("pointermove",e=>{if(point&&Math.hypot(e.clientX-point[0],e.clientY-point[1])>10)cancel();});
  for(const name of ["pointerup","pointercancel","pointerleave","lostpointercapture"])node.addEventListener(name,cancel);
  node.addEventListener("touchstart",e=>{if(e.touches.length!==1)cancel();},{passive:true});
  node.addEventListener("contextmenu",e=>{e.preventDefault();if(!suppressed)open();});
  node.addEventListener("keydown",e=>{if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"){e.preventDefault();open();}});
  node.addEventListener("click",e=>{if(suppressed&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();suppressed=false;}},true);
  node.setAttribute("aria-haspopup","dialog");
  return cancel;
 }
 // Reusable opt-in purpose explanations. No global bindings on document text.
 let helpDialog,helpTitle,helpBody;
 const helpBound=new WeakSet(),activeHolds=new Set();
 function lightDismiss(dialog){
  let pressed=false;
  const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);};
  dialog.addEventListener("pointerdown",e=>{pressed=e.isPrimary&&e.button===0&&outside(e);});
  dialog.addEventListener("pointercancel",()=>{pressed=false;});
  dialog.addEventListener("click",e=>{const close=pressed&&outside(e);pressed=false;if(close){e.preventDefault();dialog.close();}});
 }
 function explain(node,title,description,afterClose){
  if(!node||helpBound.has(node))return node;
  helpBound.add(node);node.setAttribute("aria-description",tr("hold for explanation"));node.classList.add("app-explain");
  const stop=holdAction(node,()=>{
   const modal=document.activeElement?.closest("dialog[open]")||[...document.querySelectorAll("dialog[open]")].at(-1);
   if(document.hidden||!node.isConnected||(modal&&!modal.contains(node)))return;
   if(!helpDialog){
    helpDialog=document.createElement("dialog");helpDialog.id="app-icon-help";helpDialog.setAttribute("aria-labelledby","app-help-title");
    const head=document.createElement("div"),close=document.createElement("button");head.className="app-dialog-head";
    helpTitle=document.createElement("h2");helpTitle.id="app-help-title";close.type="button";AppIcons.set(close,"xmark","Close explanation");close.onclick=()=>helpDialog.close();
    helpBody=document.createElement("p");head.append(helpTitle,close);helpDialog.append(head,helpBody);lightDismiss(helpDialog);
   }
   helpTitle.textContent=tr(typeof title==="function"?title():title);helpBody.textContent=tr(typeof description==="function"?description():description);
   document.body.append(helpDialog);
   if(afterClose)helpDialog.addEventListener("close",afterClose,{once:true});
   helpDialog.showModal();
  });
  node.addEventListener("pointerdown",e=>{if(e.isPrimary&&e.button===0)activeHolds.add(stop);});
  return node;
 }
 if(typeof document!=="undefined"){
  const cancelHolds=()=>{for(const stop of activeHolds)stop();activeHolds.clear();};
  for(const name of ["pointerup","pointercancel","scroll"])document.addEventListener(name,cancelHolds,name==="scroll");
  document.addEventListener("pointerdown",e=>{if(!e.isPrimary)cancelHolds();},true);
  document.addEventListener("visibilitychange",()=>{cancelHolds();if(document.hidden&&helpDialog?.open)helpDialog.close();});
  window.addEventListener("pagehide",cancelHolds);
 }
 // Bounded numeric selector with exact custom entry, preserving backing field
 // and existing validation/change semantics. No writes on preview or cancel.
 function bounded(field,{title,presets,format=n=>String(n),help="",unit=""}){
  field.hidden=true;field.setAttribute("aria-label",tr(title));
  const box=document.createElement("div");box.className="app-bounded";box.setAttribute("role","group");box.setAttribute("aria-label",tr(title));
  const create=(icon,label)=>{const b=document.createElement("button");b.type="button";if(icon)AppIcons.set(b,icon,label);return b;};
  const prev=create("chevron-left","Previous preset"),pick=create(),next=create("chevron-right","Next preset");
  pick.className="app-bounded-value";pick.setAttribute("aria-haspopup","dialog");box.append(prev,pick,next);field.after(box);
  const values=()=>[...new Set([...presets,field.valueAsNumber])].filter(n=>Number.isFinite(n)&&n>=+field.min&&n<=+field.max).sort((a,b)=>a-b);
  function refresh(){const v=field.valueAsNumber;pick.textContent=Number.isFinite(v)?format(v):"—";pick.setAttribute("aria-label",tr(title)+": "+pick.textContent);prev.disabled=!values().some(n=>n<v);next.disabled=!values().some(n=>n>v);}
  function set(v){if(!Number.isInteger(v)||v<+field.min||v>+field.max||v===field.valueAsNumber)return;field.value=String(v);field.dispatchEvent(new Event("input",{bubbles:true}));field.dispatchEvent(new Event("change",{bubbles:true}));refresh();}
  prev.onclick=()=>{const v=values().filter(n=>n<field.valueAsNumber).at(-1);if(v!==undefined)set(v);};
  next.onclick=()=>{const v=values().find(n=>n>field.valueAsNumber);if(v!==undefined)set(v);};
  let choosing=false;
  pick.onclick=async()=>{
   if(choosing)return;choosing=true;
   try{
    const answer=await choose(tr(title),[...values().map(n=>({value:String(n),label:format(n)})),{value:"custom",label:tr("Custom")}],field.value);
    if(answer===null)return;
    if(answer!=="custom"){set(Number(answer));return;}
    // A real numeric editor keeps invalid values editable until corrected.
    const d=document.createElement("dialog"),form=document.createElement("form"),head=document.createElement("div"),h=document.createElement("h2"),close=create("xmark","Cancel"),label=document.createElement("label"),input=document.createElement("input"),ok=create("check","Confirm");
    d.className="app-choice-dialog app-bounded-custom";head.className="app-dialog-head";h.textContent=tr(title);close.onclick=()=>d.close();head.append(h,close);
    label.textContent=tr("Custom")+" · "+field.min+"–"+field.max+(unit?" "+tr(unit):"");input.type="number";input.inputMode="numeric";input.min=field.min;input.max=field.max;input.step="1";input.required=true;input.value=field.value;label.append(input);ok.type="submit";form.append(head,label,ok);d.append(form);
    await new Promise(resolve=>{form.onsubmit=e=>{e.preventDefault();if(!input.checkValidity()||!Number.isInteger(input.valueAsNumber))return;set(input.valueAsNumber);d.close();};d.addEventListener("close",()=>{d.remove();resolve();},{once:true});document.body.append(d);d.showModal();input.focus();input.select();});
   }finally{choosing=false;if(pick.isConnected)pick.focus({preventScroll:true});}
  };
  if(help){explain(pick,title,help);explain(prev,"Previous preset",help);explain(next,"Next preset",help);}
  field.addEventListener("change",refresh);refresh();return {refresh,box};
 }
 // Save small, session-scoped navigation metadata, never a document or
 // rendered list. An adjacent row is a fallback when a read/deleted item
 // disappears. Bound both route count and serialized state.
 const position=(()=>{
  const key="mnml-view-position-v1",limit=32;
  function read(){try{const a=JSON.parse(sessionStorage.getItem(key)||"[]");return Array.isArray(a)?a:[];}catch{return [];}}
  function get(route){return read().find(x=>x.route===route)?.value||null;}
  function put(route,value){
   if(typeof route!=="string"||route.length>4096)return;
   try{const rows=read().filter(x=>x.route!==route);rows.unshift({route,value});sessionStorage.setItem(key,JSON.stringify(rows.slice(0,limit)));}catch{}
  }
  function capture(rows,extra={}){
   const nodes=Array.from(rows),visible=nodes.findIndex(n=>n.getBoundingClientRect().bottom>0);
   const i=Math.max(0,visible),anchors=nodes.slice(i,i+5).map(n=>({id:n.dataset.id,y:n.getBoundingClientRect().top})).filter(a=>a.id);
   return {...extra,y:Math.max(0,scrollY),anchors};
  }
  let interacted=false;
  if(typeof window!=="undefined")for(const name of ["pointerdown","touchstart","wheel","keydown"])window.addEventListener(name,e=>{if(e.isTrusted)interacted=true;},{passive:true,capture:true});
  async function restore(value,rows){
   if(!value||interacted)return;
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   if(interacted)return;
   const nodes=Array.from(typeof rows==="function"?rows():rows||[]);
   const map=new Map(nodes.map(n=>[n.dataset.id,n]));
   for(const a of value.anchors||[]){
    const n=map.get(a.id);
    if(n&&Number.isFinite(a.y)){window.scrollTo(0,Math.max(0,scrollY+n.getBoundingClientRect().top-a.y));return;}
   }
   if(Number.isFinite(value.y))window.scrollTo(0,Math.max(0,value.y));
  }
  return {get,put,capture,restore};
 })();
 function back(){
  const dialogs=[...document.querySelectorAll("dialog[open]")];
  const modal=document.activeElement?.closest("dialog[open]")||dialogs.at(-1);
  if(modal){if(modal.dispatchEvent(new Event("cancel",{cancelable:true})))modal.close();return true;}
  const menus=[...document.querySelectorAll("details[open]")].filter(d=>d.matches(".app-action-menu,.row-menu,.app-menu"));
  if(menus.length){menus.at(-1).open=false;return true;}
  if(window.peaAppBack?.())return true;
  const path=location.pathname;
  if(path==="/")return false;
  if(path==="/notes/edit/"){document.getElementById("back")?.click();return true;}
  if(path==="/rss/article/"){
   try{const source=new URL(document.referrer);if(source.origin===location.origin&&source.pathname.startsWith("/rss/")&&source.pathname!==path){location.replace(source.href);return true;}}catch{}
  }
  if(path==="/notes/"&&location.search){location.replace("/notes/");return true;}
  const app=path.split("/")[1];
  if(path!=="/"+app+"/"){location.replace("/"+app+"/");return true;}
  const firstTab=document.querySelector("main>.app-nav a[href^='#']");
  if(location.hash&&location.hash!==firstTab?.hash){location.replace(firstTab?.hash||"#");return true;}
  const home=document.querySelector('header a[href="/"]');if(home)home.click();else location.replace("/");
  return true;
 }
 if(typeof window!=="undefined")window.peaBack=back;
 return {holdAction,explain,bounded,lightDismiss,position,formatTime,parseTime,nearingLimit,number,report,dismiss,offerOriginal,menu,discard,download,ask,choose,calendar,back};
})();
