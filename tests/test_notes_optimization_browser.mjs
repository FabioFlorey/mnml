// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-appearance-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,server
from apps.notes import backend as notes
from apps.rss import backend as rss
root=pathlib.Path(sys.argv[1])
notes.DB=root/'notes.sqlite3';rss.DB=root/'rss.sqlite3'
import uuid
notes.action("folder",{"operation":"add","name":"Folder"})
folder=notes.state()["folders"][0]["id"]
n=notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Pinned fixture","folder":folder,"blocks":[{"type":"text","runs":[{"text":"Save","marks":[]}]}]})
notes.action("pin",{"id":n["id"],"pinned":True})
notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Unfiled fixture","blocks":[{"type":"text","runs":[{"text":"Close","marks":[]}]}]})

rss.action("preferences",{"foreground":0,"background":0,"images":0})
rss.save_feed({"url":"https://example.invalid/feed","title":"Settings","category":"Folder"})
with rss.db() as c:c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) SELECT id,'example','Save','https://example.invalid/article','Close',1,1 FROM feeds")
for path,name in [("/nfc/","index.html"),("/nfc/nfc.js","nfc.js"),("/nfc/nfc.css","nfc.css")]:
 server.PUBLIC[path]=server.ROOT/"android"/"assets"/"nfc"/name
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(http.server_port,flush=True)
http.serve_forever()`,dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
let browser,ws;
try{
 const port=await Promise.race([new Promise((resolve,reject)=>{server.stdout.once("data",data=>resolve(Number(data.toString().trim())));server.once("error",reject);server.once("exit",()=>reject(Error("Test server exited")));}),sleep(8000).then(()=>{throw Error("Server startup timeout");})]);
 const origin="http://127.0.0.1:"+port;
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;
 for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Browser did not start");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map(),errors=[],outside=[];
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}else if(x.method==="Runtime.exceptionThrown")errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text);else if(x.method==="Network.requestWillBeSent"&&/^https?:/.test(x.params.request.url)&&!x.params.request.url.startsWith(origin+"/"))outside.push(x.params.request.url);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 const until=async(expression,message)=>{for(let i=0;i<150;i++){if(await ev(expression))return;await sleep(40);}throw Error(message);};
 const go=async path=>{await send("Page.navigate",{url:origin+path});await until("typeof PeaLanguage!=='undefined'&&document.readyState==='complete'","Load "+path);await sleep(100);};
 await send("Emulation.setDeviceMetricsOverride",{width:320,height:420,deviceScaleFactor:1,mobile:true});
 await go("/notes/edit/");
 await until("typeof NoteBlocks!=='undefined'&&ready","New note ready");
 await ev("window.saveRequests=[];const oldFetch=window.fetch;window.fetch=async(...args)=>{if(String(args[0]).endsWith('/api/notes/save')){const p=JSON.parse(args[1].body);window.saveRequests.push({bytes:args[1].body.length,assets:p.assets.length,compact:p.compact_assets});}return oldFetch(...args);}");
 const type=async text=>{await ev("(()=>{const n=document.querySelector('#blocks [contenteditable]');n.focus();const r=document.createRange();r.selectNodeContents(n);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);document.execCommand('insertText',false,"+JSON.stringify(text)+");})()");};
 await type("A");await type("B");await type("C");
 await until("editHistory.stats().undo===1","Typing grouped");
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),"ABC");
 await ev("document.querySelector('#selection-tools [data-history=undo]').click()");
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),"");
 await ev("document.querySelector('#selection-tools [data-history=redo]').click()");
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),"ABC");
 assert.equal(await ev("document.activeElement.matches('#blocks [contenteditable]')"),true);
 assert.equal(await ev("(()=>{const t=document.querySelector('#selection-tools');const bs=[...t.querySelectorAll('button:not([hidden])')];return bs.length>=8&&bs.every(b=>b.getBoundingClientRect().width>=44)&&t.scrollWidth>=t.clientWidth;})()"),true,"Accessory scrolls with full-size icons");
 await sleep(1100);assert.equal(await ev("saveRequests.length"),0);assert.equal(await ev("document.querySelector('#save-note').dataset.saveState"),"dirty");
 await ev("document.querySelector('#save-note').click()");await until("!dirty&&!saving&&note.revision>0","First save");
 await ev("saveRequests.length=0");
 // Import a synthetic image through the real attachment path.
 await ev("(async()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const g=c.getContext('2d');g.fillStyle='red';g.fillRect(0,0,64,64);const blob=await new Promise(r=>c.toBlob(r,'image/png'));await addImages([new File([blob],'fixture.png',{type:'image/png'})]);return true;})()");
 await ev("document.querySelector('#save-note').click()");await until("!dirty&&!saving&&note.assets.length===1","Image saved");
 assert.equal(await ev("saveRequests.at(-1).assets"),1,"New asset uploaded");
 await type("More");
 await ev("document.querySelector('#save-note').click()");await until("!dirty&&!saving&&note.revision>=3","Text saved explicitly");
 assert.equal(await ev("saveRequests.at(-1).assets"),0,"Existing attachment not retransmitted");
 assert.equal(await ev("saveRequests.at(-1).compact"),true);
 assert.equal(await ev("typeof note.assets[0].data==='string'"),true,"Local recovery bytes retained");
 assert.equal(await ev("(()=>{const n=note.assets[0];return attachments.get(n.id).data===n.data;})()"),true);
 assert.equal(await ev("(async()=>{const n=await api('get',{id:note.id});return n.assets[0].data===note.assets[0].data;})()"),true,"Stored attachment unchanged");
 console.log("PASS: actual editor grouped undo/redo, caret and 320 px toolbar, initial image transfer, metadata-only subsequent explicit save, attachment integrity");
 // Writing-first flow in an isolated note, including touch reorder.
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
 await go("/notes/edit/");await until("ready&&document.activeElement.id==='title'","Title ready for capture");
 await ev("document.querySelector('#title').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))");
 assert.ok(await ev("document.activeElement.matches('#blocks [contenteditable]')"));
 await ev("NoteBlocks.load([{type:'text',runs:[{text:'alpha',marks:[]}]},{type:'bullet',runs:[{text:'beta',marks:[]}]},{type:'text',runs:[{text:'gamma',marks:[]}]}]);currentBlocks=NoteBlocks.blocks();changed();NoteBlocks.restoreCursor({index:0,field:0,offset:2,start:2})");
 await ev("document.querySelector('#selection-tools button[aria-label=\"Insert below\"]').click()");
 await until("!!document.querySelector('.notes-insert-picker:not([hidden])')","Insert picker");
 assert.equal(await ev("document.querySelectorAll('.notes-insert-grid button').length"),6);
 await ev("document.querySelector('.notes-insert-picker [aria-label=Close]').click()");await until("!document.querySelector('.notes-insert-picker')","Picker closed");
 assert.equal(await ev("NoteBlocks.cursor().offset"),2);
 await ev("NoteBlocks.restoreCursor({index:1,field:0,offset:2,start:2});document.querySelector('#selection-tools [data-indent=\"1\"]').click()");
 assert.equal(await ev("NoteBlocks.blocks()[1].indent"),1);
 await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:5,start:0})");await until("!document.querySelector('[data-inline-link]').hidden","Link selection");
 await ev("document.querySelector('[data-inline-link]').click()");await until("!!document.querySelector('.app-question[open]')","Link editor");
 await ev("document.querySelector('.app-question input').value='https://example.invalid/link';document.querySelector('.app-question form').requestSubmit()");
 await until("NoteBlocks.blocks()[0].runs[0].href==='https://example.invalid/link'","Inline link retained");
 assert.equal(await ev("getSelection().toString()"),"alpha");
 await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:5,start:5})");
 const drag=await ev("(()=>{const a=document.querySelector('.notes-toolbar-grip').getBoundingClientRect(),b=document.querySelector('#blocks').lastElementChild.getBoundingClientRect();return {x:a.x+a.width/2,y:a.y+a.height/2,end:b.bottom-2}})()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:drag.x,y:drag.y}]});await sleep(550);
 await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:drag.x,y:drag.end}]});await sleep(180);
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until("plainBlocks(NoteBlocks.blocks())==='beta\\ngamma\\nalpha'","Touch reordered first block");
 await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:2,start:2});document.querySelector('#save-note').click()");await until("!dirty&&!saving&&note.revision>0","Explicit commit of writing changes");
 const newId=await ev("note.id");await sleep(650);await go("/notes/edit/?id="+newId);await until("ready","Reopen writing note");
 assert.equal(await ev("NoteBlocks.blocks()[0].indent"),1);
 assert.equal(await ev("NoteBlocks.blocks()[2].runs[0].href"),"https://example.invalid/link");
 assert.equal(await ev("NoteBlocks.cursor().offset"),2);
 await ev("document.querySelector('#add-block').click();document.querySelector('.notes-picker-head input').value='columns';document.querySelector('.notes-picker-head input').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-block-choice=columns]').click();document.querySelector('[data-column-count=\"2\"]').click()");
 await until("NoteBlocks.blocks().some(b=>b.type==='columns')","Columns created");
 await ev("(()=>{const a=[...document.querySelectorAll('.note-column')];a[0].focus();document.execCommand('insertText',false,'Left column');a[1].focus();document.execCommand('insertText',false,'Right column');})()");
 assert.equal(await ev("document.querySelectorAll('#blocks .block-handle').length"),0);
 assert.equal(await ev("document.querySelectorAll('.note-column').length"),2);
 assert.ok(await ev("(()=>{const [a,b]=document.querySelectorAll('.note-column');return a.getBoundingClientRect().right<=b.getBoundingClientRect().left})()"));
 await ev("document.querySelector('#save-note').click()");await until("!dirty&&!saving","Columns saved explicitly");
 await go("/notes/edit/?id="+newId);await until("ready","Reopen saved columns");
 assert.deepEqual(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns.map(r=>r.map(x=>x.text).join(''))"),["Left column","Right column"]);
 // Focus in the left column and insert a real file through the picker.
 await ev("document.querySelector('.note-column').focus();document.querySelector('#selection-tools [aria-label=\"Insert below\"]').click()");
 assert.equal(await ev("document.querySelector('.block-menu').dataset.mode"),"nested");
 assert.deepEqual(await ev("[...document.querySelectorAll('.notes-insert-grid [data-block-choice]')].map(b=>b.dataset.blockChoice)"),["text","image","table"]);
 await ev("document.querySelector('[data-block-choice=image]').click();document.querySelector('[aria-label=\"Choose image file\"]').click()");
 await ev("(async()=>{const c=document.createElement('canvas');c.width=48;c.height=24;c.getContext('2d').fillRect(0,0,48,24);const blob=await new Promise(r=>c.toBlob(r,'image/png'));const t=new DataTransfer();t.items.add(new File([blob],'nested.png',{type:'image/png'}));const f=document.querySelector('#image-file');f.files=t.files;f.dispatchEvent(new Event('change'));})()");
 await until("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0][1]?.type==='image'","Nested local image");
 const imageId=await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0][1].asset");
 assert.equal(await ev("document.querySelector('.note-column-media img').naturalWidth"),48);
 // The active image item is the insertion anchor; table follows it.
 await ev("document.querySelector('#selection-tools [aria-label=\"Insert below\"]').click();document.querySelector('[data-block-choice=table]').click()");
 await until("document.querySelectorAll('.note-column-media table').length===1","Nested table");
 await ev("(()=>{const n=document.querySelector('.note-column-media table td [contenteditable]');n.focus();document.execCommand('insertText',false,'cell content');})()");
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0][2].rows[1][0]"),"cell content");
 await ev("document.querySelector('.notes-toolbar-grip').click();document.querySelector('.block-menu [aria-label=\"+ Row\"]').click()");
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0][2].rows.length"),3);
 await ev("document.querySelector('.notes-toolbar-grip').click();document.querySelector('.block-menu [aria-label=\"Add table column\"]').click()");
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0][2].rows[0].length"),3);
 await ev("document.querySelector('#save-note').click()");await until("!dirty&&!saving","Nested image and table saved");
 assert.equal(await ev("note.assets.length"),1);assert.equal(await ev("note.assets[0].id"),imageId);
 await go("/notes/edit/?id="+newId);await until("ready","Reopen nested columns");
 assert.deepEqual(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0].map(b=>b.type)"),["text","image","table"]);
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[1][0].text"),"Right column");
 assert.equal(await ev("document.querySelector('.note-column-media img').naturalWidth"),48);
 await ev("document.querySelector('.note-column-media table td [contenteditable]').focus();document.querySelector('.notes-toolbar-grip').click();document.querySelector('.block-menu [aria-label=\"Remove column item\"]').click()");
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0].length"),2);
 await ev("undoRedo(false)");assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0].length"),3);
 // Conversion must preserve attachment IDs and actual table data.
 await ev("document.querySelector('.note-column').focus();document.querySelector('#selection-tools [data-column-layout]').click();document.querySelector('.block-menu [data-column-count=\"1\"]').click()");
 assert.equal(await ev("NoteBlocks.blocks().some(b=>b.type==='columns')"),false);
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='image').asset"),imageId);
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='table').rows[1][0]"),"cell content");
 await ev("undoRedo(false)");assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[0][1].asset"),imageId);
 // Exercise an occupied three-to-two layout, then one column, with
 // actual nested assets and table cells. Each transition is one history step.
 await ev("document.querySelector('.note-column').focus();document.querySelector('[data-column-layout]').click();document.querySelector('[data-column-count=\"3\"]').click()");
 await ev("(()=>{const n=document.querySelector('[data-column-index=\"2\"].note-column');n.focus();document.execCommand('insertText',false,'Third column');})()");
 const beforeLayout=await ev("NoteBlocks.blocks()");
 await ev("document.querySelector('[data-column-layout]').click();document.querySelector('[data-column-count=\"2\"]').click()");
 assert.deepEqual(await ev("NoteBlocks.blocks().find(b=>b.type==='columns').columns[1].map(b=>b.runs.map(r=>r.text).join(''))"),["Right column","Third column"]);
 assert.equal(await ev("document.activeElement.textContent"),"Third column");
 await ev("undoRedo(false)");assert.deepEqual(await ev("NoteBlocks.blocks()"),beforeLayout);
 await ev("undoRedo(true)");
 const twoLayout=await ev("NoteBlocks.blocks()");
 await ev("document.querySelector('.note-column-media table td [contenteditable]').focus();document.querySelector('[data-column-layout]').click();document.querySelector('[data-column-count=\"1\"]').click()");
 assert.equal(await ev("document.activeElement.textContent"),"cell content");
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='image').asset"),imageId);
 await ev("undoRedo(false)");assert.deepEqual(await ev("NoteBlocks.blocks()"),twoLayout);
 await ev("undoRedo(true)");
 await ev("document.querySelector('#save-note').click()");await until("!dirty&&!saving","Flattened layout saved");
 await go("/notes/edit/?id="+newId);await until("ready","Reopen flattened layout");
 assert.equal(await ev("NoteBlocks.blocks().some(b=>b.type==='columns')"),false);
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='image').asset"),imageId);
 assert.equal(await ev("NoteBlocks.blocks().find(b=>b.type==='table').rows[1][0]"),"cell content");
 console.log("PASS: direct column layout control; occupied merge, single-column conversion, caret, undo/redo and saved nested attachment preservation");
 console.log("PASS: nested picker, captured file import, editable table, row/column actions, explicit persistence, removal/undo, lossless ungrouping");
 console.log("PASS: capture focus, title Enter, six insertion choices, picker cancellation, indent, inline link, toolbar touch reorder, persisted caret, full-width canvas and saved columns");
 assert.deepEqual(errors,[]);

}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
