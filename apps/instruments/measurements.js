"use strict";
(()=>{
 const t=x=>typeof tr==="function"?tr(x):x,finite=Number.isFinite,el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const definitions={
 room:{title:"Room Decay",icon:"microphone",hint:"500 Hz · 1 kHz",instruction:"Place the phone and clap three times from the same position, only when ready.",unit:"s"},
 pulse:{title:"Pulse",icon:"heart-pulse",hint:"Optical pulse rate",instruction:"Lightly cover the rear camera with a fingertip. Remove it if the phone becomes warm.",unit:"bpm"},
 breath:{title:"Breathing Tempo",icon:"video",hint:"Respiratory motion · 60 s",instruction:"Prop up the phone and frame your upper torso with textured background visible on both sides.",unit:"breaths/min"},
 voice:{title:"Voice Hold",icon:"microphone",hint:"Voiced duration · pitch",instruction:"Wait for the prompt, then sustain a comfortable vowel at a steady distance.",unit:"s"}
 };
 const format=(v,d=1)=>new Intl.NumberFormat(document.documentElement.lang==="it"?"it-IT":"en",{maximumFractionDigits:d,useGrouping:false}).format(v);
 let token=0,current=null,dialog=null;
 const optical=k=>k==="pulse"||k==="breath";
 const button=(label,fn,icon="check")=>{const b=el("button");b.type="button";AppIcons.set(b,icon,label,true);b.onclick=fn;return b;};
 async function api(op,body={}){
 const r=await fetch("/api/notes/measurement_"+op,{method:"POST",headers:{"X-Local-Notes":"1","Content-Type":"application/json"},body:JSON.stringify(body)});
 const d=await r.json();if(!r.ok)throw Error(t(d.error||"Measurement unavailable"));return d;
 }
 function stop(s=current,status="Stopped"){
 if(!s)return;
 token++;if(s.running){if(optical(s.kind))window.PeaNative?.setOpticalSession?.("",token);else window.PeaNative?.setAcousticSession?.("",token);}
 s.running=false;s.start.hidden=!!s.readOnly;s.stop.hidden=true;s.finish.hidden=true;s.finish.disabled=false;s.progress.hidden=true;s.preview.hidden=true;s.preview.width=s.preview.height=1;
 if(status)s.status.textContent=t(status);
 }
 function modal(title){
 if(dialog?.open)dialog.close();if(current)stop(current);current=null;
 const d=el("dialog",undefined,"measurement-dialog"),head=el("div",undefined,"app-dialog-head");d.setAttribute("aria-label",t(title));head.append(el("h2",t(title)));
 const close=button("Close",()=>d.close(),"xmark");head.append(close);d.append(head);document.body.append(d);dialog=d;
 d.addEventListener("close",()=>{if(dialog===d){stop(current);current=null;dialog=null;}d.remove();},{once:true});d.showModal();return d;
 }
 function validResult(k,d){return k==="room"?finite(d.duration)&&finite(d.low)&&finite(d.high):k==="voice"?finite(d.duration)&&finite(d.pitch):finite(d.rate);}
 function resultText(k,d){return k==="room"?format(d.duration,2)+" s · "+t("midrange"):k==="voice"?format(d.duration,1)+" s · "+format(d.pitch,0)+" Hz":format(d.rate,0)+" "+t(definitions[k].unit);}
 function svgNode(tag,attrs={},text){const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;}
 function draw(s,d){
 const svg=s.graph;svg.replaceChildren();
 if(!Array.isArray(d.times)||!Array.isArray(d.trace)||!d.times.length){svg.setAttribute("hidden","");return;}
 const values=d.trace.concat(d.trace2||[]).filter(finite);
 if(!values.length){svg.setAttribute("hidden","");return;}
 svg.removeAttribute("hidden");const lo=s.kind==="room"?-40:s.kind==="voice"?Math.min(-100,...values):Math.min(...values),hi=s.kind==="room"?0:s.kind==="voice"?Math.max(100,...values):Math.max(...values);
 const x=v=>42+270*(v-d.times[0])/Math.max(.01,d.times.at(-1)-d.times[0]),y=v=>128-112*(v-lo)/Math.max(1e-8,hi-lo);
 for(const v of [hi,(hi+lo)/2,lo]){const yy=y(v);svg.append(svgNode("line",{x1:42,y1:yy,x2:312,y2:yy,class:"ping-grid"}),svgNode("text",{x:2,y:yy+3,class:"instrument-text"},format(v,s.kind==="pulse"?3:1)));}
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
 const label=s.kind==="room"?"Energy decay · dB":s.kind==="voice"?"Pitch deviation · cents":s.kind==="pulse"?"Optical pulse waveform":"Respiratory motion · detected cycles";svg.setAttribute("aria-label",t(label));
 s.legend.textContent=t(label)+(s.kind==="room"?" · 500 Hz / 1 kHz":"");
 }
 function showResult(s,data){
 s.result=data;s.head.textContent=resultText(s.kind,data);s.legend.textContent="";draw(s,data);s.detailValues.replaceChildren();
 const values=s.kind==="room"?[["500 Hz",format(data.low,2)+" s"],["1 kHz",format(data.high,2)+" s"],["Accepted claps","3"],["Decay curve","Last accepted clap"]]:s.kind==="voice"?[["Voiced duration",format(data.duration,1)+" s"],["Median pitch",format(data.pitch,1)+" Hz"]]:[["Accepted cycles",String(data.cycles)]];
 for(const [k,v] of values){const row=el("div");row.append(el("dt",t(k)),el("dd",t(v)));s.detailValues.append(row);}
 if(data.source)s.detailValues.append(el("div",t(data.source)));
 if(data.flags)s.detailValues.append(el("div",data.flags.map(t).join(" · ")));
 s.save.hidden=!!s.saved;s.traceOption.hidden=!!s.saved||!data.times;
 }
 function start(s){
 if(s!==current||s.running||document.hidden||s.readOnly||s.save.disabled)return;
 const isOpt=optical(s.kind),n=window.PeaNative;
 if(!(isOpt?n?.setOpticalSession:n?.setAcousticSession)){s.status.textContent=t("Android measurement unavailable");return;}
 if(!(isOpt?n.opticalAllowed?.():n.acousticAllowed?.())){s.status.textContent=t("Permission required");if(!s.requested){s.requested=true;if(isOpt)n.requestOpticalPermission?.();else n.requestAcousticPermission?.();}return;}
 s.running=true;s.saved=false;s.result=null;s.head.textContent="—";s.graph.setAttribute("hidden","");s.legend.textContent="";s.detailValues.replaceChildren();s.save.hidden=true;s.traceOption.hidden=true;s.start.hidden=true;s.stop.hidden=false;s.finish.hidden=s.kind!=="voice";s.finish.disabled=false;s.progress.hidden=s.kind==="voice";s.progress.value=0;
 s.status.textContent=t("Preparing measurement");
 if(isOpt)n.setOpticalSession(s.kind,++token);else n.setAcousticSession(s.kind,++token);
 }
 function open(kind,saved=null){
 const def=definitions[kind],d=modal(def.title),s={kind,dialog:d,running:false,saved:!!saved,readOnly:!!saved};current=s;
 const instruction=el("p",t(def.instruction),"sensor-meta"),head=el("div","—","measurement-result"),status=el("p",t("Tap Start to measure"),"sensor-meta"),caveat=el("p",t("Experimental estimate · not clinically or acoustically validated."),"sensor-meta");
 s.head=head;s.status=status;s.preview=el("canvas",undefined,"measurement-preview");s.preview.width=s.preview.height=1;s.preview.hidden=true;s.preview.setAttribute("aria-label",t("Torso framing preview"));
 s.progress=el("progress");s.progress.max=1;s.progress.hidden=true;s.progress.setAttribute("aria-label",t("Progress"));
 s.graph=svgNode("svg",{viewBox:"0 0 320 152",class:"history-chart measurement-chart",role:"img",hidden:""});
 s.legend=el("div",undefined,"sensor-meta");
 const controls=el("div",undefined,"action-group");
 s.start=button("Start",()=>start(s),"play");s.stop=button("Stop",()=>stop(s),"pause");s.stop.hidden=true;
 s.finish=button("Finish",()=>{if(s.running&&s.kind==="voice"){s.finish.disabled=true;window.PeaNative?.finishAcousticSession?.();}},"check");s.finish.hidden=true;
 s.save=button("Save",async()=>{
 if(!s.result||s.saved||s.save.disabled)return;s.save.disabled=true;
 const data=s.result,flags=["experimental",...(s.kind==="room"?["three_claps"]:s.kind==="voice"?["yin"]:s.kind==="pulse"?["regional_agreement"]:["optical_flow"])];
 if(optical(s.kind))flags.push(data.motionSensor?"motion_sensor":"image_motion_only");else flags.push(data.source==="Unprocessed"?"unprocessed_reported":"microphone_processed");
 const result={flags};
 for(const k of ["duration","pitch","low","high","rate","cycles"])if(finite(data[k]))result[k]=data[k];
 if(s.include.checked&&Array.isArray(data.times))for(const k of ["times","trace","trace2","markers"])if(Array.isArray(data[k]))result[k]=data[k];
 try{await api("save",{kind:s.kind,result});s.saved=true;s.save.hidden=true;s.traceOption.hidden=true;s.status.textContent=t("Saved");}catch(e){s.status.textContent=e.message;}finally{s.save.disabled=false;}
 },"save");s.save.hidden=true;
 controls.append(s.start,s.stop,s.finish,s.save);
 s.traceOption=el("label",undefined,"sensor-meta");s.include=el("input");s.include.type="checkbox";s.include.checked=true;s.traceOption.append(s.include,document.createTextNode(" "+t("Include derived trace")));s.traceOption.hidden=true;
 const detail=el("details",undefined,"measurement-details"),summary=el("summary",t("Details"));s.detailValues=el("dl");detail.append(summary,s.detailValues,caveat);
 const warning=el("p",t("Experimental · not validated"),"measurement-warning sensor-meta");
 d.append(warning,instruction,head,status,s.progress,s.preview,s.graph,s.legend,controls,s.traceOption,detail);
 if(saved){s.start.hidden=true;instruction.hidden=true;s.status.textContent=t("Saved measurement");showResult(s,saved.result);d.append(button("Delete",async()=>{if(await AppUI.ask("Delete saved measurement?")){await api("delete",{id:saved.id});d.close();}},"trash-can"));}
 }
 function onUpdate(id,data){
 const s=current;if(!s?.running||id!==token||document.hidden||!s.dialog.open||!data)return;
 s.status.textContent=t(data.state||"Waiting");
 if(s.kind==="room")s.progress.value=Math.min(1,(data.accepted||0)/3);
 if(finite(data.progress))s.progress.value=Math.max(0,Math.min(1,data.progress));
 if(s.kind==="breath"&&typeof data.preview==="string"&&data.preview.length<14000){
 try{const a=atob(data.preview);if(a.length===9216){const canvas=s.preview;if(canvas.width!==96){canvas.width=canvas.height=96;}const ctx=canvas.getContext("2d"),im=ctx.createImageData(96,96);for(let i=0;i<a.length;i++){const v=a.charCodeAt(i);im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=v;im.data[i*4+3]=255;}ctx.putImageData(im,0,0);ctx.strokeStyle="#fff";ctx.setLineDash([2,2]);ctx.strokeRect(20,29,56,51);canvas.hidden=false;}}catch{}
 }
 if(data.done||["Permission required","Microphone unavailable","Microphone interrupted","Camera unavailable","Camera interrupted"].includes(data.state)){
 stop(s,null);
 if(validResult(s.kind,data)){showResult(s,data);s.status.textContent=t("Measurement complete");}else{s.head.textContent="—";s.status.textContent=t(data.state||"Repeat capture");}
 }
 }
 window.peaAcousticUpdate=onUpdate;window.peaOpticalUpdate=onUpdate;
 window.peaMeasurementBackground=()=>{if(current?.running)stop(current);};
 window.peaMeasurementPermission=()=>{if(current){current.requested=false;current.status.textContent=t("Tap Start to measure");}};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&current?.running)stop(current);});window.addEventListener("pagehide",()=>{if(current)stop(current);});
 for(const [kind,def] of Object.entries(definitions)){
 const b=el("button"),label=el("span");b.type="button";b.dataset.measurement=kind;
 label.append(el("strong",t(def.title)),el("small",t(def.hint)));b.append(AppIcons.svg(def.icon),label,AppIcons.svg("chevron-right"));b.onclick=()=>open(kind);
 document.getElementById("measurement-list").append(b);
 }
 document.getElementById("measurement-saved").onclick=async()=>{
 const d=modal("Saved measurements");
 try{const rows=await api("list");if(!d.open)return;if(!rows.length)d.append(el("p",t("No saved measurements")));
 for(const r of rows){const b=button(t(definitions[r.kind].title)+" · "+resultText(r.kind,r.result),()=>open(r.kind,r),"file-lines");d.append(b);}
 }catch(e){d.append(el("p",e.message));}
 };
})();
