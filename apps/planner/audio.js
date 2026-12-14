"use strict";
// Local voice-note editor. Microphone access is requested only when the
// user presses Record or Dictate. Never starts on load or in the background.
/** Manage local voice recordings and optional transcription jobs with explicit release. */
const NotesAudio=(()=>{
 const MIME="audio/webm;codecs=opus";
 const streamed=()=>typeof window.PeaNative?.setNotesAwake==="function";
 let active=null;
 const awakeJobs=new Set(),transcriptionQueue=[],transcriptionRows=new WeakMap();
 let runningTranscript=false;
 // One offline engine, one request at a time. Queue separate recordings
 // instead of racing for its lock or reusing the previous result.
 function pumpTranscripts(){
  if(runningTranscript)return;
  const item=transcriptionQueue.shift();if(!item)return;
  item.signal.removeEventListener("abort",item.cancel);
  runningTranscript=true;
  Promise.resolve().then(()=>{item.signal.throwIfAborted();return item.run();})
   .then(item.resolve,item.reject).finally(()=>{runningTranscript=false;pumpTranscripts();});
 }
 function enqueueTranscript(run,signal){
  return new Promise((resolve,reject)=>{
   if(signal.aborted){reject(signal.reason);return;}
   const item={run,signal,resolve,reject,cancel:()=>{
    const i=transcriptionQueue.indexOf(item);if(i>=0)transcriptionQueue.splice(i,1);
    reject(signal.reason);
   }};
   signal.addEventListener("abort",item.cancel,{once:true});transcriptionQueue.push(item);pumpTranscripts();
  });
 }
 function cancelWithin(root){for(const box of root.querySelectorAll(".audio-block"))transcriptionRows.get(box)?.abort();}

 function transcriptionAwake(token,on){if(on)awakeJobs.add(token);else awakeJobs.delete(token);window.PeaNative?.setNotesAwake?.("transcription",awakeJobs.size>0);}
 const el=AppUI.element;
 const audioIcons={"● Record":["microphone","Record"],"■ Stop":["stop","Stop recording"],Save:["check","Save recording"],Cancel:["xmark","Cancel"],"×":["xmark","Close"]};
 function button(label,fn){const b=el("button",tr(label));b.type="button";b.onclick=fn;if(audioIcons[label])AppIcons.set(b,...audioIcons[label]);return b;}
 const stamp=ms=>ms<3600000?AppUI.formatTime(ms/1000,0):Math.floor(ms/3600000)+":"+String(Math.floor(ms/60000)%60).padStart(2,"0")+":"+String(Math.floor(ms/1000)%60).padStart(2,"0");
 // Native audio decoding, with the same borderless controls as the app.
 function playback(label,duration=0){
  const box=el("div",undefined,"audio-playback app-playback"),player=el("audio"),time=el("span","0:00","audio-playback-time"),seek=el("input");
  player.preload="metadata";player.hidden=true;player.setAttribute("aria-label",label);
  let fallback=duration/1000;
  const total=()=>Number.isFinite(player.duration)&&player.duration>0?player.duration:fallback;
  const play=button("",async()=>{
   try{if(player.paused){if(player.ended)player.currentTime=0;await player.play();}else player.pause();}
   catch{time.textContent=tr("Playback unavailable");}
  });
  const stop=button("",()=>{player.pause();try{player.currentTime=0;}catch{}refresh();});
  AppIcons.set(stop,"stop","Stop playback");AppUI.explain(play,"Play / Pause","Start or pause playback of this recording.");AppUI.explain(stop,"Stop playback","Stop playback and return to the beginning.");
  seek.type="range";seek.min="0";seek.max="0";seek.step="0.1";seek.value="0";seek.setAttribute("aria-label",tr("Playback position"));
  seek.addEventListener("input",()=>{try{player.currentTime=Number(seek.value);}catch{}refresh();});
  function refresh(){
   const paused=player.paused||player.ended,label=paused?"Play recording":"Pause playback";if(play.getAttribute("aria-label")!==tr(label))AppIcons.set(play,paused?"play":"pause",label);
   const end=total(),at=Number.isFinite(player.currentTime)?player.currentTime:0;
   seek.max=String(Math.max(0,end));seek.disabled=!(end>0);seek.value=String(Math.min(at,end));
   time.textContent=stamp(at*1000)+" / "+stamp(end*1000);
   seek.setAttribute("aria-valuetext",time.textContent);
  }
  for(const event of ["loadedmetadata","durationchange","timeupdate","play","pause","ended","emptied"])player.addEventListener(event,refresh);
  player.addEventListener("error",()=>{time.textContent=tr("Playback unavailable");});
  box.append(player,play,stop,seek,time);refresh();
  return {box,player,setSource(src,ms){player.pause();fallback=ms/1000;if(src)player.src=src;else player.removeAttribute("src");player.load();refresh();}};
 }
 function render(parent,b,asset,remove,transcribe){
  const box=el("div",undefined,"audio-block"),meta=el("div",undefined,"audio-meta");
  const title=el("span",b.label||tr("Voice note"),"audio-title");
  const action=button("",async()=>{if((await AppUI.ask("Permanently delete this recording from this note and its history? This cannot be undone.")))remove();});
  action.className="audio-delete";action.setAttribute("aria-label",tr("Delete voice note"));
  AppIcons.set(action,"trash-can","Delete voice note");AppUI.explain(action,"Delete voice note","Permanently remove this recording from the note and its history after confirmation.");
  meta.append(title);
  box.append(meta);
  if(transcribe&&asset?.mime==="audio/webm"){
   const info=el("small","","audio-transcript-status");info.setAttribute("role","status");info.hidden=true;
   let job=null;
   const convert=button("",async()=>{
    if(job){job.abort();return;}
    job=new AbortController();const current=job;transcriptionRows.set(box,current);
    const background=()=>{if(document.hidden)current.abort();};
    const leave=()=>current.abort();
    document.addEventListener("visibilitychange",background);
    window.addEventListener("pagehide",leave,{once:true});
    transcriptionAwake(current,true);
    AppIcons.set(convert,"stop","Cancel transcription");
    info.hidden=false;info.textContent=tr(runningTranscript?"Queued":"Transcribing locally…");
    try{
     const added=await enqueueTranscript(()=>{
      current.signal.throwIfAborted();
      if(!box.isConnected)throw Error("Voice note is no longer open");
      info.textContent=tr("Transcribing locally…");
      return transcribe(current.signal);
     },current.signal);
     info.textContent=tr(added?"Transcript added below":"No speech detected");
    }
    catch(e){info.textContent=current.signal.aborted?"Transcription cancelled":e.message||"Transcription failed";}
    finally{
     document.removeEventListener("visibilitychange",background);
     window.removeEventListener("pagehide",leave);
     transcriptionAwake(current,false);
     transcriptionRows.delete(box);job=null;AppIcons.set(convert,"file-lines","Transcribe audio");
    }
   });
   AppUI.explain(convert,"Transcribe audio / Cancel transcription","Create a local transcript of this recording, or cancel the current transcription.");convert.className="audio-transcribe";AppIcons.set(convert,"file-lines","Transcribe audio");
   meta.append(convert);box.append(info);
  }
  meta.append(action);
  if(asset?.mime==="audio/webm"){
   const control=playback(b.label||tr("Voice note"),b.duration);control.setSource(asset.stream?"/api/planner/audio/"+encodeURIComponent(asset.id):"data:audio/webm;base64,"+asset.data,b.duration);box.append(control.box);
  }else box.append(el("small",tr("Audio unavailable"),"notes-muted"));
  parent.append(box);
 }
 /** Prefer raw capture on Android, falling back only for recoverable device errors. */
 async function microphone(current){
  const audio=window.PeaNative?{echoCancellation:false,noiseSuppression:false,autoGainControl:false}:
   {channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true};
  try{return await navigator.mediaDevices.getUserMedia({audio,video:false});}
  catch(e){
   if(!current()||document.hidden||!["NotReadableError","OverconstrainedError","AbortError"].includes(e.name))throw e;
   return navigator.mediaDevices.getUserMedia({audio:true,video:false});
  }
 }
 // Prepare the audio graph on the explicit Record or Dictate gesture. A permission
 // dialog can outlast browser user activation; recording must not wait for it.
 function prepareLiveCapture(){
  let context;
  try{
   try{context=new AudioContext({sampleRate:16000});}catch{context=new AudioContext();}
   if(!context.audioWorklet)throw Error("Live PCM capture unavailable");
   const ready=Promise.all([context.resume(),context.audioWorklet.addModule("/planner/live-worklet.js")]).then(()=>null,e=>e);
   return {context,ready,close(){context.close().catch(()=>{});}};
  }catch(e){if(context)context.close().catch(()=>{});return {context:null,ready:Promise.resolve(e),close(){}};}
 }
 // A single optional live session. Capture starts independently of model loading.
 /** Own worklet and request cancellation for one optional live transcript. */
 function liveSession(input,prepared,prior,onText,onError,onDone,onCapture,dictation=false){
  const token=crypto.randomUUID().replaceAll("-",""),abort=new AbortController();
  let context=prepared.context,node,source,initTimer,cancelRequest,started=false,closed=false,queued=0,chain=Promise.resolve(),flushResolve,transcript="",finishPromise;
  function release(){clearTimeout(initTimer);try{source?.disconnect();}catch{}try{node?.disconnect();node?.port.close();}catch{}if(context)context.close().catch(()=>{});context=null;node=source=null;}
  /** Bound live JSON exchange by the remaining session and each request deadline. */
  async function request(name,body={},timeout=100000){
   return AppUI.withDeadline(timeout,abort.signal,/** Consume the response before releasing its deadline. */ async signal=>{
   const r=await fetch("/api/planner/live_"+name,{method:"POST",headers:{"X-Local-Planner":"1","Content-Type":"application/json"},body:JSON.stringify({token,...body}),cache:"no-store",signal});
   const d=await r.json();if(!r.ok)throw Error(d.error||"Live transcription unavailable");return d;
   });
  }
  /** Stop capture and allow one independent, time-bounded cancellation notice. */
  function stop(){
   if(closed)return cancelRequest||Promise.resolve();closed=true;abort.abort();release();flushResolve?.();
   cancelRequest=AppUI.withDeadline(4000,null,/** Notify the local transcription worker after page exit. */ signal=>fetch("/api/planner/live_cancel",{method:"POST",headers:{"X-Local-Planner":"1","Content-Type":"application/json"},body:JSON.stringify({token}),cache:"no-store",keepalive:true,signal})).catch(()=>{});
   return cancelRequest;
  }
  function fail(e){if(closed)return;stop();onError(e.message||"Live transcription unavailable");}
  /** Publish the cumulative committed transcript without deduplicating spoken words. */
  function append(text){
   if(!text)return;
   // The worker commits non-overlapping PCM intervals. Never remove repeated
   // words here. Preserve whitespace supplied by Whisper.
   const next=transcript+(/[\p{L}\p{N}]$/u.test(transcript)&&/^[\p{L}\p{N}]/u.test(text)?" ":"")+text;
   transcript=next;onText(transcript.trimStart());
  }
  const ready=Promise.resolve(prior).then(/** Start after the prior worker has released its resources. */ ()=>closed?null:request("start",dictation?{dictation:true}:{})).catch(e=>{fail(e);return null;});
  /** Bound pending PCM and send frames in capture order. */
  function enqueue(buffer){
   if(closed)return;
   const bytes=new Uint8Array(buffer);
   // Allow the larger model to absorb short processing bursts. At most
   // 30 seconds (~960 KiB) of PCM may be waiting in memory.
   if(++queued>(dictation?60:15)){fail(Error("Live transcription fell behind; recording continues. Transcribe the saved audio afterward."));return;}
   chain=chain.then(async()=>{
    await ready;if(closed)return;
    let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    const result=await request("push",{pcm:btoa(binary)});if(!closed)append(result.text||"");
   }).catch(fail).finally(()=>{queued--;});
  }
  Promise.resolve().then(/** Attach the worklet to the current stream before enabling Finish. */ async()=>{
   if(closed)return;
   try{
    initTimer=setTimeout(()=>fail(Error("Live capture could not start; recording continues")),5000);
    const error=await prepared.ready;if(closed)return;if(error)throw error;
    if(!context||context.state!=="running")throw Error("Live PCM capture unavailable");
    node=new AudioWorkletNode(context,"notes-live-pcm",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],processorOptions:{dictation}});
    node.onprocessorerror=()=>fail(Error("Live PCM capture failed; recording continues"));
    source=context.createMediaStreamSource(input);
    node.port.onmessage=e=>{if(e.data==="finished")flushResolve?.(true);else if(e.data instanceof ArrayBuffer)enqueue(e.data);};
    source.connect(node);node.connect(context.destination);started=true;clearTimeout(initTimer);onCapture?.();
    context.onstatechange=()=>{if(!closed&&context&&context.state!=="running")fail(Error("Live capture interrupted; recording continues"));};
   }catch(e){fail(e);}
  });
  function finish(){
   if(finishPromise)return finishPromise;
   if(closed)return Promise.resolve();
   if(!started){fail(Error("Live capture was not ready; recording is preserved"));return Promise.resolve();}
   finishPromise=(async()=>{
    try{
     const flushed=new Promise(resolve=>{flushResolve=resolve;});node.port.postMessage("finish");
     let timer;const ack=await Promise.race([flushed,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),1500);})]);clearTimeout(timer);
     if(closed)return;if(!ack)throw Error("Live audio could not be fully captured; recording is preserved");
     release();await chain;await ready;if(closed)return;
     const result=await request("finish");if(closed)return;append(result.text||"");
     // A successful final request has already reaped the worker.
     closed=true;abort.abort();onDone();
    }catch(e){fail(e);}
   })();
   return finishPromise;
  }
  return {finish,stop};
 }
 /** Offer speech input only inside the native Notes runtime with the local PCM path. */
 function canDictate(){
  return streamed()&&!!(navigator.mediaDevices?.getUserMedia&&window.AudioContext&&window.AudioWorkletNode);
 }
 let dictationCleanup=Promise.resolve(),dictationControl=null,dictationCompletion=null;
 /** End active dictation, keeping text already inserted. Returns whether a session existed. */
 function stopDictation(cancel=false){
  if(!dictationControl)return false;
  dictationControl(cancel);return true;
 }
 /** Drain a dictation before saving, including its final recognized words. */
 function finishDictation(){
  const pending=dictationCompletion;
  stopDictation();
  return pending||Promise.resolve();
 }
 /** Own a foreground-only microphone session; publish text directly into its bound editor. */
 function dictate(apply,notice){
  if(active||document.hidden||!canDictate())return false;
  let stream=null,prepared=null,session=null,closed=false,phase="request",stopRequested=false;
  const token={};
  let complete;
  dictationCompletion=new Promise(/** Resolve when this session releases its editor ownership. */ resolve=>{complete=resolve;});
  /** Paint both existing microphone controls, without creating an overlay or shifting focus. */
  function paint(state){
   document.body.dataset.dictationState=state;
   for(const button of document.querySelectorAll("[data-dictate-control]")){
    const label=state==="idle"?"Dictate":state==="finishing"?"Finishing transcript…":"Stop dictation";
    AppIcons.set(button,state==="idle"?"microphone":"stop",label,button.dataset.dictateControl==="footer");
    button.setAttribute("aria-pressed",String(state!=="idle"));
    button.disabled=state==="finishing";
   }
   document.dispatchEvent(new Event("mnml-dictation-state"));
  }
  /** Release capture, worker, wake lock and event ownership on every terminal path. */
  function dispose(message){
   if(closed)return;
   closed=true;
   for(const track of stream?.getTracks()||[])track.stop();
   stream=null;prepared?.close();prepared=null;
   if(session){dictationCleanup=session.stop();session=null;}
   transcriptionAwake(token,false);
   document.removeEventListener("visibilitychange",interrupt);
   window.removeEventListener("pagehide",disposeOnExit);
   document.removeEventListener("pointerdown",outside,true);
   document.removeEventListener("beforeinput",disposeOnExit,true);
   document.removeEventListener("keydown",key,true);
   if(active===dispose)active=null;
   dictationControl=null;dictationCompletion=null;complete();paint("idle");
   if(typeof message==="string")notice?.(message);
  }
  /** Abort pending inference on exit or direct edits; preserve committed editor content. */
  function disposeOnExit(){dispose();}
  /** Do not continue capturing in the background. */
  function interrupt(){if(document.hidden)dispose("Dictation interrupted");}
  /** Manual interaction with another editor control takes ownership of the document. */
  function outside(e){if(!e.target.closest("[data-dictate-control],#save-note"))dispose();}
  /** Hardware keyboard editing ends dictation before it can modify the anchored range. */
  function key(e){if(e.target.closest?.("[data-dictate-control],#save-note")&&["Enter"," "].includes(e.key)||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"))return;if(!["Tab","Shift","Control","Alt","Meta"].includes(e.key))dispose();}
  /** Flush the final partial frame; a second tap before permission cancels the request. */
  function finish(cancel){
   if(closed)return;
   if(cancel||phase==="request"){dispose();return;}
   if(phase==="finishing")return;
   stopRequested=true;
   if(phase!=="listening")return;
   phase="finishing";paint(phase);session.finish();
   for(const track of stream?.getTracks()||[])track.stop();
   stream=null;
  }
  /** Start immediately on the tap and discard late permission results after cancellation. */
  async function begin(){
   prepared=prepareLiveCapture();
   try{
    const input=await microphone(/** Retry only while this session owns the request. */ ()=>!closed);
    if(closed||document.hidden){
     for(const track of input.getTracks())track.stop();
     dispose();return;
    }
    stream=input;phase="starting";
    for(const track of input.getTracks())track.addEventListener?.("ended",/** Keep committed text after hardware interruption. */ ()=>{
     if(phase!=="finishing")dispose("Dictation interrupted");
    },{once:true});
    transcriptionAwake(token,true);
    session=liveSession(input,prepared,dictationCleanup,
     /** Reject stale ranges and never apply results after cancellation. */ text=>{
      if(closed)return;
      const result=apply(text);
      if(result!==true)dispose(result||"Insertion target changed");
     },
     /** The recording recovery instructions do not apply to dictation. */ message=>dispose(message==="Another transcription is running"?message:"Transcription failed"),
     /** Final words have already been applied. */ ()=>dispose(),
     /** Flush even if Stop was tapped during worklet startup. */ ()=>{
      phase="listening";paint(phase);if(stopRequested)finish(false);
     },true);
    prepared=null;
   }catch(error){dispose(error.name==="NotAllowedError"?"Microphone permission denied":"Microphone unavailable");}
  }
  active=dispose;dictationControl=finish;paint("request");
  document.addEventListener("visibilitychange",interrupt);
  window.addEventListener("pagehide",disposeOnExit);
  document.addEventListener("pointerdown",outside,true);
  document.addEventListener("beforeinput",disposeOnExit,true);
  document.addEventListener("keydown",key,true);
  begin();return true;
 }
 // Each encoded chunk is committed to disk before the next batch; a
 // process interruption leaves recoverable audio, not an hours-long RAM Blob.
 const spoolTransaction=(stores,mode,fn)=>NotesRecordingStore.transaction(stores,mode,fn);
 const forgetSpool=id=>NotesRecordingStore.forget(id);
 const readSpool=id=>NotesRecordingStore.read(id);
 async function recordingSpool(note,existing=null){
  const meta=existing||{id:crypto.randomUUID(),note,started:Date.now(),duration:0,parts:0};
  if(!existing)await spoolTransaction(["recordings"],"readwrite",tx=>tx.objectStore("recordings").put(meta));
  let chain=Promise.resolve(),pending=0,error=null,closing=null,disposed=false;
  return {
   id:meta.id,
   get pending(){return pending;},
   append(blob,duration){
    pending++;
    chain=chain.then(async()=>{
     if(error||disposed)return;
     const next={...meta,parts:meta.parts+1,duration};
     await spoolTransaction(["recordings","chunks"],"readwrite",tx=>{
      const records=tx.objectStore("recordings"),r=records.get(meta.id);
      r.onsuccess=()=>{if(!r.result){tx.abort();return;}tx.objectStore("chunks").put(blob,[meta.id,meta.parts]);records.put(next);};
     });
     Object.assign(meta,next);
    }).catch(e=>{error=e;}).finally(()=>pending--);
    return chain.then(()=>{if(error)throw error;});
   },
   finish(){
    if(!closing)closing=(async()=>{await chain;return readSpool(meta.id);})();
    return closing;
   },
   async dispose(){disposed=true;await chain;await forgetSpool(meta.id);}
  };
 }
 async function recoverSpool(note,hasAsset){
  const all=await spoolTransaction(["recordings"],"readonly",tx=>tx.objectStore("recordings").getAll());
  const candidates=all.filter(x=>x.note===note).sort((a,b)=>b.started-a.started);
  for(const meta of candidates){
   if(!meta.parts||await hasAsset?.(meta.id)){await forgetSpool(meta.id);continue;}
   return meta;
  }
  return null;
 }
 /** Open a voice recording editor. Only Record starts the microphone and the optional live transcript. */
 function open(save,options={}){
  if(active)return;
  const long=streamed(),LIMIT=long?Infinity:AppUI.number("notes-record-seconds",600,1,86400)*1000,byteLimit=long?Infinity:AppUI.number("notes-record-mib",8,1,8)*1024*1024;
  let originalCleanup=null,finalizing=false,live=null,liveFailed=false,preparation=null,priorCancellation=Promise.resolve();
  const liveAwake={};
  const dialog=el("dialog",undefined,"page-dialog audio-dialog"),head=el("div",undefined,"page-dialog-head"),body=el("div",undefined,"page-menu-body");
  dialog.setAttribute("aria-label","Record voice note");
  const status=el("p","Ready to record","audio-status"),timer=el("div","0:00","audio-timer"),preview=playback("Recording preview"),player=preview.player;
  status.setAttribute("role","status");preview.box.hidden=true;
  const {input:liveToggle,row:liveLabel}=AppUI.switchField("Live transcription",{classes:"audio-live-toggle"}),transcript=el("textarea",undefined,"audio-live-transcript"),liveStatus=el("small","","audio-transcript-status");
  AppUI.explain(liveToggle,"Live transcription","Transcribe speech locally while recording.");liveLabel.hidden=!window.PeaNative||!window.AudioContext||!window.AudioWorkletNode;
  transcript.hidden=true;transcript.readOnly=true;transcript.placeholder=tr("Listening…");transcript.setAttribute("aria-label","Live transcript");liveStatus.hidden=true;liveStatus.setAttribute("role","status");
  const cancelLive=button("",()=>endLive(true));AppIcons.set(cancelLive,"stop","Stop transcription");cancelLive.hidden=true;
  let stream=null,recorder=null,spool=null,chunks=[],bytes=0,blob=null,url=null,started=0,duration=0,interval=null,requesting=false,saving=false,closed=false,failed=false,interrupted=false;
  function release(){clearInterval(interval);window.PeaNative?.setNotesAwake?.("recording",false);stream?.getTracks().forEach(t=>t.stop());stream=null;}
  async function close(){if(!saving&&!finalizing&&(!(blob||bytes||finalizing||recorder?.state==="recording")||(await AppUI.ask("Discard unsaved recording?")))&&!closed&&!saving&&!finalizing){dialog.close();dispose();}}
  function endLive(cancel=false){
   if(!live)return;
   if(cancel){transcriptionAwake(liveAwake,false);priorCancellation=live.stop();live=null;liveFailed=true;cancelLive.hidden=true;transcript.readOnly=recorder?.state==="recording";liveStatus.textContent="Live transcript incomplete";return;}
   liveStatus.textContent=tr("Finishing transcript…");transcriptionAwake(liveAwake,true);live.finish();
  }
  function stop(){
   if(recorder?.state==="recording"){endLive();finalizing=true;duration=Math.round(performance.now()-started);recorder.stop();}
   release();
  }
  const record=button("● Record",/** Request permission on demand and open the voice note recorder. */ async()=>{
   if(requesting||finalizing||recorder?.state==="recording"||saving||document.hidden)return;
   if(blob&&!(await AppUI.ask("Replace unsaved recording?")))return;
   if(closed||requesting||finalizing||saving||document.hidden)return;
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder||!MediaRecorder.isTypeSupported(MIME)){status.textContent=tr("WebM audio recording is unavailable in this browser.");return;}
   requesting=true;interrupted=false;record.disabled=true;store.disabled=true;liveToggle.disabled=true;status.textContent=tr("Microphone permission required");
   window.PeaNative?.setNotesAwake?.("recording",true);
   if(liveToggle.checked)preparation=prepareLiveCapture();
   try{
    const input=await microphone(/** Do not retry after cancellation. */ ()=>!closed&&!interrupted);
    if(closed||interrupted||document.hidden){input.getTracks().forEach(t=>t.stop());release();if(!closed){record.disabled=false;liveToggle.disabled=false;status.textContent=tr("Recording cancelled");store.disabled=!blob||(!long&&failed)||blob.size>byteLimit;}return;}
    stream=input;
    if(long){
     await options.prepare?.();
     // If the device cannot persist audio, do not start an unbounded
     // memory-only capture. Keep any previous recording until setup succeeds.
     if(closed||interrupted||document.hidden){release();return;}
     const next=await recordingSpool(options.noteId);
     if(closed||interrupted||document.hidden){await next.dispose();release();if(!closed){record.disabled=false;liveToggle.disabled=false;store.disabled=!blob||failed;}return;}
     if(spool){await spool.dispose();spool=null;}
     if(closed||interrupted||document.hidden){await next.dispose();release();return;}
     spool=next;
    }
    originalCleanup?.();originalCleanup=null;if(url)URL.revokeObjectURL(url);url=null;blob=null;preview.setSource(null,0);preview.box.hidden=true;
    chunks=[];bytes=0;duration=0;failed=false;if(live)priorCancellation=live.stop();live=null;liveFailed=false;transcript.value="";transcript.hidden=!liveToggle.checked;transcript.readOnly=true;liveStatus.hidden=!liveToggle.checked;liveStatus.textContent=liveToggle.checked?"Listening…":"";cancelLive.hidden=!liveToggle.checked;
    recorder=new MediaRecorder(stream,{mimeType:MIME,audioBitsPerSecond:64000});
    recorder.ondataavailable=e=>{
     if(closed||!e.data.size)return;
     bytes+=e.data.size;
     if(spool){
      const target=spool;
      target.append(e.data,Math.max(0,Math.round(performance.now()-started))).catch(()=>{if(!closed&&spool===target){failed=true;status.textContent=tr("Recording storage unavailable");stop();}});
      if(target.pending>16){failed=true;status.textContent=tr("Recording storage fell behind");stop();}
     }else{chunks.push(e.data);if(AppUI.nearingLimit(bytes,e.data.size,byteLimit))stop();}
    };
    recorder.onerror=()=>{failed=true;stop();status.textContent=tr("Recording interrupted");};
    recorder.onstop=async()=>{
     if(closed){release();return;}
     if(live)endLive();release();
     if(spool){try{blob=await spool.finish();}catch(e){status.textContent=tr("Could not finalize recording; check storage");failed=true;}}
     if(closed)return;
     finalizing=false;liveToggle.disabled=false;
     if(!live){cancelLive.hidden=true;transcript.readOnly=false;if(!transcript.hidden&&!liveFailed)liveStatus.textContent=transcript.value?"":"No speech detected";}
     if(!duration&&started)duration=Math.round(performance.now()-started);
     stopButton.disabled=true;record.disabled=false;AppIcons.set(record,"microphone","Record again");
     if(!spool)blob=chunks.length?new Blob(chunks,{type:"audio/webm"}):null;chunks=[];
     if(!blob?.size){status.textContent=tr("No recording saved");return;}
     url=URL.createObjectURL(blob);preview.setSource(url,duration);preview.box.hidden=false;timer.textContent=stamp(duration);
     store.disabled=(!long&&failed)||blob.size>byteLimit;
     if(store.disabled)originalCleanup=AppUI.offerOriginal(dialog,status,blob,"voice-note.webm");else status.textContent=failed?"Recording interrupted; review and save captured audio":"Review or save";
    };
    recorder.start(long?5000:1000);started=performance.now();stopButton.disabled=false;status.textContent=tr("Recording…");timer.textContent="0:00";
    if(liveToggle.checked){
     liveStatus.textContent=tr("Listening…");
     live=liveSession(stream,preparation,priorCancellation,text=>{if(!closed){transcript.value=text;transcript.scrollTop=transcript.scrollHeight;}},message=>{transcriptionAwake(liveAwake,false);if(!closed){if(live)priorCancellation=live.stop();live=null;liveFailed=true;liveStatus.textContent=message;cancelLive.hidden=true;transcript.readOnly=recorder?.state==="recording";}},()=>{transcriptionAwake(liveAwake,false);if(!closed){live=null;liveFailed=false;liveStatus.textContent=transcript.value?"":"No speech detected";cancelLive.hidden=true;transcript.readOnly=recorder?.state==="recording";}});
     preparation=null;
    }
    interval=setInterval(()=>{const elapsed=performance.now()-started;timer.textContent=stamp(elapsed);if(elapsed>=LIMIT)stop();},200);
   }catch(e){live?.stop();live=null;release();liveToggle.disabled=false;cancelLive.hidden=true;record.disabled=false;store.disabled=!blob||(!long&&failed)||blob.size>byteLimit;status.textContent=e.name==="NotAllowedError"?"Microphone permission denied. Enable microphone access in Android settings.":e.name==="NotReadableError"?"Microphone unavailable. Close other recording apps and try again.":e.message||"Cannot record audio";}
   finally{preparation?.close();preparation=null;requesting=false;}
  });
  const stopButton=button("■ Stop",stop);stopButton.disabled=true;
  const store=button("Save",async()=>{
   if(!blob||saving||(!long&&failed)||blob.size>byteLimit)return;
   if(live&&!(await AppUI.ask("Save with the current, incomplete transcript?")))return;
   if(closed||!blob||saving||document.hidden)return;
   if(live)endLive(true);
   saving=true;store.disabled=true;record.disabled=true;
   try{await save(blob,duration,transcript.hidden?"":transcript.value.trim(),spool?.id);blob=null;bytes=0;saving=false;close();}
   catch(e){status.textContent=e.message||"Could not save recording";saving=false;store.disabled=false;record.disabled=false;}
  });store.disabled=true;
  const controls=el("div",undefined,"audio-controls");
  head.append(el("strong",tr("Voice note")),button("×",close));head.lastChild.setAttribute("aria-label",tr("Cancel"));
  AppUI.explain(record,"Record","Start recording after microphone permission is granted.");
  AppUI.explain(stopButton,"Stop recording","Finish recording and prepare a playback preview.");
  AppUI.explain(store,"Save recording","Save this recording and any transcript into the note.");
  controls.append(record,stopButton,store);const liveRow=el("div",undefined,"audio-live-status");liveRow.append(liveStatus,cancelLive);body.append(timer,status,liveLabel,transcript,liveRow,preview.box,controls);dialog.append(head,body);document.body.append(dialog);
  function hidden(){if(document.hidden){interrupted=true;preparation?.close();preparation=null;endLive(true);stop();}}
  function dispose(preserve=false){if(closed)return;closed=true;transcriptionAwake(liveAwake,false);preparation?.close();preparation=null;live?.stop();live=null;transcript.value="";stop();originalCleanup?.();document.removeEventListener("visibilitychange",hidden);player.pause();if(url)URL.revokeObjectURL(url);preview.setSource(null,0);if(!preserve)spool?.dispose().catch(()=>{});spool=null;dialog.remove();if(active===dispose)active=null;}
  active=dispose;document.addEventListener("visibilitychange",hidden);dialog.addEventListener("cancel",e=>{e.preventDefault();close();});dialog.addEventListener("close",()=>dispose(),{once:true});dialog.showModal();
  if(long&&options.noteId){
   requesting=true;record.disabled=true;
   recoverSpool(options.noteId,options.hasAsset).then(async meta=>{
    if(closed||!meta)return;
    const recovered=await recordingSpool(options.noteId,meta);
    const file=await recovered.finish();
    if(closed)return;
    if(!file.size){await recovered.dispose();return;}
    spool=recovered;blob=file;bytes=file.size;duration=meta.duration;
    url=URL.createObjectURL(blob);preview.setSource(url,duration);preview.box.hidden=false;timer.textContent=stamp(duration);
    status.textContent=tr("Recovered unsaved recording");store.disabled=false;AppIcons.set(record,"microphone","Record again");
   }).catch(()=>{if(!closed)status.textContent=tr("Recording recovery unavailable");}).finally(()=>{requesting=false;if(!closed)record.disabled=false;});
  }
 }
 window.addEventListener("pagehide",()=>active?.(true));
 return {open,render,dictate,stopDictation,finishDictation,canDictate,cancelWithin,busy:()=>!!active};
})();
