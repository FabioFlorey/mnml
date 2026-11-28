"use strict";
const CodeCards=(()=>{
 const $=id=>document.getElementById(id),KEY="pea-code-cards-v1",MAX_BYTES=512*1024;
 const filter=$("card-folder-filter"),editor=$("card-editor"),display=$("card-display"),form=$("card-form");
 let editing=null,shown=null;
 const blank=()=>({version:1,folders:[],cards:[]});
 const read=()=>{
  const raw=localStorage.getItem(KEY);if(raw===null)return blank();
  const data=JSON.parse(raw);
  if(data.version!==1||!Array.isArray(data.folders)||!Array.isArray(data.cards))throw Error("Card library cannot be read.");
  return data;
 };
 function change(fn){const data=read();fn(data);const raw=JSON.stringify(data);if(new TextEncoder().encode(raw).length>MAX_BYTES)throw Error("Card library is full.");localStorage.setItem(KEY,raw);return data;}
 function report(id,text){$(id).textContent=text;}
 function action(fn,id="cards-status"){try{fn();}catch(e){report(id,e.message||"Unable to access the card library.");}}
 function option(select,value,text){const o=document.createElement("option");o.value=value;o.textContent=text;select.append(o);}
 function folderOptions(select,data,all=false,selected=""){
  select.replaceChildren();if(all)option(select,"*","All folders");option(select,"","Unfiled");
  for(const f of [...data.folders].sort((a,b)=>a.name.localeCompare(b.name)))option(select,f.id,f.name);
  select.value=selected;if(select.selectedIndex<0)select.value=all?"*":"";
 }
 function refresh(){
  action(()=>{
   const data=read(),current=filter.value||"*";
   // An empty string is the valid Unfiled filter; keep it after selection.
   folderOptions(filter,data,true,filter.options.length?filter.value:current);
   const folder=data.folders.find(f=>f.id===filter.value);
   $("folder-edit").hidden=$("folder-delete").hidden=!folder;
   const query=$("card-search").value.trim().toLocaleLowerCase();
   const cards=data.cards.filter(c=>(filter.value==="*"||c.folder===filter.value)&&c.name.toLocaleLowerCase().includes(query)).sort((a,b)=>a.name.localeCompare(b.name));
   const list=$("card-list");list.replaceChildren();
   for(const c of cards){
    const row=document.createElement("button"),label=document.createElement("span"),name=document.createElement("span"),meta=document.createElement("span");
    row.type="button";row.className="card-row";name.className="app-list-title";name.textContent=c.name;
    meta.className="app-list-meta";meta.textContent=(CodeTools.formats[c.format]?.label||c.format)+(c.folder?" · "+(data.folders.find(f=>f.id===c.folder)?.name||"Unfiled"):"");
    label.append(name,meta);row.append(label,AppIcons.svg("chevron-right"));row.onclick=()=>open(c.id);list.append(row);
   }
   report("cards-status",cards.length?cards.length+(cards.length===1?" card":" cards"):"No cards.");
  });
 }
 function edit(prefill={}){
  action(()=>{
   const data=read();editing=prefill.id||null;
   $("card-editor-title").textContent=editing?"Edit card":"New card";
   $("card-name").value=prefill.name||"";
   folderOptions($("card-folder"),data,false,prefill.folder??(filter.value==="*"?"":filter.value));
   $("card-format").value=prefill.format||"code128";$("card-text").value=prefill.text||"";$("card-ecc").value=prefill.ecc||"M";
   $("card-ecc-row").hidden=$("card-format").value!=="qrcode";
   report("card-edit-status","");editor.showModal();
  },location.hash==="#generate"?"code-status":location.hash==="#cards"?"cards-status":"scan-status");
 }
 function open(id){
  action(()=>{
   const card=read().cards.find(c=>c.id===id);if(!card)throw Error("Card no longer exists.");
   const canvas=$("card-preview");CodeTools.generate(canvas,card.format,card.text,card.ecc);
   if(canvas.width*canvas.height>16000000){canvas.width=canvas.height=1;throw Error("Code is too large.");}
   shown=card;$("card-display-title").textContent=card.name;$("card-value").textContent=card.text;report("card-display-status","");display.showModal();
  });
 }
 for(const [id,spec] of Object.entries(CodeTools.formats))option($("card-format"),id,spec.label);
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
   editor.close();location.hash="cards";folderOptions(filter,read(),true,folder||"*");$("card-search").value="";refresh();
  },"card-edit-status");
 };
 editor.addEventListener("close",()=>{if(editor.open)return;editing=null;form.reset();$("card-text").value="";});
 display.addEventListener("close",()=>{if(display.open)return;shown=null;$("card-preview").width=$("card-preview").height=1;$("card-value").textContent="";});
 $("card-new").onclick=()=>edit();
 $("card-cancel").onclick=()=>editor.close();
 $("card-close").onclick=()=>display.close();
 $("card-change").onclick=()=>{if(shown){const card=shown;display.close();edit(card);}};
 $("card-copy").onclick=async()=>{if(!shown)return;try{await navigator.clipboard.writeText(shown.text);report("card-display-status","Copied.");}catch{report("card-display-status","Unable to copy.");}};
 $("card-remove").onclick=async()=>{const card=shown;if(card&&await AppUI.ask("Delete this card?",null,{title:"Delete card",confirmLabel:"Delete"})&&shown?.id===card.id)action(()=>{const id=card.id;change(d=>{d.cards=d.cards.filter(c=>c.id!==id);});display.close();refresh();},"card-display-status");};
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
   folderOptions(filter,read(),true,key);refresh();
  });
 }
 $("folder-new").onclick=()=>nameFolder(null);
 $("folder-edit").onclick=()=>nameFolder(filter.value);
 $("folder-delete").onclick=async()=>{
  const id=filter.value;if(!id||id==="*"||!await AppUI.ask("Its cards will move to Unfiled.",null,{title:"Delete folder",confirmLabel:"Delete"}))return;
  action(()=>{change(d=>{d.folders=d.folders.filter(f=>f.id!==id);for(const c of d.cards)if(c.folder===id)c.folder="";});filter.value="*";refresh();});
 };
 filter.onchange=refresh;$("card-search").oninput=refresh;
 window.addEventListener("storage",e=>{if(e.key===KEY&&location.hash==="#cards")refresh();});
 window.addEventListener("pagehide",()=>{if(editor.open)editor.close();if(display.open)display.close();});
 refresh();
 return {edit,refresh};
})();
