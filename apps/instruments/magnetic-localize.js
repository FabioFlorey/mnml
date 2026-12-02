"use strict";
(()=>{
 const $=id=>document.getElementById(id),t=s=>tr(s),finite=Number.isFinite,fmt=v=>new Intl.NumberFormat(document.documentElement.lang==="it"?"it-IT":"en",{maximumFractionDigits:1,useGrouping:false}).format(v);
 let token=0,active=false,opened=false,observations=[],lastPose=null,reference=null,lastSample=-1,previousBack,serial=0;
 const status=s=>$("dipole-status").textContent=t(s),number=s=>$("dipole-count").textContent=s;
 const view=$("dipole-view"),canvas=$("dipole-camera"),map=$("dipole-map"),result=$("dipole-result");
 function clearPreview(){canvas.hidden=true;canvas.width=canvas.height=1;}
 function stop(){$("dipole-size").disabled=false;token++;if(active)window.PeaNative?.setOpticalSession?.("",token);active=false;lastPose=null;clearPreview();$("dipole-start").hidden=false;$("dipole-stop").hidden=true;}
 function close(){if(!opened)return false;serial++;stop();opened=false;observations=[];result.hidden=true;view.hidden=true;syncMagneticTabs(null);$("instrument-menu").hidden=false;$("instrument-nav").hidden=false;window.peaAppBack=previousBack;restoreToolCatalog();return true;}
 function open(){
  if(opened)return;if(tool)closeTool();rememberToolCatalog();opened=true;previousBack=window.peaAppBack;window.peaAppBack=close;
  $("instrument-menu").hidden=true;$("instrument-nav").hidden=true;view.hidden=false;syncMagneticTabs("locate");
  observations=[];reference=null;lastPose=null;number("0 / 24");result.hidden=true;$("dipole-fit").disabled=true;$("dipole-size").disabled=false;draw();status("Place the printed marker over the scan region");
  window.scrollTo(0,0);
 }
 function start(){
  if(!opened||active||document.hidden)return;
  const n=window.PeaNative,mm=Number($("dipole-size").value.replace(",","."));
  if(!finite(mm)||mm<50||mm>200){status("Enter marker width between 50 and 200 mm");return;}
  if(!n?.setOpticalSession){status("Android measurement unavailable");return;}
  if(!n.opticalAllowed?.()){status("Permission required");n.requestOpticalPermission?.();return;}
  serial++;observations=[];reference=null;lastPose=null;lastSample=-1;number("0 / 24");result.hidden=true;$("dipole-fit").disabled=true;
  active=true;$("dipole-start").hidden=true;$("dipole-stop").hidden=false;$("dipole-size").disabled=true;
  status("Preparing camera");draw();n.setOpticalSession("dipole",++token);
 }
 function svg(tag,a,text){const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(a||{}))n.setAttribute(k,v);if(text)n.textContent=text;return n;}
 function draw(fit){
  map.replaceChildren();
  const G=InstrumentGeometry,size=Number($("dipole-size").value.replace(",","."))/20||5;
  const measured=observations.map(o=>o.p).concat(fit?.source?[fit.source]:[]);
  const extent=Math.max(10,size,...measured.flatMap(p=>p.slice(0,2).map(Math.abs)))+2;
  const step=Math.max(5,Math.ceil(extent/30)*5),edge=Math.ceil(extent/step)*step;
  const height=Math.max(10,...measured.map(p=>-p[2])),zTop=-Math.ceil(height/step)*step;
  const cam=G.worldCamera([-.48,-.68,.64]),raw=p=>cam.project([p[0],-p[1],-p[2]]);
  // Fit the real marker plane and sample positions using a single equal
  // world scale. The solver's negative Z points toward the camera.
  const bounds=[...[-edge,edge].flatMap(x=>[-edge,edge].map(y=>[x,y,0])),[0,0,zTop],...measured].map(raw);
  const x0=Math.min(...bounds.map(p=>p[0])),x1=Math.max(...bounds.map(p=>p[0])),y0=Math.min(...bounds.map(p=>p[1])),y1=Math.max(...bounds.map(p=>p[1]));
  const scale=Math.min(270/Math.max(1,x1-x0),186/Math.max(1,y1-y0)),cx=160-scale*(x0+x1)/2,cy=112-scale*(y0+y1)/2;
  const project=p=>cam.project([p[0],-p[1],-p[2]],cx,cy,scale),line=(a,b,cls)=>G.line(project(a),project(b),cls);
  for(let i=-edge;i<=edge;i+=step){map.append(line([i,-edge,0],[i,edge,0],"dipole-grid"),line([-edge,i,0],[edge,i,0],"dipole-grid"));}
  map.append(G.path([[-edge,-edge,0],[edge,-edge,0],[edge,edge,0],[-edge,edge,0]].map(project),"instrument-case",true));
  map.append(G.path([[-size,-size,0],[size,-size,0],[size,size,0],[-size,size,0]].map(project),"dipole-marker-box",true));
  for(const [axis,label] of [[[edge,0,0],"X"],[[0,edge,0],"Y"],[[0,0,zTop],"−Z"]]){
   map.append(line([0,0,0],axis,"instrument-case"));const p=project(axis);map.append(svg("text",{x:p[0]+5,y:p[1]-4,class:"instrument-text"},label));
  }
  for(const o of observations){const p=project(o.p);map.append(line([o.p[0],o.p[1],0],o.p,"instrument-rear"),svg("circle",{cx:p[0],cy:p[1],r:2.5,class:"dipole-observation"}));}
  if(fit?.source){const p=project(fit.source),a=fit.source.map((v,i)=>v-fit.orientation[i]*extent*.18),b=fit.source.map((v,i)=>v+fit.orientation[i]*extent*.18),end=project(b);
   map.append(line([fit.source[0],fit.source[1],0],fit.source,"instrument-rear"),svg("circle",{cx:p[0],cy:p[1],r:7,class:"dipole-target"}),line(a,b,"dipole-axis"),svg("circle",{cx:end[0],cy:end[1],r:3,class:"dipole-north"}));
  }
  map.append(svg("text",{x:160,y:226,"text-anchor":"middle",class:"instrument-text"},fmt(step)+" cm / grid"));
 }
 function frame(d){
  const w=d.width,h=d.height;if(!Number.isInteger(w)||!Number.isInteger(h)||w<80||h<80||w*h>120000||typeof d.preview!=="string")return null;
  let gray;try{gray=Uint8Array.from(atob(d.preview),x=>x.charCodeAt(0));}catch{return null;}
  if(gray.length!==w*h)return null;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}canvas.hidden=false;
  const ctx=canvas.getContext("2d"),im=ctx.createImageData(w,h);
  for(let i=0;i<gray.length;i++){im.data[4*i]=im.data[4*i+1]=im.data[4*i+2]=gray[i];im.data[4*i+3]=255;}
  ctx.putImageData(im,0,0);
  const corners=Dipole.detect(gray,w,h);
  if(corners){ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.beginPath();corners.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.stroke();}
  return corners;
 }
 function accept(p,d){
  if(!Array.isArray(d.magnetic)||!Array.isArray(d.rotation)||!d.magnetic?.every(finite)||d.magnetic.length!==3||!d.rotation?.every(finite)||d.rotation.length!==4||!finite(d.sample)||d.sample===lastSample){lastPose=null;status(d.state||"Hold steady");return;}
  lastSample=d.sample;
  if(!reference)reference=p.axes;
  if(p.axes.some((axis,i)=>axis.reduce((s,v,j)=>s+v*reference[i][j],0)<Math.cos(8*Math.PI/180))){lastPose=null;status("Keep the phone parallel to the marker");return;}
  // Two consecutive stationary poses; camera/IMU timestamps may use different clocks.
  const prior=lastPose;lastPose=p.position;
  if(!prior||Math.hypot(...prior.map((v,i)=>v-p.position[i]))>.8){status("Hold steady");return;}
  if(observations.some(o=>Math.hypot(...o.p.map((v,i)=>v-p.position[i]))<1.6)){status("Move to another position");return;}
  const qnorm=Math.hypot(...d.rotation);if(qnorm<.9||qnorm>1.1){lastPose=null;status("Camera calibration unavailable");return;}
  const q=d.rotation.map(v=>v/qnorm),cameraB=Dipole.rotate(q,d.magnetic);
  const b=p.axes.map(axis=>axis.reduce((s,v,i)=>s+v*cameraB[i],0));
  if(!b.every(finite))return;
  observations.push({p:p.position,b});number(observations.length+" / 24");draw();status(observations.length>=24?"Fit source or collect more positions":"Move slowly around the marker");
  $("dipole-fit").disabled=observations.length<24;
  if(observations.length>=120){stop();status("Fit source");}
 }
 window.peaDipoleUpdate=(id,d)=>{
  if(!active||!opened||document.hidden||id!==token||!d)return;
  if(d.done||["Permission required","Camera unavailable","Camera interrupted"].includes(d.state)){stop();$("dipole-size").disabled=false;status(d.state);return;}
  const corners=frame(d),cm=Number($("dipole-size").value.replace(",","."))/10;
  if(!corners){lastPose=null;status(d.state==="Preparing camera"?d.state:"Keep the whole marker visible");return;}
  const p=Dipole.pose(corners,d.intrinsics,cm,d.distortion);
  if(!p){lastPose=null;status("Keep the phone parallel to the marker");return;}
  accept(p,d);
 };
 function fit(){
  if(!opened||observations.length<24)return;
  stop();const mine=++serial,samples=observations.slice();status("Fitting source");$("dipole-fit").disabled=true;
  // Let the status paint before the bounded fit.
  setTimeout(()=>{
   if(!opened||mine!==serial)return;
   const f=Dipole.fit(samples);$("dipole-fit").disabled=false;
   if(f.reason){status(f.reason);result.hidden=true;return;}
   result.hidden=false;draw(f);status(f.quality);
   $("dipole-location").textContent="X "+fmt(f.source[0])+" · Y "+fmt(f.source[1])+" cm";
   $("dipole-depth").textContent=t("Depth from marker")+": "+fmt(f.source[2])+" cm";
   $("dipole-orientation").textContent=t("Dipole axis")+": "+f.orientation.map(v=>fmt(v)).join(" / ");
   $("dipole-error").textContent=t("Validation residual")+": "+fmt(f.validation)+" µT";
  },30);
 }
 $("dipole-back").onclick=close;$("dipole-start").onclick=start;$("dipole-stop").onclick=()=>{stop();status("Stopped");};$("dipole-fit").onclick=fit;
 $("dipole-size").addEventListener("change",()=>{if(!active){serial++;document.querySelector(".dipole-calibration summary").textContent=t("Reference size")+" · "+$("dipole-size").value+" mm";observations=[];reference=null;number("0 / 24");result.hidden=true;$("dipole-fit").disabled=true;draw();}});
 $("dipole-marker").onclick=async()=>{try{await AppUI.download(new Blob([Dipole.markerSVG(100)],{type:"image/svg+xml"}),"mnml-magnetic-marker.svg");}catch(e){status(e.message);}};
 for(const b of $("magnetic-modes").querySelectorAll("[data-magnetic-mode]"))b.onclick=()=>{
  const mode=b.dataset.magneticMode;
  if(mode==="locate"){open();return;}
  if(opened)close();
  if(tool==="magnetic"&&magneticMode===mode)return;
  chooseTool("magnetic",mode);
 };
 const old=window.peaMeasurementBackground;window.peaMeasurementBackground=()=>{old?.();if(opened){serial++;stop();status("Stopped");}};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&opened)window.peaMeasurementBackground();});window.addEventListener("pagehide",()=>{if(opened)stop();});
})();
