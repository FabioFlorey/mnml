"use strict";
(()=>{
 const $=id=>document.getElementById(id),t=tr,view=$("communicator-view"),log=$("mesh-messages");
 let categoryOpen=false,opened=false,preparing=false,starting=false,active=false,ready=false,token=0,previousBack,watchdog=0,pending=null;
 let fingerprint="",username="",contacts=[],groups=[],invitations=[],room="public",tap="",nfcRequest=0,nfcActive=false,inviteRoom="";
 let history=[],selection=new Set(),drafts=new Map(),filter="all",detail=false,unread=new Map(),nfcMode="",lastVisible=null,renderedRoom="",newMessages=0,picking=false,reply="",attachment=null,actionMessage=null;
 const replyDrafts=new Map(),removed=new Set(),mediaUrls=new Set();
 let voice=null;
 const MAX_VOICE_BYTES=49152,MAX_VOICE_MS=10000;
 const mediaTypes=new Set(["image/jpeg","image/png","image/webp","audio/webm","audio/ogg","audio/mp4","audio/mpeg","audio/wav","video/webm","video/mp4"]);
 const fpPattern=/^[a-f0-9]{40}$/,idPattern=/^[a-f0-9]{64}$/,aliasPattern=/^mnml-[a-f0-9]{12}$/;
 const formatted=fp=>fp.toUpperCase().match(/.{1,4}/g).join(" ");
 const bytes=s=>new TextEncoder().encode(s).length;
 const known=r=>r==="public"||typeof r==="string"&&(r.startsWith("dm:")&&contacts.includes(r.slice(3))||groups.some(g=>g.id===r));
 const visible=r=>known(r)&&(filter==="all"||filter==="private"&&r!=="public"||filter==="groups"&&groups.some(g=>g.id===r));
 function mediaLabel(m){return t(m.mime.startsWith("image/")?"Image":m.mime.startsWith("video/")?"Video":"Audio");}
 function preview(m){return m?.mime?mediaLabel(m):m?.text||"";}
 function validMedia(mime,data){return mediaTypes.has(mime)&&typeof data==="string"&&data.length>0&&data.length<=65536&&/^[A-Za-z0-9+/]+={0,2}$/.test(data);}
 function dispose(node){
  for(const n of node.querySelectorAll("[data-media-url]")){if(n.pause)n.pause();URL.revokeObjectURL(n.dataset.mediaUrl);mediaUrls.delete(n.dataset.mediaUrl);n.removeAttribute("src");}
 }
 function mediaElement(m){
  if(!validMedia(m.mime,m.media))return null;
  try{
   const raw=Uint8Array.from(atob(m.media),c=>c.charCodeAt(0));
   if(raw.length>49152)return null;
   const node=document.createElement(m.mime.startsWith("image/")?"img":m.mime.startsWith("video/")?"video":"audio");
   const url=URL.createObjectURL(new Blob([raw],{type:m.mime}));raw.fill(0);mediaUrls.add(url);
   node.dataset.mediaUrl=url;node.src=url;node.className="mesh-media";
   if(node.tagName==="IMG")node.alt=mediaLabel(m);
   else{node.controls=true;node.preload="none";node.disableRemotePlayback=true;node.setAttribute("controlsList","nodownload noremoteplayback");if(node.tagName==="VIDEO"){node.playsInline=true;node.disablePictureInPicture=true;}}
   return node;
  }catch{return null;}
 }
 function releaseVoice(v){
  clearTimeout(v.limit);clearInterval(v.clock);
  if(v.stream)for(const track of v.stream.getTracks())track.stop();
  v.stream=null;v.chunks.length=0;v.size=0;
 }
 function discardVoice(){
  const v=voice;if(!v)return;voice=null;
  if(v.recorder){v.recorder.ondataavailable=v.recorder.onstop=v.recorder.onerror=null;
   if(v.recorder.state!=="inactive")try{v.recorder.stop();}catch{}}
  releaseVoice(v);picking=false;controls();
 }
 function finishVoice(){
  const v=voice;if(!v||!v.recorder||v.finishing)return;
  v.finishing=true;clearTimeout(v.limit);clearInterval(v.clock);
  try{if(v.recorder.state==="recording")v.recorder.stop();else discardVoice();}
  catch{discardVoice();}
  controls();
 }
 function beginVoice(){
  if(!active||!ready||pending||picking||!detail||!window.PeaNative?.meshCapture)return;
  $("mesh-attach-dialog").close();
  voice={token,room,chunks:[],size:0,stream:null,recorder:null,limit:0,clock:0,finishing:false,started:0};
  picking=true;$("mesh-voice-time").textContent="0:00";
  const v=voice;v.limit=setTimeout(()=>{if(voice===v){discardVoice();status("Recording unavailable");}},60000);
  controls();window.PeaNative.meshCapture("voice",token);
 }
 window.peaMeshCaptureReady=async(id,kind,allowed)=>{
  const v=voice;
  if(!v||id!==token||v.token!==id||kind!=="voice"||v.recorder||v.requested)return;
  v.requested=true;
  if(!allowed||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){discardVoice();status("Recording unavailable");return;}
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
   if(voice!==v||!active||id!==token||document.hidden||room!==v.room){stream.getTracks().forEach(t=>t.stop());if(voice===v)discardVoice();return;}
   v.stream=stream;
   const mime=["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/mp4"].find(m=>MediaRecorder.isTypeSupported(m));
   if(!mime)throw Error("Unsupported recording");
   const recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:16000});
   v.recorder=recorder;v.started=performance.now();clearTimeout(v.limit);
   recorder.ondataavailable=e=>{
    if(voice!==v||!e.data?.size)return;
    if(v.size+e.data.size>MAX_VOICE_BYTES){discardVoice();status("Attachment too large");return;}
    v.chunks.push(e.data);v.size+=e.data.size;
    if(v.size>=MAX_VOICE_BYTES-8192&&!v.finishing)finishVoice();
   };
   recorder.onerror=()=>{if(voice===v){discardVoice();status("Recording unavailable");}};
   recorder.onstop=async()=>{
    if(voice!==v)return;
    const type=(recorder.mimeType||mime).split(";")[0];
    const blob=new Blob(v.chunks,{type});
    releaseVoice(v);
    let raw;
    try{
     if(!blob.size||blob.size>MAX_VOICE_BYTES)throw Error("Attachment too large");
     raw=new Uint8Array(await blob.arrayBuffer());
     if(voice!==v)return;
     if(!active||token!==id||room!==v.room||document.hidden){discardVoice();return;}
     // Keep the attachment in memory; no filesystem or browser storage.
     const media=btoa(String.fromCharCode(...raw));
     if(!validMedia(type,media))throw Error("Recording unavailable");
     attachment={mime:type,media};voice=null;picking=false;composePreview();controls();
    }catch{if(voice===v){discardVoice();status("Recording unavailable");}}
    finally{if(raw)raw.fill(0);}
   };
   recorder.start(250);
   const tick=()=>{$("mesh-voice-time").textContent="0:"+String(Math.min(10,Math.floor((performance.now()-v.started)/1000))).padStart(2,"0");};
   tick();v.clock=setInterval(tick,200);v.limit=setTimeout(finishVoice,MAX_VOICE_MS);
   controls();
  }catch{if(voice===v){discardVoice();status("Recording unavailable");}}
 };
 $("mesh-record-voice").onclick=beginVoice;
 $("mesh-voice-stop").onclick=finishVoice;
 $("mesh-voice-cancel").onclick=discardVoice;
 function composePreview(){
  const target=history.find(m=>m.id===reply&&m.room===room);
  $("mesh-reply").hidden=!reply;$("mesh-reply-preview").textContent=target?preview(target):reply?t("Reply"):"";
  $("mesh-attachment").hidden=!attachment;
  const root=$("mesh-attachment-preview");dispose(root);root.replaceChildren();
  if(attachment){const n=mediaElement(attachment);if(n)root.append(n);}
 }
 function saveComposer(){
  if(known(room)){drafts.set(room,$("mesh-text").value);if(reply)replyDrafts.set(room,reply);else replyDrafts.delete(room);}
  reply="";attachment=null;composePreview();
 }
 function restoreComposer(){reply=replyDrafts.get(room)||"";attachment=null;$("mesh-text").value=drafts.get(room)||"";composePreview();}
 function chooseReply(m){if(!m||m.room!==room||!detail||pending||picking)return;reply=m.id;composePreview();$("mesh-text").focus();}
 function showMessageActions(m){if(!detail||m.room!==room||$("mesh-message-dialog").open)return;actionMessage=m;$("mesh-message-dialog").showModal();}
 function bindMessage(row,m){
  let press=null,timer=0,held=false;
  const cancel=()=>{clearTimeout(timer);timer=0;row.style.transform="";};
  row.addEventListener("pointerdown",e=>{
   if(e.button!==0||e.target.closest("audio,video,button"))return;
   cancel();held=false;press={id:e.pointerId,x:e.clientX,y:e.clientY};timer=setTimeout(()=>{if(press&&row.isConnected){held=true;cancel();showMessageActions(m);}},500);
  });
  row.addEventListener("pointermove",e=>{
   if(!press||e.pointerId!==press.id||held)return;const dx=e.clientX-press.x,dy=e.clientY-press.y;
   if(Math.hypot(dx,dy)>10)cancel();
   if(dx>0&&dx>Math.abs(dy)*1.5)row.style.transform="translateX("+Math.min(dx,55)+"px)";
  });
  row.addEventListener("pointerup",e=>{if(!press||e.pointerId!==press.id)return;const dx=e.clientX-press.x,dy=e.clientY-press.y;press=null;cancel();if(!held&&dx>55&&dx>Math.abs(dy)*1.5)chooseReply(m);});
  row.addEventListener("pointercancel",()=>{press=null;cancel();});
  row.addEventListener("contextmenu",e=>{e.preventDefault();cancel();if(!held)showMessageActions(m);});
  row.tabIndex=0;row.addEventListener("keydown",e=>{if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"){e.preventDefault();showMessageActions(m);}});
 }
 function status(s){$("mesh-status").textContent=t(s==="Room active"?"Bluetooth session active":s==="Message queued"?"":s==="Generating ephemeral key…"?"Connecting…":s==="Ready to join public room"?"Connecting…":s==="Compare the fingerprint before trusting."?"Verify fingerprint":s==="Group created; invitations queued"?"Group created":s==="Touched contact trusted"?"Contact added":s==="Group invitation accepted"?"Joined":s);}
 function roomTitle(r){
  if(r==="public")return t("Everyone");
  if(r.startsWith("dm:"))return t("Private")+" · "+r.slice(3,11).toUpperCase();
  return t("Group")+" "+r.slice(0,8);
 }
 function options(){
  const el=$("mesh-room");el.replaceChildren();prune();
  function add(value,icon,subtitle){
   const row=document.createElement("button"),avatar=document.createElement("span"),label=document.createElement("span"),title=document.createElement("span"),hint=document.createElement("small"),right=document.createElement("span"),time=document.createElement("small"),count=document.createElement("small");
   row.type="button";row.className="mesh-room-row";row.dataset.room=value;row.disabled=!!pending;
   avatar.className="mesh-avatar";avatar.append(AppIcons.svg(icon));label.className="mesh-room-label";title.textContent=roomTitle(value);
   const latest=history.filter(m=>m.room===value).at(-1);
   hint.textContent=drafts.get(value)?t("Draft"):latest?(latest.own?t("You")+": ":"")+preview(latest):subtitle;
   label.append(title,hint);right.className="mesh-room-right";time.textContent=latest?new Date(latest.time).toLocaleTimeString(PeaLanguage.locale(),{hour:"2-digit",minute:"2-digit"}):"";
   const n=unread.get(value)||0;count.className="mesh-room-count";count.hidden=!n;count.textContent=String(n);count.setAttribute("aria-label",String(n)+" "+t("Unread"));
   right.append(time,count);row.append(avatar,label,right);row.onclick=()=>switchRoom(value);el.append(row);
  }
  if(visible("public"))add("public","share-nodes","");
  const others=[...contacts.map(fp=>({id:"dm:"+fp,icon:"envelope",subtitle:""})),...groups.map(g=>({id:g.id,icon:"layer-group",subtitle:String(g.members)+" "+t("Members")}))];
  const latestTime=id=>history.filter(m=>m.room===id).at(-1)?.time||0;
  others.sort((a,b)=>latestTime(b.id)-latestTime(a.id));
  for(const item of others)if(visible(item.id))add(item.id,item.icon,item.subtitle);
  if(!visible(room)){
   if(detail&&known(room))drafts.set(room,$("mesh-text").value);else if(!known(room))drafts.delete(room);
   room="";detail=false;reply="";attachment=null;composePreview();$("mesh-text").value="";
  }
  $("mesh-room-empty").hidden=!!el.children.length;
  $("mesh-room-total").textContent=el.children.length+" "+t(el.children.length===1?"room":"rooms");
  const choices=["all","private","groups"],index=choices.indexOf(filter);
  $("mesh-filter-label").textContent=t(["All","Private","My groups"][index]);$("mesh-filter-count").textContent=(index+1)+" / 3";
  for(const b of $("mesh-filter-gallery").querySelectorAll("[data-filter]")){b.setAttribute("aria-pressed",String(b.dataset.filter===filter));b.disabled=!!pending;}
 }
 function groupChoices(){
  const root=$("mesh-group-contacts");root.replaceChildren();
  selection=new Set([...selection].filter(fp=>contacts.includes(fp)));
  for(const fp of contacts){
   const button=document.createElement("button"),name=document.createElement("span");
   button.type="button";button.className="mesh-choice";button.dataset.contact=fp;button.setAttribute("aria-pressed",String(selection.has(fp)));
   name.textContent=fp.slice(0,8).toUpperCase();button.append(AppIcons.svg("envelope"),name);
   button.onclick=()=>{if(selection.has(fp))selection.delete(fp);else selection.add(fp);button.setAttribute("aria-pressed",String(selection.has(fp)));$("mesh-create-group").disabled=!ready;};root.append(button);
  }
  $("mesh-create-group").disabled=!ready;
 }
 function invitationList(){
  const root=$("mesh-invite-list");root.replaceChildren();$("mesh-invitations").hidden=filter!=="all"||!invitations.length;
  for(const i of filter==="all"?invitations:[]){
   const row=document.createElement("article"),p=document.createElement("p"),actions=document.createElement("div"),accept=document.createElement("button"),decline=document.createElement("button");
   p.textContent=t("Group")+" "+i.id.slice(0,8)+" · "+i.members+" · "+t("Invited by")+" "+formatted(i.from);
   actions.className="action-group";accept.type=decline.type="button";AppIcons.set(accept,"check","Accept invitation",true);AppIcons.set(decline,"xmark","Decline");
   accept.onclick=()=>window.PeaNative.meshAcceptInvitation(i.id);decline.onclick=()=>window.PeaNative.meshDeclineInvitation(i.id);
   actions.append(accept,decline);row.append(p,actions);root.append(row);
  }
 }
 function prune(){
  for(const key of unread.keys())if(!known(key))unread.delete(key);
  const cutoff=performance.now()-900000,counts=new Map();
  history=history.filter(m=>m.received>=cutoff&&known(m.room)&&!removed.has(m.id)).reverse().filter(m=>{
   const n=counts.get(m.room)||0;counts.set(m.room,n+1);return n<48;
  }).reverse().slice(-256);
  let media=0;history=history.reverse().filter(m=>!m.media||(media+=m.media.length)<=699052).reverse();
  for(const [key,n] of unread){const count=history.filter(m=>m.room===key&&!m.own).length;if(!count)unread.delete(key);else if(n>count)unread.set(key,count);}
 }
 function nearBottom(){return log.scrollHeight-log.scrollTop-log.clientHeight<48;}
 function clearNew(){newMessages=0;$("mesh-new-messages").hidden=true;}
 function bottom(){log.scrollTop=log.scrollHeight;clearNew();}
 function renderChat(force=false,incoming=false){
  prune();
  const same=renderedRoom===room,follow=force||!same||nearBottom(),top=log.scrollTop;
  const anchor=same&&!follow?[...log.children].find(n=>n.offsetTop+n.offsetHeight>top):null;
  const offset=anchor?anchor.offsetTop-top:0;
  const existing=new Map([...log.children].map(n=>[n.dataset.id,n]));
  if(!detail){dispose(log);log.replaceChildren();renderedRoom="";clearNew();$("mesh-message-empty").hidden=true;return;}
  renderedRoom=room;let prev=null;
  for(const d of history.filter(m=>m.room===room)){
   let row=existing.get(d.id);existing.delete(d.id);
   const continuation=prev&&prev.own===d.own&&prev.author===d.author&&d.time-prev.time<120000;
   const who=d.own||d.room.startsWith("dm:")||continuation?"":d.author;
   if(!row){
    row=document.createElement("article");row.dataset.id=d.id;
    const meta=document.createElement("div"),name=document.createElement("span"),time=document.createElement("time");
    meta.className="mesh-message-meta";meta.append(name,time);row.append(meta);
    time.textContent=new Date(d.time).toLocaleTimeString(PeaLanguage.locale(),{hour:"2-digit",minute:"2-digit"});
    if(d.reply){const quote=document.createElement("button");quote.type="button";quote.className="mesh-quote";quote.onclick=()=>[...log.children].find(n=>n.dataset.id===d.reply)?.scrollIntoView({block:"center"});row.append(quote);}
    if(d.mime){const media=mediaElement(d);if(media)row.append(media);}
    else{const p=document.createElement("p");p.textContent=d.text;row.append(p);}
    bindMessage(row,d);
   }
   row.className="mesh-message"+(d.own?" own":"")+(d.room.startsWith("dm:")?" private":"")+(continuation?" continuation":"");
   const name=row.querySelector(".mesh-message-meta>span");name.textContent=who;name.hidden=!who;
   const quote=row.querySelector(".mesh-quote");if(quote)quote.textContent=preview(history.find(m=>m.id===d.reply&&m.room===room))||t("Reply");
   if(prev){const prior=[...log.children].find(n=>n.dataset.id===prev.id);if(prior?.nextElementSibling!==row)log.insertBefore(row,prior?.nextElementSibling||null);}
   else if(log.firstElementChild!==row)log.prepend(row);
   prev=d;
  }
  for(const row of existing.values()){dispose(row);row.remove();}
  $("mesh-message-empty").hidden=!!log.children.length;
  if(follow)bottom();
  else{
   const next=anchor&&[...log.children].find(n=>n.dataset.id===anchor.dataset.id);log.scrollTop=next?next.offsetTop-offset:top;
   if(incoming){newMessages++;$("mesh-new-messages").hidden=false;}
  }
 }
 function viewport(){
  const v=window.visualViewport;
  view.style.setProperty("--mesh-height",(v?.height||innerHeight)+"px");
  view.style.setProperty("--mesh-top",(v?.offsetTop||0)+"px");
 }
 window.visualViewport?.addEventListener("resize",viewport);window.visualViewport?.addEventListener("scroll",viewport);window.addEventListener("resize",viewport);
 log.addEventListener("scroll",()=>{if(nearBottom())clearNew();},{passive:true});
 $("mesh-new-messages").onclick=bottom;
 function bluetoothState(){return window.PeaNative?.meshBluetoothState?.()||"unknown";}
 function showBluetoothState(){
  if(!opened||preparing||starting||active)return;
  const state=bluetoothState();
  if(state==="off")status("Enable Bluetooth");
  else if(state==="unavailable")status("Bluetooth LE unavailable");
  else if(state==="permission")status("Permission required");
  else if(state==="on")status("Tap Join Everyone");
 }
 function controls(){
  $("mesh-link-state").hidden=!active;$("mesh-setup").hidden=active;$("mesh-chat").hidden=!active;$("mesh-stop").hidden=!preparing&&!starting&&!active&&!fingerprint;
  $("mesh-generate").disabled=preparing||starting;
  $("mesh-directory").hidden=detail;$("mesh-conversation").hidden=!detail;view.classList.toggle("mesh-fullscreen",opened&&detail);$("mesh-details").hidden=!detail;viewport();$("mesh-title").textContent=detail&&room?roomTitle(room):t("Bluetooth");
  $("mesh-chat-name").textContent=username;
  $("mesh-room-audience").textContent=room==="public"?t("Everyone"):room.startsWith("dm:")?t("Private"):String(groups.find(g=>g.id===room)?.members||0)+" "+t("Members");
  $("mesh-fingerprint").textContent=fingerprint?formatted(fingerprint):"";
  $("mesh-preview-fp").hidden=!tap;$("mesh-preview-fp").textContent=tap?formatted(tap):"";$("mesh-trust").hidden=!tap;
  $("mesh-nfc-stop").hidden=!nfcActive;
  $("mesh-voice").hidden=!voice;$("mesh-voice-stop").disabled=!voice?.recorder||!!voice?.finishing;
  $("mesh-record-voice").disabled=!window.PeaNative?.meshCapture||!window.MediaRecorder;
  $("mesh-send").disabled=!ready||!!pending||picking||!detail||!visible(room);$("mesh-attach").disabled=!ready||!!pending||picking||!detail;$("mesh-text").disabled=!ready||!detail||!visible(room);for(const b of $("mesh-filter").querySelectorAll("button"))b.disabled=!!pending;
  $("mesh-new-group").disabled=!ready||groups.length>=8;
  const canInvite=detail&&ready&&groups.some(g=>g.id===room&&g.owner&&g.members<8);$("mesh-add-member").hidden=$("mesh-room-invite").hidden=!canInvite;
  $("mesh-leave").hidden=!groups.some(g=>g.id===room);$("mesh-forget-contact").hidden=!room.startsWith("dm:");
  $("mesh-notifications").hidden=!!window.PeaNative?.meshNotificationsAllowed?.();
  $("mesh-share-nfc").setAttribute("aria-pressed",String(nfcMode==="share"&&nfcActive));$("mesh-receive-nfc").setAttribute("aria-pressed",String(nfcMode==="receive"&&nfcActive));
  const shown=opened&&detail&&active?room:"";
  if(shown!==lastVisible){lastVisible=shown;window.PeaNative?.meshVisibleRoom?.(shown);}
  if(shown)unread.delete(shown);

  $("mesh-create-group").disabled=!ready;
 }
 function switchRoom(next){
  if(!visible(next)||pending||picking)return;
  if(detail&&known(room))saveComposer();room=next;detail=true;unread.delete(next);if(next.startsWith("dm:")&&![...unread].some(([r,n])=>r.startsWith("dm:")&&n))window.PeaNative?.meshClearNotification?.();restoreComposer();refresh();bottom();window.scrollTo(0,0);
 }
 function refresh(){if(voice&&!known(voice.room))discardVoice();for(const key of drafts.keys())if(!known(key))drafts.delete(key);options();groupChoices();invitationList();controls();renderChat();}
 function stop(reason="Stopped"){
  discardVoice();
  if(document.activeElement&&view.contains(document.activeElement))document.activeElement.blur();
  const was=preparing||starting||active||!!fingerprint;preparing=starting=active=ready=false;token++;clearTimeout(watchdog);watchdog=0;pending=null;
  fingerprint=username=tap=inviteRoom="";$("mesh-link-state").textContent="";contacts=[];groups=[];invitations=[];room="public";filter="all";detail=false;history=[];selection.clear();drafts.clear();unread.clear();replyDrafts.clear();removed.clear();reply="";attachment=null;actionMessage=null;picking=false;composePreview();dispose(log);for(const url of mediaUrls)URL.revokeObjectURL(url);mediaUrls.clear();nfcMode="";nfcRequest++;nfcActive=false;
  if(was)window.PeaNative?.meshStop?.();
  $("mesh-text").value="";$("mesh-nfc-status").textContent="";for(const id of ["mesh-pair-panel","mesh-group-panel","mesh-filter-dialog","mesh-room-details","mesh-attach-dialog","mesh-message-dialog"])if($(id).open)$(id).close();status(reason);refresh();
 }
 function close(){
  if(!opened)return false;
  if(!active)stop();
  else{
   if(detail&&known(room))saveComposer();
   if(nfcActive||tap)nfc("stop");
   for(const id of ["mesh-pair-panel","mesh-group-panel","mesh-filter-dialog","mesh-room-details","mesh-attach-dialog","mesh-message-dialog"])if($(id).open)$(id).close();
   detail=false;room="";$("mesh-text").value="";dispose(log);log.replaceChildren();
  }
  opened=false;controls();view.hidden=true;$("communicator-menu").hidden=false;window.peaAppBack=categoryBack;window.PeaNative?.meshPrivacy?.(false);window.scrollTo(0,0);return true;
 }
 function back(){
  if(!opened)return false;
  if(voice){discardVoice();return true;}
  if(detail){if(pending||picking)return true;saveComposer();detail=false;room="";$("mesh-text").value="";refresh();window.scrollTo(0,0);return true;}
  return close();
 }
 function categoryBack(){
  if(!categoryOpen)return false;
  categoryOpen=false;$("communicator-menu").hidden=true;$("instrument-menu").hidden=false;$("instrument-nav").hidden=false;window.peaAppBack=previousBack;window.scrollTo(0,0);return true;
 }
 function openCategory(){
  if(categoryOpen)return;
  if(tool)closeTool();
  categoryOpen=true;previousBack=window.peaAppBack;window.peaAppBack=categoryBack;
  $("instrument-menu").hidden=true;$("instrument-nav").hidden=true;$("communicator-menu").hidden=false;window.scrollTo(0,0);
 }
 function open(){
  if(opened||!categoryOpen)return;
  opened=true;window.PeaNative?.meshPrivacy?.(true);window.peaAppBack=back;
  $("communicator-menu").hidden=true;view.hidden=false;status(active?"Room active":"");refresh();showBluetoothState();window.scrollTo(0,0);
 }
 $("communicator-back").onclick=categoryBack;
 $("communicator-bluetooth").onclick=e=>{e.preventDefault();open();};
 // Light and audio Morse are separate foreground modes within Comms.
 const morseView=$("morse-view"),morseText=$("morse-text"),morseOutput=$("morse-output");
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,?!/-@",codes=[".-","-...","-.-.","-..",".","..-.","--.","....","..",".---","-.-",".-..","--","-.","---",".--.","--.-",".-.","...","-","..-","...-",".--","-..-","-.--","--..","-----",".----","..---","...--","....-",".....","-....","--...","---..","----.",".-.-.-","--..--","..--..","-.-.--","-..-.","-....-",".--.-."];
 let morseOpen=false,morseRx=false,morseSound=false,morseHz=20000,morseActive=false,morseToken=0,morseSamples=[],morsePermissionPending=false,morsePermissionTimer=0;
 function morseInput(){
  const text=morseText.value.normalize("NFD").replace(/\p{M}/gu,"").toUpperCase().trim().replace(/\s+/g," ");
  let units=0,space=0,parts=[];
  for(const c of text){
   if(c===" "){space=7;parts.push("/");continue;}
   const code=codes[alphabet.indexOf(c)];if(!code)return null;
   units+=space+code.length-1+[...code].reduce((n,c)=>n+(c==="."?1:3),0);
   parts.push(code);space=3;
  }
  return text&&text.length<=80&&units<=600?{text,code:parts.join(" "),units}:null;
 }
 function morseStatus(s=""){$("morse-status").textContent=s?t(s):"";}
 function morseControls(){
  const native=window.PeaNative,valid=morseInput();
  $("morse-code").textContent=valid?.code||"";$("morse-code").hidden=!valid;
  $("morse-count").textContent=morseText.value.length+"/80";$("morse-duration").textContent=!morseRx&&valid?Math.ceil(valid.units*.3)+" s":"";
  $("morse-tx").setAttribute("aria-pressed",String(!morseRx));$("morse-rx").setAttribute("aria-pressed",String(morseRx));
  $("morse-light").setAttribute("aria-pressed",String(!morseSound));$("morse-audio").setAttribute("aria-pressed",String(morseSound));
  $("morse-light").disabled=$("morse-audio").disabled=$("morse-tx").disabled=$("morse-rx").disabled=morseActive||morsePermissionPending;
  $("morse-frequency").hidden=!morseSound||!morseActive;
  $("morse-frequency").textContent=(morseHz/1000)+" kHz";
  $("morse-carriers").hidden=!morseSound;
  for(const b of $("morse-carriers").querySelectorAll("button")){b.disabled=morseActive||morsePermissionPending;b.setAttribute("aria-pressed",String(Number(b.dataset.hz)===morseHz));}
  $("morse-trace").hidden=!morseRx&&!morseActive;
  $("morse-progress").hidden=morseRx||!morseActive;
  $("morse-signal").setAttribute("aria-label",t(morseSound?"Audio signal":"Light signal"));
  $("morse-sender").hidden=morseRx;$("morse-receiver").hidden=!morseRx;
  $("morse-start").hidden=morseActive;$("morse-stop").hidden=!morseActive;
  $("morse-start").disabled=morsePermissionPending||!native?.morseStart||native.morseAvailable?.(morseRx,morseSound)===false||(!morseRx&&!valid);
  morseText.disabled=morseActive;
 }
 function stopMorse(clear=false){
  const was=morseActive;morseActive=false;morseToken++;
  if(was)window.PeaNative?.morseStop?.();
  morseSamples=[];$("morse-progress").firstElementChild.style.width="0%";$("morse-wave").setAttribute("d","M0 74 H320");$("morse-signal").classList.remove("signal");
  if(clear){morsePermissionPending=false;clearTimeout(morsePermissionTimer);morseText.value="";morseOutput.textContent="";morseStatus();}
  morseControls();
 }
 function morseBack(){
  if(!morseOpen)return false;stopMorse(true);morseOpen=false;morseView.hidden=true;$("communicator-menu").hidden=false;window.peaAppBack=categoryBack;window.scrollTo(0,0);return true;
 }
 $("communicator-morse").onclick=e=>{
  e.preventDefault();if(!categoryOpen||morseOpen)return;
  // Do not retain a Bluetooth session while using the optical tool.
  if(active||preparing||starting||fingerprint)stop();
  morseOpen=true;morseRx=false;morseSound=false;morseHz=20000;morseView.hidden=false;$("communicator-menu").hidden=true;window.peaAppBack=morseBack;morseStatus();morseControls();window.scrollTo(0,0);
 };
 $("morse-back").onclick=morseBack;
 function morseMedium(sound){if(morseActive||morsePermissionPending||morseSound===sound)return;stopMorse();morseSound=sound;morseOutput.textContent="";morseStatus();morseControls();}
 $("morse-light").onclick=()=>morseMedium(false);
 $("morse-audio").onclick=()=>morseMedium(true);
 for(const b of $("morse-carriers").querySelectorAll("button"))b.onclick=()=>{
  if(morseActive||morsePermissionPending)return;
  stopMorse();morseHz=Number(b.dataset.hz);morseOutput.textContent="";morseStatus();morseControls();
 };
 $("morse-tx").onclick=()=>{if(!morseActive){morseRx=false;morseStatus();morseControls();}};
 $("morse-rx").onclick=()=>{if(!morseActive){morseRx=true;morseStatus();morseControls();}};
 morseText.oninput=morseControls;
 $("morse-start").onclick=()=>{
  if(!morseOpen||morseActive||document.hidden)return;
  const native=window.PeaNative,valid=morseInput();
  if(!native?.morseStart||!morseRx&&!valid)return;
  if(!native.morseAllowed?.(morseRx,morseSound)){
   morseStatus("Permission required");morsePermissionPending=true;morseControls();
   clearTimeout(morsePermissionTimer);morsePermissionTimer=setTimeout(()=>{if(morsePermissionPending)stopMorse(true);},60000);
   native.morsePermission?.(morseRx,morseSound);return;
  }
  morseActive=true;morseSamples=[];morseOutput.textContent="";morseStatus(morseRx?(morseSound?"Preparing microphone":"Preparing camera"):"Sending");morseControls();
  native.morseStart(++morseToken,morseRx,morseRx?"":valid.text,morseSound,morseHz);
 };
 $("morse-stop").onclick=()=>{stopMorse();morseStatus("Stopped");};
 window.peaMorsePermission=()=>{morsePermissionPending=false;clearTimeout(morsePermissionTimer);if(morseOpen){morseStatus(window.PeaNative?.morseAllowed?.(morseRx,morseSound)?"Ready":"Permission required");morseControls();}};
 window.peaMorseUpdate=(id,data)=>{
  if(id!==morseToken||!morseActive||!morseOpen||document.hidden||!data)return;
  if(morseRx&&typeof data.text==="string")morseOutput.textContent=data.text.slice(0,2048);
  morseStatus(typeof data.state==="string"?data.state:"");
  const level=Number(data.level);if(Number.isFinite(level)){morseSamples.push(Math.max(0,Math.min(1,level)));morseSamples=morseSamples.slice(-80);$("morse-wave").setAttribute("d",morseSamples.map((x,i)=>(i?"L":"M")+(320-morseSamples.length*4+i*4)+" "+(74-x*64)).join(" "));}
  $("morse-signal").classList.toggle("signal",!!data.signal);
  if(Number.isFinite(data.progress))$("morse-progress").firstElementChild.style.width=Math.max(0,Math.min(100,data.progress))+"%";
  if(data.done){morseActive=false;morseControls();}
 };
 const morseBackground=window.peaMeasurementBackground;
 window.peaMeasurementBackground=(...args)=>{morseBackground?.(...args);if(morseOpen)stopMorse(!morsePermissionPending||morseActive);};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&morseOpen)stopMorse(!morsePermissionPending||morseActive);});
 window.addEventListener("pagehide",()=>{if(morseOpen)morseBack();});
 function generate(){
  if(!opened||preparing||starting||active||document.hidden)return;
  const n=window.PeaNative;if(!n?.meshPrepare){status("Android instrument access unavailable");return;}
  if(!n.meshAllowed?.()){status("Permission required");n.requestMeshPermission?.();return;}
  const radio=bluetoothState();
  if(radio==="off"){status("Enable Bluetooth");n.requestMeshBluetooth?.();return;}
  if(radio==="unavailable"){status("Bluetooth LE unavailable");return;}

  if(fingerprint){start();return;}
  preparing=true;status("Generating ephemeral key…");controls();n.meshPrepare(++token);
  watchdog=setTimeout(()=>{if(preparing)stop("Unable to generate session keys");},30000);
 }
 function start(){
  if(starting||active||!fingerprint)return;starting=true;status("Connecting…");controls();window.PeaNative.meshStart();
  watchdog=setTimeout(()=>{if(starting)stop("Bluetooth connection interrupted");},18000);
 }
 function append(d){
  if(typeof d.id!=="string"||!idPattern.test(d.id)||removed.has(d.id)||!known(d.room)||typeof d.text!=="string"||bytes(d.text)>320||d.mime&&!validMedia(d.mime,d.media))return;
  if(!d.room.startsWith("dm:")&&!aliasPattern.test(d.author))return;
  prune();if(history.some(m=>m.id===d.id))return;
  history.push({id:d.id,room:d.room,text:d.text,reply:idPattern.test(d.reply||"")?d.reply:"",mime:d.mime||"",media:d.media||"",author:d.author,own:!!d.own,received:performance.now()-Math.min(900000,Math.max(0,Number(d.age)||0)),time:Date.now()-Math.min(900000,Math.max(0,Number(d.age)||0))});prune();
  if(!d.own&&!(opened&&detail&&room===d.room))unread.set(d.room,Math.min(48,(unread.get(d.room)||0)+1));
  if(!d.own&&opened&&detail&&room===d.room&&d.room.startsWith("dm:")&&![...unread].some(([r,n])=>r.startsWith("dm:")&&n))window.PeaNative?.meshClearNotification?.();
  if(d.own&&pending&&d.room===pending.room&&d.text===pending.text&&(d.mime||"")===pending.mime){if(room===pending.room&&$("mesh-text").value.trim()===pending.text)$("mesh-text").value="";drafts.delete(pending.room);replyDrafts.delete(pending.room);reply="";attachment=null;composePreview();pending=null;}
  if(detail&&room===d.room)renderChat(!!d.own,!d.own);else if(!detail)options();controls();
 }
 window.peaMeshUpdate=(id,d)=>{
  if(id!==token||document.hidden||!d)return;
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
   const next=d.groups.filter(g=>g&&idPattern.test(g.id)&&Number.isInteger(g.members)&&g.members>=1&&g.members<=8).slice(0,8).map(g=>({id:g.id,members:g.members,owner:!!g.owner}));
   changed=changed||JSON.stringify(next)!==JSON.stringify(groups);groups=next;
  }
  if(Array.isArray(d.invitations)){
   const next=d.invitations.filter(i=>i&&idPattern.test(i.id)&&fpPattern.test(i.from)&&contacts.includes(i.from)&&Number.isInteger(i.members)&&i.members>=2&&i.members<=8).slice(0,8).map(i=>({id:i.id,from:i.from,members:i.members}));
   changed=changed||JSON.stringify(next)!==JSON.stringify(invitations);invitations=next;
  }
  if(typeof d.tapFingerprint==="string"){tap=fpPattern.test(d.tapFingerprint)?d.tapFingerprint:"";if(tap&&opened&&!$("mesh-pair-panel").open)$("mesh-pair-panel").showModal();}
  if(d.state==="Touched contact trusted"||d.state==="NFC verification expired"||d.state==="Member invited"){tap="";changed=true;}
  if(opened&&d.openRoom&&known(d.openRoom)&&!visible(d.openRoom))filter="private";
  if(opened&&d.openRoom&&visible(d.openRoom)){if(!pending&&!picking&&room!==d.openRoom){if(detail&&known(room))saveComposer();room=d.openRoom;restoreComposer();}if(!pending&&!picking)detail=true;changed=true;if($("mesh-group-panel").open)$("mesh-group-panel").close();selection.clear();}
  if(d.starting===true&&active)ready=false;
  if(d.ready===true){if(!active)$("mesh-link-state").textContent=t("Searching for nearby devices");ready=active=true;starting=false;clearTimeout(watchdog);watchdog=0;}
  else if(starting&&d.starting!==true&&d.state){starting=false;clearTimeout(watchdog);watchdog=0;}
  if(d.state&&!(filter!=="all"&&d.state==="New group invitation"))status(d.state);
  if(active&&Number.isInteger(d.nearby)&&d.nearby>=0&&d.nearby<=32){
   const label=d.recentExchange===true?t("Recent Bluetooth exchange completed"):d.nearby?d.nearby+" "+t(d.nearby===1?"nearby device detected":"nearby devices detected"):t("Searching for nearby devices");
   $("mesh-link-state").textContent=label;
  }

  if(pending&&["Room message limit reached","Message too long","Unable to send message"].includes(d.state))pending=null;
  if(changed)refresh();else{const count=history.length;prune();if(detail&&log.children.length!==history.filter(m=>m.room===room).length)renderChat();else if(!detail&&count!==history.length)options();controls();}
  if(opened&&d.sessionReady&&!active&&!starting&&fingerprint)start();
 };
 window.peaMeshPermission=()=>{if(opened&&!preparing&&!active){status(window.PeaNative?.meshAllowed?.()?"Tap Join Everyone":"Permission required");showBluetoothState();}};
 window.peaMeshBluetoothResult=showBluetoothState;
 function nfc(action){
  if(!fingerprint||!active||!window.PeaNative?.meshNfc)return;
  tap="";nfcMode=action;nfcActive=action!=="stop";$("mesh-nfc-status").textContent="";window.PeaNative.meshNfc(action,"contact","",token,++nfcRequest);controls();
 }
 window.peaMeshNfc=(id,request,state)=>{
  if(id!==token||request!==nfcRequest||!opened||!active||document.hidden)return;
  $("mesh-nfc-status").textContent=t(state);nfcActive=state==="Ready to share. Tap the receiving phone."||state==="Ready to receive. Tap the sharing phone."||state==="No compatible key received. Reposition both phones and retry.";controls();
 };
 function pairFor(id=""){
  inviteRoom=id;
  $("mesh-pair-title").textContent=t(id?"Add member":"Touch devices");
  if(!$("mesh-pair-panel").open)$("mesh-pair-panel").showModal();
 }
 $("mesh-pair").onclick=()=>pairFor();
 $("mesh-room-invite").onclick=()=>pairFor(room);
 $("mesh-add-member").onclick=()=>{$("mesh-room-details").close();pairFor(room);};
 const pairPanel=$("mesh-pair-panel");
 function endPair(){if(active&&(nfcActive||tap))nfc("stop");inviteRoom="";}
 $("mesh-pair-close").onclick=()=>{endPair();pairPanel.close();};
 pairPanel.addEventListener("cancel",endPair);
 pairPanel.addEventListener("close",()=>{if(!pairPanel.open)endPair();});
 $("mesh-share-nfc").onclick=()=>nfc("share");$("mesh-receive-nfc").onclick=()=>nfc("receive");$("mesh-nfc-stop").onclick=()=>nfc("stop");
 $("mesh-trust").onclick=()=>{if(tap&&active)window.PeaNative.meshTrustTap(tap,inviteRoom);};
 function setFilter(next){if(!pending){filter=next;detail=false;refresh();if($("mesh-filter-dialog").open)$("mesh-filter-dialog").close();}}
 const filters=["all","private","groups"];
 $("mesh-filter-prev").onclick=()=>setFilter(filters[(filters.indexOf(filter)+2)%3]);
 $("mesh-filter-next").onclick=()=>setFilter(filters[(filters.indexOf(filter)+1)%3]);
 $("mesh-filter-open").onclick=()=>{if(!$("mesh-filter-dialog").open)$("mesh-filter-dialog").showModal();};
 $("mesh-filter-close").onclick=()=>$("mesh-filter-dialog").close();
 AppUI.lightDismiss($("mesh-filter-dialog"));
 const filterControl=$("mesh-filter");let filterSwipe=null,filterSuppress=0;
 filterControl.addEventListener("pointerdown",e=>{if(e.isPrimary&&e.button===0)filterSwipe=[e.clientX,e.clientY];});
 filterControl.addEventListener("pointercancel",()=>{filterSwipe=null;});
 filterControl.addEventListener("pointerup",e=>{if(filterSwipe&&Math.abs(e.clientX-filterSwipe[0])>40&&Math.abs(e.clientY-filterSwipe[1])<30){setFilter(filters[(filters.indexOf(filter)+(e.clientX>filterSwipe[0]?2:1))%3]);filterSuppress=performance.now()+350;}filterSwipe=null;});
 filterControl.addEventListener("click",e=>{if(e.detail&&performance.now()<filterSuppress){e.preventDefault();e.stopPropagation();}},{capture:true});
 $("mesh-filter-open").addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setFilter(filters[(filters.indexOf(filter)+(e.key==="ArrowLeft"?2:1))%3]);}});
 for(const b of document.querySelectorAll(".morse-tabs button"))AppUI.explain(b,()=>b.textContent,"Choose the Morse medium, direction or carrier frequency before starting.");

 for(const b of $("mesh-filter-gallery").querySelectorAll("[data-filter]"))b.onclick=()=>setFilter(b.dataset.filter);
 $("mesh-notifications").onclick=()=>window.PeaNative?.requestMeshNotifications?.();
 window.peaMeshNotificationPermission=controls;
 $("mesh-new-group").onclick=()=>{groupChoices();if(!$("mesh-group-panel").open)$("mesh-group-panel").showModal();};
 $("mesh-group-close").onclick=()=>$("mesh-group-panel").close();
 $("mesh-group-panel").addEventListener("close",()=>{selection.clear();groupChoices();});
 $("mesh-create-group").onclick=()=>{if(ready)window.PeaNative.meshCreateGroup(JSON.stringify([...selection]));};
 $("mesh-leave").onclick=async()=>{const target=room,epoch=token;if(groups.some(g=>g.id===target)&&await AppUI.ask("Leave group?")&&room===target&&token===epoch&&active)window.PeaNative.meshLeaveGroup(target);};
 $("mesh-forget-contact").onclick=async()=>{const target=room,epoch=token;if(target.startsWith("dm:")&&await AppUI.ask("Forget contact and leave its groups?")&&room===target&&token===epoch&&active)window.PeaNative.meshRemoveContact(target.slice(3));};
 for(const event of ["copy","cut","paste","dragstart","drop","contextmenu"])view.addEventListener(event,e=>e.preventDefault());
 $("mesh-details").onclick=()=>{$("mesh-room-details").showModal();};
 $("mesh-details-close").onclick=()=>$("mesh-room-details").close();
 $("mesh-back").onclick=back;$("mesh-stop").onclick=async()=>{
  if(history.length||[...drafts.values()].some(Boolean)||$("mesh-text").value.trim()||attachment||reply){
   const ok=await AppUI.ask("End session?",null,{title:"End session",confirmLabel:"End session"});if(!ok)return;
  }
  stop();
 };$("mesh-generate").onclick=generate;
 $("mesh-reply-clear").onclick=()=>{reply="";composePreview();};
 $("mesh-attachment-clear").onclick=()=>{attachment=null;composePreview();};
 $("mesh-message-close").onclick=()=>$("mesh-message-dialog").close();
 $("mesh-message-dialog").addEventListener("close",()=>{actionMessage=null;});
 $("mesh-action-reply").onclick=()=>{const m=actionMessage;$("mesh-message-dialog").close();chooseReply(m);};
 $("mesh-action-delete").onclick=()=>{
  const m=actionMessage;$("mesh-message-dialog").close();if(!m)return;
  removed.add(m.id);history=history.filter(d=>d.id!==m.id);if(reply===m.id)reply="";
  window.PeaNative?.meshDeleteForMe?.(m.id,m.room);composePreview();renderChat();options();
 };
 $("mesh-attach").onclick=()=>{if(!$("mesh-attach-dialog").open)$("mesh-attach-dialog").showModal();};
 $("mesh-attach-close").onclick=()=>$("mesh-attach-dialog").close();
 for(const button of $("mesh-attach-dialog").querySelectorAll("[data-pick]"))button.onclick=()=>{
  $("mesh-attach-dialog").close();if(!active||!ready||pending||picking||!window.PeaNative?.meshPick)return;
  picking=true;controls();window.PeaNative.meshPick(button.dataset.pick,token);
 };
 window.peaMeshAttachment=(id,mime,media,error)=>{
  if(id!==token||!active||!picking)return;picking=false;
  if(error)status(error);
  if(validMedia(mime,media)){attachment={mime,media};composePreview();}controls();
 };
 $("mesh-compose").onsubmit=e=>{
  e.preventDefault();if(!active||!ready||pending||picking||!detail||!visible(room))return;
  const text=$("mesh-text").value.trim();if((!text&&!attachment)||bytes(text)>320){if(text)status("Message too long");return;}
  if(attachment&&text){status("Send attachment or text");return;}
  const mime=attachment?.mime||"",media=attachment?.media||"";
  pending={text,room,mime};controls();window.PeaNative.meshSend(text,room,reply,mime,media);
 };
 const entry=document.createElement("button"),label=document.createElement("span"),title=document.createElement("strong"),hint=document.createElement("small");
 entry.type="button";entry.dataset.communicator="";entry.setAttribute("aria-label",t("Comms"));title.textContent=t("Comms");hint.textContent=t("Bluetooth · Morse");label.append(title,hint);entry.append(AppIcons.svg("share-nodes"),label,AppIcons.svg("chevron-right"));entry.onclick=openCategory;$("instrument-list").append(entry);
 window.peaMeshForeground=available=>{if(!available&&(active||preparing||starting||fingerprint))stop();showBluetoothState();};
 const background=window.peaMeasurementBackground;window.peaMeasurementBackground=(controlledHandoff=false)=>{background?.();if(!(controlledHandoff===true&&picking&&!voice?.recorder)&&(opened||active||preparing||starting||fingerprint))stop();};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&(voice?.recorder||!picking)&&(opened||active||preparing||starting||fingerprint))stop();});window.addEventListener("pagehide",()=>{if(opened||active||preparing||starting||fingerprint)stop();if(opened)close();if(categoryOpen)categoryBack();});
})();
