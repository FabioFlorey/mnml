"use strict";
const NoteBlocks=(()=>{
 const types=[["text","Text"],["h1","Heading 1"],["h2","Heading 2"],["h3","Heading 3"],["bullet","Bullet list"],["number","Numbered list"],["task","Checklist"],["quote","Quote"],["code","Code"],["divider","Divider"],["toggle","Toggle"],["table","Table"],["image","Image"],["video","Video"],["audio","Audio note"],["page","Subpage"],["web","Web link"],["point","Link point"],["reminder","Reminder"]];
 let root,active=null,menu,drag=null,selection=null,context=null;
 const make=(type="text",text="",extra={})=>({type,...(type==="code"?{text}:["divider","table","image","video","page","link","web","reminder","audio","point"].includes(type)?{}:{runs:text?[{text,marks:[]}]:[]}),...extra});
 const plain=b=>b.runs?.map(r=>r.text).join("")||b.text||"";
 function blocks(){return structuredClone([...root.children].map(r=>r.block));}
 function element(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
 const blockIcons={"Text":"file-lines","Heading 1":"heading","Heading 2":"heading","Heading 3":"heading","Bullet list":"list-ul","Numbered list":"list-ol","Checklist":"square-check","Quote":"quote-left","Code":"code","Divider":"minus","Toggle":"chevron-down","Table":"table","Image":"image","Video":"video","Audio note":"microphone","Subpage":"file-circle-plus","Web link":"link","Reminder":"bell","Link point":"location-dot","Delete block":"trash-can","Move down":"arrow-down","Move up":"arrow-up","Close":"xmark","Rename audio":"pen","+ Row":"plus","+ Column":"plus"};
 function button(text,fn,title){const b=element("button",tr(text));b.type="button";b.setAttribute("aria-label",tr(title||text));b.onclick=fn;if(blockIcons[text])AppIcons.set(b,blockIcons[text],title||text,true);return b;}
 function selectRow(row){if(active&&active!==row)active.classList.remove("block-active");active=row;row?.classList.add("block-active");}
 function focus(row){selectRow(row);const target=row?.querySelector("[contenteditable]");if(target)target.focus();}
 // Chrome adds a terminal newline/BR to keep the caret on the last
 // empty visual line. Store logical line breaks, not that DOM placeholder.
 function richFill(node,runs){
  for(const r of runs||[]){let n=document.createTextNode(r.text);for(const mark of r.marks||[]){const w=element({bold:"strong",italic:"em",strike:"s",code:"code"}[mark]);w.append(n);n=w;}node.append(n);}
  if((runs||[]).at(-1)?.text.endsWith("\n"))node.append(document.createTextNode("\n"));
 }
 const blockTag=n=>n.nodeType===1&&["DIV","P"].includes(n.tagName);
 function lastLeaf(node){let n=node;while(n.lastChild)n=n.lastChild;return n;}
 function richRuns(node,trim=true){
  const out=[],last=lastLeaf(node),placeholder=trim&&(last.nodeName==="BR"||last.nodeType===3&&last.nodeValue==="\n")?last:null;
  function push(text,marks){if(!text)return;const m=[...marks].sort(),prev=out.at(-1);if(prev&&prev.marks.join(",")===m.join(","))prev.text+=text;else out.push({text,marks:m});}
  function walk(parent,marks){
   let previous=null;
   for(const n of parent.childNodes){
    if(n.nodeType!==1&&n.nodeType!==3||n.nodeType===3&&!n.nodeValue)continue;
    if(previous&&(blockTag(previous)||blockTag(n)))push("\n",marks);
    previous=n;
    if(n===placeholder||n.nodeName==="BR"&&parent.childNodes.length===1)continue;
    if(n.nodeType===3){push(n.nodeValue,marks);continue;}
    if(n.nodeName==="BR"){push("\n",marks);continue;}
    const mark={B:"bold",STRONG:"bold",I:"italic",EM:"italic",S:"strike",STRIKE:"strike",DEL:"strike",CODE:"code"}[n.tagName];
    walk(n,mark?[...new Set([...marks,mark])]:marks);
   }
  }
  walk(node,[]);return out;
 }
 const richTypes=new Set(["text","h1","h2","h3","bullet","number","task","quote"]);
 const listTypes=new Set(["bullet","number","task"]);
 const lengthOf=runs=>runs.reduce((n,r)=>n+r.text.length,0);
 function selectionIn(n){
  const sel=getSelection();if(!sel?.rangeCount)return null;
  const range=sel.getRangeAt(0);return n.contains(range.startContainer)&&n.contains(range.endContainer)?range:null;
 }
 function offsetIn(n,container,offset){
  const r=document.createRange();r.selectNodeContents(n);r.setEnd(container,offset);
  return Math.min(lengthOf(richRuns(r.cloneContents(),false)),lengthOf(richRuns(n)));
 }
 function sliceRuns(runs,start,end=Infinity){
  let at=0;const result=[];
  for(const r of runs){const text=r.text.slice(Math.max(0,start-at),Math.max(0,end-at));if(text)result.push({text,marks:[...r.marks]});at+=r.text.length;if(at>=end)break;}
  return result;
 }
 function caretAt(row,n,offset){
  selectRow(row);n.focus();const sel=getSelection(),range=document.createRange(),walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);
  let t;while((t=walker.nextNode())){if(offset<=t.length){range.setStart(t,offset);range.collapse(true);sel.removeAllRanges();sel.addRange(range);return;}offset-=t.length;}
  range.selectNodeContents(n);range.collapse(false);sel.removeAllRanges();sel.addRange(range);
 }
 function focusBoundary(row,end){
  if(!row)return;
  const targets=[...row.querySelectorAll("[contenteditable]")].filter(n=>!n.closest("[hidden]"));
  const target=end?targets.at(-1):targets[0];
  if(target)caretAt(row,target,end?lengthOf(richRuns(target)):0);
  else{selectRow(row);row.querySelector(".block-handle")?.focus();}
 }
 function eraseEmpty(row){
  closeMenu();const prev=row.previousElementSibling,next=row.nextElementSibling;
  row.remove();
  const target=prev||next||add(make());
  focusBoundary(target,!!prev);sync();
 }
 function sync(){if(root)context.update(blocks());}
 function edit(row,text,plainMode=false,save=null){
  const n=element("div",undefined,"block-text");n.contentEditable=plainMode?"plaintext-only":"true";n.spellcheck=!plainMode;n.dataset.placeholder="Type / for blocks";
  richFill(n,plainMode?[{text:text||"",marks:[]}]:text);
  n.addEventListener("focus",()=>selectRow(row));
  function update(){
   const runs=richRuns(n),value=plainMode?runs.map(r=>r.text).join(""):runs;
   if(save)save(value);else if(plainMode)row.block.text=value;else row.block.runs=value;
   sync();const t=plain(row.block);if(!plainMode&&row.block.type!=="toggle"&&/^\/[^/\n]*$/.test(t))showMenu(row,t.slice(1));else if(row.block.type==="text"&&/\n\/(?:a|au|aud|audi|audio)$/i.test(t))showMenu(row,"audio");else closeMenu();
  }
  n.addEventListener("input",update);
  let insertingBreak=false;
  function enter(e){
   if(insertingBreak)return false;
   const range=selectionIn(n);if(!range)return false;
   const kind=row.block.type;
   if(kind==="toggle"&&!save&&!e.shiftKey&&e.inputType!=="insertLineBreak"){
    e.preventDefault();closeMenu();
    row.openToggle(true);
    caretAt(row,row.querySelector(".toggle-body"),0);return true;
   }
   // Paragraphs, quotes, code, table cells and toggle text retain their
   // own newlines. Lists/headings keep the conventional block split.
   if(!save&&!plainMode&&kind!=="toggle"&&(listTypes.has(kind)||/^h[123]$/.test(kind))&&!e.shiftKey&&e.inputType!=="insertLineBreak"){
    e.preventDefault();closeMenu();
    const runs=richRuns(n),start=offsetIn(n,range.startContainer,range.startOffset),end=offsetIn(n,range.endContainer,range.endOffset);
    const left=sliceRuns(runs,0,start),right=sliceRuns(runs,end);
    row.block.runs=left;n.replaceChildren();richFill(n,left);
    const next=add(make(listTypes.has(kind)&&lengthOf(left)+lengthOf(right)>0?kind:"text","",{runs:right}),row);
    sync();caretAt(next,next.querySelector("[contenteditable]"),0);return true;
   }
   // Native line breaks preserve active marks and the browser's caret.
   e.preventDefault();closeMenu();
   insertingBreak=true;
   let inserted=false;try{inserted=document.execCommand("insertLineBreak");}finally{insertingBreak=false;}
   if(!inserted){
    range.deleteContents();const br=document.createTextNode("\n");range.insertNode(br);range.setStartAfter(br);range.collapse(true);
    if(lastLeaf(n)===br)n.append(document.createTextNode("\n"));
    const sel=getSelection();sel.removeAllRanges();sel.addRange(range);update();
   }
   return true;
  }
  function backspace(e){
   const range=selectionIn(n);if(!range?.collapsed||offsetIn(n,range.startContainer,range.startOffset)!==0)return false;
   const current=richRuns(n),empty=!lengthOf(current),kind=row.block.type,prev=row.previousElementSibling;
   // A toggle owns both its heading and body. Never discard hidden text.
   if(kind==="toggle"){
    const heading=row.querySelector(".toggle-heading .block-text");
    if(!lengthOf(richRuns(heading))&&!row.block.content){
     e.preventDefault();eraseEmpty(row);return true;
    }
    if(save){e.preventDefault();caretAt(row,heading,lengthOf(richRuns(heading)));return true;}
    if(!empty)return false;
    if(prev){e.preventDefault();focusBoundary(prev,true);return true;}
    return false;
   }
   // Table cells and other nested fields must never delete their parent.
   if(save)return false;
   if(empty&&(kind==="code"||richTypes.has(kind)&&kind!=="text")){
    e.preventDefault();eraseEmpty(row);return true;
   }
   if(!prev)return false;
   const before=prev.block;
   if(richTypes.has(kind)&&richTypes.has(before.type)&&(kind==="text"||kind===before.type)){
    e.preventDefault();closeMenu();
    const target=prev.querySelector("[contenteditable]"),previous=richRuns(target),join=lengthOf(previous);
    before.runs=[...previous,...current];target.replaceChildren();richFill(target,before.runs);
    row.remove();sync();caretAt(prev,target,join);return true;
   }
   // Empty structured text blocks immediately before the caret can be
   // removed without losing the text in the current block.
   if(before.type==="code"&&!before.text||before.type==="toggle"&&!plain(before)&&!before.content){
    e.preventDefault();closeMenu();prev.remove();selectRow(row);sync();return true;
   }
   if(empty&&kind==="text"){
    e.preventDefault();eraseEmpty(row);return true;
   }
   return false;
  }
  n.addEventListener("keydown",e=>{
   if(e.key==="Escape"){closeMenu();return;}
   if(e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.key==="Enter")enter(e);else if(e.key==="Backspace")backspace(e);
  });
  // Android IMEs often emit beforeinput without a useful keydown.
  n.addEventListener("beforeinput",e=>{
   if(!e.cancelable||e.isComposing)return;
   if(e.inputType==="insertParagraph"||e.inputType==="insertLineBreak")enter(e);
   else if(e.inputType==="deleteContentBackward")backspace(e);
  });
  return n;
 }
 function transcriptBlocks(text){
  if(!text)return [];
  const result=[];
  // Bound DOM block size, without dropping any recognized words or characters.
  for(let at=0;at<text.length;){
   let end=Math.min(text.length,at+24000);
   if(end<text.length){const boundary=text.lastIndexOf(" ",end);if(boundary>at+12000)end=boundary+1;else if(/^[\uDC00-\uDFFF]$/.test(text[end]))end--;}
   result.push(make("text",text.slice(at,end)));at=end;
  }
  return result;
 }
 function closeMenu(){menu.hidden=true;menu.replaceChildren();}
 function changeType(row,type){
  closeMenu();const old=row.block;let b=make(type,plain(old).startsWith("/")?"":plain(old));
  if(type==="audio"){
   if(old.type==="audio")return;
   const original=plain(old),command=old.type==="text"&&/\n\/(?:a|au|aud|audi|audio)$/i.test(original);
   const plan=(audio,transcript)=>{
    const next=blocks(),i=[...root.children].indexOf(row);
    if(i<0)throw Error("Note is no longer open");
    const additions=[audio,...transcriptBlocks(transcript)];
    let end;
    if(command){next.splice(i,1,{...old,runs:sliceRuns(old.runs,0,original.lastIndexOf("\n"))},...additions);end=i+additions.length;}
    else if(old.type==="text"&&(!original||original.startsWith("/"))){next.splice(i,1,...additions);end=i+additions.length-1;}
    else{next.splice(i+1,0,...additions);end=i+additions.length;}
    if(end===next.length-1)next.push(make());
    return next;
   };
   NotesAudio.open((blob,duration,transcript,recordingId)=>context.audio(blob,duration,row,b=>{
    const n=render(b);
    if(command){
     old.runs=sliceRuns(old.runs,0,original.lastIndexOf("\n"));const previous=render(old);row.replaceWith(previous);root.insertBefore(n,previous.nextSibling);
    }else if(old.type==="text"&&(!original||original.startsWith("/")))row.replaceWith(n);else root.insertBefore(n,row.nextSibling);
    let last=n;for(const part of transcriptBlocks(transcript))last=add(part,last);
    if(!last.nextElementSibling)add(make(),last);
    selectRow(last);sync();
   },transcript,plan,recordingId),context.recordingOptions?.());
   return;
  }
  if(type==="reminder"){
   const draft=old.type==="reminder"?old:{type:"reminder",id:crypto.randomUUID(),title:plain(old).startsWith("/")?"":plain(old),description:"",due:Math.ceil(Date.now()/60000)*60+300,repeat:"once",minutes:60,enabled:true};
   ReminderEditor.open(draft,result=>{const n=render(result);row.replaceWith(n);selectRow(n);sync();});
   return;
  }
  if(type==="table")b.rows=[["",""],["",""]];
  if(type==="toggle")b.content="";
  if(type==="image"||type==="video"){const url=prompt(tr(type==="image"?"Image URL":"Video or YouTube URL"));if(!url)return;const x=NotesMedia.classify(url,type==="image");if(!x||type==="video"&&!["video","youtube"].includes(x.kind))return;b.url=x.url;if(type==="image"){b.alt="";b.size="full";}else b.label="";}
  if(type==="web"){const url=prompt(tr("Web URL"));if(!url)return;const item=NotesMedia.classify(url);if(!item)return;b.url=item.url;b.label="";}
  if(type==="point"){if(typeof PointLibrary!=="undefined")PointLibrary.choose(id=>{if(row.parentElement!==root)return;const n=render({type:"point",point_id:id});row.replaceWith(n);selectRow(n);sync();});return;}
  if(type==="page"){context.child(row);return;}
  const n=render(b);row.replaceWith(n);if(type==="toggle")n.openToggle(true);sync();focus(n);
 }
 function showMenu(row,filter=""){
  selectRow(row);menu.replaceChildren();menu.hidden=false;row.append(menu);
  for(const [type,label] of (row.block.type==="audio"?[]:types).filter(([t,l])=>(t+" "+l).toLowerCase().includes(filter.toLowerCase()))){if(type==="image"){menu.append(button("Choose image file",()=>{closeMenu();active=row;context.file();}),button("Paste image URL",()=>changeType(row,type)));}else menu.append(button(label,()=>changeType(row,type)));}
  if(!filter&&row.block.type==="table"){const b=row.block;menu.prepend(button("+ Row",()=>{closeMenu();if(b.rows.length<200){b.rows.push(Array(b.rows[0].length).fill(""));replace(row);}}),button("+ Column",()=>{closeMenu();if(b.rows[0].length<30){b.rows.forEach(r=>r.push(""));replace(row);}}));}
  if(!filter&&row.block.type==="audio"){menu.prepend(button("Rename audio",()=>{const name=prompt(tr("Audio title"),row.block.label||"Voice note");if(name?.trim()){closeMenu();row.block.label=[...name.trim()].slice(0,240).join("");replace(row);}}));}
  if(!filter&&row.block.type==="image"){for(const [size,label] of [["small","Small image"],["medium","Medium image"],["full","Full width"]])menu.prepend(button(label,()=>{closeMenu();row.block.size=size;replace(row);}));}
  menu.append(button("Close",closeMenu));
 }
 function move(row,delta){const sibling=delta<0?row.previousElementSibling:row.nextElementSibling;if(!sibling)return;if(delta<0)root.insertBefore(row,sibling);else root.insertBefore(sibling,row);sync();}
 function releaseAudio(row){
  for(const player of row.querySelectorAll("audio")){player.pause();player.removeAttribute("src");player.load();}
 }
 function removeAudio(aid){
  if(!root)return;
  for(const row of [...root.children])if(row.block?.type==="audio"&&row.block.asset===aid){
   if(menu.parentElement===row)closeMenu();releaseAudio(row);row.remove();if(active===row)active=null;
  }
  if(!root.children.length)add(make());
 }
 function deleteRecording(row){
  if(context.deleteAudio)context.deleteAudio(row.block.asset);else removeBlock(row);
 }
 function removeBlock(row){
  if(row.parentElement!==root)return;
  closeMenu();
  const next=row.nextElementSibling||row.previousElementSibling;
  releaseAudio(row);
  row.remove();selectRow(next||add(make()));sync();
 }
 function render(b){
  const row=element("div",undefined,"note-block");row.block=b;row.dataset.type=b.type;
  row.addEventListener("pointerdown",()=>selectRow(row));
  const handle=button("⋮⋮",()=>{const open=menu.hidden||menu.parentElement!==row;closeMenu();if(open){showMenu(row);menu.prepend(button("Move up",()=>{closeMenu();move(row,-1);}),button("Move down",()=>{closeMenu();move(row,1);}),button("Delete block",()=>{if(row.block.type!=="audio")removeBlock(row);else if(confirm(tr("Permanently delete this recording from this note and its history? This cannot be undone.")))deleteRecording(row);}));}},"Block actions and drag");
  handle.className="block-handle";AppIcons.set(handle,"grip-vertical","Block actions and drag");handle.draggable=true;handle.addEventListener("dragstart",e=>{drag=row;e.dataTransfer.setData("text/plain","note-block");e.dataTransfer.effectAllowed="move";});handle.addEventListener("dragend",()=>drag=null);
  row.addEventListener("dragover",e=>{if(drag){e.preventDefault();e.dataTransfer.dropEffect="move";}});
  row.addEventListener("drop",e=>{if(drag&&drag!==row){e.preventDefault();const rect=row.getBoundingClientRect();root.insertBefore(drag,e.clientY<rect.top+rect.height/2?row:row.nextElementSibling);drag=null;sync();}});
  const content=element("div",undefined,"block-content");row.append(handle,content);
  if(b.type==="reminder"){
   const summary=button("",()=>ReminderEditor.open(b,result=>{const n=render(result);row.replaceWith(n);selectRow(n);sync();}),"Edit reminder");
   summary.className="reminder-summary";const icon=element("span",undefined,"reminder-icon");icon.append(AppIcons.svg("bell"));summary.append(icon,ReminderEditor.summary(b));content.append(summary);
  }else if(b.type==="audio"){
   NotesAudio.render(content,b,context.asset(b.asset),()=>deleteRecording(row),context.transcribe?async signal=>{
    const text=await context.transcribe(b.asset,row,signal);
    signal?.throwIfAborted();
    if(row.parentElement!==root)throw Error("Voice note is no longer open");
    if(!text)return false;
    let transcript=row;for(const part of transcriptBlocks(text))transcript=add(part,transcript);sync();selectRow(transcript);return true;
   }:null);
  }else if(b.type==="divider")content.append(element("hr"));
  else if(b.type==="table"){const table=element("table");for(const [i,r] of b.rows.entries()){const tr=element("tr");for(const [j,v] of r.entries()){const cell=element(i===0?"th":"td");cell.append(edit(row,v,true,x=>b.rows[i][j]=x));tr.append(cell);}table.append(tr);}content.append(table);}
  else if(b.type==="toggle"){
   const box=element("div",undefined,"toggle-block"),head=element("div",undefined,"toggle-heading");
   const title=edit(row,b.runs),body=edit(row,b.content||"",true,x=>b.content=x);
   title.dataset.placeholder="Toggle title";body.dataset.placeholder="Toggle content";body.classList.add("toggle-body");
   body.id="toggle-"+crypto.randomUUID();
   const arrow=button("",()=>row.openToggle(body.hidden),"Expand toggle");
   arrow.className="toggle-arrow";arrow.setAttribute("aria-controls",body.id);
   row.openToggle=open=>{
    if(!open&&body.contains(document.activeElement))title.focus();
    body.hidden=!open;
    AppIcons.set(arrow,open?"chevron-down":"chevron-right",open?"Collapse toggle":"Expand toggle");
    arrow.setAttribute("aria-expanded",String(open));
   };
   head.append(arrow,title);box.append(head,body);content.append(box);row.openToggle(false);
  }
  else if(b.type==="image"){const image=element("div",undefined,"block-image");image.dataset.size=b.size||"full";const a=b.asset?context.asset(b.asset):null;
   if(a){const img=element("img");img.alt=b.alt||"Image";img.src="data:"+a.mime+";base64,"+a.data;image.append(img);}else if(b.url)NotesMedia.render(image,b.url,b.alt,true);else image.append(element("span","Image unavailable"));
   content.append(image);
  }else if(b.type==="video"||b.type==="web")NotesMedia.render(content,b.url,b.label||"");
  else if(b.type==="point"){
   const a=element("button",tr("Point unavailable"),"block-page");a.type="button";a.disabled=true;
   if(typeof PointLibrary!=="undefined"){PointLibrary.label(b.point_id,a);a.onclick=()=>PointLibrary.guide(b.point_id);}
   content.append(a);
  }
  else if(b.type==="page"||b.type==="link"){const a=element("a",b.text||"Untitled page","block-page");a.prepend(AppIcons.svg("file-lines"),document.createTextNode(" "));a.href="/notes/edit/?id="+encodeURIComponent(b.id);content.append(a);}
  else {if(b.type==="task"){const check=element("input");check.type="checkbox";check.checked=!!b.checked;check.onchange=()=>{b.checked=check.checked;sync();};content.append(check);}else if(b.type==="bullet"||b.type==="number")content.append(element("span",b.type==="bullet"?"•":(1)+".","block-marker"));content.append(edit(row,b.type==="code"?b.text:b.runs,b.type==="code"));}
  return row;
 }
 function replace(row){const n=render(row.block);releaseAudio(row);row.replaceWith(n);selectRow(n);sync();return n;}
 function add(b,after=null){const row=render(b);if(after?.parentElement===root)root.insertBefore(row,after.nextElementSibling);else root.append(row);return row;}
 function load(data){if(!root)return;closeMenu();releaseAudio(root);root.replaceChildren();active=null;(data.length?structuredClone(data):[make()]).forEach(b=>add(b));}
 function insertMedia(b){const row=add(b,active);selectRow(row);sync();}
 function init(node,ctx){root=node;context=ctx;menu=element("div",undefined,"block-menu");menu.hidden=true;
  document.addEventListener("pointerdown",e=>{if(!root.contains(e.target)){if(active)active.classList.remove("block-active");closeMenu();}});
  root.addEventListener("paste",e=>{if(!e.clipboardData)return;const files=[...e.clipboardData.items].filter(i=>i.kind==="file"&&i.type.startsWith("image/")).map(i=>i.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();context.images(files);return;}
   const text=e.clipboardData.getData("text/plain"),item=!/\s/.test(text.trim())&&NotesMedia.classify(text.trim());if(item){e.preventDefault();insertMedia(item.kind==="image"?make("image","",{url:item.url,size:"full",alt:""}):make(item.kind==="link"?"web":"video","",{url:item.url,label:""}));return;}
   if(e.target.closest("[contenteditable]")){e.preventDefault();document.execCommand("insertText",false,text);}
  });
  const tools=document.getElementById("selection-tools");document.addEventListener("selectionchange",()=>{const sel=getSelection();if(sel.rangeCount&&!sel.isCollapsed&&root.contains(sel.anchorNode)&&root.contains(sel.focusNode)){selection=sel.getRangeAt(0).cloneRange();tools.hidden=false;}else tools.hidden=true;});
  for(const b of tools.querySelectorAll("button")){b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{if(!selection)return;const sel=getSelection();sel.removeAllRanges();sel.addRange(selection);document.execCommand("styleWithCSS",false,false);document.execCommand(b.dataset.command,false,null);const n=sel.anchorNode?.parentElement?.closest("[contenteditable]");n?.dispatchEvent(new Event("input",{bubbles:true}));};}
  document.getElementById("add-block").onclick=()=>{const row=add(make(),active);focus(row);showMenu(row);sync();};
 }
 return {init,load,insertMedia,removeAudio,blocks,recoverAudio:()=>{const row=add(make(),root.lastElementChild);sync();changeType(row,"audio");},focus:()=>focus(root?.firstElementChild),child:(id,title,row)=>{const b=make("page","",{id,text:title});if(row?.parentElement===root){row.replaceWith(render(b));sync();}else insertMedia(b);}};
})();
