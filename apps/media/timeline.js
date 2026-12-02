"use strict";
(()=>{
 const LIMIT=128*1024*1024;
 // Copy picker-backed files into immutable private files before the
 // document picker is released; old WebViews retain the Blob fallback.
 async function snapshot(file,signal){
  if(!file.size||file.size>MediaPrefs.importBytes)throw Error("Choose a media file between 1 byte and "+MediaPrefs.importMiB+" MiB.");
  return MediaSpool.copy(file,MediaPrefs.importBytes,signal);
 }
 async function postMedia(query,body,signal){
  let response;
  try{
   response=await fetch("/api/media/edit?"+query,{method:"POST",body,
    headers:{"Content-Type":"application/octet-stream","X-Local-Media":"1"},signal,cache:"no-store"});
  }catch(error){
   if(error.name==="AbortError")throw error;
   throw Error("Local media server could not be reached. Retry the edit.");
  }
  if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(error.error||"Media processing failed (HTTP "+response.status+").");}
  try{return /(?:^|&)op=transcribe(?:&|$)/.test(String(query))?await response.blob():await MediaSpool.response(response,"edited",LIMIT,signal);}
  catch(error){if(error.name==="AbortError")throw error;throw Error("Media download interrupted. Retry the edit.");}
 }
 const audioEditor=setup("audio");setup("video");
 MediaImports.chooseVideo=async(file,preferred="video")=>{
  let owned;
  try{
   owned=await snapshot(file);
   return await routeVideo(owned,preferred);
  }catch(error){const status=document.getElementById(preferred+"-status");status.textContent=error.message;status.hidden=false;return false;}
  finally{MediaSpool.release(owned);}
 };
 async function routeVideo(file,preferred="video"){
  const duration=await MediaSources.duration(file);
  const choice=await MediaSources.choose({title:file.name,duration,kind:preferred});
  if(!choice)return null;
  return openVideoChoice(file,choice,duration);
 }
 async function openVideoChoice(file,choice,duration){
  const kind=choice.kind,footer=document.getElementById(kind+"-tools");
  if(!footer.hidden&&!await AppUI.ask("Replace the current "+kind+" editing session?",null,{title:"Replace "+kind,confirmLabel:"Replace"}))return null;
  location.hash="#"+kind;
  const full=choice.start===0&&(choice.end===null||Number.isFinite(duration)&&Math.abs(choice.end-duration)<.001);
  if(full)return kind==="audio"?MediaImports.recording(file):Number.isFinite(duration)?MediaImports.video(file,true):MediaImports.videoRecording(file);
  if(choice.end===null)throw Error("Enter an end time for this clip.");
  return MediaImports[kind+"Clip"](file,{start:choice.start,end:choice.end});
 }

 const linkForm=document.getElementById("media-link-form"),linkInput=document.getElementById("media-link-url"),linkImport=document.getElementById("media-link-import"),linkCancel=document.getElementById("media-link-cancel"),linkStatus=document.getElementById("media-link-status");
 let linkRequest=null;
 function linkBusy(busy){linkInput.disabled=linkImport.disabled=busy;linkCancel.hidden=!busy;}
 function cancelLink(){if(linkRequest){linkRequest.abort();MediaSources.cancelChoice();}linkRequest=null;linkBusy(false);linkStatus.textContent="";}
 linkCancel.addEventListener("click",cancelLink);
 window.addEventListener("pagehide",cancelLink);
 async function linkFetch(payload,signal){return fetch("/api/media/import",{method:"POST",headers:{"Content-Type":"application/json","X-Local-Media":"1","X-Media-Import-MiB":String(MediaPrefs.importMiB)},body:JSON.stringify(payload),cache:"no-store",signal});}
 linkForm.addEventListener("submit",async e=>{
  e.preventDefault();if(linkRequest)return;
  const controller=new AbortController();linkRequest=controller;linkBusy(true);linkStatus.textContent=tr("Importing media…");
  let file;
  try{
   const url=new URL(linkInput.value.trim());if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw Error("Use a public HTTP(S) media URL.");
   url.hash="";
   let response=await linkFetch({url:url.href},controller.signal),youtubeClip=false;
   if(response.headers.get("Content-Type")?.startsWith("application/json")&&response.ok){
    const info=await response.json();linkStatus.textContent="";
    const choice=await MediaSources.choose({title:info.title,duration:info.duration,kind:"video"});
    if(!choice||controller.signal.aborted)return;
    linkStatus.textContent=tr("Downloading selected clip…");youtubeClip=true;response=await linkFetch({youtube:info.id,...choice},controller.signal);
   }
   if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(error.error||"Import failed.");}
   const type=(response.headers.get("Content-Type")||"").split(";")[0].trim(),kind=type.split("/")[0];
   if(!MediaImports[kind])throw Error("Unsupported media file.");
   const name=response.headers.get("X-Media-Filename")||"imported-"+kind;
   file=kind==="image"?new File([await response.blob()],name,{type}):await MediaSpool.response(response,name,MediaPrefs.importBytes,controller.signal);
   if(controller.signal.aborted)return;
   if(!file.size||file.size>MediaPrefs.importBytes)throw Error("File exceeds "+MediaPrefs.importMiB+" MiB import limit.");
   if(kind==="video"&&!youtubeClip){if(await routeVideo(file)) {linkInput.value="";linkStatus.textContent="";}else linkStatus.textContent="";return;}
   const footer=document.getElementById(kind==="image"?"image-actions":kind+"-tools");
   if(!footer.hidden&&!await AppUI.ask("Replace the current "+kind+" editing session?",null,{title:"Replace "+kind,confirmLabel:"Replace"})){linkStatus.textContent=tr("Import cancelled.");return;}
   if(!await MediaImports[kind](file,true))throw Error("Editor unavailable. Retry after finishing the current operation.");
   location.hash=kind==="image"?"#images":"#"+kind;
   linkInput.value="";linkStatus.textContent="";
  }catch(error){if(!controller.signal.aborted)linkStatus.textContent=error.message||"Unable to import media.";}
  finally{MediaSpool.release(file);if(linkRequest===controller){linkRequest=null;linkBusy(false);}}
 });
 MediaBack.links=()=>{if(!linkRequest)return false;linkRequest.abort();linkStatus.textContent=tr("Cancelled.");return true;};
 function createFilmstrip(player,fields,callbacks){
  const $=id=>document.getElementById("video-"+id);
  const track=$("filmstrip"),frames=$("film-frames"),handles=[$("film-start"),$("film-end")];
  const tiles=Array.from({length:8},()=>{
   const canvas=document.createElement("canvas");canvas.width=80;canvas.height=60;frames.append(canvas);return canvas;
  });
  let sourceURL=null,decoder=null,version=0,drag=null,waitCancel=null;
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const duration=()=>callbacks.duration();
  const valid=()=>callbacks.ready()&&!callbacks.busy()&&duration()>0;
  const format=MediaSources.formatTime;
  function bounds(){
   const d=duration(),a=MediaSources.parseTime(fields.start.value),b=MediaSources.parseTime(fields.end.value);
   return [clamp(Number.isFinite(a)?a:0,0,d),clamp(Number.isFinite(b)?b:d,0,d)];
  }
  function update(){
   const d=duration(),[a,b]=bounds(),t=clamp(player.currentTime||0,0,d);
   const percent=n=>(d?n/d*100:0)+"%";
   track.style.setProperty("--film-start",percent(a));track.style.setProperty("--film-end",percent(Math.max(a,b)));
   track.style.setProperty("--film-position",percent(t));
   $("trim-length").textContent=drag&&drag.which>=0?tr(drag.which?"End":"Start")+" · "+format(drag.which?b:a):tr("Selection:")+" "+format(Math.max(0,b-a));
   $("trim-length").hidden=!(drag&&drag.which>=0)&&a<.001&&Math.abs(b-d)<.001;
   for(const [i,handle] of handles.entries()){
    handle.setAttribute("aria-valuemax",String(d));
    handle.setAttribute("aria-valuenow",String(i?b:a));
    handle.setAttribute("aria-valuetext",format(i?b:a));
   }
  }
  function scrub(t){
   if(!valid())return;
   callbacks.stop();
   const target=clamp(t,0,duration());
   player.currentTime=target;update();
  }
  function mark(which,t){
   if(!valid())return;
   const d=duration(),[a,b]=bounds(),gap=Math.min(.001,d);
   const value=which===0?clamp(t,0,Math.max(0,b-gap)):clamp(t,Math.min(d,a+gap),d);
   const input=which===0?fields.start:fields.end;
   input.value=MediaSources.formatTime(value);
   scrub(value);update();
  }
  function timeAt(e){const r=track.getBoundingClientRect();return clamp((e.clientX-r.left)/Math.max(1,r.width),0,1)*duration();}
  track.addEventListener("pointerdown",e=>{
   if(!valid()||e.button!==0||drag)return;
   const handle=e.target.closest(".film-handle");
   const which=handle?handles.indexOf(handle):-1;drag={id:e.pointerId,which,offset:which<0?0:bounds()[which]-timeAt(e),x:e.clientX};
   if(handle){handle.classList.add("film-editing");update();}
   track.setPointerCapture(e.pointerId);
   if(drag.which<0)scrub(timeAt(e));
   e.preventDefault();
  });
  track.addEventListener("pointermove",e=>{
   if(drag?.id!==e.pointerId)return;
   if(drag.which<0)scrub(timeAt(e));else if(e.clientX!==drag.x){mark(drag.which,timeAt(e)+drag.offset);const value=bounds()[drag.which];$("trim-length").hidden=false;$("trim-length").textContent=tr(drag.which?"End":"Start")+" · "+format(value);}
  });
  const finish=e=>{if(drag?.id===e.pointerId){drag=null;handles.forEach(h=>h.classList.remove("film-editing"));update();}};
  for(const name of ["pointerup","pointercancel","lostpointercapture"])track.addEventListener(name,finish);
  handles.forEach((handle,i)=>handle.addEventListener("keydown",e=>{
   const [a,b]=bounds(),t=i?b:a,step=e.shiftKey?1:.1;
   const target={ArrowLeft:t-step,ArrowDown:t-step,ArrowRight:t+step,ArrowUp:t+step,Home:0,End:duration()}[e.key];
   if(target!==undefined){e.preventDefault();mark(i,target);}
  }));
  track.addEventListener("keydown",e=>{if(e.target!==track)return;const t=player.currentTime,step=e.shiftKey?1:.1,target={ArrowLeft:t-step,ArrowDown:t-step,ArrowRight:t+step,ArrowUp:t+step,Home:0,End:duration()}[e.key];if(target!==undefined){e.preventDefault();scrub(target);}});
  for(const [i,input] of [fields.start,fields.end].entries())input.addEventListener("input",()=>{
   const t=MediaSources.parseTime(input.value);if(valid()&&Number.isFinite(t)&&t>=0&&t<=duration())scrub(t);
   update();
  });
  $("start-here").addEventListener("click",()=>mark(0,player.currentTime));
  $("end-here").addEventListener("click",()=>mark(1,player.currentTime));
  function releaseDecoder(){
   if(waitCancel)waitCancel();
   if(decoder){decoder.removeAttribute("src");decoder.load();decoder=null;}
  }
  function clear(){
   version++;releaseDecoder();sourceURL=null;drag=null;
   for(const canvas of tiles)canvas.width=canvas.height=1;
   update();
  }
  function wait(video,event,action){
   return new Promise(resolve=>{
    let timer;
    function done(ok){clearTimeout(timer);video.removeEventListener(event,onEvent);video.removeEventListener("error",onError);if(waitCancel===cancel)waitCancel=null;resolve(ok);}
    const onEvent=()=>done(true),onError=()=>done(false),cancel=()=>done(false);
    waitCancel=cancel;video.addEventListener(event,onEvent,{once:true});video.addEventListener("error",onError,{once:true});
    timer=setTimeout(cancel,4000);
    try{action();}catch{cancel();}
   });
  }
  async function populate(url){
   if(document.hidden||track.closest("[hidden]")||!url||url===sourceURL||!duration())return;
   clear();sourceURL=url;const token=version,d=duration();
   const video=document.createElement("video");decoder=video;video.muted=true;video.preload="auto";video.playsInline=true;
   try{
    if(!await wait(video,"loadeddata",()=>{video.src=url;video.load();})||token!==version)return;
    for(let i=0;i<tiles.length;i++){
     if(token!==version)return;
     const t=d*(i+.5)/tiles.length;
     if(Math.abs(video.currentTime-t)>.001&&!await wait(video,"seeked",()=>{video.currentTime=t;}))return;
     if(token!==version)return;
     const canvas=tiles[i];canvas.width=80;canvas.height=60;const g=canvas.getContext("2d"),scale=Math.max(canvas.width/video.videoWidth,canvas.height/video.videoHeight);
     if(!Number.isFinite(scale))return;
     const w=video.videoWidth*scale,h=video.videoHeight*scale;
     g.drawImage(video,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
    }
   }finally{if(token===version)releaseDecoder();}
  }
  return {update,clear,populate};
 }
 function setup(kind){
  const $=suffix=>document.getElementById(kind+"-"+suffix);
  const player=$("preview"),picker=$("file"),status=$("status"),root=$("editor"),footer=$("tools");
  const open=document.getElementById("open-"+kind),replace=document.getElementById("replace-"+kind),close=document.getElementById("close-"+kind);
  const start=$("start"),end=$("end");
  const undo=$("undo"),redo=$("redo"),save=$("save");
  let savingExport=false,current=null,exported=null,exportedCues="[]",original="",url=null,previous=[],next=[],request=null,ready=false,epoch=0,mode="trim",duration=0,stopAt=null;
  const video=kind==="video",gradeCanvas=video?$("grade-preview"):null,gradePlayback=video?$("grade-playback"):null;
  let gradeFrame=0,lastPaint=0,trimFrame=0,resumeSelection=null,cancelLoad=null,fitBeforeSubtitles=null,suspended=false,suspendedTime=0,restoring=false;
  const film=video?createFilmstrip(player,{start,end},{duration:()=>duration,ready:()=>ready,busy:()=>!!request,stop}):null;
  const wave=video?null:MediaWaveform.create(player,{duration:()=>duration,ready:()=>ready,busy:()=>!!request,stop,mode:()=>mode,fields:()=>mode==="trim"?{start,end}:mode==="censor"?audioEffects.fields:null,censor:()=>audioEffects.censor});
  const liveAudio=video?null:MediaAudioPreview.create(player,message);
  const colors=video?MediaColors.create(()=>current&&player.readyState>=2&&player.videoWidth?player:null,drawGrade,applyGrade,"video-"):null;
  const subtitles=video?MediaSubtitles.create(player,{duration:()=>duration,ready:()=>ready&&!request,token:()=>current,stop,changed:subtitleHistory,generate:generateSubtitles}):null;
  function captionUndo(){return mode==="subtitles"&&subtitles?.canUndo();}
  function captionRedo(){return mode==="subtitles"&&subtitles?.canRedo();}
  function subtitleHistory(){if(!ready||request)return;undo.disabled=!previous.length&&!colors?.pending()&&!captionUndo();redo.disabled=!!colors?.pending()||(!next.length&&!captionRedo());}
  function cancelGradeFrame(){if(gradeFrame)cancelAnimationFrame(gradeFrame);gradeFrame=0;}
  function setPlayIcon(button,label){
   if(!button)return;
   const paused=player.paused,icon=paused?"play":"pause",name=(paused?"Play ":"Pause ")+label;
   if(button.dataset.playState!==icon||button.getAttribute("aria-label")!==tr(name)){AppIcons.set(button,icon,name);button.dataset.playState=icon;}
  }
  function updateTransport(){
   if(!video){setPlayIcon($("wave-play"),mode==="trim"?"selection":"audio");wave.update();}
   if(video)updatePlayback();
  }
  function updatePlayback(){
   if(!video)return;
   $("grade-seek").max=String(duration||0);
   $("grade-seek").value=String(player.currentTime||0);
   const stamp=MediaSources.formatTime;
   $("grade-time").textContent=stamp(player.currentTime||0)+" / "+stamp(duration);
   setPlayIcon($("grade-play"),mode==="trim"?"selection":"preview");
  }
  function drawGrade(now=performance.now()){
   if(!video)return;
   const pending=!!colors?.pending();
   const active=!document.hidden&&ready&&pending&&player.readyState>=2&&!player.closest("[hidden]");
   gradeCanvas.hidden=!active;gradePlayback.hidden=!ready;
   $("grade-seek").hidden=mode==="trim";
   $("fit").hidden=!ready||mode==="subtitles";
   player.classList.toggle("grade-hidden",active);
   updatePlayback();
   cancelGradeFrame();
   undo.disabled=!!request||!ready||(!previous.length&&!pending&&!captionUndo());
   redo.disabled=!!request||!ready||pending||(!next.length&&!captionRedo());
   if(!active){gradeCanvas.width=gradeCanvas.height=1;return;}
   colors.videoFrame(gradeCanvas);
   lastPaint=now;updatePlayback();
   if(!request&&!player.paused)gradeFrame=requestAnimationFrame(animateGrade);
  }
  function animateGrade(now){
   gradeFrame=0;
   if(player.paused||request||!colors.pending()||player.closest("[hidden]"))return;
   if(now-lastPaint>=MediaPrefs.budget[4])drawGrade(now);
   else gradeFrame=requestAnimationFrame(animateGrade);
  }
  function message(text){status.textContent=tr(text);status.hidden=!text;AppUI.report(status,text.endsWith("…")?"":text);}
  function stop(){stopAt=null;resumeSelection=null;player.pause();}
  function stopSelection(interval){
   if(!ready||request)return;
   stop();player.currentTime=interval?.start||0;film?.update();updateTransport();
  }
  async function playSelection(interval){
   if(!ready||request||!interval)return;
   if(!player.paused){
    resumeSelection=interval;player.pause();return;
   }
   const resume=resumeSelection&&resumeSelection.start===interval.start&&resumeSelection.end===interval.end&&player.currentTime>=interval.start&&player.currentTime<interval.end;
   resumeSelection=null;
   if(!resume&&(player.currentTime<interval.start||player.currentTime>=interval.end))player.currentTime=interval.start;
   stopAt=interval.end;
   try{await player.play();}catch{stopAt=null;message("Unable to play selection.");}
  }
  function reset(){
   start.value=MediaSources.formatTime(0);end.value=MediaSources.formatTime(duration);
   film?.update();
  }
  function select(tool){
   const was=mode;mode=tool;
   if(video&&was!=="subtitles"&&tool==="subtitles")fitBeforeSubtitles=player.parentElement.dataset.fit;
   if(video&&was==="subtitles"&&tool!=="subtitles"){setFit(fitBeforeSubtitles==="contain");fitBeforeSubtitles=null;}
   for(const name of video?["trim","effect","adjust","filters","subtitles"]:["trim","sound","censor"]){
    $(name+"-options").hidden=tool!==name;
    $(name+"-tab").setAttribute("aria-pressed",String(tool===name));
   }
   if(colors){colors.setMode(tool);if(tool==="subtitles")setFit(true);subtitles.setMode(tool==="subtitles");drawGrade();}
   if(tool==="trim"&&ready)film?.populate(url);else film?.clear();
   if(wave){audioEffects.preview();updateTransport();}
  }
  function controls(){
   const disabled=!!request||!ready;
   for(const el of root.querySelectorAll("button,input,textarea"))el.disabled=disabled;
   replace.disabled=!!request;close.disabled=false;
   if(request||current){footer.hidden=false;open.hidden=true;}
   open.disabled=!!request;document.getElementById("capture-"+kind).disabled=!!request;
   if(video)$("extract-audio").disabled=disabled;
   undo.disabled=disabled||(!previous.length&&!colors?.pending()&&!captionUndo());
   redo.disabled=disabled||!!colors?.pending()||(!next.length&&!captionRedo());
   save.disabled=disabled||!current||savingExport;
   if(colors){
    colors.setLocked(disabled);subtitles.setLocked(disabled);
    $("grade-play").disabled=$("grade-stop").disabled=$("grade-seek").disabled=disabled;
    $("fit").disabled=disabled;
   }
   if(wave){$("wave-play").disabled=$("wave-stop").disabled=disabled;wave.update();audioEffects.updateHistory();}
  }
  function clear(){
   suspended=restoring=false;suspendedTime=0;
   epoch++;cancelLoad?.();if(request)request.abort();request=null;ready=false;stop();
   liveAudio?.reset();player.removeAttribute("src");player.load();
   if(url)URL.revokeObjectURL(url);
   for(const item of [current,...previous,...next])MediaSpool.release(item?.blob);
   url=null;current=exported=null;exportedCues="[]";original="";previous=[];next=[];duration=0;
   if(colors){colors.reset();subtitles.reset();cancelGradeFrame();gradeCanvas.width=gradeCanvas.height=1;}
   film?.clear();wave?.clear();if(wave)$("wave").hidden=true;
   open.hidden=false;player.hidden=root.hidden=footer.hidden=true;
   picker.value="";message("");reset();select("trim");controls();
   if(kind==="video"){$("angle").value="0";setFit(MediaPrefs.fit==="contain");}
   else audioEffects.reset();
  }
  function load(item){
   suspended=restoring=false;suspendedTime=0;
   cancelLoad?.();stop();ready=false;film?.clear();wave?.clear(false);if(liveAudio){liveAudio.reset();audioEffects.resetSound();audioEffects.resetRange();}if(colors){colors.reset();subtitles.reset();drawGrade();}controls();const old=url;
   current=item;if(!exported){exported=new WeakRef(item);exportedCues="[]";}footer.hidden=false;open.hidden=true;url=URL.createObjectURL(item.blob);
   const completion=new Promise(resolve=>{
    let timer;const finish=ok=>{clearTimeout(timer);player.removeEventListener("loadedmetadata",loaded);player.removeEventListener("error",failed);cancelLoad=null;resolve(ok);};
    const loaded=()=>finish(current===item&&ready),failed=()=>finish(false);
    cancelLoad=failed;player.addEventListener("loadedmetadata",loaded);player.addEventListener("error",failed);timer=setTimeout(failed,12000);
   });
   player.src=url;if(old)URL.revokeObjectURL(old);return completion;
  }
  function remember(item){
   previous.push(current);for(const old of next)MediaSpool.release(old.blob);next=[];
   while(previous.length>5||previous.reduce((total,x)=>total+x.blob.size,0)>LIMIT)MediaSpool.release(previous.shift().blob);
   MediaSpool.retain(item.blob);
   return load(item);
  }
  function travel(from,to){
   if(request||!ready||!from.length)return;
   if(subtitles){const cues=subtitles.snapshot();if(!cues)return;current.cues=cues;}
   to.push(current);load(from.pop());
  }
  function range(){
   const a=MediaSources.parseTime(start.value),rawEnd=MediaSources.parseTime(end.value),b=Math.abs(rawEnd-duration)<.001?duration:rawEnd;
   if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b>duration+.001||Math.min(b,duration)-a<.001){
    message("Invalid trim interval.");return null;
   }
   return {start:a,end:Math.min(b,duration)};
  }
  function formatField(field){field.addEventListener("change",()=>{const t=MediaSources.parseTime(field.value);if(Number.isFinite(t))field.value=MediaSources.formatTime(t);});}
  formatField(start);formatField(end);
  function pending(){
   const a=MediaSources.parseTime(start.value),b=MediaSources.parseTime(end.value);
   return !Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>.001||Math.abs(b-duration)>.001;
  }
  async function edit(op,extra={},body=null){
   if(!ready||request||!current)return false;
   if(current.blob.size>LIMIT){message("File exceeds 128 MiB limit.");return false;}
   const cues=subtitles?.snapshot();if(subtitles&&!cues)return false;
   stop();const token=epoch,controller=new AbortController();request=controller;controls();
   message("Processing locally…");
   const source=MediaSpool.retain(current.blob);let blob;
   try{
    const query=new URLSearchParams({kind,op,...extra});
    blob=await postMedia(query,body||source,controller.signal);const mime=kind==="video"?"video/mp4":"audio/wav";
    if(epoch!==token||controller.signal.aborted)throw new DOMException("Cancelled","AbortError");
    if(!blob.size||blob.type!==mime)throw Error("Invalid edited media.");
    await validateMedia(blob,controller.signal);controller.signal.throwIfAborted();if(epoch!==token)return false;
    if(subtitles)current.cues=cues;
    const retained=op==="trim"&&cues?cues.map(c=>({...c,start:Math.max(c.start,extra.start)-extra.start,end:Math.min(c.end,extra.end)-extra.start})).filter(c=>c.end-c.start>=.05):cues;
    request=null;return await remember({blob,cues:retained,name:original.replace(/\.[^.]+$/,"")+(kind==="video"?"-edited.mp4":"-edited.wav")});
   }catch(error){
    if(epoch===token){request=null;controls();drawGrade();message(controller.signal.aborted?"Cancelled.":error.message||"Media edit failed.");}
    return false;
   }finally{MediaSpool.release(source);MediaSpool.release(blob);}
  }
  async function applyTrim(){
   const interval=range();return interval?(!pending()||edit("trim",interval)):false;
  }
  async function applyGrade(){
   if(!colors?.pending())return true;
   if(!ready||request||!current)return false;
   try{
    const {mapping,grain,vignette}=colors.videoGrade();
    return await edit("grade",{grain,vignette},new Blob([mapping,current.blob],{type:"application/octet-stream"}));
   }catch(error){message(error.message||"Unable to prepare colors.");return false;}
  }
  async function generateSubtitles(){
   if(!ready||request||!current||!video)return null;
   stop();const token=epoch,controller=new AbortController();request=controller;controls();
   message("");
   const source=MediaSpool.retain(current.blob);
   try{
    const result=await postMedia("kind=video&op=transcribe",source,controller.signal);controller.signal.throwIfAborted();
    if(epoch!==token)return null;
    const text=await result.text();
    if(epoch!==token)return null;
    request=null;controls();message("");return text;
   }catch(error){
    if(epoch!==token)return null;
    request=null;controls();throw error;
   }finally{MediaSpool.release(source);}
  }
  async function exportSubtitles(item,cues,token){
   if(!cues.length)return MediaSpool.retain(item.blob);
   const data=new TextEncoder().encode(JSON.stringify(MediaSubtitles.normalize(cues,duration))),header=new Uint8Array(4);
   new DataView(header.buffer).setUint32(0,data.length,false);
   const controller=new AbortController();stop();request=controller;controls();message("Rendering subtitles…");
   let blob,success=false;
   try{blob=await postMedia("kind=video&op=subtitles",new Blob([header,data,item.blob],{type:"application/octet-stream"}),controller.signal);if(token!==epoch)return null;if(!blob.size||blob.type!=="video/mp4")throw Error("Invalid video output.");message("");success=true;return blob;}
   catch(error){if(token===epoch)message(error.message||"Unable to export subtitles.");return null;}
   finally{if(!success)MediaSpool.release(blob);if(token===epoch&&request===controller){request=null;controls();}}
  }
  async function switchTool(tool){
   if(tool===mode||!ready||request)return;
   stop();const token=epoch;
   if(mode==="trim"&&pending()&&!await applyTrim())return;
   if(colors?.pending()&&!await applyGrade())return;
   if(audioEffects?.pending()&&!await audioEffects.apply())return;
   if(subtitles?.pending()&&!subtitles.snapshot())return;
   if(epoch===token)select(tool);
  }
  function metadata(){
   if(!current||suspended)return;
   if(restoring){restoring=false;try{player.currentTime=Math.max(0,Math.min(duration,suspendedTime));}catch{}
    controls();drawGrade();updateTransport();if(mode==="trim")film?.populate(url);if(wave)wave.populate(current.blob);return;
   }
   duration=Number.isFinite(player.duration)?player.duration:0;
   ready=duration>0;open.hidden=true;player.hidden=root.hidden=footer.hidden=false;
   reset();if(video){subtitles.restore(current.cues||[]);subtitles.setMode(mode==="subtitles");}if(!video){audioEffects.resetRange();$("wave").hidden=false;wave.populate(current.blob);}
   controls();drawGrade();updateTransport();
   if(mode==="trim")film?.populate(url);
   message("");
   if(document.hidden||player.closest("[hidden]"))queueMicrotask(()=>{if(document.hidden||player.closest("[hidden]"))MediaPreviewLifecycle[kind]?.(false);});
  }
  function unsaved(){
   if(!current)return false;
   return current!==exported?.deref()||mode==="trim"&&pending()||!!colors?.pending()||!!audioEffects?.pending()||!!subtitles&&JSON.stringify(subtitles.snapshot())!==exportedCues;
  }
  open.addEventListener("click",()=>picker.click());
  replace.addEventListener("click",async()=>{if(!unsaved()||await AppUI.ask("Replace the current "+kind+"? Unsaved edits will be discarded.",null,{title:"Replace "+kind,confirmLabel:"Replace"}))MediaSources.open(kind);});
  function cancelOperation(){
   if(!request)return false;
   request.abort();message("Cancelling…");return true;
  }
  async function closeEditor(){
   if(cancelOperation()||savingExport)return;
   if(!unsaved()||await AppUI.ask("Discard unsaved "+kind+" edits?",null,{title:"Close "+kind,confirmLabel:"Discard"}))clear();
  }
  close.addEventListener("click",closeEditor);
  MediaBack[kind]=()=>{
   if(cancelOperation()||savingExport)return true;
   if(!current)return false;
   if(!player.paused){stop();return true;}
   closeEditor();return true;
  };
  function validateMedia(blob,signal){
   return new Promise((resolve,reject)=>{
    const candidate=document.createElement(kind),object=URL.createObjectURL(blob);
    let timer,done=false;
    const finish=error=>{
     if(done)return;done=true;clearTimeout(timer);signal.removeEventListener("abort",abort);
     candidate.onloadeddata=candidate.onerror=null;candidate.removeAttribute("src");candidate.load();URL.revokeObjectURL(object);
     if(error)reject(error);else resolve();
    };
    const abort=()=>finish(new DOMException("Cancelled","AbortError"));
    candidate.preload="auto";candidate.muted=true;candidate.playsInline=true;
    candidate.onloadeddata=()=>finish(Number.isFinite(candidate.duration)&&candidate.duration>0&&(!video||candidate.videoWidth>0) ? null : Error("Invalid media duration or dimensions."));
    candidate.onerror=()=>finish(Error("Unable to decode this "+kind+"."));
    timer=setTimeout(()=>finish(Error("Media validation timed out.")),12000);
    signal.addEventListener("abort",abort,{once:true});if(signal.aborted){abort();return;}candidate.src=object;
   });
  }
  async function convertImport(blob,name,op,transfer=false,interval={}){
   if(request)return false;
   if(transfer&&current&&!await AppUI.ask("Replace the current audio editing session?",null,{title:"Replace audio",confirmLabel:"Replace"}))return false;
   if(transfer)location.hash="#audio";
   if(!blob.size||blob.size>LIMIT){message("File exceeds 128 MiB processing limit.");return false;}
   stop();
   const token=epoch,controller=new AbortController();request=controller;controls();
   message(video?"Preparing recording locally…":"Extracting audio locally…");
   MediaSpool.retain(blob);let result;
   try{
    result=await postMedia(new URLSearchParams({kind,op,...interval}),blob,controller.signal);
    if(epoch!==token)return false;
    if(!result.size||result.type!==(video?"video/mp4":"audio/wav"))throw Error("Invalid media output.");
    await validateMedia(result,controller.signal);controller.signal.throwIfAborted();if(epoch!==token)return false;
    request=null;clear();
    original=name.replace(/\.[^.]+$/,"")+(video?".mp4":"-audio.wav");
    MediaSpool.retain(result);return await load({blob:result,name:original});
   }catch(error){
    if(epoch===token){request=null;controls();if(!current){footer.hidden=true;open.hidden=false;}message(controller.signal.aborted?"Cancelled.":error.message||"Unable to prepare media.");}
    return false;
   }finally{MediaSpool.release(blob);MediaSpool.release(result);}
  }
  const extractAudio=(blob,name,transfer=false)=>!video&&convertImport(blob,name,"extract",transfer);
  if(video)$("extract-audio").addEventListener("click",async()=>{
   if(!ready||request||!current)return;
   const token=epoch;
   if(mode==="trim"&&pending()&&(!await applyTrim()||epoch!==token))return;
   await audioEditor.extractAudio(current.blob,current.name,true);
  });
  async function importFile(file,owned=false){
   if(!file||request)return false;
   if(!file.size||file.size>MediaPrefs.importBytes){message("File exceeds "+MediaPrefs.importMiB+" MiB import limit or is empty.");return false;}
   const extract=!video&&(file.type.startsWith("video/")||(!file.type.startsWith("audio/")&&/\.(mkv|avi|mov|mp4|webm|m4v|3gp|mpeg|mpg|ts)$/i.test(file.name)));
   if(!extract&&file.type&&!file.type.startsWith(kind+"/")&&file.type!=="application/octet-stream"){
    picker.value="";message("Unsupported "+kind+".");return;
   }
   const token=epoch,controller=new AbortController();
   stop();request=controller;controls();message("Reading media locally…");
   let blob;
   try{
    blob=await snapshot(file,controller.signal);
    if(epoch!==token||request!==controller)return;
    picker.value="";
    if(extract){request=null;return await extractAudio(blob,file.name);}
    await validateMedia(blob,controller.signal);if(epoch!==token)return false;
    request=null;clear();original=file.name;MediaSpool.retain(blob);return await load({blob,name:file.name});
   }catch(error){
    if(epoch===token&&request===controller){
     picker.value="";request=null;controls();if(!current){footer.hidden=true;open.hidden=false;}message(controller.signal.aborted?"Cancelled.":error.message||"Unable to open media.");
    }
   }finally{MediaSpool.release(blob);}
   return false;
  }
  picker.addEventListener("change",async()=>{const file=picker.files[0];if(!file)return;
   if(video||file.type.startsWith("video/")||(!file.type.startsWith("audio/")&&/\.(mkv|avi|mov|mp4|webm|m4v|3gp|mpeg|mpg|ts)$/i.test(file.name))){try{await MediaImports.chooseVideo(file,kind);}finally{picker.value="";}}
   else await importFile(file);
  });
  MediaImports[kind]=importFile;MediaUnsaved[kind]=()=>unsaved()||!!request;
  MediaImports[kind+"Clip"]=(file,range)=>convertImport(file,file.name,"trim",false,range);
  if(!video)MediaImports.recording=file=>extractAudio(file,file.name);
  else MediaImports.videoRecording=file=>convertImport(file,file.name,"normalize");
  player.addEventListener("loadedmetadata",metadata);
  player.addEventListener("error",()=>{
   if(!current||suspended)return;
   if(restoring){restoring=false;ready=false;controls();message("Unable to resume preview. Reopen the media.");return;}
   if(previous.length){const item=previous.pop(),failed=current;for(const old of next)MediaSpool.release(old.blob);next=[];load(item);MediaSpool.release(failed.blob);message("Unable to open edited file.");}
   else{clear();message("Unable to open this "+kind+".");}
  });
  function checkSelection(){
   if(stopAt!==null&&player.currentTime>=stopAt){
    const t=stopAt;stop();player.currentTime=t;
   }
   if(mode==="trim")film?.update();updateTransport();
  }
  function tickTrim(){
   trimFrame=0;checkSelection();
   if(!player.paused&&ready&&(mode==="trim"||(!video&&mode==="censor")))trimFrame=requestAnimationFrame(tickTrim);
  }
  player.addEventListener("timeupdate",checkSelection);
  player.addEventListener("seeked",()=>{film?.update();updateTransport();});
  player.addEventListener("play",()=>{updateTransport();if(!trimFrame&&(mode==="trim"||(!video&&mode==="censor")))trimFrame=requestAnimationFrame(tickTrim);});
  player.addEventListener("pause",()=>{if(player.paused){stopAt=null;if(trimFrame)cancelAnimationFrame(trimFrame);trimFrame=0;film?.update();updateTransport();}});
  player.addEventListener("ended",updateTransport);
  $("trim-tab").addEventListener("click",()=>switchTool("trim"));
  $("effect-tab")?.addEventListener("click",()=>switchTool("effect"));
  function setFit(contain){
   if(!video)return;
   player.parentElement.dataset.fit=contain?"contain":"cover";
   $("fit").setAttribute("aria-pressed",String(contain));
   AppIcons.set($("fit"),contain?"expand":"compress",contain?"Fill video preview":"Fit entire video");
  }
  if(colors){
   setFit(MediaPrefs.fit==="contain");
   window.addEventListener("media-preferences",e=>{if(e.detail==="fit"&&mode!=="subtitles")setFit(MediaPrefs.fit==="contain");});
   $("fit").addEventListener("click",()=>setFit(player.parentElement.dataset.fit!=="contain"));
   $("adjust-tab").addEventListener("click",()=>switchTool("adjust"));
   $("filters-tab").addEventListener("click",()=>switchTool("filters"));
   $("subtitles-tab").addEventListener("click",()=>switchTool("subtitles"));
   player.addEventListener("loadeddata",()=>{if(mode==="filters")colors.thumbnails();drawGrade();});
   player.addEventListener("seeked",()=>drawGrade());
   player.addEventListener("play",()=>drawGrade());
   player.addEventListener("pause",()=>drawGrade());
   player.addEventListener("ended",()=>drawGrade());
   player.addEventListener("timeupdate",()=>{if(!gradePlayback.hidden)updatePlayback();});
   $("grade-play").addEventListener("click",async()=>{
    if(!ready||request)return;
    if(mode==="trim")return playSelection(range());
    if(player.paused){try{await player.play();}catch{message("Unable to play preview.");}}else player.pause();
   });
   $("grade-stop").addEventListener("click",()=>stopSelection(mode==="trim"?range():null));
   $("grade-seek").addEventListener("input",()=>{if(ready&&!request)player.currentTime=Number($("grade-seek").value);});
   window.addEventListener("hashchange",()=>drawGrade());
  }
  $("trim-reset").addEventListener("click",()=>{stop();reset();if(ready)player.currentTime=0;updateTransport();});
  $("trim-apply").addEventListener("click",applyTrim);
  if(kind==="video"){
   for(const op of ["left","right","flip-h","flip-v"])$(op).addEventListener("click",()=>edit(op));
   $("angle-apply").addEventListener("click",()=>{
    const angle=$("angle").valueAsNumber;
    if(Number.isFinite(angle)&&angle>=-360&&angle<=360){if(angle%360)edit("angle",{angle});}
    else message("Invalid rotation angle.");
   });
  }
  const audioEffects=video?null:(()=>{
   const entries=[
    ["pitch","Pitch","pitch",-12,12,.5,0,"st","Deep ← 0 → High. Changes pitch without changing duration."],
    ["speed","Speed","speed",.5,2,.05,1,"×","Slow ← 1× → Fast. Preserves pitch."],
    ["robot","Robot","robot",0,100,1,80,"%","Rapid amplitude modulation."],
    ["radio","Radio","radio",0,100,1,80,"%","Narrow-band radio sound."],
    ["echo","Echo","echo",0,100,1,55,"%","Short repeating echoes."],
    ["gain","Volume","gain",-24,12,.5,0,"dB","Adjust loudness; high gain may clip."],
    ["fade-in","Fade in","fade-in",0,30,.01,1,"s","Fade in from silence."],
    ["fade-out","Fade out","fade-out",0,30,.01,1,"s","Fade out to silence."]
   ];
   const buttons=[],slider=$("sound-value"),cs=$("censor-start"),ce=$("censor-end");
   let selected=entries[0],censor="beep",regions=[],chosen=-1;
   const neutral=()=>selected[2]==="speed"?1:0;
   function pendingSound(){return mode==="sound"&&slider.valueAsNumber!==neutral();}
   function preview(){if(mode==="censor")liveAudio.setCensor(regions);else liveAudio.set(mode==="sound"?selected[2]:"none",mode==="sound"?slider.valueAsNumber:0);}
   function updateHistory(){
    if(!ready||request)return;
    undo.disabled=!previous.length&&!pendingEdit();redo.disabled=!next.length||pendingEdit();
    $("censor-delete").disabled=chosen<0;$("censor-apply").disabled=!regions.length;
   }
   function resetSound(){slider.value=String(neutral());updateSound();}
   async function applySound(){return !pendingSound()||edit(selected[2],{amount:slider.valueAsNumber});}
   function updateSound(defaultValue=false){
    const [key,label,op,min,max,step,value,unit,description]=selected;
    slider.min=min;slider.max=max;slider.step=step;
    if(defaultValue)slider.value=op==="speed"?1:0;
    $("sound-label").textContent=tr(label);$("sound-number").textContent=slider.value+" "+unit;$("sound-description").textContent=tr(description);
    if(op==="speed"&&duration>0)$("sound-description").textContent+=" Output: "+(duration/slider.valueAsNumber).toFixed(2)+" s.";
    slider.setAttribute("aria-label",label+" amount");
    for(const b of buttons)b.setAttribute("aria-pressed",String(b.dataset.sound===key));
    preview();updateHistory();reverse.disabled=!!request||!ready||pendingSound();
   }
   for(const e of entries){
    const b=document.createElement("button");b.type="button";b.dataset.sound=e[0];MediaToolIcons.set(b,e[0],e[1]);
    $("sound-list").append(b);buttons.push(b);b.addEventListener("click",async()=>{if(selected===e||request||!ready)return;if(pendingSound()&&!await applySound())return;selected=e;updateSound(true);});
   }
   const reverse=document.createElement("button");reverse.type="button";reverse.id="audio-reverse";MediaToolIcons.set(reverse,"reverse","Reverse audio");$("sound-list").append(reverse);
   reverse.addEventListener("click",async()=>{if(request||!ready)return;if(pendingSound())return;await edit("reverse");});
   function pendingEdit(){return pendingSound()||(mode==="censor"&&regions.length>0);}
   function paintRegions(){
    $("censor-fields").hidden=chosen<0;
    for(const op of ["beep","mute"])$("censor-"+op).setAttribute("aria-pressed",String(op===censor));
    $("censor-hint").textContent=regions.length?regions.length+" interval"+(regions.length===1?"":"s")+" · Drag to add, tap to edit.":"Drag across the waveform to highlight intervals.";
    if(chosen>=0){
     const r=regions[chosen];cs.value=MediaSources.formatTime(r.start);ce.value=MediaSources.formatTime(r.end);
    }
    wave.setRegions(regions,chosen);updateHistory();preview();wave.update();
   }
   function chooseCensor(value){
    censor=value;if(chosen>=0)regions[chosen].type=value;paintRegions();
   }
   function resetRange(){regions=[];chosen=-1;cs.value=ce.value=MediaSources.formatTime(0);paintRegions();}
   function chooseRegion(t){
    chosen=regions.findIndex(r=>t>=r.start&&t<r.end);
    if(chosen>=0)censor=regions[chosen].type;
    paintRegions();
   }
   function addRegion(a,b){
    a=Math.round(Math.max(0,Math.min(a,duration))*1000)/1000;
    b=Math.min(duration,Math.round(Math.max(0,Math.min(b,duration))*1000)/1000);
    if(b-a<.01)return false;
    if(regions.length>=64){message("Maximum 64 intervals.");return false;}
    if(regions.some(r=>a<r.end&&b>r.start)){message("Intervals cannot overlap. Tap an existing interval to edit it.");return false;}
    const r={start:a,end:b,type:censor};
    regions.push(r);regions.sort((x,y)=>x.start-y.start);chosen=regions.indexOf(r);
    message("");paintRegions();return true;
   }
   function adjustRegion(which,t){
    if(chosen<0||!Number.isFinite(t))return false;
    const r=regions[chosen],lo=regions[chosen-1]?.end||0,hi=regions[chosen+1]?.start??duration;
    const value=Math.round(t*1000)/1000;
    if(which===0)r.start=Math.max(lo,Math.min(value,r.end-.01));
    else r.end=Math.min(hi,Math.max(value,r.start+.01));
    paintRegions();return true;
   }
   function removeRegion(){if(chosen<0)return;regions.splice(chosen,1);chosen=-1;paintRegions();}
   async function applyCensor(){
    if(!regions.length)return true;
    const data=new TextEncoder().encode(JSON.stringify(regions)),header=new Uint8Array(4);new DataView(header.buffer).setUint32(0,data.length,false);
    return edit("censor",{},new Blob([header,data,current.blob],{type:"application/octet-stream"}));
   }
   function resetAll(){selected=entries[0];updateSound(true);censor="beep";resetRange();}
   for(const [i,field] of [cs,ce].entries())field.addEventListener("change",()=>{if(!ready||request||chosen<0)return;if(!adjustRegion(i,MediaSources.parseTime(field.value)))paintRegions();});
   for(const op of ["beep","mute"])$("censor-"+op).addEventListener("click",()=>chooseCensor(op));
   $("sound-tab").addEventListener("click",()=>switchTool("sound"));
   $("censor-tab").addEventListener("click",()=>switchTool("censor"));
   slider.addEventListener("input",()=>updateSound());
   $("sound-apply").addEventListener("click",applySound);
   $("censor-delete").addEventListener("click",removeRegion);
   $("censor-apply").addEventListener("click",applyCensor);
   // Initial state is established after audioEffects has been assigned.
   return {reset:resetAll,resetRange,get fields(){return chosen>=0?{start:cs,end:ce}:null;},censor:{choose:chooseRegion,add:addRegion,adjust:adjustRegion},preview,pending:pendingEdit,apply:()=>mode==="censor"?applyCensor():applySound(),resetSound:()=>mode==="censor"?resetRange():resetSound(),updateHistory};
  })();
  if(wave){
   window.addEventListener("media-preferences",e=>{if(["waveform","waveSeconds","waveSize"].includes(e.detail)&&current&&ready){wave.clear(false);wave.populate(current.blob);}});
   audioEffects.reset();
   $("wave-play").addEventListener("click",async()=>{
    if(!ready||request)return;
    if(mode==="trim"){await liveAudio.prepare();return playSelection(range());}
    if(!player.paused){player.pause();return;}
    const token=epoch,item=current,tool=mode;
    try{const prepared=await liveAudio.prepare(mode==="sound"||mode==="censor");if(mode==="censor"&&!prepared)return;if(ready&&!request&&epoch===token&&current===item&&mode===tool&&!document.getElementById("audio").hidden)await player.play();}catch{message("Unable to play audio.");}
   });
   $("wave-stop").addEventListener("click",()=>stopSelection(mode==="trim"?range():null));
  }
  undo.addEventListener("click",()=>{
   if(colors?.pending()){colors.reset();if(mode==="filters")colors.thumbnails();drawGrade();}
   else if(audioEffects?.pending())audioEffects.resetSound();
   else if(captionUndo())subtitles.undo();
   else travel(previous,next);
  });
  redo.addEventListener("click",()=>{if(colors?.pending()||audioEffects?.pending())return;if(captionRedo())subtitles.redo();else travel(next,previous);});
  save.addEventListener("click",async()=>{
   if(!ready||request||!current||savingExport)return;
   savingExport=true;controls();
   const token=epoch;let source,blob;
   try{
    if(mode==="trim"&&pending()&&(!await applyTrim()||epoch!==token))return;
    if(colors?.pending()&&(!await applyGrade()||epoch!==token))return;
    if(audioEffects?.pending()&&(!await audioEffects.apply()||epoch!==token))return;
    // Capture the exact immutable media object, caption values and filename
    // before rendering or opening the document picker. New edits are allowed
    // during the picker, but are never marked saved by this export.
    const item=current,cues=subtitles?subtitles.snapshot():[];
    if(!item||!cues||epoch!==token)return;
    const captionRevision=JSON.stringify(cues),filename=cues.length?original.replace(/\.[^.]+$/,"")+"-edited.mp4":item.name;
    source=MediaSpool.retain(item.blob);
    blob=video?await exportSubtitles(item,cues,token):MediaSpool.retain(item.blob);
    if(!blob||epoch!==token)return;
    const output=MediaSpool.isDisk(blob)&&!window.PeaNative?.beginExport?new Blob([await blob.arrayBuffer()],{type:blob.type}):blob;
    if(epoch!==token)return;
    if(await AppUI.download(output,filename)&&epoch===token){
     exported=new WeakRef(item);exportedCues=captionRevision;
    }
   }catch(error){if(epoch===token)message(error.message);}
   finally{MediaSpool.release(source);MediaSpool.release(blob);savingExport=false;controls();}
  });
  MediaPreviewLifecycle[kind]=active=>{
   if(!active){
    stop();cancelGradeFrame();if(trimFrame)cancelAnimationFrame(trimFrame);trimFrame=0;
    colors?.releasePreviews();if(gradeCanvas)gradeCanvas.width=gradeCanvas.height=1;film?.clear();wave?.clear(false);
    // Keep in-flight imports/exports alive, as well as edited content.
    // Unloading a ready player releases its decoded frames, not its Blob.
    if(current&&ready&&!request&&!suspended){
     if(!restoring)suspendedTime=player.currentTime||0;
     suspended=true;restoring=false;player.removeAttribute("src");player.load();
    }
   }else if(current){
    if(suspended){suspended=false;restoring=true;player.src=url;player.load();}
    else if(ready){drawGrade();if(mode==="trim")film?.populate(url);if(wave)wave.populate(current.blob);}
   }
  };
  window.addEventListener("pagehide",clear);
  select("trim");controls();
  return {extractAudio};
 }
})();
