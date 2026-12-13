"use strict";
const MediaImports={},MediaUnsaved={},MediaPreviewLifecycle={},MediaBack={};
/** Bind import, edit and navigation state for this Media document. */
(()=>{
 const views=[...document.querySelectorAll(".media-main-nav [data-view]")];
 const panels=[...document.querySelectorAll(".media-panel")];
 let previousView="images", displayedView=null;
 function backSettings(){location.hash=previousView;return true;}
 document.getElementById("media-settings-back").onclick=backSettings;

 function show(){
  const selected=views.find(a=>"#"+a.dataset.view===location.hash)||views[0];
  if(selected.dataset.view!=="settings")previousView=selected.dataset.view;
  else if(displayedView!=="settings") {
   const group=previousView==="audio"?"waveform":previousView==="links"?"recording":"preview";
   document.querySelector('[data-settings-section="'+group+'"]')?.click();
  }
  displayedView=selected.dataset.view;
  document.getElementById("media-view-title").hidden=selected.dataset.view==="settings";
  document.getElementById("media-view-title").textContent=tr(({images:"Images",video:"Videos",audio:"Audio",links:"Links",settings:"Settings"})[selected.dataset.view]);
  for(const a of views){
   if(a===selected)a.setAttribute("aria-current","page");
   else a.removeAttribute("aria-current");
  }
  for(const menu of document.querySelectorAll(".media-actions .app-action-menu[open]"))menu.open=false;
  for(const panel of panels){
   panel.hidden=panel.id!==selected.dataset.view;
   if(panel.hidden)for(const player of panel.querySelectorAll("video,audio"))player.pause();
   MediaPreviewLifecycle[panel.id]?.(!panel.hidden&&!document.hidden);
  }
 }
 for(const button of views)button.onclick=()=>{location.hash=button.dataset.view;};
 window.addEventListener("hashchange",show);
 document.addEventListener("visibilitychange",show);
 show();
 /** Manage a local image selection and release its object URL on replacement or exit. */
 function setup(kind){
  const picker=document.getElementById(kind+"-file");
  const open=document.getElementById("open-"+kind);
  const replace=document.getElementById("replace-"+kind);
  const tools=document.getElementById(kind+"-tools");
  const close=document.getElementById("close-"+kind);
  let preview=document.getElementById(kind+"-preview");
  const status=document.getElementById(kind+"-status");
  const actions=document.getElementById("image-actions");
  let objectURL=null,request=null,epoch=0;
  const rawPattern=/\.(dng|cr2|cr3|crw|nef|nrw|arw|srf|sr2|raf|rw2|orf|pef|raw|rwl|3fr|fff|iiq|mos|mrw|erf|dcr|kdc|x3f)$/i;
  function release(){
   epoch++;request?.abort();request=null;replace.disabled=open.disabled=false;
   const previous=objectURL;
   objectURL=null;
   preview.removeAttribute("src");
   delete preview.dataset.filename;
   if(previous)URL.revokeObjectURL(previous);
   crop.clear();
   preview.hidden=close.hidden=status.hidden=tools.hidden=actions.hidden=true;
   open.hidden=false;
   picker.value="";status.textContent="";
   document.getElementById("crop-save").disabled=true;
  }
  function message(text){AppUI.status(status,text);}
  open.addEventListener("click",()=>picker.click());
  replace.addEventListener("click",async()=>{if(!crop.unsaved()||await AppUI.ask("Replace the current image? Unsaved edits will be discarded.",null,{title:"Replace image",confirmLabel:"Replace"}))MediaSources.open(kind);});
  function cancelImport(){
   if(!request)return false;
   epoch++;request.abort();request=null;replace.disabled=open.disabled=false;picker.value="";
   if(!objectURL){open.hidden=false;close.hidden=actions.hidden=true;}
   message("Cancelled.");return true;
  }
  async function closeEditor(){if(cancelImport())return;if(!crop.unsaved()||await AppUI.ask("Discard unsaved image edits?",null,{title:"Close image",confirmLabel:"Discard"}))release();}
  close.addEventListener("click",closeEditor);
  MediaBack.images=()=>{if(cancelImport())return true;if(!objectURL)return false;closeEditor();return true;};
  /** Validate and decode a selection, retaining the current editor until the candidate succeeds. */
  async function importFile(file,owned=false){
   if(!file||request)return false;
   const raw=rawPattern.test(file.name)||/^image\/x-(?:adobe-dng|canon-cr[23]|nikon-nef|sony-arw|fuji-raf|panasonic-rw2|olympus-orf|pentax-pef|raw)$/.test(file.type);
   if(!raw&&file.type&&!file.type.startsWith(kind+"/")){message("Unsupported "+kind+".");return false;}
   if(!file.size||file.size>MediaPrefs.importBytes){message("Image exceeds "+MediaPrefs.importMiB+" MiB import limit or is empty.");return false;}
   const token=++epoch;
   let candidateURL=null;
   open.hidden=true;close.hidden=actions.hidden=false;message(raw?"Developing RAW locally…":"Opening image…");
   const controller=new AbortController();request=controller;replace.disabled=open.disabled=true;
   try{
    if(!raw){
     await rasterDimensions(file,16384);
     if(token!==epoch)return false;
    }
    if(raw||!owned){
     if(raw){
      const response=await fetch("/api/media/edit?kind=image&op=raw",{method:"POST",body:file,headers:{"Content-Type":"application/octet-stream","X-Local-Media":"1"},signal:controller.signal,cache:"no-store"});
      if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(error.error||"RAW development failed.");}
      const blob=await response.blob();if(token!==epoch)return false;
      if(!blob.size||blob.type!=="image/png")throw Error("Invalid RAW output.");
      await rasterDimensions(blob,16384);if(token!==epoch)return false;
      file=new File([blob],file.name.replace(/\.[^.]+$/,"")+".png",{type:"image/png"});
     }else{const bytes=await file.arrayBuffer();if(token!==epoch)return false;if(bytes.byteLength!==file.size)throw Error("Incomplete image file.");file=new File([bytes],file.name,{type:file.type});}
    }
    candidateURL=URL.createObjectURL(file);
    const candidate=new Image();
    candidate.src=candidateURL;
    try{await candidate.decode();}catch{throw Error("Unable to open this image.");}
    if(token!==epoch)return false;
    const w=candidate.naturalWidth,h=candidate.naturalHeight;
    if(!w||!h||w>16384||h>16384||w*h>64000000)throw Error("Image exceeds the supported dimensions.");
    candidate.id=preview.id;candidate.alt=preview.alt;candidate.hidden=true;candidate.dataset.filename=file.name;
    preview.replaceWith(candidate);preview=candidate;
    if(objectURL)URL.revokeObjectURL(objectURL);
    objectURL=candidateURL;candidateURL=null;
    close.hidden=tools.hidden=actions.hidden=false;
    crop.start(candidate);document.getElementById("crop-save").disabled=false;
    return true;
   }catch(error){
    if(token===epoch){
     if(!objectURL){open.hidden=false;close.hidden=actions.hidden=true;}
     message(error.message||"Unable to open image.");
    }
    return false;
   }finally{
    if(candidateURL)URL.revokeObjectURL(candidateURL);
    if(token===epoch){request=null;replace.disabled=open.disabled=false;}
   }
  }
  picker.addEventListener("change",async()=>{const file=picker.files[0];if(file){await importFile(file);picker.value="";}});
  MediaImports[kind]=importFile;MediaUnsaved[kind]=()=>crop.unsaved()||!!request;
  window.addEventListener("pagehide",()=>release());
 }
 /** Own image surfaces, reversible operations and crop interaction state. */
 const crop=(()=>{
  const canvas=document.getElementById("crop-preview"),ctx=canvas.getContext("2d");
  const $=id=>document.getElementById(id);
  const save=$("crop-save"),undo=$("image-undo"),redo=$("image-redo");
  const ratios=[...document.querySelectorAll("[data-ratio]")];
  let mode="crop",r=0,name="image",past=[],future=[];
  const width=im=>im.naturalWidth||im.width,height=im=>im.naturalHeight||im.height;
  const status=document.getElementById("image-status");
  let image=null,box=null,drag=null,generation=0,exported=null;
  let zoom=1,cx=0,cy=0,pan=false,pinch=null;
  const fingers=new Map(),stage=canvas.parentElement;
  const zoomInput=$("zoom-level");
  function view(){
   const W=width(image),H=height(image),cw=canvas.width,ch=canvas.height;
   const scale=Math.min(cw/W,ch/H)*zoom;
   const halfW=cw/(2*scale),halfH=ch/(2*scale);
   cx=halfW>=W/2?W/2:clamp(cx,halfW,W-halfW);
   cy=halfH>=H/2?H/2:clamp(cy,halfH,H-halfH);
   return {scale,x:cw/2-cx*scale,y:ch/2-cy*scale};
  }
  function local(e){
   const b=canvas.getBoundingClientRect();
   return {x:(e.clientX-b.left)*canvas.width/b.width,y:(e.clientY-b.top)*canvas.height/b.height};
  }
  function sourcePoint(p){
   const v=view();return {x:(p.x-v.x)/v.scale,y:(p.y-v.y)/v.scale};
  }
  function updateZoom(){
   zoomInput.value=String(zoom);$("zoom-value").textContent=zoom.toFixed(1).replace(/\.0$/,"")+"×";
  }
  function resetView(){
   zoom=1;cx=image?width(image)/2:0;cy=image?height(image)/2:0;pan=false;pinch=null;fingers.clear();drag=null;
   $("zoom-pan").checked=false;updateZoom();
  }
  function sizeCanvas(){
   const b=stage.getBoundingClientRect();
   if(!b.width||!b.height)return false;
   const [side,pixels]=MediaPrefs.budget;
   const d=Math.min(window.devicePixelRatio||1,1.5,side/Math.max(b.width,b.height),Math.sqrt(pixels/(b.width*b.height)));
   const w=Math.max(1,Math.round(b.width*d)),h=Math.max(1,Math.round(b.height*d));
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   return true;
  }
  function midpoint(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
  function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const aspect=()=>r;
  function choose(value,custom=false){
   const [w,h]=value.split("/").map(Number);r=value==="free"?0:w/h;
   $("ratio-w").value=$("ratio-h").value="";
   $("custom-ratio").hidden=!custom;
   $("ratio-label").textContent=custom?tr("Custom"):value==="free"?tr("Free"):value.replace("/",":");
   for(const button of ratios)button.setAttribute("aria-pressed",String(!custom&&button.dataset.ratio===value));
   $("ratio-custom").setAttribute("aria-pressed",String(custom));
  }
  function rect(){
   const x=clamp(Math.round(box.x),0,width(image)-1),y=clamp(Math.round(box.y),0,height(image)-1);
   return {x,y,w:clamp(Math.round(box.x+box.w)-x,1,width(image)-x),h:clamp(Math.round(box.y+box.h)-y,1,height(image)-y)};
  }
  function cropPending(){
   if(!image||!box||mode!=="crop")return false;
   const b=rect();return b.x!==0||b.y!==0||b.w!==width(image)||b.h!==height(image);
  }
  function pending(){return cropPending()||colors.pending();}
  function history(){undo.disabled=!past.length&&!pending();redo.disabled=!future.length||pending();}
  function setMode(next){
   mode=next;drag=null;pinch=null;fingers.clear();canvas.dataset.mode=next;
   for(const tool of ["crop","rotate","adjust","filters"]){
    $(tool+"-options").hidden=next!==tool;
    $("tool-"+tool).setAttribute("aria-pressed",String(next===tool));
   }
   colors.setMode(next);
  }
  function refresh(){
   resetView();colors.reset();
   if(mode==="filters")colors.thumbnails();
   choose("free");fit();
  }
  function surface(w,h){
   if(w>16384||h>16384||w*h>64000000)throw Error("Image too large");
   const out=document.createElement("canvas");out.width=w;out.height=h;return out;
  }
  function remember(next){
   past.push(image);future=[];image=next;generation++;
   while(past.length>6||past.reduce((sum,im)=>sum+(im.tagName==="CANVAS"?width(im)*height(im)*4:0),0)>96*1024*1024)past.shift();
   refresh();
  }
  function commitCrop(){
   if(!cropPending())return true;
   const {x,y,w,h}=rect();
   try{const out=surface(w,h);out.getContext("2d").drawImage(image,x,y,w,h,0,0,w,h);remember(out);return true;}
   catch{status.textContent=tr("Unable to apply crop.");return false;}
  }
  function commitColor(){
   if(!image||!colors.pending())return true;
   try{remember(colors.apply(surface(width(image),height(image))));return true;}
   catch{status.textContent=tr("Unable to apply color edit.");return false;}
  }
  function commitEdits(){return commitCrop()&&commitColor();}
  function switchTool(next){
   if(!image||next===mode||!commitEdits())return;
   setMode(next);choose("free");fit();
  }
  function transform(degrees,fx=1,fy=1){
   if(!image||!Number.isFinite(degrees)||!commitEdits())return;
   if(degrees%360===0&&fx===1&&fy===1)return;
   const rad=degrees*Math.PI/180,w=width(image),h=height(image);
   const clean=v=>Math.abs(v)<1e-10?0:Math.abs(Math.abs(v)-1)<1e-10?Math.sign(v):v;
   const c=clean(Math.cos(rad)),s=clean(Math.sin(rad));
   try{
    const out=surface(Math.max(1,Math.ceil(Math.abs(c)*w+Math.abs(s)*h)),Math.max(1,Math.ceil(Math.abs(s)*w+Math.abs(c)*h))),g=out.getContext("2d");
    g.translate(out.width/2,out.height/2);g.transform(c,s,-s,c,0,0);g.scale(fx,fy);g.drawImage(image,-w/2,-h/2);remember(out);
   }catch{status.textContent=tr("Unable to transform image.");}
  }
  function travel(from,to){
   if(!image||!from.length)return;to.push(image);image=from.pop();generation++;refresh();
  }
  function draw(){
   if(document.hidden||canvas.closest("[hidden]")||!image||!box)return;
   if(!sizeCanvas())return;
   const v=view(),sx=v.scale,sy=v.scale;
   const x=v.x+box.x*sx,y=v.y+box.y*sy,w=box.w*sx,h=box.h*sy;
   const iw=width(image)*sx,ih=height(image)*sy;
   const unit=canvas.width/Math.max(1,canvas.getBoundingClientRect().width);
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(colors.preview(image),v.x,v.y,iw,ih);
   history();if(mode!=="crop"){status.textContent=width(image)+" × "+height(image)+" px";status.hidden=false;return;}
   ctx.fillStyle="rgba(0,0,0,.58)";
   ctx.fillRect(v.x,v.y,iw,y-v.y);ctx.fillRect(v.x,y,x-v.x,h);
   ctx.fillRect(x+w,y,v.x+iw-x-w,h);ctx.fillRect(v.x,y+h,iw,v.y+ih-y-h);
   ctx.strokeStyle="#fff";ctx.lineWidth=1.5*unit;ctx.strokeRect(x,y,w,h);
   ctx.beginPath();
   for(const t of [1/3,2/3]){
    ctx.moveTo(x+w*t,y);ctx.lineTo(x+w*t,y+h);
    ctx.moveTo(x,y+h*t);ctx.lineTo(x+w,y+h*t);
   }
   ctx.strokeStyle="rgba(255,255,255,.55)";ctx.lineWidth=unit;ctx.stroke();
   ctx.fillStyle="#fff";
   const r=5*unit;
   for(const cx of [x,x+w])for(const cy of [y,y+h])ctx.fillRect(cx-r,cy-r,2*r,2*r);
   const selected=rect();status.textContent=selected.w+" × "+selected.h+" px";
   status.hidden=false;
  }
  function fit(){
   if(!image)return;
   const W=width(image),H=height(image),a=aspect();
   const w=a?Math.min(W,H*a):W,h=a?w/a:H;
   box={x:(W-w)/2,y:(H-h)/2,w,h};draw();
  }
  function start(source){
   image=source;exported=new WeakRef(source);name=source.dataset.filename||"image";generation++;past=[];future=[];setMode("crop");canvas.hidden=false;refresh();
  }
  function clear(){
   image=exported=box=drag=null;past=[];future=[];name="image";generation++;canvas.hidden=true;canvas.width=canvas.height=1;resetView();
   colors.reset();$("rotate-angle").value="0";setMode("crop");choose("free");history();
  }
  function point(e){
   const p=sourcePoint(local(e));
   return {x:clamp(p.x,0,width(image)),y:clamp(p.y,0,height(image))};
  }
  canvas.addEventListener("pointerdown",e=>{
   if(mode!=="crop"||!image||e.button!==0)return;
   const pos=local(e);fingers.set(e.pointerId,pos);canvas.setPointerCapture(e.pointerId);e.preventDefault();
   if(fingers.size===2){
    const [a,b]=fingers.values(),mid=midpoint(a,b);
    pinch={distance:Math.max(1,distance(a,b)),zoom,anchor:sourcePoint(mid)};drag=null;return;
   }
   if(fingers.size!==1||pinch)return;
   if(pan){drag={id:e.pointerId,pan:true,pos,cx,cy};return;}
   const p=point(e),r=canvas.getBoundingClientRect(),b={...box},scale=view().scale;
   const tx=24*canvas.width/r.width/scale,ty=24*canvas.height/r.height/scale;
   let corner=null,nearest=Infinity;
   for(const sx of [-1,1])for(const sy of [-1,1]){
    const x=sx<0?b.x:b.x+b.w,y=sy<0?b.y:b.y+b.h;
    const d=((p.x-x)/tx)**2+((p.y-y)/ty)**2;
    if(d<=1&&d<nearest){corner={sx,sy,x:sx<0?b.x+b.w:b.x,y:sy<0?b.y+b.h:b.y};nearest=d;}
   }
   if(!corner&&(p.x<b.x||p.x>b.x+b.w||p.y<b.y||p.y>b.y+b.h))return;
   drag={id:e.pointerId,p,b,corner};
  });
  /** Clamp a dragged or keyboard-resized corner in source pixels around its fixed opposite corner. */
  function resizeCrop(b,{sx,sy,x,y},dx,dy){
   const a=aspect(),maxW=sx>0?width(image)-x:x,maxH=sy>0?height(image)-y:y;
   let w=clamp(b.w+sx*dx,Math.min(1,maxW),maxW);
   let h=clamp(b.h+sy*dy,Math.min(1,maxH),maxH);
   if(a){
    const limit=Math.min(maxW,maxH*a);
    w=clamp((w+h*a)/2,Math.min(1,a,limit),limit);h=w/a;
   }
   box={x:sx>0?x:x-w,y:sy>0?y:y-h,w,h};
  }
  canvas.addEventListener("pointermove",/** Update pinch, pan or crop geometry for tracked pointers only. */ e=>{
   if(!image||!fingers.has(e.pointerId))return;
   const pos=local(e);fingers.set(e.pointerId,pos);
   if(pinch&&fingers.size>=2){
    const [a,b]=fingers.values(),mid=midpoint(a,b);
    zoom=clamp(pinch.zoom*distance(a,b)/pinch.distance,1,8);
    const scale=Math.min(canvas.width/width(image),canvas.height/height(image))*zoom;
    cx=pinch.anchor.x-(mid.x-canvas.width/2)/scale;cy=pinch.anchor.y-(mid.y-canvas.height/2)/scale;
    updateZoom();draw();return;
   }
   if(!drag||drag.id!==e.pointerId)return;
   if(drag.pan){const scale=view().scale;cx=drag.cx-(pos.x-drag.pos.x)/scale;cy=drag.cy-(pos.y-drag.pos.y)/scale;draw();return;}
   const p=point(e),{b,corner}=drag,W=width(image),H=height(image);
   if(!corner){
    box={...b,x:clamp(b.x+p.x-drag.p.x,0,W-b.w),y:clamp(b.y+p.y-drag.p.y,0,H-b.h)};
   }else{
    resizeCrop(b,corner,p.x-drag.p.x,p.y-drag.p.y);
   }
   draw();
  });
  function end(e){fingers.delete(e.pointerId);if(fingers.size<2)pinch=null;if(drag?.id===e.pointerId)drag=null;}
  for(const type of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(type,end);
  canvas.addEventListener("keydown",/** Move with arrows or resize the bottom-right corner with Control and arrows. */ e=>{
   if(mode!=="crop"||!box||!image)return;
   const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(!delta)return;e.preventDefault();
   const step=e.shiftKey?10:1;
   if(e.ctrlKey){
    const a=aspect(),dx=delta[0]*step,dy=delta[1]*step;
    resizeCrop(box,{sx:1,sy:1,x:box.x,y:box.y},a&&dy?dy*a:dx,a&&dx?dx/a:dy);
    draw();return;
   }
   box.x=clamp(box.x+delta[0]*step,0,width(image)-box.w);
   box.y=clamp(box.y+delta[1]*step,0,height(image)-box.h);draw();
  });
  zoomInput.addEventListener("input",()=>{if(image){zoom=Number(zoomInput.value);updateZoom();draw();}});
  $("zoom-reset").addEventListener("click",()=>{if(image){resetView();draw();}});
  $("zoom-pan").addEventListener("change",()=>{pan=$("zoom-pan").checked;});
  new ResizeObserver(()=>{if(image&&!canvas.closest("[hidden]"))draw();}).observe(stage);
  const ratioDialog=$("ratio-dialog"),ratioNS="http://www.w3.org/2000/svg";
  function ratioVisual(button,value){
   const label=document.createElement("span");label.textContent=button.textContent;
   const svg=document.createElementNS(ratioNS,"svg"),rect=document.createElementNS(ratioNS,"rect");
   svg.setAttribute("viewBox","0 0 96 72");svg.setAttribute("aria-hidden","true");
   const [w,h]=value.split("/").map(Number),ratio=value==="free"||value==="custom"?1.5:w/h;
   const rw=Math.min(78,54*ratio),rh=rw/ratio;
   for(const [k,v] of Object.entries({x:(96-rw)/2,y:(72-rh)/2,width:rw,height:rh,fill:"none",stroke:"currentColor","stroke-width":1.6}))rect.setAttribute(k,v);
   if(value==="free"||value==="custom")rect.setAttribute("stroke-dasharray",value==="free"?"4 3":"1 3");
   svg.append(rect);button.classList.add("visual-card");button.replaceChildren(svg,label);
  }
  for(const button of ratios){ratioVisual(button,button.dataset.ratio);button.addEventListener("click",()=>{drag=null;choose(button.dataset.ratio);fit();ratioDialog.close();});}
  ratioVisual($("ratio-custom"),"custom");
  $("ratio-custom").onclick=()=>{choose("free",true);fit();ratioDialog.close();};
  $("ratio-open").onclick=()=>{if(image){document.body.append(ratioDialog);ratioDialog.showModal();}};
  $("ratio-close").onclick=()=>ratioDialog.close();AppUI.lightDismiss(ratioDialog);

  $("ratio-set").addEventListener("click",()=>{
   const w=$("ratio-w").valueAsNumber,h=$("ratio-h").valueAsNumber;
   if(Number.isFinite(w)&&Number.isFinite(h)&&w>=1&&h>=1&&w<=10000&&h<=10000){r=w/h;drag=null;fit();$("ratio-label").textContent=w+":"+h;$("custom-ratio").hidden=true;}
  });
  $("crop-apply").addEventListener("click",commitCrop);
  $("tool-crop").addEventListener("click",()=>switchTool("crop"));
  $("tool-rotate").addEventListener("click",()=>switchTool("rotate"));
  $("tool-adjust").addEventListener("click",()=>switchTool("adjust"));
  $("tool-filters").addEventListener("click",()=>switchTool("filters"));
  $("rotate-left").addEventListener("click",()=>transform(-90));
  $("rotate-right").addEventListener("click",()=>transform(90));
  $("mirror-h").addEventListener("click",()=>transform(0,-1,1));
  $("mirror-v").addEventListener("click",()=>transform(0,1,-1));
  $("rotate-apply").addEventListener("click",()=>{
   const angle=$("rotate-angle").valueAsNumber;
   if(Number.isFinite(angle)&&angle>=-360&&angle<=360){transform(angle);$("rotate-angle").value="0";}
  });
  const colors=MediaColors.create(()=>image,draw,commitColor);
  undo.addEventListener("click",()=>{
   if(colors.pending()){colors.reset();if(mode==="filters")colors.thumbnails();draw();}
   else if(cropPending()){choose("free");fit();}else travel(past,future);
  });
  redo.addEventListener("click",()=>{if(!pending())travel(future,past);});
  window.addEventListener("media-preferences",()=>{if(image)draw();});
  window.addEventListener("resize",()=>{if(image&&!canvas.closest("[hidden]"))draw();});
  window.addEventListener("hashchange",()=>{if(image&&!canvas.closest("[hidden]"))draw();});
  save.addEventListener("click",()=>{
   if(!image||!commitEdits())return;
   const token=generation,source=image,filename=name;
   try{
    const out=source.tagName==="CANVAS"?source:surface(width(source),height(source));
    if(out!==source)out.getContext("2d").drawImage(source,0,0);
    out.toBlob(async blob=>{
     if(out!==source)out.width=out.height=1;
     if(token!==generation)return;
     if(!blob){status.textContent=tr("Unable to export image.");return;}
     try{if(await AppUI.download(blob,filename.replace(/\.[^.]+$/,"")+"-edited.png")&&token===generation)exported=new WeakRef(source);}catch(error){status.textContent=error.message;}
    },"image/png");
   }catch{status.textContent=tr("Unable to export image.");}
  });
  MediaPreviewLifecycle.images=active=>{if(!active){colors.releasePreviews();canvas.width=canvas.height=1;}else if(image){draw();if(mode==="filters")colors.thumbnails();}};
  return {start,clear,unsaved:()=>!!image&&(image!==exported?.deref()||pending())};
 })();
 setup("image");
 for(const kind of ["image","video","audio"]){
  const footer=document.getElementById(kind==="image"?"image-actions":kind+"-tools");
  const actions=[document.getElementById("replace-"+kind)];if(kind==="video")actions.push(document.getElementById("video-extract-audio"));
  for(const button of actions)AppIcons.set(button,button.dataset.fa,button.dataset.faLabel);
  const menu=AppUI.menu("More "+kind+" actions",actions);footer.insertBefore(menu,document.getElementById("close-"+kind));
 }
 const purposes={
 theme:"Switch between the available application themes.",
 "media-source-cancel":"Close the source chooser without replacing the current media.",
 "media-choice-cancel":"Cancel importing the chosen media interval.",
 "camera-capture-cancel":"Close the camera and discard the unfinished capture.",
 "audio-record-cancel":"Discard the current recording and close the recorder.",
 "ratio-close":"Close the crop ratio chooser without selecting another ratio.",
 images:"Open the image editor; import or capture a photo, then crop, transform or grade it.",
 video:"Open the video editor; import or capture video, trim, grade or edit subtitles.",
 audio:"Open the audio editor; import or record audio, trim, apply effects or censor intervals.",
 links:"Import a supported media file or video from a URL.",
 settings:"Configure preview, import, recording and waveform preferences.",
 "tool-crop":"Select a region of the image; apply removes pixels outside it.",
 "tool-rotate":"Rotate or mirror the image. Applied transformations can be undone.",
 "tool-adjust":"Preview individual color and tone adjustments before applying them.",
 "tool-filters":"Choose a visual look and adjust its strength before applying it.",
 "zoom-pan":"Switch between moving the crop selection and panning the zoomed preview.",
 "zoom-reset":"Restore the fitted preview without changing image pixels.",
 "ratio-open":"Choose the proportions of the crop, including Free and Custom.",
 "crop-apply":"Commit the selected crop to the working image.",
 "ratio-set":"Set the crop proportions using the entered width and height.",
 "rotate-left":"Rotate the working image counterclockwise by 90 degrees.",
 "rotate-right":"Rotate the working image clockwise by 90 degrees.",
 "mirror-h":"Reflect the working image horizontally.",
 "mirror-v":"Reflect the working image vertically.",
 "rotate-apply":"Apply the entered rotation angle to the working image.",
 "adjust-apply":"Commit the previewed adjustments to the working image.",
 "filter-apply":"Commit the selected look and strength to the working image.",
 "filter-favorite":"Add or remove the current look from Favorites.",
 "video-trim-tab":"Select the interval to keep from the current video.",
 "video-effect-tab":"Rotate or mirror the current video.",
 "video-adjust-tab":"Preview individual video color and tone adjustments.",
 "video-filters-tab":"Preview a color look on the video and set its strength.",
 "video-subtitles-tab":"Generate and edit timed subtitles for the current video.",
 "video-fit":"Switch between filling the preview and fitting the entire video; does not crop exported pixels.",
 "video-grade-play":"Play or pause the video preview.",
 "video-grade-stop":"Stop playback and return to the start.",
 "video-left":"Rotate the video counterclockwise by 90 degrees.",
 "video-right":"Rotate the video clockwise by 90 degrees.",
 "video-flip-h":"Reflect the video horizontally.",
 "video-flip-v":"Reflect the video vertically.",
 "video-angle-apply":"Apply the entered rotation angle to the video.",
 "video-adjust-apply":"Commit video color and tone adjustments.",
 "video-filter-apply":"Commit the selected video look and strength.",
 "video-filter-favorite":"Add or remove the current look from Favorites.",
 "video-sub-auto":"Generate timed subtitles from the current video's audio.",
 "video-sub-delete":"Delete the selected subtitle cue after confirmation.",
 "audio-trim-tab":"Select the interval to keep from the current audio.",
 "audio-sound-tab":"Preview and apply an audio processing effect.",
 "audio-censor-tab":"Select intervals to mute or replace with a beep.",
 "audio-wave-play":"Play or pause the audio preview.",
 "audio-wave-stop":"Stop playback and return to the start.",
 "audio-sound-apply":"Apply the selected audio effect to the working audio.",
 "audio-censor-beep":"Replace selected intervals with a censor tone.",
 "audio-censor-mute":"Replace selected intervals with silence.",
 "audio-censor-delete":"Remove the selected censor interval from the draft.",
 "audio-censor-apply":"Commit the selected censor intervals to the audio.",
 "video-extract-audio":"Extract the current video's audio into the audio editor.",
 "media-link-import":"Import a media file, YouTube video or public HLS (.m3u8) video-on-demand URL. The imported media opens in its editor.",
 "media-link-cancel":"Cancel the pending URL import.",
 "media-source-file":"Choose a file using the system file picker.",
 "media-choice-video":"Import the selected interval as video.",
 "media-choice-audio":"Import only the audio from the selected interval.",
 "media-choice-confirm":"Import the chosen interval and media type.",
 "capture-image":"Capture a new photograph.",
 "capture-video":"Record a new video.",
 "capture-audio":"Record new audio.",
 "camera-capture-action":"Take a photo or start or stop recording video.",
 "audio-record-stop":"Finish the recording and open it in the audio editor."
 };
 for(const kind of ["image","video","audio"]){
  const noun=kind==="image"?"image":kind;
  purposes["open-"+kind]="Choose an existing "+noun+" file from the device.";
  purposes["direct-"+kind]=kind==="image"?"Capture a new photo for editing.":"Record "+kind+" for editing.";
  purposes["replace-"+kind]="Replace the current "+noun+"; unsaved edits require confirmation.";
  purposes["close-"+kind]="Close the current "+noun+"; unsaved edits require confirmation.";
  purposes[kind+"-undo"]="Undo the most recent working edit or pending change.";
  purposes[kind+"-redo"]="Restore the next undone working edit.";
  purposes[kind==="image"?"crop-save":kind+"-save"]="Export the current working "+noun+" to a file.";
  if(kind!=="image"){
   purposes[kind+"-trim-reset"]="Restore the full selection without modifying the source.";
   purposes[kind+"-trim-apply"]="Keep the selected interval and commit the trim.";
   purposes[kind+"-start-here"]="Set the selection start to the current playhead.";
   purposes[kind+"-end-here"]="Set the selection end to the current playhead.";
  }
 }
 for(const prefix of ["video-sub","audio-censor"]){
  purposes[prefix+"-start-here"]="Set the selected interval start to the playhead.";
  purposes[prefix+"-end-here"]="Set the selected interval end to the playhead.";
 }
 for(const button of document.querySelectorAll("#theme, .media-main-nav button, #media-workspace button, .media-actions button, .media-actions summary, dialog button")){
  const key=button.dataset.view||button.id;
  const title=button.getAttribute("aria-label")||button.dataset.faLabel||button.textContent.trim();
  const body=purposes[key]||(button.matches(".media-actions summary")?"Open contextual actions for the current media.":null);
  if(body){
   const helpTitle=key.endsWith("filter-favorite")?
       ()=>button.getAttribute("aria-label"):title;
   const helpBody=()=>[button.dataset.presetDescription,tr(body)]
       .filter(Boolean).join(" ");
   AppUI.explain(button,helpTitle,helpBody);
   if(button.tagName==="BUTTON"&&button.matches(".media-actions button,.crop-actions button,.trim-actions button,.studio-crop-row button,.subtitle-toolbar button")){
    const proxy=document.createElement("span");proxy.className="media-disabled-help";button.before(proxy);proxy.append(button);
    AppUI.explain(proxy,helpTitle,()=>helpBody()+" "+tr("This action is currently unavailable."));
    const sync=()=>{proxy.hidden=button.hidden;
     if(button.disabled){proxy.tabIndex=0;proxy.setAttribute("role","button");proxy.setAttribute("aria-label",tr(typeof helpTitle==="function"?helpTitle():helpTitle));}
     else{proxy.removeAttribute("tabindex");proxy.removeAttribute("role");proxy.removeAttribute("aria-label");}
    };
    new MutationObserver(sync).observe(button,{attributes:true,attributeFilter:["disabled","hidden","aria-label"]});sync();
    proxy.addEventListener("keydown",e=>{if(button.disabled&&e.target===proxy&&["Enter"," "].includes(e.key)){e.preventDefault();proxy.dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));}});
   }
  }
 }
 window.peaAppBack=()=>{const panel=panels.find(p=>!p.hidden);if(MediaBack[panel?.id]?.())return true;if(panel?.id==="settings"){document.getElementById("media-settings-back").click();return true;}if(panel?.id!=="images"){location.hash="images";return true;}document.querySelector('header a[href="/"]')?.click();return true;};
 let exitConfirmed=false;
 /** Include pending imports and changes across all tabs in the exit decision. */
 function hasChanges(){
  for(const check of Object.values(MediaUnsaved))if(check())return true;
  return false;
 }
 window.addEventListener("beforeunload",/** Protect reload, browser Back and tab close after user activation. */ e=>{
  if(!exitConfirmed&&hasChanges()){e.preventDefault();e.returnValue="";}
 });
 window.addEventListener("pageshow",/** Restore protection after a history cache return. */ ()=>{exitConfirmed=false;});
 document.querySelector('header a[href="/"]')?.addEventListener("click",/** Confirm once for navigation through the Media header. */ async e=>{
  if(!hasChanges())return;
  e.preventDefault();if(await AppUI.ask("Discard unsaved edits and leave Media?",null,{title:"Leave Media",confirmLabel:"Discard"})){exitConfirmed=true;location.href="/";}
 });
})();
