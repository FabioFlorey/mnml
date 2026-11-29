"use strict";
(()=>{
 const $=id=>document.getElementById(id),t=tr,view=$("communicator-view"),log=$("mesh-messages");
 let opened=false,preparing=false,starting=false,active=false,ready=false,token=0,previousBack,watchdog=0,pending=null;
 let publicKey="",fingerprint="",contactKey="",contactFingerprint="",username="",members=0,memberKeys=[],contacts=[],groupReady=false,host=false,invite="",inviteRecipient="",preview="",previewRequest=0,nfcRequest=0,nfcActive=false;
 const generatedInvitations=new Set();
 const groupJoinReady=()=>groupReady&&members>0&&(!host||memberKeys.length===members&&memberKeys.every(fp=>generatedInvitations.has(fp)));
 const bytes=s=>new TextEncoder().encode(s).length;
 const keyPattern=/^-----BEGIN PGP PUBLIC KEY BLOCK-----[\s\S]+-----END PGP PUBLIC KEY BLOCK-----$/;
 const invitePattern=/^-----BEGIN PGP MESSAGE-----[\s\S]+-----END PGP MESSAGE-----$/;
 const fingerprintPattern=/^[a-f0-9]{40}$/;
 const aliasPattern=/^mnml-[a-f0-9]{12}$/;
 const formatted=fp=>fp.toUpperCase().match(/.{1,4}/g).join(" ");
 const list=x=>Array.isArray(x)?[...new Set(x.filter(fp=>typeof fp==="string"&&fingerprintPattern.test(fp)))].slice(0,7):[];
 const mode=()=>$("mesh-mode").value;
 function status(s){$("mesh-status").textContent=t(s);}
 function clearPreview(){preview="";previewRequest++;$("mesh-preview-fp").textContent="";}
 function fillOptions(el,keys,first,privateLabel=false){
  const value=el.value;
  el.replaceChildren();
  if(first!==null){const o=document.createElement("option");o.value="";o.textContent=t(first);el.append(o);}
  for(const key of keys){const o=document.createElement("option");o.value=key;o.textContent=(privateLabel?t("Private")+": ":"")+formatted(key);el.append(o);}
  if([...el.options].some(o=>o.value===value))el.value=value;
 }
 function sharingText(){
  if(mode()==="contact")return contactKey;
  if(mode()==="invite")return inviteRecipient===$("mesh-invite-recipient").value?invite:"";
  return publicKey;
 }
 function renderMode(){
  const m=mode(),isInvite=m==="invite",isContact=m==="contact",canShareInvite=isInvite&&host&&groupReady&&memberKeys.length>0;
  $("mesh-mode-hint").textContent=t(isContact?"Share your persistent identity only with contacts you trust. It is not broadcast in the room.":isInvite?"The host generates a separate encrypted invitation for each verified group member.":"Group public keys and usernames change each session.");
  $("mesh-invite-target").hidden=!canShareInvite;
  $("mesh-public-label").textContent=t(isInvite?"Encrypted invitation":isContact?"Your persistent public key":"Your public key");
  $("mesh-import-label").textContent=t(isInvite?"Received invitation":isContact?"Contact public key":"Participant public key");
  $("mesh-import").placeholder=t(isInvite?"Paste encrypted invitation":"Paste public key");
  $("mesh-public").value=sharingText();
  $("mesh-fingerprint-label").hidden=isInvite;$("mesh-fingerprint").hidden=isInvite;
  const fp=isContact?contactFingerprint:fingerprint;
  $("mesh-fingerprint").textContent=fp?formatted(fp):"";
  $("mesh-contact-management").hidden=!isContact;
  $("mesh-preview").hidden=isInvite;
  $("mesh-invite-accept").hidden=!isInvite||groupReady;
  $("mesh-trust").hidden=!preview||isInvite;
  $("mesh-preview-fp").hidden=!preview||isInvite;$("mesh-verify-hint").hidden=!preview||isInvite;
 }
 function controls(){
  $("mesh-setup").hidden=active;$("mesh-chat").hidden=!active;$("mesh-stop").hidden=!preparing&&!publicKey&&!starting&&!active;
  $("mesh-generate").hidden=!!publicKey;$("mesh-generate").disabled=preparing;
  $("mesh-keys").hidden=!publicKey;
  $("mesh-start").disabled=starting||!groupJoinReady();
  $("mesh-group-create").disabled=starting||groupReady||members<1;
  $("mesh-mode").disabled=starting;
  fillOptions($("mesh-invite-recipient"),memberKeys,null);
  fillOptions($("mesh-contact-remove-select"),contacts,null);
  fillOptions($("mesh-private-to"),contacts,"Entire room",true);
  renderMode();
  const isInvite=mode()==="invite",locked=mode()==="group"&&groupReady;
  for(const id of ["mesh-import","mesh-preview","mesh-receive-nfc"])$(id).disabled=starting||locked||(isInvite&&groupReady);
  $("mesh-copy").disabled=starting||!sharingText();
  $("mesh-share-nfc").disabled=starting||!sharingText();
  $("mesh-invite-generate").disabled=starting||!host||!memberKeys.length;
  $("mesh-invite-accept").disabled=starting||groupReady||members<1;
  $("mesh-trust").disabled=starting||locked;
  $("mesh-contact-remove").disabled=starting||!contacts.length;
  $("mesh-nfc-stop").hidden=!nfcActive;
  $("mesh-send").disabled=!ready||!!pending;$("mesh-text").disabled=!ready;
  $("mesh-private-to").disabled=!ready||!!pending;
  $("mesh-private-hint").hidden=!$("mesh-private-to").value;
  $("mesh-trusted").textContent=t("Trusted group keys")+": "+members+" · "+t("Saved private contacts")+": "+contacts.length;
  $("mesh-members").textContent=t("Trusted group keys")+": "+members;
  $("mesh-username").textContent=username;$("mesh-chat-name").textContent=username;
  $("mesh-group-state").textContent=t(groupReady?(host&&!groupJoinReady()?"Generate and send every invitation before joining.":"Group key ready. Membership is locked."):"Group key not yet established.");
 }
 function stop(reason="Stopped"){
  const was=preparing||starting||active||!!publicKey;
  preparing=starting=active=ready=false;token++;clearTimeout(watchdog);watchdog=0;pending=null;
  publicKey=fingerprint=contactKey=contactFingerprint=username=invite=inviteRecipient="";members=0;memberKeys=[];contacts=[];groupReady=host=false;
  clearPreview();generatedInvitations.clear();nfcRequest++;nfcActive=false;
  if(was)window.PeaNative?.meshStop?.();
  log.replaceChildren();for(const id of ["mesh-text","mesh-public","mesh-import"])$(id).value="";
  $("mesh-mode").value="group";$("mesh-fingerprint").textContent="";$("mesh-nfc-status").textContent="";status(reason);controls();
 }
 function close(){
  if(!opened)return false;
  stop();opened=false;view.hidden=true;$("instrument-menu").hidden=false;$("instrument-nav").hidden=false;window.peaAppBack=previousBack;return true;
 }
 function open(){
  if(opened)return;if(tool)closeTool();opened=true;previousBack=window.peaAppBack;window.peaAppBack=close;
  $("instrument-menu").hidden=true;$("instrument-nav").hidden=true;view.hidden=false;status("");controls();window.scrollTo(0,0);
 }
 function generate(){
  if(!opened||preparing||publicKey||document.hidden)return;
  const n=window.PeaNative;if(!n?.meshPrepare){status("Android instrument access unavailable");return;}
  if(!n.meshAllowed?.()){status("Permission required");n.requestMeshPermission?.();return;}
  preparing=true;status("Generating ephemeral key…");controls();n.meshPrepare(++token);
  watchdog=setTimeout(()=>{if(preparing)stop("Unable to load or generate identity");},30000);
 }
 function start(){
  if(!opened||starting||active||!publicKey||!groupJoinReady()||document.hidden)return;
  starting=true;nfcActive=false;nfcRequest++;$("mesh-nfc-status").textContent="";status("Connecting…");controls();window.PeaNative.meshStart();
  watchdog=setTimeout(()=>{if(starting)stop("Bluetooth connection interrupted");},18000);
 }
 function prune(){
  const cutoff=performance.now()-900000;
  for(const node of [...log.children])if(Number(node.dataset.received)<cutoff)node.remove();
  while(log.children.length>48)log.firstElementChild.remove();
 }
 function append(d){
  if(typeof d.id!=="string"||!/^[a-f0-9]{64}$/.test(d.id)||typeof d.text!=="string"||bytes(d.text)>320)return;
  const dm=d.privateMessage===true;
  if(dm&&(!fingerprintPattern.test(d.contact)||!contacts.includes(d.contact)))return;
  if(!dm&&!aliasPattern.test(d.author))return;
  prune();if([...log.children].some(n=>n.dataset.id===d.id))return;
  const row=document.createElement("article"),meta=document.createElement("div"),p=document.createElement("p");
  row.className="mesh-message"+(d.own?" own":"")+(dm?" private":"");row.dataset.id=d.id;row.dataset.received=String(performance.now());
  const who=dm?t("Private")+" · "+formatted(d.contact):(d.own?t("You"):d.author);
  meta.className="mesh-message-meta";meta.textContent=who+" · "+new Date().toLocaleTimeString(PeaLanguage.locale(),{hour:"2-digit",minute:"2-digit"});
  p.textContent=d.text;row.append(meta,p);log.append(row);prune();log.scrollTop=log.scrollHeight;
  if(d.own&&pending&&pending.text===d.text&&pending.recipient===(dm?d.contact:"")){if($("mesh-text").value.trim()===pending.text)$("mesh-text").value="";pending=null;controls();}
 }
 window.peaMeshUpdate=(id,d)=>{
  if(id!==token||!opened||document.hidden||!d)return;
  if(d.done){stop(d.state||"Stopped");return;}
  if(d.publicKey&&preparing){
   if(typeof d.publicKey!=="string"||!keyPattern.test(d.publicKey.trim())||!fingerprintPattern.test(d.fingerprint)||typeof d.contactKey!=="string"||!keyPattern.test(d.contactKey.trim())||!fingerprintPattern.test(d.contactFingerprint)||!aliasPattern.test(d.username)){stop("Invalid public key");return;}
   preparing=false;clearTimeout(watchdog);watchdog=0;publicKey=d.publicKey;fingerprint=d.fingerprint;contactKey=d.contactKey;contactFingerprint=d.contactFingerprint;username=d.username;
  }
  if(d.id){if(active)append(d);return;}
  if(Number.isInteger(d.previewRequest)){
   if(d.previewRequest!==previewRequest||d.keyType!==mode())return;
   preview=typeof d.preview==="string"&&fingerprintPattern.test(d.preview)?d.preview:"";
   $("mesh-preview-fp").textContent=preview?formatted(preview):"";
  }
  if(d.imported&&d.keyType===mode()){$("mesh-import").value="";clearPreview();}
  if(Array.isArray(d.memberKeys))memberKeys=list(d.memberKeys);
  if(Array.isArray(d.contacts))contacts=list(d.contacts);
  if(Number.isInteger(d.members)&&d.members>=0&&d.members<8)members=d.members;
  if(typeof d.groupReady==="boolean")groupReady=d.groupReady;
  if(typeof d.host==="boolean")host=d.host;
  if(d.invitedBy){$("mesh-import").value="";clearPreview();}
  if(typeof d.invite==="string"&&invitePattern.test(d.invite.trim())&&memberKeys.includes(d.inviteRecipient)){invite=d.invite;inviteRecipient=d.inviteRecipient;generatedInvitations.add(inviteRecipient);}
  if(d.ready===true){ready=active=true;starting=false;clearTimeout(watchdog);watchdog=0;}
  else if(starting&&d.starting!==true&&d.state){starting=false;clearTimeout(watchdog);watchdog=0;}
  if(d.state)status(d.state);
  if(pending&&["Room message limit reached","Message too long","Unable to send message"].includes(d.state))pending=null;
  prune();controls();
 };
 window.peaMeshPermission=()=>{if(opened&&!preparing&&!publicKey)status(window.PeaNative?.meshAllowed?.()?"Tap Create session":"Permission required");};
 async function copy(){
  const value=sharingText();if(!value||starting)return;
  try{await navigator.clipboard.writeText(value);if(opened)status("Copied");}
  catch{if(opened)prompt(t("Copy"),value);}
 }
 function inspect(){
  clearPreview();const key=$("mesh-import").value.trim();
  if(!keyPattern.test(key)||bytes(key)>2048){status("Invalid public key");controls();return;}
  if(!publicKey||starting||mode()==="invite"||(mode()==="group"&&groupReady))return;
  window.PeaNative.meshPreview(mode(),key,previewRequest);controls();
 }
 function trust(){
  const key=$("mesh-import").value.trim();
  if(preview&&publicKey&&!starting&&keyPattern.test(key)&&mode()!=="invite")window.PeaNative.meshImport(mode(),key,preview);
 }
 function nfc(action){
  if(!publicKey||starting||active)return;
  if(!window.PeaNative?.meshNfc){status("NFC exchange unavailable");return;}
  nfcActive=action!=="stop";$("mesh-nfc-status").textContent="";window.PeaNative.meshNfc(action,mode(),$("mesh-invite-recipient").value,token,++nfcRequest);controls();
 }
 window.peaMeshNfc=(id,request,state,key)=>{
  if(id!==token||request!==nfcRequest||!opened||starting||active||document.hidden)return;
  $("mesh-nfc-status").textContent=t(state);
  nfcActive=state==="Ready to share. Tap the receiving phone."||state==="Ready to receive. Tap the sharing phone.";
  if(key&&typeof key==="string"&&bytes(key)<=2048){
   $("mesh-import").value=key;
   if(mode()!=="invite")inspect();else if(!invitePattern.test(key.trim()))status("Invalid group invitation");
  }
  controls();
 };
 $("mesh-mode").onchange=()=>{if(nfcActive)nfc("stop");$("mesh-import").value="";clearPreview();controls();};
 $("mesh-invite-recipient").onchange=()=>{if(nfcActive)nfc("stop");controls();};
 $("mesh-private-to").onchange=controls;
 $("mesh-group-create").onclick=()=>{if(!groupReady&&members>0&&!starting){if(nfcActive)nfc("stop");window.PeaNative.meshCreateGroup();}};
 $("mesh-invite-generate").onclick=()=>{if(host&&!starting){if(nfcActive)nfc("stop");window.PeaNative.meshInvitation($("mesh-invite-recipient").value);}};
 $("mesh-invite-accept").onclick=()=>{
  const text=$("mesh-import").value.trim();
  if(groupReady||starting||!invitePattern.test(text)||bytes(text)>2048){status("Invalid group invitation");return;}
  if(nfcActive)nfc("stop");window.PeaNative.meshAcceptInvitation(text);
 };
 $("mesh-contact-remove").onclick=()=>{const fp=$("mesh-contact-remove-select").value;if(fp&&contacts.includes(fp)&&!starting)window.PeaNative.meshRemoveContact(fp);};
 $("mesh-back").onclick=close;$("mesh-stop").onclick=()=>stop();$("mesh-start").onclick=start;$("mesh-generate").onclick=generate;
 $("mesh-copy").onclick=copy;$("mesh-preview").onclick=inspect;$("mesh-trust").onclick=trust;$("mesh-import").addEventListener("input",()=>{clearPreview();controls();});
 $("mesh-share-nfc").onclick=()=>nfc("share");$("mesh-receive-nfc").onclick=()=>nfc("receive");$("mesh-nfc-stop").onclick=()=>nfc("stop");
 $("mesh-compose").onsubmit=e=>{
  e.preventDefault();if(!active||!ready||pending)return;
  const text=$("mesh-text").value.trim(),recipient=$("mesh-private-to").value;
  if(!text||bytes(text)>320){status("Message too long");return;}
  if(recipient&&!contacts.includes(recipient)){status("Unknown contact");return;}
  pending={text,recipient};controls();window.PeaNative.meshSend(text,recipient);
 };
 const entry=document.createElement("button"),label=document.createElement("span"),title=document.createElement("strong"),hint=document.createElement("small");
 entry.type="button";entry.dataset.communicator="";title.textContent=t("Communicator");hint.textContent=t("Bluetooth mesh · Offline messages");label.append(title,hint);entry.append(AppIcons.svg("share-nodes"),label,AppIcons.svg("chevron-right"));entry.onclick=open;$("instrument-list").append(entry);
 function suspend(){
  if(!opened)return;
  if(active||starting||preparing){stop();return;}
  if(publicKey){nfcActive=false;nfcRequest++;$("mesh-nfc-status").textContent="";status("Setup retained for a short text exchange.");controls();}
 }
 window.peaMeshForeground=available=>{
  if(opened&&publicKey&&!active&&!available)stop("Setup expired. Create a new session.");
 };
 const background=window.peaMeasurementBackground;window.peaMeasurementBackground=()=>{background?.();suspend();};
 document.addEventListener("visibilitychange",()=>{if(document.hidden)suspend();});window.addEventListener("pagehide",()=>{if(opened)close();});
})();
