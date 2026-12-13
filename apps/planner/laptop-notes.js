"use strict";
/** Bind local attachments and the shared block editor to the lifetime of a paired note. */
const LaptopNotes=(()=>{
 let pane,root,title,tools,add,history,assets=new Map(),initialAssets=new Set(),editable=false,record=null,hostApi=null,changed=()=>{},generation=0;
 const E=AppUI.element;
 const notice=e=>hostApi?.notice(e?.message||String(e));
 /** Return the distinct local image IDs, including photo groups and mixed columns. */
 function used(blocks){
  const ids=new Set();
  for(const b of blocks){if(b.type==="image"&&b.asset)ids.add(b.asset);if(b.type==="photos")for(const image of b.images)ids.add(image.asset);if(b.columns)for(const c of b.columns)if(c[0]?.type)for(const id of used(c))ids.add(id);}
  return ids;
 }
 function changedBlocks(value,group){if(!editable)return;history.record(value,group);changed();}
 function undo(redo=false){if(!editable)return;const next=redo?history.redo():history.undo();if(next){const cursor=NoteBlocks.cursor();NoteBlocks.load(next);NoteBlocks.restoreCursor(cursor);changed();}}
 function readFile(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",",2)[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);});}
 async function images(files,target){
  const epoch=generation;
  if(!editable||!files.length||!target?.valid())return;
  try{
   const current=used(NoteBlocks.blocks()),staged=[];
   let size=[...current].reduce((n,id)=>n+(assets.get(id)?.data.length||0)*.75,0);
   if(current.size+files.length>40)throw Error("Note images exceed attachment limit");
   for(const file of files){
    if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type))throw Error("Use PNG, JPEG, WebP or GIF images");
    if(file.size>8*1024*1024||size+file.size>24*1024*1024)throw Error("Attachment limit: 8 MiB each, 24 MiB per note");
    const id=crypto.randomUUID(),data=await readFile(file);size+=file.size;staged.push({id,mime:file.type,data});
   }
   if(epoch!==generation||!editable||!target.valid())return;
   for(const a of staged)assets.set(a.id,a);
   target.insert(staged.map(a=>({type:"image",asset:a.id,alt:"",size:"full"})));
  }catch(e){if(epoch===generation)notice(e);}
 }
 /** Build the desktop editor once and limit the block picker to supported laptop operations. */
 function init(){
  pane=E("form",undefined,"desktop-note");pane.id="desktop-note";
  const chrome=document.getElementById("laptop-editor-chrome").content.cloneNode(true);
  const bar=chrome.querySelector('[data-component=editor-header]'),heading=E("label",undefined,"app-field title-field");
  bar.classList.add("desktop-note-actions");
  title=E("input");title.id="title";title.placeholder=tr("Title");title.setAttribute("aria-label",tr("Title"));title.maxLength=256;title.autocomplete="off";heading.append(title);
  root=E("div");root.id="blocks";root.setAttribute("aria-label",tr("Page blocks"));
  tools=chrome.querySelector("#selection-tools");
  const file=E("input");file.type="file";file.multiple=true;file.accept="image/png,image/jpeg,image/webp,image/gif";file.hidden=true;
  let target=null;file.onchange=()=>{const files=[...file.files];file.value="";images(files,target);target=null;};
  const attach=t=>{if(editable){target=t;file.click();}};
  const footer=chrome.querySelector(".block-footer"),pageMenu=chrome.querySelector("#page-menu");
  add=footer.querySelector("#add-block");
  const back=bar.querySelector("#back"),save=bar.querySelector("#save-note");
  const pageActions=bar.querySelector("#page-actions"),settings=bar.querySelector("#editor-settings"),del=pageMenu.querySelector("#delete");
  back.onclick=()=>hostApi.back();
  pageActions.onclick=()=>pageMenu.showModal();
  pageMenu.querySelector("#close-page-menu").onclick=()=>pageMenu.close();
  pageMenu.addEventListener("click",e=>{if(e.target===pageMenu)pageMenu.close();});
  settings.onclick=()=>ViewSettings.open();
  for(const button of [save,settings])button.addEventListener("pointerdown",e=>e.preventDefault());
  del.onclick=()=>{pageMenu.close();hostApi.remove(record);};
  const link=async target=>{
   try{
    const epoch=generation,list=await hostApi.notes();
    const id=await AppUI.choose(tr("Link note"),list.map(n=>({value:n.id,label:n.title})).filter(n=>n.value!==record?.id));
    const n=list.find(n=>n.id===id);
    if(n&&epoch===generation&&editable&&target.valid())target.insert([{type:"link",id,text:n.title}]);
   }catch(e){notice(e);}
  };
  const restriction=E("p",tr("Edit protected content on the phone"),"notes-muted");restriction.hidden=true;
  pane.append(bar,heading,restriction,root,footer,tools,file,pageMenu);
  AppIcons.apply(pane);AppIcons.set(del,"trash-can","Delete permanently",true);
  AppUI.explain(save,"Save note","Tap the circle to save changes.");
  // Register once, with the pane attached so the common editor finds its
  // toolbar. Keep it detached and scrubbed outside the note view.
  hostApi.host.append(pane);
  history=NotesHistory.create();
  NoteBlocks.init(root,{desktop:true,allowedTypes:["callout","sketch","event","contact","source","formula","outline","text","transcript","h1","h2","h3","bullet","number","task","quote","code","divider","toggle","table","columns","image","photos","web","reminder","task_link","project_link"],update:changedBlocks,notice,asset:id=>assets.get(id),images,file:attach,
   noteLink:link,history:{undo:()=>undo(),redo:()=>undo(true),breakGroup:()=>history.breakGroup(),state:()=>{const s=history.stats();return {undo:s.undo>0,redo:s.redo>0};}}});
  title.oninput=()=>changed();title.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();NoteBlocks.focus();}};
  pane.onsubmit=async e=>{e.preventDefault();if(save.disabled)return;save.disabled=true;save.dataset.saveState="saving";const epoch=generation;
   try{const blocks=NoteBlocks.blocks(),ids=used(blocks),value={title:title.value,...(editable?{blocks,assets:[...ids].filter(id=>!initialAssets.has(id)).map(id=>assets.get(id)).filter(Boolean)}:{})};await hostApi.save(record,value);}
   catch(e){if(epoch===generation){save.dataset.saveState="error";notice(e);}}finally{if(epoch===generation)save.disabled=false;}
  };
  pane.sync=()=>{add.hidden=!editable;del.hidden=!record||!editable;pageActions.disabled=del.hidden;restriction.hidden=editable;root.inert=!editable;save.disabled=false;save.dataset.saveState="clean";};
  pane.dirty=()=>{save.dataset.saveState="dirty";};
  pane.settings=()=>{
   let cursor=null;const epoch=generation;
   return {title:tr("Note"),before:()=>{cursor=NoteBlocks.cursor();},rows:()=>[
    ViewSettings.group("",[ViewSettings.switchFor("Focus mode",()=>document.body.classList.contains("notes-focus"),value=>document.body.classList.toggle("notes-focus",value))])
   ],after:()=>{if(cursor&&epoch===generation&&pane.isConnected&&!document.hidden)NoteBlocks.restoreCursor(cursor);NoteBlocks.refresh();}};
  };
 }
 function open(host,data,api){
  generation++;hostApi={...api,host};record=data;editable=!data||data.blocks_editable===true||data.text_editable===true;changed=()=>{pane?.dirty();api.changed();};
  assets=new Map((data?.assets||[]).map(a=>[a.id,a]));initialAssets=new Set(assets.keys());
  if(!pane)init();else host.append(pane);
  title.value=data?.title||"";document.body.dataset.view="edit";
  NoteBlocks.load(data?.blocks||[]);history.reset(NoteBlocks.blocks());
  if(data&&editable)NoteBlocks.markPlannerRows(NoteBlocks.plannerRows());
  document.getElementById("view-settings").hidden=true;pane.sync();NoteBlocks.refresh();return pane;
 }
 function clear(){
  generation++;editable=false;record=null;assets.clear();initialAssets.clear();changed=()=>{};
  if(pane){pane.querySelector("#page-menu")?.close();NoteBlocks.load([]);history.reset([]);title.value="";tools.hidden=true;pane.remove();root.inert=false;}
  hostApi=null;delete document.body.dataset.view;document.body.classList.remove("notes-writing","notes-multiselect","notes-focus","notes-accessory-visible","notes-selection-visible");
 }
 return {open,clear,settings:()=>pane?.isConnected?pane.settings():null};
})();
