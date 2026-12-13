"use strict";
/** Coordinate picker, camera and microphone sessions with page visibility. */
(()=>{
 const $=id=>document.getElementById(id);
 const {nearingLimit,offerOriginal}=AppUI;
 for(const kind of ["image","video"]){
  const picker=$(kind+"-capture-file");
  $("capture-"+kind).addEventListener("click",()=>{
   MediaSources.close();
   if(window.PeaNative?.armMediaCapture){
    const bytes=kind==="video"?Math.min(MediaPrefs.videoBytes,MediaPrefs.importBytes):MediaPrefs.importBytes;
    if(PeaNative.armMediaCapture(kind,bytes,MediaPrefs.videoSeconds))picker.click();
    else{const status=$(kind+"-status");status.textContent=tr("Camera unavailable.");status.hidden=false;}
   }else if((!window.PeaNative&&(navigator.userAgentData?.mobile||/Android|iPhone|iPad/i.test(navigator.userAgent)))||!navigator.mediaDevices?.getUserMedia)picker.click();
   else camera.open(kind);
  });
  picker.addEventListener("change",async()=>{
   const file=picker.files[0];if(!file)return;
   try{if(kind==="video")await MediaImports.chooseVideo(file,"video");else await MediaImports[kind](file); }
   finally{picker.value="";window.PeaNative?.releaseMediaCapture?.(file.name);}
  });
 }
 /** Release preview and encoder resources when the owning camera session ends. */
 const camera=(()=>{
  const dialog=$("camera-capture-dialog"),view=$("camera-capture-preview"),action=$("camera-capture-action"),cancel=$("camera-capture-cancel"),status=$("camera-capture-status"),timer=$("camera-capture-time");
  let generation=0,stream=null,recorder=null,kind="image",chunks=[],bytes=0,tick=0,finishing=false,failed=false;
  function release(){clearInterval(tick);tick=0;if(stream)for(const track of stream.getTracks())track.stop();stream=null;view.srcObject=null;}
  function close(){
   if(finishing)return;
   generation++;const r=recorder;recorder=null;if(r&&r.state!=="inactive")try{r.stop();}catch{}
   release();chunks=[];if(dialog.open)dialog.close();
  }
  /** Acquire the requested camera stream and report localized errors only to its active dialog. */
  async function open(type){
   if(dialog.open||document.hidden)return;
   kind=type;const token=++generation;action.disabled=true;cancel.disabled=false;timer.hidden=true;status.textContent=tr("Requesting camera…");dialog.showModal();
   AppIcons.set(action,type==="image"?"image":"video",type==="image"?"Take photo":"Record video");
   try{
    const input=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}},audio:type==="video"});
    if(token!==generation||document.hidden||!dialog.open){input.getTracks().forEach(t=>t.stop());return;}
    stream=input;view.srcObject=input;await view.play();
    if(token!==generation)return;
    action.disabled=false;status.textContent="";
   }catch(e){if(token===generation){release();status.textContent=tr(e.name==="NotAllowedError"?"Camera or microphone permission denied.":"Camera unavailable.");}}
  }
  function finish(){if(recorder?.state==="recording"){finishing=true;action.disabled=cancel.disabled=true;status.textContent=tr("Preparing video locally…");recorder.stop();release();}}
  action.addEventListener("click",async()=>{
   if(!stream||action.disabled||finishing)return;
   if(kind==="image"){
    if(!view.videoWidth||!view.videoHeight)return;
    const token=generation,c=document.createElement("canvas");c.width=view.videoWidth;c.height=view.videoHeight;c.getContext("2d").drawImage(view,0,0);
    action.disabled=true;release();
    const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",.95));c.width=c.height=1;
    if(token!==generation)return;
    if(blob)await MediaImports.image(new File([blob],"photo.jpg",{type:"image/jpeg"}));
    close();return;
   }
   if(recorder?.state==="recording"){finish();return;}
   if(!window.MediaRecorder){status.textContent=tr("Video recording unavailable.");return;}
   const token=generation;chunks=[];bytes=0;failed=false;
   try{
    const mime=["video/webm;codecs=vp8,opus","video/mp4","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
    const r=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:2000000,audioBitsPerSecond:64000}:{videoBitsPerSecond:2000000,audioBitsPerSecond:64000});recorder=r;
    const byteLimit=Math.min(MediaPrefs.videoBytes,MediaPrefs.importBytes);
    r.ondataavailable=e=>{
     if(token!==generation||!e.data.size)return;
     chunks.push(e.data);bytes+=e.data.size;
     if(nearingLimit(bytes,e.data.size,byteLimit))finish();
    };
    r.onerror=()=>{failed=true;finish();};
    r.onstop=async()=>{
     if(token!==generation)return;release();recorder=null;
     const blob=new Blob(chunks,{type:r.mimeType.split(";")[0]||"video/webm"});chunks=[];
     const ext=blob.type==="video/mp4"?"mp4":"webm";
     if(failed||!blob.size||blob.size>byteLimit){
      finishing=false;cancel.disabled=false;action.disabled=true;
      if(blob.size)offerOriginal(dialog,status,blob,"recording."+ext);else status.textContent=tr("No video captured.");
      return;
     }
     finishing=false;close();
     const file=new File([blob],"recording."+ext,{type:blob.type}),closed=generation;
     const opened=await MediaImports.chooseVideo(file,"video");
     if(!opened&&closed===generation&&!dialog.open&&!document.hidden){
      action.disabled=true;cancel.disabled=false;dialog.showModal();offerOriginal(dialog,status,blob,file.name);
     }
    };
    r.start(500);const started=performance.now();timer.hidden=false;timer.textContent="0:00";status.textContent=tr("Recording…");AppIcons.set(action,"stop","Stop recording");
    tick=setInterval(()=>{const sec=Math.floor((performance.now()-started)/1000);timer.textContent=Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0");if(sec>=MediaPrefs.videoSeconds)finish();},200);
   }catch{status.textContent=tr("Unable to record video.");release();action.disabled=true;}
  });
  cancel.addEventListener("click",close);dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
  dialog.addEventListener("close",()=>{if(stream||recorder)close();});
  window.addEventListener("pagehide",()=>{finishing=false;close();});
  window.addEventListener("hashchange",()=>{if(dialog.open&&location.hash!==(kind==="image"?"#images":"#video"))close();});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&dialog.open)close();});
  return {open};
 })();
 const dialog=$("audio-record-dialog"),record=$("capture-audio"),stop=$("audio-record-stop"),cancel=$("audio-record-cancel"),status=$("audio-record-status"),timer=$("audio-record-time");

 let generation=0,stream=null,recorder=null,tick=0,chunks=[],bytes=0,started=0,failed=false,finishing=false;
 function release(){
  clearInterval(tick);tick=0;
  if(stream){for(const track of stream.getTracks())track.stop();stream=null;}
 }
 function discard(){
  generation++;const r=recorder;recorder=null;
  if(r&&r.state!=="inactive")try{r.stop();}catch{}
  release();chunks=[];bytes=0;finishing=false;failed=false;
  if(dialog.open)dialog.close();
 }
 function stopRecording(){
  if(!recorder||recorder.state!=="recording")return;
  stop.disabled=true;finishing=true;cancel.disabled=true;status.textContent="Opening recording…";
  recorder.stop();release();
 }
 async function start(){
  if(dialog.open||document.hidden||$("open-audio").disabled)return;
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){$("audio-status").textContent="Microphone recording unavailable."; $("audio-status").hidden=false;return;}
  const token=++generation;chunks=[];bytes=0;failed=false;finishing=false;
  timer.textContent="0:00";status.textContent="Requesting microphone…";stop.disabled=true;cancel.disabled=false;
  dialog.showModal();
  try{
   const input=await navigator.mediaDevices.getUserMedia({audio:window.PeaNative?{echoCancellation:false,noiseSuppression:false,autoGainControl:false}:{channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true},video:false});
   if(token!==generation||document.hidden||!dialog.open){input.getTracks().forEach(t=>t.stop());return;}
   stream=input;
   const mime=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(t=>MediaRecorder.isTypeSupported(t));
   const r=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:64000}:{audioBitsPerSecond:64000});recorder=r;
   const byteLimit=Math.min(MediaPrefs.audioBytes,MediaPrefs.importBytes);
   r.ondataavailable=e=>{
    if(token!==generation||!e.data.size)return;
    chunks.push(e.data);bytes+=e.data.size;
    if(nearingLimit(bytes,e.data.size,byteLimit))stopRecording();
   };
   r.onerror=()=>{if(token===generation){failed=true;stopRecording();release();status.textContent="Recording failed.";stop.disabled=true;}};
   r.onstop=async()=>{
    if(token!==generation)return;
    release();recorder=null;stop.disabled=true;
    const blob=new Blob(chunks,{type:r.mimeType.split(";")[0]||"audio/webm"});chunks=[];
    if(!blob.size){status.textContent="No recording captured.";finishing=false;cancel.disabled=false;return;}
    // MediaRecorder containers may lack a duration; use the local audio extraction path.
    const ext=blob.type==="audio/mp4"?"m4a":blob.type==="audio/ogg"?"ogg":"webm";
    const file=new File([blob],"recording."+ext,{type:blob.type});
    finishing=true;status.textContent="Opening recording…";
    const ok=!failed&&blob.size<=byteLimit&&await MediaImports.recording(file).catch(()=>false);
    if(token!==generation)return;
    finishing=false;cancel.disabled=false;
    if(ok)dialog.close();else offerOriginal(dialog,status,blob,file.name);
   };
   r.start(500);started=performance.now();stop.disabled=false;status.textContent=tr("Recording…");
   tick=setInterval(()=>{
    const seconds=Math.floor((performance.now()-started)/1000);
    timer.textContent=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
    if(seconds>=MediaPrefs.audioSeconds)stopRecording();
   },200);
  }catch(e){if(token===generation){release();status.textContent=e.name==="NotAllowedError"?"Microphone permission denied.":"Unable to record audio.";stop.disabled=true;}}
 }
 record.addEventListener("click",()=>{MediaSources.close();start();});stop.addEventListener("click",stopRecording);cancel.addEventListener("click",discard);
 dialog.addEventListener("cancel",e=>{e.preventDefault();if(!finishing)discard();});
 dialog.addEventListener("close",()=>{if(stream||recorder)discard();});
 window.addEventListener("pagehide",discard);
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&dialog.open&&!finishing)discard();});
 window.addEventListener("hashchange",()=>{if(location.hash!=="#audio"&&dialog.open&&!finishing)discard();});
})();
