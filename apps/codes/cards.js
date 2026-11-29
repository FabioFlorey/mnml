"use strict";
const CodeCards=(()=>{
 const $=id=>document.getElementById(id),KEY="pea-code-cards-v1",MAX_BYTES=512*1024;
 const editor=$("card-editor"),display=$("card-display"),form=$("card-form");
 let editing=null,shown=null,folderId="";
 const blank=()=>({version:1,folders:[],cards:[]});
 const read=()=>{
  const raw=localStorage.getItem(KEY);if(raw===null)return blank();
  const data=JSON.parse(raw);
  if(data.version!==1||!Array.isArray(data.folders)||!Array.isArray(data.cards))throw Error("Card library cannot be read.");
  return data;
 };
 function change(fn){const data=read();fn(data);const raw=JSON.stringify(data);if(new TextEncoder().encode(raw).length>MAX_BYTES)throw Error("Card library is full.");localStorage.setItem(KEY,raw);return data;}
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
 function hold(node,callback){
  let timer=0,point=null,suppressed=false;
  const cancel=()=>{clearTimeout(timer);timer=0;point=null;};
  const open=()=>{cancel();suppressed=true;callback();};
  node.addEventListener("pointerdown",e=>{cancel();suppressed=false;if(e.isPrimary&&e.button===0){point=[e.clientX,e.clientY];timer=setTimeout(open,500);}});
  node.addEventListener("pointermove",e=>{if(point&&Math.hypot(e.clientX-point[0],e.clientY-point[1])>10)cancel();});
  for(const name of ["pointerup","pointercancel","pointerleave","lostpointercapture"])node.addEventListener(name,cancel);
  node.addEventListener("contextmenu",e=>{e.preventDefault();if(!suppressed)open();});
  node.addEventListener("keydown",e=>{if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"){e.preventDefault();open();}});
  node.addEventListener("click",e=>{if(suppressed&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();suppressed=false;}},true);
  node.setAttribute("aria-haspopup","dialog");
 }
 function folderContext(f){
  showContext(f.name,[optionButton("pen","Rename",()=>nameFolder(f.id)),optionButton("trash-can","Delete",()=>deleteFolder(f.id))]);
 }
 function cardContext(c){
  showContext(c.name,[optionButton("pen","Edit",()=>edit(c)),optionButton("copy","Copy content",()=>copyCard(c,"cards-status")),optionButton("trash-can","Delete",()=>deleteCard(c,"cards-status"))]);
 }
 function rowFor(name,meta,icon,click,options){
  const row=document.createElement("button"),label=document.createElement("span"),title=document.createElement("span");
  row.type="button";row.className="card-row";title.className="app-list-title";title.textContent=name;label.append(title);
  if(meta){const detail=document.createElement("span");detail.className="app-list-meta";detail.textContent=meta;label.append(detail);}
  row.append(AppIcons.svg(icon),label,AppIcons.svg("chevron-right"));row.onclick=click;hold(row,options);return row;
 }
 function selectFolder(id){folderId=id;$("card-search").value="";refresh();}
 function back(){if(!folderId)return false;selectFolder("");return true;}
 function refresh(){
  action(()=>{
   const data=read(),folder=data.folders.find(f=>f.id===folderId);
   if(folderId&&!folder)folderId="";
   $("card-up").hidden=!folder;$("folder-new").hidden=!!folder;
   const title=$("card-folder-title");title.hidden=!folder;title.textContent=folder?.name||"";
   const query=$("card-search").value.trim().toLocaleLowerCase();
   const cards=data.cards.filter(c=>(folderId?c.folder===folderId:query||!c.folder)&&c.name.toLocaleLowerCase().includes(query)).sort((a,b)=>a.name.localeCompare(b.name));
   const list=$("card-list");list.replaceChildren();
   if(!folderId&&!query)for(const f of [...data.folders].sort((a,b)=>a.name.localeCompare(b.name))){
    const count=data.cards.filter(c=>c.folder===f.id).length;
    const row=rowFor(f.name,String(count),"folder",()=>selectFolder(f.id),()=>folderContext(f));row.dataset.folder=f.id;row.title=tr("Open · hold for options");list.append(row);
   }
   for(const c of cards){
    const meta=tr(CodeTools.formats[c.format]?.label||c.format)+(query&&!folderId&&c.folder?" · "+(data.folders.find(f=>f.id===c.folder)?.name||""):"");
    const row=rowFor(c.name,meta,CodeTools.formats[c.format]?.matrix?"qrcode":"barcode",()=>open(c.id),()=>cardContext(c));row.dataset.card=c.id;row.title=tr("Show · hold for options");list.append(row);
   }
   report("cards-status",list.children.length?"":"No cards.");
  });
 }
 function edit(prefill={}){
  action(()=>{
   const data=read();editing=prefill.id||null;
   $("card-editor-title").textContent=tr(editing?"Edit card":"New card");
   $("card-name").value=prefill.name||"";
   folderOptions($("card-folder"),data,false,prefill.folder??folderId);
   $("card-folder-row").hidden=!editing&&location.hash==="#cards";
   $("card-format").value=prefill.format||"code128";CodeTools.syncFormat("card-format");$("card-text").value=prefill.text||"";$("card-ecc").value=prefill.ecc||"M";
   $("card-ecc-row").hidden=$("card-format").value!=="qrcode";
   report("card-edit-status","");document.body.append(editor);editor.showModal();
  },location.hash==="#generate"?"code-status":location.hash==="#cards"?"cards-status":"scan-status");
 }
 function open(id){
  action(()=>{
   CodeTools.closeFull();
   const card=read().cards.find(c=>c.id===id);if(!card)throw Error("Card no longer exists.");
   const canvas=$("card-preview");CodeTools.generate(canvas,card.format,card.text,card.ecc);
   if(canvas.width*canvas.height>16000000){canvas.width=canvas.height=1;throw Error("Code is too large.");}
   shown=card;$("card-display-title").textContent=card.name;$("card-value").textContent=card.text;report("card-display-status","");document.body.append(display);display.showModal();
  });
 }
 for(const [id,spec] of Object.entries(CodeTools.formats))option($("card-format"),id,tr(spec.label));
 $("card-format").onchange=()=>{$("card-ecc-row").hidden=$("card-format").value!=="qrcode";};
 form.onsubmit=e=>{
  e.preventDefault();action(()=>{
   const name=$("card-name").value.trim(),folder=$("card-folder").value,format=$("card-format").value,text=$("card-text").value,ecc=$("card-ecc").value;
   if(!name||name.length>100)throw Error("Enter a card name.");
   const canvas=document.createElement("canvas");
   try{CodeTools.generate(canvas,format,text,ecc);if(!canvas.width||!canvas.height||canvas.width*canvas.height>16000000)throw Error("Code is too large.");}finally{canvas.width=canvas.height=1;}
   change(data=>{
    if(folder&&!data.folders.some(f=>f.id===folder))throw Error("Folder no longer exists.");
    const id=editing||crypto.randomUUID(),card={id,name,folder,format,text,ecc};
    const i=data.cards.findIndex(c=>c.id===id);if(editing&&i<0)throw Error("Card no longer exists.");
    if(i<0){if(data.cards.length>=500)throw Error("Maximum 500 cards.");data.cards.push(card);}else data.cards[i]=card;
   });
   editor.close();location.hash="cards";selectFolder(folder);
  },"card-edit-status");
 };
 editor.addEventListener("close",()=>{if(editor.open)return;editing=null;form.reset();$("card-text").value="";});
 display.addEventListener("close",()=>{if(display.open)return;CodeTools.closeFull();shown=null;$("card-preview").width=$("card-preview").height=1;$("card-value").textContent="";});
 $("card-new").onclick=()=>edit();
 $("card-cancel").onclick=()=>editor.close();
 $("card-close").onclick=()=>display.close();
 $("card-change").onclick=()=>{if(shown){const card=shown;display.close();edit(card);}};
 async function copyCard(card,target){if(!card)return;try{await navigator.clipboard.writeText(card.text);report(target,"Copied.");}catch{report(target,"Unable to copy.");}}
 async function deleteCard(card,target){
  if(!card||!await AppUI.ask("Delete this card?",null,{title:"Delete card",confirmLabel:"Delete"}))return;
  action(()=>{change(d=>{d.cards=d.cards.filter(c=>c.id!==card.id);});if(shown?.id===card.id)display.close();refresh();},target);
 }
 $("card-copy").onclick=()=>copyCard(shown,"card-display-status");
 $("card-remove").onclick=()=>deleteCard(shown,"card-display-status");
 $("card-enlarge").onclick=()=>{if(shown)CodeTools.enlarge($("card-preview"),shown.format);};
 $("card-preview").onclick=$("card-enlarge").onclick;
 // Infrequent actions stay in the shared contextual menu.
 $("card-display-actions").append(AppUI.menu("Card options",[$("card-change"),$("card-copy"),$("card-remove")]));
 $("card-context-close").onclick=()=>context.close();
 context.addEventListener("close",()=>{if(!context.open){$("card-context-actions").replaceChildren();$("card-context-title").textContent="";}});
 $("card-up").onclick=()=>selectFolder("");
 hold($("card-folder-title"),()=>{const f=read().folders.find(f=>f.id===folderId);if(f)folderContext(f);});
 $("card-folder-title").tabIndex=0;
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
 $("card-search").oninput=refresh;
 window.addEventListener("storage",e=>{if(e.key===KEY&&location.hash==="#cards")refresh();});
 window.addEventListener("pagehide",()=>{if(editor.open)editor.close();if(display.open)display.close();});
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&display.open){CodeTools.closeFull();display.close();}});
 refresh();
 return {edit,refresh,back};
})();
