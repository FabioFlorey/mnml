"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const hint="Tap scan, then hold the tag still. Normal scanning includes accessible memory on supported chips.",storageKey="pea-nfc-library-v1";
 let mode="read",active=false,history=[],selected=-1,records=[],editing=-1,library=[],libraryError="";
 const info=$("tag-info"),format=$("ndef-format"),value=$("ndef-text"),title=$("ndef-title"),replace=$("replace-existing"),initialize=$("format-tag");
 const examples={text:["Text","Enter text"],url:["URL","https://example.org"],email:["Email","name@example.org"],phone:["Phone number","+39000000000"],sms:["Phone number","+39000000000"],geo:["Latitude, longitude","45.0,9.0"],contact:["vCard","BEGIN:VCARD\nVERSION:3.0\nFN:Example\nEND:VCARD"],poster:["URL","https://example.org"]};
 const status=()=>$(mode==="read"?"read-status":mode==="library"?"library-status":"compose-status");
 function say(text){
  status().textContent=tr(text);
  if(mode==="read")syncReadKind();
 }
 function syncReadKind(){
  const kind=$("read-records").querySelector(".nfc-result-kind");
  if(kind)kind.hidden=history.length>1||$("read-status").textContent===tr("Detected ·")+" "+history[selected]?.kind;
 }
 function nativeResult(result){const data=JSON.parse(result);if(data.error)throw Error(data.error);return data;}
 const describe=data=>nativeResult(PeaNative.ndefDescribe(data));
 const combined=()=>nativeResult(PeaNative.ndefCombine(JSON.stringify(records.map(r=>r.data))));
 const bytes=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0));
 const base64=data=>{let s="";for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192));return btoa(s);};
 const hex=data=>Array.from(bytes(data),n=>n.toString(16).padStart(2,"0").toUpperCase()).join(" ");
 function element(tag,text,cls){const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;}
 const purpose={
 Read:"Read NFC tags and inspect their accessible data.",
 Write:"Compose an NDEF message and write it to a compatible tag.",
 Emulate:"Present the composed message as a read-only Type 4 NDEF tag.",
 Library:"Browse saved tags and NDEF messages. Hold an item for its actions.",
 "Move record up":"Move this record one position earlier in the message.",
 "Move record down":"Move this record one position later in the message.",
 "Edit record":"Edit the contents of this NDEF record.",
 "Remove record":"Remove this record from the draft message.",
 "Inspect saved tag":"Open the saved tag for inspection without scanning again.",
 "Use saved NDEF in editor":"Load the saved NDEF message into the editor.",
 "Export saved item":"Export the saved NDEF message or readable tag information to a file.",
 "Delete saved item":"Remove the selected saved item after confirmation.",
 "Close":"Dismiss the current dialog without changing data."
 };
 function explainCommand(node,label,body){
  AppUI.explain(node,label,body);
  if(node.tagName!=="BUTTON")return;
  const proxy=element("span",null,"nfc-disabled-help");node.before(proxy);proxy.append(node);
  AppUI.explain(proxy,label,()=>tr(body)+" "+tr("This action is currently unavailable."));
  const sync=()=>{proxy.hidden=node.hidden;
   if(node.disabled){proxy.tabIndex=0;proxy.setAttribute("role","button");proxy.setAttribute("aria-label",node.getAttribute("aria-label")||tr(label));}
   else{proxy.removeAttribute("tabindex");proxy.removeAttribute("role");proxy.removeAttribute("aria-label");}};
  new MutationObserver(sync).observe(node,{attributes:true,attributeFilter:["disabled","hidden","aria-label"]});sync();
  proxy.addEventListener("keydown",e=>{if(node.disabled&&e.target===proxy&&["Enter"," "].includes(e.key)){e.preventDefault();proxy.dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));}});
  return proxy;
 }
 function button(icon,label,action,disabled=false){const node=element("button");node.type="button";AppIcons.set(node,icon,label);node.disabled=disabled;node.onclick=action;if(purpose[label])AppUI.explain(node,label,purpose[label]);return node;}
 function report(action){try{const value=action();value?.catch?.(e=>say(e.message||"Unable to process NDEF."));return value;}catch(e){say(e.message||"Unable to process NDEF.");}}
 const isUrl=()=>["url","poster"].includes(format.value);
 const draftText=()=>value.value.trim()===AppUI.urlPrefix&&isUrl()?"":value.value.trim();
 function fields(){const [label,hint]=examples[format.value];$("ndef-label").textContent=tr(label);value.placeholder=isUrl()?"":tr(hint);value.inputMode=isUrl()?"url":format.value==="email"?"email":["phone","sms"].includes(format.value)?"tel":"text";$("ndef-title-field").hidden=format.value!=="poster";controls();}
 function readyRecord(){return !!draftText()&&(format.value!=="poster"||!!title.value.trim());}
 AppUI.urlField(value);
 function controls(){
  const current=history[selected],has=!!current;
  $("read-start").setAttribute("aria-disabled",String(active));$("read-stop").disabled=!active;$("read-stop").hidden=!active;$("continuous").disabled=active;$("identify-only").disabled=active;
  for(const id of ["read-copy","read-save","read-export","read-clear"])$(id).disabled=!has||active;
  $("read-edit").disabled=!current?.message||active;
  $("scan-history").disabled=active;$("scan-history-field").hidden=history.length<2;
  syncReadKind();$("read-result").hidden=!has;$("read").classList.toggle("has-result",has);
  $("compose-start").disabled=active||(!records.length&&!readyRecord())||(editing>=0&&!readyRecord());
  $("compose-stop").disabled=!active;$("compose-stop").hidden=!active;$("compose-start").hidden=active;
  value.disabled=format.disabled=title.disabled=replace.disabled=initialize.disabled=active;
  $("add-record").disabled=active||!readyRecord();$("cancel-record").hidden=editing<0;$("cancel-record").disabled=active;
  $("new-message").disabled=$("import-message").disabled=active;
  $("save-message").disabled=$("export-message").disabled=active||(!records.length&&!readyRecord());
  for(const b of $("compose-records").querySelectorAll("button"))b.disabled=active||b.dataset.disabled==="true";
 }
 function fieldsReset(){editing=-1;value.value=isUrl()?AppUI.urlPrefix:"";title.value="";AppIcons.set($("add-record"),"plus","Add record",true);fields();}
 function recordView(record,i,actions){
  const card=element("article",null,"nfc-record");
  const heading=element("div",null,"nfc-record-heading");
  heading.append(element("strong",(i+1)+". "+tr(record.label)));
  if(actions)heading.append(actions);
  card.append(heading);
  if(record.title)card.append(element("p",record.title,"nfc-record-text"));
  if(record.text)card.append(element("p",record.text,"nfc-record-text"));
  const details=element("details");details.append(element("summary",tr("Record details")+" · "+bytes(record.payload).length+" "+tr(bytes(record.payload).length===1?"byte":"bytes")));
  details.addEventListener("toggle",()=>{
   if(!details.open||details.childElementCount>1)return;
   const box=element("textarea");box.readOnly=true;box.rows=5;box.className="nfc-hex";box.value="TNF: "+record.tnf+"\nType: "+hex(record.type)+"\nID: "+hex(record.id)+"\nPayload:\n"+hex(record.payload);
   details.append(box);
  });card.append(details);return card;
 }
 function renderRead(){
  const current=history[selected],list=$("scan-history");
  list.replaceChildren(...history.map((item,i)=>{const opt=element("option",item.kind+" · "+(item.uid||tr("No identifier")));opt.value=i;return opt;}));list.value=String(selected);
  const fullInfo=current?.info||"",memoryAt=fullInfo.search(/\n(?:Readable Type 2 memory|ISO 15693 system information)/);
  info.value=memoryAt<0?fullInfo:fullInfo.slice(0,memoryAt).trimEnd();
  const target=$("read-records");target.replaceChildren();$("tag-details").open=false;
  if(current)target.append(element("p",current.kind,"nfc-result-kind"));
  if(current?.message)current.message.records.forEach((r,i)=>target.append(recordView(r,i)));
  if(memoryAt>=0){
   const memory=element("details",null,"nfc-memory");memory.open=!current.message;
   memory.append(element("summary",tr("Readable memory · hex / ASCII")));
   const box=element("textarea");box.className="nfc-hex";box.rows=12;box.readOnly=true;box.setAttribute("aria-label",tr("Readable tag memory"));box.value=fullInfo.slice(memoryAt).trim();memory.append(box);target.append(memory);
  }
  if(current?.message){
   const details=element("details");details.append(element("summary",tr("Complete NDEF hex")+" · "+current.message.size+" "+tr(current.message.size===1?"byte":"bytes")));details.addEventListener("toggle",()=>{if(details.open&&details.childElementCount===1){const box=element("textarea");box.className="nfc-hex";box.rows=6;box.readOnly=true;box.value=hex(current.message.data);details.append(box);}});target.append(details);
  }controls();
 }
 function renderCompose(){
  const target=$("compose-records");target.replaceChildren();
  records.forEach((r,i)=>{
   const actions=element("div",null,"nfc-record-actions");
   for(const [icon,label,fn,disabled] of [
    ["arrow-up","Move record up",()=>move(i,-1),i===0],
    ["arrow-down","Move record down",()=>move(i,1),i===records.length-1],
    ["pen","Edit record",()=>edit(i),!examples[r.format]],
    ["trash-can","Remove record",async()=>{if(editing>=0||draftText()){if(!(await AppUI.ask("Discard the unfinished record?")))return;}records.splice(i,1);fieldsReset();renderCompose();},false]
   ]){const b=button(icon,label,fn,disabled);b.dataset.disabled=String(disabled);actions.append(b);explainCommand(b,label,purpose[label]);}
   target.append(recordView(r,i,actions));
  });
  let size="";if(records.length){try{const m=combined();size=m.records.length+" "+tr(m.records.length===1?"record":"records")+" · "+m.size+" "+tr(m.size===1?"byte":"bytes");}catch(e){size=e.message;}}
  $("message-size").textContent=size;controls();
 }
 async function move(i,delta){const j=i+delta;if(j<0||j>=records.length)return;if(editing>=0||draftText()){if(!(await AppUI.ask("Discard the unfinished record?")))return;}[records[i],records[j]]=[records[j],records[i]];fieldsReset();renderCompose();}
 async function edit(i){const r=records[i];if(!examples[r.format])return;if((editing>=0||draftText()||title.value.trim())&&!(await AppUI.ask("Discard the unfinished record?")))return;editing=i;format.value=r.format;value.value=r.text;title.value=r.title;AppIcons.set($("add-record"),"check","Update record",true);fields();value.focus();}
 function addRecord(){
  if(!readyRecord())throw Error("Complete the record first.");
  const m=nativeResult(PeaNative.ndefEncode(format.value,value.value,title.value));
  const next=records.slice();if(editing>=0)next.splice(editing,1,...m.records);else next.push(...m.records);
  nativeResult(PeaNative.ndefCombine(JSON.stringify(next.map(r=>r.data))));
  records=next;fieldsReset();renderCompose();
 }
 function prepare(){if(readyRecord())addRecord();else if(draftText()||editing>=0)throw Error("Complete or cancel the record first.");return combined();}
 async function loadDraft(message){
  if((records.length||draftText())&&!(await AppUI.ask("Replace the current NDEF draft?")))return false;
  records=message.records.slice();fieldsReset();renderCompose();return true;
 }
 function view(){
  const next=["write","emulate","library"].includes(location.hash.slice(1))?location.hash.slice(1):"read";
  if(mode!==next){if(active)PeaNative.stopNfc();active=false;$("read-status").textContent=history.length?"":tr(hint);$("compose-status").textContent="";replace.checked=initialize.checked=false;}
  mode=next;
  $("read").hidden=mode!=="read";$("compose").hidden=mode!=="write"&&mode!=="emulate";$("library").hidden=mode!=="library";
  $("write-options").hidden=mode!=="write";$("emulate-description").hidden=mode!=="emulate";
  AppIcons.set($("compose-start"),mode==="write"?"pen":"play",mode==="write"?"Write tag":"Start emulation",true);
  for(const name of ["read","write","emulate","library"]){const link=document.querySelector('[data-view="'+name+'"]');if(name===mode)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");}
  $("nfc-view-title").textContent=tr({read:"Read",write:"Write",emulate:"Emulate",library:"Library"}[mode]);
  if(mode==="library")renderLibrary();controls();
 }
 function remember(scan){
  const last=history.at(-1);
  if(last&&last.uid===scan.uid&&last.info===scan.info&&last.message?.data===scan.message?.data){selected=history.length-1;}
  else{history.push(scan);if(history.length>100)history.shift();selected=history.length-1;}
  $("scan-help").hidden=true;$("scan-help").open=false;
  renderRead();
  document.querySelector(".nfc-read-content").scrollTop=0;
 }
 window.peaNfcEvent=(state,message)=>{
  if(state==="result"||state==="scan"){
   if(mode!=="read")return;
   active=state==="scan";
   report(()=>{const scan=nativeResult(message);if(typeof scan.info!=="string")throw Error("Invalid scan result.");remember(scan);say(active?tr("Scanning ·")+" "+history.length+" "+tr(history.length===1?"tag":"tags"):history.length>1?"":tr("Detected ·")+" "+scan.kind);});
  }else if(state==="suspended"){active=false;replace.checked=initialize.checked=false;say("");}
  else if(state==="clear"){$("scan-help").hidden=false;active=false;history=[];selected=-1;records=[];fieldsReset();renderRead();renderCompose();say("");}
  else{
   if(mode==="read"&&(state==="reading"||state==="error"))$("scan-help").hidden=false;
   active=["reading","emulating","writing"].includes(state);say(message);
   if(!active&&mode==="write")replace.checked=initialize.checked=false;
  }
  controls();
 };
 function clearResult(){$("scan-help").hidden=false;history=[];selected=-1;renderRead();say(hint);}
 window.peaAppBack=()=>{if(active){PeaNative.stopNfc();return true;}if((mode==="write"||mode==="emulate")&&(editing>=0||draftText()||title.value.trim())){if(!document.querySelector("dialog[open]"))AppUI.ask("Discard the unfinished record?").then(ok=>{if(ok)fieldsReset();});return true;}if(mode!=="read"){location.replace("#read");return true;}if(history.length){clearResult();return true;}return false;};
 $("read-start").onclick=()=>{if(active)return;active=true;controls();PeaNative.readNfc($("continuous").checked,$("identify-only").checked);};
 $("read-stop").onclick=$("compose-stop").onclick=()=>PeaNative.stopNfc();
 $("read-clear").onclick=clearResult;
 $("scan-history").onchange=()=>{selected=Number($("scan-history").value);say("");renderRead();};
 $("read-copy").onclick=async()=>{const current=history[selected];if(!current)return;try{await navigator.clipboard.writeText(current.info+(current.message?"\n\n"+current.message.records.map(r=>r.label+"\n"+(r.text||hex(r.payload))).join("\n\n"):""));}catch{$("tag-details").open=true;info.focus();info.select();}};
 async function download(data,name){try{if(await AppUI.download(data,name))say("Saved.");}catch(e){say(e.message);}}
 function exportTag(item){if(item.data)download(new Blob([bytes(item.data)],{type:"application/octet-stream"}),"tag.ndef");else download(new Blob([item.info],{type:"text/plain"}),"tag.txt");}
 function store(next){
  try{localStorage.setItem(storageKey,JSON.stringify(next));library=next;libraryError="";return true;}
  catch{say("Unable to save: local storage is full or unavailable.");return false;}
 }
 try{const parsed=JSON.parse(localStorage.getItem(storageKey)||"[]");if(!Array.isArray(parsed))throw Error();library=parsed.filter(x=>x&&typeof x.name==="string"&&typeof x.id==="string"&&typeof x.info==="string"&&typeof x.data==="string");}catch{libraryError="Unable to load saved NFC items.";}
 async function saveItem(item,defaultName){
  const name=await AppUI.ask("Save as",defaultName);if(!name?.trim())return;
  if(store([...library,{id:crypto.randomUUID(),name:name.trim(),date:Date.now(),info:item.info||"",data:item.data||"",kind:item.kind||"NDEF message",uid:item.uid||""}]))say("Saved to library.");
 }
 const savedActions=element("dialog",null,"nfc-saved-actions");
 savedActions.setAttribute("aria-label",tr("Saved item actions"));
 const savedHead=element("div",null,"app-dialog-head"),savedTitle=element("h2"),savedButtons=element("div",null,"nfc-saved-buttons");
 savedHead.append(savedTitle,button("xmark","Close",()=>savedActions.close()));savedActions.append(savedHead,savedButtons);document.body.append(savedActions);AppUI.lightDismiss(savedActions);
 savedActions.addEventListener("close",()=>{if(!savedActions.open){savedTitle.textContent="";savedButtons.replaceChildren();}});
 function inspectSaved(item){
  report(()=>{remember({uid:item.uid||"",kind:item.name,info:item.info||"Saved NDEF message",message:item.data?describe(item.data):null});location.hash="read";});
 }
 function savedMenu(item){
  if(savedActions.open||mode!=="library")return;
  savedTitle.textContent=item.name;
  const action=(icon,label,fn,disabled=false)=>{
   const b=button(icon,label,()=>{savedActions.close();report(fn);},disabled);
   AppIcons.set(b,icon,label,true);return b;
  };
  savedButtons.replaceChildren(
   action("inspect","Inspect saved tag",()=>inspectSaved(item)),
   action("pen","Use saved NDEF in editor",async()=>{if(await loadDraft(describe(item.data)))location.hash="write";},!item.data),
   action("file-export","Export saved item",()=>exportTag(item)),
   action("trash-can","Delete saved item",async()=>{if((await AppUI.ask("Delete this saved item?"))&&store(library.filter(x=>x.id!==item.id)))renderLibrary();})
  );savedActions.showModal();
 }
 function renderLibrary(){
  const list=$("saved-tags");list.replaceChildren();$("library-status").textContent=tr(libraryError||(!library.length?"No saved tags or messages.":""));
  for(const item of library.slice().reverse()){
   const row=element("article",null,"nfc-library-entry"),link=element("button",null,"nfc-library-row"),label=element("span"),name=element("span",item.name,"app-list-title"),meta=element("span",tr(item.kind)+" · "+new Date(item.date).toLocaleString(PeaLanguage.locale()),"app-list-meta");
   link.type="button";label.append(name,meta);link.append(AppIcons.svg("nfc"),label,AppIcons.svg("chevron-right"));link.onclick=()=>inspectSaved(item);
   AppUI.holdAction(link,()=>savedMenu(item));row.append(link);list.append(row);
  }
 }
 $("read-save").onclick=()=>{const item=history[selected];if(item)saveItem({...item,data:item.message?.data||""},item.kind);};
 $("read-edit").onclick=()=>report(async()=>{const m=history[selected]?.message;if(m&&await loadDraft(m))location.hash="write";});
 $("read-export").onclick=()=>{const item=history[selected];if(item)exportTag({...item,data:item.message?.data||""});};
 $("add-record").onclick=()=>report(addRecord);$("cancel-record").onclick=fieldsReset;
 value.oninput=title.oninput=controls;format.onchange=()=>{if(isUrl()&&!value.value)value.value=AppUI.urlPrefix;else if(!isUrl()&&value.value===AppUI.urlPrefix)value.value="";fields();};
 $("new-message").onclick=async()=>{if((records.length||draftText())&&!(await AppUI.ask("Discard the current NDEF draft?")))return;records=[];fieldsReset();renderCompose();say("");};
 $("import-message").onclick=()=>$("ndef-file").click();
 $("ndef-file").onchange=async()=>{const file=$("ndef-file").files[0];$("ndef-file").value="";if(!file)return;try{if(file.size<1||file.size>65534)throw Error("NDEF file must contain 1–65534 bytes.");const m=describe(base64(new Uint8Array(await file.arrayBuffer())));if(await loadDraft(m))say("Imported "+m.records.length+" records.");}catch(e){say(e.message);}};
 $("save-message").onclick=()=>report(()=>{const m=prepare();saveItem({data:m.data},"NDEF message");});
 $("export-message").onclick=()=>report(()=>exportTag({data:prepare().data}));
 $("compose-start").onclick=()=>report(async()=>{
  if(active)return;const m=prepare();
  if(mode==="write"){
   const init=initialize.checked,overwrite=replace.checked;
   if(init&&!(await AppUI.ask("Format an unformatted tag? Existing data may be lost.")))return;
   if(overwrite&&!(await AppUI.ask("Replace the existing NDEF message on the next tag?")))return;
   if(mode!=="write"||active||document.hidden||init!==initialize.checked||overwrite!==replace.checked||draftText()||editing>=0||combined().data!==m.data)return;
   active=true;controls();PeaNative.writeNdef(m.data,overwrite,init);
  }else if(mode==="emulate"){
   if(m.size>2048)throw Error("Emulation supports NDEF messages up to 2048 bytes.");
   active=true;controls();PeaNative.emulateNdef(m.data);
  }
 });
 const commands={
  "read-start":["Scan NFC tag or card","Start reading NFC data. Continuous scanning and chip identification follow the selected options."],
  "read-stop":["Stop reading","Stop the active NFC reader."],
  "read-copy":["Copy result","Copy the selected tag information and NDEF content."],
  "read-save":["Save scanned tag","Save the selected scan to the local library."],
  "read-edit":["Use NDEF in editor","Load the selected tag's NDEF message into the editor."],
  "read-export":["Export tag data","Export the selected message as NDEF or its readable information as text."],
  "read-clear":["Clear result","Clear the temporary scan history without deleting saved tags."],
  "new-message":["New message","Start a new NDEF draft after confirming discarded edits."],
  "import-message":["Import NDEF file","Open a local NDEF file in the editor."],
  "save-message":["Save message","Save the composed NDEF message to the local library."],
  "export-message":["Export NDEF file","Export the complete composed NDEF message to a file."],
  "add-record":["Add record","Add or update the current record in the draft message."],
  "cancel-record":["Cancel record edit","Discard the unfinished record edit."],
  "compose-start":["Start","Write the message to a compatible tag or start read-only Type 4 emulation according to the current view."],
  "compose-stop":["Stop","Stop the active NFC write or emulation operation."],
  "theme":["Switch theme","Switch between the available application themes."]
 };
 for(const nav of document.querySelectorAll(".nfc-nav button")){
  const label=nav.dataset.faLabel;nav.onclick=()=>location.hash=nav.dataset.view;AppUI.explain(nav,label,purpose[label]);
 }
 for(const [id,[label,body]] of Object.entries(commands)){
  const node=$(id);if(id==="read-start"||id==="theme")AppUI.explain(node,label,body);else explainCommand(node,label,body);
 }
 for(const [id,label,body] of [
  ["continuous","Continuous scanning","Keep scanning after detection until stopped. Off reads one tag."],
  ["identify-only","Identify chip only (non-NDEF / RFID)","Identify the chip without NDEF inspection. Off reads the accessible message and supported public memory."],
  ["replace-existing","Replace existing message","Allow replacement of existing NDEF only after confirmation. Off protects an existing message."],
  ["format-tag","Format unformatted tag","Allow initialization of a compatible unformatted tag only after confirmation. Off never initializes a tag."]
 ]){AppUI.explain($(id).closest("label"),label,body);AppUI.explain($(id),label,body);}
 addEventListener("hashchange",view);addEventListener("pagehide",()=>PeaNative.stopNfc());
 fields();renderCompose();view();
 ViewSettings.register(()=>({
  title:tr({read:"Read",write:"Write",emulate:"Emulate",library:"Library"}[mode]),
  before:()=>{if(active)PeaNative.stopNfc();},
  rows:()=>mode==="read"?[ViewSettings.group("",["continuous","identify-only"].map(id=>ViewSettings.host($(id).closest("label"))))]:[]
 }));
})();
