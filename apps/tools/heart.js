"use strict";
(()=>{
 const $=id=>document.getElementById(id),t=tr,finite=Number.isFinite,view=$("heart-view");
 const fmt=(v,d=0)=>finite(v)?new Intl.NumberFormat(PeaLanguage.locale(),{maximumFractionDigits:d,useGrouping:false}).format(v):"—";
 let opened=false,running=false,processing=false,token=0,previousBack,recording=null,result=null,nextSequence=0,worker=null,watchdog=0,exporting=false,counts=null;
 const setStatus=s=>$("heart-status").textContent=t(s);
 function svg(tag,attrs={},text){const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;}
 function controls(){
  document.querySelector(".heart-configuration summary").textContent=t("Settings")+" · "+$("heart-duration").value+" s";
  $("heart-start").hidden=running||processing;$("heart-stop").hidden=!running&&!processing;
  $("heart-duration").disabled=running||processing||exporting;for(const b of $("heart-duration-options").children){b.disabled=$("heart-duration").disabled;b.setAttribute("aria-pressed",String(b.dataset.heartDuration===$("heart-duration").value));}$("heart-start").disabled=exporting;
  $("heart-raw").disabled=running||processing||exporting;
  $("heart-export").hidden=!recording||running||processing||(!result&&!recording.accelerometer?.length);$("heart-export").disabled=exporting;
  $("heart-progress").hidden=!running&&!processing;
 }
 function stop(message="Stopped",discard=true){
  token++;if(running)window.PeaNative?.setHeartSession?.(0,token);running=false;processing=false;
  clearTimeout(watchdog);watchdog=0;if(worker){worker.terminate();worker=null;}
  if(discard){recording=null;counts=null;result=null;$("heart-details-values").replaceChildren();$("heart-trace-label").textContent="";$("heart-result").hidden=true;$("heart-plot").replaceChildren();$("heart-plot").setAttribute("hidden","");}
  if(!discard&&recording&&!recording.keepRaw){delete recording.accelerometer;delete recording.gyroscope;counts=null;}
  if(discard||!result)$("heart-headline").textContent="—";
  setStatus(message);controls();
 }
 function close(){
  if(!opened)return false;
  stop();opened=false;view.hidden=true;$("instrument-menu").hidden=false;$("instrument-nav").hidden=false;window.peaAppBack=previousBack;restoreToolCatalog();return true;
 }
 function open(){
  if(opened)return;
  if(tool)closeTool();rememberToolCatalog();opened=true;previousBack=window.peaAppBack;window.peaAppBack=close;
  $("instrument-menu").hidden=true;$("instrument-nav").hidden=true;view.hidden=false;
  $("heart-headline").textContent="—";$("heart-result").hidden=true;$("heart-placement").hidden=false;$("heart-raw").checked=false;
  setStatus("Tap Start to measure");controls();window.scrollTo(0,0);
 }
 function start(){
  if(!opened||running||processing||exporting||document.hidden)return;
  if(!window.PeaNative?.setHeartSession){setStatus("Android instrument access unavailable");return;}
  const duration=Number($("heart-duration").value);if(![30,60,120].includes(duration))return;
  const capacity=(duration+3)*200*6;
  document.querySelector(".heart-configuration").open=false;
  recording={algorithm:HeartEngine.config.version,duration,settling:3,placement:"supine_unattached_sternum",keepRaw:$("heart-raw").checked,accelerometer:new Float64Array(capacity),gyroscope:new Float64Array(capacity),anomalies:0};
  counts={accelerometer:0,gyroscope:0};
  result=null;nextSequence=0;running=true;$("heart-headline").textContent="—";$("heart-result").hidden=true;$("heart-plot").setAttribute("hidden","");$("heart-plot").replaceChildren();
  $("heart-placement").hidden=false;$("heart-progress").max=duration+3;$("heart-progress").value=0;
  setStatus("Preparing measurement");controls();PeaNative.setHeartSession(duration,++token);
  watchdog=setTimeout(()=>{if(running)stop("Sensor capture interrupted");},(duration+12)*1000);
 }
 function draw(){
  const plot=$("heart-plot");plot.replaceChildren();if(!result?.traces?.length){plot.setAttribute("hidden","");return;}
  const selected=result.traces.find(r=>r.family===$("heart-source").value)||result.traces[0];
  const duration=result.duration,scale=Math.max(1e-8,...selected.segments.map(s=>s.bins.reduce((m,v)=>Math.max(m,Math.abs(v[1]),Math.abs(v[2])),0))),X=t=>35+275*(t-3)/duration,Y=v=>73-52*v/scale;
  for(const v of [-scale,0,scale])plot.append(svg("line",{x1:35,x2:310,y1:Y(v),y2:Y(v),class:"ping-grid"}),svg("text",{x:1,y:Y(v)+3,class:"instrument-text"},fmt(v,4)));
  // Preserve gaps; min/max envelope per pixel bucket to avoid decimation
  // hiding the narrow mechanical complexes in the overview.
  for(const [a,b] of result.motion||[]){const l=Math.max(35,X(a)),r=Math.min(310,X(b));if(r>l)plot.append(svg("rect",{x:l,y:18,width:r-l,height:110,class:"heart-artifact"}));}
  for(const seg of selected.segments){
   let path="";for(const [time,lo,hi] of seg.bins){const x=X(time).toFixed(2);path+="M"+x+" "+Y(lo).toFixed(2)+"V"+Y(hi).toFixed(2);}
   plot.append(svg("path",{d:path,class:"history-line series-0",fill:"none"}));
  }
  for(const beat of selected.beats)plot.append(svg("line",{x1:X(beat),x2:X(beat),y1:18,y2:128,class:"measurement-marker"}));
  plot.append(svg("text",{x:35,y:146,class:"instrument-text"},"0 s"),svg("text",{x:310,y:146,"text-anchor":"end",class:"instrument-text"},duration+" s"));
  $("heart-trace-label").textContent=selected.family+" "+selected.axis+" · "+(selected.family==="SCG"?"m/s²":"rad/s")+" · "+selected.band.map(v=>fmt(v,1)).join("–")+" Hz";
  plot.removeAttribute("hidden");
 }
 function show(r){
  result=r;processing=false;controls();$("heart-result").hidden=false;$("heart-placement").hidden=true;
  const details=$("heart-details-values");details.replaceChildren();
  const add=(k,v)=>{const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=t(k);dd.textContent=v;row.append(dt,dd);details.append(row);};
  add("Recording duration",fmt(recording.duration)+" s");
  add("Accelerometer sample rate",fmt(r.diagnostics?.accelerometer?.hz,1)+" Hz");
  add("Gyroscope sample rate",fmt(r.diagnostics?.gyroscope?.hz,1)+" Hz");
  add("Timestamp anomalies",String(recording.anomalies||0));
  if(r.reason){$("heart-headline").textContent="—";$("heart-summary").textContent=t("Reposition and retry");$("heart-source").hidden=true;$("heart-source-options").hidden=true;$("heart-plot").setAttribute("hidden","");$("heart-trace-label").textContent="";setStatus(r.reason);return;}
  $("heart-headline").textContent=fmt(r.bpm)+" bpm";$("heart-summary").textContent=t(r.quality>=.8?"Strong mechanical signal":"Usable mechanical signal");
  add("Usable recording",fmt(r.usable,1)+" s");add("Reference sensor",r.reference);add("Sensor agreement",finite(r.agreement)?fmt(r.agreement*100,1)+"%":t("Single sensor"));
  add("Accepted intervals",String(r.intervalCount));add("Uncertain intervals",String(r.intervals?.filter(v=>v.status!=="accepted").length||0));add("Mean beat interval",fmt(60000/r.bpm)+" ms");
  const select=$("heart-source");select.replaceChildren();for(const trace of r.traces){const o=document.createElement("option");o.value=trace.family;o.textContent=t(trace.family==="SCG"?"Linear vibration":"Rotational vibration");select.append(o);}
  select.value=r.reference.split(" ")[0];select.hidden=true;renderSourceOptions();setStatus("Measurement complete");draw();
 }
 function analyze(){
  running=false;processing=true;clearTimeout(watchdog);watchdog=0;setStatus("Processing");controls();
  const owner=token;
  try{
   worker=new Worker("/tools/heart-worker.js");
   worker.onmessage=e=>{if(owner!==token||!opened||document.hidden)return;clearTimeout(watchdog);watchdog=0;worker?.terminate();worker=null;if(e.data.raw)Object.assign(recording,e.data.raw);show(e.data.result);};
   worker.onerror=()=>{if(owner===token)stop("Heart analysis failed",false);};const payload={...recording};
   for(const k of ["accelerometer","gyroscope"]){payload[k]=payload[k].subarray(0,counts[k]*6);delete recording[k];}
   counts=null;worker.postMessage(payload,[payload.accelerometer.buffer,payload.gyroscope.buffer]);
   watchdog=setTimeout(()=>{if(processing&&owner===token)stop("Heart analysis failed",false);},30000);
  }catch{stop("Heart analysis failed",false);}
 }
 window.peaHeartUpdate=(id,d)=>{
  if(id!==token||!opened||!running||document.hidden||!d)return;
  if(d.state==="Preparing measurement"){recording.device=d.device;recording.accResolution=d.accResolution;recording.gyroResolution=d.gyroResolution;return;}
  if(!Number.isInteger(d.sequence)||d.sequence!==nextSequence++||!Array.isArray(d.accelerometer)||!Array.isArray(d.gyroscope)){stop("Sensor capture interrupted");return;}
  for(const key of ["accelerometer","gyroscope"]){
   const rows=d[key],needed=counts[key]+rows.length;
   if(needed>60000){stop("Sampling limit reached");return;}
   if(needed*6>recording[key].length){
    const grown=new Float64Array(Math.min(60000*6,Math.max(needed*6,Math.ceil(recording[key].length*1.5))));grown.set(recording[key]);recording[key]=grown;
   }
   for(const row of rows){
    if(!Array.isArray(row)||row.length!==6||!Number.isSafeInteger(row[0])||!row.slice(1,5).every(finite)||typeof row[5]!=="boolean"){stop("Sensor capture interrupted");return;}
    const i=counts[key]++*6;for(let j=0;j<6;j++)recording[key][i+j]=row[j];
   }
  }
  recording.anomalies=d.anomalies;recording.elapsed=d.elapsed;
  $("heart-progress").value=d.elapsed||0;
  if(d.done){recording.completed=d.state==="Processing";if(recording.completed){analyze();return;}if(recording.keepRaw&&counts)for(const k of ["accelerometer","gyroscope"])recording[k]=recording[k].subarray(0,counts[k]*6);counts=null;stop(d.state,false);return;}
  const elapsed=Math.max(0,(d.elapsed||0)-3);
  setStatus((d.elapsed||0)<3?"Settling":"Recording");$("heart-headline").textContent=fmt(Math.max(0,Math.ceil(recording.duration-elapsed)))+" s";
  $("heart-placement").hidden=(d.elapsed||0)>=3;
 };
 $("heart-back").onclick=close;$("heart-start").onclick=start;$("heart-stop").onclick=()=>stop();$("heart-source").onchange=draw;
 $("heart-export").onclick=async()=>{
  if(!recording||running||processing||exporting)return;
  const snapshot=recording,owner=token;exporting=true;controls();
  try{
   const {accelerometer,gyroscope,...metadata}=snapshot;
   const payload={format:"mnml-heart-2",units:{time:"ns from capture start",acceleration:"m/s²",angularVelocity:"rad/s"},columns:["timestamp_ns","x","y","z","accuracy","clipped"],recording:metadata,configuration:HeartEngine.config,result};
   const parts=[JSON.stringify(payload).slice(0,-1)];
   // Serialize raw rows in bounded batches only on explicit export.
   for(const [key,raw] of [["accelerometer",accelerometer],["gyroscope",gyroscope]]){
    if(!raw)continue;
    parts.push(","+JSON.stringify(key)+":[");for(let i=0;i<raw.length;i+=6*512){
     const rows=[];for(let j=i;j<Math.min(i+6*512,raw.length);j+=6)rows.push(JSON.stringify([raw[j],raw[j+1],raw[j+2],raw[j+3],raw[j+4],!!raw[j+5]]));
     parts.push((i?",":"")+rows.join(","));
    }parts.push("]");
   }
   parts.push("}");
   const ok=await AppUI.download(new Blob(parts,{type:"application/json"}),"mnml-heart-"+new Date().toISOString().replace(/[:.]/g,"-")+".json");
   if(ok&&opened&&owner===token)setStatus("Saved");
  }catch(e){if(opened&&owner===token)setStatus(e.message);}finally{exporting=false;controls();}
 };
 function renderSourceOptions(){
  const select=$("heart-source"),holder=$("heart-source-options");holder.replaceChildren();holder.hidden=select.options.length<2;
  for(const opt of select.options){const b=document.createElement("button");b.type="button";b.textContent=opt.textContent;b.setAttribute("aria-pressed",String(opt.value===select.value));b.onclick=()=>{select.value=opt.value;select.dispatchEvent(new Event("change"));};holder.append(b);}
 }
 for(const b of $("heart-duration-options").children)b.onclick=()=>{$("heart-duration").value=b.dataset.heartDuration;controls();};
 $("heart-source").addEventListener("change",renderSourceOptions);
 const entry=document.createElement("button"),label=document.createElement("span"),title=document.createElement("strong"),hint=document.createElement("small");
 entry.type="button";entry.dataset.heart="";title.textContent=t("Heart");hint.textContent=t("Mechanical · Optical · Acoustic");label.append(title,hint);entry.append(AppIcons.svg("heart-pulse"),label,AppIcons.svg("chevron-right"));entry.onclick=open;$("instrument-list").append(entry);
 window.openMechanicalHeart=open;
 $("heart-modes").append(makeToolkitTabs("heart","mechanical",mode=>{close();selectToolkitMode("heart",mode);}));
 const background=window.peaMeasurementBackground;window.peaMeasurementBackground=()=>{background?.();if(opened)stop();};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&opened)stop();});
 window.addEventListener("pagehide",()=>{if(opened)stop();});
})();
