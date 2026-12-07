"use strict";
const LaptopNotes=(()=>{
 let pane,root,title,tools,add,history,assets=new Map(),initialAssets=new Set(),editable=false,record=null,hostApi=null,changed=()=>{},generation=0;
 const E=AppUI.element;
 const icon=(name,label,fn)=>{const b=E("button");b.type="button";AppIcons.set(b,name,label);b.onclick=fn;return b;};
 const notice=e=>hostApi?.notice(e?.message||String(e));
 function used(blocks){
  const ids=new Set();
  for(const b of blocks){if(b.type==="image"&&b.asset)ids.add(b.asset);if(b.type==="columns")for(const c of b.columns)if(c[0]?.type)for(const id of used(c))ids.add(id);}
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
 function init(){
  pane=E("form",undefined,"desktop-note");pane.id="desktop-note";
  const bar=E("div",undefined,"desktop-note-actions"),heading=E("label",undefined,"app-field title-field");
  title=E("input");title.id="title";title.placeholder=tr("Title");title.setAttribute("aria-label",tr("Title"));title.maxLength=256;title.autocomplete="off";heading.append(title);
  root=E("div");root.id="blocks";root.setAttribute("aria-label",tr("Page blocks"));
  tools=E("div");tools.id="selection-tools";tools.hidden=true;tools.setAttribute("role","toolbar");tools.setAttribute("aria-label",tr("Text formatting"));
  const file=E("input");file.type="file";file.multiple=true;file.accept="image/png,image/jpeg,image/webp,image/gif";file.hidden=true;
  let target=null;file.onchange=()=>{const files=[...file.files];file.value="";images(files,target);target=null;};
  const attach=t=>{if(editable){target=t;file.click();}};
  add=icon("plus","Add block",()=>{});add.id="add-block";
  const footer=E("div",undefined,"notes-actions block-footer");footer.append(add);
  const back=icon("arrow-left","Back",()=>hostApi.back()),undoButton=icon("rotate-left","Undo",()=>undo()),redoButton=icon("rotate-right","Redo",()=>undo(true));
  const image=icon("image","Image",()=>attach(NoteBlocks.captureInsertion())),find=icon("magnifying-glass","Find and replace",()=>{});find.id="find-replace";
  const link=icon("link","Link",async()=>{
   try{const id=await AppUI.choose(tr("Link"),(await hostApi.notes()).map(n=>({value:n.id,label:n.title})).filter(n=>n.value!==record?.id));if(id!=null&&editable){const list=await hostApi.notes(),n=list.find(x=>x.id===id);if(n)NoteBlocks.insertMedia({type:"link",id,text:n.title});}}catch(e){notice(e);}
  });
  const save=E("button");save.type="submit";AppIcons.set(save,"check","Save note");
  const del=icon("trash-can","Delete permanently",()=>hostApi.remove(record));
  bar.append(back,undoButton,redoButton,image,find,link,save,del);
  const restriction=E("p",tr("Edit protected content on the phone"),"notes-muted");restriction.hidden=true;
  pane.append(bar,heading,restriction,root,footer,tools,file);
  // Register once, with the pane attached so the common editor finds its
  // toolbar. Keep it detached and scrubbed outside the note view.
  hostApi.host.append(pane);
  history=NotesHistory.create();
  NoteBlocks.init(root,{desktop:true,allowedTypes:["text","transcript","h1","h2","h3","bullet","number","task","quote","code","divider","toggle","table","columns","image","web","reminder","task_link","project_link"],update:changedBlocks,notice,asset:id=>assets.get(id),images,file:attach,
   history:{undo:()=>undo(),redo:()=>undo(true),breakGroup:()=>history.breakGroup(),state:()=>{const s=history.stats();return {undo:s.undo>0,redo:s.redo>0};}}});
  title.oninput=()=>changed();title.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();NoteBlocks.focus();}};
  pane.onsubmit=async e=>{e.preventDefault();if(save.disabled)return;save.disabled=true;const epoch=generation;
   try{const blocks=NoteBlocks.blocks(),ids=used(blocks),value={title:title.value,...(editable?{blocks,assets:[...ids].filter(id=>!initialAssets.has(id)).map(id=>assets.get(id)).filter(Boolean)}:{})};await hostApi.save(record,value);}
   catch(e){if(epoch===generation)notice(e);}finally{save.disabled=false;}
  };
  pane.sync=()=>{for(const b of [undoButton,redoButton,image,find,link,add])b.hidden=!editable;del.hidden=!record||!editable;restriction.hidden=editable;root.inert=!editable;};
 }
 function open(host,data,api){
  generation++;hostApi={...api,host};record=data;editable=!data||data.blocks_editable===true||data.text_editable===true;changed=api.changed;
  assets=new Map((data?.assets||[]).map(a=>[a.id,a]));initialAssets=new Set(assets.keys());
  if(!pane)init();else host.append(pane);
  title.value=data?.title||"";document.body.dataset.view="edit";
  NoteBlocks.load(data?.blocks||[]);history.reset(NoteBlocks.blocks());
  if(data&&editable)NoteBlocks.markPlannerRows(NoteBlocks.plannerRows());
  pane.sync();NoteBlocks.refresh();return pane;
 }
 function clear(){
  generation++;editable=false;record=null;assets.clear();initialAssets.clear();changed=()=>{};
  if(pane){NoteBlocks.load([]);history.reset([]);title.value="";tools.hidden=true;pane.remove();root.inert=false;}
  hostApi=null;delete document.body.dataset.view;document.body.classList.remove("notes-writing","notes-multiselect");
 }
 return {open,clear};
})();
