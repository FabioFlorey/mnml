"use strict";
const MediaSources=(()=>{
 const $=id=>document.getElementById(id);
 const dialog=$("media-source-dialog"),choice=$("media-video-choice"),start=$("media-choice-start"),end=$("media-choice-end"),notice=$("media-choice-status");
 AppUI.lightDismiss(dialog);AppUI.lightDismiss(choice);
 let sourceKind="image",resolveChoice=null,kind="video",duration=null;
 const {formatTime,parseTime}=AppUI;
 function close(){if(dialog.open)dialog.close();}
 for(const type of ["image","video","audio"]){
  const openButton=$("open-"+type),direct=$("direct-"+type),capture=$("capture-"+type);
  const sync=()=>{direct.disabled=openButton.disabled||capture.disabled;};
  new MutationObserver(sync).observe(openButton,{attributes:true,attributeFilter:["disabled"]});
  new MutationObserver(sync).observe(capture,{attributes:true,attributeFilter:["disabled"]});
  sync();direct.onclick=()=>{if(!openButton.hidden&&!direct.disabled)capture.click();};
 }

 function open(type){
  sourceKind=type;
  for(const name of ["image","video","audio"])$("capture-"+name).hidden=name!==type;
  dialog.showModal();
 }
 $("media-source-file").addEventListener("click",()=>{const picker=$(sourceKind+"-file");close();picker.click();});
 $("media-source-cancel").addEventListener("click",close);
 function select(value){
  kind=value;
  for(const name of ["video","audio"])$("media-choice-"+name).setAttribute("aria-pressed",String(name===value));
 }
 function finish(value){
  const done=resolveChoice;resolveChoice=null;if(choice.open)choice.close();done?.(value);
 }
 $("media-choice-video").addEventListener("click",()=>select("video"));
 $("media-choice-audio").addEventListener("click",()=>select("audio"));
 $("media-choice-cancel").addEventListener("click",()=>finish(null));
 choice.addEventListener("cancel",e=>{e.preventDefault();finish(null);});
 choice.addEventListener("close",()=>{if(resolveChoice&&!choice.open)finish(null);});
 $("media-choice-confirm").addEventListener("click",()=>{
  const a=parseTime(start.value),b=end.value.trim()===""?duration:parseTime(end.value);
  if(!Number.isFinite(a)||a<0||(!Number.isFinite(b)&&!(b===null&&a===0))||(b!==null&&(b-a<.05||b>86400||duration!==null&&b>duration+.001))){
   notice.textContent=tr("Choose a valid interval (m:ss.sss).");return;
  }
  finish({kind,start:a,end:b===null?null:Math.min(b,duration??b)});
 });
 for(const field of [start,end])field.addEventListener("blur",()=>{const value=parseTime(field.value);if(Number.isFinite(value))field.value=formatTime(value);});
 function choose(info){
  if(resolveChoice)finish(null);
  duration=Number.isFinite(info.duration)&&info.duration>0?info.duration:null;
  $("media-choice-title").textContent=info.title||"Import video";
  start.value=formatTime(0);end.value=duration===null?"":formatTime(duration);
  notice.textContent=duration===null?"Leave end blank for the full video.":"";
  select(info.kind||"video");
  return new Promise(resolve=>{resolveChoice=resolve;choice.showModal();});
 }
 function readDuration(file){
  return new Promise(resolve=>{
   const player=document.createElement("video"),url=URL.createObjectURL(file);
   let finished=false,timer;
   function done(value){if(finished)return;finished=true;clearTimeout(timer);player.removeAttribute("src");player.load();URL.revokeObjectURL(url);resolve(Number.isFinite(value)&&value>0?value:null);}
   player.preload="metadata";player.onloadedmetadata=()=>done(player.duration);player.onerror=()=>done(null);timer=setTimeout(()=>done(null),4000);player.src=url;
  });
 }
 window.addEventListener("pagehide",()=>{close();finish(null);});
 return {open,close,choose,duration:readDuration,formatTime,parseTime,cancelChoice:()=>finish(null)};
})();
