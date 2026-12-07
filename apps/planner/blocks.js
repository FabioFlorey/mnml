"use strict";
const NoteBlocks=(()=>{
 const types=[["text","Text"],["transcript","Transcript"],["h1","Heading 1"],["h2","Heading 2"],["h3","Heading 3"],["bullet","Bullet list"],["number","Numbered list"],["task","Checklist"],["quote","Quote"],["code","Code"],["divider","Divider"],["toggle","Toggle"],["table","Table"],["columns","Columns"],["image","Image"],["video","Video"],["audio","Audio note"],["page","Subpage"],["web","Web link"],["point","Link point"],["reminder","Reminder"],["task_link","Task"],["project_link","Project"]];
 let root,active=null,menu,selection=null,context=null,selectedField=null;
 let wholeSelection=false,batchMode=false,batch=new Set(),cancelTouchDrag=null;
 const canCopyBlock=b=>!["audio","reminder","page"].includes(b.type);
 const make=(type="text",text="",extra={})=>({type,...(type==="code"?{text}:["divider","table","columns","image","video","page","link","web","reminder","audio","point","task_link","project_link"].includes(type)?{}:{runs:text?[{text,marks:[]}]:[]}),...extra});
 const allowed=t=>!context?.allowedTypes||context.allowedTypes.includes(t)||t==="color";
 const nestedTypes=new Set(["text","image","table"]);
 const isNested=column=>!!column[0]?.type;
 const columnItems=column=>isNested(column)?column:[{type:"text",runs:column}];
 const columnEmpty=column=>columnItems(column).every(b=>b.type==="text"&&!lengthOf(b.runs||[]));
 const plain=b=>b.type==="columns"?b.columns.map(column=>columnItems(column).map(textForBlock).join("\n")).join("\n"):b.runs?.map(r=>r.text).join("")||b.text||"";
 function columnLocation(row,node=document.activeElement){
  if(row?.block?.type!=="columns"||row.parentElement!==root)return null;
  const item=node?.closest?.("[data-column-item]");
  if(item&&row.contains(item))return {column:Number(item.dataset.columnIndex),index:Number(item.dataset.columnItem)};
  return row.columnLocation||null;
 }
 function focusColumn(row,column,index){
  const item=row.querySelector('[data-column-index="'+column+'"][data-column-item="'+index+'"]');
  if(!item){focus(row);return;}
  row.columnLocation={column,index};
  const field=item.matches("[contenteditable]")?item:item.querySelector("[contenteditable]");
  if(field)caretAt(row,field,0);else{item.focus({preventScroll:true});selectRow(row);refreshTools();}
  requestAnimationFrame(revealCaret);
 }
 function captureInsertion(row=active,location=columnLocation(row),consume=false){
  const originalRoot=root,originalBlock=row?.block;
  const column=location&&originalBlock?.columns?.[location.column];
  const entry=column&&isNested(column)?column[location.index]:null,commandText=consume&&column?plain(entry||{runs:column}):null;
  const valid=()=>root===originalRoot&&!!root&&(!row||row.parentElement===root&&row.block===originalBlock)&&(!column||originalBlock.columns[location.column]===column&&(!entry||column[location.index]===entry)&&(!consume||plain(entry||{runs:column})===commandText));
  return {valid,insert(items){
   if(!valid())throw Error("Insertion target changed");
   if(!items.length)return;
   if(column&&items.every(b=>nestedTypes.has(b.type))){
    const list=columnItems(column).slice(),i=Math.max(0,Math.min(location.index,list.length-1)),current=list[i];
    const command=consume&&current?.type==="text"&&/^\/[^/\n]*$/.test(plain(current));
    const empty=current?.type==="text"&&!lengthOf(current.runs||[]);
    const replaceCurrent=command||empty;
    if(list.length+items.length-(replaceCurrent?1:0)>200)throw Error("Column block limit reached");
    const at=i+(replaceCurrent?0:1);list.splice(at,replaceCurrent?1:0,...items);
    originalBlock.columns[location.column]=list;
    const fresh=replace(row);focusColumn(fresh,location.column,at+items.length-1);
   }else{
    if(root.children.length+items.length>5000)throw Error("Note block limit reached");
    let last=row;for(const b of items)last=add(b,last);selectRow(last);sync();focus(last);
   }
  }};
 }

 const savedPlannerRows=new WeakSet();
 function plannerRows(){return [...root.children].filter(r=>["task_link","project_link"].includes(r.block.type)).map(row=>({row,type:row.block.type,id:row.block.target_id}));}
 function markPlannerRows(rows){
  for(const entry of rows)if(entry.row.parentElement===root&&entry.row.block.type===entry.type&&entry.row.block.target_id===entry.id)savedPlannerRows.add(entry.row);
  if(typeof Planner!=="undefined")Planner.refresh();
 }
 function blocks(){return structuredClone([...root.children].map(r=>r.block));}
 const element=AppUI.element;
 const blockIcons={"Column layout":"columns","Color":"circle-half-stroke","Change block type":"list","Insert below":"plus","Text":"file-lines","Transcript":"file-lines","Heading 1":"heading","Heading 2":"heading","Heading 3":"heading","Bullet list":"list-ul","Numbered list":"list-ol","Checklist":"square-check","Quote":"quote-left","Code":"code","Divider":"minus","Toggle":"chevron-down","Table":"table","Columns":"columns","Image":"image","Video":"video","Audio note":"microphone","Subpage":"file-circle-plus","Web link":"link","Reminder":"bell","Link point":"location-dot","Delete block":"trash-can","Move down":"arrow-down","Move up":"arrow-up","Close":"xmark","Rename audio":"pen","+ Row":"plus","+ Column":"plus"};
 function button(text,fn,title){const b=element("button",tr(text));b.type="button";b.setAttribute("aria-label",tr(title||text));b.onclick=fn;if(blockIcons[text])AppIcons.set(b,blockIcons[text],title||text,true);return b;}
 function selectRow(row){if(active&&active!==row)active.classList.remove("block-active");active=row;row?.classList.add("block-active");}
 function focus(row){focusBoundary(row,false);refreshTools();requestAnimationFrame(revealCaret);}
 // Chrome adds a terminal newline/BR to keep the caret on the last
 // empty visual line. Store logical line breaks, not that DOM placeholder.
 function safeHref(value){try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password&&u.href.length<=8192?u.href:"";}catch{return "";}}
 function richFill(node,runs){
  for(const r of runs||[]){let n=document.createTextNode(r.text);for(const mark of r.marks||[]){const w=element({bold:"strong",italic:"em",strike:"s",code:"code",highlight:"mark",underline:"u"}[mark]);w.append(n);n=w;}const href=r.href&&safeHref(r.href);if(href){const a=element("a");a.href=href;a.target="_blank";a.rel="noopener noreferrer";a.append(n);n=a;}node.append(n);}
  if((runs||[]).at(-1)?.text.endsWith("\n"))node.append(document.createTextNode("\n"));
 }
 const blockTag=n=>n.nodeType===1&&["DIV","P"].includes(n.tagName);
 function lastLeaf(node){let n=node;while(n.lastChild)n=n.lastChild;return n;}
 function richRuns(node,trim=true){
  const out=[],last=lastLeaf(node),placeholder=trim&&(last.nodeName==="BR"||last.nodeType===3&&last.nodeValue==="\n")?last:null;
  function push(text,marks,href){if(!text)return;const m=[...marks].sort(),prev=out.at(-1);if(prev&&prev.marks.join(",")===m.join(",")&&(prev.href||"")===(href||""))prev.text+=text;else out.push({text,marks:m,...(href?{href}:{})});}
  function walk(parent,marks,href=""){
   let previous=null;
   for(const n of parent.childNodes){
    if(n.nodeType!==1&&n.nodeType!==3||n.nodeType===3&&!n.nodeValue)continue;
    if(previous&&(blockTag(previous)||blockTag(n)))push("\n",marks,href);
    previous=n;
    if(n===placeholder||n.nodeName==="BR"&&parent.childNodes.length===1)continue;
    if(n.nodeType===3){push(n.nodeValue,marks,href);continue;}
    if(n.nodeName==="BR"){push("\n",marks,href);continue;}
    const mark={B:"bold",STRONG:"bold",I:"italic",EM:"italic",S:"strike",STRIKE:"strike",DEL:"strike",CODE:"code",MARK:"highlight",U:"underline"}[n.tagName];
    walk(n,mark?[...new Set([...marks,mark])]:marks,n.tagName==="A"?safeHref(n.getAttribute("href")):href);
   }
  }
  walk(node,[]);return out;
 }
 const formatMarks={bold:"bold",italic:"italic",strikeThrough:"strike",highlight:"highlight",underline:"underline",code:"code"};
 const richTypes=new Set(["text","transcript","h1","h2","h3","bullet","number","task","quote"]);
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
  for(const r of runs){const text=r.text.slice(Math.max(0,start-at),Math.max(0,end-at));if(text)result.push({text,marks:[...r.marks],...(r.href?{href:r.href}:{})});at+=r.text.length;if(at>=end)break;}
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
  else{selectRow(row);row.focus({preventScroll:true});}
 }
 function eraseEmpty(row){
  closeMenu();const prev=row.previousElementSibling,next=row.nextElementSibling;
  row.remove();
  const target=prev||next||add(make());
  focusBoundary(target,!!prev);sync();
 }
 function sync(group=null){if(root)context.update(blocks(),group);}
 function edit(row,text,plainMode=false,save=null){
  const n=element("div",undefined,"block-text");n.contentEditable=plainMode?"plaintext-only":"true";n.spellcheck=!plainMode;n.setAttribute("enterkeyhint","enter");n.dataset.placeholder=tr("Start writing…");
  richFill(n,plainMode?[{text:text||"",marks:[]}]:text);
  n.addEventListener("focus",()=>{context.history?.breakGroup();selectRow(row);refreshTools();});
  function update(event){
   const runs=richRuns(n),value=plainMode?runs.map(r=>r.text).join(""):runs;
   if(save)save(value);else if(plainMode)row.block.text=value;else row.block.runs=value;
   const type=event?.inputType;
   if(type==="insertText"&&!event.isComposing&&!save&&!plainMode&&row.block.type==="text"){
    const shortcut={"# ":"h1","## ":"h2","### ":"h3","- ":"bullet","* ":"bullet","[] ":"task","[ ] ":"task","1. ":"number","> ":"quote"}[plain(row.block).replace(/\u00a0/g," ")];
    if(shortcut){const b=make(shortcut,"",row.block.color?{color:row.block.color}:{}),fresh=render(b);row.replaceWith(fresh);sync();focus(fresh);return;}
   }
   const group=["insertText","insertCompositionText","deleteContentBackward","deleteContentForward"].includes(type)?[...root.children].indexOf(row)+":"+[...row.querySelectorAll("[contenteditable]")].indexOf(n)+":"+type:null;
   sync(group);const t=plain(row.block);
   if(save&&!plainMode&&row.block.type==="columns"&&n.classList.contains("note-column")&&/^\/[^/\n]*$/.test(value.map(r=>r.text).join(""))){
    openBlockPicker(row,"nested-slash",value.map(r=>r.text).join("").slice(1),columnLocation(row,n));
   }else if(!save&&!plainMode&&row.block.type!=="toggle"&&/^\/[^/\n]*$/.test(t)){
    if(/^\/colou?r$/i.test(t))openColors(row,true);else showMenu(row,t.slice(1),true);
   }else if(row.block.type==="text"&&/\n\/(?:a|au|aud|audi|audio)$/i.test(t))showMenu(row,"audio",true);else closeMenu();
   refreshTools();
  }
  n.addEventListener("input",update);
  let held=null,holdTimer=0;
  const clearHold=()=>{clearTimeout(holdTimer);held=null;};
  function selectWord(x,y){
   if(!n.isConnected)return;
   const existing=selectionIn(n);if(existing&&!existing.collapsed)return;
   const point=document.caretRangeFromPoint?.(x,y);
   if(!point||!n.contains(point.startContainer))return;
   const node=point.startContainer;if(node.nodeType!==3||!node.length)return;
   let a=Math.min(point.startOffset,node.length-1),b=a+1;
   while(a>0&&!/\s/.test(node.data[a-1]))a--;
   while(b<node.length&&!/\s/.test(node.data[b]))b++;
   n.focus({preventScroll:true});const range=document.createRange();range.setStart(node,a);range.setEnd(node,b);
   const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
  }
  n.addEventListener("pointerdown",e=>{
   context.history?.breakGroup();clearHold();if(e.pointerType!=="touch"||!e.isPrimary||e.button!==0)return;
   held={x:e.clientX,y:e.clientY,id:e.pointerId};
   holdTimer=setTimeout(()=>{if(held){const {x,y}=held;selectWord(x,y);}},550);
  });
  n.addEventListener("pointermove",e=>{if(held&&Math.hypot(e.clientX-held.x,e.clientY-held.y)>10)clearHold();});
  for(const event of ["pointerup","pointercancel","pointerleave","lostpointercapture"])n.addEventListener(event,clearHold);
  n.addEventListener("contextmenu",e=>{clearHold();selectWord(e.clientX,e.clientY);});

  let insertingBreak=false;
  function enter(e){
   if(insertingBreak)return false;
   const range=selectionIn(n);if(!range)return false;
   const kind=row.block.type;
   if(kind==="columns"&&n.classList.contains("note-column")&&!menu.hidden&&menu.dataset.pickerMode==="nested-slash"){e.preventDefault();return true;}
   if(!save&&!plainMode&&/^\/colou?r$/i.test(plain(row.block))){e.preventDefault();openColors(row,true);return true;}
   if(kind==="toggle"&&!save&&!e.shiftKey&&e.inputType!=="insertLineBreak"){
    e.preventDefault();closeMenu();
    row.openToggle(true);
    caretAt(row,row.querySelector(".toggle-body"),0);return true;
   }
   // Enter creates a fresh editable row. Shift+Enter, code and nested
   // fields retain internal line breaks.
   if(!save&&!plainMode&&kind!=="toggle"&&richTypes.has(kind)&&!e.shiftKey){
    e.preventDefault();closeMenu();
    const runs=richRuns(n),start=offsetIn(n,range.startContainer,range.startOffset),end=offsetIn(n,range.endContainer,range.endOffset);
    const left=sliceRuns(runs,0,start),right=sliceRuns(runs,end);
    row.block.runs=left;n.replaceChildren();richFill(n,left);
    const nextType=listTypes.has(kind)&&lengthOf(left)+lengthOf(right)>0?kind:kind==="transcript"&&lengthOf(right)>0?"transcript":kind==="quote"?"quote":"text";
    if(listTypes.has(kind)&&nextType==="text"&&!lengthOf(left)&&!lengthOf(right)){
     const fresh=render(make("text","",row.block.color?{color:row.block.color}:{}));row.replaceWith(fresh);sync();focus(fresh);return;
    }
    const next=add(make(nextType,"",{runs:right,...(row.block.color?{color:row.block.color}:{}),...(listTypes.has(nextType)&&row.block.indent?{indent:row.block.indent}:{})}),row);
    sync();caretAt(next,next.querySelector("[contenteditable]"),0);requestAnimationFrame(revealCaret);return true;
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
   if(empty&&kind==="text"&&(prev||row.nextElementSibling)){e.preventDefault();eraseEmpty(row);return true;}
   if(!empty&&listTypes.has(kind)&&(!prev||prev.block.type!==kind)){
    e.preventDefault();const fresh=render(make("text","",{runs:current,...(row.block.color?{color:row.block.color}:{})}));row.replaceWith(fresh);sync();focus(fresh);return true;
   }
   if(!prev)return false;
   const before=prev.block;
   if(richTypes.has(kind)&&richTypes.has(before.type)&&(kind===before.type||kind==="text"&&before.type!=="transcript")){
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
   e.preventDefault();focusBoundary(prev,true);return true;
  }
  n.addEventListener("keydown",e=>{
   if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key))context.history?.breakGroup();
   if(e.key==="Escape"){closeMenu();return;}
   if(e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.key==="Enter")enter(e);else if(e.key==="Backspace")backspace(e);
   else if(!save&&!e.shiftKey&&["ArrowLeft","ArrowRight"].includes(e.key)){
    const range=selectionIn(n);if(range?.collapsed){const at=offsetIn(n,range.startContainer,range.startOffset),left=e.key==="ArrowLeft";
     const other=left?row.previousElementSibling:row.nextElementSibling;
     if(other&&(left?at===0:at===lengthOf(richRuns(n)))){e.preventDefault();focusBoundary(other,left);}
    }
   }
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
   result.push(make("transcript",text.slice(at,end)));at=end;
  }
  return result;
 }
 function closeMenu(){if(!menu)return;menu.hidden=true;menu.replaceChildren();menu.onkeydown=null;menu.classList.remove("notes-insert-picker");delete menu.dataset.mode;delete menu.dataset.pickerMode;menu.removeAttribute("aria-label");refreshTools();}
 // Remote pictures use the same local attachment pipeline as file
 // imports. Only replace the captured row/item after a valid download.
 function imageTarget(row,old,location=null){
  const original=row.block,column=location&&original.columns?.[location.column],before=JSON.stringify(old);
  const valid=()=>row.parentElement===root&&row.block===original&&JSON.stringify(old)===before&&(location?!!column&&original.columns[location.column]===column&&column[location.index]===old:original===old);
  return {valid,insert(items){
   if(!valid())throw Error("Image insertion target changed");
   const b={...items[0],alt:old.alt||"",size:old.size||"full",...(old.frame?{frame:old.frame}:{}),...(old.fit?{fit:old.fit}:{}),...(old.color?{color:old.color}:{})};
   if(column){column[location.index]=b;focusColumn(replace(row),location.column,location.index);}
   else{const n=render(b);row.replaceWith(n);selectRow(n);sync();focus(n);}
  }};
 }
 async function remoteImage(url,target){
  try{await context.remoteImage(url,target);}
  catch(e){context.notice?.(e.message||tr("Image unavailable"));throw e;}
 }
 async function changeType(row,type,literal=false){
  if(!allowed(type))return;
  closeMenu();const old=row.block;if(old.type==="columns")return;let b=make(type,!literal&&plain(old).startsWith("/")?"":plain(old),old.color?{color:old.color}:{});
  if(richTypes.has(type)&&richTypes.has(old.type)&&(literal||!plain(old).startsWith("/")))b.runs=structuredClone(old.runs||[]);
  if(type==="audio"){
   if(old.type==="audio")return;
   const original=plain(old),command=old.type==="text"&&/\n\/(?:a|au|aud|audi|audio)$/i.test(original);
   const plan=(audio,transcript)=>{
    const next=blocks(),i=[...root.children].indexOf(row);
    if(i<0)throw Error("Note is no longer open");
    const additions=[old.color?{...audio,color:old.color}:audio,...transcriptBlocks(transcript)];
    let end;
    if(command){next.splice(i,1,{...old,runs:sliceRuns(old.runs,0,original.lastIndexOf("\n"))},...additions);end=i+additions.length;}
    else if(old.type==="text"&&(!original||original.startsWith("/"))){next.splice(i,1,...additions);end=i+additions.length-1;}
    else{next.splice(i+1,0,...additions);end=i+additions.length;}
    if(end===next.length-1)next.push(make());
    return next;
   };
   NotesAudio.open((blob,duration,transcript,recordingId)=>context.audio(blob,duration,row,b=>{
    const n=render(old.color?{...b,color:old.color}:b);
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
   ReminderEditor.open(draft,result=>{const n=render(old.color?{...result,color:old.color}:result);row.replaceWith(n);selectRow(n);sync();});
   return;
  }
  if(type==="table")b.rows=[["",""],["",""]];
  if(type==="toggle")b.content="";
  if(type==="image"){
   const previous=old.url||old.runs?.length===1&&old.runs[0].href||plain(old).trim();
   const url=await AppUI.ask("Image URL",NotesMedia.classify(previous,true)?previous:"",{inputMode:"url",maxLength:2048});
   if(!url||row.parentElement!==root||row.block!==old)return;
   try{await remoteImage(url,imageTarget(row,old));}catch{}return;
  }
  if(type==="video"){const url=await AppUI.ask("Video or YouTube URL","",{inputMode:"url",maxLength:2048});if(!url)return;const x=NotesMedia.classify(url);if(!x||!["video","youtube"].includes(x.kind))return;b.url=x.url;b.label="";}
  if(type==="web"){const url=await AppUI.ask("Web URL","",{inputMode:"url",maxLength:2048});if(!url)return;const item=NotesMedia.classify(url);if(!item)return;b.url=item.url;b.label="";}
  if(type==="task_link"||type==="project_link"){
   if(typeof Planner==="undefined")return;
   try{
    const id=await Planner.choose(type==="task_link"?"task":"project");
    if(id===null||row.parentElement!==root||row.block!==old)return;
    const n=render({type,target_id:id,...(old.color?{color:old.color}:{})});row.replaceWith(n);selectRow(n);sync();focus(n);
   }catch(e){context.notice?.(e.message);}
   return;
  }
  if(type==="point"){if(typeof PointLibrary!=="undefined")PointLibrary.choose(id=>{if(row.parentElement!==root)return;const n=render({type:"point",point_id:id,...(old.color?{color:old.color}:{})});row.replaceWith(n);selectRow(n);sync();});return;}
  if(type==="page"){context.child(row);return;}
  if(row.parentElement!==root||row.block!==old)return;
  const n=render(b);row.replaceWith(n);if(type==="toggle")n.openToggle(true);sync();focus(n);
 }
 const colors=[["","No color","None"],["grey","Light grey","Grey"],["pink","Pastel pink","Pink"],["peach","Pastel peach","Peach"],["yellow","Pastel yellow","Yellow"],["green","Pastel green","Green"],["blue","Pastel blue","Blue"],["lavender","Pastel lavender","Lavender"]];
 function editableAt(row){
  const n=document.activeElement?.closest?.("[contenteditable]");
  if(n&&row.contains(n))return n;
  return row.querySelector("[contenteditable]:not([contenteditable=false])");
 }
 function openColors(row,command=false,insert=false){
  if(row?.parentElement!==root)return;
  const n=editableAt(row),range=n&&selectionIn(n),offset=range?offsetIn(n,range.endContainer,range.endOffset):n?lengthOf(richRuns(n)):0;
  const start=range?offsetIn(n,range.startContainer,range.startOffset):offset;
  const restore=consume=>{if(n?.isConnected){if(!consume&&start!==offset)selectOffsets(n,start,offset);else caretAt(row,n,consume?0:offset);}else row.focus({preventScroll:true});};
  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode="color";row.append(menu);
  const heading=element("div",undefined,"block-color-heading"),title=element("span",tr("Block background"));
  const cancel=button("Close",()=>{closeMenu();restore(false);});
  AppIcons.set(cancel,"xmark","Close");heading.append(title,cancel);
  const palette=element("div",undefined,"block-palette");palette.setAttribute("role","group");palette.setAttribute("aria-label",tr("Block background"));
  for(const [color,label,short] of colors){
   const b=element("button",undefined,"block-color");b.type="button";b.dataset.blockColor=color||"none";
   b.setAttribute("aria-label",tr(label));b.setAttribute("aria-pressed",String((row.block.color||"")===color));
   const swatch=element("span",undefined,"block-swatch");swatch.setAttribute("aria-hidden","true");
   const sample=element("span","Aa","block-color-sample"),check=element("span",undefined,"block-color-check");
   check.append(AppIcons.svg("check"));swatch.append(sample,check);
   b.append(swatch,element("span",tr(short),"block-color-name"));
   b.onclick=()=>{
    if(row.parentElement!==root)return;
    if(insert){closeMenu();const next=add(make("text","",color?{color}:{}),row);sync();focus(next);return;}
    const consume=command&&/^\/[^/\n]*$/.test(plain(row.block))&&Array.isArray(row.block.runs);
    if(consume){row.block.runs=[];if(n)n.replaceChildren();}
    if(color){row.block.color=color;row.dataset.blockColor=color;}else{delete row.block.color;delete row.dataset.blockColor;}
    closeMenu();sync();selectRow(row);
    restore(consume);
    refreshTools();
   };
   palette.append(b);
  }
  menu.append(heading,palette);placeMenu(row);refreshTools();
 }
 // One picker for +, slash commands and type conversion. Only the
 // operation changes; the visual choices and search are shared.
 function showMenu(row,filter="",slash=false){openBlockPicker(row,slash?"slash":"types",filter);}
 function placeMenu(row){
  if(menu.hidden||!row?.isConnected)return;
  const v=window.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,w=v?.width||innerWidth,h=v?.height||innerHeight;
  const r=row.getBoundingClientRect(),width=Math.min(440,w-16);
  menu.style.width=width+"px";menu.style.left=Math.max(left+8,Math.min(r.left,left+w-width-8))+"px";
  menu.style.maxHeight=Math.max(80,Math.min(h*.60,h-16))+"px";
  const height=menu.getBoundingClientRect().height,below=top+h-8-r.bottom,above=r.top-top-8;
  // Anchor below the active line if it fits, otherwise above it. Keep
  // the list scrollable inside the actual keyboard-reduced viewport.
  const up=below<height&&above>below;
  menu.style.top=Math.max(top+8,Math.min(up?r.top-height:r.bottom,top+h-height-8))+"px";
 }
 // The same layout previews are used for creating and changing columns.
 function columnTile(count,apply,current=null){
  const label=count+" "+tr(count===1?"column":"columns"),tile=button(label,()=>apply(count));
  tile.replaceChildren();tile.dataset.columnCount=String(count);
  if(current!==null)tile.setAttribute("aria-pressed",String(count===current));
  const preview=element("span",undefined,"notes-column-preview");
  preview.dataset.count=String(count);preview.setAttribute("aria-hidden","true");
  for(let i=0;i<count;i++)preview.append(element("span"));
  tile.append(preview,element("span",label));return tile;
 }
 function openColumnLayout(row){
  if(row?.parentElement!==root||row.block.type!=="columns")return;
  const b=row.block,current=b.columns.length,previous=cursor(),loc=columnLocation(row)||{column:0,index:0};
  const item=row.querySelector('[data-column-index="'+loc.column+'"][data-column-item="'+loc.index+'"]');
  const field=document.activeElement?.closest?.("[contenteditable]");
  const localField=field&&item?.contains(field)?(item===field?0:[...item.querySelectorAll("[contenteditable]")].indexOf(field)):-1;
  const restore=()=>{
   if(!row.isConnected)return;
   if(previous)restoreCursor(previous);else focusColumn(row,loc.column,loc.index);
  };
  const cancel=()=>{closeMenu();restore();};
  function apply(count){
   if(row.parentElement!==root||row.block!==b||b.columns.length!==current){closeMenu();return;}
   if(count===current){cancel();return;}
   const source=b.columns.map(columnItems);
   const itemIndex=Math.max(0,Math.min(loc.index,source[loc.column].length-1));
   const offset=source.slice(0,loc.column).reduce((n,c)=>n+c.length,0)+itemIndex;
   const flattened=source.flat().map(item=>({...structuredClone(item),...(b.color&&!item.color?{color:b.color}:{})}));
   let next,targetColumn=loc.column,targetItem=itemIndex;
   if(count===1){
    if(root.children.length-1+flattened.length>5000){context.notice?.("Note block limit reached");return;}
    next=flattened;
   }else{
    const columns=structuredClone(b.columns);
    if(count>current){while(columns.length<count)columns.push([]);}
    else{
     // Preserve reading order. Fold the last column underneath the
     // preceding one, without converting any image or table to text.
     const left=columns[count-1],right=columns[count];
     const l=columnItems(left),rr=columnItems(right);
     if(!right.length){if(loc.column===count){targetColumn=count-1;targetItem=l.length-1;}}
     else if(!left.length){columns[count-1]=right;if(loc.column>=count-1){targetColumn=count-1;targetItem=loc.column===count?itemIndex:0;}}
     else{
      if(l.length+rr.length>200){context.notice?.("Column block limit reached");return;}
      columns[count-1]=[...l,...rr];
      if(loc.column===count){targetColumn=count-1;targetItem=l.length+itemIndex;}
     }
     columns.length=count;
    }
    next=[{...structuredClone(b),columns}];
   }
   // Do not admit a layout change that cannot fit in bounded undo history.
   if((JSON.stringify(b).length+JSON.stringify(next).length)*2+128>4*1024*1024){context.notice?.("Column layout is too large to change safely.");return;}
   const rows=next.map(render),base=[...root.children].indexOf(row);
   closeMenu();row.replaceWith(...rows);context.history?.breakGroup();sync();
   const target=count===1?rows[offset]:rows[0];
   if(!target)return;
   const scope=count===1?target:target.querySelector('[data-column-index="'+targetColumn+'"][data-column-item="'+targetItem+'"]');
   const n=localField>=0&&(scope?.matches("[contenteditable]")?scope:scope?.querySelectorAll("[contenteditable]")[localField]);
   if(n&&previous){const index=[...target.querySelectorAll("[contenteditable]")].indexOf(n);restoreCursor({...previous,index:count===1?base+offset:base,field:index});}
   else if(count===1)focus(target);else focusColumn(target,targetColumn,targetItem);
   requestAnimationFrame(revealCaret);
  }
  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode="column-layout";menu.classList.add("notes-insert-picker");menu.setAttribute("aria-label",tr("Column layout"));row.append(menu);
  const head=element("div",undefined,"block-color-heading"),title=element("span",tr("Column layout")),close=button("Close",cancel);
  AppIcons.set(close,"xmark","Close");head.append(title,close);
  const grid=element("div",undefined,"notes-insert-grid");
  for(const count of [1,2,3])grid.append(columnTile(count,apply,current));
  menu.append(head,grid);menu.onkeydown=e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel();}};
  placeMenu(row);refreshTools();
 }
 function openBlockPicker(row,mode="insert",filter="",nestedLocation=undefined){
  row=row?.parentElement===root?row:root.lastElementChild;
  if(!row||["types","text-types"].includes(mode)&&["audio","columns"].includes(row.block.type))return;
  const location=nestedLocation===undefined?mode==="insert"?columnLocation(row):null:nestedLocation;
  const nested=!!location&&row.block.type==="columns",target=nested?captureInsertion(row,location,mode==="nested-slash"):null;
  if(nested&&mode==="insert")mode="nested";
  const previous=cursor(),cancel=()=>{closeMenu();if(previous)restoreCursor(previous);else if(row.isConnected){if(location)focusColumn(row,location.column,location.index);else focus(row);}};
  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode=mode;menu.dataset.pickerMode=mode;menu.classList.add("notes-insert-picker");menu.setAttribute("aria-label",tr(["types","text-types"].includes(mode)?"Change block type":"Add block"));row.append(menu);
  const head=element("div",undefined,"notes-picker-head"),search=element("input"),grid=element("div",undefined,"notes-insert-grid"),foot=element("div",undefined,"notes-picker-foot");
  const more=button("More block types",()=>{expanded=!expanded;draw();});
  const close=button("Close",cancel);AppIcons.set(close,"xmark","Close");
  search.type="search";search.placeholder=tr("Find block type");search.setAttribute("aria-label",tr("Find block type"));search.value=filter;
  head.append(search,close);menu.append(head,grid,foot);let expanded=false;
  const common=[["text","Text","Aa"],["h1","Heading","Aa"],["task","Checklist","☐ Task"],["bullet","Bullet list","• Aa"],["image","Image",""],["table","Table","▦"]];
  const samples={text:"Aa",transcript:"Aa",h1:"Aa",h2:"Aa",h3:"Aa",task:"☐ Task",bullet:"• Aa",number:"1. Aa",quote:"❝ Aa",code:"{ }",toggle:"▸ Aa",table:"▦",divider:"—"};
  function choose(t){
   if(t==="note-reference"&&context.noteLink&&mode==="insert"){
    const destination=captureInsertion(row,null);closeMenu();context.noteLink(destination);return;
   }
   if(!allowed(t))return;
   if(t==="columns"){
    grid.replaceChildren();
    for(const count of [2,3])grid.append(columnTile(count,()=>{
     closeMenu();if(row.parentElement!==root)return;
     const runs=mode!=="insert"&&!plain(row.block).startsWith("/")?structuredClone(row.block.runs||[]):[];
     const b=make("columns","",{columns:[runs,...Array.from({length:count-1},()=>[])],...(mode!=="insert"&&row.block.color?{color:row.block.color}:{})});
     const next=mode==="insert"?add(b,row):render(b);
     if(mode!=="insert")row.replaceWith(next);sync();focus(next);
    }));
    foot.replaceChildren(button("Back",draw));foot.hidden=false;placeMenu(row);return;
   }
   if(t==="color"){openColors(row,mode==="slash",mode==="insert");return;}
   if(t==="image"){
    // Keep both supported image sources available in every entry path.
    grid.replaceChildren();
    const tile=(label,fn)=>{const b=button(label,fn);grid.append(b);};
    tile("Choose image file",()=>{closeMenu();selectRow(row);context.file?.(target||captureInsertion(row,null));});
    if(context.remoteImage)tile("Paste image URL",()=>apply("image"));
    if(context.pasteImage)tile("Paste image",()=>{const destination=target||captureInsertion(row,null);closeMenu();context.pasteImage(destination);});
    foot.replaceChildren(button("Back",draw));foot.hidden=false;placeMenu(row);return;
   }
   apply(t);
  }
  async function apply(t){
   closeMenu();
   if(nested){
    let b;
    if(t==="text")b=make();
    else if(t==="table")b=make("table","",{rows:[["",""],["",""]]});
    else if(t==="image"){
     const url=await AppUI.ask("Image URL","",{inputMode:"url",maxLength:2048});if(!url)return;
     try{await remoteImage(url,target);}catch{}return;
    }
    if(b)try{target.insert([b]);}catch(e){context.notice?.(e.message);}
    return;
   }
   if(row.parentElement!==root)return;
   if(mode!=="insert"){changeType(row,t,mode==="text-types");return;}
   const next=add(make(),row);selectRow(next);
   if(t==="text"){sync();focus(next);}else{sync();changeType(next,t);}
  }
  function draw(){
   grid.replaceChildren();foot.replaceChildren();
   const q=search.value.trim().toLowerCase(),all=[...types,["color","Color"]].filter(([t])=>t!=="columns"||mode==="insert"||richTypes.has(row.block.type));
   const available=(nested?all.filter(([t])=>nestedTypes.has(t)):mode==="text-types"?all.filter(([t])=>richTypes.has(t)||["code","toggle"].includes(t)):all).filter(([t])=>allowed(t));
   if(!nested&&mode==="insert"&&context.noteLink)available.push(["note-reference","Link note"]);
   const items=q?available.filter(([t,l])=>(t+" "+l+" "+tr(l)+(t==="color"?" colour":"")).toLowerCase().includes(q)):nested?common.filter(([t])=>nestedTypes.has(t)):mode==="text-types"||expanded?available:common;
   for(const [t,l,sample] of items.filter(([t])=>t==="note-reference"||allowed(t))){
    const b=button(l,()=>choose(t));b.replaceChildren();b.dataset.blockChoice=t;
    const preview=element("span",sample||samples[t]||"","notes-insert-preview");preview.dataset.type=t;preview.setAttribute("aria-hidden","true");
    if(!preview.textContent)preview.append(AppIcons.svg(t==="note-reference"?"link":blockIcons[l]||"file-lines"));
    b.append(preview,element("span",tr(l)));if(["types","text-types"].includes(mode))b.setAttribute("aria-pressed",String(row.block.type===t));grid.append(b);
   }
   if(!q&&!nested&&mode!=="text-types"){more.textContent=tr(expanded?"Fewer block types":"More block types");more.setAttribute("aria-label",more.textContent);more.setAttribute("aria-expanded",String(expanded));foot.append(more);}
   if(!items.length&&!foot.children.length)grid.append(element("p",tr("No matching block types"),"notes-picker-empty"));
   foot.hidden=!foot.children.length;placeMenu(row);
  }
  search.oninput=draw;
  search.onkeydown=e=>{
   if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel();}
   else if(e.key==="Enter"){e.preventDefault();if(grid.querySelectorAll("button").length===1)grid.querySelector("button").click();else if(!grid.querySelector("button")&&foot.children.length===1)foot.firstElementChild.click();}
  };
  draw();refreshTools();
 }
 function openInsertPicker(row){openBlockPicker(row);}
 function applyImagePresentation(image,b){
  image.dataset.size=b.size||"full";image.dataset.frame=b.frame||"original";image.dataset.fit=b.fit||"contain";
 }
 function changeImagePresentation(row,item,loc,change){
  if(row.parentElement!==root)return;
  if(loc&&row.block.columns[loc.column]?.[loc.index]!==item||!loc&&row.block!==item)return;
  const wrapper=loc?row.querySelector('[data-column-index="'+loc.column+'"][data-column-item="'+loc.index+'"]'):row;
  const image=wrapper?.querySelector(".block-image");if(!image)return;
  closeMenu();
  Object.assign(item,change);
  // Only update the targeted frame. Do not rebuild the column group,
  // reload the attachment, or replace its editable sibling nodes.
  applyImagePresentation(image,item);
  if(loc)row.columnLocation=loc;
  selectRow(row);wrapper.focus({preventScroll:true});sync();refreshTools();
 }
 function imageActions(row,item,loc){
  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode="image";menu.setAttribute("aria-label",tr("Image"));row.append(menu);
  const title=element("span",tr("Image"),"image-menu-heading");menu.append(title);
  const update=change=>changeImagePresentation(row,item,loc,change);
  if(loc)menu.append(button("Remove column item",()=>{
   closeMenu();const list=row.block.columns[loc.column];if(!isNested(list)||list[loc.index]!==item)return;
   list.splice(loc.index,1);if(!list.length)row.block.columns[loc.column]=[];
   focusColumn(replace(row),loc.column,Math.max(0,loc.index-1));
  }));else menu.append(button("Delete block",()=>confirmRemove(row)));
  menu.append(button("Block actions",()=>blockActions(row,true)));
  const section=label=>menu.append(element("span",tr(label),"image-menu-heading"));
  const choice=(label,selected,change,preview=null)=>{
   const option=button(label,()=>update(change));option.setAttribute("aria-pressed",String(selected));
   if(preview){const sample=element("span",undefined,"image-size-preview");sample.dataset.size=preview;sample.setAttribute("aria-hidden","true");sample.append(element("span"));option.append(sample);}
   menu.append(option);
  };
  section("Image size");
  for(const [size,label] of [["small","Small image"],["medium","Medium image"],["full","Full width"]])choice(label,(item.size||"full")===size,{size},size);
  section("Aspect ratio");
  for(const [frame,label] of [["original","Original"],["square","1:1"],["portrait","3:4"],["landscape","4:3"],["wide","16:9"]])choice(label,(item.frame||"original")===frame,frame==="original"?{frame,fit:"contain"}:{frame});
  section("Image fit");
  for(const [fit,label] of [["contain","Fit"],["cover","Cover"],["fill","Stretch"]]){
   const change={fit};if(fit!=="contain"&&(!item.frame||item.frame==="original"))change.frame="landscape";
   choice(label,(item.fit||"contain")===fit,change);
  }
  menu.append(button("Close",closeMenu));placeMenu(row);refreshTools();
 }
 function blockActions(row,general=false){
  if(row?.parentElement!==root)return;
  const loc=columnLocation(row),item=loc&&columnItems(row.block.columns[loc.column])[loc.index];
  if(!general&&(row.block.type==="image"||item?.type==="image")){imageActions(row,item||row.block,loc);return;}

  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode="actions";row.append(menu);
  const b=row.block;
  menu.append(button("Delete block",()=>confirmRemove(row)),button("Insert below",()=>openInsertPicker(row)),button("Color",()=>openColors(row)));
  if(b.type==="columns"){
   menu.prepend(button("Column layout",()=>openColumnLayout(row)));
   const loc=columnLocation(row);
   menu.append(button("Insert below column group",()=>openBlockPicker(row,"insert","",null)));
   if(loc){
    const column=b.columns[loc.column],item=columnItems(column)[loc.index];
    const update=()=>{closeMenu();focusColumn(replace(row),loc.column,loc.index);};
    if(item?.type==="table"){
     const addRow=button("+ Row",()=>{if(item.rows.length<200){item.rows.push(Array(item.rows[0].length).fill(""));update();}}),addCol=button("Add table column",()=>{if(item.rows[0].length<30){item.rows.forEach(r=>r.push(""));update();}});
     addRow.disabled=item.rows.length>=200;addCol.disabled=item.rows[0].length>=30;menu.append(addRow,addCol);
    }
    if(item?.type==="image")for(const [size,label] of [["small","Small image"],["medium","Medium image"],["full","Full width"]]){
     const option=button(label,()=>changeImagePresentation(row,item,loc,{size}));option.setAttribute("aria-pressed",String((item.size||"full")===size));menu.append(option);
    }
    if(item?.type==="image"||item?.type==="table"){
     menu.prepend(button("Remove column item",()=>{
      closeMenu();const list=b.columns[loc.column];if(!isNested(list)||list[loc.index]!==item)return;
      if(JSON.stringify(item).length*2>3.5*1024*1024){context.notice?.("Selection too large for safe undo. Delete in smaller groups.");return;}
      list.splice(loc.index,1);if(!list.length)b.columns[loc.column]=[];
      focusColumn(replace(row),loc.column,Math.max(0,Math.min(loc.index,list.length-1)));
     }));
    }
   }
  }
  if(!["audio","columns"].includes(b.type))menu.append(button("Change block type",()=>showMenu(row)));
  if(listTypes.has(b.type)){
   const indent=button("Indent",()=>{closeMenu();adjustIndent(row,1);focusBoundary(row,false);});
   const outdent=button("Outdent",()=>{closeMenu();adjustIndent(row,-1);focusBoundary(row,false);});
   AppIcons.set(indent,"indent","Indent",true);AppIcons.set(outdent,"outdent","Outdent",true);
   indent.disabled=(b.indent||0)>=4;outdent.disabled=!(b.indent||0);
   menu.append(indent,outdent);
  }
  if(b.type==="table")menu.append(button("+ Row",()=>{closeMenu();if(b.rows.length<200){b.rows.push(Array(b.rows[0].length).fill(""));replace(row);}}),button("+ Column",()=>{closeMenu();if(b.rows[0].length<30){b.rows.forEach(r=>r.push(""));replace(row);}}));
  if(b.type==="web"&&context.remoteImage)menu.append(button("Convert to image",()=>{closeMenu();remoteImage(b.url,imageTarget(row,b)).catch(()=>{});}));
  if(b.type==="audio")menu.append(button("Rename audio",async()=>{const name=await AppUI.ask("Audio title",b.label||"Voice note");if(row.parentElement===root&&name?.trim()){closeMenu();b.label=[...name.trim()].slice(0,240).join("");replace(row);}}));
  if(b.type==="image")for(const [size,label] of [["small","Small image"],["medium","Medium image"],["full","Full width"]]){
   const option=button(label,()=>changeImagePresentation(row,b,null,{size})),sample=element("span",undefined,"image-size-preview");sample.dataset.size=size;sample.setAttribute("aria-hidden","true");sample.append(element("span"));option.append(sample);option.setAttribute("aria-pressed",String((b.size||"full")===size));menu.append(option);
  }
  const up=button("Move up",()=>{closeMenu();move(row,-1);}),down=button("Move down",()=>{closeMenu();move(row,1);});
  up.disabled=!row.previousElementSibling;down.disabled=!row.nextElementSibling;
  menu.append(up,down,button("Find and replace",()=>{closeMenu();findReplace();}),button("Select blocks",()=>{closeMenu();startBatch(row);}),button("Select all",selectDocument),button("Duplicate block",()=>{closeMenu();duplicateRows([row]);}),button("Close",closeMenu));
  placeMenu(row);refreshTools();
 }
 async function confirmRemove(row){
  if(row.parentElement!==root)return;
  closeMenu();
  if(row.block.type!=="audio")removeBlock(row);
  else if(await AppUI.ask("Permanently delete this recording from this note and its history? This cannot be undone.")&&row.parentElement===root)deleteRecording(row);
 }
 function move(row,delta){const sibling=delta<0?row.previousElementSibling:row.nextElementSibling;if(!sibling)return;if(delta<0)root.insertBefore(row,sibling);else root.insertBefore(sibling,row);sync();focusBoundary(row,false);refreshTools();}
 function pickedRows(){return wholeSelection?[...root.children]:[...root.children].filter(r=>batch.has(r));}
 function clearBatch(){
  wholeSelection=false;batchMode=false;batch.clear();
  for(const row of root.children)row.classList.remove("block-selected");
  root.classList.remove("notes-multiselect");refreshTools();
 }
 function paintBatch(){root.classList.add("notes-multiselect");for(const row of root.children)row.classList.toggle("block-selected",wholeSelection||batch.has(row));refreshTools();}
 function startBatch(row){
  if(!row?.isConnected)return;getSelection()?.removeAllRanges();selection=null;selectedField=null;
  document.activeElement?.blur();wholeSelection=false;batchMode=true;batch=new Set([row]);paintBatch();
 }
 function selectDocument(){
  if(!root||document.querySelector("dialog[open]"))return false;
  const field=document.activeElement,anchor=getSelection()?.anchorNode;
  if(field?.matches("input,textarea"))return false;
  if(!root.contains(field)&&!(anchor&&root.contains(anchor))&&!wholeSelection&&!batchMode&&!selection)return false;
  closeMenu();selection=null;selectedField=null;batchMode=false;batch.clear();wholeSelection=true;
  const textFields=[...root.querySelectorAll("[contenteditable]")].filter(n=>!n.closest("[hidden]"));
  if(textFields.length){const range=document.createRange(),sel=getSelection();range.setStart(textFields[0],0);range.setEnd(textFields.at(-1),textFields.at(-1).childNodes.length);sel.removeAllRanges();sel.addRange(range);}
  paintBatch();return true;
 }
 function textForBlock(b){
  if(b.type==="columns")return plain(b);
  if(b.type==="table")return b.rows.map(r=>r.join("\t")).join("\n");
  if(b.type==="toggle")return plain(b)+(b.content?"\n"+b.content:"");
  if(b.type==="reminder")return [b.title,b.description].filter(Boolean).join("\n");
  return [plain(b),b.label,b.alt,b.url].filter(Boolean).join(" ");
 }
 function selectedText(){return pickedRows().map(r=>textForBlock(r.block)).join("\n");}
 function deletePicked(){
  const picked=pickedRows();
  // Never perform irreversible audio deletion through a bulk edit.
  if(picked.some(r=>r.block.type==="audio")){context.notice?.("Remove recordings individually.");return false;}
  if(!picked.length)return false;
  if(JSON.stringify(picked.map(r=>r.block)).length*2>3.5*1024*1024){context.notice?.("Selection too large for safe undo. Delete in smaller groups.");return false;}
  const next=picked[0].previousElementSibling;for(const row of picked){releaseAudio(row);row.remove();}
  clearBatch();getSelection()?.removeAllRanges();if(!root.children.length)add(make());sync();focus(next?.isConnected?next:root.firstElementChild);return true;
 }
 function duplicateRows(rows){
  if(rows.some(r=>!canCopyBlock(r.block))){context.notice?.("Recordings, reminders and subpages need individual actions.");return;}
  if(!rows.length)return;
  let last=rows.at(-1);for(const row of rows)last=add(structuredClone(row.block),last);
  clearBatch();sync();focus(last);
 }
 function movePicked(delta){
  const rows=pickedRows(),set=new Set(rows);
  for(const r of delta<0?rows:[...rows].reverse()){
   const n=delta<0?r.previousElementSibling:r.nextElementSibling;
   if(n&&!set.has(n)){if(delta<0)root.insertBefore(r,n);else root.insertBefore(n,r);}
  }
  sync();paintBatch();
 }
 async function batchAction(kind){
  const rows=pickedRows();
  if(kind==="move"){
   const value=await AppUI.choose(tr("Move blocks"),[{value:"up",label:tr("Move up")},{value:"down",label:tr("Move down")}]);
   if(value)movePicked(value==="up"?-1:1);else paintBatch();return;
  }
  if(rows.some(r=>!richTypes.has(r.block.type)))return;
  const type=await AppUI.choose(tr("Change block type"),types.filter(([t])=>richTypes.has(t)).map(([t,l])=>({value:t,label:tr(l)})));
  if(!type){paintBatch();return;}
  for(const row of rows){if(!row.isConnected)continue;const b=make(type,"",{runs:structuredClone(row.block.runs||[]),...(row.block.color?{color:row.block.color}:{})}),fresh=render(b);row.replaceWith(fresh);batch.delete(row);batch.add(fresh);}
  sync();paintBatch();
 }
 function adjustIndent(row,delta){
  if(!row||!listTypes.has(row.block.type))return;
  const n=Math.max(0,Math.min(4,(row.block.indent||0)+delta));if(n===(row.block.indent||0))return;
  if(n)row.block.indent=n;else delete row.block.indent;row.style.setProperty("--list-indent",String(n));sync();refreshTools();
 }
 function releaseAudio(row){
  if(typeof NotesAudio!=="undefined")NotesAudio.cancelWithin?.(row);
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
  row.remove();focusBoundary(next||add(make()),false);sync();
 }
 function renderImage(content,b,row,location=null){
  const image=element("div",undefined,"block-image");applyImagePresentation(image,b);const a=b.asset?context.asset(b.asset):null;
   if(a){const img=element("img");img.draggable=false;img.alt=b.alt||"Image";img.src="data:"+a.mime+";base64,"+a.data;image.append(img);}else if(b.url){
    const load=button("Load linked image",async()=>{load.disabled=true;try{await remoteImage(b.url,imageTarget(row,b,location));}catch{load.disabled=false;}});
    if(context.remoteImage)image.append(load);else image.append(element("span",tr("Linked image")));
   }else image.append(element("span","Image unavailable"));
  content.append(image);
 }
 function renderTable(content,row,b){
  const table=element("table");
  for(const [i,r] of b.rows.entries()){const tr=element("tr");for(const [j,v] of r.entries()){const cell=element(i===0?"th":"td");cell.append(edit(row,v,true,x=>b.rows[i][j]=x));tr.append(cell);}table.append(tr);}
  content.append(table);
 }
 function renderColumn(row,b,column,i){
  const stack=element("div",undefined,"note-column-stack");
  stack.setAttribute("role","group");stack.setAttribute("aria-label",tr("Column")+" "+(i+1));
  for(const [j,item] of columnItems(column).entries()){
   let n;
   if(item.type==="text"){
    n=edit(row,item.runs,false,v=>{if(isNested(column))item.runs=v;else b.columns[i]=v;});
    n.classList.add("note-column");n.setAttribute("aria-label",tr("Column")+" "+(i+1));n.setAttribute("role","textbox");n.setAttribute("aria-multiline","true");
   }else{
    n=element("div",undefined,"note-column-media");n.tabIndex=0;n.setAttribute("aria-label",tr(item.type==="image"?"Image":"Table")+" · "+tr("Column")+" "+(i+1));
    if(item.type==="image")renderImage(n,item,row,{column:i,index:j});else renderTable(n,row,item);
   }
   n.dataset.columnIndex=String(i);n.dataset.columnItem=String(j);n.dataset.columnType=item.type;
   stack.append(n);
  }
  return stack;
 }
 function render(b){
  const row=element("div",undefined,"note-block");row.block=b;row.dataset.type=b.type;if(colors.some(([c])=>c&&c===b.color))row.dataset.blockColor=b.color;
  row.addEventListener("pointerdown",e=>{if(!batchMode){const loc=columnLocation(row,e.target);if(loc)row.columnLocation=loc;if(wholeSelection)clearBatch();selectRow(row);}});
  row.addEventListener("pointerdown",e=>{if(batchMode)e.preventDefault();},true);
  if(listTypes.has(b.type))row.style.setProperty("--list-indent",String(b.indent||0));
  row.addEventListener("click",e=>{if(!batchMode||e.target.closest(".block-menu"))return;e.preventDefault();e.stopImmediatePropagation();if(batch.has(row))batch.delete(row);else batch.add(row);if(!batch.size)clearBatch();else paintBatch();},true);
  // Non-text blocks are focusable without adding a control to the canvas.
  row.tabIndex=-1;
  row.addEventListener("keydown",e=>{if(e.target===row&&(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10")){e.preventDefault();blockActions(row);}});
  row.addEventListener("focusin",e=>{const loc=columnLocation(row,e.target);if(loc)row.columnLocation=loc;if(e.target===row){selection=null;selectedField=null;getSelection()?.removeAllRanges();requestAnimationFrame(()=>{if(document.activeElement===row){getSelection()?.removeAllRanges();clearSelection();}});}selectRow(row);refreshTools();});
  row.addEventListener("click",e=>{if(!batchMode&&!wholeSelection&&!e.target.closest(".block-menu,[contenteditable],button,a,input,select,textarea,audio,video")){(e.target.closest(".note-column-media")||row).focus({preventScroll:true});selectRow(row);refreshTools();}});
  const content=element("div",undefined,"block-content");row.append(content);
  if(context.desktop){
   const actions=element("span",undefined,"desktop-block-actions");
   const plus=button("",()=>{selectRow(row);openInsertPicker(row);},"Insert below");
   const grip=button("",()=>{selectRow(row);blockActions(row);},"Block actions");
   AppIcons.set(plus,"plus","Insert below");AppIcons.set(grip,"grip-vertical","Block actions");
   for(const n of [plus,grip]){n.type="button";n.addEventListener("mousedown",e=>e.preventDefault());}
   const clearDrag=()=>{context.dragRow=null;for(const n of root.children)n.classList.remove("block-dragging","block-drop-before","block-drop-after");};
   grip.draggable=true;grip.addEventListener("dragstart",e=>{if(root.inert){e.preventDefault();return;}context.dragRow=row;e.dataTransfer.setData("text/plain","");e.dataTransfer.effectAllowed="move";row.classList.add("block-dragging");});
   grip.addEventListener("dragend",clearDrag);
   row.addEventListener("dragover",e=>{if(!context.dragRow||context.dragRow===row)return;e.preventDefault();e.dataTransfer.dropEffect="move";const after=e.clientY>row.getBoundingClientRect().top+row.getBoundingClientRect().height/2;for(const n of root.children)n.classList.remove("block-drop-before","block-drop-after");row.classList.add(after?"block-drop-after":"block-drop-before");});
   row.addEventListener("drop",e=>{const source=context.dragRow;if(!source||source===row||source.parentElement!==root)return;e.preventDefault();const after=e.clientY>row.getBoundingClientRect().top+row.getBoundingClientRect().height/2;root.insertBefore(source,after?row.nextElementSibling:row);clearDrag();selectRow(source);sync();});
   actions.append(plus,grip);row.append(actions);
  }

  if(b.type==="reminder"){
   const summary=button("",()=>{if(context.openReminder?.(b))return;ReminderEditor.open(b,result=>{const n=render(b.color?{...result,color:b.color}:result);row.replaceWith(n);selectRow(n);sync();});},"Edit reminder");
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
  else if(b.type==="columns"){
   const layout=element("div",undefined,"note-columns");layout.dataset.count=String(b.columns.length);
   for(const [i,column] of b.columns.entries())layout.append(renderColumn(row,b,column,i));
   content.append(layout);
  }
  else if(b.type==="table")renderTable(content,row,b);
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
  else if(b.type==="image"){renderImage(content,b,row);}
  else if(b.type==="web")NotesMedia.renderLink(content,b.url,b.label||"");
  else if(b.type==="video")NotesMedia.render(content,b.url,b.label||"");
  else if(b.type==="task_link"||b.type==="project_link"){
   if(typeof Planner!=="undefined")Planner.mount(content,b.target_id,{kind:b.type==="task_link"?"task":"project",compact:true,active:()=>row.isConnected&&savedPlannerRows.has(row)});
   else content.append(element("p","Record unavailable"));
  }
  else if(b.type==="point"){
   const a=element("button",tr("Point unavailable"),"block-page");a.type="button";a.disabled=true;
   if(typeof PointLibrary!=="undefined"){PointLibrary.label(b.point_id,a);a.onclick=()=>PointLibrary.guide(b.point_id);}
   content.append(a);
  }
  else if(b.type==="page"||b.type==="link"){const a=element("a",b.text||"Untitled page","block-page");a.prepend(AppIcons.svg("file-lines"),document.createTextNode(" "));a.href="/planner/edit/?id="+encodeURIComponent(b.id);content.append(a);}
  else {if(b.type==="task"){const check=element("input");check.type="checkbox";check.checked=!!b.checked;check.onchange=()=>{b.checked=check.checked;sync();};content.append(check);}else if(b.type==="bullet"||b.type==="number")content.append(element("span",b.type==="bullet"?"•":(1)+".","block-marker"));content.append(edit(row,b.type==="code"?b.text:b.runs,b.type==="code"));}
  if(!row.querySelector("[contenteditable]"))row.tabIndex=0;
  return row;
 }
 function replace(row){const n=render(row.block);releaseAudio(row);row.replaceWith(n);selectRow(n);sync();return n;}
 function add(b,after=null){const row=render(b);if(after?.parentElement===root)root.insertBefore(row,after.nextElementSibling);else root.append(row);return row;}
 function load(data){if(!root)return;clearBatch();clearSelection();closeMenu();releaseAudio(root);root.replaceChildren();active=null;(data.length?structuredClone(data):[make()]).forEach(b=>add(b));refreshTools();}
 function insertMedia(b){captureInsertion().insert([b]);}
 // The browser's word-selection handles remain usable; our own toolbar
 // stays in the visible area above the IME and preserves the exact range.
 let nativeBodySelection=false;
 function reportBodySelection(value){
  if(nativeBodySelection===value)return;
  nativeBodySelection=value;window.PeaNative?.notesBodySelection?.(value);
 }
 function clearSelection(){selection=null;selectedField=null;reportBodySelection(false);refreshTools();}
 function refreshTools(){
  const tools=document.getElementById("selection-tools");if(!tools||!root)return;
  const focused=document.activeElement,field=focused?.closest?.("[contenteditable]");
  if(focused?.matches(".note-block,.note-column-media")){selection=null;selectedField=null;}
  const row=field&&root.contains(field)?field.closest(".note-block"):active?.parentElement===root&&(focused?.closest?.(".note-block,#selection-tools")||selection)?active:null;
  const selecting=!!(selection&&selectedField?.isConnected);
  reportBodySelection(root.isConnected&&!document.hidden&&!document.querySelector("dialog[open]")&&(selecting||wholeSelection||batchMode));

  tools.dataset.mode=wholeSelection?"document":batchMode?"blocks":selecting?"selection":"editing";
  document.body.classList.toggle("notes-writing",!!field&&root.contains(field)||document.activeElement?.id==="title");
  tools.hidden=!(row||selecting||wholeSelection||batchMode)||!menu?.hidden||!!document.querySelector("dialog[open]");
  tools.setAttribute("aria-label",tr(selecting?"Selection actions":"Writing actions"));
  const count=tools.querySelector(".notes-selected-count");if(count){count.hidden=!(wholeSelection||batchMode);count.textContent=pickedRows().length+" "+tr("selected");}
  for(const b of tools.querySelectorAll("[data-tools-mode]")){
   const m=b.dataset.toolsMode,now=tools.dataset.mode;b.hidden=!(m==="both"||m===now||m==="row"&&["editing","selection"].includes(now)||m==="text"&&["selection","document"].includes(now)||m==="batch"&&["document","blocks"].includes(now));
  }
  const target=selecting?selectedField:field;
  const clear=tools.querySelector("[data-clear-format]");if(clear)clear.disabled=target?.contentEditable==="plaintext-only";
  const convert=tools.querySelector("[data-convert-selection]");if(convert)convert.disabled=!row||!(richTypes.has(row.block.type)||row.block.type==="code");

  const link=tools.querySelector("[data-inline-link]");if(link)link.disabled=target?.contentEditable==="plaintext-only";
  const duplicate=tools.querySelector('[aria-label="'+tr("Duplicate blocks")+'"]');if(duplicate)duplicate.disabled=pickedRows().some(r=>!canCopyBlock(r.block));
  const erase=tools.querySelectorAll('[data-tools-mode=blocks],[data-tools-mode=document]');
  for(const b of erase){if(b.hasAttribute("data-batch-delete"))b.disabled=pickedRows().some(r=>r.block.type==="audio");if(b.hasAttribute("data-batch-convert"))b.disabled=pickedRows().some(r=>!richTypes.has(r.block.type));}
  const historyState=context.history?.state()||{};for(const b of tools.querySelectorAll("[data-history]"))b.disabled=!historyState[b.dataset.history];
  const selectedRuns=selecting&&target?.contentEditable!=="plaintext-only"?sliceRuns(richRuns(target),offsetIn(target,selection.startContainer,selection.startOffset),offsetIn(target,selection.endContainer,selection.endOffset)):[];
  for(const b of tools.querySelectorAll("[data-command]:not([data-command=''])")){
   b.disabled=!wholeSelection&&target?.contentEditable==="plaintext-only";
   const runs=wholeSelection?pickedRows().flatMap(r=>r.block.type==="columns"?r.block.columns.flatMap(column=>columnItems(column).flatMap(item=>item.runs||[])):r.block.runs||[]):selectedRuns;
   const mark=formatMarks[b.dataset.command],marked=runs.filter(r=>r.marks.includes(mark)).length;
   b.setAttribute("aria-pressed",marked===0?"false":marked===runs.length?"true":"mixed");
  }
  if(!tools.hidden)positionTools();
  document.body.classList.toggle("notes-accessory-visible",!tools.hidden);
  document.body.classList.toggle("notes-selection-visible",!tools.hidden&&selecting&&!wholeSelection&&!batchMode);
 }
 function positionTools(){
  const tools=document.getElementById("selection-tools");if(!tools||tools.hidden)return;
  const v=window.visualViewport;
  tools.style.bottom=Math.max(0,innerHeight-(v?v.offsetTop+v.height:innerHeight))+"px";
  tools.style.left=(v?.offsetLeft||0)+"px";tools.style.width=(v?.width||innerWidth)+"px";
 }
 function revealCaret(){
  const tools=document.getElementById("selection-tools"),n=document.activeElement?.closest?.("[contenteditable]");
  if(!tools||tools.hidden||!n||!root.contains(n)||!menu.hidden)return;
  const range=selectionIn(n);if(!range?.collapsed)return;
  const r=range.getBoundingClientRect(),edge=tools.getBoundingClientRect().top;
  if(r.height>0&&r.bottom>edge-8)window.scrollBy(0,r.bottom-edge+12);
 }
 function selectedRow(){return selectedField?.closest(".note-block");}
 function restoreSelection(){
  if(!selection||!selectedField?.isConnected)return false;
  const range=selection.cloneRange();selectedField.focus({preventScroll:true});
  const sel=getSelection();sel.removeAllRanges();sel.addRange(range);return true;
 }
 function selectOffsets(n,start,end){
  const locate=offset=>{
   const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let t;
   while((t=walker.nextNode())){if(offset<=t.length)return [t,offset];offset-=t.length;}
   return [n,n.childNodes.length];
  };
  const range=document.createRange();range.setStart(...locate(start));range.setEnd(...locate(end));
  n.focus({preventScroll:true});const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
 }
 function formatSelection(command){
  if(wholeSelection){
   const mark=formatMarks[command];if(!mark)return;
   const groups=pickedRows().flatMap(row=>{
    const nodes=[...row.querySelectorAll("[contenteditable]")];
    return row.block.type==="columns"?row.block.columns.flatMap((column,i)=>columnItems(column).flatMap((item,j)=>item.type==="text"?[{runs:item.runs,field:row.querySelector('[data-column-index="'+i+'"][data-column-item="'+j+'"]')}]:[])):Array.isArray(row.block.runs)?[{runs:row.block.runs,field:nodes[0]}]:[];
   });
   const remove=groups.flatMap(g=>g.runs).every(r=>r.marks.includes(mark));
   for(const {runs,field} of groups){
    for(const run of runs)run.marks=remove?run.marks.filter(m=>m!==mark):[...new Set([...run.marks,mark])].sort();
    if(field){field.replaceChildren();richFill(field,runs);}
   }sync();paintBatch();return;
  }
  if(!restoreSelection())return;
  const n=selectedField,range=selectionIn(n);if(!range||range.collapsed||n.contentEditable==="plaintext-only")return;
  const runs=richRuns(n),a=offsetIn(n,range.startContainer,range.startOffset),b=offsetIn(n,range.endContainer,range.endOffset);
  const mark=formatMarks[command];if(!mark||a===b)return;
  const middle=sliceRuns(runs,a,b),remove=middle.every(r=>r.marks.includes(mark));
  for(const r of middle)r.marks=remove?r.marks.filter(m=>m!==mark):[...new Set([...r.marks,mark])].sort();
  n.replaceChildren();richFill(n,[...sliceRuns(runs,0,a),...middle,...sliceRuns(runs,b)]);
  n.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(n,a,b);
 }
 function setupSelection(){
  const tools=document.getElementById("selection-tools");
  if(!tools)return;
  tools.replaceChildren();
  const action=(icon,label,fn,mode="both",command="")=>{
   const b=button(label,fn);AppIcons.set(b,icon,label);b.dataset.command=command;b.dataset.toolsMode=mode;
   b.onpointerdown=e=>e.preventDefault();tools.append(b);
   const descriptions={Undo:"Undo the last document edit.",Redo:"Redo an undone document edit.","Insert below":"Insert a new block below the active block.","Change block type":"Choose a different type for this block.","Column layout":"Choose one, two or three columns without losing content.","Inline link":"Set or remove the web link on the selected text.","More selection actions":"Open the remaining actions for the current text selection.",Bold:"Toggle bold on the selected text.",Italic:"Toggle italic on the selected text.",Strikethrough:"Toggle strikethrough on the selected text.","Block background":"Choose a background color for this block.","Block actions":"Open actions for the active block.","Delete block":"Delete the active block after confirmation.","Find and replace":"Find text in this note and optionally replace it."};
   let heldRange=null,heldField=null,heldRow=null;
   if(typeof AppUI!=="undefined"&&label!=="Block actions")AppUI.explain(b,label,()=>{
    heldRange=selection?.cloneRange()||null;heldField=selectedField;heldRow=current();
    return descriptions[label]||label;
   },()=>{
    if(wholeSelection||batchMode){paintBatch();}
    else if(heldRange&&heldField?.isConnected){selection=heldRange;selectedField=heldField;restoreSelection();}
    else if(heldRow?.isConnected){const field=editableAt(heldRow);field?.focus({preventScroll:true});}
    refreshTools();heldRange=null;heldField=null;heldRow=null;
   });return b;
  };
  const current=()=>selectedRow()||document.activeElement?.closest?.(".note-block")||active;
  const withRow=fn=>{const row=current();if(row?.parentElement===root)fn(row);};
  const count=element("span",undefined,"notes-selected-count");count.hidden=true;tools.append(count);
  const handle=action("grip-vertical","Block actions",()=>withRow(blockActions),"editing");
  handle.classList.add("notes-toolbar-grip");
  handle.addEventListener("contextmenu",e=>e.preventDefault());
  handle.setAttribute("aria-description",tr("Tap for block actions. Hold and drag to reorder the active block."));
  // The grip belongs to the toolbar, never the writing surface.
  let touchDrag=null,ignoreClick=false;
  const haptic=()=>window.PeaNative?.notesHaptic?.();
  const stopDrag=commit=>{
   if(!touchDrag)return;
   const d=touchDrag,row=d.row;touchDrag=null;cancelTouchDrag=null;clearTimeout(d.timer);cancelAnimationFrame(d.frame);
   if(d.started){
    row.classList.remove("block-dragging");for(const n of root.children)n.classList.remove("block-drop-before","block-drop-after");
    if(commit&&row.parentElement===root&&d.target?.parentElement===root){const pos=cursor(),field=pos?.index===[...root.children].indexOf(row)?pos:null;root.insertBefore(row,d.after?d.target.nextElementSibling:d.target);sync();if(field)restoreCursor({...field,index:[...root.children].indexOf(row)});else{selectRow(row);row.focus({preventScroll:true});}haptic();}
    ignoreClick=true;setTimeout(()=>{ignoreClick=false;},500);
   }
   if(handle.hasPointerCapture(d.id))handle.releasePointerCapture(d.id);
  };
  handle.addEventListener("pointerdown",e=>{
   if(!e.isPrimary||e.button!==0||batchMode||wholeSelection||selection)return;
   const row=current();if(row?.parentElement!==root)return;
   const d={row,id:e.pointerId,x:e.clientX,y:e.clientY,originY:e.clientY,started:false};touchDrag=d;cancelTouchDrag=()=>stopDrag(false);handle.setPointerCapture(e.pointerId);
   d.timer=setTimeout(()=>{
    if(touchDrag!==d||row.parentElement!==root){stopDrag(false);return;}closeMenu();d.started=true;row.classList.add("block-dragging");haptic();
    function frame(){
     if(touchDrag!==d)return;
     const v=window.visualViewport,top=(v?.offsetTop||0)+48,bottom=(v?.offsetTop||0)+(v?.height||innerHeight)-58;
     if(d.moved){
      if(d.y<top+40)window.scrollBy(0,-Math.min(18,top+40-d.y));else if(d.y>bottom-40)window.scrollBy(0,Math.min(18,d.y-bottom+40));
      const candidates=[...root.children].filter(n=>n!==row),target=candidates.find(n=>n.getBoundingClientRect().bottom>=d.y)||candidates.at(-1);
      if(target){const after=d.y>target.getBoundingClientRect().top+target.getBoundingClientRect().height/2;
       if(d.target!==target||d.after!==after){d.target?.classList.remove("block-drop-before","block-drop-after");target.classList.remove("block-drop-before","block-drop-after");target.classList.add(after?"block-drop-after":"block-drop-before");d.target=target;d.after=after;haptic();}
      }
     }
     d.frame=requestAnimationFrame(frame);
    }frame();
   },400);
  });
  handle.addEventListener("pointermove",e=>{const d=touchDrag;if(!d||e.pointerId!==d.id)return;d.y=e.clientY;const distance=Math.hypot(e.clientX-d.x,e.clientY-d.originY);if(!d.started&&distance>12)stopDrag(false);else if(d.started&&distance>8)d.moved=true;});
  handle.addEventListener("pointerup",()=>stopDrag(true));handle.addEventListener("pointercancel",()=>stopDrag(false));handle.addEventListener("lostpointercapture",()=>stopDrag(false));
  handle.addEventListener("click",e=>{if(ignoreClick){e.preventDefault();e.stopImmediatePropagation();}},true);
  action("plus","Insert below",()=>withRow(openInsertPicker),"editing");
  action("rotate-left","Undo",()=>context.history?.undo(),"editing").dataset.history="undo";
  action("rotate-right","Redo",()=>context.history?.redo(),"editing").dataset.history="redo";
  action("chevron-down","Dismiss keyboard",()=>{document.activeElement?.blur();window.PeaNative?.notesKeyboard?.(false);},"editing");
  for(const [icon,label,command] of [["bold","Bold","bold"],["italic","Italic","italic"],["strikethrough","Strikethrough","strikeThrough"]]){
   action(icon,label,()=>formatSelection(command),"text",command);
  }
  action("highlighter","Highlight",()=>formatSelection("highlight"),"selection","highlight");
  action("link","Inline link",async()=>{
   const n=selectedField,range=selection?.cloneRange();if(!n||!range||n.contentEditable==="plaintext-only"||typeof AppUI==="undefined")return;
   const source=richRuns(n),a=offsetIn(n,range.startContainer,range.startOffset),b=offsetIn(n,range.endContainer,range.endOffset),middle=sliceRuns(source,a,b);
   const existing=middle.length&&middle.every(r=>r.href===middle[0].href)?middle[0].href||"":"";
   const value=await AppUI.ask("Web URL (empty removes link)",existing,{inputMode:"url",maxLength:8192});
   if(value===null||!n.isConnected)return;
   const href=value.trim()?safeHref(value.trim()):"";
   if(value.trim()&&!href){context.notice?.("Invalid link URL");selectOffsets(n,a,b);return;}
   for(const run of middle){if(href)run.href=href;else delete run.href;}
   n.replaceChildren();richFill(n,[...sliceRuns(source,0,a),...middle,...sliceRuns(source,b)]);
   n.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(n,a,b);
  },"selection").dataset.inlineLink="";
  action("underline","Underline",()=>formatSelection("underline"),"selection","underline");
  action("code","Inline code",()=>formatSelection("code"),"selection","code");
  action("eraser","Clear formatting",()=>{
   if(!restoreSelection())return;
   const n=selectedField,range=selectionIn(n);
   if(!range||n.contentEditable==="plaintext-only")return;
   const runs=richRuns(n),a=offsetIn(n,range.startContainer,range.startOffset),b=offsetIn(n,range.endContainer,range.endOffset);
   const middle=sliceRuns(runs,a,b).map(r=>({text:r.text,marks:[]}));
   n.replaceChildren();richFill(n,[...sliceRuns(runs,0,a),...middle,...sliceRuns(runs,b)]);
   n.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(n,a,b);
  },"selection").dataset.clearFormat="";
  action("heading","Change block type",()=>withRow(row=>openBlockPicker(row,"text-types")),"selection").dataset.convertSelection="";
  async function clipboardFallback(command){
   if(!restoreSelection())return;
   try{
    if(command==="paste"){
     const n=selectedField,range=selectionIn(n),text=await navigator.clipboard.readText();
     if(!n?.isConnected||!range||!text)return;
     n.focus();const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
     if(!document.execCommand("insertText",false,text))throw Error("Clipboard unavailable");
    }else if(!document.execCommand(command))throw Error("Clipboard unavailable");
   }catch(e){context.notice?.(tr("Clipboard unavailable"));}
  }
  window.peaNotesClipboardFallback=clipboardFallback;
  window.peaNotesSelectionRefresh=()=>{nativeBodySelection=null;refreshTools();};
  function selectionClipboard(command){
   closeMenu();if(!restoreSelection())return;
   if(window.PeaNative?.notesSelectionClipboard)window.PeaNative.notesSelectionClipboard(command);
   else clipboardFallback(command);
  }
  action("ellipsis","More selection actions",()=>withRow(row=>{
   closeMenu();menu.hidden=false;menu.dataset.mode="actions";row.append(menu);
   menu.append(button("Copy selection",()=>selectionClipboard("copy")),button("Cut selection",()=>selectionClipboard("cut")),button("Paste text",()=>selectionClipboard("paste")),button("Select all",selectDocument),button("Block actions",()=>blockActions(row)),button("Block background",()=>openColors(row)),button("Find and replace",()=>{const text=selection?.toString()||"";closeMenu();findReplace(text);}),button("Close",closeMenu));placeMenu(row);refreshTools();
  }),"selection");


  async function copyDocument(cut=false){
   try{
    if(navigator.clipboard?.writeText){const rows=pickedRows();await navigator.clipboard.writeText(selectedText());if(cut&&rows.length===pickedRows().length&&rows.every((r,i)=>r===pickedRows()[i]))deletePicked();}
    else if(!document.execCommand(cut?"cut":"copy"))context.notice?.("Clipboard unavailable");
   }catch{context.notice?.("Clipboard unavailable");}
  }
  action("copy","Copy selection",()=>copyDocument(),"document");
  action("cut","Cut selection",()=>copyDocument(true),"document").dataset.batchDelete="";
  action("trash-can","Delete selection",deletePicked,"document").dataset.batchDelete="";
  action("copy","Duplicate blocks",()=>duplicateRows(pickedRows()),"blocks");
  action("arrow-up","Move blocks",()=>batchAction("move").catch(e=>context.notice?.(e.message)),"blocks");
  action("heading","Turn into",()=>batchAction("type").catch(e=>context.notice?.(e.message)),"blocks").dataset.batchConvert="";
  action("trash-can","Delete selected blocks",deletePicked,"blocks").dataset.batchDelete="";
  action("xmark","Clear selection",()=>{clearBatch();getSelection()?.removeAllRanges();},"batch");
  document.addEventListener("visibilitychange",refreshTools);
  window.addEventListener("pagehide",()=>reportBodySelection(false));
  document.addEventListener("selectionchange",()=>{
   if(wholeSelection||batchMode)return;
   const sel=getSelection(),range=sel?.rangeCount?sel.getRangeAt(0):null;
   const n=range?.startContainer.parentElement?.closest("[contenteditable]")||range?.startContainer.closest?.("[contenteditable]");
   if(!range||range.collapsed||!n||!root.contains(n)||!n.contains(range.endContainer)||document.activeElement?.matches(".note-block,.note-column-media")||document.querySelector("dialog[open]")){clearSelection();return;}
   selection=range.cloneRange();selectedField=n;selectRow(n.closest(".note-block"));refreshTools();
  });
  document.addEventListener("focusin",e=>{
   if(e.target.matches("input,textarea,select")&&!root.contains(e.target)){
    if(wholeSelection||batchMode)clearBatch();
    clearSelection();
   }
   refreshTools();
  });
  document.addEventListener("focusout",()=>setTimeout(refreshTools,0));
  document.addEventListener("toggle",e=>{if(e.target instanceof HTMLDialogElement)refreshTools();},true);
  document.addEventListener("close",e=>{if(e.target instanceof HTMLDialogElement)refreshTools();},true);
  window.addEventListener("mnml-view-settings",refreshTools);
  const resized=()=>{positionTools();if(!menu.hidden)placeMenu(menu.parentElement);else requestAnimationFrame(revealCaret);};
  window.visualViewport?.addEventListener("resize",resized);
  window.visualViewport?.addEventListener("scroll",resized);
  window.addEventListener("resize",resized);
  window.addEventListener("scroll",()=>{if(!menu.hidden)placeMenu(menu.parentElement);},{passive:true});
 }
 // Search each editable field, including collapsed toggle bodies, without
 // crossing block boundaries or touching URL/asset identifiers.
 function searchableFields(){
  const fields=[];
  for(const row of root.children){
   const b=row.block,nodes=[...row.querySelectorAll("[contenteditable]")];
   const addField=(node,read,write,rich=false)=>{if(node)fields.push({row,node,read,write,rich});};
   if(b.type==="columns")b.columns.forEach((column,i)=>columnItems(column).forEach((item,j)=>{
    const node=row.querySelector('[data-column-index="'+i+'"][data-column-item="'+j+'"]');
    if(item.type==="text")addField(node,()=>isNested(column)?item.runs:b.columns[i],v=>{if(isNested(column))item.runs=v;else b.columns[i]=v;},true);
    else if(item.type==="table"){const cells=node?.querySelectorAll("[contenteditable]")||[];let k=0;item.rows.forEach((r,a)=>r.forEach((_,c)=>addField(cells[k++],()=>item.rows[a][c],v=>item.rows[a][c]=v)));}
   }));
   else if(b.type==="table"){let k=0;b.rows.forEach((r,i)=>r.forEach((_,j)=>addField(nodes[k++],()=>b.rows[i][j],v=>b.rows[i][j]=v)));}
   else if(b.type==="code")addField(nodes[0],()=>b.text||"",v=>b.text=v);
   else if(b.type==="toggle"){
    addField(nodes[0],()=>b.runs||[],v=>b.runs=v,true);
    addField(nodes[1],()=>b.content||"",v=>b.content=v);
   }else if(richTypes.has(b.type))addField(nodes[0],()=>b.runs||[],v=>b.runs=v,true);
  }
  return fields;
 }
 function fieldText(f){const value=f.read();return f.rich?value.map(r=>r.text).join(""):value;}
 function findReplace(initial=""){
  if(document.querySelector(".notes-find-dialog[open]"))return;
  closeMenu();clearSelection();getSelection()?.removeAllRanges();
  const d=element("dialog",undefined,"notes-find-dialog"),head=element("div",undefined,"app-dialog-head");
  d.setAttribute("aria-label",tr("Find and replace"));
  const close=button("Close",()=>d.close());AppIcons.set(close,"xmark","Close");
  head.append(element("h2",tr("Find and replace")),close);
  const field=(label,value)=>{const l=element("label",tr(label),"notes-field"),i=element("input");i.type="text";i.value=value;l.append(i);d.append(l);return i;};
  d.append(head);const find=field("Find",initial),replacement=field("Replace with","");
  const {row:matchCase,input:check}=AppUI.switchField("Match case",{classes:"notes-find-case"});d.append(matchCase);
  const count=element("p",undefined,"notes-find-count"),preview=element("p",undefined,"notes-find-preview"),nav=element("div",undefined,"action-group");
  count.setAttribute("role","status");let hits=[],at=0,truncated=false;
  const previous=button("Previous",()=>{if(hits.length){at=(at+hits.length-1)%hits.length;draw();}}),next=button("Next",()=>{if(hits.length){at=(at+1)%hits.length;draw();}});
  AppIcons.set(previous,"chevron-left","Previous");AppIcons.set(next,"chevron-right","Next");
  const show=button("Show match",()=>{const hit=hits[at];if(!hit)return;d.close();const n=hit.field.node;if(!n.isConnected)return;if(n.closest("[hidden]"))hit.field.row.openToggle?.(true);n.scrollIntoView({block:"center"});selectOffsets(n,hit.start,hit.end);});
  const replaceOne=button("Replace",()=>apply([hits[at]])),replaceAll=button("Replace all",()=>apply(hits));
  function scan(){
   hits=[];truncated=false;const q=find.value;if(!q){at=0;draw();return;}
   // Literal matching with the browser's Unicode case folding.
   const escaped=q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
   const re=new RegExp(escaped,check.checked?"gu":"giu");
   outer:for(const f of searchableFields()){
    const text=fieldText(f);re.lastIndex=0;
    for(const m of text.matchAll(re)){
     if(hits.length>=10000){truncated=true;break outer;}
     hits.push({field:f,start:m.index,end:m.index+m[0].length});
    }
   }
   at=Math.min(at,Math.max(0,hits.length-1));draw();
  }
  function draw(){
   count.textContent=hits.length?(at+1)+" / "+hits.length+(truncated?"+":""):tr("No matches");
   const hit=hits[at];preview.replaceChildren();
   if(hit){const text=fieldText(hit.field);preview.append(document.createTextNode(text.slice(Math.max(0,hit.start-70),hit.start)),element("mark",text.slice(hit.start,hit.end)),document.createTextNode(text.slice(hit.end,hit.end+70)));}
   for(const b of [previous,next,show,replaceOne,replaceAll])b.disabled=!hits.length;
   replaceAll.disabled=!hits.length||truncated;
  }
  function apply(matches){
   const groups=new Map();
   for(const hit of matches){if(!hit?.field.row.isConnected)continue;const list=groups.get(hit.field)||[];list.push(hit);groups.set(hit.field,list);}
   const total=matches.reduce((n,h)=>n+(h?replacement.value.length-(h.end-h.start):0),0);
   if(total>4*1024*1024){count.textContent=tr("Replacement too large");return;}
   const changed=new Set();
   for(const [f,list] of groups){
    const source=f.read(),ordered=[...list].sort((a,b)=>a.start-b.start);
    let value;
    if(f.rich){
     value=[];let index=0,base=0,pos=0;
     const push=(text,marks,href)=>{if(!text)return;const last=value.at(-1);if(last&&last.marks.join(",")===marks.join(",")&&(last.href||"")===(href||""))last.text+=text;else value.push({text,marks:[...marks],...(href?{href}:{})});};
     const consume=(end,keep)=>{
      while(pos<end&&index<source.length){
       const r=source[index],stop=Math.min(end,base+r.text.length);
       if(keep)push(r.text.slice(pos-base,stop-base),r.marks,r.href);
       pos=stop;if(pos>=base+r.text.length){base+=r.text.length;index++;}
      }
     };
     for(const hit of ordered){consume(hit.start,true);const marks=source[index]?.marks||[],href=source[index]?.href;consume(hit.end,false);push(replacement.value,marks,href);}
     consume(lengthOf(source),true);
    }else{
     let pos=0;const parts=[];for(const hit of ordered){parts.push(source.slice(pos,hit.start),replacement.value);pos=hit.end;}parts.push(source.slice(pos));value=parts.join("");
    }
    f.write(value);changed.add(f.row);
   }
   for(const row of changed){const open=row.querySelector(".toggle-body:not([hidden])"),fresh=render(row.block);row.replaceWith(fresh);if(open)fresh.openToggle?.(true);}
   if(changed.size){active=null;sync();}scan();
  }
  nav.append(previous,next,show,replaceOne,replaceAll);d.append(count,preview,nav);
  find.oninput=()=>{at=0;scan();};check.onchange=()=>{at=0;scan();};
  d.addEventListener("close",()=>d.remove(),{once:true});document.body.append(d);d.showModal();scan();find.focus();
 }
 // Non-editable surfaces have direct block holds. Editable text retains
 // its normal word selection and exposes the same grip in the toolbar.
 // An empty text field has no word to select, so it gets a block hold.
 function setupBlockHolds(){
  let press=null,timer=0,consumed=false,opened=null;
  const cancel=()=>{clearTimeout(timer);timer=0;press=null;};
  const hit=target=>{
   const row=target.closest?.(".note-block");
   if(row?.parentElement!==root||target.closest(".block-menu")||batchMode||wholeSelection||document.querySelector("dialog[open]"))return null;
   const field=target.closest("[contenteditable]");
   if(field&&field.textContent.trim())return null;
   const picture=target.closest(".block-image");
   // Preserve the short-tap behavior of playback, form and toggle
   // controls; the image's legacy load button is also a hold target.
   if(!picture&&target.closest("button,input,textarea,select,summary,audio,video,iframe"))return null;
   return {row,target,location:columnLocation(row,target)};
  };
  const open=d=>{
   if(!d||d.row.parentElement!==root||batchMode||wholeSelection||document.querySelector("dialog[open]"))return;
   cancel();consumed=true;opened=d.row;
   getSelection()?.removeAllRanges();selection=null;selectedField=null;
   const item=d.target.closest(".note-column-media");
   (item||d.row).focus({preventScroll:true});
   if(d.location)d.row.columnLocation=d.location;
   blockActions(d.row);
  };
  document.addEventListener("pointerdown",()=>{cancel();consumed=false;opened=null;},true);
  root.addEventListener("pointerdown",e=>{
   if(!e.isPrimary||e.button!==0||e.pointerType!=="touch")return;
   const d=hit(e.target);if(!d)return;
   press={...d,id:e.pointerId,x:e.clientX,y:e.clientY};
   timer=setTimeout(()=>open(press),500);
  });
  document.addEventListener("pointermove",e=>{if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)cancel();},true);
  for(const name of ["pointerup","pointercancel","lostpointercapture"])document.addEventListener(name,cancel,true);
  root.addEventListener("contextmenu",e=>{
   const d=hit(e.target);if(!d)return;
   e.preventDefault();e.stopPropagation();
   if(opened!==d.row)open(d);
  });
  // A synthetic release click must never activate a newly revealed
  // Delete action or the image's Load button. A fresh press disarms it.
  document.addEventListener("click",e=>{if(consumed&&(e.detail!==0||e.pointerType==="touch")){consumed=false;e.preventDefault();e.stopImmediatePropagation();}},true);
  window.addEventListener("scroll",cancel,{passive:true,capture:true});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)cancel();});
  window.addEventListener("pagehide",cancel);
 }
 function init(node,ctx){root=node;context=ctx;menu=element("div",undefined,"block-menu");menu.hidden=true;menu.addEventListener("mousedown",e=>{if(e.target.closest("button"))e.preventDefault();});
  document.addEventListener("pointerdown",e=>{if(!root.contains(e.target)&&!e.target.closest("#selection-tools,.notes-find-dialog")){if(active)active.classList.remove("block-active");closeMenu();}});
  root.addEventListener("click",e=>{const a=e.target.closest("[contenteditable] a");if(a&&!e.ctrlKey&&!e.metaKey)e.preventDefault();});
  root.addEventListener("paste",e=>{if(!e.clipboardData||e.target.closest(".block-menu"))return;const files=[...e.clipboardData.items].filter(i=>i.kind==="file"&&i.type.startsWith("image/")).map(i=>i.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();context.images(files,captureInsertion(e.target.closest(".note-block")||active,columnLocation(e.target.closest(".note-block")||active,e.target)));return;}
   const text=e.clipboardData.getData("text/plain"),item=!/\s/.test(text.trim())&&NotesMedia.classify(text.trim());if(item&&typeof AppUI!=="undefined"){
    e.preventDefault();const field=e.target.closest("[contenteditable]"),range=field&&selectionIn(field)?.cloneRange(),row=field?.closest(".note-block");
    const target=captureInsertion(row||active,columnLocation(row||active,e.target));
    const choices=[{value:"text",label:tr("Plain text")}];
    if(field&&field.contentEditable!=="plaintext-only")choices.push({value:"inline",label:tr("Inline link")});
    choices.push({value:"link",label:tr("Bookmark card")});
    if((item.kind==="video"||item.kind==="youtube")&&allowed("video"))choices.push({value:"embed",label:tr("Media preview")});
    else if(context.remoteImage)choices.push({value:"image",label:tr("Image")});
    AppUI.choose(tr("Paste URL"),choices,item.kind==="image"?"image":"text").then(async value=>{
     if(value===null)return;
     if((wholeSelection||batchMode)&&value!=="image"){if(!deletePicked())return;}
     if(value==="text"){
      if(field?.isConnected){field.focus({preventScroll:true});if(range){const s=getSelection();s.removeAllRanges();s.addRange(range);}}
      document.execCommand("insertText",false,text);
     }else if(value==="inline"){
      const target=field?.isConnected?field:document.activeElement?.closest("[contenteditable]");if(!target)return;
      const r=field?.isConnected&&range?range:selectionIn(target);if(!r)return;
      const source=richRuns(target),a=offsetIn(target,r.startContainer,r.startOffset),b=offsetIn(target,r.endContainer,r.endOffset);
      target.replaceChildren();richFill(target,[...sliceRuns(source,0,a),{text,marks:[],href:item.url},...sliceRuns(source,b)]);
      target.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(target,a+text.length,a+text.length);
     }else{
      if(row?.isConnected)selectRow(row);
      try{
       if(value==="link")target.insert([make("web","",{url:item.url,label:item.url})]);
       else if(value==="image")await remoteImage(item.url,target);
       else if(value==="embed")target.insert([make("video","",{url:item.url,label:""})]);
      }catch(e){context.notice?.(e.message);}
     }
    });return;
   }
   if(e.target.closest("[contenteditable]")){
    e.preventDefault();const replacing=wholeSelection||batchMode;
    if(replacing&&!deletePicked())return;
    const field=document.activeElement?.closest("[contenteditable]")||e.target.closest("[contenteditable]");
    const html=e.clipboardData.getData("text/html");
    if(!replacing&&html&&html.length<=1024*1024&&field?.contentEditable!=="plaintext-only"&&typeof AppUI!=="undefined"){
     const template=document.createElement("template");template.innerHTML=html;
     for(const n of template.content.querySelectorAll("script,style,iframe,object,embed,img,video,audio,link,meta"))n.remove();
     const source=richRuns(template.content,false);
     if(source.some(r=>r.marks.length||r.href)&&source.map(r=>r.text).join("")===text){
      const range=selectionIn(field)?.cloneRange();if(range){
       AppUI.choose(tr("Paste text"),[{value:"plain",label:tr("Match destination")},{value:"rich",label:tr("Keep source formatting")}],"plain").then(value=>{
        if(!value||!field.isConnected)return;
        field.focus({preventScroll:true});const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
        if(value==="plain"){document.execCommand("insertText",false,text);return;}
        const runs=richRuns(field),a=offsetIn(field,range.startContainer,range.startOffset),b=offsetIn(field,range.endContainer,range.endOffset);
        field.replaceChildren();richFill(field,[...sliceRuns(runs,0,a),...source,...sliceRuns(runs,b)]);
        field.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(field,a+text.length,a+text.length);
       });return;
      }
     }
    }
    document.execCommand("insertText",false,text);
   }
  });
  setupSelection();setupBlockHolds();
  document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelTouchDrag?.();});
  window.addEventListener("pagehide",()=>cancelTouchDrag?.());
  document.addEventListener("pointerdown",e=>{if(!e.isPrimary)cancelTouchDrag?.();},true);
  window.peaNotesSelectAll=selectDocument;
  document.addEventListener("keydown",e=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"&&selectDocument())e.preventDefault();
   if((e.ctrlKey||e.metaKey)&&!document.querySelector("dialog[open]")&&context.history&&(root.contains(document.activeElement)||wholeSelection||batchMode)&&["z","y"].includes(e.key.toLowerCase())){
    e.preventDefault();clearBatch();if(e.shiftKey||e.key.toLowerCase()==="y")context.history.redo();else context.history.undo();return;
   }
   if((wholeSelection||batchMode)&&!document.querySelector("dialog[open]")&&["Backspace","Delete"].includes(e.key)){e.preventDefault();deletePicked();}
   if((wholeSelection||batchMode)&&!document.querySelector("dialog[open]")&&e.key==="Escape"){e.preventDefault();clearBatch();getSelection()?.removeAllRanges();}
  },true);
  for(const type of ["copy","cut"])document.addEventListener(type,e=>{
   if(!wholeSelection&&!batchMode||document.querySelector("dialog[open]"))return;
   if(e.clipboardData){e.preventDefault();e.clipboardData.setData("text/plain",selectedText());if(type==="cut")deletePicked();}
  });
  root.addEventListener("beforeinput",e=>{
   if(!wholeSelection&&!batchMode||!e.cancelable)return;
   e.preventDefault();
   if(e.inputType==="deleteContentBackward"||e.inputType==="deleteContentForward"){deletePicked();return;}
   if(e.inputType==="insertText"&&e.data!=null&&deletePicked())document.execCommand("insertText",false,e.data);
  },true);
  const priorBack=window.peaAppBack;
  window.peaAppBack=()=>{if(!menu.hidden){closeMenu();return true;}if(wholeSelection||batchMode){clearBatch();getSelection()?.removeAllRanges();return true;}if(selection){getSelection()?.removeAllRanges();clearSelection();return true;}return priorBack?.()||false;};
  document.getElementById("find-replace")?.addEventListener("click",()=>{document.getElementById("page-menu")?.close();findReplace();});
  const addButton=document.getElementById("add-block");
  addButton.onpointerdown=e=>e.preventDefault();
  addButton.onclick=()=>openBlockPicker(root.lastElementChild,"insert","",null);
 }
 function cursor(){
  const n=document.activeElement?.closest?.("[contenteditable]"),row=n?.closest(".note-block");
  if(!row||row.parentElement!==root)return null;
  const r=selectionIn(n);return {index:[...root.children].indexOf(row),field:[...row.querySelectorAll("[contenteditable]")].indexOf(n),offset:r?offsetIn(n,r.endContainer,r.endOffset):0,start:r?offsetIn(n,r.startContainer,r.startOffset):0};
 }
 function restoreCursor(pos){
  if(!pos||!root.children.length)return;
  const row=root.children[Math.max(0,Math.min(pos.index,root.children.length-1))],n=row.querySelectorAll("[contenteditable]")[pos.field||0]||row.querySelector("[contenteditable]");
  if(n){if(n.closest("[hidden]"))row.openToggle?.(true);const end=Math.min(pos.offset,lengthOf(richRuns(n)));caretAt(row,n,end);if(Number.isFinite(pos.start)&&pos.start<end)selectOffsets(n,Math.min(pos.start,end),end);}else focusBoundary(row,false);
  refreshTools();
 }
 return {init,load,plannerRows,markPlannerRows,insertMedia,captureInsertion,removeAudio,blocks,cursor,restoreCursor,refresh:refreshTools,recoverAudio:()=>{const row=add(make(),root.lastElementChild);sync();changeType(row,"audio");},focus:()=>focus(root?.firstElementChild),child:(id,title,row)=>{const b=make("page","",{id,text:title,...(row?.block?.color?{color:row.block.color}:{})});if(row?.parentElement===root){row.replaceWith(render(b));sync();}else insertMedia(b);}};
})();
