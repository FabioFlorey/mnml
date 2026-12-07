"use strict";
const CodeCards=(()=>{
 const $=id=>document.getElementById(id),KEY="pea-code-cards-v1",MAX_BYTES=512*1024;
 const editor=$("card-editor"),display=$("card-display"),form=$("card-form");
 let editing=null,shown=null,folderId="",opening=0,session=0,saving=null,initial=null,original=null,discarding=false,importing=false;
 const positions=new Map(),BACKUP="mnml-code-cards";
 let sort="asc";
 try{if(localStorage.getItem("pea-code-sort")==="desc")sort="desc";}catch{}
 // Thin card with a real printed code on the front plane. Only the
 // projection changes; the source canvas is reserved for flat scanning.
 const savedScene=$("card-wireframe"),generatedScene=$("generate-wireframe"),G=InstrumentGeometry,full=$("code-fullscreen");
 let scene=savedScene;
 const reduced=matchMedia("(prefers-reduced-motion: reduce)");
 // The approved Standard mesh: 106 perimeter vertices, seven depth
 // bands, two caps (744 polygons). Depth is exactly two model units.
 const W=130,H=82,R=16,depth=2,bevel=Math.min(3.2,depth*.29);
 const points=[],rings=[],arc=16,step=18,bands=3;
 const perimeter=[];
 for(let k=0;k<4;k++){
  const a0=-Math.PI/2+k*Math.PI/2,cx=[W-R,W-R,-W+R,-W+R][k],cy=[-H+R,H-R,H-R,-H+R][k];
  for(let j=0;j<=arc;j++){
   const a=a0+j*Math.PI/(2*arc);
   perimeter.push({x:cx+R*Math.cos(a),y:cy+R*Math.sin(a),nx:Math.cos(a),ny:Math.sin(a),strong:j%4===0});
  }
 }
 for(let i=0;i<perimeter.length;i++){
  const a=perimeter[i],b=perimeter[(i+1)%perimeter.length];points.push(a);
  const d=Math.hypot(b.x-a.x,b.y-a.y);
  if(d>30){const steps=Math.ceil(d/step);for(let j=1;j<steps;j++){
   const t=j/steps;points.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,nx:a.nx,ny:a.ny,strong:j%3===0});
  }}
 }
 for(let j=0;j<=bands;j++){const a=j*Math.PI/(2*bands);rings.push({inset:bevel*(1-Math.sin(a)),z:-bevel*(1-Math.cos(a)),angle:a});}
 for(let j=bands;j>=0;j--){const a=j*Math.PI/(2*bands);rings.push({inset:bevel*(1-Math.sin(a)),z:-depth+bevel*(1-Math.cos(a)),angle:Math.PI-a});}
 const fmt=v=>Math.abs(v)<1e-8?0:+v.toFixed(5),xy=p=>p.map(fmt).join(" ");
 const segment=(a,b)=>"M"+xy(a)+"L"+xy(b),polygon=ps=>"M"+ps.map(xy).join("L")+"Z";
 let face=null,mesh=null,stale=0,tiltOn=false,tiltToken=0,foreground=true,drag=null,ignoreTap=false;
 let flip=false,metadata=null,shine=null,printed=null,tapTimer=0;
 const {normalize:normalizedTilt,FLAT}=CardMotion;
 const motion=CardMotion.create(pose=>{
  drawWireframe(pose);CodeTools.fullTilt(pose);
 },()=>{
  if(tiltOn&&!reduced.matches&&foreground&&!document.hidden){
   if(window.PeaNative?.cardHaptic)PeaNative.cardHaptic(tiltToken);
   else navigator.vibrate?.(6);
  }
 });
 function initWireframe(canvas,destination=savedScene){
  if(scene!==destination){releaseWireframe();scene=destination;}
  clearTimeout(tapTimer);tapTimer=0;flip=false;metadata=shine=printed=null;
  scene.replaceChildren();
  mesh={
   rear:G.node("path",{class:"instrument-rear"}),
   side:G.node("path",{class:"card-side"}),
   minor:G.node("path",{class:"instrument-line"}),
   ribs:G.node("path",{class:"instrument-case card-ribs"}),
   rim:G.node("path",{class:"instrument-case card-rim"})
  };
  face=G.node("g");
  scene.dataset.meshDensity="standard";scene.dataset.depth=String(depth);scene.dataset.polygons=String(points.length*(rings.length-1)+2);
  scene.append(mesh.rear,mesh.side,mesh.minor,mesh.ribs,mesh.rim,face);
  const scale=Math.min(226/canvas.width,130/canvas.height),w=canvas.width*scale,h=canvas.height*scale;
  // White is the semantic printing substrate. The code and the rounded
  // cap share one front-plane transform, with the original quiet zones.
  printed=G.node("image",{x:-w/2,y:-h/2,width:w,height:h,href:canvas.toDataURL("image/png"),preserveAspectRatio:"xMidYMid meet",class:"card-printed-code"});
  face.append(G.node("rect",{x:-W+bevel,y:-H+bevel,width:2*(W-bevel),height:2*(H-bevel),rx:R-bevel,class:"instrument-case card-face"}),printed);
  // A subtle highlight on blank printing substrate only; never on code modules
  // or their quiet zones. The actual flat scan canvas is untouched.
  const id="card-shine-"+destination.id,defs=G.node("defs");
  shine=G.node("radialGradient",{id,gradientUnits:"userSpaceOnUse",r:105,cx:0,cy:0});
  shine.append(G.node("stop",{offset:"0%","stop-color":"var(--site-accent)","stop-opacity":.08}),G.node("stop",{offset:"100%","stop-color":"var(--site-accent)","stop-opacity":0}));
  const clip=G.node("clipPath",{id:id+"-clip"});
  clip.append(G.node("rect",{x:-W+bevel,y:-H+bevel,width:2*(W-bevel),height:2*(H-bevel),rx:R-bevel}));
  defs.append(shine,clip);scene.prepend(defs);
  const mask="M"+(-W+bevel)+" "+(-H+bevel)+"H"+(W-bevel)+"V"+(H-bevel)+"H"+(-W+bevel)+"Z M"+(-w/2)+" "+(-h/2)+"H"+(w/2)+"V"+(h/2)+"H"+(-w/2)+"Z";
  face.insertBefore(G.node("path",{d:mask,fill:"url(#"+id+")","fill-rule":"evenodd","clip-path":"url(#"+id+"-clip)",class:"card-shine","pointer-events":"none"}),printed);
  drawWireframe(motion.pose);syncTilt();
 }
 function drawWireframe(gravity){
  if(!face)return;
  const cam=G.camera(gravity||[0,0,1]),project=(p,r)=>cam.project([p.x-p.nx*r.inset,-p.y+p.ny*r.inset,r.z],160,110);
  const projected=rings.map(r=>points.map(p=>project(p,r))),N=points.length,L=rings.length;
  let rear="",side="",minor="",ribs="",rim="";
  if(!cam.flat){
   for(let band=L-2;band>=0;band--){
    const angle=(rings[band].angle+rings[band+1].angle)/2,radial=Math.sin(angle),nz=Math.cos(angle);
    for(let i=0;i<N;i++){
     const j=(i+1)%N,a=points[i],b=points[j],len=Math.hypot(a.nx+b.nx,a.ny+b.ny)||1;
     const normal=[radial*(a.nx+b.nx)/len,-radial*(a.ny+b.ny)/len,nz];
     if(G.dot(normal,cam.eye)<=1e-6)continue;
     const q=[projected[band][i],projected[band][j],projected[band+1][j],projected[band+1][i]];
     side+=polygon(q);
     // Keep the full mesh, but draw only meaningful ribs and the rear rim.
     // At this deliberately thin depth, outlining every bevel quad would
     // create overlapping strokes instead of readable Compass geometry.
     if(a.strong)ribs+=segment(q[0],q[3]);
     else if(band===bands)minor+=segment(q[0],q[3]);
     if(band===L-2)rim+=segment(q[3],q[2]);
    }
   }
   for(let i=0;i<N;i++){
    const j=(i+1)%N,a=points[i],b=points[j];
    if(G.dot([a.nx+b.nx,-a.ny-b.ny,0],cam.eye)<=0)rear+=segment(projected[L-1][i],projected[L-1][j]);
   }
  }
  for(const [key,d] of Object.entries({rear,side,minor,ribs,rim}))mesh[key].setAttribute("d",d);
  face.setAttribute("transform","matrix("+[...cam.matrix,160,110].join(" ")+")");
  if(shine&&gravity&&!reduced.matches){
   shine.setAttribute("cx",-gravity[0]*220);
   shine.setAttribute("cy",gravity[1]*220);
  }
 }
 // Use a holding-angle reference, not a decaying motion impulse.
 // A stationary tilted phone keeps its card tilted. Both gravity angles
 // matter: in portrait the pitch change is primarily in Z, not Y.
 let sensorReference=null,sensorRotation=null;
 function updatePose(g,manual=false){
  if(!tiltOn||!Array.isArray(g)||g.length!==3||!g.every(Number.isFinite))return;
  const n=Math.hypot(...g);if(n<1e-5)return;
  const next=normalizedTilt(g[0]/n,g[1]/n);
  clearTimeout(stale);
  if(manual&&!drag)stale=setTimeout(()=>{if(tiltOn&&!drag)updatePose(FLAT);},1200);
  if(reduced.matches){motion.reset();return;}
  motion.set(next);
 }
 const angularDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
 function sensorPose(g,rotation=0){
  if(!Array.isArray(g)||g.length!==3||!g.every(Number.isFinite))return;
  const n=Math.hypot(...g);if(n<1e-5)return;
  const [x,y,z]=g.map(v=>v/n),yz=Math.hypot(y,z);
  const next={roll:Math.atan2(x,yz),pitch:Math.atan2(-y,z),yz};
  if(!sensorReference||sensorRotation!==rotation){sensorReference=next;sensorRotation=rotation;updatePose(FLAT);return;}
  // Weight pitch near the sideways singularity, where gravity alone
  // cannot determine rotation about its own axis.
  const roll=angularDelta(next.roll,sensorReference.roll),pitch=angularDelta(next.pitch,sensorReference.pitch)*Math.min(1,next.yz*4,sensorReference.yz*4);
  const dx=Math.abs(roll)<.008?0:Math.sin(Math.max(-Math.PI/2,Math.min(Math.PI/2,roll)))*.85;
  const dy=Math.abs(pitch)<.008?0:Math.sin(Math.max(-Math.PI/2,Math.min(Math.PI/2,pitch)))*.85;
  updatePose(normalizedTilt(dx,dy));
 }
 function browserPose(e){
  if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma)||drag||motion.throwing)return;
  const b=e.beta*Math.PI/180,g=e.gamma*Math.PI/180;
  const x=-Math.sin(g)*Math.cos(b),y=Math.sin(b),z=Math.cos(g)*Math.cos(b);
  const a=(screen.orientation?.angle||0)*Math.PI/180;
  sensorPose([x*Math.cos(a)+y*Math.sin(a),y*Math.cos(a)-x*Math.sin(a),z],screen.orientation?.angle||0);
 }
 function syncTilt(){
  const owner=scene===savedScene?location.hash==="#cards"&&display.open:location.hash==="#generate"&&!$("generate").hidden&&!$("code-preview").hidden&&!display.open;
  const large=full.open&&full.dataset.presentation==="card";
  const wanted=foreground&&!document.hidden&&owner&&!!face&&(!full.open||large)&&![...document.querySelectorAll("dialog[open]")].some(d=>d!==display&&d!==full);
  if(wanted===tiltOn){if(large&&wanted)CodeTools.fullTilt(motion.pose);return;}
  tiltOn=wanted;tiltToken++;
  if(!wanted){clearTimeout(stale);clearTimeout(tapTimer);tapTimer=0;motion.stop();drag=null;CodeTools.fullTilt(null);}
  sensorReference=null;sensorRotation=null;
  if(window.PeaNative?.setCardTilt)PeaNative.setCardTilt(wanted,tiltToken);
  else if(wanted)addEventListener("deviceorientation",browserPose);
  if(!wanted)removeEventListener("deviceorientation",browserPose);
  if(wanted)motion.reset();
 }
 function releaseWireframe(destination=scene){
  if(destination!==scene){destination.replaceChildren();return;}
  face=mesh=null;metadata=shine=printed=null;flip=false;sensorReference=null;sensorRotation=null;scene.replaceChildren();syncTilt();clearTimeout(stale);clearTimeout(tapTimer);tapTimer=0;motion.stop();
 }
 window.peaCardTilt=(token,x,y,z,rotation=0)=>{if(tiltOn&&token===tiltToken&&!drag&&!motion.throwing)sensorPose([x,y,z],rotation);};
 window.peaCardTiltUnavailable=token=>{if(tiltOn&&token===tiltToken)addEventListener("deviceorientation",browserPose);};
 reduced.addEventListener("change",()=>{if(reduced.matches){motion.reset();clearTimeout(stale);drag=null;}else sensorReference=null;});
 window.peaCardForeground=()=>{foreground=true;syncTilt();};
 window.peaCardBackground=()=>{foreground=false;syncTilt();};
 const tiltObserver=new MutationObserver(syncTilt);
 // All dialogs participate in admission, but only their own open attribute
 // matters, not every descendant mutation. AppUI can create dialogs dynamically.
 const watchDialog=dialog=>tiltObserver.observe(dialog,{attributes:true,attributeFilter:dialog===full?["open","data-presentation"]:["open"]});
 for(const dialog of document.querySelectorAll("dialog"))watchDialog(dialog);
 tiltObserver.observe($("generate"),{attributes:true,attributeFilter:["hidden"]});
 tiltObserver.observe($("code-preview"),{attributes:true,attributeFilter:["hidden"]});
 const dialogObserver=new MutationObserver(records=>{
  for(const record of records)for(const node of record.addedNodes){
   if(node instanceof Element&&node.matches("dialog")){watchDialog(node);syncTilt();}
  }
  for(const record of records)for(const node of record.removedNodes){
   if(node instanceof Element&&node.matches("dialog"))syncTilt();
  }
 });
 dialogObserver.observe(document.body,{childList:true});

 document.addEventListener("visibilitychange",syncTilt);
 addEventListener("pagehide",()=>{foreground=false;syncTilt();});
 addEventListener("pageshow",()=>{foreground=true;syncTilt();});
 // Direct drag provides a deliberate desktop/browser preview without
 // pretending that a sensor reading exists. A tap still opens flat scanning.
 function bindWireButton(wireButton,destination,action){
 wireButton.addEventListener("keydown",e=>{
  if(scene!==destination||!tiltOn||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
  e.preventDefault();const p=motion.target;
  const x=p[0]+(e.key==="ArrowRight"?.04:e.key==="ArrowLeft"?-.04:0),
   y=p[1]+(e.key==="ArrowUp"?.04:e.key==="ArrowDown"?-.04:0);
  updatePose(normalizedTilt(x,y),true);
 });
 wireButton.addEventListener("pointerdown",e=>{
  if(scene!==destination||!tiltOn||!e.isPrimary||e.button!==0)return;
  clearTimeout(stale);motion.catch();
  ignoreTap=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY,px:e.clientX,py:e.clientY,time:performance.now(),vx:0,vy:0,moved:false};
  wireButton.setPointerCapture(e.pointerId);
 });
 wireButton.addEventListener("pointermove",e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<8)return;
  const now=performance.now(),dt=(now-drag.time)/1000;
  if(dt>0){
   drag.vx=drag.vx*.6+(e.clientX-drag.px)/500/dt*.4;
   drag.vy=drag.vy*.6-(e.clientY-drag.py)/500/dt*.4;
  }
  drag.px=e.clientX;drag.py=e.clientY;drag.time=now;
  if(!drag.moved){clearTimeout(tapTimer);tapTimer=0;}
  drag.moved=true;ignoreTap=true;
  updatePose(normalizedTilt(dx/500,-dy/500),true);
 });
 function endDrag(e){
  if(!drag||drag.id!==e.pointerId)return;
  const previous=drag;drag=null;sensorReference=null;clearTimeout(stale);
  if(previous.moved){
   const thrown=e.type==="pointerup"&&performance.now()-previous.time<120;
   if(reduced.matches)motion.reset();
   else motion.throwFlat(thrown?previous.vx:0,thrown?previous.vy:0,thrown);
  }
 }
 wireButton.addEventListener("pointerup",endDrag);wireButton.addEventListener("pointercancel",endDrag);wireButton.addEventListener("lostpointercapture",endDrag);
 wireButton.onclick=e=>{
  if(ignoreTap&&e.detail){ignoreTap=false;return;}
  // Keyboard activation and explicit Enlarge remain immediate. Resolve real
  // saved-card taps before scanning so a double tap can flip without opening.
  if(destination!==savedScene||!e.detail){action();return;}
  if(tapTimer){clearTimeout(tapTimer);tapTimer=0;flipCard();return;}
  tapTimer=setTimeout(()=>{tapTimer=0;if(display.open&&scene===savedScene)action();},240);
 };
 }
 function flipCard(){
  if(!shown||scene!==savedScene||!face||!printed||!display.open)return;
  flip=!flip;
  if(!metadata){
   metadata=G.node("g",{class:"card-back-metadata"});
   const folder=read().folders.find(f=>f.id===shown.folder);
   const fields=[
    [tr("Format"),CodeTools.formats[shown.format]?.label||shown.format],
    ...(shown.format==="qrcode"?[["ECC",shown.ecc]]:[]),
    [tr("Size"),new TextEncoder().encode(shown.text).byteLength+" B"],
    [tr("Folder"),folder?.name||"/"]
   ];
   for(let i=0;i<fields.length;i++){
    const [label,value]=fields[i],y=-48+i*30;
    const name=G.node("text",{x:-106,y,class:"card-back-label"});
    name.textContent=label;
    const detail=G.node("text",{x:106,y,"text-anchor":"end",class:"card-back-value"});
    detail.textContent=String(value).length>20?String(value).slice(0,19)+"…":value;
    metadata.append(name,detail);
   }
   face.append(metadata);
  }
  printed.style.display=flip?"none":"";
  metadata.style.display=flip?"":"none";
  drawWireframe(motion.pose);
 }
 bindWireButton($("card-wireframe-open"),savedScene,()=>$("card-enlarge").click());
 bindWireButton($("generate-wireframe-open"),generatedScene,()=>$("code-enlarge").click());
 function presentationPose(destination){
  if(scene!==destination||!face)return null;
  const m=face.getScreenCTM();if(!m)return null;
  return {a:m.a,b:m.b,c:m.c,d:m.d,e:m.e,f:m.f,width:2*(W-bevel),height:2*(H-bevel)};
 }
 // The full-screen card uses the same theme control as the app header.
 const cardTheme=$("card-theme"),syncCardTheme=()=>{const source=$("theme");cardTheme.replaceChildren(...[...source.childNodes].map(n=>n.cloneNode(true)));cardTheme.setAttribute("aria-label",source.getAttribute("aria-label")||tr("Theme"));};
 cardTheme.onclick=()=>{$("theme").click();syncCardTheme();};
 addEventListener("pea-appearance",syncCardTheme);document.addEventListener("DOMContentLoaded",syncCardTheme,{once:true});
 AppUI.explain(cardTheme,()=>cardTheme.getAttribute("aria-label")||tr("Theme"),"Change the app theme.");


 const blank=()=>({version:1,folders:[],cards:[]});
 const bytes=value=>new TextEncoder().encode(value).length;
 const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const idOk=x=>typeof x==="string"&&x.length>0&&x.length<=128;
 const nameOk=(x,max)=>typeof x==="string"&&!!x.trim()&&x.length<=max;
 function validate(data){
  if(!record(data)||data.version!==1||!Array.isArray(data.folders)||!Array.isArray(data.cards)||data.folders.length>100||data.cards.length>500)throw Error("Invalid card library.");
  const ids=new Set(),names=new Set(),cards=new Set();
  for(const f of data.folders){
   if(!record(f)||!idOk(f.id)||!nameOk(f.name,80)||ids.has(f.id)||names.has(f.name.toLocaleLowerCase()))throw Error("Invalid card folder.");
   ids.add(f.id);names.add(f.name.toLocaleLowerCase());
  }
  for(const c of data.cards){
   if(!record(c)||!idOk(c.id)||cards.has(c.id)||!nameOk(c.name,100)||typeof c.folder!=="string"||c.folder&&!ids.has(c.folder)||typeof c.text!=="string"||!["L","M","Q","H"].includes(c.ecc))throw Error("Invalid saved card.");
   CodeTools.options(c.format,c.text,c.ecc);cards.add(c.id);
  }
  if(bytes(JSON.stringify(data))>MAX_BYTES)throw Error("Card library is full.");
  return data;
 }
 const read=()=>{
  const raw=localStorage.getItem(KEY);if(raw===null)return blank();
  if(bytes(raw)>MAX_BYTES)throw Error("Card library is full.");
  return validate(JSON.parse(raw));
 };
 function change(fn){const data=read();fn(data);const raw=JSON.stringify(validate(data));localStorage.setItem(KEY,raw);return data;}
 function draft(){return {name:$("card-name").value,folder:$("card-folder").value,format:$("card-format").value,text:$("card-text").value,ecc:$("card-ecc").value};}
 const edited=()=>!!initial&&JSON.stringify(draft())!==JSON.stringify(initial);
 async function closeEditor(){
  if(!editor.open||discarding)return;
  const token=session;
  discarding=true;
  try{
   if(!await AppUI.discard(edited())||token!==session||!editor.open)return;
   session++;editor.dataset.session=String(session);saving=null;$("card-store").disabled=false;editor.close();
  }finally{discarding=false;}
 }
 function report(id,text){$(id).textContent=tr(text);}
 function action(fn,id="cards-status"){try{fn();}catch(e){report(id,e.message||"Unable to access the card library.");}}
 function option(select,value,text){const o=document.createElement("option");o.value=value;o.textContent=text;select.append(o);}
 function folderOptions(select,data,all=false,selected=""){
  select.replaceChildren();if(all)option(select,"*",tr("All folders"));option(select,"",tr("Unfiled"));
  for(const f of [...data.folders].sort((a,b)=>a.name.localeCompare(b.name)))option(select,f.id,f.name);
  select.value=selected;if(select.selectedIndex<0)select.value=all?"*":"";
 }
 const context=$("card-context");
 function optionButton(icon,label,fn){
  const b=document.createElement("button");b.type="button";AppIcons.set(b,icon,label,true);
  b.onclick=()=>{context.close();Promise.resolve().then(fn).catch(e=>report("cards-status",e.message));};return b;
 }
 function showContext(title,buttons){
  $("card-context-title").textContent=title;$("card-context-actions").replaceChildren(...buttons);document.body.append(context);context.showModal();
 }
 AppUI.lightDismiss(context);
 const hold=AppUI.holdAction;
 function folderContext(f){
  showContext(f.name,[optionButton("pen","Rename",()=>nameFolder(f.id)),optionButton("trash-can","Delete",()=>deleteFolder(f.id))]);
 }
 function cardContext(c){
  const payload={title:c.name,text:c.text};
  const canShare=typeof navigator.share==="function"&&(!navigator.canShare||navigator.canShare(payload));
  showContext(c.name,[optionButton("pen","Edit",()=>edit(c)),optionButton("copy","Copy content",()=>copyCard(c,"cards-status")),...(canShare?[optionButton("share-nodes","Share",async()=>{
   try{await navigator.share(payload);}catch(e){if(e.name!=="AbortError")throw e;}
  })]:[]),optionButton("trash-can","Delete",()=>deleteCard(c,"cards-status"))]);
 }
 function rowFor(name,meta,icon,click,options){
  const row=document.createElement("button"),label=document.createElement("span"),title=document.createElement("span");
  row.type="button";row.className="card-row";title.className="app-list-title";title.textContent=name;label.append(title);
  if(meta){const detail=document.createElement("span");detail.className="app-list-meta";detail.textContent=meta;label.append(detail);}
  row.append(AppIcons.svg(icon),label,AppIcons.svg("chevron-right"));row.onclick=click;hold(row,options);return row;
 }
 function remember(){positions.set(folderId,{query:$("card-search").value,expanded:!$("card-search-row").hidden,y:scrollY});}
 function syncSearch(){const open=!$("card-search-row").hidden;$("card-find").setAttribute("aria-expanded",String(open));}
 function selectFolder(id,clear=false){
  opening++;remember();folderId=id;
  if(clear)positions.delete(id);
  const pos=positions.get(id)||{query:"",expanded:false,y:0};
  $("card-search").value=pos.query;$("card-search-row").hidden=!pos.expanded;syncSearch();refresh();scrollTo(0,pos.y);
 }
 function back(){
  opening++;
  if(!$("card-search-row").hidden){$("card-search").value="";$("card-search-row").hidden=true;syncSearch();refresh();return true;}
  if(!folderId)return false;selectFolder("");return true;
 }
 function count(n,unit){const out=$("card-count");out.firstElementChild.textContent=String(n);out.lastElementChild.textContent=tr(unit);}
 function refresh(){
  try{
   const data=read();let folder=data.folders.find(f=>f.id===folderId);
   if(folderId&&!folder){folderId="";$("card-search").value="";$("card-search-row").hidden=true;syncSearch();}
   if(location.hash==="#cards"){
    $("card-up").hidden=!folder;$("card-folder-title").textContent=folder?.name||tr("Cards");
    $("card-folder-title").tabIndex=folder?0:-1;
   }
   $("folder-new").hidden=!!folder;
   const query=$("card-search").value.trim().toLocaleLowerCase(),order=(a,b)=>(sort==="asc"?1:-1)*a.name.localeCompare(b.name,PeaLanguage.locale());
   const cards=data.cards.filter(c=>(folderId?c.folder===folderId:query||!c.folder)&&c.name.toLocaleLowerCase().includes(query)).sort(order);
   const list=$("card-list");list.replaceChildren();
   if(!folderId&&!query)for(const f of [...data.folders].sort(order)){
    const n=data.cards.filter(c=>c.folder===f.id).length;
    const row=rowFor(f.name,n+" "+tr(n===1?"card":"cards"),"folder",()=>selectFolder(f.id),()=>folderContext(f));row.dataset.folder=f.id;row.dataset.id="folder:"+f.id;list.append(row);
   }
   for(const c of cards){
    const meta=tr(CodeTools.formats[c.format]?.label||c.format)+(query&&!folderId&&c.folder?" · "+(data.folders.find(f=>f.id===c.folder)?.name||""):"");
    const row=rowFor(c.name,meta,CodeTools.formats[c.format]?.matrix?"qrcode":"barcode",()=>open(c.id),()=>cardContext(c));row.dataset.card=c.id;row.dataset.id="card:"+c.id;list.append(row);
   }
   count(list.children.length,!folderId&&!query&&data.folders.length?(list.children.length===1?"item":"items"):(cards.length===1?"card":"cards"));
   $("card-sort-asc").setAttribute("aria-pressed",String(sort==="asc"));$("card-sort-desc").setAttribute("aria-pressed",String(sort==="desc"));
   report("cards-status",list.children.length?"":query?"No matching cards.":"No cards.");
  }catch(e){if(location.hash==="#cards"){$("card-folder-title").textContent=tr("Cards");$("card-folder-title").tabIndex=-1;$("card-up").hidden=true;}
   $("card-list").replaceChildren();count("—","cards");report("cards-status",e.message||"Unable to access the card library.");}
 }
 function setSort(value){
  if(sort===value)return;
  try{localStorage.setItem("pea-code-sort",value);sort=value;refresh();}catch(e){report("cards-status",e.message);}
 }
 $("card-sort-asc").onclick=()=>setSort("asc");$("card-sort-desc").onclick=()=>setSort("desc");
 $("card-find").onclick=()=>{const open=$("card-search-row").hidden;$("card-search-row").hidden=!open;if(!open){$("card-search").value="";refresh();}syncSearch();if(open)$("card-search").focus();};
 function edit(prefill={}){
  action(()=>{
   if(editor.open)return;
   const data=read();editing=prefill.id||null;original=editing?data.cards.find(c=>c.id===editing):null;
   if(editing&&!original)throw Error("Card no longer exists.");
   if(original)prefill=original;
   session++;editor.dataset.session=String(session);saving=null;$("card-store").disabled=false;
   $("card-editor-title").textContent=tr(editing?"Edit card":"New card");
   $("card-name").value=prefill.name||"";
   folderOptions($("card-folder"),data,false,prefill.folder??folderId);
   $("card-folder-row").hidden=false;
   $("card-format").value=prefill.format||"code128";CodeTools.syncFormat("card-format");$("card-text").value=prefill.text||"";$("card-ecc").value=prefill.ecc||"M";
   $("card-ecc-row").hidden=$("card-format").value!=="qrcode";
   initial=draft();report("card-edit-status","");document.body.append(editor);editor.showModal();$("card-editor-title").tabIndex=-1;$("card-editor-title").focus({preventScroll:true});
  },location.hash==="#generate"?"code-status":location.hash==="#cards"?"cards-status":"scan-status");
 }
 async function open(id){
  const token=++opening;
  try{
   CodeTools.closeFull();
   if(!window.bwipjs)await CodeTools.ensure("generate");
   if(token!==opening||document.hidden||location.hash!=="#cards")return;
   const card=read().cards.find(c=>c.id===id);if(!card)throw Error("Card no longer exists.");
   const canvas=$("card-preview");CodeTools.generate(canvas,card.format,card.text,card.ecc);
   if(canvas.width*canvas.height>16000000){canvas.width=canvas.height=1;throw Error("Code is too large.");}
   initWireframe(canvas);syncCardTheme();shown=card;$("card-display-title").textContent=card.name;$("card-value").textContent=card.text;report("card-display-status","");document.body.append(display);if(!display.open)display.showModal();$("card-display-title").focus({preventScroll:true});syncTilt();
  }catch(e){if(token===opening)report("cards-status",e.message);}
 }
 for(const [id,spec] of Object.entries(CodeTools.formats))option($("card-format"),id,tr(spec.label));
 $("card-format").onchange=()=>{$("card-ecc-row").hidden=$("card-format").value!=="qrcode";};
 form.onsubmit=async e=>{
  e.preventDefault();if(saving||discarding)return;
  const token=session,submitted=editing,base=original,value=draft(),request={token};
  saving=request;$("card-store").disabled=true;
  try{
   if(!window.bwipjs)await CodeTools.ensure("generate");
   if(saving!==request||session!==token||!editor.open||discarding||document.hidden)return;
   if(JSON.stringify(draft())!==JSON.stringify(value)){report("card-edit-status","Content changed. Save again.");return;}
   const {folder,format,text,ecc}=value,name=value.name.trim();
   if(!nameOk(name,100))throw Error("Enter a card name.");
   const canvas=document.createElement("canvas");
   try{CodeTools.generate(canvas,format,text,ecc);if(!canvas.width||!canvas.height||canvas.width*canvas.height>16000000)throw Error("Code is too large.");}finally{canvas.width=canvas.height=1;}
   change(data=>{
    if(folder&&!data.folders.some(f=>f.id===folder))throw Error("Folder no longer exists.");
    const id=submitted||crypto.randomUUID(),card={id,name,folder,format,text,ecc};
    const i=data.cards.findIndex(c=>c.id===id);
    if(submitted&&i<0)throw Error("Card no longer exists.");
    if(submitted&&JSON.stringify(data.cards[i])!==JSON.stringify(base))throw Error("Card changed in another view. Reopen it before saving.");
    if(i<0){if(data.cards.length>=500)throw Error("Maximum 500 cards.");data.cards.push(card);}else data.cards[i]=card;
   });
   initial=null;editor.close();location.hash="cards";selectFolder(folder,!submitted||folder!==folderId);
  }catch(e){if(session===token&&editor.open)report("card-edit-status",e.message);}finally{if(saving===request){saving=null;$("card-store").disabled=false;}}
 };
 editor.addEventListener("cancel",e=>{e.preventDefault();closeEditor();});
 editor.addEventListener("close",()=>{if(editor.open)return;session++;editor.dataset.session=String(session);saving=null;initial=original=null;editing=null;$("card-store").disabled=false;form.reset();$("card-text").value="";});
 display.addEventListener("close",()=>{if(display.open)return;$("card-display-actions").querySelector("details")?.removeAttribute("open");releaseWireframe(savedScene);CodeTools.closeFull();shown=null;$("card-preview").width=$("card-preview").height=1;$("card-value").textContent="";});
 $("card-new").onclick=()=>edit();
 $("card-cancel").onclick=closeEditor;
 $("card-close").onclick=()=>display.close();
 $("card-change").onclick=()=>{if(shown){const card=shown;display.close();edit(card);}};
 async function copyCard(card,target){if(!card)return;try{await navigator.clipboard.writeText(card.text);report(target,"");}catch{report(target,"Unable to copy.");}}
 async function deleteCard(card,target){
  if(!card||!await AppUI.ask("Delete this card?",null,{title:"Delete card",confirmLabel:"Delete"}))return;
  action(()=>{change(d=>{d.cards=d.cards.filter(c=>c.id!==card.id);});if(shown?.id===card.id)display.close();refresh();},target);
 }
 $("card-copy").onclick=()=>copyCard(shown,"card-display-status");
 $("card-remove").onclick=()=>deleteCard(shown,"card-display-status");
 $("card-enlarge").onclick=()=>{if(shown){CodeTools.enlarge($("card-preview"),shown.format,true,presentationPose(savedScene));syncTilt();}};
 $("card-preview").addEventListener("click",()=>$("card-enlarge").click());
 // Infrequent actions stay in the shared contextual menu.
 const flipAction=document.createElement("button");flipAction.type="button";AppIcons.set(flipAction,"rotate-right","Flip card",true);
 flipAction.onclick=()=>{flipAction.closest("details")?.removeAttribute("open");flipCard();};
 $("card-display-actions").append(AppUI.menu("Card options",[flipAction,$("card-change"),$("card-copy"),$("card-remove")]));
 $("card-context-close").onclick=()=>context.close();
 context.addEventListener("close",()=>{if(!context.open){$("card-context-actions").replaceChildren();$("card-context-title").textContent="";}});
 $("card-up").onclick=()=>selectFolder("");
 hold($("card-folder-title"),()=>{if(location.hash!=="#cards"||!folderId)return;action(()=>{const f=read().folders.find(f=>f.id===folderId);if(f)folderContext(f);});});
 $("card-folder-title").tabIndex=-1;
 async function nameFolder(id){
  let input;try{const old=read().folders.find(f=>f.id===id);input=await AppUI.ask("Folder name",old?.name||"",{title:old?"Rename folder":"New folder",maxLength:80,confirmLabel:"Save"});}catch(e){report("cards-status",e.message);return;}
  action(()=>{
   if(input===null)return;const name=input.trim();
   if(!name||name.length>80)throw Error("Enter a folder name up to 80 characters.");
   const key=id||crypto.randomUUID();
   change(d=>{
    if(d.folders.some(f=>f.id!==key&&f.name.toLocaleLowerCase()===name.toLocaleLowerCase()))throw Error("Folder already exists.");
    if(id){const f=d.folders.find(f=>f.id===id);if(!f)throw Error("Folder no longer exists.");f.name=name;}
    else{if(d.folders.length>=100)throw Error("Maximum 100 folders.");d.folders.push({id:key,name});}
   });
   selectFolder(key);
  });
 }
 $("folder-new").onclick=()=>nameFolder(null);
 async function deleteFolder(id){
  if(!id||!await AppUI.ask("Its cards will move to Unfiled.",null,{title:"Delete folder",confirmLabel:"Delete"}))return;
  action(()=>{change(d=>{d.folders=d.folders.filter(f=>f.id!==id);for(const c of d.cards)if(c.folder===id)c.folder="";});if(folderId===id)selectFolder("");else refresh();});
 }
 $("card-search").oninput=()=>{refresh();remember();};
 window.addEventListener("storage",e=>{if(e.key===KEY&&location.hash==="#cards")refresh();});
 window.addEventListener("hashchange",()=>{opening++;if(location.hash!=="#cards"&&display.open)display.close();syncTilt();});
 window.addEventListener("beforeunload",e=>{if(editor.open&&edited()){e.preventDefault();e.returnValue="";}});
 window.addEventListener("pagehide",()=>{opening++;saving=null;session++;editor.dataset.session=String(session);$("card-store").disabled=false;if(display.open)display.close();});
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&display.open){CodeTools.closeFull();display.close();}});
 async function exportLibrary(){
  try{
   const data=read(),blob=new Blob([JSON.stringify({format:BACKUP,version:1,library:data})],{type:"application/json"});
   await AppUI.download(blob,"mnml-cards.json");
  }catch(e){report("cards-status",e.message);}
 }
 async function restoreLibrary(file){
  if(!file||importing)return;importing=true;
  try{
   if(file.size>MAX_BYTES+1024)throw Error("Card backup is too large.");
   const old=localStorage.getItem(KEY),backup=JSON.parse(await file.text());
   if(!record(backup)||backup.format!==BACKUP||backup.version!==1)throw Error("Invalid card backup.");
   const data=validate(backup.library);
   // Verify encodability as well as schema and references before replacing.
   if(data.cards.length){
    await CodeTools.ensure("generate");const canvas=document.createElement("canvas");
    try{for(const [i,c] of data.cards.entries()){
     CodeTools.generate(canvas,c.format,c.text,c.ecc);
     if(!canvas.width||!canvas.height||canvas.width*canvas.height>16000000)throw Error("Code is too large.");
     canvas.width=canvas.height=1;
     if(i%8===7)await new Promise(r=>setTimeout(r,0));
    }}finally{canvas.width=canvas.height=1;}
   }
   if(location.hash!=="#cards"||editor.open||document.hidden)return;
   if(!await AppUI.ask(tr("Replace all saved cards and folders with this backup?")+" "+data.cards.length+" "+tr(data.cards.length===1?"card":"cards")+", "+data.folders.length+" "+tr(data.folders.length===1?"folder":"folders")+".",null,{title:"Restore cards",confirmLabel:"Restore"}))return;
   if(location.hash!=="#cards"||editor.open||document.hidden||localStorage.getItem(KEY)!==old)throw Error("Card library changed. Retry restore.");
   localStorage.setItem(KEY,JSON.stringify(data));positions.clear();folderId="";$("card-search").value="";$("card-search-row").hidden=true;syncSearch();refresh();scrollTo(0,0);
  }catch(e){report("cards-status",e.message||"Invalid card backup.");}finally{importing=false;}
 }
 $("card-data").onclick=async()=>{
  const choice=await AppUI.choose(tr("Card library data"),[{value:"export",label:tr("Export cards")},{value:"restore",label:tr("Restore cards")}]);
  if(choice==="export")await exportLibrary();
  if(choice==="restore")$("card-import-file").click();
 };
 $("card-import-file").onchange=async e=>{const file=e.target.files[0];e.target.value="";await restoreLibrary(file);};
 const help={
  "card-up":["All folders","Return to the card collection."],
  "card-data":["Card library data","Export or explicitly replace the saved card library using a JSON backup."],
  "card-sort-asc":["Name ascending","Sort by name from A to Z."],
  "card-sort-desc":["Name descending","Sort by name from Z to A."],
  "card-find":["Search cards","Search the current folder, or all cards from the root. Tap again to clear and close."],
  "card-new":["New card","Create a card in the current folder."],
  "folder-new":["New folder","Create a folder for saved cards."],
  "card-store":["Save card","Validate and store the edited card."],
  "card-cancel":["Cancel","Close the card editor without saving."],
  "card-enlarge":["Enlarge card","Present the whole card flat, with quarter-turn rotation."],
  "card-close":["Close card","Return to the card list."],
  "card-context-close":["Close options","Close the contextual actions."],
 };
 for(const [id,[title,body]] of Object.entries(help))AppUI.explain($(id),title,body);
 refresh();
 return {edit,refresh,back,showGenerated:canvas=>initWireframe(canvas,generatedScene),releaseGenerated:()=>releaseWireframe(generatedScene),generatedPose:()=>presentationPose(generatedScene),syncTilt};
})();
