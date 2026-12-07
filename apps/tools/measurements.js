"use strict";
(()=>{
 const t=x=>typeof tr==="function"?tr(x):x,finite=Number.isFinite,el=AppUI.element;
 const definitions={
 room:{title:"Room Decay",icon:"microphone",hint:"500 Hz · 1 kHz",instruction:"Place the phone and clap three times from the same position, only when ready.",unit:"s"},
 pcg:{title:"Heart sounds",icon:"microphone",hint:"Phonocardiography",instruction:"Rest the microphone opening gently against your chest. Keep still and breathe normally.",unit:"s"},
 pulse:{title:"Pulse",icon:"heart-pulse",hint:"Optical pulse rate",instruction:"Lightly cover the rear camera with a fingertip. Remove it if the phone becomes warm.",unit:"bpm"},
 voice:{title:"Voice Hold",icon:"microphone",hint:"Voiced duration · pitch",instruction:"Wait for the prompt, then sustain a comfortable vowel at a steady distance.",unit:"s"},
 pitch:{title:"Pitch",icon:"microphone",hint:"Fundamental frequency",instruction:"Speak or sing a steady note.",unit:"Hz"}
 };
 const format=(v,d=1)=>AppUI.formatNumber(v,d);
 let token=0,current=null,dialog=null,previousBack=null;
 const optical=k=>k==="pulse";
 const definition=k=>definitions[k];
 const button=(label,fn,icon="check")=>{const b=el("button");b.type="button";AppIcons.set(b,icon,label,!["play","pause","arrow-left","xmark"].includes(icon));b.onclick=fn;return b;};
 function releaseAudio(s){
  if(!s?.audio)return;
  s.audio.pause();s.audio.removeAttribute("src");s.audio.load();
  if(s.audioURL)URL.revokeObjectURL(s.audioURL);
  s.audioURL=null;s.audioBlob=null;s.audio.hidden=true;
 }
 function wav(pcm,rate){
  if(rate!==8000||typeof pcm!=="string"||pcm.length>640000)throw Error(t("Invalid recording"));
  const bytes=atob(pcm);
  if(bytes.length<80000||bytes.length>480000||bytes.length%2)throw Error(t("Invalid recording"));
  const data=new Uint8Array(44+bytes.length),v=new DataView(data.buffer);
  for(const [offset,label] of [[0,"RIFF"],[8,"WAVE"],[12,"fmt "],[36,"data"]])for(let i=0;i<4;i++)data[offset+i]=label.charCodeAt(i);
  v.setUint32(4,data.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,bytes.length,true);
  for(let i=0;i<bytes.length;i++)data[44+i]=bytes.charCodeAt(i);
  return new Blob([data],{type:"audio/wav"});
 }
 function stop(s=current,status="Stopped"){
 if(!s)return;
 token++;if(s.running){if(optical(s.kind))window.PeaNative?.setOpticalSession?.("",token);else window.PeaNative?.setAcousticSession?.("",token);}
 s.running=false;s.start.hidden=false;s.stop.hidden=true;s.finish.hidden=true;s.finish.disabled=false;s.progress.hidden=true;
 if(status)s.status.textContent=t(status);
 }
 function closeView(){
  if(!dialog)return false;
  stop(current);discardResult(current);current=null;dialog.remove();dialog=null;
  document.getElementById("instrument-menu").hidden=false;
  document.getElementById("instrument-nav").hidden=false;
  window.peaAppBack=previousBack;restoreToolCatalog();return true;
 }
 function modal(title){
  if(dialog)closeView();
  if(tool)closeTool();rememberToolCatalog();
  const d=el("section",undefined,"measurement-view"),head=el("div",undefined,"section-title");d.setAttribute("aria-label",t(title));
  const close=button("Back",closeView,"arrow-left");AppIcons.set(close,"arrow-left","Back");head.append(close,el("h2",t(title)));d.append(head);
  document.getElementById("instrument-menu").hidden=true;document.getElementById("instrument-nav").hidden=true;
  document.getElementById("instruments-section").append(d);dialog=d;previousBack=window.peaAppBack;window.peaAppBack=closeView;window.scrollTo(0,0);return d;
 }
 function validResult(k,d){return k==="pcg"?finite(d.duration)&&d.duration>=5&&d.duration<=30&&typeof d.pcm==="string":k==="room"?finite(d.duration)&&finite(d.low)&&finite(d.high):k==="voice"?finite(d.duration)&&finite(d.pitch):finite(d.rate);}
 function resultText(k,d){return k==="pcg"?format(d.duration,1)+" s":k==="room"?format(d.duration,2)+" s · "+t("midrange"):k==="voice"?format(d.duration,1)+" s · "+format(d.pitch,0)+" Hz":format(d.rate,0)+" "+t(definition(k).unit);}
 function svgNode(tag,attrs={},text){const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;}
 function draw(s,d){
 const svg=s.graph;svg.replaceChildren();
 if(!Array.isArray(d.times)||!Array.isArray(d.trace)||!d.times.length){svg.setAttribute("hidden","");return;}
 const values=d.trace.concat(d.trace2||[]).filter(finite);
 if(!values.length){svg.setAttribute("hidden","");return;}
 svg.removeAttribute("hidden");const lo=s.kind==="pcg"?0:s.kind==="room"?-40:s.kind==="voice"?Math.min(-100,...values):s.kind==="pitch"?50:Math.min(...values),hi=s.kind==="room"?0:s.kind==="voice"?Math.max(100,...values):s.kind==="pitch"?500:Math.max(...values);
 const x=v=>42+270*(v-d.times[0])/Math.max(.01,d.times.at(-1)-d.times[0]),y=v=>128-112*(v-lo)/Math.max(1e-8,hi-lo);
 for(const v of [hi,(hi+lo)/2,lo]){const yy=y(v);svg.append(svgNode("line",{x1:42,y1:yy,x2:312,y2:yy,class:"ping-grid"}),svgNode("text",{x:2,y:yy+3,class:"instrument-text"},format(v,s.kind==="pulse"||s.kind==="pcg"?4:1)));}
 if(s.kind==="room")for(const v of [-5,-25])svg.append(svgNode("line",{x1:42,y1:y(v),x2:312,y2:y(v),class:"measurement-zero"}));
 for(const [index,arr] of [d.trace,d.trace2].entries()){
 if(!arr)continue;
 let path="",segment="",last=null,lastFit=null;
 for(let i=0;i<d.times.length;i++){
 const v=arr[i];if(!finite(v)){last=null;lastFit=null;continue;}
 const part=x(d.times[i]).toFixed(2)+" "+y(Math.min(hi,Math.max(lo,v))).toFixed(2);path+=(last===null?"M":"L")+part;last=i;
 if(s.kind==="room"&&v<=-5&&v>=-25){segment+=(lastFit===null?"M":"L")+part;lastFit=i;}else lastFit=null;
 }
 svg.append(svgNode("path",{d:path,fill:"none",class:"history-line series-"+index}));
 if(segment)svg.append(svgNode("path",{d:segment,fill:"none",class:"measurement-fit"}));
 }
 for(const v of d.markers||[])svg.append(svgNode("line",{x1:x(v),x2:x(v),y1:18,y2:128,class:"measurement-marker"}));
 svg.append(svgNode("text",{x:42,y:146,class:"instrument-text"},format(d.times[0],1)+" s"),svgNode("text",{x:312,y:146,"text-anchor":"end",class:"instrument-text"},format(d.times.at(-1),1)+" s"));
 const label=s.kind==="pcg"?"Heart sound envelope · RMS":s.kind==="room"?"Energy decay · dB":s.kind==="voice"?"Pitch deviation · cents":s.kind==="pulse"?"Optical pulse waveform":s.kind==="pitch"?"Fundamental frequency · Hz":"Respiratory motion · detected cycles";svg.setAttribute("aria-label",t(label));
 s.legend.textContent=t(label)+(s.kind==="room"?" · 500 Hz / 1 kHz":"");
 }
 function showResult(s,data){
 if(s.kind==="pcg"){
  try{
   releaseAudio(s);s.audioBlob=wav(data.pcm,data.sampleRate);s.audioURL=URL.createObjectURL(s.audioBlob);
   s.audio.src=s.audioURL;s.audio.hidden=false;
  }catch{releaseAudio(s);s.status.textContent=t("Invalid recording");return false;}
  // Keep the Blob, not a second base64 copy.
  delete data.pcm;
 }
 s.pitchTimes=[];s.pitchValues=[];if(s.instruction)s.instruction.hidden=true;s.dialog.querySelector(".pulse-placement")?.setAttribute("hidden","");s.head.textContent=resultText(s.kind,data);s.legend.textContent="";draw(s,data);s.detailValues.replaceChildren();
 const values=s.kind==="pcg"?[["Recording duration",format(data.duration,1)+" s"],["Listening band","20–500 Hz"],["Analysis band","20–250 Hz"],["Audio sample rate","8 kHz"]]:s.kind==="room"?[["500 Hz",format(data.low,2)+" s"],["1 kHz",format(data.high,2)+" s"],["Accepted claps","3"],["Decay curve","Last accepted clap"]]:s.kind==="voice"?[["Voiced duration",format(data.duration,1)+" s"],["Median pitch",format(data.pitch,1)+" Hz"]]:[["Accepted cycles",String(data.cycles)]];
 for(const [k,v] of values){const row=el("div");row.append(el("dt",t(k)),el("dd",t(v)));s.detailValues.append(row);}
 if(data.source)s.detailValues.append(el("div",t(data.source)));
 const flags=(data.flags||[]).filter(f=>f!=="experimental");if(flags.length)s.detailValues.append(el("div",flags.map(t).join(" · ")));
 if(s.exportAudio)s.exportAudio.hidden=false;return true;
 }
 function start(s){
 if(s!==current||s.running||document.hidden||s.exportAudio?.disabled)return;
 const isOpt=optical(s.kind),n=window.PeaNative;
 if(!(isOpt?n?.setOpticalSession:n?.setAcousticSession)){s.status.textContent=t("Android measurement unavailable");return;}
 if(!(isOpt?n.opticalAllowed?.():n.acousticAllowed?.())){s.status.textContent=t("Permission required");if(!s.requested){s.requested=true;if(isOpt)n.requestOpticalPermission?.();else n.requestAcousticPermission?.();}return;}
 discardResult(s);s.running=true;s.pitchStart=performance.now();
 s.start.hidden=true;s.stop.hidden=false;s.finish.hidden=s.kind!=="voice";
 s.finish.disabled=false;s.progress.hidden=s.kind==="voice"||s.kind==="pitch";s.progress.value=0;
 s.status.textContent=t("Preparing measurement");
 if(isOpt)n.setOpticalSession(s.kind,++token);else n.setAcousticSession(s.kind,++token);
 }
 function open(kind){
 const def=definition(kind);if(!def)return;
 const group=kind==="pulse"||kind==="pcg"?"heart":kind==="room"?"acoustics":kind==="voice"||kind==="pitch"?"voice":null;
 const d=modal(group?instrumentGroups[group].title:def.title),s={kind,dialog:d,running:false};current=s;
 const instruction=el("p",t(def.instruction),"sensor-meta"),head=el("div","—","measurement-result"),status=el("p",t("Ready"),"sensor-meta");
 s.head=head;s.status=status;s.instruction=instruction;s.pitchTimes=[];s.pitchValues=[];
 s.progress=el("progress");s.progress.max=1;s.progress.hidden=true;s.progress.setAttribute("aria-label",t("Progress"));
 s.graph=svgNode("svg",{viewBox:"0 0 320 152",class:"history-chart measurement-chart",role:"img",hidden:""});
 s.legend=el("div",undefined,"sensor-meta");
 s.start=button("Start",()=>start(s),"play");s.stop=button("Stop",()=>{stop(s);discardResult(s);},"stop");s.stop.hidden=true;
 s.finish=button("Finish",()=>{if(s.running&&s.kind==="voice"){s.finish.disabled=true;window.PeaNative?.finishAcousticSession?.();}},"check");s.finish.hidden=true;
 const toolbar=el("div",undefined,"action-group measurement-toolbar");
 toolbar.append(s.start,s.stop,s.finish);
 // Export is an explicit user file operation, never an in-app archive.
 if(kind==="pcg"){
  s.exportAudio=button("Export audio",async()=>{
   if(!s.audioBlob||s.exportAudio.disabled)return;
   s.exportAudio.disabled=true;
   try{
    const ok=await AppUI.download(s.audioBlob,"mnml-heart-sounds-"+new Date().toISOString().replace(/[:.]/g,"-")+".wav");
    if(ok&&s===current&&s.audioBlob)s.status.textContent=t("Saved");
   }catch(e){if(s===current&&s.audioBlob)s.status.textContent=e.message;}
   finally{s.exportAudio.disabled=false;}
  },"download");s.exportAudio.hidden=true;toolbar.append(s.exportAudio);
 }
 const detail=el("details",undefined,"measurement-details"),summary=el("summary",t("Details"));s.detailValues=el("dl");detail.append(summary,s.detailValues);
 if(group)d.append(makeToolkitTabs(group,kind,mode=>{closeView();selectToolkitMode(group,mode);}));
 const stage=el("div",undefined,"tool-stage"),footer=el("div",undefined,"tool-footer"),reading=el("div",undefined,"tool-result");
 d.append(stage,footer);footer.append(toolbar,reading,detail);reading.append(head,status,s.progress);
 for(const [b,title,body] of [[s.start,"Start","Begin the configured measurement."],[s.stop,"Stop","Stop the current capture."],[s.finish,"Finish","Finish the current capture and calculate the result."]])toolExplain(b,title,body);
 if(s.exportAudio)toolExplain(s.exportAudio,"Export audio","Export the current recording.");
 if(kind==="pulse"){
  const guide=svgNode("svg",{viewBox:"0 0 180 128",class:"pulse-placement",role:"img","aria-label":t("Cover rear camera with fingertip")});
  guide.append(svgNode("rect",{x:55,y:11,width:78,height:114,rx:11,class:"instrument-rear"}),svgNode("rect",{x:51,y:7,width:78,height:114,rx:11,class:"instrument-case"}),
  svgNode("circle",{cx:69,cy:26,r:10,fill:"none",stroke:"currentColor","stroke-width":2}),
  svgNode("circle",{cx:88,cy:26,r:4,fill:"none",stroke:"currentColor"}),
  svgNode("path",{d:"M15 110 L49 47 Q56 33 67 34 Q81 34 85 48 L81 110",fill:"none",stroke:"var(--site-accent)","stroke-width":3,"stroke-linecap":"round"}));
  stage.append(guide);
 }
 stage.append(instruction,s.graph,s.legend);
 if(kind==="pcg"){
  s.audio=el("audio");s.audio.controls=true;s.audio.preload="none";s.audio.hidden=true;s.audio.className="heart-audio";stage.append(s.audio);
  detail.append(el("p",t("Filtered microphone recording. Cardiac phase timing is not calculated."),"sensor-meta"));
 }


 }
 function onUpdate(id,data){
 const s=current;if(!s?.running||id!==token||document.hidden||!s.dialog.isConnected||!data)return;
 s.status.textContent=t(data.state||"Waiting");
 if(s.kind==="pitch"&&!data.done&&!["Permission required","Microphone unavailable","Microphone interrupted"].includes(data.state)){
  const value=finite(data.pitch)&&data.pitch>=50&&data.pitch<=500?data.pitch:null,now=(performance.now()-s.pitchStart)/1000;
  s.head.textContent=value===null?"—":format(value,1)+" Hz";
  s.pitchTimes.push(now);s.pitchValues.push(value);
  while(s.pitchTimes.length>120||s.pitchTimes.length&&s.pitchTimes[0]<now-12){s.pitchTimes.shift();s.pitchValues.shift();}
  draw(s,{times:s.pitchTimes,trace:s.pitchValues});s.detailValues.textContent=data.source?t(data.source):"";return;
 }
 if(s.kind==="room")s.progress.value=Math.min(1,(data.accepted||0)/3);
 if(finite(data.progress))s.progress.value=Math.max(0,Math.min(1,data.progress));
 if(data.done||["Permission required","Microphone unavailable","Microphone interrupted","Camera unavailable","Camera interrupted"].includes(data.state)){
 stop(s,null);
 if(validResult(s.kind,data)){if(showResult(s,data))s.status.textContent=t(s.kind==="pcg"?data.state:"Measurement complete");}else{s.head.textContent="—";s.status.textContent=t(data.state||"Repeat capture");}
 }
 }
 window.peaAcousticUpdate=onUpdate;window.peaOpticalUpdate=onUpdate;
 function discardResult(s){
  if(!s)return;
  releaseAudio(s);s.pitchTimes=[];s.pitchValues=[];
  s.head.textContent="—";s.graph.replaceChildren();s.graph.setAttribute("hidden","");
  s.legend.textContent="";s.detailValues.replaceChildren();
  if(s.exportAudio)s.exportAudio.hidden=true;
  if(s.instruction)s.instruction.hidden=false;
  s.dialog.querySelector(".pulse-placement")?.removeAttribute("hidden");
 }
 function background(){
  if(current){stop(current);discardResult(current);}
 }
 window.peaMeasurementBackground=background;
 window.peaMeasurementPermission=()=>{if(current){current.requested=false;current.status.textContent=t("Tap Start to measure");}};
 document.addEventListener("visibilitychange",()=>{if(document.hidden)background();});window.addEventListener("pagehide",background);
 window.openMeasurement=open;
 for(const kind of ["voice"]){const def=definitions[kind];
 const b=el("button"),label=el("span");b.type="button";b.dataset.measurement=kind;
 label.append(el("strong",t(kind==="voice"?"Voice":def.title)),el("small",t(kind==="voice"?"Hold · Pitch":def.hint)));b.append(AppIcons.svg(def.icon),label,AppIcons.svg("chevron-right"));b.onclick=()=>open(kind);
 document.getElementById("instrument-list").append(b);
 }
})();
