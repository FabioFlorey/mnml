"use strict";
(()=>{
 const $=id=>document.getElementById(id),t=tr,view=$("communicator-view"),log=$("mesh-messages");
 let opened=false,preparing=false,starting=false,active=false,ready=false,token=0,previousBack,watchdog=0,pending=null;
 let fingerprint="",username="",contacts=[],groups=[],invitations=[],room="public",tap="",nfcRequest=0,nfcActive=false;
 let history=[],selection=new Set(),drafts=new Map(),filter="all";
 const fpPattern=/^[a-f0-9]{40}$/,idPattern=/^[a-f0-9]{64}$/,aliasPattern=/^mnml-[a-f0-9]{12}$/;
 const formatted=fp=>fp.toUpperCase().match(/.{1,4}/g).join(" ");
 const bytes=s=>new TextEncoder().encode(s).length;
 const known=r=>r==="public"||typeof r==="string"&&(r.startsWith("dm:")&&contacts.includes(r.slice(3))||groups.some(g=>g.id===r));
 const visible=r=>known(r)&&(filter==="all"||filter==="private"&&r!=="public"||filter==="groups"&&groups.some(g=>g.id===r));
 function status(s){$("mesh-status").textContent=t(s);}
 function options(){
  const el=$("mesh-room");el.replaceChildren();
  function add(value,label){const o=document.createElement("option");o.value=value;o.textContent=label;el.append(o);}
  if(visible("public"))add("public",t("Everyone"));
  for(const fp of contacts)if(visible("dm:"+fp))add("dm:"+fp,t("Private")+" · "+formatted(fp));
  for(const g of groups)add(g.id,t("Group")+" "+g.id.slice(0,8)+" ("+g.members+")");
  if(!visible(room)){
   if(known(room))drafts.set(room,$("mesh-text").value);else drafts.delete(room);
   room=el.options.length?el.options[0].value:"";
   $("mesh-text").value=drafts.get(room)||"";
  }
  if(!el.options.length)add("",t("No joined rooms"));
  el.value=room;
  $("mesh-filter").value=filter;
 }
 function groupChoices(){
  const root=$("mesh-group-contacts");root.replaceChildren();
  selection=new Set([...selection].filter(fp=>contacts.includes(fp)));
  for(const fp of contacts){
   const label=document.createElement("label"),box=document.createElement("input"),name=document.createElement("span");
   box.type="checkbox";box.checked=selection.has(fp);box.onchange=()=>{if(box.checked)selection.add(fp);else selection.delete(fp);$("mesh-create-group").disabled=selection.size<2||!ready;};
   name.textContent=formatted(fp);label.append(box,name);root.append(label);
  }
  $("mesh-create-group").disabled=selection.size<2||!ready;
 }
 function invitationList(){
  const root=$("mesh-invite-list");root.replaceChildren();$("mesh-invitations").hidden=filter!=="all"||!invitations.length;
  for(const i of filter==="all"?invitations:[]){
   const row=document.createElement("article"),p=document.createElement("p"),actions=document.createElement("div"),accept=document.createElement("button"),decline=document.createElement("button");
   p.textContent=t("Group")+" "+i.id.slice(0,8)+" · "+i.members+" · "+t("Invited by")+" "+formatted(i.from);
   actions.className="mesh-actions";accept.type=decline.type="button";accept.textContent=t("Accept invitation");decline.textContent=t("Decline");
   accept.onclick=()=>window.PeaNative.meshAcceptInvitation(i.id);decline.onclick=()=>window.PeaNative.meshDeclineInvitation(i.id);
   actions.append(accept,decline);row.append(p,actions);root.append(row);
  }
 }
 function prune(){
  const cutoff=performance.now()-900000,counts=new Map();
  history=history.filter(m=>m.received>=cutoff&&known(m.room)).reverse().filter(m=>{
   const n=counts.get(m.room)||0;counts.set(m.room,n+1);return n<48;
  }).reverse().slice(-256);
 }
 function renderChat(){
  prune();log.replaceChildren();
  for(const d of history.filter(m=>m.room===room)){
   const row=document.createElement("article"),meta=document.createElement("div"),p=document.createElement("p");
   row.className="mesh-message"+(d.own?" own":"")+(d.room.startsWith("dm:")?" private":"");row.dataset.id=d.id;
   const who=d.own?t("You"):d.room.startsWith("dm:")?t("Private"):d.author;
   meta.className="mesh-message-meta";meta.textContent=who+" · "+new Date(d.time).toLocaleTimeString(PeaLanguage.locale(),{hour:"2-digit",minute:"2-digit"});
   p.textContent=d.text;row.append(meta,p);log.append(row);
  }
  log.scrollTop=log.scrollHeight;
 }
 function controls(){
  $("mesh-setup").hidden=active;$("mesh-chat").hidden=!active;$("mesh-stop").hidden=!preparing&&!starting&&!active&&!fingerprint;
  $("mesh-generate").disabled=preparing||starting;
  $("mesh-chat-name").textContent=username;
  $("mesh-fingerprint").textContent=fingerprint?formatted(fingerprint):"";
  $("mesh-preview-fp").hidden=!tap;$("mesh-preview-fp").textContent=tap?formatted(tap):"";$("mesh-trust").hidden=!tap;
  $("mesh-nfc-stop").hidden=!nfcActive;
  $("mesh-send").disabled=!ready||!!pending||!visible(room);$("mesh-text").disabled=!ready||!visible(room);$("mesh-room").disabled=!!pending||!room;$("mesh-filter").disabled=!!pending;
  $("mesh-new-group").disabled=!ready||contacts.length<2;
  $("mesh-leave").hidden=!groups.some(g=>g.id===room);$("mesh-forget-contact").hidden=!room.startsWith("dm:");
  $("mesh-room-hint").textContent=t(!room?"No joined rooms. Choose All my rooms to see invitations.":room==="public"?"Everyone: encrypted Bluetooth links; anyone who joins can read.":room.startsWith("dm:")?"Private room: encrypted to this touched contact.":"Touched group: only holders of this group's key can read.");
  $("mesh-create-group").disabled=selection.size<2||!ready;
 }
 function switchRoom(next){
  if(next===room||!visible(next)||pending)return;
  drafts.set(room,$("mesh-text").value);room=next;$("mesh-text").value=drafts.get(room)||"";refresh();
 }
 function refresh(){for(const key of drafts.keys())if(!known(key))drafts.delete(key);options();groupChoices();invitationList();renderChat();controls();}
 function stop(reason="Stopped"){
  if(document.activeElement&&view.contains(document.activeElement))document.activeElement.blur();
  const was=preparing||starting||active||!!fingerprint;preparing=starting=active=ready=false;token++;clearTimeout(watchdog);watchdog=0;pending=null;
  fingerprint=username=tap="";contacts=[];groups=[];invitations=[];room="public";filter="all";history=[];selection.clear();drafts.clear();nfcRequest++;nfcActive=false;
  if(was)window.PeaNative?.meshStop?.();
  $("mesh-text").value="";$("mesh-nfc-status").textContent="";$("mesh-pair-panel").hidden=true;$("mesh-group-panel").hidden=true;status(reason);refresh();
 }
 function close(){if(!opened)return false;stop();window.PeaNative?.meshPrivacy?.(false);opened=false;view.hidden=true;$("instrument-menu").hidden=false;$("instrument-nav").hidden=false;window.peaAppBack=previousBack;return true;}
 function open(){if(opened)return;if(tool)closeTool();opened=true;window.PeaNative?.meshPrivacy?.(true);previousBack=window.peaAppBack;window.peaAppBack=close;$("instrument-menu").hidden=true;$("instrument-nav").hidden=true;view.hidden=false;status("");refresh();window.scrollTo(0,0);}
 function generate(){
  if(!opened||preparing||starting||active||document.hidden)return;
  const n=window.PeaNative;if(!n?.meshPrepare){status("Android instrument access unavailable");return;}
  if(!n.meshAllowed?.()){status("Permission required");n.requestMeshPermission?.();return;}
  if(fingerprint){start();return;}
  preparing=true;status("Generating ephemeral key…");controls();n.meshPrepare(++token);
  watchdog=setTimeout(()=>{if(preparing)stop("Unable to generate session keys");},30000);
 }
 function start(){
  if(starting||active||!fingerprint)return;starting=true;status("Connecting…");controls();window.PeaNative.meshStart();
  watchdog=setTimeout(()=>{if(starting)stop("Bluetooth connection interrupted");},18000);
 }
 function append(d){
  if(typeof d.id!=="string"||!idPattern.test(d.id)||!known(d.room)||typeof d.text!=="string"||bytes(d.text)>320)return;
  if(!d.room.startsWith("dm:")&&!aliasPattern.test(d.author))return;
  prune();if(history.some(m=>m.id===d.id))return;
  history.push({id:d.id,room:d.room,text:d.text,author:d.author,own:!!d.own,received:performance.now()-Math.min(900000,Math.max(0,Number(d.age)||0)),time:Date.now()-Math.min(900000,Math.max(0,Number(d.age)||0))});prune();
  if(d.own&&pending&&d.room===pending.room&&d.text===pending.text){if(room===pending.room&&$("mesh-text").value.trim()===pending.text)$("mesh-text").value="";drafts.delete(pending.room);pending=null;}
  renderChat();controls();
 }
 window.peaMeshUpdate=(id,d)=>{
  if(id!==token||!opened||document.hidden||!d)return;
  if(d.done){stop(d.state||"Stopped");return;}
  if(d.id){if(active)append(d);return;}
  if(d.sessionReady&&preparing){
   if(!fpPattern.test(d.fingerprint)||!aliasPattern.test(d.username)){stop("Invalid public key");return;}
   preparing=false;clearTimeout(watchdog);watchdog=0;fingerprint=d.fingerprint;username=d.username;
  }
  let changed=false;
  if(Array.isArray(d.contacts)){
   const next=[...new Set(d.contacts.filter(fp=>typeof fp==="string"&&fpPattern.test(fp)))].slice(0,7);
   changed=JSON.stringify(next)!==JSON.stringify(contacts);contacts=next;
  }
  if(Array.isArray(d.groups)){
   const next=d.groups.filter(g=>g&&idPattern.test(g.id)&&Number.isInteger(g.members)&&g.members>=3&&g.members<=8).slice(0,8).map(g=>({id:g.id,members:g.members}));
   changed=changed||JSON.stringify(next)!==JSON.stringify(groups);groups=next;
  }
  if(Array.isArray(d.invitations)){
   const next=d.invitations.filter(i=>i&&idPattern.test(i.id)&&fpPattern.test(i.from)&&contacts.includes(i.from)&&Number.isInteger(i.members)&&i.members>=3&&i.members<=8).slice(0,8).map(i=>({id:i.id,from:i.from,members:i.members}));
   changed=changed||JSON.stringify(next)!==JSON.stringify(invitations);invitations=next;
  }
  if(typeof d.tapFingerprint==="string"){tap=fpPattern.test(d.tapFingerprint)?d.tapFingerprint:"";if(tap)$("mesh-pair-panel").hidden=false;}
  if(d.state==="Touched contact trusted"||d.state==="NFC verification expired"){tap="";changed=true;}
  if(d.openRoom&&visible(d.openRoom)){if(!pending&&room!==d.openRoom){drafts.set(room,$("mesh-text").value);room=d.openRoom;$("mesh-text").value=drafts.get(room)||"";}changed=true;$("mesh-group-panel").hidden=true;selection.clear();}
  if(d.ready===true){ready=active=true;starting=false;clearTimeout(watchdog);watchdog=0;}
  else if(starting&&d.starting!==true&&d.state){starting=false;clearTimeout(watchdog);watchdog=0;}
  if(d.state&&!(filter!=="all"&&d.state==="New group invitation"))status(d.state);
  if(pending&&["Room message limit reached","Message too long","Unable to send message"].includes(d.state))pending=null;
  if(changed)refresh();else{prune();if(log.children.length!==history.filter(m=>m.room===room).length)renderChat();controls();}
  if(d.sessionReady&&!active&&!starting&&fingerprint)start();
 };
 window.peaMeshPermission=()=>{if(opened&&!preparing&&!active)status(window.PeaNative?.meshAllowed?.()?"Tap Join Everyone":"Permission required");};
 function nfc(action){
  if(!fingerprint||!active||!window.PeaNative?.meshNfc)return;
  tap="";nfcActive=action!=="stop";$("mesh-nfc-status").textContent="";window.PeaNative.meshNfc(action,"contact","",token,++nfcRequest);controls();
 }
 window.peaMeshNfc=(id,request,state)=>{
  if(id!==token||request!==nfcRequest||!opened||!active||document.hidden)return;
  $("mesh-nfc-status").textContent=t(state);nfcActive=state==="Ready to share. Tap the receiving phone."||state==="Ready to receive. Tap the sharing phone.";controls();
 };
 $("mesh-pair").onclick=()=>{if(!$("mesh-pair-panel").hidden){nfc("stop");$("mesh-pair-panel").hidden=true;}else $("mesh-pair-panel").hidden=false;};
 $("mesh-share-nfc").onclick=()=>nfc("share");$("mesh-receive-nfc").onclick=()=>nfc("receive");$("mesh-nfc-stop").onclick=()=>nfc("stop");
 $("mesh-trust").onclick=()=>{if(tap&&active)window.PeaNative.meshTrustTap(tap);};
 $("mesh-filter").onchange=()=>{if(!pending&&["all","private","groups"].includes($("mesh-filter").value)){filter=$("mesh-filter").value;refresh();}};
 $("mesh-room").onchange=()=>switchRoom($("mesh-room").value);
 $("mesh-new-group").onclick=()=>{$("mesh-group-panel").hidden=!$("mesh-group-panel").hidden;groupChoices();};
 $("mesh-create-group").onclick=()=>{if(ready&&selection.size>=2)window.PeaNative.meshCreateGroup(JSON.stringify([...selection]));};
 $("mesh-leave").onclick=()=>{if(groups.some(g=>g.id===room)&&confirm(t("Leave group?")))window.PeaNative.meshLeaveGroup(room);};
 $("mesh-forget-contact").onclick=()=>{if(room.startsWith("dm:")&&confirm(t("Forget contact and leave its groups?")))window.PeaNative.meshRemoveContact(room.slice(3));};
 for(const event of ["copy","cut","paste","dragstart","drop","contextmenu"])view.addEventListener(event,e=>e.preventDefault());
 $("mesh-back").onclick=close;$("mesh-stop").onclick=()=>stop();$("mesh-generate").onclick=generate;
 $("mesh-compose").onsubmit=e=>{
  e.preventDefault();if(!active||!ready||pending||!visible(room))return;
  const text=$("mesh-text").value.trim();if(!text||bytes(text)>320){status("Message too long");return;}
  pending={text,room};controls();window.PeaNative.meshSend(text,room);
 };
 const entry=document.createElement("button"),label=document.createElement("span"),title=document.createElement("strong"),hint=document.createElement("small");
 entry.type="button";entry.dataset.communicator="";title.textContent=t("Communicator");hint.textContent=t("Bluetooth mesh · Offline messages");label.append(title,hint);entry.append(AppIcons.svg("share-nodes"),label,AppIcons.svg("chevron-right"));entry.onclick=open;$("instrument-list").append(entry);
 window.peaMeshForeground=()=>{};
 const background=window.peaMeasurementBackground;window.peaMeasurementBackground=()=>{background?.();if(opened)stop();};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&opened)stop();});window.addEventListener("pagehide",()=>{if(opened)close();});
})();
