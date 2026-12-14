"use strict";
/** Own the active note editor, its structural blocks, local media and derived outline. */
const NoteBlocks=(()=>{
 let contents=null;
 const types=[["text","Text"],["transcript","Transcript"],["h1","Heading 1"],["h2","Heading 2"],["h3","Heading 3"],["bullet","Bullet list"],["number","Numbered list"],["task","Checklist"],["quote","Quote"],["code","Code"],["divider","Divider"],["toggle","Toggle"],["table","Table"],["columns","Columns"],["image","Image"],["photos","Photo group"],["video","Video"],["audio","Audio note"],["page","Subpage"],["web","Web link"],["point","Link point"],["reminder","Reminder"],["task_link","Task"],["project_link","Project"]];
 const kit=typeof Writing==="undefined"?null:Writing;
 const objects=new Set(kit?["point","web",...kit.types.map(/** Register each structured object. */ ([kind])=>kind)]:[]);
 if(kit)for(const [kind,label] of kit.types)types.push([kind,label]);
 let root,active=null,menu,selection=null,context=null,selectedField=null;
 let wholeSelection=false,batchMode=false,batch=new Set(),cancelTouchDrag=null;
 const canCopyBlock=b=>!["audio","reminder","page"].includes(b.type);
 const make=(type="text",text="",extra={})=>({type,...(type==="code"?{text}:["divider","table","columns","image","video","page","link","web","reminder","audio","point","task_link","project_link"].includes(type)?{}:{runs:text?[{text,marks:[]}]:[]}),...extra});
 const allowed=t=>!context?.allowedTypes||context.allowedTypes.includes(t)||t==="color";
 const nestedTypes=new Set(["text","image","table","h1","h2","h3","transcript","task","bullet","number","code","quote","divider","link","web","photos"]);
 if(kit)for(const kind of [...objects,"video","task_link","project_link"])if(kind!=="callout")nestedTypes.add(kind);
 const isNested=column=>!!column[0]?.type;
 const columnItems=column=>isNested(column)?column:[{type:"text",runs:column}];
 const columnEmpty=column=>columnItems(column).every(b=>b.type==="text"&&!lengthOf(b.runs||[]));
 /** Flatten a block for text operations. */ const plain=b=>b.type==="table"?tableText(b.rows):b.columns?[b.runs?.map(/** Include group headings. */ r=>r.text).join(""),...b.columns.map(/** Read a column in document order. */ column=>columnItems(column).map(textForBlock).join("\n"))].filter(Boolean).join("\n"):b.runs?.map(/** Extract visible text. */ r=>r.text).join("")||b.text||"";
 /** Resolve the exact focused track, treating group headings separately. */ function columnLocation(row,node=document.activeElement){
  if(!row?.block?.columns||row.parentElement!==root)return null;
  const item=node?.closest?.("[data-column-item]");
  if(item&&row.contains(item))return {column:Number(item.dataset.columnIndex),index:Number(item.dataset.columnItem)};
  if(node?.closest?.(".toggle-heading")&&row.contains(node)){row.columnLocation=null;return null;}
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
 /** Freeze an insertion slot and reject stale edits after asynchronous pickers. */ function captureInsertion(row=active,location=columnLocation(row),consume=false){
  const originalRoot=root,originalBlock=row?.block,pos=cursor();
  const split=!location&&row&&root.children[pos?.index]===row&&pos.field===0&&richTypes.has(originalBlock.type)&&pos.start===pos.offset&&pos.offset>0&&pos.offset<plain(originalBlock).length;
  const before=originalBlock&&(split||consume)?plain(originalBlock):null;
  const column=location&&originalBlock?.columns?.[location.column];
  const entry=column&&isNested(column)?column[location.index]:null,commandText=consume&&column?plain(entry||{runs:column}):null;
  /** Check the document, row and optional nested identity before applying. */ const valid=()=>root===originalRoot&&!!root&&(!row||row.parentElement===root&&row.block===originalBlock&&(before===null||before===plain(originalBlock)))&&(!column||originalBlock.columns[location.column]===column&&(!entry||column[location.index]===entry)&&(!consume||plain(entry||{runs:column})===commandText));
  return {valid,/** Commit all supplied siblings as one edit. */ insert(items){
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
    const use=row&&originalBlock.type==="text"&&(consume&&/^\/[^/\n]*$/.test(before)||!plain(originalBlock));
    if(root.children.length+items.length+(split&&!use?1:0)-(use?1:0)>5000)throw Error("Note block limit reached");
    let last=row;
    if(use){
     const first=render({...items[0],...(originalBlock.anchor?{anchor:originalBlock.anchor}:{})});
     row.replaceWith(first);last=first;items=items.slice(1);
    }else if(split){
     const right=make("text","",{runs:sliceRuns(originalBlock.runs,pos.offset)});
     originalBlock.runs=sliceRuns(originalBlock.runs,0,pos.offset);
     last=render(originalBlock);row.replaceWith(last);add(right,last);
    }
    for(const b of items)last=add(b,last);
    selectRow(last);sync();focus(last);
   }
  }};
 }

 const savedPlannerRows=new WeakSet();
 /** Bind activation to the saved owner, including Planner cards in a track. */
 function plannerRows(){
  const rows=[];
  for(const row of root.children){
   const b=row.block;
   if(["task_link","project_link"].includes(b.type)||b.columns?.some(/** Find tracks with cards. */ col=>col.some(/** Match actual references only. */ item=>["task_link","project_link"].includes(item.type))))
    rows.push({row,type:b.type,id:b.target_id});
  }
  return rows;
 }
 function markPlannerRows(rows){
  for(const entry of rows)if(entry.row.parentElement===root&&entry.row.block.type===entry.type&&entry.row.block.target_id===entry.id)savedPlannerRows.add(entry.row);
  if(typeof Planner!=="undefined")Planner.refresh();
 }
 function blocks(){return structuredClone([...root.children].map(r=>r.block));}
 const element=AppUI.element;
 const blockIcons={"Photo group":"image","Column layout":"columns","Color":"circle-half-stroke","Change block type":"list","Insert below":"plus","Text":"file-lines","Transcript":"file-lines","Heading 1":"heading","Heading 2":"heading","Heading 3":"heading","Bullet list":"list-ul","Numbered list":"list-ol","Checklist":"square-check","Quote":"quote-left","Code":"code","Divider":"minus","Toggle":"chevron-down","Table":"table","Columns":"columns","Image":"image","Video":"video","Audio note":"microphone","Subpage":"file-circle-plus","Web link":"link","Reminder":"bell","Link point":"location-dot","Delete block":"trash-can","Move down":"arrow-down","Move up":"arrow-up","Close":"xmark","Rename audio":"pen","+ Row":"plus","+ Column":"plus"};
 /** Use icon commands with localized names and non-submitting behavior. */ function button(text,fn,title){const b=element("button",tr(text));b.type="button";b.setAttribute("aria-label",tr(title||text));b.onclick=fn;if(blockIcons[text])AppIcons.set(b,blockIcons[text],title||text,!kit);return kit?kit.identify(b,title||text):b;}
 function selectRow(row){if(active&&active!==row)active.classList.remove("block-active");active=row;row?.classList.add("block-active");}
 function focus(row){focusBoundary(row,false);refreshTools();requestAnimationFrame(revealCaret);}
 // Chrome adds a terminal newline/BR to keep the caret on the last
 // empty visual line. Store logical line breaks, not that DOM placeholder.
 /** Validate a saved link before including it in editable markup. */ function safeHref(value){if(kit)return kit.destination(value);try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password&&u.href.length<=8192?u.href:"";}catch{return "";}}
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
 /** Send one logical change to history and refresh derived navigation. */ function sync(group=null){if(root){if(!group)renumber();context.update(blocks(),group);if(!group||/^h[1-3]$/.test(active?.block.type)||active?.block.columns)kit?.update(root);}}
 /** Bind a rich text field, including table and column keyboard and IME behavior. */
 function edit(row,text,plainMode=false,save=null){
  const n=element("div",undefined,"block-text");n.contentEditable=plainMode?"plaintext-only":"true";n.spellcheck=!plainMode;n.setAttribute("enterkeyhint","enter");n.dataset.placeholder=tr("Start writing…");
  richFill(n,plainMode?[{text:text||"",marks:[]}]:text);
  n.addEventListener("focus",()=>{context.history?.breakGroup();selectRow(row);refreshTools();});
  /** Record only the edited field and leave nearby structured content intact. */
  function update(event){
   const runs=richRuns(n),value=plainMode?runs.map(r=>r.text).join(""):runs;
   if(save)save(value);else if(plainMode)row.block.text=value;else row.block.runs=value;
   const type=event?.inputType;
   if(type==="insertText"&&!event.isComposing&&!save&&!plainMode&&row.block.type==="text"){
    const shortcut={"# ":"h1","## ":"h2","### ":"h3","- ":"bullet","* ":"bullet","[] ":"task","[ ] ":"task","1. ":"number","> ":"quote"}[plain(row.block).replace(/\u00a0/g," ")];
    if(shortcut){const b=make(shortcut,"",row.block.color?{color:row.block.color}:{}),fresh=render(b);row.replaceWith(fresh);sync();focus(fresh);return;}
   }
   const group=event?.dictationGroup||(["insertText","insertCompositionText","deleteContentBackward","deleteContentForward"].includes(type)?[...root.children].indexOf(row)+":"+[...row.querySelectorAll("[contenteditable]")].indexOf(n)+":"+type:null);
   sync(group);const t=save?"":plain(row.block);
   if(save&&!plainMode&&row.block.columns&&n.classList.contains("note-column")&&/^\/[^/\n]*$/.test(value.map(r=>r.text).join(""))){
    openBlockPicker(row,"nested-slash",value.map(r=>r.text).join("").slice(1),columnLocation(row,n));
   }else if(!save&&!plainMode&&!row.block.columns&&row.block.type!=="toggle"&&/^\/[^/\n]*$/.test(t)){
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
  /** Distinguish structural Return from a literal line break. */
  function enter(e){
   if(insertingBreak)return false;
   const range=selectionIn(n);if(!range)return false;
   const kind=row.block.type,cell=cellAt(n);
   if(cell){
    e.preventDefault();
    if(e.shiftKey)cellBreak(cell);else newTableRow(cell);
    return true;
   }
   if(row.block.columns&&n.classList.contains("note-column")&&!menu.hidden&&menu.dataset.pickerMode==="nested-slash"){e.preventDefault();return true;}
   if(row.block.columns&&n.classList.contains("note-column")&&!plainMode&&!e.shiftKey&&e.inputType!=="insertLineBreak"){
    e.preventDefault();closeMenu();splitColumn(row,n,range);return true;
   }
   if(!save&&!plainMode&&/^\/colou?r$/i.test(plain(row.block))){e.preventDefault();openColors(row,true);return true;}
   if((kind==="toggle"||kind==="callout")&&!save&&!e.shiftKey&&e.inputType!=="insertLineBreak"){
    e.preventDefault();closeMenu();
    row.openToggle(true);
    if(row.block.columns)focusColumn(row,0,0);else caretAt(row,row.querySelector(".toggle-body"),0);return true;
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
  /** Delete only within the current cell or track at nested boundaries. */
  function backspace(e){
   const range=selectionIn(n);if(!range?.collapsed||offsetIn(n,range.startContainer,range.startOffset)!==0)return false;
   const current=richRuns(n),empty=!lengthOf(current),kind=row.block.type,prev=row.previousElementSibling;
   // A toggle owns both its heading and body. Never discard hidden text.
   if(kind==="toggle"&&!row.block.columns){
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
   if(save){
    if(n.classList.contains("note-column")&&!plainMode&&joinColumn(row,n,current)){e.preventDefault();return true;}
    return false;
   }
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
   if(before.type==="code"&&!before.text||before.type==="toggle"&&!before.columns&&!plain(before)&&!before.content){
    e.preventDefault();closeMenu();prev.remove();selectRow(row);sync();return true;
   }
   e.preventDefault();focusBoundary(prev,true);return true;
  }
  n.addEventListener("keydown",/** Keep table navigation local and make Ctrl+Enter leave a layout. */ e=>{
   if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key))context.history?.breakGroup();
   if(e.key==="Escape"){closeMenu();return;}
   if(!e.isComposing&&(e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();writeAfter(row);return;}
   if(e.key==="Tab"&&cellAt(n)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();tabCell(cellAt(n),e.shiftKey);return;}
   if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
   if((e.key==="Backspace"||e.key==="Delete")&&deleteFromEmptyCell(n,e))return;
   if(e.keyCode===229)return;
   if(e.key==="Enter")enter(e);else if(e.key==="Backspace")backspace(e);
   else if(!save&&!e.shiftKey&&["ArrowLeft","ArrowRight"].includes(e.key)){
    const range=selectionIn(n);if(range?.collapsed){const at=offsetIn(n,range.startContainer,range.startOffset),left=e.key==="ArrowLeft";
     const other=left?row.previousElementSibling:row.nextElementSibling;
     if(other&&(left?at===0:at===lengthOf(richRuns(n)))){e.preventDefault();focusBoundary(other,left);}
    }
   }
  });
  // Android IMEs often emit beforeinput without a useful keydown.
  n.addEventListener("beforeinput",/** Honor IME-only row deletion after normal character editing is exhausted. */ e=>{
   if(e.defaultPrevented||!e.cancelable||e.isComposing)return;
   if((e.inputType==="deleteContentBackward"||e.inputType==="deleteContentForward")&&deleteFromEmptyCell(n,e))return;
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
 /** Pin image import to a confirmed, unchanged occurrence. */
 function imageTarget(row,old,location=null){
  const original=row.block,column=location&&original.columns?.[location.column],before=JSON.stringify(old);
  const valid=()=>row.parentElement===root&&row.block===original&&JSON.stringify(old)===before&&(location?!!column&&original.columns[location.column]===column&&column[location.index]===old:original===old);
  return {valid,/** Preserve occurrence metadata across a validated replacement. */ insert(items){
   if(!valid())throw Error("Image insertion target changed");
   const b={...items[0],alt:old.alt||"",size:old.size||"full",...(old.anchor?{anchor:old.anchor}:{}),...(old.caption?{caption:old.caption}:{}),...(old.rotation?{rotation:old.rotation}:{}),...(old.destination?{destination:old.destination}:{}),...(old.frame?{frame:old.frame}:{}),...(old.fit?{fit:old.fit}:{}),...(old.color?{color:old.color}:{})};
   if(column){column[location.index]=b;focusColumn(replace(row),location.column,location.index);}
   else{const n=render(b);row.replaceWith(n);selectRow(n);sync();focus(n);}
  }};
 }
 async function remoteImage(url,target){
  try{await context.remoteImage(url,target);}
  catch(e){context.notice?.(e.message||tr("Image unavailable"));throw e;}
 }
 /** Preserve existing rich content when converting a paragraph into a table. */
 async function changeType(row,type,literal=false){
  if(!allowed(type))return;
  closeMenu();const old=row.block;if(old.columns)return;let b=make(type,!literal&&plain(old).startsWith("/")?"":plain(old),old.color?{color:old.color}:{});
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
  if(type==="table")b.rows=[[old.runs&&!plain(old).startsWith("/")?cellValue(old.runs):"", ""],["",""]];
  if(old.anchor)b.anchor=old.anchor;
  if(type==="toggle"){
   if(kit){b.runs=structuredClone(old.runs||b.runs);b.columns=[[make()]];}
   else b.content="";
  }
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
 /** Fit the active commands into the visible viewport above the keyboard. */ function placeMenu(row){
  if(menu.hidden||!row?.isConnected)return;
  kit?.surface(menu);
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
 /** Show column proportions with a localized accessible track count. */
 function columnTile(count,apply,current=null){
  const label=count+" "+tr(count===1?"column":"columns"),tile=button(label,()=>apply(count));
  tile.replaceChildren();tile.dataset.columnCount=String(count);
  if(current!==null)tile.setAttribute("aria-pressed",String(count===current));
  const preview=element("span",undefined,"notes-column-preview");
  preview.dataset.count=String(count);preview.setAttribute("aria-hidden","true");
  for(let i=0;i<count;i++)preview.append(element("span"));
  tile.append(preview);if(!kit)tile.append(element("span",label));return tile;
 }
 /** Resize or rebalance mixed-content columns while preserving the original entry order and caret. */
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
  /** Commit the column-count change and discard a two-column ratio when it no longer applies. */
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
    delete next[0].ratio;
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
  if(current===2){
   for(const [ratio,label] of [["left-wide","Wider left"],["","Equal columns"],["right-wide","Wider right"]]){
    const tile=button(label,/** Change only the two track widths and preserve each editable sibling. */ ()=>{
     if(row.parentElement!==root||row.block!==b||b.columns.length!==2){closeMenu();return;}
     if(ratio)b.ratio=ratio;else delete b.ratio;
     row.querySelector(".note-columns").dataset.ratio=ratio;
     closeMenu();sync();restore();
    });
    const sample=element("span",undefined,"notes-column-preview");
    sample.dataset.ratio=ratio;sample.setAttribute("aria-hidden","true");sample.append(element("span"),element("span"));
    tile.setAttribute("aria-pressed",String((b.ratio||"")===ratio));tile.prepend(sample);grid.append(tile);
   }
  }
  menu.append(head,grid);menu.onkeydown=e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel();}};
  placeMenu(row);refreshTools();
 }
 /** Build the searchable block picker, honoring the active column and available media sources. */
 function openBlockPicker(row,mode="insert",filter="",nestedLocation=undefined){
  row=row?.parentElement===root?row:root.lastElementChild;
  if(!row||["types","text-types"].includes(mode)&&(row.block.columns||objects.has(row.block.type)||["audio","columns","photos"].includes(row.block.type)))return;
  const location=nestedLocation===undefined?mode==="insert"?columnLocation(row):null:nestedLocation;
  const nested=!!location&&!!row.block.columns,target=nested?captureInsertion(row,location,mode==="nested-slash"):null;
  if(nested&&mode==="insert")mode="nested";
  const destination=target||captureInsertion(row,null,mode==="slash");
  const previous=cursor(),cancel=()=>{closeMenu();if(previous)restoreCursor(previous);else if(row.isConnected){if(location)focusColumn(row,location.column,location.index);else focus(row);}};
  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode=mode;menu.dataset.pickerMode=mode;menu.classList.add("notes-insert-picker");menu.setAttribute("aria-label",tr(["types","text-types"].includes(mode)?"Change block type":"Add block"));row.append(menu);
  const head=element("div",undefined,"notes-picker-head"),search=element("input"),grid=element("div",undefined,"notes-insert-grid"),foot=element("div",undefined,"notes-picker-foot");
  const more=button("More block types",()=>{expanded=!expanded;draw();});
  const close=button("Close",cancel);AppIcons.set(close,"xmark","Close");
  search.type="search";search.placeholder=tr("Find block type");search.setAttribute("aria-label",tr("Find block type"));search.value=filter;
  head.append(search,close);menu.append(head,grid,foot);let expanded=false;
  const common=[["text","Text","Aa"],["h1","Heading","Aa"],["task","Checklist","☐ Task"],["bullet","Bullet list","• Aa"],["image","Image",""],["table","Table","▦"]];
  const samples={text:"Aa",transcript:"Aa",h1:"Aa",h2:"Aa",h3:"Aa",task:"☐ Task",bullet:"• Aa",number:"1. Aa",quote:"❝ Aa",code:"{ }",toggle:"▸ Aa",table:"▦",divider:"—"};
  /** Resolve nested choices before applying an insertion or opening a local picker. */
  function choose(t){
   if(t==="note-reference"&&context.noteLink&&(nested||["insert","slash"].includes(mode))){
    closeMenu();context.noteLink(destination);return;
   }
   if(!allowed(t))return;
   if(kit&&(objects.has(t)||["toggle","task_link","project_link"].includes(t))&&mode!=="text-types"&&mode!=="types"){
    closeMenu();
    kit.create(t,context).then(/** Commit only a fully specified block. */ item=>{if(item)destination.insert([item]);else cancel();}).catch(/** Keep the old selection on failure. */ err=>{context.notice?.(err.message);cancel();});
    return;
   }
   if(t==="photos"){
    grid.replaceChildren();
    layoutTiles(grid,null,/** Retain the selected layout until local files arrive. */ key=>importPhotos(row,key,mode==="slash",location,target));
    foot.replaceChildren(button("Back",draw));foot.hidden=false;placeMenu(row);return;
   }
   if(t==="columns"){
    grid.replaceChildren();
    for(const count of [2,3])grid.append(columnTile(count,/** Insert the selected track count at the original caret. */ ()=>{
     closeMenu();if(row.parentElement!==root)return;
     const runs=mode!=="insert"&&!plain(row.block).startsWith("/")?structuredClone(row.block.runs||[]):[];
     const b=make("columns","",{columns:[runs,...Array.from({length:count-1},()=>[])],...(mode!=="insert"&&row.block.color?{color:row.block.color}:{})});
     if(kit&&mode==="insert"){destination.insert([b]);return;}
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
    tile("Choose image file",/** Keep the slot during file selection. */ ()=>{closeMenu();selectRow(row);context.file?.(destination);});
    if(context.file&&allowed("photos")&&(nested||["insert","slash"].includes(mode)))tile("Photo group",/** Offer multi-image layout selection from the standard image entry. */ ()=>choose("photos"));
    if(context.remoteImage)tile("Paste image URL",()=>apply("image"));
    if(context.pasteImage)tile("Paste image",/** Restore the captured slot on paste. */ ()=>{closeMenu();context.pasteImage(destination);});
    foot.replaceChildren(button("Back",draw));foot.hidden=false;placeMenu(row);return;
   }
   apply(t);
  }
  /** Commit the chosen block to the captured track or the main flow. */
  async function apply(t){
   closeMenu();
   if(nested||kit&&mode==="insert"&&(richTypes.has(t)||["code","divider","table","image"].includes(t))){
    let b;
    if(richTypes.has(t)||t==="code"||t==="divider")b=make(t);
    else if(t==="web"){
     const url=await AppUI.ask("Web URL","",{inputMode:"url",maxLength:2048});if(!url)return;
     const item=NotesMedia.classify(url);if(!item)return;
     b={type:"web",url:item.url,label:""};
    }
    else if(t==="table")b=make("table","",{rows:[["",""],["",""]]});
    else if(t==="image"){
     const url=await AppUI.ask("Image URL","",{inputMode:"url",maxLength:2048});if(!url)return;
     try{await remoteImage(url,destination);}catch{}return;
    }
    if(b)try{destination.insert([b]);}catch(e){context.notice?.(e.message);}
    return;
   }
   if(row.parentElement!==root)return;
   if(mode!=="insert"){changeType(row,t,mode==="text-types");return;}
   const next=add(make(),row);selectRow(next);
   if(t==="text"){sync();focus(next);}else{sync();changeType(next,t);}
  }
  /** Filter the block gallery to choices valid for the active row and editor. */
  function draw(){
   grid.replaceChildren();foot.replaceChildren();
   const q=search.value.trim().toLowerCase(),all=[...types,["color","Color"]].filter(/** Protect existing structured content during conversions. */ ([t])=>t==="photos"?context.file&&(nested||["insert","slash"].includes(mode)):t!=="columns"||mode==="insert"||richTypes.has(row.block.type));
   const available=(nested?all.filter(([t])=>nestedTypes.has(t)):mode==="text-types"?all.filter(([t])=>richTypes.has(t)||["code","toggle"].includes(t)):mode==="types"&&kit?all.filter(/** Limit conversions to reversible kinds. */ ([t])=>richTypes.has(t)||["code","toggle","color"].includes(t)):all).filter(([t])=>allowed(t));
   if((nested||["insert","slash"].includes(mode))&&context.noteLink)available.push(["note-reference","Link note"]);
   const items=q?available.filter(/** Match localized and English type names. */ ([t,l])=>(t+" "+l+" "+tr(l)+" "+(kit?.aliases[t]||"")+(t==="color"?" colour":"")).toLowerCase().includes(q)):nested&&!expanded?common.filter(/** Keep the compact track picker limited to its three common blocks. */ ([t])=>["text","image","table"].includes(t)):mode==="text-types"||expanded?available:common;
   for(const [t,l,sample] of items.filter(([t])=>t==="note-reference"||allowed(t))){
    const b=button(l,()=>choose(t));b.replaceChildren();b.dataset.blockChoice=t;
    const preview=element("span",sample||samples[t]||"","notes-insert-preview");preview.dataset.type=t;preview.setAttribute("aria-hidden","true");
    if(!preview.textContent)preview.append(AppIcons.svg(t==="note-reference"?"link":blockIcons[l]||"file-lines"));
    if(kit){
     kit.paint(b,kit.symbols[t],l);
     AppUI.explain?.(b,l,tr(["types","text-types"].includes(mode)?"Change block type":"Add block"));
    }else b.append(preview,element("span",tr(l)));if(["types","text-types"].includes(mode))b.setAttribute("aria-pressed",String(row.block.type===t));grid.append(b);
   }
   if(!q&&mode!=="text-types"){more.textContent=tr(expanded?"Fewer block types":"More block types");more.setAttribute("aria-label",more.textContent);more.setAttribute("aria-expanded",String(expanded));if(kit)kit.paint(more,expanded?"ChevronUp":"ChevronDown",expanded?"Fewer block types":"More block types");foot.append(more);}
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
 /** Use a leading full-width photo for odd totals and pairs thereafter. */
 function photoRows(count){
  const rows=count%2?[1]:[];
  for(let i=count%2;i<count;i+=2)rows.push(2);
  return rows;
 }
 /** Build one movable group while retaining each image's individual frame for later separation. */
 function photoGroup(images,layout="photoset"){
  return {type:"photos",images,layout,width:"wide"};
 }
 /** Reserve a file destination before leaving the editor. Reject insertion after replacement or undo. */
 function importPhotos(row,layout,slash=false,loc=null,destination=null){
  const old=loc?columnItems(row.block.columns[loc.column])[loc.index]:row.block,append=old.type==="photos"&&!layout,before=plain(old);
  const target=destination||captureInsertion(row,loc);
  closeMenu();
  context.file?.({
   /** A slash command may only consume its original unmodified line. */
   valid(){return target.valid()&&(!slash||plain(old)===before);},
   /** Commit one history operation after every file has passed attachment admission. */
   insert(images){
    if(!this.valid())throw Error(tr("Image insertion target changed"));
    if(images.length+(append?old.images.length:0)>40)throw Error(tr("Up to 40 photos per group"));
    if(append){
     old.images.push(...images);
     if(old.rows)old.rows.push(...photoRows(images.length));
     const fresh=replace(row);if(loc)focusColumn(fresh,loc.column,loc.index);else focus(fresh);return;
    }
    const group=photoGroup(images,layout);
    if(slash&&before.startsWith("/")){
     const fresh=render(group);row.replaceWith(fresh);sync();focus(fresh);
    }else target.insert([group]);
   }
  });
 }
 /** Present the natural-aspect layouts using the same picker as ordinary blocks. */
 function layoutTiles(host,selected,apply){
  for(const [key,name] of [["stack","Stack"],["masonry","Masonry"],["photoset","Photoset"],["carousel","Carousel"]]){
   const tile=button(name,/** Select a layout without reordering the source attachments. */ ()=>apply(key));
   tile.dataset.layout=key;
   if(selected)tile.setAttribute("aria-pressed",String(key===selected));
   const preview=element("span",undefined,"photo-layout-sample");
   preview.setAttribute("aria-hidden","true");
   for(let i=0;i<4;i++)preview.append(element("span"));
   if(kit)tile.replaceChildren(preview);else tile.prepend(preview);host.append(tile);
  }
 }
 /** Show the original local attachment with a pannable zoom surface. */
 function zoomPhoto(img){
  if(!img?.isConnected||!img.src.startsWith("data:image/")||batchMode||wholeSelection)return;
  const dialog=element("dialog",undefined,"note-photo-zoom"),stage=element("div"),photo=element("img");
  dialog.setAttribute("aria-label",img.alt||tr("Photo"));
  const head=element("div",undefined,"page-dialog-head"),close=button("Close",/** Release the enlarged view. */ ()=>dialog.close());
  AppIcons.set(close,"xmark","Close");
  const zoom=button("Zoom photo",toggle);
  zoom.setAttribute("aria-pressed","false");
  head.append(element("span",img.alt),zoom,close);
  photo.alt=img.alt;photo.src=img.src;photo.draggable=false;photo.style.rotate=img.style.rotate;
  /** Zoom around the tapped image point, falling back to center for keyboard activation. */
  function toggle(e){
   const rect=photo.getBoundingClientRect(),at=e.target===photo;
   const x=at?(e.clientX-rect.left)/rect.width:.5,y=at?(e.clientY-rect.top)/rect.height:.5;
   const on=stage.classList.toggle("zoomed");zoom.setAttribute("aria-pressed",String(on));
   if(on){
    stage.scrollLeft=stage.scrollWidth*x-stage.clientWidth/2;
    stage.scrollTop=stage.scrollHeight*y-stage.clientHeight/2;
   }
  }
  photo.onclick=toggle;stage.append(photo);dialog.append(head,stage);root.after(dialog);
  dialog.onclose=/** Release the duplicate image when closing. */ ()=>{dialog.remove();refreshTools();};dialog.showModal();refreshTools();
 }
 /** Add a manual, scroll-snapped gallery with keyboard controls and no timer. */
 function carousel(story,line){
  const nav=element("div",undefined,"note-slide-nav"),counter=element("span","1 / "+line.children.length);
  counter.setAttribute("aria-live","polite");
  const prev=button("Previous",/** Step back one photo. */ ()=>slide(-1)),next=button("Next",/** Advance one photo. */ ()=>slide(1));
  AppIcons.set(prev,"chevron-left","Previous");AppIcons.set(next,"chevron-right","Next");
  prev.disabled=true;
  /** Honor the current responsive slide width and reduced motion preference. */
  function slide(delta){
   line.scrollBy({left:delta*line.clientWidth,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  let index=0;
  line.onscroll=/** Reflect swipes without updating the note or undo history. */ ()=>{
   const at=Math.round(line.scrollLeft/Math.max(1,line.clientWidth));
   if(at===index)return;
   index=at;counter.textContent=(at+1)+" / "+line.children.length;
   prev.disabled=at===0;next.disabled=at===line.children.length-1;
  };
  nav.append(prev,counter,next);story.append(nav);
 }
 /** Render local attachments in publication order. Row widths follow decoded, orientation-aware ratios. */
 function renderPhotos(host,group){
  const story=element("div",undefined,"note-photos");
  story.dataset.layout=group.layout;story.dataset.width=group.width;
  const rows=group.layout==="photoset"?group.rows||photoRows(group.images.length):[group.images.length];
  let index=0;
  for(const count of rows){
   const line=element("div",undefined,"note-photo-row");line.dataset.count=count;
   for(let i=0;i<count;i++){
    const item=group.images[index++],asset=context.asset(item.asset);
    const figure=element("figure",undefined,"block-image");
    figure.dataset.frame="original";if(item.anchor)figure.dataset.anchor=item.anchor;
    if(asset?.data){
     const img=element("img");
     img.alt=item.alt&&item.alt!=="Image"?item.alt:tr("Photo")+" "+index;
     img.draggable=false;img.decoding="async";img.loading="lazy";
     img.onload=/** Convert aspect ratio to flex growth for a common, uncropped row height. */ ()=>{
      if(img.naturalHeight)figure.style.flexGrow=String(100*img.naturalWidth/img.naturalHeight);
     };
     img.src="data:"+asset.mime+";base64,"+asset.data;figure.append(img);
     if(item.caption?.length){
      const caption=element("figcaption");richFill(caption,item.caption);figure.append(caption);
     }else if(item.alt&&item.alt!=="Image")figure.append(element("figcaption",item.alt));
     if(item.destination&&kit)figure.append(kit.action("ExternalLink","Open destination",/** Inspect the selected frame link. */ ()=>kit.inspect(item.destination)));
    }else figure.textContent=tr("Image unavailable");
    line.append(figure);
   }
   story.append(line);if(group.layout==="carousel"&&count>1)carousel(story,line);
  }
  host.append(story);
 }
 /** Combine only consecutive, local top-level images. Leave links and mixed columns untouched. */
 function groupImages(row){
  closeMenu();
  const images=[],sources=[];
  for(let n=row;n?.block?.type==="image"&&n.block.asset&&images.length<40;n=n.nextElementSibling){
   images.push(n.block);sources.push(n);
  }
  if(images.length<2||row.parentElement!==root)return;
  const fresh=render(photoGroup(images));row.before(fresh);
  for(const source of sources)source.remove();
  sync();focus(fresh);editPhotos(fresh);
 }
 /** Restore ordinary image blocks and their saved per-image settings in a single undo step. */
 function separatePhotos(row){
  closeMenu();
  if(row.parentElement!==root)return;
  if(root.children.length+row.block.images.length-1>5000){context.notice?.(tr("Note block limit reached"));return;}
  const rows=row.block.images.map(/** Restore the independent frame controls for each local attachment. */ item=>render(item));
  row.replaceWith(...rows);sync();focus(rows[0]);
 }
 /** Edit a detached group until Apply. Custom row counts must cover all images exactly once. */
 function editPhotos(row,loc=null){
  closeMenu();
  const original=loc?row.block.columns[loc.column][loc.index]:row.block,draft=structuredClone(original);
  const dialog=element("dialog",undefined,"page-dialog photo-editor");
  dialog.setAttribute("aria-label",tr("Photo layout"));
  const head=element("div",undefined,"page-dialog-head"),body=element("div",undefined,"page-menu-body");
  const cancel=button("Close",/** Discard the pending layout. */ ()=>dialog.close());
  AppIcons.set(cancel,"xmark","Close");
  const apply=button("Apply",commit);
  head.append(element("strong",tr("Photo layout")),apply,cancel);
  const layouts=element("div",undefined,"photo-layout-options"),width=element("select"),pattern=element("input");
  width.setAttribute("aria-label",tr("Photo width"));
  for(const [key,label] of [["wide","Full width"],["text","Text width"],["narrow","Narrow"]]){
   const option=element("option",tr(label));option.value=key;width.append(option);
  }
  width.value=draft.width||"wide";
  const field=element("label",tr("Photos per row"),"app-field"),error=element("div",undefined,"notes-muted");
  field.append(pattern);pattern.placeholder=tr("One to three per row, e.g. 1 2 3");
  pattern.value=(draft.rows||photoRows(draft.images.length)).join(" ");
  error.setAttribute("role","alert");
  const preview=element("div",undefined,"photo-preview"),items=element("div",undefined,"photo-sequence");
  /** Reflect the current layout and reject partial, extra or malformed rows. */
  function refresh(){
   field.hidden=draft.layout!=="photoset";draft.width=width.value;
   for(const tile of layouts.children)tile.setAttribute("aria-pressed",String(tile.dataset.layout===draft.layout));
   delete draft.rows;
   if(!field.hidden&&pattern.value.trim()){
    const raw=pattern.value.trim(),rows=raw.split(/[ ,]+/).map(Number);
    let total=0;for(const size of rows)total+=size;
    if(!/^[123](?:[ ,]+[123])*$/.test(raw)||total!==draft.images.length){
     error.textContent=tr("Use 1, 2 or 3 for each row and include every photo.");apply.disabled=true;return;
    }
    draft.rows=rows;
   }
   error.textContent="";apply.disabled=false;preview.replaceChildren();renderPhotos(preview,draft);
  }
  /** Preserve all unedited descriptions and attachment references when reordering. */
  function sequence(){
   items.replaceChildren();
   for(const [i,item] of draft.images.entries()){
    const line=element("div"),input=element("input"),thumb=element("img"),asset=context.asset(item.asset);
    thumb.alt="";thumb.loading="lazy";if(asset?.data)thumb.src="data:"+asset.mime+";base64,"+asset.data;
    input.value=item.alt==="Image"?"":item.alt||"";input.maxLength=256;
    input.placeholder=tr("Photo description");input.setAttribute("aria-label",tr("Photo description")+" "+(i+1));
    input.oninput=/** Store plain caption text in the local draft only. */ ()=>{item.alt=input.value;};
    input.onchange=refresh;
    line.append(thumb,input);
    for(const [label,icon,delta] of [["Earlier","arrow-up",-1],["Later","arrow-down",1],["Remove photo","trash-can",0]]){
     const command=button(label,/** Move one image or remove its reference, retaining at least one photo. */ ()=>{
      draft.images.splice(i,1);
      if(delta)draft.images.splice(i+delta,0,item);
      else pattern.value=photoRows(draft.images.length).join(" ");
      sequence();refresh();
      items.children[Math.min(i+delta,draft.images.length-1)]?.querySelector("input").focus({preventScroll:true});
     });
     AppIcons.set(command,icon,label);command.setAttribute("aria-label",tr(label)+" "+(i+1));
     command.disabled=delta?i+delta<0||i+delta>=draft.images.length:draft.images.length===1;
     line.append(command);
    }
    items.append(line);
   }
  }
  /** A closed, replaced or navigated editor can never receive a late dialog edit. */
  function commit(){
   if(apply.disabled||row.parentElement!==root||!row.isConnected||(loc?row.block.columns[loc.column][loc.index]:row.block)!==original)return;
   dialog.close();
   if(loc){row.block.columns[loc.column][loc.index]=draft;focusColumn(replace(row),loc.column,loc.index);}
   else{row.block=draft;focus(replace(row));}
  }
  layoutTiles(layouts,draft.layout,/** Preview the chosen layout before saving. */ key=>{draft.layout=key;refresh();});
  width.onchange=refresh;pattern.oninput=refresh;
  sequence();refresh();
  body.append(layouts,width,field,error,preview,items);dialog.append(head,body);root.after(dialog);
  dialog.onclose=/** Release draft images and restore the writing toolbar. */ ()=>{dialog.remove();refreshTools();};
  dialog.addEventListener("keydown",/** Keep caption entry from submitting the enclosing editor form. */ event=>{
   if(event.key==="Enter"&&event.target.matches("input")){event.preventDefault();commit();}
  });
  dialog.showModal();refreshTools();
 }
 /** Attach a derived outline to the editor, outside the serialized block list.
  * Only the open disclosure owns thumbnails and viewport listeners. Heading targets
  * use element identity, so repeated titles and reused attachments remain distinct.
  */
 function noteContents(node){
  const panel=element("details",undefined,"note-contents"),summary=element("summary",tr("Table of contents")),nav=element("nav");
  nav.setAttribute("aria-label",tr("Table of contents"));panel.append(summary,nav);panel.hidden=true;node.before(panel);
  const selector=':scope > :is([data-type=h1],[data-type=h2],[data-type=h3]),[data-column-type=h1],[data-column-type=h2],[data-column-type=h3]';
  let chapters=[],photos=[],current=null,frame=0,pending=0;
  /** Jump within this note without changing the saved route or bringing up the software keyboard. */
  function jump(target){
   if(!node.contains(target))return;
   panel.open=false;
   const row=target.closest(".note-block");
   row.focus({preventScroll:true});
   const reel=target.closest('[data-layout="carousel"] .note-photo-row');
   if(reel)reel.scrollLeft+=target.getBoundingClientRect().left-reel.getBoundingClientRect().left;
   const top=(parseFloat(getComputedStyle(panel).top)||0)+summary.offsetHeight+10;
   window.scrollBy({top:target.getBoundingClientRect().top-top,behavior:"instant"});
  }
  /** Mark the last reached heading and shade only the visible portion of each thumbnail. */
  function track(){
   frame=0;if(!panel.open||!node.isConnected)return;
   const top=panel.getBoundingClientRect().bottom,bottom=Math.min(innerHeight,document.getElementById("selection-tools")?.getBoundingClientRect().top||innerHeight);
   let next=null,best=-Infinity;
   for(const chapter of chapters){
    const y=chapter.target.getBoundingClientRect().top;
    if(y<=top+24&&y>best){best=y;next=chapter.link;}
   }
   for(const entry of photos){
    entry.bounds=entry.target.getBoundingClientRect();
    entry.viewport=entry.reel?.getBoundingClientRect();
   }
   if(next!==current){
    current?.removeAttribute("aria-current");current=next;current?.setAttribute("aria-current","location");
   }
   for(const {link,bounds,viewport} of photos){
    const visible=bounds.height>0&&bounds.bottom>top&&bounds.top<bottom&&(!viewport||bounds.right>viewport.left+1&&bounds.left<viewport.right-1);
    link.toggleAttribute("data-visible",visible);
    if(visible)link.style.setProperty("--photo-clip",Math.max(0,(top-bounds.top)/bounds.height*100)+"% 0 "+Math.max(0,(bounds.bottom-bottom)/bounds.height*100)+"% 0");
   }
  }
  /** Coalesce scroll, resize and image loading into one pending measurement. */
  function schedule(){if(panel.open&&!frame)frame=requestAnimationFrame(track);}
  /** Build links in document order without resolving linked images or fetching remote content. */
  function rebuild(){
   pending=0;chapters=[];photos=[];current=null;nav.replaceChildren();
   panel.hidden=!node.querySelector(selector+", .note-photos")&&node.querySelectorAll(".block-image img").length<2;
   if(panel.hidden)panel.open=false;
   if(!panel.open)return;
   let group=null,section=null;
   for(const target of node.querySelectorAll(selector+", .block-image img")){
    if(target.tagName!=="IMG"){
     const level=(target.dataset.type||target.dataset.columnType)[1];
     const label=(target.block?plain(target.block):target.textContent).trim().slice(0,200)||tr("Heading")+" "+level;
     const link=element("button",label);link.type="button";link.onclick=/** Navigate to the occurrence, including headings inside columns. */ ()=>jump(target);
     link.className="note-chapter";link.dataset.level=level;
     section=element("div");section.append(link);nav.append(section);
     chapters.push({link,target});group=null;
    }else{
     if(!section){section=element("div");section.append(element("span",tr("Introduction")));nav.append(section);}
     if(!group){group=element("div",undefined,"note-markers");section.append(group);}
     const name=tr("Photo")+" "+(photos.length+1),link=button("",/** Navigate to this occurrence of the photo. */ ()=>jump(target),name+(target.alt&&target.alt!==name?" · "+target.alt:""));
     const thumb=element("img");thumb.loading="lazy";thumb.alt="";thumb.src=target.src;
     link.append(thumb);group.append(link);photos.push({target,link,reel:target.closest('[data-layout="carousel"] .note-photo-row')});
    }
   }
   schedule();
  }
  /** Release derived content immediately when closing or switching notes. */
  function stop(){
   window.removeEventListener("scroll",schedule);window.removeEventListener("resize",schedule);
   node.removeEventListener("load",schedule,true);node.removeEventListener("scroll",schedule,true);cancelAnimationFrame(frame);frame=0;
   chapters=[];photos=[];current=null;nav.replaceChildren();
  }
  panel.ontoggle=/** Track the underlying document only while the outline is expanded. */ ()=>{
   stop();
   if(!panel.open)return;
   cancelAnimationFrame(pending);pending=0;
   window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule);
   node.addEventListener("load",schedule,true);node.addEventListener("scroll",schedule,true);rebuild();
  };
  panel.onkeydown=/** Escape returns focus to the disclosure. */ e=>{
   if(e.key==="Escape"&&panel.open){e.preventDefault();panel.open=false;summary.focus();}
  };
  const observer=new MutationObserver(/** Ignore typing in ordinary paragraphs and transient toolbar changes. */ records=>{
   if(pending)return;
   for(const {target} of records){
    if(target===node||(panel.open&&(target.nodeType===1?target:target.parentElement)?.closest("[data-type=h1],[data-type=h2],[data-type=h3],[data-column-type=h1],[data-column-type=h2],[data-column-type=h3]"))){
     pending=requestAnimationFrame(rebuild);break;
    }
   }
  });
  observer.observe(node,{childList:true,subtree:true,characterData:true});
  return {panel,
   /** Clear references before the shared laptop editor is reused or detached. */
   reset(){panel.open=false;stop();cancelAnimationFrame(pending);pending=0;}
  };
 }
 /** Offer non-destructive image settings and grouping of adjacent local photos. */
 function imageActions(row,item,loc){
  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode="image";menu.setAttribute("aria-label",tr("Image"));row.append(menu);
  const title=element("span",tr("Image"),"image-menu-heading");menu.append(title);
  if(kit)extraCommands(row,item,loc);
  const scope=loc?row.querySelector('[data-column-index="'+loc.column+'"][data-column-item="'+loc.index+'"]'):row;
  const photo=scope?.querySelector(".block-image img");
  if(photo)menu.append(button("Zoom photo",/** Open the selected frame at its natural aspect. */ ()=>{closeMenu();zoomPhoto(photo);}));
  const update=change=>changeImagePresentation(row,item,loc,change);
  if(loc)menu.append(button("Remove column item",()=>{
   closeMenu();const list=row.block.columns[loc.column];if(!isNested(list)||list[loc.index]!==item)return;
   list.splice(loc.index,1);if(!list.length)row.block.columns[loc.column]=[];
   focusColumn(replace(row),loc.column,Math.max(0,loc.index-1));
  }));else menu.append(button("Delete block",()=>confirmRemove(row)));
  menu.append(button("Write after block",/** Continue below this image. */ ()=>writeAfter(row)),button("Block actions",/** Open general block commands. */ ()=>blockActions(row,true)));
  if(!loc&&allowed("columns"))menu.append(button("Write beside block",/** Wrap this image without changing its dimensions. */ ()=>beside(row)));
  if(!loc&&item.asset&&row.nextElementSibling?.block.type==="image"&&row.nextElementSibling.block.asset&&allowed("photos"))
   menu.append(button("Group consecutive images",/** Combine this image and following local images. */ ()=>groupImages(row)));
  const section=label=>menu.append(element("span",tr(label),"image-menu-heading"));
  const choice=/** Show each image setting as an icon or proportional sample. */ (label,selected,change,preview=null)=>{
   const option=button(label,()=>update(change));option.setAttribute("aria-pressed",String(selected));
   if(kit&&preview)option.replaceChildren();
   if(kit&&change.frame&&label.includes(":")){
    const frame=element("span",undefined,"writing-ratio");frame.style.aspectRatio=label.replace(":"," / ");option.replaceChildren(frame);
   }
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
 /** Expose layout operations for photo groups alongside the standard block commands. */
 function blockActions(row,general=false){
  if(row?.parentElement!==root)return;
  const loc=columnLocation(row),item=loc&&columnItems(row.block.columns[loc.column])[loc.index];
  if(!general&&(row.block.type==="image"||item?.type==="image")){imageActions(row,item||row.block,loc);return;}

  closeMenu();selectRow(row);menu.hidden=false;menu.dataset.mode="actions";row.append(menu);
  const b=row.block;
  if(kit)extraCommands(row,item||b,loc);
  menu.append(button("Write after block",/** Exit the current layout. */ ()=>writeAfter(row)));
  if(loc)menu.append(button("Write in column",/** Continue within this track. */ ()=>writeAfter(row,loc)));
  menu.append(button("Delete block",()=>confirmRemove(row)),button("Insert below",()=>openInsertPicker(row)),button("Color",()=>openColors(row)));
  if((item||b).type==="photos"){
   const group=loc?row.querySelector('[data-column-index="'+loc.column+'"][data-column-item="'+loc.index+'"]'):row;
   const photo=row.photoTarget&&group?.contains(row.photoTarget)?row.photoTarget:group?.querySelector(".block-image img");
   if(photo)menu.append(button("Zoom photo",/** Open the exact held gallery image. */ ()=>{closeMenu();zoomPhoto(photo);}));
  }
  const sheet=item?.type==="table"?item:b.type==="table"?b:null;
  if(sheet){
   const table=[...row.querySelectorAll("table")].find(/** Find the table bound to the selected model. */ node=>node.model===sheet);
   const cell=cellAt(table?.querySelector(":focus")||table?.lastCell||table?.querySelector(".block-text"));
   if(cell){
    const axes=element("div",undefined,"table-commands");
    axes.setAttribute("role","group");axes.setAttribute("aria-label",trLabel(cell.i,cell.j));
    /** Keep each direction in a stable slot, including at the edges of a table. */
    function moveAxis(name,dy,dx){
     const y=cell.i+dy,x=cell.j+dx;
     const control=button(name,/** Move cell values and their marks as a single operation. */ ()=>{
      closeMenu();
      if(dy)[sheet.rows[cell.i],sheet.rows[y]]=[sheet.rows[y],sheet.rows[cell.i]];
      else for(const line of sheet.rows)[line[cell.j],line[x]]=[line[x],line[cell.j]];
      rebuildTable(cell,y,x);
     });
     control.disabled=y<0||x<0||y>=sheet.rows.length||x>=sheet.rows[0].length;
     return control;
    }
    const removeRow=button("Delete row",/** Share the row deletion path with keyboard and IME. */ ()=>deleteTableRow(cell));
    const removeColumn=button("Delete column",/** Remove only the confirmed column of this live table. */ async()=>{
     closeMenu();if(!await AppUI.ask(tr("Delete column")+" "+(cell.j+1)+"?",null,{confirmLabel:"Delete column"})||!table.isConnected||!cell.field.isConnected)return;
     for(const line of sheet.rows)line.splice(cell.j,1);
     rebuildTable(cell,cell.i,Math.min(cell.j,sheet.rows[0].length-1));
    });
    removeRow.disabled=sheet.rows.length<=1;removeColumn.disabled=sheet.rows[0].length<=1;
    const insertRow=button("Row below",/** Insert beneath the anchor. */ ()=>newTableRow(cell));
    const insertColumn=button("Column right",/** Insert a column without losing neighboring cells. */ ()=>{
     if(sheet.rows[0].length>=30){context.notice?.(tr("Table limit reached"));return;}
     for(const line of sheet.rows)line.splice(cell.j+1,0,"");
     rebuildTable(cell,cell.i,cell.j+1);
    });
    insertRow.disabled=sheet.rows.length>=200;insertColumn.disabled=sheet.rows[0].length>=30;
    axes.append(insertRow,moveAxis("Move row up",-1,0),moveAxis("Move row down",1,0),removeRow,
     insertColumn,moveAxis("Move column left",0,-1),moveAxis("Move column right",0,1),removeColumn);
    menu.prepend(axes,button("Select cells",/** Start selection at the last focused cell. */ ()=>pickGrid(cell)),
     button("Align cells",/** Open alignment directly for the active cell. */ ()=>{pickGrid(cell);alignmentPanel(true);}));
   }
  }
  if(nestedTypes.has(b.type)&&allowed("columns"))menu.append(button("Write beside block",/** Pair the existing block with a blank track. */ ()=>beside(row)));
  if(b.columns){
   if(b.type==="columns")menu.prepend(button("Column layout",()=>openColumnLayout(row)));
   const loc=columnLocation(row);
   menu.append(button("Insert below column group",()=>openBlockPicker(row,"insert","",null)));
   if(loc){
    const column=b.columns[loc.column],item=columnItems(column)[loc.index];
    const update=()=>{closeMenu();focusColumn(replace(row),loc.column,loc.index);};
    menu.append(button("Move below columns",/** Extract the item into the main flow. */ ()=>moveItem(row,loc,-1)));
    for(const to of b.columns.keys())if(to!==loc.column)menu.append(button(tr("Move to column")+" "+(to+1),/** Append the item to the chosen track. */ ()=>moveItem(row,loc,to)));
    if(item?.type==="photos"){
     menu.prepend(button("Photo layout",/** Preview a nested group. */ ()=>editPhotos(row,loc)),button("Add photos",/** Append local photos to this track. */ ()=>importPhotos(row,null,false,loc)));
    }
    if(item?.type==="table"){
     const addRow=button("+ Row",()=>{if(item.rows.length<200){item.rows.push(Array(item.rows[0].length).fill(""));update();}}),addCol=button("Add table column",()=>{if(item.rows[0].length<30){item.rows.forEach(r=>r.push(""));update();}});
     addRow.disabled=item.rows.length>=200;addCol.disabled=item.rows[0].length>=30;menu.append(addRow,addCol);
    }
    if(item?.type==="image")for(const [size,label] of [["small","Small image"],["medium","Medium image"],["full","Full width"]]){
     const option=button(label,()=>changeImagePresentation(row,item,loc,{size}));option.setAttribute("aria-pressed",String((item.size||"full")===size));menu.append(option);
    }
    if(item&&isNested(column)){
     menu.prepend(button("Remove column item",()=>{
      closeMenu();const list=b.columns[loc.column];if(!isNested(list)||list[loc.index]!==item)return;
      if(JSON.stringify(item).length*2>3.5*1024*1024){context.notice?.("Selection too large for safe undo. Delete in smaller groups.");return;}
      list.splice(loc.index,1);if(!list.length)b.columns[loc.column]=[];
      focusColumn(replace(row),loc.column,Math.max(0,Math.min(loc.index,list.length-1)));
     }));
    }
   }
  }
  if(b.type==="photos"){
   menu.prepend(button("Photo layout",/** Configure this group without affecting neighboring groups. */ ()=>editPhotos(row)),
    button("Add photos",/** Append local files to the existing group. */ ()=>importPhotos(row)),
    button("Separate images",/** Restore individual images in the current order. */ ()=>separatePhotos(row)));
  }
  if(!b.columns&&!objects.has(b.type)&&!["audio","columns","photos","table","image","video","reminder","point","page","link","task_link","project_link"].includes(b.type))menu.append(button("Change block type",()=>showMenu(row)));
  if(listTypes.has(b.type)){
   const indent=button("Indent",()=>{closeMenu();adjustIndent(row,1);focusBoundary(row,false);});
   const outdent=button("Outdent",()=>{closeMenu();adjustIndent(row,-1);focusBoundary(row,false);});
   AppIcons.set(indent,"indent","Indent",!kit);AppIcons.set(outdent,"outdent","Outdent",!kit);
   indent.disabled=(b.indent||0)>=4;outdent.disabled=!(b.indent||0);
   menu.append(indent,outdent);
  }
  if(b.type==="table")menu.append(button("+ Row",()=>{closeMenu();if(b.rows.length<200){b.rows.push(Array(b.rows[0].length).fill(""));replace(row);}}),button("+ Column",()=>{closeMenu();if(b.rows[0].length<30){b.rows.forEach(r=>r.push(""));replace(row);}}));
  if(b.type==="web"&&context.remoteImage&&/^https?:/.test(b.url))menu.append(button("Convert to image",()=>{closeMenu();remoteImage(b.url,imageTarget(row,b)).catch(()=>{});}));
  if(b.type==="audio")menu.append(button("Rename audio",async()=>{const name=await AppUI.ask("Audio title",b.label||"Voice note");if(row.parentElement===root&&name?.trim()){closeMenu();b.label=[...name.trim()].slice(0,240).join("");replace(row);}}));
  if(b.type==="image")for(const [size,label] of [["small","Small image"],["medium","Medium image"],["full","Full width"]]){
   const option=button(label,()=>changeImagePresentation(row,b,null,{size})),sample=element("span",undefined,"image-size-preview");sample.dataset.size=size;sample.setAttribute("aria-hidden","true");sample.append(element("span"));option.append(sample);option.setAttribute("aria-pressed",String((b.size||"full")===size));menu.append(option);
  }
  const up=button("Move up",()=>{closeMenu();move(row,-1);}),down=button("Move down",()=>{closeMenu();move(row,1);});
  up.disabled=!row.previousElementSibling;down.disabled=!row.nextElementSibling;
  menu.append(up,down,button("Find and replace",()=>{closeMenu();findReplace();}),button("Select blocks",()=>{closeMenu();startBatch(row);}),button("Select all",selectDocument),button("Duplicate block",()=>{closeMenu();duplicateRows([row]);}),button("Close",closeMenu));
  const axes=menu.querySelector(".table-commands");if(axes)menu.prepend(axes);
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
 /** Expand selection from a sheet to the whole document. */
 function selectDocument(){
  clearGrid();
  if(!root||document.querySelector("dialog[open]"))return false;
  const field=document.activeElement,anchor=getSelection()?.anchorNode;
  if(field?.matches("input,textarea"))return false;
  if(!root.contains(field)&&!(anchor&&root.contains(anchor))&&!wholeSelection&&!batchMode&&!selection)return false;
  closeMenu();selection=null;selectedField=null;batchMode=false;batch.clear();wholeSelection=true;
  const textFields=[...root.querySelectorAll("[contenteditable]")].filter(n=>!n.closest("[hidden]"));
  if(textFields.length){const range=document.createRange(),sel=getSelection();range.setStart(textFields[0],0);range.setEnd(textFields.at(-1),textFields.at(-1).childNodes.length);sel.removeAllRanges();sel.addRange(range);}
  paintBatch();return true;
 }
 /** Flatten visible text with spreadsheet separators for each table. */
 function textForBlock(b){
  if(b.type==="photos")return b.images.map(textForBlock).join("\n");
  if(b.columns)return plain(b);
  if(b.type==="table")return tableText(b.rows);
  if(b.type==="toggle")return plain(b)+(b.content?"\n"+b.content:"");
  if(b.type==="reminder")return [b.title,b.description].filter(Boolean).join("\n");
  return [plain(b),b.label,b.alt,b.url,b.phone,b.email,b.start,b.end,b.place,b.unit,b.destination,b.caption&&plain({runs:b.caption})].filter(Boolean).join(" ");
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
 /** Keep history usable after the atomic transfer and expose a local undo as an unsaved edit. */
 async function transfer(rows,move){
  if(!rows.length||rows.some(/** Reject ownership-changing blocks. */ r=>!canCopyBlock(r.block)))return;
  const list=[...root.children],indices=rows.map(/** Match the saved sequence. */ r=>list.indexOf(r));
  clearBatch();closeMenu();
  try{
   if(!await context.transfer(indices,move))return;
   if(move){
    for(const row of rows)row.remove();
    if(!root.children.length)add(make());
    context.transferred(blocks());renumber();kit.update(root);focus(root.children[indices[0]]||root.lastElementChild);
   }
   context.notice?.("SAVED");
  }catch(error){context.notice?.(error.message);}
 }
 /** Clone nested occurrences without duplicating live anchor identities. */
 function copyBlock(block){
  const copy=structuredClone(block);
  /** New identities belong to the duplicate, external references keep their source. */
  function renew(b){
   if(b.anchor)b.anchor=crypto.randomUUID();
   for(const col of b.columns||[])if(isNested(col))col.forEach(renew);
   for(const item of b.images||[])renew(item);
  }
  renew(copy);return copy;
 }
 /** Restart independent numbering runs and honor explicit restarts at each depth. */
 function renumber(){
  const counts=[];
  for(const row of root.children){
   const b=row.block,depth=b.indent||0;
   if(!listTypes.has(b.type)){counts.length=0;continue;}
   counts.length=depth+1;
   if(b.type!=="number"){counts[depth]=0;continue;}
   counts[depth]=b.start||(counts[depth]||0)+1;
   const node=row.querySelector(".block-marker"),label=counts[depth]+".";
   if(node&&node.textContent!==label)node.textContent=label;
  }
 }
 /** Preserve document order and refuse implicit reshuffling or recursive containers. */
 function canWrap(rows){
  return rows.length>0&&rows.length<=200&&rows.every(/** Check that all siblings fit one track. */ (r,i)=>r.parentElement===root&&nestedTypes.has(r.block.type)&&(!i||r.previousElementSibling===rows[i-1]));
 }
 /** Move selected siblings into a single disclosure or callout as one undoable change. */
 function wrap(rows,type){
  if(!canWrap(rows))return;
  closeMenu();clearBatch();clearSelection();
  const group=render({type,runs:[],columns:[rows.map(/** Retain the original value and identity. */ r=>r.block)],...(type==="callout"?{tone:"info"}:{})});
  rows[0].before(group);for(const r of rows)r.remove();
  group.openToggle(true);sync();focus(group);
 }
 /** Restore grouped children to the outer stack, retaining a written heading. */
 function ungroup(row){
  closeMenu();const b=row.block,list=columnItems(b.columns[0]).slice();
  if(root.children.length+list.length>5000)return;
  if(b.runs?.length||b.anchor)list.unshift({type:"text",runs:b.runs||[],...(b.anchor?{anchor:b.anchor}:{})});
  const rows=list.map(render);row.replaceWith(...rows);sync();focus(rows[0]);
 }
 /** Reorder only the child selected within a stack. A zero delta makes a new copy. */
 function shiftItem(row,loc,delta){
  closeMenu();const list=columnItems(row.block.columns[loc.column]).slice(),at=loc.index+(delta||1);
  if(delta&&(at<0||at>=list.length)||!delta&&list.length>=200)return;
  const item=delta?list.splice(loc.index,1)[0]:copyBlock(list[loc.index]);
  list.splice(at,0,item);row.block.columns[loc.column]=list;focusColumn(replace(row),loc.column,at);
 }
 /** Add commands specific to the target, keeping container actions distinct. */
 function extraCommands(row,b,loc){
  const change=flow(row,b,loc),push=/** Make the menu close even when a command opens a dialog. */ (label,fn)=>menu.append(button(label,/** Run against a captured occurrence. */ async()=>{
   closeMenu();try{await fn();}catch(err){context.notice?.(err.message);}
  }));
  push("Write before block",/** Start an independent paragraph before the container. */ ()=>{
   if(row.previousElementSibling){writeAfter(row.previousElementSibling);return;}
   if(root.children.length>=5000)return;
   const n=render(make());row.before(n);sync();focus(n);
  });
  if(loc){
   const list=columnItems(row.block.columns[loc.column]);
   if(loc.index)push("Move item up",/** Move earlier. */ ()=>shiftItem(row,loc,-1));
   if(loc.index<list.length-1)push("Move item down",/** Move later. */ ()=>shiftItem(row,loc,1));
   if(isNested(row.block.columns[loc.column]))push("Duplicate item",/** Copy one occurrence. */ ()=>shiftItem(row,loc,0));
  }
  if(context.id&&(!loc||isNested(row.block.columns[loc.column])))push("Copy block link",/** Assign a stable fragment only when referenced. */ async()=>{
   if(!b.anchor){
    b.anchor=crypto.randomUUID();
    const node=loc?row.querySelector('[data-column-index="'+loc.column+'"][data-column-item="'+loc.index+'"]'):row;
    if(node)node.dataset.anchor=b.anchor;
    sync();
   }
   await navigator.clipboard.writeText("mnml:note/"+context.id()+"#"+b.anchor);
  });
  if(!loc&&context.transfer&&canCopyBlock(b)){
   push("Move to note",/** Move this saved occurrence. */ ()=>transfer([row],true));
   push("Copy to note",/** Copy this saved occurrence. */ ()=>transfer([row],false));
  }
  if(row.block.columns&&row.block.type!=="columns")push("Ungroup",/** Restore ordered children. */ ()=>ungroup(row));
  if(!loc&&nestedTypes.has(b.type)){
   push("Callout",/** Emphasize without changing the wrapped type. */ ()=>wrap([row],"callout"));
   push("Group in toggle",/** Add a disclosure without converting content. */ ()=>wrap([row],"toggle"));
  }
  if(!loc&&(/^h[123]$/.test(b.type)||listTypes.has(b.type))){
   const heading=b.type.startsWith("h");
   push(heading?"Select section":"Select branch",/** End at the next peer or ancestor. */ ()=>{
    startBatch(row);
    for(let n=row.nextElementSibling;n;n=n.nextElementSibling){
     const t=n.block.type;
     if(heading?/^h[123]$/.test(t)&&t<=b.type:!listTypes.has(t)||(n.block.indent||0)<=(b.indent||0))break;
     batch.add(n);
    }
    paintBatch();
   });
  }
  if(b.type==="video")push("Convert to bookmark",/** Retain the original destination. */ ()=>change.replace({...b,type:"web"}));
  if(b.type==="web")push("Insert as link",/** Move a card into an editable line. */ ()=>change.replace({type:"text",runs:[{text:b.label||b.url,href:b.url,marks:[]}]}));
  if(context.request&&richTypes.has(b.type)&&plain(b).trim()){
   push("Create task",/** Promotion is explicit and must never silently erase the source paragraph. */ async()=>{
    const title=await AppUI.ask("Create task",plain(b).trim().slice(0,100),{maxLength:100});
    if(!title?.trim()||!row.isConnected)return;
    const value=await context.request("planner_save",{id:crypto.randomUUID(),revision:0,kind:"task",title:title.trim(),view:"checklist",states:["todo","done"],schedule_mode:"items",items:[]});
    change.insert({type:"task_link",target_id:value.id});Planner.refresh();
   });
  }
  if(["quote","transcript"].includes(b.type))push("Make citation",/** Keep the original text and place the citation adjacent. */ async()=>{
   const value=await kit.fields({type:"source",text:plain(b),destination:b.destination||""});if(value)change.insert(value);
  });
  if(b.type==="number")push("Start number",/** An empty value resumes automatic numbering. */ async()=>{
   const value=await AppUI.ask("Start number",String(b.start||""),{inputMode:"numeric",maxLength:6});if(value===null)return;
   const next={...b};if(!value)delete next.start;else if(/^[1-9]\d{0,5}$/.test(value))next.start=+value;else return;
   change.replace(next);
  });
  if(b.type==="code")push("Copy code",/** Keep literal whitespace. */ ()=>navigator.clipboard.writeText(b.text));
  if(b.type==="image")push("Alternative text",/** Store an accessible description separately from the visible caption. */ async()=>{
   const alt=await AppUI.ask("Alternative text",b.alt||"",{maxLength:256});if(alt!==null)change.replace({...b,alt});
  });
  if(b.type==="image")push("Rotate",/** Store a nondestructive quarter turn. */ ()=>change.replace({...b,rotation:((b.rotation||0)+90)%360}));
  if(captionTypes.has(b.type)&&(!loc||!richTypes.has(b.type)&&b.type!=="code")){
   push("Caption",/** Create or focus a rich caption owned by this occurrence. */ ()=>{
    const target=loc?row.querySelector('[data-column-index="'+loc.column+'"][data-column-item="'+loc.index+'"]'):row.querySelector(".block-content");
    let caption=target.querySelector(":scope > .writing-caption");
    if(!caption)caption=captionField(target,row,b);
    caretAt(row,caption,lengthOf(b.caption||[]));
   });
   push("Set destination",/** Preserve source metadata while changing its target. */ async()=>{
    const url=await kit.linkSheet(b.destination||"",null,context.internal);if(url!==null)change.replace({...b,destination:url});
   });
  }
 }
 const captionTypes=new Set(["image","photos","audio","video","quote","transcript","source","sketch","code"]);
 /** Rich caption editing reuses marks, links, history and native range handling. */
 function captionField(host,row,b){
  const n=edit(row,b.caption||[],false,/** Save a caption independently of the object body. */ runs=>{if(runs.length)b.caption=runs;else delete b.caption;});
  n.classList.add("writing-caption");n.setAttribute("aria-label",tr("Caption"));host.append(n);return n;
 }
 /** Mount optional media affordances without touching original bytes. */
 function presentation(host,row,b,loc=null){
  if(!captionTypes.has(b.type))return;
  if(b.rotation){
   const image=host.querySelector(".block-image img");
   if(image){
    const orient=/** Fit the turned frame inside its allocated rectangle. */ ()=>{
     const w=image.clientWidth,h=image.clientHeight;
     image.style.rotate=b.rotation+"deg";image.style.transform="scale("+(w&&h&&b.rotation%180?Math.min(w/h,h/w):1)+")";
    };
    image.addEventListener("load",orient);requestAnimationFrame(orient);
   }
  }
  if(b.caption?.length)captionField(host,row,b);
  if(b.destination&&b.type!=="source")host.append(kit.action("ExternalLink","Open destination",/** Confirm the stored target. */ ()=>kit.inspect(b.destination)));
  if(!["audio","video"].includes(b.type))return;
  const player=host.querySelector("audio,video");if(player)timeline(host,b,player);
 }
 /** Attach rate and timestamp controls to a mounted player only. */
 function timeline(host,b,player){
  if(!kit)return;
  const bar=element("div",undefined,"writing-buttons");host.append(bar);
  const speed=kit.action("Gauge","Playback speed",/** Cycle familiar playback rates. */ ()=>{
   const rates=[1,1.25,1.5,2,.75];player.playbackRate=rates[(rates.indexOf(player.playbackRate)+1)%rates.length];
   const value=player.playbackRate+"×";speed.setAttribute("aria-label",tr("Playback speed")+" "+value);
   delete speed.dataset.shortName;
   speed.replaceChildren(kit.icon("Gauge"),document.createTextNode(value));
  });
  /** Keep the playing node mounted when editing its timestamps. */
  function refresh(){
   bar.replaceChildren(speed,kit.action("Clock","Add timestamp",/** Mark this second only once. */ ()=>{
    const time=Math.floor(player.currentTime);if(!Number.isFinite(time)||time<0||time>864000)return;
    const marks=b.marks||[];if(marks.length>=200||marks.includes(time))return;
    b.marks=[...marks,time].sort(/** Sort chronologically. */ (a,b)=>a-b);sync();refresh();
   }));
   for(const sec of b.marks||[]){
    const label=Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0"),seek=kit.action("Clock",label,/** Seek without starting playback. */ ()=>{player.currentTime=sec;});
    delete seek.dataset.shortName;
    seek.append(document.createTextNode(label));bar.append(seek,kit.action("Minus",tr("Remove")+" "+label,/** Remove one timestamp. */ ()=>{
     b.marks=b.marks.filter(/** Keep unrelated markers. */ n=>n!==sec);sync();refresh();
    }));
   }
  }
  refresh();
 }
 /** Duplicate an ordered range without copying ownership-bound side effects. */ function duplicateRows(rows){
  if(rows.some(r=>!canCopyBlock(r.block))){context.notice?.("Recordings, reminders and subpages need individual actions.");return;}
  if(!rows.length)return;
  let last=rows.at(-1);for(const row of rows)last=add(copyBlock(row.block),last);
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
 /** Present moves and conversions for the current batch. */
 async function batchAction(kind){
  const rows=pickedRows();
  if(kind==="move"){
   const value=await (kit?.commands||AppUI.choose)(tr("Move blocks"),[{value:"up",label:tr("Move up")},{value:"down",label:tr("Move down")}]);
   if(value)movePicked(value==="up"?-1:1);else paintBatch();return;
  }
  if(rows.some(r=>!richTypes.has(r.block.type)))return;
  const type=await (kit?.commands||AppUI.choose)(tr("Change block type"),types.filter(([t])=>richTypes.has(t)).map(([t,l])=>({value:t,label:tr(l)})));
  if(!type){paintBatch();return;}
  for(const row of rows){if(!row.isConnected)continue;const b=make(type,"",{runs:structuredClone(row.block.runs||[]),...(row.block.anchor?{anchor:row.block.anchor}:{}),...(row.block.color?{color:row.block.color}:{})}),fresh=render(b);row.replaceWith(fresh);batch.delete(row);batch.add(fresh);}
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
 /** Defer image decoding and preserve explicitly empty decorative alternatives. */
 function renderImage(content,b,row,location=null){
  const image=element("div",undefined,"block-image");applyImagePresentation(image,b);const a=b.asset?context.asset(b.asset):null;
   if(a){const img=element("img");img.draggable=false;img.alt=b.alt??tr("Image");img.decoding="async";img.loading="lazy";img.src="data:"+a.mime+";base64,"+a.data;image.append(img);}else if(b.url){
    const load=button("Load linked image",async()=>{load.disabled=true;try{await remoteImage(b.url,imageTarget(row,b,location));}catch{load.disabled=false;}});
    if(context.remoteImage)image.append(load);else image.append(element("span",tr("Linked image")));
   }else image.append(element("span","Image unavailable"));
  content.append(image);
 }
 /** Expose the same rich-text interface for plain, marked and aligned values. */
 function cellRuns(value){return value?.runs??(Array.isArray(value)?value:value?[{text:value,marks:[]}]:[]);}
 /** Read visible text for search, narration and plain clipboard formats. */
 function cellText(value){return typeof value==="string"?value:cellRuns(value).map(/** Exclude marks and layout. */ r=>r.text).join("");}
 /** Attach layout to the cell itself so moving a row or column carries both axes with it. */
 function cellValue(runs,{align="left",vertical="top"}={}){
  if(align!=="left"||vertical!=="top")return {runs,align,vertical};
  return runs.some(/** Keep links and styled runs intact. */ r=>r.marks.length||r.href)?runs:cellText(runs);
 }
 /** Apply alignment to the native table cell, including when exporting rich HTML. */
 function paintCell(td,value){
  td.style.textAlign=value.align||"left";
  td.style.verticalAlign=value.vertical||"top";
 }
 /** Quote multiline spreadsheet fields without adding quotes to a single copied cell. */
 function tableText(rows){
  if(rows.length===1&&rows[0].length===1)return cellText(rows[0][0]);
  return rows.map(/** Separate rows with line breaks. */ line=>line.map(/** Escape spreadsheet delimiters. */ value=>{
   const text=cellText(value);
   return /["\t\r\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;
  }).join("\t")).join("\n");
 }
 let gridPick=null;
 /** Resolve a cell from DOM indices so edits after row insertion never target stale positions. */
 function cellAt(field){
  const td=field?.closest?.("td,th"),table=td?.closest("table");
  if(!table?.model||!root.contains(table))return null;
  return {table,b:table.model,row:table.closest(".note-block"),i:td.parentElement.rowIndex,j:td.cellIndex,field:td.firstElementChild};
 }
 /** Move the caret in the current table and reveal it above the software keyboard. */
 function focusCell({table,row},i,j,atEnd=false){
  const n=table.rows[i]?.cells[j]?.firstElementChild;
  if(!n)return;
  caretAt(row,n,atEnd?lengthOf(richRuns(n)):0);refreshTools();requestAnimationFrame(revealCaret);
 }
 /** Return the rectangular model slice without including surrounding column or note data. */
 function pickedCells(pick=gridPick){
  return pick.b.rows.slice(pick.top,pick.bottom+1).map(/** Slice the selected columns. */ line=>line.slice(pick.left,pick.right+1));
 }
 /** Remove transient table selection without changing the saved document or undo history. */
 function clearGrid(){
  if(!gridPick)return;
  for(const td of gridPick.table.querySelectorAll(".cell-picked"))td.classList.remove("cell-picked");
  gridPick=null;
 }
 /** Select a logical region around a fixed anchor, also for empty or offscreen cells. */
 function pickGrid(cell,scope="cell"){
  if(!cell?.table.isConnected)return;
  clearGrid();clearBatch();closeMenu();
  const {table,b,row,i,j,field}=cell;
  const vertical=scope==="column"||scope==="table",horizontal=scope==="row"||scope==="table";
  const top=vertical?0:i,bottom=vertical?b.rows.length-1:i,left=horizontal?0:j,right=horizontal?b.rows[0].length-1:j;
  gridPick={table,b,row,i,j,field,scope,top,bottom,left,right};
  selection=null;selectedField=null;selectRow(row);
  caretAt(row,field,0);
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)table.rows[y].cells[x].classList.add("cell-picked");
  refreshTools();
 }
 /** Switch toolbar pages without changing the rectangular selection or its caret. */
 function alignmentPanel(open){
  if(!gridPick)return;
  gridPick.aligning=open;
  const tools=document.getElementById("selection-tools"),keyboard=tools.contains(document.activeElement);
  refreshTools();
  if(keyboard)tools.querySelector(open?"[data-axis]":"[data-align-cells]").focus({preventScroll:true});
  requestAnimationFrame(revealCaret);
 }
 /** Report a shared axis value only when all selected cells agree. */
 function alignmentState(tools,pick){
  let align,vertical;
  for(let y=pick.top;y<=pick.bottom;y++)for(let x=pick.left;x<=pick.right;x++){
   const value=pick.b.rows[y][x],h=value.align||"left",v=value.vertical||"top";
   align=align===undefined||align===h?h:null;
   vertical=vertical===undefined||vertical===v?v:null;
  }
  for(const control of tools.querySelectorAll("[data-axis]")){
   const state=control.dataset.axis==="align"?align:vertical;
   control.setAttribute("aria-pressed",String(control.dataset.value===state));
  }
 }
 /** Change one axis of the selected cells as a single undo step, retaining text, links and the other axis. */
 function alignGrid(axis,value){
  const pick=gridPick;
  if(!pick?.table.isConnected||root.inert)return;
  let changed=false;
  for(let y=pick.top;y<=pick.bottom;y++)for(let x=pick.left;x<=pick.right;x++){
   const line=pick.b.rows[y],old=line[x],layout={align:old.align||"left",vertical:old.vertical||"top"};
   if(layout[axis]===value)continue;
   layout[axis]=value;
   line[x]=cellValue(cellRuns(old),layout);
   paintCell(pick.table.rows[y].cells[x],line[x]);changed=true;
  }
  if(changed){context.history?.breakGroup();sync();refreshTools();requestAnimationFrame(revealCaret);}
 }
 /** Replace selected runs in one history step, keeping the rest of the block live. */
 function changeGrid(transform){
  const pick=gridPick;if(!pick?.table.isConnected)return;
  for(let y=pick.top;y<=pick.bottom;y++)for(let x=pick.left;x<=pick.right;x++){
   const runs=transform(cellRuns(pick.b.rows[y][x]));
   pick.b.rows[y][x]=cellValue(runs,pick.b.rows[y][x]);
   const target=pick.table.rows[y].cells[x].firstElementChild;
   target.replaceChildren();richFill(target,runs);
  }
  sync();refreshTools();
 }
 /** Apply one URL across the selected region without extending it into nearby cells. */
 async function linkGrid(){
  const pick=gridPick,runs=pickedCells().flatMap(/** Read all selected runs. */ line=>line.flatMap(cellRuns));
  const existing=runs.length&&runs.every(/** Detect a uniform destination. */ r=>r.href===runs[0].href)?runs[0].href||"":"";
  const value=kit?await kit.linkSheet(existing,null,context.internal):await AppUI.ask("Web URL (empty removes link)",existing,{inputMode:"url",maxLength:8192});
  if(value===null||gridPick!==pick||!pick.table.isConnected)return;
  const href=safeHref(value.trim());
  if(value.trim()&&!href){context.notice?.(tr("Invalid link URL"));return;}
  changeGrid(/** Apply a URL to each cell. */ group=>group.map(/** Retain existing text and marks. */ r=>({text:r.text,marks:r.marks,...(href?{href}:{})})));
 }
 /** Sanitize through richFill and export interoperable HTML plus tab-separated text. */
 function gridClipboard(){
  const rows=pickedCells(),table=element("table");
  table.dataset.mnmlTable="1";
  for(const line of rows){
   const tr=table.insertRow();
   for(const value of line){
    const td=tr.insertCell();td.style.whiteSpace="pre-wrap";paintCell(td,value);
    // Clipboard readers may strip inline CSS. Carry the same choices as HTML table attributes.
    td.setAttribute("align",td.style.textAlign);td.setAttribute("valign",td.style.verticalAlign);
    richFill(td,cellRuns(value));
    if(td.lastChild?.nodeValue==="\n"&&td.childNodes.length>1)td.lastChild.remove();
   }
  }
  return {text:tableText(rows),html:table.outerHTML};
 }
 /** Use the user-initiated copy event in WebView and plain text if rich clipboard access fails. */
 async function copyGrid(){
  if(!gridPick)return;
  try{
   let copied=false;
   try{copied=document.execCommand("copy");}catch{}
   if(!copied){
    const {html,text}=gridClipboard();
    try{
     await navigator.clipboard.write([new ClipboardItem({"text/html":new Blob([html],{type:"text/html"}),"text/plain":new Blob([text],{type:"text/plain"})})]);
    }catch{await navigator.clipboard.writeText(text);}
   }
   context.notice?.(tr("Copied"));
  }catch{context.notice?.(tr("Clipboard unavailable"));}
 }
 /** Read rectangular HTML tables from inert markup, accepting only known marks and safe links. */
 function clipboardRows(data){
  const html=data.getData("text/html"),text=data.getData("text/plain");
  if(html.length<=1024*1024&&/<table[\s>]/i.test(html)){
   const template=document.createElement("template");template.innerHTML=html;
   const table=template.content.querySelector("table");
   if(table&&!table.querySelector("table,td[colspan],th[colspan],td[rowspan],th[rowspan]")){
    for(const n of table.querySelectorAll("style,script,iframe,object,embed,img,video,audio,link,meta"))n.remove();
    return Array.from(table.rows,/** Read each HTML row. */ line=>Array.from(line.cells,/** Import only supported alignment values and rich runs. */ td=>{
     const h=td.style.textAlign||td.getAttribute("align"),v=td.style.verticalAlign||td.getAttribute("valign");
     return cellValue(richRuns(td,false),{align:["center","right"].includes(h)?h:"left",vertical:["middle","bottom"].includes(v)?v:"top"});
    }));
   }
  }
  if(!text.includes("\t")||text.length>1024*1024)return null;
  const lines=[[""]];let quoted=false;
  for(let i=0;i<text.length;i++){
   const line=lines.at(-1),at=line.length-1,ch=text[i];
   if(quoted){
    if(ch==='"'&&text[i+1]==='"'){line[at]+='"';i++;}
    else if(ch==='"')quoted=false;
    else line[at]+=ch;
   }else if(ch==='"'&&!line[at])quoted=true;
   else if(ch==="\t")line.push("");
   else if(ch==="\n"||ch==="\r"){
    if(ch==="\r"&&text[i+1]==="\n")i++;
    if(i+1<text.length)lines.push([""]);
   }else line[at]+=ch;
   if(lines.length>200||line.length>30)return [];
  }
  return quoted?null:lines;
 }
 /** Paste a grid into an empty paragraph or from the active cell without flattening its marks. */
 function pasteGrid(e,field){
  const row=field?.closest(".note-block"),cell=cellAt(field);
  const loc=!cell&&columnLocation(row,field);
  const target=loc?columnItems(row.block.columns[loc.column])[loc.index]:row?.block;
  if(!cell&&(!allowed("table")||target?.type!=="text"||plain(target)))return false;
  const data=clipboardRows(e.clipboardData);
  if(!data)return false;
  if(!cell&&!/<table[\s>]/i.test(e.clipboardData.getData("text/html"))&&data.length<2)return false;
  e.preventDefault();
  const y=gridPick?.top??cell?.i??0,x=gridPick?.left??cell?.j??0;
  if(!data.length||y+data.length>200||!data[0].length||x+data[0].length>30||data.some(/** Reject ragged rows. */ line=>line.length!==data[0].length||line.some(/** Enforce the per-cell UTF-8 limit. */ v=>new TextEncoder().encode(cellText(v)).length>16384))){
   context.notice?.(tr("Table limit reached"));return true;
  }
  clearGrid();
  if(!cell){
   const sheet={type:"table",rows:data,...(target.color?{color:target.color}:{})};
   if(loc)captureInsertion(row,loc).insert([sheet]);
   else{row.block=sheet;focus(replace(row));}
   return true;
  }
  const rows=cell.b.rows,width=Math.max(rows[0].length,x+data[0].length);
  while(rows.length<y+data.length)rows.push([]);
  for(const line of rows)while(line.length<width)line.push("");
  const rich=/<table[\s>]/i.test(e.clipboardData.getData("text/html"));
  for(const [offset,line] of data.entries()){
   const dest=rows[y+offset];
   for(const [index,value] of line.entries()){
    const current=dest[x+index];
    dest[x+index]=!rich&&current?.runs?cellValue(cellRuns(value),current):value;
   }
  }
  rebuildTable(cell,y,x);return true;
 }
 /** Render a row with an independent rich editor per cell. Keep data coordinates live after splices. */
 function tableLine(row,b,line,header){
  const tr=element("tr");
  for(const value of line){
   const td=element(header?"th":"td");
   paintCell(td,value);
   td.addEventListener("click",/** Tapping blank space in a tall cell should still enter its editor. */ e=>{
    if(e.target!==td||batchMode||wholeSelection||root.inert)return;
    e.stopPropagation();focusCell(cellAt(field),tr.rowIndex,td.cellIndex,true);
   });
   const field=edit(row,cellRuns(value),false,/** Store the value at its live column index. */ runs=>{line[td.cellIndex]=cellValue(runs,line[td.cellIndex]);});
   field.dataset.placeholder="";field.setAttribute("role","textbox");field.setAttribute("aria-multiline","true");
   field.addEventListener("focus",/** Remember the last cell and update its accessible coordinates. */ ()=>{field.closest("table").lastCell=field;field.setAttribute("aria-label",trLabel(tr.rowIndex,td.cellIndex));});
   td.append(field);tr.append(td);
  }
  return tr;
 }
 /** Name a focused cell using its current one-based coordinates. */
 function trLabel(i,j){return tr("Row")+" "+(i+1)+" · "+tr("Column")+" "+(j+1);}
 /** Keep wide sheets scrollable without widening the note or adjacent column. */
 function renderTable(content,row,b){
  const wrap=element("div",undefined,"note-table-scroll"),table=element("table");
  table.model=b;table.style.setProperty("--cell-count",String(b.rows[0].length));
  for(const [i,line] of b.rows.entries())table.append(tableLine(row,b,line,i===0));
  wrap.append(table);content.append(wrap);
 }
 /** Rebuild only this sheet for width changes and paste, leaving nearby media running. */
 function rebuildTable(cell,i,j){
  clearGrid();closeMenu();
  const {table,row,b}=cell;
  table.lastCell=null;table.replaceChildren();table.style.setProperty("--cell-count",String(b.rows[0].length));
  for(const [index,line] of b.rows.entries())table.append(tableLine(row,b,line,index===0));
  sync();focusCell(cell,i,j);
 }
 /** Act only on a fresh deletion at an empty caret, never the edit that removed the last character. */
 function deleteFromEmptyCell(field,event){
  const cell=cellAt(field);
  if(!cell||cell.b.rows.length<2||gridPick||wholeSelection||batchMode||root.inert||
     !selectionIn(field)?.collapsed||cellText(cell.b.rows[cell.i][cell.j])||lengthOf(richRuns(field)))return false;
  event.preventDefault();
  if(!event.repeat)deleteTableRow(cell,event.key==="Delete"||event.inputType==="deleteContentForward"?"forward":"backward");
  return true;
 }
 /** Recheck the exact row after confirmation, update just this table and keep editing the same column. */
 async function deleteTableRow(cell,direction="menu"){
  const {table,b,row,i,j,field}=cell,line=b.rows[i];
  if(b.rows.length<2||!line||table.deletingRow||!table.isConnected)return;
  clearGrid();closeMenu();
  if(direction==="menu"||line.some(/** Adjacent text and formatted links need explicit approval. */ value=>cellText(value).length>0)){
   const snapshot=JSON.stringify(line);
   table.deletingRow=true;
   let accepted;
   try{accepted=await AppUI.ask(tr("Delete row")+" "+(i+1)+"?",null,{confirmLabel:"Delete row"});}
   finally{table.deletingRow=false;}
   if(row.parentElement!==root||root.inert||!table.isConnected||table.model!==b||
      b.rows[i]!==line||cellAt(field)?.i!==i||JSON.stringify(line)!==snapshot||b.rows.length<2)return;
   if(!accepted){focusCell(cell,i,j);return;}
  }
  context.history?.breakGroup();
  b.rows.splice(i,1);
  table.rows[i].remove();
  if(i===0)table.rows[0].replaceWith(tableLine(row,b,b.rows[0],true));
  const previous=direction==="backward"&&i>0||i===b.rows.length;
  sync();focusCell(cell,previous?i-1:i,j,previous);
 }
 /** Clear a selected rectangle first. A second press in a single cell uses normal caret deletion. */
 function erasePickedCells(){
  const pick=gridPick;
  changeGrid(/** Remove content and formatting inside the selected cells. */ ()=>[]);
  if(pick.scope==="cell"){clearGrid();focusCell(pick,pick.i,pick.j);}
 }
 /** Insert one blank row below the current row without recreating existing editable fields. */
 function newTableRow(cell){
  const {b,table,row,i,j}=cell;
  if(b.rows.length>=200){context.notice?.(tr("Table limit reached"));return;}
  clearGrid();closeMenu();
  const line=Array(b.rows[0].length).fill("");
  b.rows.splice(i+1,0,line);
  table.rows[i].after(tableLine(row,b,line,false));
  sync();focusCell(cell,i+1,j);
 }
 /** Insert a literal newline at the caret, retaining links on both sides. */
 function cellBreak(cell){
  const {field,row}=cell,range=selectionIn(field),runs=richRuns(field);
  const a=range?offsetIn(field,range.startContainer,range.startOffset):lengthOf(runs);
  const z=range?offsetIn(field,range.endContainer,range.endOffset):a;
  const left=sliceRuns(runs,0,a);
  field.replaceChildren();richFill(field,[...left,{text:"\n",marks:[]},...sliceRuns(runs,z)]);
  field.dispatchEvent(new Event("input",{bubbles:true}));caretAt(row,field,a+1);requestAnimationFrame(revealCaret);
 }
 /** Use Tab to traverse cells and leave the sheet naturally from its last cell. */
 function tabCell(cell,back){
  const {b,row,i,j}=cell,width=b.rows[0].length,k=i*width+j+(back?-1:1);
  if(k<0){
   const loc=columnLocation(row,cell.field);
   if(loc?.index)focusColumn(row,loc.column,loc.index-1);
   else if(row.previousElementSibling)focusBoundary(row.previousElementSibling,true);
   else document.getElementById("title")?.focus();
   return;
  }
  if(k>=width*b.rows.length){writeAfter(row,columnLocation(row,cell.field));return;}
  focusCell(cell,Math.floor(k/width),k%width,back);
 }
 /** Start typing beside a nested item or below a complete layout, reusing an existing paragraph. */
 function writeAfter(row,loc=null){
  if(root.inert||row?.parentElement!==root)return;
  clearGrid();closeMenu();clearBatch();selection=null;selectedField=null;
  if(loc&&row.block.columns){
   const list=columnItems(row.block.columns[loc.column]).slice(),at=loc.index+1;
   if(list[at]?.type==="text"&&!plain(list[at])){focusColumn(row,loc.column,at);return;}
   if(list.length>=200){context.notice?.(tr("Column block limit reached"));return;}
   list.splice(at,0,make());row.block.columns[loc.column]=list;
   focusColumn(replace(row),loc.column,at);return;
  }
  let next=row.nextElementSibling;
  if(next?.block.type!=="text"||plain(next.block)){
   if(root.children.length>=5000){context.notice?.(tr("Note block limit reached"));return;}
   next=add(make(),row);sync();
  }
  focus(next);
 }
 /** Split a column paragraph at its selection without moving the caret to a different track. */
 function splitColumn(row,n,range){
  const loc=columnLocation(row,n);if(!loc)return;
  const list=columnItems(row.block.columns[loc.column]).slice(),item=list[loc.index];
  const runs=richRuns(n),left=sliceRuns(runs,0,offsetIn(n,range.startContainer,range.startOffset)),right=sliceRuns(runs,offsetIn(n,range.endContainer,range.endOffset));
  let at=loc.index;
  if(listTypes.has(item.type)&&!left.length&&!right.length)list[at]=make();
  else{
   if(list.length>=200){context.notice?.(tr("Column block limit reached"));return;}
   item.runs=left;
   list.splice(++at,0,make(listTypes.has(item.type)?item.type:"text","",{runs:right}));
  }
  row.block.columns[loc.column]=list;focusColumn(replace(row),loc.column,at);
 }
 /** Merge adjacent paragraphs in one column, keeping media and other columns intact. */
 function joinColumn(row,n,current){
  const loc=columnLocation(row,n);
  if(!loc?.index)return false;
  const list=row.block.columns[loc.column],previous=list[loc.index-1];
  if(!richTypes.has(previous.type)&&current.length)return false;
  const offset=lengthOf(previous.runs||[]);
  if(current.length)previous.runs.push(...current);
  list.splice(loc.index,1);
  const fresh=replace(row);focusColumn(fresh,loc.column,loc.index-1);
  if(richTypes.has(previous.type))caretAt(fresh,document.activeElement,offset);
  return true;
 }
 /** Render each column as an ordered stack. One-level nesting keeps caret ownership unambiguous. */
 function renderColumn(row,b,column,i){
  const stack=element("div",undefined,"note-column-stack");
  stack.setAttribute("role","group");stack.setAttribute("aria-label",tr("Column")+" "+(i+1));
  let ordinal=0;
  for(const [j,item] of columnItems(column).entries()){
   let n;
   if(item.type!=="number")ordinal=0;else if(item.start)ordinal=item.start-1;
   if(richTypes.has(item.type)||item.type==="code"){
    const code=item.type==="code",field=edit(row,code?item.text:item.runs,code,/** Update either nested content or a legacy track. */ value=>{
     if(code)item.text=value;else if(isNested(column))item.runs=value;else b.columns[i]=b.type==="columns"?value:[{type:"text",runs:value}];
    });
    field.classList.add("note-column");field.setAttribute("aria-label",tr("Column")+" "+(i+1));field.setAttribute("role","textbox");field.setAttribute("aria-multiline","true");
    n=field;
    if(listTypes.has(item.type)){
     n=element("div",undefined,"column-list");
     if(item.type==="task"){
      const check=element("input");check.type="checkbox";check.checked=!!item.checked;check.setAttribute("aria-label",tr("Checklist"));
      check.onchange=/** Commit the nested checkbox as a single edit. */ ()=>{item.checked=check.checked;sync();};n.append(check);
     }else n.append(element("span",item.type==="bullet"?"•":(++ordinal)+".","block-marker"));
     n.append(field);
    }
   }else{
    n=element("div",undefined,"note-column-media");n.tabIndex=0;
    n.setAttribute("aria-label",tr(types.find(/** Resolve a column item label. */ ([key])=>key===item.type)?.[1]||"Link note")+" · "+tr("Column")+" "+(i+1));
    if(objects.has(item.type))kit.render(n,item,context,flow(row,item,{column:i,index:j}));
    else if(item.type==="video")NotesMedia.render(n,item.url,item.label||"",false,/** Bind controls after user activation. */ player=>timeline(n,item,player));
    else if(["task_link","project_link"].includes(item.type)&&typeof Planner!=="undefined")Planner.mount(n,item.target_id,{kind:item.type==="task_link"?"task":"project",compact:true,active:/** Avoid activating detached cards. */ ()=>n.isConnected&&savedPlannerRows.has(row)});
    else if(item.type==="image")renderImage(n,item,row,{column:i,index:j});
    else if(item.type==="photos")renderPhotos(n,item);
    else if(item.type==="divider")n.append(element("hr"));
    else if(item.type==="web")NotesMedia.renderLink(n,item.url,item.label||"");
    else if(item.type==="link"){
     const a=element("a",item.text||tr("Untitled page"),"block-page");
     a.href="/planner/edit/?id="+encodeURIComponent(item.id);a.prepend(AppIcons.svg("file-lines"));n.append(a);
    }else if(item.type==="table")renderTable(n,row,item);
   }
   if(kit&&!richTypes.has(item.type)&&item.type!=="code")presentation(n,row,item,{column:i,index:j});
   if(item.anchor)n.dataset.anchor=item.anchor;
   n.dataset.columnIndex=String(i);n.dataset.columnItem=String(j);n.dataset.columnType=item.type;
   stack.append(n);
  }
  return stack;
 }
 /** Wrap an existing block, preserving its original data and opening the adjacent writing lane. */
 function beside(row){
  closeMenu();
  if(row.parentElement!==root||!nestedTypes.has(row.block.type))return;
  const fresh=render({type:"columns",columns:[[row.block],[]]});
  row.replaceWith(fresh);sync();focusColumn(fresh,1,0);
 }
 /** Move an item between tracks or back into the main flow without cloning attachments. */
 function moveItem(row,loc,to){
  closeMenu();const b=row.block;
  if(row.parentElement!==root||!b.columns)return;
  const source=columnItems(b.columns[loc.column]).slice(),item=source[loc.index];
  if(!item)return;
  if(to<0&&root.children.length>=5000){context.notice?.(tr("Note block limit reached"));return;}
  if(to>=0){
   const dest=columnEmpty(b.columns[to])?[]:columnItems(b.columns[to]).slice();
   if(dest.length>=200){context.notice?.(tr("Column block limit reached"));return;}
   b.columns[to]=[...dest,item];
  }
  source.splice(loc.index,1);b.columns[loc.column]=source.length||b.type==="columns"?source:[make()];
  if(to>=0){focusColumn(replace(row),to,b.columns[to].length-1);return;}
  const fresh=render(b);row.replaceWith(fresh);
  const moved=add(item,fresh);sync();focus(moved);
 }
 const dropClasses=["block-drop-before","block-drop-after","block-drop-left","block-drop-right","block-drop-inside"];
 /** Use the same geometry for touch previews, mouse previews, and drop commits. */
 function dropZone(source,target,x,y){
  const rect=target.getBoundingClientRect(),rx=(x-rect.left)/rect.width,ry=(y-rect.top)/rect.height;
  if(kit&&allowed("columns")&&nestedTypes.has(source.block.type)&&ry>.18&&ry<.82&&rx>=0&&rx<=1){
   if(nestedTypes.has(target.block.type)&&(rx<.2||rx>.8))return rx<.2?"left":"right";
   if(target.block.columns?.length===1&&target.block.columns[0].length<200&&rx>.25&&rx<.75)return "inside";
  }
  return ry>.5?"after":"before";
 }
 /** Join compatible neighbors or move a block into a disclosure without serializing placeholders. */
 function dropInto(source,target,zone){
  if(!["left","right","inside"].includes(zone))return false;
  const src=source.block,dst=target.block;
  let next;
  if(zone==="inside"){
   dst.columns[0]=[...(columnEmpty(dst.columns[0])?[]:columnItems(dst.columns[0])),src];next=render(dst);next.openToggle(true);
  }else next=render({type:"columns",columns:zone==="left"?[[src],[dst]]:[[dst],[src]]});
  source.remove();target.replaceWith(next);selectRow(next);sync();refreshTools();return true;
 }
 /** Resolve a delayed command against its exact owning slot, including nested objects. */
 function flow(row,b,loc=null){
  const valid=/** A dialog cannot overwrite a replaced object. */ ()=>row.parentElement===root&&(loc?row.block.columns?.[loc.column]?.[loc.index]:row.block)===b;
  const insert=/** Commit a generated sibling in one undo step. */ item=>{if(valid())captureInsertion(row,loc).insert([item]);};
  return {root,insert,reveal,
   replace:/** Preserve occurrence identity across presentation changes. */ next=>{
    if(!valid())return;
    if(b.anchor)next.anchor=b.anchor;if(b.color)next.color=b.color;
    if(loc)row.block.columns[loc.column][loc.index]=next;else row.block=next;
    const fresh=replace(row);if(loc)focusColumn(fresh,loc.column,loc.index);else focus(fresh);
   },
   remind:/** Offer a separate reminder occurrence. */ (title,start)=>ReminderEditor.open({type:"reminder",id:crypto.randomUUID(),title,description:"",due:Math.floor(Date.parse(start)/1000),repeat:"once",enabled:true},insert)
  };
 }
 /** Reveal hidden content without starting playback, navigation or editing. */
 function reveal(node){
  const row=node.closest(".note-block");row?.openToggle?.(true);
  node.scrollIntoView({block:"center",inline:"center",behavior:"instant"});
  selectRow(row);refreshTools();
 }
 /** Match by stored identity, independent of title or document order. */
 function revealAnchor(id){
  if(!id)return;
  for(const node of root.querySelectorAll("[data-anchor]"))if(node.dataset.anchor===id){reveal(node);return;}
  context.notice?.(tr("Record unavailable"));
 }
 /** Build a single focusable editor row without copying binary assets into the note model. */
 function render(b){
  const row=element("div",undefined,"note-block");row.block=b;row.dataset.type=b.type;if(b.anchor)row.dataset.anchor=b.anchor;if(colors.some(([c])=>c&&c===b.color))row.dataset.blockColor=b.color;
  if(b.columns&&b.type!=="columns"&&!b.columns[0].length)b.columns[0]=[make()];
  if(b.columns)row.addEventListener("focusin",/** Track the column reached using the keyboard as well as touch. */ e=>{
   const loc=columnLocation(row,e.target);if(loc)row.columnLocation=loc;
  });
  row.addEventListener("pointerdown",/** Remember the precise photo and track targeted by block actions. */ e=>{if(!batchMode){if(e.target.matches(".block-image img"))row.photoTarget=e.target;const loc=columnLocation(row,e.target);if(loc)row.columnLocation=loc;if(wholeSelection)clearBatch();selectRow(row);}});
  row.addEventListener("pointerdown",e=>{if(batchMode)e.preventDefault();},true);
  if(listTypes.has(b.type))row.style.setProperty("--list-indent",String(b.indent||0));
  row.addEventListener("click",e=>{if(!batchMode||e.target.closest(".block-menu"))return;e.preventDefault();e.stopImmediatePropagation();if(batch.has(row))batch.delete(row);else batch.add(row);if(!batch.size)clearBatch();else paintBatch();},true);
  // Non-text blocks are focusable without adding a control to the canvas.
  row.tabIndex=-1;
  row.addEventListener("keydown",/** Return exits focused media and other non-editable blocks. */ e=>{
   if((e.target===row||e.target.matches(".note-column-media"))&&e.key==="Enter"&&!e.isComposing){
    e.preventDefault();writeAfter(row,e.ctrlKey||e.metaKey?null:columnLocation(row,e.target));return;
   }
   if(e.target===row&&(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10")){e.preventDefault();blockActions(row);}});
  row.addEventListener("focusin",e=>{const loc=columnLocation(row,e.target);if(loc)row.columnLocation=loc;if(e.target===row){selection=null;selectedField=null;getSelection()?.removeAllRanges();requestAnimationFrame(()=>{if(document.activeElement===row){getSelection()?.removeAllRanges();clearSelection();}});}selectRow(row);refreshTools();});
  row.addEventListener("click",e=>{if(!batchMode&&!wholeSelection&&!e.target.closest(".block-menu,[contenteditable],button,a,input,select,textarea,audio,video")){(e.target.closest(".note-column-media")||row).focus({preventScroll:true});selectRow(row);refreshTools();}});
  const content=element("div",undefined,"block-content");row.append(content);
  if(context.desktop){
   const actions=element("span",undefined,"desktop-block-actions");
   const plus=button("",()=>{selectRow(row);openInsertPicker(row);},"Insert below");
   const grip=button("",()=>{selectRow(row);blockActions(row);},"Block actions");
   AppIcons.set(plus,"plus","Insert below");AppIcons.set(grip,"grip-vertical","Block actions");
   for(const n of [plus,grip]){n.type="button";n.addEventListener("mousedown",e=>e.preventDefault());}
   const clearDrag=/** Remove the current pointer marker after drop or cancellation. */ ()=>{context.dragRow=null;context.dropTarget?.classList.remove(...dropClasses);context.dropTarget=null;row.classList.remove("block-dragging");};
   grip.draggable=true;grip.addEventListener("dragstart",e=>{if(root.inert){e.preventDefault();return;}context.dragRow=row;e.dataTransfer.setData("text/plain","");e.dataTransfer.effectAllowed="move";row.classList.add("block-dragging");});
   grip.addEventListener("dragend",clearDrag);
   row.addEventListener("dragover",/** Preview the exact desktop destination. */ e=>{
    if(!context.dragRow)return;e.preventDefault();context.dropTarget?.classList.remove(...dropClasses);if(context.dragRow===row)return;
    e.dataTransfer.dropEffect="move";context.dropTarget=row;row.classList.add("block-drop-"+dropZone(context.dragRow,row,e.clientX,e.clientY));
   });
   row.addEventListener("drop",/** Apply one stable destination for desktop drag. */ e=>{
    const source=context.dragRow;if(!source||source===row||source.parentElement!==root)return;e.preventDefault();
    const zone=dropZone(source,row,e.clientX,e.clientY);clearDrag();source.classList.remove("block-dragging");
    if(dropInto(source,row,zone))return;
    root.insertBefore(source,zone==="after"?row.nextElementSibling:row);selectRow(source);sync();
   });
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
   const layout=element("div",undefined,"note-columns");layout.dataset.count=String(b.columns.length);if(b.ratio)layout.dataset.ratio=b.ratio;
   for(const [i,column] of b.columns.entries())layout.append(renderColumn(row,b,column,i));
   content.append(layout);
  }
  else if(b.type==="table")renderTable(content,row,b);
  else if(b.type==="callout"){
   const head=element("div",undefined,"toggle-heading"),body=renderColumn(row,b,b.columns[0],0);
   content.dataset.tone=b.tone;
   const tones={info:"Info",tip:"Lightbulb",warning:"TriangleAlert",decision:"Check"};
   head.append(kit.action(tones[b.tone],"Tone",/** Cycle semantic emphasis without changing children. */ ()=>{
    const keys=Object.keys(tones);b.tone=keys[(keys.indexOf(b.tone)+1)%keys.length];replace(row);
   }),edit(row,b.runs));
   row.openToggle=/** Callouts always show their contents. */ ()=>{};
   content.append(head,body);
  }
  else if(objects.has(b.type))kit.render(content,b,context,flow(row,b));
  else if(b.type==="toggle"){
   const box=element("div",undefined,"toggle-block"),head=element("div",undefined,"toggle-heading");
   const title=edit(row,b.runs),body=b.columns?renderColumn(row,b,b.columns[0],0):edit(row,b.content||"",true,x=>b.content=x);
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
  else if(b.type==="photos"){renderPhotos(content,b);}
  else if(b.type==="image"){renderImage(content,b,row);}
  else if(b.type==="web")NotesMedia.renderLink(content,b.url,b.label||"");
  else if(b.type==="video")NotesMedia.render(content,b.url,b.label||"",false,/** Bind controls after user activation. */ player=>timeline(content,b,player));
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
  if(kit){
   presentation(content,row,b);
   if(!richTypes.has(b.type)){
    const gap=element("div",undefined,"writing-gap");gap.setAttribute("aria-hidden","true");
    gap.onclick=/** A tap on the trailing gap always starts writing outside the object. */ e=>{e.stopPropagation();writeAfter(row);};row.append(gap);
   }
  }
  if(!row.querySelector("[contenteditable]"))row.tabIndex=0;
  return row;
 }
 function replace(row){const n=render(row.block);releaseAudio(row);row.replaceWith(n);selectRow(n);sync();return n;}
 function add(b,after=null){const row=render(b);if(after?.parentElement===root)root.insertBefore(row,after.nextElementSibling);else root.append(row);return row;}
 /** Reset transient navigation and detach old media before restoring a note or history snapshot. */
 function load(data){if(!root)return;clearGrid();contents?.reset();root.parentElement?.querySelector(".photo-editor[open],.note-photo-zoom[open]")?.close();clearBatch();clearSelection();closeMenu();releaseAudio(root);root.replaceChildren();active=null;(data.length?structuredClone(data):[make()]).forEach(b=>add(b));renumber();refreshTools();kit?.update(root);}
 function insertMedia(b){captureInsertion().insert([b]);}
 // The browser's word-selection handles remain usable; our own toolbar
 // stays in the visible area above the IME and preserves the exact range.
 let nativeBodySelection=false;
 function reportBodySelection(value){
  if(nativeBodySelection===value)return;
  nativeBodySelection=value;window.PeaNative?.notesBodySelection?.(value);
 }
 function clearSelection(){selection=null;selectedField=null;reportBodySelection(false);refreshTools();}
 /** Insert the paste immediately and offer optional conversions until the next edit. */
 function pasteDestination(field,range,text,href){
  const row=field.closest(".note-block"),at=offsetIn(field,range.startContainer,range.startOffset);
  const runs=richRuns(field),left=sliceRuns(runs,0,at),right=sliceRuns(runs,at);
  const bar=element("div",undefined,"writing-buttons writing-paste");
  /** Keep original surrounding runs, including their links. */
  function apply(middle){
   field.replaceChildren();richFill(field,[...left,...middle,...right]);
   field.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(field,at+lengthOf(middle),at+lengthOf(middle));
  }
  apply([{text,marks:[]}]);
  const signal=new AbortController();
  /** Release provisional choices without modifying the inserted characters. */
  function clear(){bar.remove();signal.abort();}
  field.addEventListener("input",clear,{once:true,signal:signal.signal});
  field.addEventListener("focusout",/** Allow keyboard focus to move to a conversion. */ e=>{if(!bar.contains(e.relatedTarget))clear();},{signal:signal.signal});
  bar.onfocusout=/** Remove stale options after keyboard navigation. */ e=>{if(!bar.contains(e.relatedTarget))clear();};
  bar.onpointerdown=/** Keep the caret and keyboard in place. */ e=>e.preventDefault();
  bar.append(kit.action("Link","Inline link",/** Mark only the pasted text. */ ()=>{clear();apply([{text,marks:[],href}]);}));
  if(!cellAt(field)&&!field.classList.contains("writing-caption")&&!left.length&&!right.length){
   const loc=columnLocation(row,field),block=loc?row.block.columns[loc.column][loc.index]:row.block;
   if(block?.type==="text"){
    const convert=/** Reuse the now-empty paragraph as a single object. */ type=>{clear();flow(row,block,loc).replace({type,url:href,label:""});};
    if(context.remoteImage&&/^https?:/.test(href))bar.append(kit.action("Image","Image",/** Import only after explicit selection, retaining the pasted URL on failure. */ async()=>{
     const slot=imageTarget(row,block,loc);clear();await remoteImage(href,slot);
    }));
    bar.append(kit.action("Bookmark","Bookmark card",/** Convert in place. */ ()=>convert("web")));
    if(allowed("video")&&["video","youtube"].includes(NotesMedia.classify(href)?.kind))bar.append(kit.action("Video","Media preview",/** Keep player idle until requested. */ ()=>convert("video")));
   }
  }
  bar.append(kit.action("X","Close",clear));row.append(bar);
 }
 /** Choose the writing, range or spreadsheet controls for the live selection. */
 function refreshTools(){
  const tools=document.getElementById("selection-tools");if(!tools||!root)return;
  const focused=document.activeElement,field=focused?.closest?.("[contenteditable]");
  if(focused?.matches(".note-block,.note-column-media")){selection=null;selectedField=null;}
  const row=field&&root.contains(field)?field.closest(".note-block"):active?.parentElement===root&&(focused?.closest?.(".note-block,#selection-tools")||selection)?active:null;
  if(gridPick&&!gridPick.table.isConnected)clearGrid();
  const selecting=!!(!gridPick&&selection&&selectedField?.isConnected);
  const cell=cellAt(field);
  const after=row&&(!richTypes.has(row.block.type)||field?.classList.contains("writing-caption"));
  tools.toggleAttribute("data-in-table",!!cell);
  tools.toggleAttribute("data-can-exit",!!after);
  reportBodySelection(root.isConnected&&!document.hidden&&!document.querySelector("dialog[open]")&&(selecting||wholeSelection||batchMode));

  tools.dataset.mode=gridPick?.aligning?"alignment":gridPick?"cells":wholeSelection?"document":batchMode?"blocks":selecting?"selection":"editing";
  document.body.classList.toggle("notes-writing",!!field&&root.contains(field)||document.activeElement?.id==="title");
  tools.hidden=!(gridPick||row||selecting||wholeSelection||batchMode)||!menu?.hidden||!!document.querySelector("dialog[open]");
  tools.setAttribute("aria-label",tr(gridPick?.aligning?"Align cells":selecting?"Selection actions":"Writing actions"));
  const count=tools.querySelector(".notes-selected-count");if(count){count.hidden=!(wholeSelection||batchMode);count.textContent=pickedRows().length+" "+tr("selected");}
  for(const b of tools.querySelectorAll("[data-tools-mode]")){
   const m=b.dataset.toolsMode,now=tools.dataset.mode;b.hidden=!(now==="alignment"?m==="alignment":now==="cells"?(m==="cells"||["bold","italic"].includes(b.dataset.command)||b.hasAttribute("data-inline-link")||b.hasAttribute("data-clear-format")):now==="editing"&&((m==="after"&&after)||(m==="cell"&&cell))||m==="both"||m===now||m==="row"&&["editing","selection"].includes(now)||m==="text"&&["selection","document"].includes(now)||m==="batch"&&["document","blocks"].includes(now));
  }
  if(selecting&&document.body.dataset.dictationState&&document.body.dataset.dictationState!=="idle"){
   const mic=tools.querySelector("[data-dictate-control]"),more=tools.querySelector("[data-selection-more]");if(mic)mic.hidden=false;if(more)more.hidden=true;
  }
  if(gridPick?.aligning)alignmentState(tools,gridPick);
  if(gridPick)for(const button of tools.querySelectorAll("[data-scope]"))button.setAttribute("aria-pressed",String(button.dataset.scope===gridPick.scope));
  const target=selecting?selectedField:field;
  const clear=tools.querySelector("[data-clear-format]");if(clear)clear.disabled=target?.contentEditable==="plaintext-only";
  const convert=tools.querySelector("[data-convert-selection]");if(convert)convert.disabled=!row||!(richTypes.has(row.block.type)||row.block.type==="code");

  const link=tools.querySelector("[data-inline-link]");if(link)link.disabled=target?.contentEditable==="plaintext-only";
  if(batchMode||wholeSelection)for(const b of tools.querySelectorAll("[data-wrap]"))b.disabled=!canWrap(pickedRows());
  if(batchMode||wholeSelection)for(const b of tools.querySelectorAll("[data-transfer]"))b.disabled=pickedRows().some(/** Only independent content can cross notes. */ r=>!canCopyBlock(r.block));
  const duplicate=tools.querySelector('[aria-label="'+tr("Duplicate blocks")+'"]');if(duplicate)duplicate.disabled=pickedRows().some(r=>!canCopyBlock(r.block));
  const erase=tools.querySelectorAll('[data-tools-mode=blocks],[data-tools-mode=document]');
  for(const b of erase){if(b.hasAttribute("data-batch-delete"))b.disabled=pickedRows().some(r=>r.block.type==="audio");if(b.hasAttribute("data-batch-convert"))b.disabled=pickedRows().some(r=>!richTypes.has(r.block.type));}
  const historyState=context.history?.state()||{};for(const b of tools.querySelectorAll("[data-history]"))b.disabled=!historyState[b.dataset.history];
  const runs=wholeSelection?searchableFields().filter(/** Exclude plain code fields. */ f=>f.rich).flatMap(/** Read each rich field. */ f=>f.read()):gridPick?pickedCells().flatMap(/** Gather marked runs in the rectangle. */ line=>line.flatMap(cellRuns)):selecting&&target?.contentEditable!=="plaintext-only"?sliceRuns(richRuns(target),offsetIn(target,selection.startContainer,selection.startOffset),offsetIn(target,selection.endContainer,selection.endOffset)):[];
  for(const b of tools.querySelectorAll("[data-command]:not([data-command=''])")){
   b.disabled=!wholeSelection&&target?.contentEditable==="plaintext-only";
   const mark=formatMarks[b.dataset.command],marked=runs.filter(r=>r.marks.includes(mark)).length;
   b.setAttribute("aria-pressed",marked===0?"false":marked===runs.length?"true":"mixed");
  }
  if(!tools.hidden)positionTools();
  document.body.classList.toggle("notes-accessory-visible",!tools.hidden);
  document.body.classList.toggle("notes-selection-visible",!tools.hidden&&(!!gridPick||selecting&&!wholeSelection&&!batchMode));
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
 /** Apply marks to a range, a rectangular table selection or every rich field. */
 function formatSelection(command){
  if(gridPick){
   const mark=formatMarks[command];if(!mark)return;
   const remove=pickedCells().flatMap(/** Collect the selected marks. */ line=>line.flatMap(cellRuns)).every(/** Check if all characters have the requested mark. */ r=>r.marks.includes(mark));
   changeGrid(/** Update one selected cell. */ runs=>runs.map(/** Toggle the mark without changing links. */ r=>({...r,marks:remove?r.marks.filter(/** Remove only the requested mark. */ m=>m!==mark):[...new Set([...r.marks,mark])].sort()})));return;
  }
  if(wholeSelection){
   const mark=formatMarks[command];if(!mark)return;
   const groups=searchableFields().filter(/** Include only rich editors. */ f=>f.rich);
   const remove=groups.every(/** Check each field for uniform style. */ f=>f.read().every(/** Check this run for the requested mark. */ r=>r.marks.includes(mark)));
   for(const f of groups){
    const runs=f.read();
    for(const run of runs)run.marks=remove?run.marks.filter(m=>m!==mark):[...new Set([...run.marks,mark])].sort();
    f.write(runs);f.node.replaceChildren();richFill(f.node,runs);
   }sync();paintBatch();return;
  }
  if(!restoreSelection())return;
  const n=selectedField,range=selectionIn(n);if(!range||range.collapsed||n.contentEditable==="plaintext-only")return;
  const runs=richRuns(n),a=offsetIn(n,range.startContainer,range.startOffset),b=offsetIn(n,range.endContainer,range.endOffset);
  const mark=formatMarks[command];if(!mark||a===b)return;
  const middle=sliceRuns(runs,a,b),remove=middle.every(/** Detect uniform formatting in the selected span. */ r=>r.marks.includes(mark));
  for(const r of middle)r.marks=remove?r.marks.filter(/** Retain other active marks. */ m=>m!==mark):[...new Set([...r.marks,mark])].sort();
  n.replaceChildren();richFill(n,[...sliceRuns(runs,0,a),...middle,...sliceRuns(runs,b)]);
  n.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(n,a,b);
 }
 /** Bind cumulative local speech to one field and one history group. Never overwrite later manual edits. */
 function startDictation(field,range,after){
  if(!context.dictate||root.inert||wholeSelection||batchMode||gridPick)return;
  let row=field?.closest(".note-block")||after;
  if(!row||row.parentElement!==root)return;
  let block=row.block;
  const source=field?richRuns(field):[];
  let expected=JSON.stringify(source);
  const a=range?offsetIn(field,range.startContainer,range.startOffset):lengthOf(source);
  const z=range?offsetIn(field,range.endContainer,range.endOffset):a;
  const left=sliceRuns(source,0,a),right=sliceRuns(source,z);
  const before=left.at(-1),next=right[0],group="dictation:"+crypto.randomUUID();
  const middle=sliceRuns(source,a,z);
  const marks=middle.length?middle[0].marks.filter(/** Keep marks shared by the replaced text. */ mark=>middle.every(/** Check every selected run. */ r=>r.marks.includes(mark))):before?.marks.filter(/** Keep only styles spanning the insertion point. */ mark=>!next||next.marks.includes(mark))||[];
  const href=middle.length?middle[0].href&&middle.every(/** Retain a uniform selected link. */ r=>r.href===middle[0].href)?middle[0].href:null:before?.href&&before.href===next?.href?before.href:null;
  let first=true;
  closeMenu();
  context.dictate(/** Replace only the speech-owned span, preserving all other runs and cell coordinates. */ text=>{
   if(root.inert||row.parentElement!==root||row.block!==block||
      field&&(!row.contains(field)||JSON.stringify(richRuns(field))!==expected))return "Insertion target changed";
   if(!text)return true;
   const lead=before&&/[\p{L}\p{N}.,!?:;]$/u.test(before.text)&&/^[\p{L}\p{N}]/u.test(text)?" ":"";
   const tail=next&&/^[\p{L}\p{N}]/u.test(next.text)&&/[\p{L}\p{N}.,!?:;]$/u.test(text)?" ":"";
   const added=lead+text+tail;
   const limit=field&&cellAt(field)?16384:512*1024;
   if(new TextEncoder().encode(cellText(left)+added+cellText(right)).length>limit)return "Text too long for this field";
   if(first){context.history?.breakGroup();clearSelection();first=false;}
   if(!field){
    if(root.children.length>=5000)return "Note block limit reached";
    row=add(make("text",added),row);block=row.block;field=editableAt(row);
    caretAt(row,field,added.length);renumber();sync(group);kit?.update(root);
   }else{
    field.replaceChildren();richFill(field,[...left,{text:added,marks,...(href?{href}:{})},...right]);
    caretAt(row,field,a+added.length);
    const event=new Event("input",{bubbles:true});event.dictationGroup=group;field.dispatchEvent(event);
   }
   expected=JSON.stringify(richRuns(field));refreshTools();requestAnimationFrame(revealCaret);
   return true;
  });
 }
 /** Install one adaptive accessory for ordinary edits, table scopes and block selection. */
 function setupSelection(){
  const tools=document.getElementById("selection-tools");
  if(!tools)return;
  tools.replaceChildren();
  /** Add a labeled writing command for its toolbar mode and preserve the caret on press. */
  const action=(icon,label,fn,mode="both",command="")=>{
   const b=button(label,fn);AppIcons.set(b,icon,label);b.dataset.command=command;b.dataset.toolsMode=mode;
   b.onpointerdown=e=>e.preventDefault();tools.append(b);
   const descriptions={Dictate:"Speak to insert text on this device. No audio is saved.",Undo:"Undo the last document edit.",Redo:"Redo an undone document edit.","Insert below":"Insert a new block below the active block.","Change block type":"Choose a different type for this block.","Column layout":"Choose one, two or three columns without losing content.","Inline link":"Set or remove the web link on the selected text.","More selection actions":"Open the remaining actions for the current text selection.",Bold:"Toggle bold on the selected text.",Italic:"Toggle italic on the selected text.",Strikethrough:"Toggle strikethrough on the selected text.","Block background":"Choose a background color for this block.","Block actions":"Open actions for the active block.","Delete block":"Delete the active block after confirmation.","Find and replace":"Find text in this note and optionally replace it."};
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
  const stopDrag=/** Commit the previewed slot only on deliberate release. */ commit=>{
   if(!touchDrag)return;
   const d=touchDrag,row=d.row;touchDrag=null;cancelTouchDrag=null;clearTimeout(d.timer);cancelAnimationFrame(d.frame);
   if(d.started){
    row.classList.remove("block-dragging");d.target?.classList.remove(...dropClasses);
    if(commit&&row.parentElement===root&&d.target?.parentElement===root&&!dropInto(row,d.target,d.zone)){const pos=cursor(),field=pos?.index===[...root.children].indexOf(row)?pos:null;root.insertBefore(row,d.zone==="after"?d.target.nextElementSibling:d.target);sync();if(field)restoreCursor({...field,index:[...root.children].indexOf(row)});else{selectRow(row);row.focus({preventScroll:true});}haptic();}
    ignoreClick=true;setTimeout(()=>{ignoreClick=false;},500);
   }
   if(handle.hasPointerCapture(d.id))handle.releasePointerCapture(d.id);
  };
  handle.addEventListener("pointerdown",/** Capture a single drag pointer until release or cancellation. */ e=>{
   if(!e.isPrimary||e.button!==0||batchMode||wholeSelection||selection)return;
   const row=current();if(row?.parentElement!==root)return;
   const d={row,id:e.pointerId,x:e.clientX,y:e.clientY,originY:e.clientY,started:false};touchDrag=d;cancelTouchDrag=()=>stopDrag(false);handle.setPointerCapture(e.pointerId);
   d.timer=setTimeout(/** Begin drag only after the hold threshold. */ ()=>{
    if(touchDrag!==d||row.parentElement!==root){stopDrag(false);return;}closeMenu();d.started=true;row.classList.add("block-dragging");haptic();
    /** Track the visible insertion zone while edge-scrolling. */
    function frame(){
     if(touchDrag!==d)return;
     const v=window.visualViewport,top=(v?.offsetTop||0)+48,bottom=(v?.offsetTop||0)+(v?.height||innerHeight)-58;
     if(d.moved){
      if(d.y<top+40)window.scrollBy(0,-Math.min(18,top+40-d.y));else if(d.y>bottom-40)window.scrollBy(0,Math.min(18,d.y-bottom+40));
      const candidates=[...root.children].filter(n=>n!==row),target=candidates.find(n=>n.getBoundingClientRect().bottom>=d.y)||candidates.at(-1);
      if(target){const zone=dropZone(row,target,Math.abs((d.currentX??d.x)-d.x)>35?d.currentX:-1,d.y);
       if(d.target!==target||d.zone!==zone){d.target?.classList.remove(...dropClasses);target.classList.add("block-drop-"+zone);d.target=target;d.zone=zone;haptic();}
      }
     }
     d.frame=requestAnimationFrame(frame);
    }frame();
   },400);
  });
  handle.addEventListener("pointermove",/** Reserve lateral drops for intentional horizontal movement. */ e=>{const d=touchDrag;if(!d||e.pointerId!==d.id)return;d.currentX=e.clientX;d.y=e.clientY;const distance=Math.hypot(e.clientX-d.x,e.clientY-d.originY);if(!d.started&&distance>12)stopDrag(false);else if(d.started&&distance>8)d.moved=true;});
  handle.addEventListener("pointerup",()=>stopDrag(true));handle.addEventListener("pointercancel",()=>stopDrag(false));handle.addEventListener("lostpointercapture",()=>stopDrag(false));
  handle.addEventListener("click",e=>{if(ignoreClick){e.preventDefault();e.stopImmediatePropagation();}},true);
  /** Restore typing in the anchor cell without losing a selection to focus changes. */
  function resumeCell(){
   if(!gridPick)return;
   const cell=gridPick;clearGrid();focusCell(cell,cell.i,cell.j,true);
  }
  for(const [scope,name] of [["cell","Cell"],["row","Row"],["column","Column"],["table","Table"]]){
   const choose=button(name,/** Change the rectangular scope around the existing anchor. */ ()=>pickGrid(gridPick,scope));
   choose.dataset.scope=scope;choose.dataset.toolsMode="cells";
   choose.onpointerdown=/** Keep the cell focused while picking a scope. */ e=>e.preventDefault();tools.append(choose);
  }
  /** Keep selection while moving between the scope and alignment tools. */
  function layoutButton(label,fn,mode="alignment"){
   const control=button(label,fn);
   control.dataset.toolsMode=mode;
   control.onpointerdown=/** Keep the editor focused for touch and mouse commands. */ e=>e.preventDefault();
   kit?.caption(control);tools.append(control);return control;
  }
  layoutButton("Align cells",/** Keep the chosen scope. */ ()=>alignmentPanel(true),"cells").dataset.alignCells="";
  for(const [axis,options] of [
   ["align",[["left","Align left"],["center","Center horizontally"],["right","Align right"]]],
   ["vertical",[["top","Align top"],["middle","Center vertically"],["bottom","Align bottom"]]]
  ]){
   for(const [value,name] of options){
    const option=layoutButton(name,/** Apply only this direction to the selected rectangle. */ ()=>alignGrid(axis,value));
    option.dataset.axis=axis;option.dataset.value=value;
   }
   if(axis==="align")layoutButton("Back",/** Return to the same selection scope. */ ()=>alignmentPanel(false));
  }
  layoutButton("Done",resumeCell);
  action("copy","Copy selection",copyGrid,"cells");
  action("table","Select cells",/** Select the active cell. */ ()=>{const cell=cellAt(document.activeElement);if(cell)pickGrid(cell);},"cell");
  action("line-break","Line break in cell",/** Insert a break at the current caret. */ ()=>{const cell=cellAt(document.activeElement);if(cell)cellBreak(cell);},"cell");
  action("write-after","Write after block",/** Continue below the current layout. */ ()=>withRow(/** Create or reuse its next paragraph. */ row=>writeAfter(row)),"after");
  action("plus","Insert below",()=>withRow(openInsertPicker),"editing");
  if(context.dictate){
   tools.dataset.dictation="";
   document.addEventListener("mnml-dictation-state",refreshTools);
   let remembered=null;
   root.addEventListener("focusout",/** Keyboard activation moves focus into the toolbar before the click. */ e=>{
    const field=e.target.closest("[contenteditable]");
    remembered=field&&tools.contains(e.relatedTarget)?{field,range:selectionIn(field)?.cloneRange()}:null;
   });
   /** Use the current writing position, or append prose from the title or a non-text block. */
   function dictateHere(){
    if(context.stopDictation?.())return;
    const focused=document.activeElement,prior=tools.contains(focused)?remembered:null;
    const target=prior?.field||focused?.closest("[contenteditable]");
    const field=target&&root.contains(target)?target:null;
    const row=field?.closest(".note-block")||focused?.closest(".note-block")||(tools.contains(focused)&&active?.parentElement===root?active:root.lastElementChild);
    const empty=!field&&row?.block.type==="text"&&!plain(row.block);
    startDictation(field||(empty?editableAt(row):null),field?prior?.range||selectionIn(field):null,row);
   }
   action("microphone","Dictate",dictateHere,"editing").dataset.dictateControl="toolbar";
   const idle=button("Dictate",dictateHere);
   AppIcons.set(idle,"microphone","Dictate",true);idle.dataset.dictateControl="footer";
   idle.onpointerdown=/** Keep the title or current document focused until the tap. */ e=>e.preventDefault();
   const footer=document.getElementById("add-block").parentElement;
   footer.classList.add("dictation-footer");footer.append(idle);
  }
  action("rotate-left","Undo",()=>context.history?.undo(),"editing").dataset.history="undo";
  action("rotate-right","Redo",()=>context.history?.redo(),"editing").dataset.history="redo";
  action("chevron-down","Dismiss keyboard",()=>{document.activeElement?.blur();window.PeaNative?.notesKeyboard?.(false);},"editing");
  for(const [icon,label,command] of [["bold","Bold","bold"],["italic","Italic","italic"],["strikethrough","Strikethrough","strikeThrough"]]){
   action(icon,label,()=>formatSelection(command),"text",command);
  }
  action("highlighter","Highlight",()=>formatSelection("highlight"),"selection","highlight");
  action("link","Inline link",/** Edit links on selected characters or cells. */ async()=>{
   if(gridPick)return linkGrid();
   const n=selectedField,range=selection?.cloneRange();if(!n||!range||n.contentEditable==="plaintext-only"||typeof AppUI==="undefined")return;
   const source=richRuns(n),a=offsetIn(n,range.startContainer,range.startOffset),b=offsetIn(n,range.endContainer,range.endOffset),middle=sliceRuns(source,a,b);
   const existing=middle.length&&middle.every(r=>r.href===middle[0].href)?middle[0].href||"":"";
   const value=kit?await kit.linkSheet(existing,null,context.internal):await AppUI.ask("Web URL (empty removes link)",existing,{inputMode:"url",maxLength:8192});
   if(value===null||!n.isConnected)return;
   const href=value.trim()?safeHref(value.trim()):"";
   if(value.trim()&&!href){context.notice?.("Invalid link URL");selectOffsets(n,a,b);return;}
   for(const run of middle){if(href)run.href=href;else delete run.href;}
   n.replaceChildren();richFill(n,[...sliceRuns(source,0,a),...middle,...sliceRuns(source,b)]);
   n.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(n,a,b);
  },"selection").dataset.inlineLink="";
  action("underline","Underline",()=>formatSelection("underline"),"selection","underline");
  action("code","Inline code",()=>formatSelection("code"),"selection","code");
  action("eraser","Clear formatting",/** Clear formatting while preserving text. */ ()=>{
   if(gridPick){changeGrid(/** Clear each selected cell style. */ runs=>runs.map(/** Keep the original characters. */ r=>({text:r.text,marks:[]})));return;}
   if(!restoreSelection())return;
   const n=selectedField,range=selectionIn(n);
   if(!range||n.contentEditable==="plaintext-only")return;
   const runs=richRuns(n),a=offsetIn(n,range.startContainer,range.startOffset),b=offsetIn(n,range.endContainer,range.endOffset);
   const middle=sliceRuns(runs,a,b).map(/** Strip marks and links from the selected span. */ r=>({text:r.text,marks:[]}));
   n.replaceChildren();richFill(n,[...sliceRuns(runs,0,a),...middle,...sliceRuns(runs,b)]);
   n.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(n,a,b);
  },"selection").dataset.clearFormat="";
  action("xmark","Clear selection",resumeCell,"cells");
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
  action("ellipsis","More selection actions",/** Offer replacement at the selected range, even after the menu takes focus. */ ()=>withRow(/** Bind the original row and text range to this menu. */ row=>{
   const original=selectedField,range=selection?.cloneRange();
   closeMenu();menu.hidden=false;menu.dataset.mode="actions";row.append(menu);
   if(context.dictate&&original&&range){
    const mic=button("Dictate",/** Replace only the explicitly selected characters. */ ()=>startDictation(original,range,row));
    AppIcons.set(mic,"microphone","Dictate");menu.append(mic);
   }
   menu.append(button("Copy selection",()=>selectionClipboard("copy")),button("Cut selection",()=>selectionClipboard("cut")),button("Paste text",()=>selectionClipboard("paste")),button("Select all",selectDocument),button("Block actions",()=>blockActions(row)),button("Block background",()=>openColors(row)),button("Find and replace",()=>{const text=selection?.toString()||"";closeMenu();findReplace(text);}),button("Close",closeMenu));placeMenu(row);refreshTools();
  }),"selection").dataset.selectionMore="";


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
  if(kit)for(const [symbol,label,cut] of [["Copy","Copy selection",false],["Scissors","Cut selection",true]]){
   const b=action("copy",label,/** Copy selected siblings in document order. */ ()=>copyDocument(cut),"blocks");
   kit.paint(b,symbol,label);if(cut)b.dataset.batchDelete="";
  }
  if(kit&&context.transfer)for(const [move,label] of [[true,"Move to note"],[false,"Copy to note"]]){
   const b=action("copy",label,/** Transfer a set of selected siblings atomically. */ ()=>transfer(pickedRows(),move),"batch");
   kit.identify(b,label);b.dataset.transfer="";
  }
  if(kit)for(const [kind,name] of [["toggle","Group in toggle"],["callout","Callout"]]){
   const control=action("list",name,/** Wrap one continuous range of compatible siblings. */ ()=>wrap(pickedRows(),kind),"batch");
   kit.paint(control,kit.symbols[kind],name);control.dataset.wrap="";
  }
  action("arrow-up","Move blocks",()=>batchAction("move").catch(e=>context.notice?.(e.message)),"blocks");
  action("heading","Turn into",()=>batchAction("type").catch(e=>context.notice?.(e.message)),"blocks").dataset.batchConvert="";
  action("trash-can","Delete selected blocks",deletePicked,"blocks").dataset.batchDelete="";
  action("xmark","Clear selection",()=>{clearBatch();getSelection()?.removeAllRanges();},"batch");
  if(kit)for(const control of tools.querySelectorAll("button[data-scope],button[data-tools-mode=blocks],button[data-tools-mode=batch],button[data-tools-mode=document]"))kit.caption(control);
  document.addEventListener("visibilitychange",refreshTools);
  window.addEventListener("pagehide",()=>reportBodySelection(false));
  document.addEventListener("selectionchange",/** Keep browser ranges separate from structured selections. */ ()=>{
   if(wholeSelection||batchMode||gridPick)return;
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
 /** Expose uniform rich field adapters for find, replace and document formatting. */
 function searchableFields(){
  const fields=[];
  for(const row of root.children){
   const b=row.block,nodes=[...row.querySelectorAll("[contenteditable]")];
   const addField=(node,read,write,rich=false)=>{if(node)fields.push({row,node,read,write,rich});};
   /** Preserve string representation when a replacement clears the last mark. */
   function sheetFields(host,table){
    const cells=host.querySelectorAll("td>.block-text,th>.block-text");let k=0;
    for(const line of table.rows)for(const j of line.keys())addField(cells[k++],/** Normalize the stored cell for searching. */ ()=>cellRuns(line[j]),/** Compact unformatted replacements. */ v=>{line[j]=cellValue(v,line[j]);},true);
   }
   if(b.columns&&b.runs)addField(nodes[0],/** Group title. */ ()=>b.runs,/** Replace title only. */ runs=>{b.runs=runs;},true);
   if(b.columns)b.columns.forEach(/** Traverse each track. */ (column,i)=>columnItems(column).forEach(/** Map each nested item to its rendered field. */ (item,j)=>{
    const node=row.querySelector('[data-column-index="'+i+'"][data-column-item="'+j+'"]');
    if(richTypes.has(item.type))addField(node?.matches("[contenteditable]")?node:node?.querySelector("[contenteditable]"),()=>isNested(column)?item.runs:b.columns[i],v=>{if(isNested(column))item.runs=v;else b.columns[i]=v;},true);
    else if(item.type==="code")addField(node,/** Read literal code. */ ()=>item.text,/** Write the replacement without markup. */ v=>{item.text=v;});
    else if(item.type==="table")sheetFields(node,item);
    if(item.caption)addField(node?.querySelector(".writing-caption"),/** Nested caption. */ ()=>item.caption,/** Update the nested caption. */ runs=>{item.caption=runs;},true);
   }));
   else if(b.type==="table")sheetFields(row,b);
   else if(b.type==="code")addField(nodes[0],()=>b.text||"",v=>b.text=v);
   else if(b.type==="toggle"){
    addField(nodes[0],()=>b.runs||[],v=>b.runs=v,true);
    addField(nodes[1],()=>b.content||"",v=>b.content=v);
   }else if(richTypes.has(b.type))addField(nodes[0],()=>b.runs||[],v=>b.runs=v,true);
   if(b.caption)addField(row.querySelector(".writing-caption"),/** Rich caption. */ ()=>b.caption,/** Update just this caption. */ runs=>{b.caption=runs;},true);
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
 /** Install editor actions and a disposable, derived contents panel on the shared note form. */
 function init(node,ctx){root=node;context=ctx;kit?.install();if(node.closest("form"))contents=noteContents(node);menu=element("div",undefined,"block-menu");menu.hidden=true;menu.addEventListener("mousedown",e=>{if(e.target.closest("button"))e.preventDefault();});
  document.addEventListener("pointerdown",e=>{if(!root.contains(e.target)&&!e.target.closest("#selection-tools,.notes-find-dialog")){if(active)active.classList.remove("block-active");closeMenu();}});
  root.addEventListener("dblclick",/** Zoom only local pictures on deliberate double activation. */ e=>{if(e.target.matches(".block-image img")){e.preventDefault();zoomPhoto(e.target);}});
  root.addEventListener("click",/** Inspect the true target before leaving an editable link. */ e=>{
   const a=e.target.closest("[contenteditable] a,figcaption a");if(!a)return;
   e.preventDefault();if(!kit||!getSelection()?.isCollapsed)return;
   const field=a.closest("[contenteditable]"),url=safeHref(a.getAttribute("href"));if(!url)return;
   if(!field){kit.inspect(url);return;}
   const start=offsetIn(field,a,0),end=start+a.textContent.length;
   kit.inspect(url,/** Edit all linked characters even when several styles are present. */ ()=>{
    if(!field.isConnected)return;
    selectOffsets(field,start,end);selectedField=field;selection=selectionIn(field)?.cloneRange();
    document.querySelector("[data-inline-link]")?.click();
   });
  });
  root.addEventListener("keydown",/** Keep hardware keyboard editing in the same command path. */ e=>{
   if(!kit||gridPick||e.defaultPrevented||e.isComposing||e.target.closest(".block-menu,input,textarea,select"))return;
   const row=e.target.closest(".note-block");if(!row)return;
   if(e.altKey&&e.shiftKey&&["ArrowUp","ArrowDown"].includes(e.key)){
    e.preventDefault();const delta=e.key==="ArrowUp"?-1:1,loc=columnLocation(row,e.target);
    if(loc)shiftItem(row,loc,delta);else move(row,delta);
   }
   if(!e.ctrlKey&&!e.metaKey)return;
   if(e.key.toLowerCase()==="d"){e.preventDefault();duplicateRows([row]);}
   if(e.key.toLowerCase()==="k"){
    const field=e.target.closest("[contenteditable]"),range=field&&selectionIn(field);
    if(!range||field.contentEditable==="plaintext-only")return;
    e.preventDefault();
    if(!range.collapsed){selectedField=field;selection=range.cloneRange();document.querySelector("[data-inline-link]")?.click();}
    else kit.linkSheet("", "",context.internal).then(/** Add a named link at the caret. */ result=>{
     if(!result||!field.isConnected)return;
     const at=offsetIn(field,range.startContainer,range.startOffset),runs=richRuns(field),text=result.label||result.url;
     field.replaceChildren();richFill(field,[...sliceRuns(runs,0,at),{text,marks:[],href:result.url},...sliceRuns(runs,at)]);
     field.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(field,at+text.length,at+text.length);
    });
   }
  },true);
  root.addEventListener("paste",/** Prioritize structured table data over ordinary rich text and URL choices. */ e=>{if(!e.clipboardData||e.target.closest(".block-menu"))return;
   if(!wholeSelection&&!batchMode&&pasteGrid(e,e.target.closest("[contenteditable]")))return;
   if(kit&&!wholeSelection&&!batchMode&&!gridPick){
    const href=safeHref(e.clipboardData.getData("text/plain")),field=e.target.closest("[contenteditable]"),range=field&&selectionIn(field);
    if(href&&range?.collapsed&&field.contentEditable!=="plaintext-only"){
     e.preventDefault();pasteDestination(field,range,e.clipboardData.getData("text/plain"),href);return;
    }
    if(href&&range&&!range.collapsed&&field.contentEditable!=="plaintext-only"){
     e.preventDefault();
     const src=richRuns(field),a=offsetIn(field,range.startContainer,range.startOffset),b=offsetIn(field,range.endContainer,range.endOffset);
     const linked=sliceRuns(src,a,b).map(/** Keep wording and marks on URL paste. */ run=>({...run,href}));
     field.replaceChildren();richFill(field,[...sliceRuns(src,0,a),...linked,...sliceRuns(src,b)]);
     field.dispatchEvent(new Event("input",{bubbles:true}));selectOffsets(field,a,b);return;
    }
   }
   if(gridPick){const text=e.clipboardData.getData("text/plain");if(text){e.preventDefault();changeGrid(/** Fill the selected area with plain text. */ ()=>[{text,marks:[]}]);return;}}
   const files=[...e.clipboardData.items].filter(i=>i.kind==="file"&&i.type.startsWith("image/")).map(i=>i.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();context.images(files,captureInsertion(e.target.closest(".note-block")||active,columnLocation(e.target.closest(".note-block")||active,e.target)));return;}
   const text=e.clipboardData.getData("text/plain"),item=!/\s/.test(text.trim())&&(NotesMedia.classify(text.trim())||kit&&safeHref(text)&&{url:safeHref(text),kind:"action"});if(item&&typeof AppUI!=="undefined"){
    e.preventDefault();const field=e.target.closest("[contenteditable]"),range=field&&selectionIn(field)?.cloneRange(),row=field?.closest(".note-block");
    const target=captureInsertion(row||active,columnLocation(row||active,e.target));
    const choices=[{value:"text",label:tr("Plain text")}];
    if(field&&field.contentEditable!=="plaintext-only")choices.push({value:"inline",label:tr("Inline link")});
    choices.push({value:"link",label:tr("Bookmark card")});
    if((item.kind==="video"||item.kind==="youtube")&&allowed("video"))choices.push({value:"embed",label:tr("Media preview")});
    else if(context.remoteImage&&item.kind!=="action")choices.push({value:"image",label:tr("Image")});
    (kit?.commands||AppUI.choose)(tr("Paste URL"),choices,item.kind==="image"?"image":"text").then(async value=>{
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
     if(source.some(/** Check for source formatting. */ r=>r.marks.length||r.href)&&source.map(/** Compare visible characters. */ r=>r.text).join("")===text){
      const range=selectionIn(field)?.cloneRange();if(range){
       (kit?.commands||AppUI.choose)(tr("Paste text"),[{value:"plain",label:tr("Match destination")},{value:"rich",label:tr("Keep source formatting")}],"plain").then(value=>{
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
  document.addEventListener("pointerdown",/** Preserve a table selection only for its toolbar or a modal command. */ e=>{
   if(gridPick&&!e.target.closest("#selection-tools,dialog")){clearGrid();refreshTools();}
  },true);
  document.addEventListener("focusin",/** Keyboard focus outside the current sheet ends its scope. */ e=>{
   if(gridPick&&e.target!==gridPick.field&&!e.target.closest("#selection-tools,dialog")){clearGrid();refreshTools();}
  });
  document.addEventListener("keydown",/** Keep table shortcuts out of dialogs and global document selection. */ e=>{
   if(document.querySelector("dialog[open]")||e.isComposing)return;
   const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase(),cell=cellAt(e.target);
   if(mod&&key==="a"&&cell&&gridPick?.scope!=="table"){
    e.preventDefault();pickGrid(cell,gridPick?"table":"cell");return;
   }
   if(gridPick){
    if(e.key==="Escape"&&gridPick.aligning){e.preventDefault();alignmentPanel(false);return;}
    if(e.target.closest("#selection-tools")&&!mod&&e.key!=="Escape")return;
    if(e.key==="Escape"){e.preventDefault();const p=gridPick;clearGrid();focusCell(p,p.i,p.j,true);return;}
    if(["Backspace","Delete"].includes(e.key)){e.preventDefault();erasePickedCells();return;}
    if(mod&&["b","i","u","k"].includes(key)){e.preventDefault();if(key==="k")linkGrid();else formatSelection({b:"bold",i:"italic",u:"underline"}[key]);return;}
    if(!mod&&["Tab","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End","Enter"].includes(e.key)||mod&&["z","y","a"].includes(key)){clearGrid();refreshTools();}
   }
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"&&selectDocument())e.preventDefault();
   if((e.ctrlKey||e.metaKey)&&!document.querySelector("dialog[open]")&&context.history&&(root.contains(document.activeElement)||wholeSelection||batchMode)&&["z","y"].includes(e.key.toLowerCase())){
    e.preventDefault();clearBatch();if(e.shiftKey||e.key.toLowerCase()==="y")context.history.redo();else context.history.undo();return;
   }
   if((wholeSelection||batchMode)&&!document.querySelector("dialog[open]")&&["Backspace","Delete"].includes(e.key)){e.preventDefault();deletePicked();}
   if((wholeSelection||batchMode)&&!document.querySelector("dialog[open]")&&e.key==="Escape"){e.preventDefault();clearBatch();getSelection()?.removeAllRanges();}
  },true);
  for(const type of ["copy","cut"])document.addEventListener(type,/** Export the selected rectangle ahead of the collapsed browser caret. */ e=>{
   if(gridPick&&e.clipboardData&&!document.querySelector("dialog[open]")){
    e.preventDefault();const {text,html}=gridClipboard();e.clipboardData.setData("text/plain",text);
    e.clipboardData.setData("text/html",html);if(type==="cut")changeGrid(/** Clear the copied rectangle after cut. */ ()=>[]);return;
   }
   if(!wholeSelection&&!batchMode||document.querySelector("dialog[open]"))return;
   if(e.clipboardData){e.preventDefault();e.clipboardData.setData("text/plain",selectedText());if(type==="cut")deletePicked();}
  });
  root.addEventListener("beforeinput",/** Keep edits after a table selection local to the selected region. */ e=>{
   if(gridPick&&e.cancelable&&!e.isComposing){
    if(e.inputType.startsWith("delete")){e.preventDefault();erasePickedCells();return;}
    if(e.inputType==="insertText"&&e.data!=null){e.preventDefault();changeGrid(/** Replace the selection with the incoming text. */ ()=>[{text:e.data,marks:[]}]);const p=gridPick;clearGrid();focusCell(p,p.i,p.j,true);return;}
   }
   if(!wholeSelection&&!batchMode||!e.cancelable)return;
   e.preventDefault();
   if(e.inputType==="deleteContentBackward"||e.inputType==="deleteContentForward"){deletePicked();return;}
   if(e.inputType==="insertText"&&e.data!=null&&deletePicked())document.execCommand("insertText",false,e.data);
  },true);
  const priorBack=window.peaAppBack;
  window.peaAppBack=/** Dismiss local controls before allowing navigation away from the editor. */ ()=>{if(context.stopDictation?.(true))return true;if(gridPick&&!document.querySelector("dialog[open]")){if(gridPick.aligning){alignmentPanel(false);return true;}const p=gridPick;clearGrid();focusCell(p,p.i,p.j,true);return true;}if(contents?.panel.open&&menu.hidden&&!document.querySelector("dialog[open]")){contents.panel.open=false;return true;}if(!menu.hidden){closeMenu();return true;}if(wholeSelection||batchMode){clearBatch();getSelection()?.removeAllRanges();return true;}if(selection){getSelection()?.removeAllRanges();clearSelection();return true;}return priorBack?.()||false;};
  document.getElementById("find-replace")?.addEventListener("click",()=>{document.getElementById("page-menu")?.close();findReplace();});
  // The tail is a typing target, never a serialized blank block.
  const tail=button("Start writing…",/** Enter a paragraph after the last block. */ ()=>writeAfter(root.lastElementChild),"Write after block");
  tail.className="notes-writing-tail";root.after(tail);
  tail.onpointerdown=/** Avoid blurring the editor before focus transfer. */ e=>e.preventDefault();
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
 return {init,load,revealAnchor,cellText,plannerRows,markPlannerRows,insertMedia,captureInsertion,removeAudio,blocks,cursor,restoreCursor,refresh:refreshTools,recoverAudio:()=>{const row=add(make(),root.lastElementChild);sync();changeType(row,"audio");},focus:()=>focus(root?.firstElementChild),child:(id,title,row)=>{const b=make("page","",{id,text:title,...(row?.block?.color?{color:row.block.color}:{})});if(row?.parentElement===root){row.replaceWith(render(b));sync();}else insertMedia(b);}};
})();
