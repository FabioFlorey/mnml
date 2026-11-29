"use strict";
(()=>{
 const $=id=>document.getElementById(id),t=s=>tr(s),finite=Number.isFinite,fmt=v=>new Intl.NumberFormat(document.documentElement.lang==="it"?"it-IT":"en",{maximumFractionDigits:1,useGrouping:false}).format(v);
 let token=0,active=false,opened=false,observations=[],lastPose=null,reference=null,lastSample=-1,previousBack,serial=0;
 const status=s=>$("dipole-status").textContent=t(s),number=s=>$("dipole-count").textContent=s;
 const view=$("dipole-view"),canvas=$("dipole-camera"),map=$("dipole-map"),result=$("dipole-result");
 function clearPreview(){canvas.hidden=true;canvas.width=canvas.height=1;}
 function stop(){$("dipole-size").disabled=false;token++;if(active)window.PeaNative?.setOpticalSession?.("",token);active=false;lastPose=null;clearPreview();$("dipole-start").hidden=false;$("dipole-stop").hidden=true;}
 function close(){if(!opened)return false;serial++;stop();opened=false;observations=[];result.hidden=true;view.hidden=true;$("instrument-menu").hidden=false;$("instrument-nav").hidden=false;window.peaAppBack=previousBack;return true;}
 function open(){
  if(opened)return;opened=true;previousBack=window.peaAppBack;window.peaAppBack=close;
  $("instrument-menu").hidden=true;$("instrument-nav").hidden=true;view.hidden=false;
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
  const extent=Math.max(10,...observations.flatMap(o=>o.p.slice(0,2).map(Math.abs)),...(fit?.source.slice(0,2).map(Math.abs)||[]))+3;
  const X=x=>160+x*95/extent,Y=y=>115+y*95/extent;
  for(let i=-Math.floor(extent/5)*5;i<=extent;i+=5){map.append(svg("line",{x1:X(i),y1:20,x2:X(i),y2:210,class:"dipole-grid"}),svg("line",{x1:65,y1:Y(i),x2:255,y2:Y(i),class:"dipole-grid"}));}
  const size=Number($("dipole-size").value.replace(",","."))/10||10;
  map.append(svg("rect",{x:X(-size/2),y:Y(-size/2),width:X(size/2)-X(-size/2),height:Y(size/2)-Y(-size/2),class:"dipole-marker-box"}));
  for(const o of observations)map.append(svg("circle",{cx:X(o.p[0]),cy:Y(o.p[1]),r:2.5,class:"dipole-observation"}));
  if(fit?.source){
   const [x,y]=fit.source,[dx,dy]=fit.orientation;map.append(svg("circle",{cx:X(x),cy:Y(y),r:8,class:"dipole-target"}));
   map.append(svg("line",{x1:X(x)-dx*15,y1:Y(y)-dy*15,x2:X(x)+dx*15,y2:Y(y)+dy*15,class:"dipole-axis"}),svg("circle",{cx:X(x)+dx*15,cy:Y(y)+dy*15,r:3,class:"dipole-north"}));
  }
  map.append(svg("text",{x:260,y:117,class:"instrument-text"},"X"),svg("text",{x:160,y:225,class:"instrument-text"},"Y"),svg("text",{x:35,y:14,class:"instrument-text"},fmt(extent*2)+" cm"));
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
 $("dipole-size").addEventListener("change",()=>{if(!active){observations=[];reference=null;number("0 / 24");result.hidden=true;$("dipole-fit").disabled=true;draw();}});
 $("dipole-marker").onclick=async()=>{try{await AppUI.download(new Blob([Dipole.markerSVG(100)],{type:"image/svg+xml"}),"mnml-magnetic-marker.svg");}catch(e){status(e.message);}};
 const b=document.createElement("button"),label=document.createElement("span"),strong=document.createElement("strong"),small=document.createElement("small");
 b.type="button";b.dataset.dipole="";strong.textContent=t("Magnetic localization");small.textContent=t("Locate a magnetic source");label.append(strong,small);b.append(instrumentIcon("magnet"),label,AppIcons.svg("chevron-right"));b.onclick=open;
 const magnetic=document.querySelector('[data-tool=magnetic]');if(magnetic)magnetic.after(b);else $("instrument-list").append(b);
 const old=window.peaMeasurementBackground;window.peaMeasurementBackground=()=>{old?.();if(opened){serial++;stop();status("Stopped");}};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&opened)window.peaMeasurementBackground();});window.addEventListener("pagehide",()=>{if(opened)stop();});
})();
