"use strict";
/** Bind local waypoint browsing, picking and foreground acquisition. */
const PointLibrary=(()=>{
 const t=s=>typeof tr==="function"?tr(s):s,el=AppUI.element;
 const MAX_ACCURACY=10,MAX_AGE=3000,finite=Number.isFinite,validFix=f=>f?.state==="Fix"&&finite(f.ageMs)&&f.ageMs>=0&&f.ageMs<=MAX_AGE&&finite(f.latitude)&&finite(f.longitude)&&finite(f.accuracy)&&f.accuracy>0&&finite(f.captured);
 const format=(v,d=0)=>AppUI.formatNumber(v,d);
 const display=p=>p.name||t("Unnamed point");
 let data={points:[],folders:[]},token=0,session=null,dialog=null,view=null,folder="",generation=0;
 async function api(op,body={}){
  try{return await AppUI.request("Planner",""+op,body,{timeout:15000,error:"Point unavailable"});}
  catch(e){throw Error(t(e.message),{cause:e});}
 }
 async function refresh(){data=await api("points_list");return data;}
 const norm=v=>{if(!v||!v.every(finite))return null;const n=Math.hypot(...v);return n>1e-8?v.map(x=>x/n):null;};
 const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const signed=a=>((a+180)%360+360)%360-180;
 function walkingInstruction(angle){
  const a=signed(angle),degrees=Math.round(Math.abs(a));
  if(degrees<=12)return t("Walk straight");
  if(degrees>=168)return t("Turn around");
  return t(a>0?"Turn right":"Turn left")+" "+degrees+"°";
 }
 // Use the yaw of the closest horizontal screen frame, rather than
 // projecting only its top edge (which disappears when held upright).
 // This combines the top and right axes, and works through pitch/roll and
 // Android portrait/landscape rotation. A fully inverted screen is singular.
 function horizontalHeading(top,right){
  const e=top[0]-right[1],n=top[1]+right[0];
  return Math.hypot(e,n)>.12?(Math.atan2(e,n)*180/Math.PI+360)%360:null;
 }
 function heading(list,rotation){
  const top=[[0,1,0],[-1,0,0],[0,-1,0],[1,0,0]][rotation]||[0,1,0],right=[top[1],-top[0],0];
  const get=k=>list.find(s=>s.type==="android.sensor."+k&&s.state==="Reading"&&finite(s.ageMs)&&s.ageMs>=0&&s.ageMs<2000&&s.values?.length>=3&&s.values.slice(0,3).every(finite));
  const accurate=s=>s&&finite(s.accuracy)&&s.accuracy>=2;
  for(const key of ["rotation_vector","geomagnetic_rotation_vector"]){
   const q=get(key);
   if(!accurate(q)||finite(q.values[4])&&(q.values[4]<0||q.values[4]>Math.PI/6))continue;
   const v=q.values.slice(0,3),u=norm([...v,finite(q.values[3])?q.values[3]:Math.sqrt(Math.max(0,1-dot(v,v)))]);
   if(!u)continue;
   const a=u.slice(0,3),rotate=axis=>{const b=cross(a,axis).map(x=>2*x),c=cross(a,b);return axis.map((x,i)=>x+u[3]*b[i]+c[i]);};
   const h=horizontalHeading(rotate(top),rotate(right));if(finite(h))return h;
  }
  const gravity=get("gravity")||get("accelerometer"),raw=gravity?.values.slice(0,3),g=norm(raw),m=get("magnetic_field");
  if(!g||Math.abs(Math.hypot(...raw)-9.80665)>1.5||!accurate(m))return null;
  const east=cross(m.values.slice(0,3),g),e=norm(east);if(!e||Math.hypot(...east)<1)return null;
  const n=cross(g,e),project=v=>[dot(e,v),dot(n,v)];
  return horizontalHeading(project(top),project(right));
 }
 const svgNode=(tag,attrs={},text)=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;};
 function compass(){
  const stage=el("div",undefined,"point-compass"),svg=svgNode("svg",{viewBox:"0 0 240 240",role:"img","aria-label":t("Compass")});
  const dial=svgNode("g",{class:"point-dial",visibility:"hidden"}),italian=document.documentElement.lang==="it";
  for(const [i,label] of (italian?["N","NE","E","SE","S","SO","O","NO"]:["N","NE","E","SE","S","SW","W","NW"]).entries()){
   const a=i*Math.PI/4;dial.append(svgNode("text",{x:120+78*Math.sin(a),y:120-78*Math.cos(a),"text-anchor":"middle","dominant-baseline":"central",class:i===0?"point-north":"point-cardinal"},label));
  }
  dial.append(svgNode("path",{d:"M113 28 L120 18 L127 28 Z",class:"point-north-marker"}));
  const index=svgNode("path",{d:"M113 5 L120 16 L127 5 Z",class:"point-index"});
  const arrowPlane=el("div",undefined,"point-arrow-plane"),arrow=el("div",undefined,"point-arrow");arrow.hidden=true;
  const needle=svgNode("svg",{viewBox:"0 0 240 240","aria-hidden":"true"});
  needle.append(svgNode("path",{d:"M120 59 L150 117 L131 109 L131 176 L109 176 L109 109 L90 117 Z",fill:"currentColor",stroke:"currentColor","stroke-width":1.5,"stroke-linejoin":"round"}));arrow.append(needle);arrowPlane.append(arrow);
  let pose="";
  function project(g){
   const cam=InstrumentGeometry.camera(g),key=cam.matrix.join(",");if(key===pose)return;pose=key;
   const nodes=InstrumentGeometry.ring(cam,120,120,108,11,101,72),face=nodes.at(-1),content=svgNode("g",{transform:"translate(-120 -120)"});
   content.append(dial,index);face.append(content);svg.replaceChildren(...nodes);
   arrowPlane.style.transform="matrix("+[...cam.matrix,0,0].join(",")+")";
  }
  project(null);
  const reference=el("div",undefined,"point-reference");stage.append(svg,arrowPlane);return {stage,dial,arrow,reference,svg,project};
 }
 function captureVisual(){
  const stage=el("div",undefined,"point-compass point-accuracy-stage"),svg=svgNode("svg",{viewBox:"0 0 240 240",role:"img","aria-label":t("Estimated accuracy")}),arrow=el("div");
  let accuracy=null,key="",limit=10;
  const draw=()=>{const next=String(accuracy)+"|"+limit;if(next===key)return;key=next;svg.replaceChildren(...InstrumentGeometry.accuracyField(120,113,95,accuracy,n=>format(n)+" m",limit));};
  stage.append(svg);draw();
  return {stage,svg,arrow,project(){},showAccuracy(a){accuracy=finite(a)?a:null;limit=InstrumentGeometry.accuracyScale(accuracy,limit);draw();}};
 }
 function capturePosition(s){return s.precision?InstrumentGeometry.stationaryFix(s.fix):s.fix;}
 function hideDirection(s){
  s.showAccuracy?.(null);s.arrow.hidden=true;if(s.instruction)s.instruction.textContent="";if(s.stage)s.stage.classList.remove("point-aligned");if(s.dial)s.dial.setAttribute("visibility","hidden");
  if(s.reference)s.reference.textContent="";
  s.angle=null;s.dialAngle=null;
 }
 function showCompass(s,fix){
  if(!s.dial)return;
  const reliable=finite(s.heading)&&performance.now()-s.headingAt<2000;
  if(!reliable){hideDirection(s);return;}
  const isTrue=fix&&finite(fix.declination),h=s.heading+(isTrue?fix.declination:0);
  const a=signed(-h);s.dialAngle=s.dialAngle===null?a:s.dialAngle+signed(a-s.dialAngle);
  s.dial.setAttribute("visibility","visible");s.dial.style.transform="rotate("+s.dialAngle+"deg)";
  s.reference.textContent=t(isTrue?"True north":"Magnetic north");
 }
 function stop(message="Stopped · resume to measure"){
  token++;if(session){session.running=false;session.fix=null;session.heading=null;hideDirection(session);session.status.textContent=t(message);session.start.hidden=false;session.pause.hidden=true;if(session.save)session.save.disabled=true;clearInterval(session.timer);session.timer=0;}
  window.PeaNative?.setPointSession?.("",token,0,0);
 }
 function cleanup(){if(session)stop();session=null;}
 // A real page-like view, not a dialog. Keep the Notes editor DOM and
 // scroll state intact when opening a linked point.
 function closeView(){
  if(!view)return false;view.resize?.disconnect();
  const v=view;view=null;cleanup();v.node.remove();
  for(const [node,hidden] of v.previous)node.hidden=hidden;
  document.body.classList.remove("point-view-open");
  window.peaAppBack=v.back;window.scrollTo(0,v.scroll);
  v.focus?.focus?.({preventScroll:true});return true;
 }
 function openView(title){
  if(view)closeView();if(dialog?.open){const old=dialog;dialog=null;old.close();}cleanup();
  const previous=[...document.body.children].filter(n=>!["SCRIPT","STYLE","LINK","DIALOG"].includes(n.tagName)).map(n=>[n,n.hidden]);
  const scroll=window.scrollY,focus=document.activeElement,back=window.peaAppBack;
  const node=el("section",undefined,"point-view"),head=el("div",undefined,"point-view-head section-title");
  const backButton=button("Back",closeView,"arrow-left");AppIcons.set(backButton,"arrow-left","Back");
  const h=el("h2",title);h.setAttribute("data-no-translate","");head.append(backButton,h);if(typeof ViewSettings!=="undefined"&&document.getElementById("view-settings-screen"))head.append(ViewSettings.entry());node.append(head);
  for(const [n] of previous)n.hidden=true;
  document.body.append(node);document.body.classList.add("point-view-open");
  view={node,previous,scroll,focus,back};window.peaAppBack=closeView;window.scrollTo(0,0);
  backButton.focus({preventScroll:true});return {node,head};
 }
 function modal(title){
  if(view)closeView();if(dialog?.open){const old=dialog;dialog=null;old.close();}cleanup();
  const d=el("dialog");d.className="point-dialog";d.setAttribute("aria-label",t(title));
  const head=el("div",undefined,"app-dialog-head");head.append(el("h2",t(title)));
  const close=el("button");close.type="button";AppIcons.set(close,"xmark","Close");close.onclick=()=>d.close();head.append(close);d.append(head);
  document.body.append(d);dialog=d;d.addEventListener("close",()=>{if(dialog===d){cleanup();dialog=null;}d.remove();},{once:true});d.showModal();return d;
 }
 function button(label,fn,icon="check"){const b=el("button");b.type="button";AppIcons.set(b,icon,label);b.onclick=fn;return b;}
 function namedButton(label,fn,icon){const b=el("button");b.type="button";const text=el("span",label);text.setAttribute("data-no-translate","");const glyph=AppIcons.svg(icon);glyph.classList.add("list-identity");b.append(glyph,text);b.onclick=fn;return b;}
 function folderSelect(value){
  const select=el("select");select.setAttribute("aria-label",t("Folder"));const none=el("option",t("Unfiled"));none.value="";select.append(none);
  for(const f of data.folders){const o=el("option",f.name);o.value=f.id;select.append(o);}select.value=value||"";return select;
 }
 function start(s){
  if(s!==session||s.running||document.hidden)return;
  if(typeof NotesAudio!=="undefined"&&NotesAudio.busy()){s.status.textContent=t("Stop recording first");return;}
  if(!window.PeaNative?.setPointSession){s.status.textContent=t("Android location unavailable");return;}
  if(!window.PeaNative.pointsAllowed?.()){s.status.textContent=t("Precise location permission required");if(!s.requested){s.requested=true;window.PeaNative.requestPointsPermission?.();}return;}
  s.running=true;s.start.hidden=true;s.pause.hidden=false;s.result.textContent="—";s.fix=null;s.heading=null;hideDirection(s);s.status.textContent=t("Finding position");s.accuracy.textContent="";s.started=performance.now();
  window.PeaNative.setPointSession(s.kind,++token,s.point?.latitude||0,s.point?.longitude||0);
  s.timer=setInterval(()=>{if(s.running&&view)renderSession(s);},500);
 }
 function renderSession(s){
  const now=performance.now(),f=s.fix,valid=f&&now-s.received+f.ageMs<=MAX_AGE;
  if(s.kind==="guide")showCompass(s,valid?f:null);
  if(!valid){
   s.showAccuracy?.(null);s.arrow.hidden=true;if(s.instruction)s.instruction.textContent="";s.stage?.classList.remove("point-aligned");s.result.textContent="—";s.accuracy.textContent="";
   if(s.save)s.save.disabled=true;
   s.status.textContent=t(now-s.started>12000?"Move into open sky":"Finding position");return;
  }
  const precise=f.accuracy<=MAX_ACCURACY;
  s.accuracy.textContent=t("Estimated accuracy")+": ±"+format(f.accuracy,1)+" m";
  if(s.kind==="save"){
   const p=capturePosition(s),ready=!!p&&p.accuracy<=MAX_ACCURACY;
   s.result.textContent="±"+format(p?.accuracy??f.accuracy,1)+" m";s.accuracy.textContent="";
   s.showAccuracy?.(p?.accuracy??f.accuracy);
   s.status.textContent=s.precision&&!p?t("Hold still for precision")+" · "+format(Math.min(60,f.precisionSeconds||0))+" s":t(ready?"Ready to save":"Improving accuracy");
   s.save.disabled=!ready;return;
  }
  if(!precise||!finite(f.distance)||f.distance<0){s.arrow.hidden=true;if(s.instruction)s.instruction.textContent="";s.stage?.classList.remove("point-aligned");s.result.textContent="—";s.status.textContent=t("Improving accuracy");return;}
  const uncertainty=Math.hypot(f.accuracy,s.point.accuracy),nearby=f.distance<=Math.max(3,uncertainty);
  s.result.textContent=nearby?t("Nearby"):f.distance>=1000?format(f.distance/1000,2)+" km":format(f.distance)+" m";
  s.accuracy.textContent=t("Combined estimated uncertainty")+": ±"+format(uncertainty,1)+" m";
  const bearingUncertainty=Math.asin(Math.min(1,uncertainty/Math.max(.001,f.distance)))*180/Math.PI;
  if(!nearby)s.accuracy.textContent+=" · "+t("Bearing uncertainty")+": ±"+format(bearingUncertainty)+"°";
  const reliable=finite(s.heading)&&now-s.headingAt<2000&&finite(f.bearingTrue)&&finite(f.declination)&&bearingUncertainty<=30;
  s.arrow.hidden=nearby||!reliable;
  if(!s.arrow.hidden){
   const a=signed(f.bearingTrue-s.heading-f.declination);s.angle=s.angle===null?a:s.angle+signed(a-s.angle);s.arrow.style.transform="rotate("+s.angle+"deg)";
   s.instruction.textContent=walkingInstruction(a);s.stage.classList.toggle("point-aligned",Math.abs(a)<=12);
   s.svg.setAttribute("aria-label",s.instruction.textContent);
  }else{
   s.instruction.textContent=nearby?t("Look around here"):t(bearingUncertainty>30?"Position uncertainty too high":"Heading unavailable · turn phone gently");
   s.stage.classList.remove("point-aligned");s.svg.setAttribute("aria-label",t("Compass"));
  }
  s.status.textContent=s.point.accuracy>MAX_ACCURACY?t("Saved point accuracy is low"):"";
 }
 window.peaPointFix=(id,fix)=>{const s=session;if(!s?.running||!view||id!==token||document.hidden||!fix)return;
  if(!validFix(fix)){
   s.showAccuracy?.(null);s.fix=null;s.result.textContent="—";s.arrow.hidden=true;showCompass(s,null);if(s.save)s.save.disabled=true;
   if(["Permission required","GPS unavailable","Enable device location"].includes(fix.state)){stop(fix.state);return;}
   renderSession(s);return;
  }
  s.fix=fix;s.received=performance.now();renderSession(s);
 };
 window.peaPointHeading=(id,list,rotation)=>{const s=session;if(!s?.running||!view||id!==token||document.hidden||!Array.isArray(list))return;s.project?.(InstrumentGeometry.gravity(list,rotation));if(s.kind==="guide"){s.heading=heading(list,rotation);s.headingAt=performance.now();renderSession(s);}};
 window.peaPointBackground=()=>{if(session)stop();};
 window.peaPointPermission=()=>{if(session){session.requested=false;session.status.textContent=t(window.PeaNative?.pointsAllowed?.()?"Tap Start to measure":"Precise location permission required");}};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&session)stop();});window.addEventListener("pagehide",()=>{if(session)stop();});
 function measure(kind,p=null){
  const title=p?display(p):t("Save here"),{node:d,head}=openView(title),result=el("div","—","point-result"),visual=kind==="guide"?compass():captureVisual();
  const status=el("p",t("Tap Start to measure"),"point-status"),accuracy=el("p",undefined,"point-accuracy"),instruction=el("div",undefined,"point-instruction");
  status.setAttribute("role","status");
  const s={kind,point:p,precision:kind==="save",running:false,fix:null,heading:null,angle:null,dialAngle:null,result,...visual,status,accuracy,instruction,timer:0};session=s;
  s.start=button("Start",()=>start(s),"play");s.pause=button("Pause",()=>stop(),"pause");s.pause.hidden=true;
  AppIcons.set(s.start,"play","Start");AppIcons.set(s.pause,"pause","Pause");
  const commands=el("div",undefined,"point-view-commands");commands.append(s.start,s.pause);
  AppUI.explain(s.start,"Start","Begin the configured measurement.");AppUI.explain(s.pause,"Pause","Pause location and direction updates.");
  const content=el("div",undefined,"point-view-content"),reading=el("div",undefined,"point-reading");
  if(kind==="guide"){
   content.append(visual.stage);
   const details=el("details",undefined,"point-guide-details"),summary=el("summary",t("Details"));details.append(summary,accuracy,visual.reference,el("p",t("Hold the phone in front of you, top edge away when flat or screen facing you when upright. Turn your body until the arrow points up. Walk straight along a safe path."),"point-walk-hint"));
   reading.append(instruction,result,status);
   const footer=el("div",undefined,"point-view-footer");footer.append(commands,reading,details);d.append(content,footer);
   const resize=new ResizeObserver(()=>{const b=content.getBoundingClientRect();visual.stage.style.setProperty("--point-stage-size",Math.max(1,Math.min(b.width,b.height))+"px");});resize.observe(content);view.resize=resize;
  }else{
   content.append(visual.stage);reading.append(result,accuracy,status);
   const footer=el("div",undefined,"point-view-footer point-capture-footer");
   const {row:quality,input}=AppUI.switchField("Precision",{checked:s.precision});
   input.onchange=()=>{s.precision=input.checked;renderSession(s);};
   s.precisionControl=quality;commands.append(quality);
   AppUI.explain(input,"Precision","Hold the phone still for at least 15 seconds. Turn off Precision to capture a live fix instead.");
   footer.append(commands,reading);d.append(content,footer);
   const resize=new ResizeObserver(()=>{const b=content.getBoundingClientRect();visual.stage.style.setProperty("--point-stage-size",Math.max(1,Math.min(b.width,b.height))+"px");});resize.observe(content);view.resize=resize;
  }
  if(kind==="save"){
   const input=el("input");input.maxLength=240;input.placeholder=t("Name (optional)");input.setAttribute("aria-label",t("Name (optional)"));const select=folderSelect(folder),form=el("div",undefined,"point-save-form");
   s.save=button("Save",async()=>{if(!s.running||!view||!validFix(s.fix)||performance.now()-s.received+s.fix.ageMs>MAX_AGE)return;
    const f=capturePosition(s);if(!f||f.accuracy>MAX_ACCURACY)return;const owner=view;stop();s.save.disabled=true;s.start.disabled=true;try{await api("point_create",{name:input.value,folder:select.value,latitude:f.latitude,longitude:f.longitude,accuracy:f.accuracy,captured:f.captured});if(view===owner)closeView();await render();}catch(e){status.textContent=e.message;}finally{s.start.disabled=false;}});
   s.save.disabled=true;form.append(input,select,s.save);d.querySelector(".point-capture-footer").append(form);
  }
  start(s);
 }
 /** Read only the selected destination, including precise coordinates, when starting guidance. */
 async function guide(id){
  try{const p=await api("point_get",{id});if(!p)throw Error(t("Point unavailable"));measure("guide",p);}
  catch(e){await AppUI.ask(e.message);}
 }
 async function choose(callback){
  try{await refresh();const d=modal("Link point");if(!data.points.length)d.append(el("p",t("No points")));
   for(const p of data.points){const f=data.folders.find(f=>f.id===p.folder),b=namedButton(display(p)+(f?" · "+f.name:""),()=>{d.close();callback(p.id);},"location-dot");d.append(b);}
  }catch(e){await AppUI.ask(e.message);}
 }
 async function label(id,node){try{const p=await api("point_get",{id});if(node.isConnected){const text=el("span",p?display(p):t("Point unavailable"));text.setAttribute("data-no-translate","");node.replaceChildren(AppIcons.svg("location-dot"),text);node.disabled=!p;}}catch{if(node.isConnected)node.textContent=t("Point unavailable");}}
 async function edit(p){
  const d=modal("Edit point"),input=el("input");input.value=p.name;input.maxLength=240;input.setAttribute("aria-label",t("Name"));const select=folderSelect(p.folder);
  d.append(input,select,button("Save",async()=>{try{await api("point_update",{id:p.id,name:input.value,folder:select.value});d.close();await render();}catch(e){await AppUI.ask(e.message);}}),button("Delete",async()=>{if(await AppUI.ask("Delete this point?")){await api("point_delete",{id:p.id});d.close();await render();}},"trash-can"));
 }
 /** Populate the active folder and discard late responses from earlier navigation. */
 async function render(){
  const root=document.getElementById("point-list");if(!root)return;
  const serial=++generation;
  try{const result=await api("points_list",{folder});if(serial!==generation)return;
   data=result;
   if(folder&&!data.folders.some(f=>f.id===folder)){folder="";return render();}
   root.replaceChildren();const bar=document.getElementById("point-folder");bar.textContent=folder?data.folders.find(f=>f.id===folder).name:t("Points");
   document.getElementById("point-new-folder").hidden=!!folder;
   if(!folder)for(const f of data.folders){const row=el("div",undefined,"point-row"),open=namedButton(f.name,()=>{folder=f.id;render();},"folder"),menu=button("Edit folder",/** Label the editable name for assistive technology. */ async()=>{const d=modal("Edit folder");const input=el("input");input.value=f.name;input.maxLength=240;input.setAttribute("aria-label",t("Folder name"));d.append(input,button("Save",async()=>{try{await api("point_folder_rename",{id:f.id,name:input.value});d.close();await render();}catch(e){await AppUI.ask(e.message);}}),button("Delete folder",async()=>{if(await AppUI.ask("Delete folder? Points become unfiled.")){await api("point_folder_delete",{id:f.id});d.close();await render();}},"trash-can"));},"ellipsis");row.append(open,menu);root.append(row);}
   for(const p of data.points.filter(p=>(p.folder||"")===folder)){const row=el("div",undefined,"point-row"),open=namedButton(display(p),()=>guide(p.id),"location-dot"),meta=el("small","±"+format(p.accuracy,1)+" m");open.append(meta);row.append(open,button("Edit point",()=>edit(p),"ellipsis"));root.append(row);}
   const n=root.childElementCount;document.getElementById("point-count").textContent=n+" "+t(folder?(n===1?"point":"points"):(n===1?"item":"items"));
   if(!n)root.append(el("p",t("No points"),"point-status"));
  }catch(e){if(serial!==generation)return;root.textContent=e.message;document.getElementById("point-count").textContent="—";}
 }
 if(document.getElementById("point-list")){
  for(const a of document.querySelectorAll(".point-navigation [data-route]")){a.onclick=()=>{cleanup();location.replace(a.dataset.route);};AppUI.explain(a,()=>a.textContent,"Open this navigation tool.");}
  document.getElementById("point-save").onclick=()=>measure("save");
  document.getElementById("point-back").onclick=()=>{if(folder){folder="";render();}else location.replace("/tools/");};
  document.getElementById("point-new-folder").onclick=async()=>{const name=await AppUI.ask("Folder name","",{title:"New folder"});if(name?.trim())try{await api("point_folder_create",{name});await render();}catch(e){await AppUI.ask(e.message);}};
  for(const [id,title,body] of [["point-back","Back","Return to the preceding view."],["point-new-folder","New folder","Create a folder for saved points."],["point-save","Save here","Measure the current location and explicitly save a point."]])AppUI.explain(document.getElementById(id),title,body);
  window.peaAppBack=()=>{document.getElementById("point-back").click();return true;};
  ViewSettings.register(()=>({title:view?.node.querySelector(".point-view-head h2")?.textContent||t("Points"),
   before:()=>{if(session?.running)stop();},
   rows:()=>session&&session.kind!=="guide"&&typeof session.precision==="boolean"?[
    ViewSettings.group("",[ViewSettings.host(session.precisionControl)])
   ]:[]
  }));
  render();
 }
 return {choose,guide,label,heading,signed,walkingInstruction};
})();
