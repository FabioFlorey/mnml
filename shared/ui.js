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
 function discard(edited){return !edited||confirm(typeof tr==="function"?tr("Discard unsaved edits?"):"Discard unsaved edits?");}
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
 return {formatTime,parseTime,nearingLimit,number,report,dismiss,offerOriginal,menu,discard,download,ask,back};
})();
