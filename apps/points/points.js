"use strict";
const PointLibrary=(()=>{
 const t=s=>typeof tr==="function"?tr(s):s,el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const finite=Number.isFinite,validFix=f=>f?.state==="Fix"&&finite(f.ageMs)&&f.ageMs<=5000&&finite(f.latitude)&&finite(f.longitude)&&finite(f.accuracy)&&f.accuracy>=0&&finite(f.captured);
 const format=(v,d=0)=>new Intl.NumberFormat(document.documentElement.lang==="it"?"it-IT":"en",{maximumFractionDigits:d,useGrouping:false}).format(v);
 const display=p=>p.name||t("Unnamed point");
 let data={points:[],folders:[]},token=0,session=null,dialog=null,folder="",generation=0;
 async function api(op,body={}){
  const r=await fetch("/api/notes/"+op,{method:"POST",headers:{"X-Local-Notes":"1","Content-Type":"application/json"},body:JSON.stringify(body)});
  const d=await r.json();if(!r.ok)throw Error(t(d.error||"Point unavailable"));return d;
 }
 async function refresh(){data=await api("points_list");return data;}
 const norm=v=>{if(!v||!v.every(finite))return null;const n=Math.hypot(...v);return n>1e-8?v.map(x=>x/n):null;};
 const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const signed=a=>((a+180)%360+360)%360-180;
 function heading(list,rotation){
  const top=[[0,1,0],[-1,0,0],[0,-1,0],[1,0,0]][rotation]||[0,1,0];
  const get=k=>list.find(s=>s.type==="android.sensor."+k&&s.state==="Reading"&&s.ageMs>=0&&s.ageMs<2000&&s.values?.length>=3&&s.values.slice(0,3).every(finite));
  const q=get("rotation_vector")||get("geomagnetic_rotation_vector");
  if(q){
   if(q.accuracy<2||!finite(q.accuracy)||finite(q.values[4])&&(q.values[4]<0||q.values[4]>Math.PI/6))return null;
   const v=q.values.slice(0,3),u=norm([...v,finite(q.values[3])?q.values[3]:Math.sqrt(Math.max(0,1-dot(v,v)))]);
   if(!u)return null;const a=u.slice(0,3),b=cross(a,top).map(x=>2*x),c=cross(a,b),world=top.map((x,i)=>x+u[3]*b[i]+c[i]);
   return Math.hypot(world[0],world[1])>=.15?(Math.atan2(world[0],world[1])*180/Math.PI+360)%360:null;
  }
  const g=norm((get("gravity")||get("accelerometer"))?.values.slice(0,3)),m=get("magnetic_field");
  if(!g||!m||m.accuracy<2||!finite(m.accuracy))return null;
  const east=cross(m.values.slice(0,3),g),e=norm(east);if(!e||Math.hypot(...east)<1)return null;const n=cross(g,e),x=dot(e,top),y=dot(n,top);
  return Math.hypot(x,y)>=.15?(Math.atan2(x,y)*180/Math.PI+360)%360:null;
 }
 function stop(message="Stopped · resume to measure"){
  token++;if(session){session.running=false;session.fix=null;session.heading=null;session.arrow.hidden=true;session.status.textContent=t(message);session.start.hidden=false;if(session.save)session.save.disabled=true;clearInterval(session.timer);session.timer=0;}
  window.PeaNative?.setPointSession?.("",token,0,0);
 }
 function cleanup(){if(session)stop();session=null;}
 function modal(title){
  if(dialog?.open)dialog.close();cleanup();
  const d=el("dialog");d.className="point-dialog";d.setAttribute("aria-label",t(title));
  const head=el("div",undefined,"app-dialog-head");head.append(el("h2",t(title)));
  const close=el("button");close.type="button";AppIcons.set(close,"xmark","Close");close.onclick=()=>d.close();head.append(close);d.append(head);
  document.body.append(d);dialog=d;d.addEventListener("close",()=>{if(dialog===d){cleanup();dialog=null;}d.remove();},{once:true});d.showModal();return d;
 }
 function button(label,fn,icon="check"){const b=el("button");b.type="button";AppIcons.set(b,icon,label,true);b.onclick=fn;return b;}
 function namedButton(label,fn,icon){const b=el("button");b.type="button";const text=el("span",label);text.setAttribute("data-no-translate","");b.append(AppIcons.svg(icon),text);b.onclick=fn;return b;}
 function folderSelect(value){
  const select=el("select");select.setAttribute("aria-label",t("Folder"));const none=el("option",t("Unfiled"));none.value="";select.append(none);
  for(const f of data.folders){const o=el("option",f.name);o.value=f.id;select.append(o);}select.value=value||"";return select;
 }
 function start(s){
  if(s!==session||s.running||document.hidden)return;
  if(typeof NotesAudio!=="undefined"&&NotesAudio.busy()){s.status.textContent=t("Stop recording first");return;}
  if(!window.PeaNative?.setPointSession){s.status.textContent=t("Android location unavailable");return;}
  if(!window.PeaNative.pointsAllowed?.()){s.status.textContent=t("Precise location permission required");if(!s.requested){s.requested=true;window.PeaNative.requestPointsPermission?.();}return;}
  s.running=true;s.start.hidden=true;s.result.textContent="—";s.fix=null;s.heading=null;s.angle=null;s.arrow.hidden=true;s.status.textContent=t("Waiting for satellite fix");
  window.PeaNative.setPointSession(s.kind,++token,s.point?.latitude||0,s.point?.longitude||0);
  s.timer=setInterval(()=>{if(s.running)renderSession(s);},500);
 }
 function renderSession(s){
  const now=performance.now(),f=s.fix;
  if(!f||now-s.received+f.ageMs>5000){s.arrow.hidden=true;s.result.textContent="—";if(s.save)s.save.disabled=true;s.status.textContent=t("Waiting for satellite fix");return;}
  if(s.kind==="save"){
   s.result.textContent="±"+format(f.accuracy,1)+" m";s.status.textContent=t("Estimated accuracy");s.save.disabled=false;return;
  }
  if(!finite(f.distance)){s.arrow.hidden=true;return;}
  const nearby=f.distance<=Math.max(3,Math.hypot(f.accuracy,s.point.accuracy));
  s.result.textContent=nearby?t("Nearby"):f.distance>=1000?format(f.distance/1000,2)+" km":format(f.distance)+" m";
  const reliable=finite(s.heading)&&now-s.headingAt<2000&&finite(f.bearingTrue)&&finite(f.declination);
  s.arrow.hidden=nearby||!reliable;
  if(!s.arrow.hidden){const a=signed(f.bearingTrue-s.heading-f.declination);s.angle=s.angle===null?a:s.angle+signed(a-s.angle);s.arrow.style.transform="rotate("+s.angle+"deg)";}
  s.status.textContent=nearby?t("Within estimated location uncertainty"):reliable?t("Straight-line distance"):t("Heading unavailable");
 }
 window.peaPointFix=(id,fix)=>{const s=session;if(!s?.running||!dialog?.open||id!==token||document.hidden)return;if(!validFix(fix)){s.fix=null;s.result.textContent="—";s.arrow.hidden=true;if(s.save)s.save.disabled=true;s.status.textContent=t(fix.state||"Waiting for satellite fix");if(["Permission required","GPS unavailable","Enable device location"].includes(fix.state))stop(fix.state);return;}s.fix=fix;s.received=performance.now();renderSession(s);};
 window.peaPointHeading=(id,list,rotation)=>{const s=session;if(!s?.running||!dialog?.open||id!==token||document.hidden||s.kind!=="guide"||!Array.isArray(list))return;s.heading=heading(list,rotation);s.headingAt=performance.now();renderSession(s);};
 window.peaPointBackground=()=>{if(session)stop();};
 window.peaPointPermission=()=>{if(session){session.requested=false;session.status.textContent=t(window.PeaNative?.pointsAllowed?.()?"Tap Start to measure":"Precise location permission required");}};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&session)stop();});window.addEventListener("pagehide",()=>{if(session)stop();});
 function measure(kind,p=null){
  const d=modal(kind==="save"?"Save here":"Guide"),title=el("div",p?display(p):t("Save here"),"point-name"),result=el("div","—","point-result"),arrow=el("div",undefined,"point-arrow");
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 100 100");const path=document.createElementNS(svg.namespaceURI,"path");path.setAttribute("d","M50 8 L88 78 L50 59 L12 78 Z");path.setAttribute("fill","none");path.setAttribute("stroke","currentColor");path.setAttribute("stroke-width","2");svg.append(path);arrow.append(svg);arrow.hidden=true;
  const status=el("p",t("Tap Start to measure"),"point-status"),actions=el("div",undefined,"action-group");
  const s={kind,point:p,running:false,fix:null,heading:null,angle:null,result,arrow,status,timer:0};session=s;
  s.start=button("Start",()=>start(s),"play");actions.append(s.start,button("Stop",()=>stop(),"pause"));
  d.append(title,result,arrow,status,actions);
  if(kind==="save"){
   const input=el("input");input.maxLength=240;input.placeholder=t("Name (optional)");input.setAttribute("aria-label",t("Name (optional)"));const select=folderSelect(folder);
   s.save=button("Save",async()=>{if(!s.running||!dialog?.open||!validFix(s.fix)||performance.now()-s.received+s.fix.ageMs>5000)return;
    const f=s.fix;stop();s.save.disabled=true;s.start.disabled=true;try{await api("point_create",{name:input.value,folder:select.value,latitude:f.latitude,longitude:f.longitude,accuracy:f.accuracy,captured:f.captured});d.close();await render();}catch(e){status.textContent=e.message;}finally{s.start.disabled=false;}});
   s.save.disabled=true;d.append(input,select,s.save);
  }
  start(s);
 }
 async function guide(id){
  try{await refresh();const p=data.points.find(p=>p.id===id);if(!p)throw Error(t("Point unavailable"));measure("guide",p);}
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
 async function render(){
  const root=document.getElementById("point-list");if(!root)return;
  try{const serial=++generation;await refresh();if(serial!==generation)return;if(folder&&!data.folders.some(f=>f.id===folder))folder="";
   root.replaceChildren();const bar=document.getElementById("point-folder");bar.textContent=folder?data.folders.find(f=>f.id===folder).name:t("Points");document.getElementById("point-back").hidden=!folder;
   if(!folder)for(const f of data.folders){const row=el("div",undefined,"point-row"),open=namedButton(f.name,()=>{folder=f.id;render();},"folder"),menu=button("Edit folder",async()=>{const d=modal("Edit folder");const input=el("input");input.value=f.name;input.maxLength=240;d.append(input,button("Save",async()=>{try{await api("point_folder_rename",{id:f.id,name:input.value});d.close();await render();}catch(e){await AppUI.ask(e.message);}}),button("Delete folder",async()=>{if(await AppUI.ask("Delete folder? Points become unfiled.")){await api("point_folder_delete",{id:f.id});d.close();await render();}},"trash-can"));},"ellipsis");row.append(open,menu);root.append(row);}
   for(const p of data.points.filter(p=>(p.folder||"")===folder)){const row=el("div",undefined,"point-row"),open=namedButton(display(p),()=>guide(p.id),"location-dot"),meta=el("small","±"+format(p.accuracy,1)+" m");open.append(meta);row.append(open,button("Edit point",()=>edit(p),"ellipsis"));root.append(row);}
   if(!root.childElementCount)root.append(el("p",t("No points"),"point-status"));
  }catch(e){root.textContent=e.message;}
 }
 if(document.getElementById("point-list")){
  document.getElementById("point-save").onclick=()=>measure("save");
  document.getElementById("point-back").onclick=()=>{folder="";render();};
  document.getElementById("point-new-folder").onclick=async()=>{const name=await AppUI.ask("Folder name","",{title:"New folder"});if(name?.trim())try{await api("point_folder_create",{name});await render();}catch(e){await AppUI.ask(e.message);}};
  window.peaAppBack=()=>{if(folder){folder="";render();return true;}return false;};render();
 }
 return {choose,guide,label,heading,signed};
})();
