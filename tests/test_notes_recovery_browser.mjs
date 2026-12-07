// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-appearance-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,server
from apps.planner import backend as notes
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
 await go("/planner/edit/");
 await until("typeof NoteBlocks!=='undefined'&&ready","New note ready");
 await ev("(()=>{const n=document.querySelector('#blocks [contenteditable]');n.focus();document.execCommand('insertText',false,'Saved fixture');})()");
 await ev("document.querySelector('#save-note').click()");
 await until("note.revision>0&&!dirty&&!saving","Explicit save");
 const id=await ev("note.id");
 await ev("(()=>{const n=document.querySelector('#blocks [contenteditable]');n.focus();document.execCommand('insertText',false,' Uncommitted text');})()");
 await sleep(900);
 assert.equal(await ev("dirty&&!saving"),true);
 assert.equal(await ev("document.querySelector('#status').textContent"),"");
 assert.equal(await ev("(async()=>await NotesLocal.all('drafts'))()").then(x=>x.length),0);
 // A draft from an earlier release must neither appear nor replace a saved note.
 await ev("(async()=>{await NotesLocal.put('drafts','legacy-draft',{key:'legacy-draft',savedAt:Date.now(),payload:{...snapshot(),blocks:[{type:'text',runs:[{text:'Legacy unsaved text',marks:[]}]}]}})})()");
 let crashed=false;
 const oldHandler=ws.onmessage;
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.method==="Inspector.targetCrashed")crashed=true;else oldHandler(e);};
 await send("Inspector.enable");
 ws.send(JSON.stringify({id:++seq,method:"Page.crash"}));
 for(let i=0;i<100&&!crashed;i++)await sleep(50);
 assert.ok(crashed,"Renderer deliberately terminated");
 ws.close();
 const target=await(await fetch("http://127.0.0.1:"+debug+"/json/new?about:blank",{method:"PUT"})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 ws.onmessage=oldHandler;
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await go("/planner/");
 await until("listInitialized","Saved collection");
 assert.equal(await ev("!!document.querySelector('#recovery')"),false);
 assert.equal(await ev("document.body.innerText.includes('Legacy unsaved text')||document.body.innerText.includes('RECOVER')"),false);
 await go("/planner/search/");await until("listInitialized","Search ready");
 assert.equal(await ev("!!document.querySelector('#recovery')"),false);
 await go("/planner/edit/?id="+id+"&draft=legacy-draft");
 await until("ready&&!dirty&&!saving","Only committed note opens");
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),"Saved fixture");
 assert.equal(await ev("params.has('draft')"),false);
 assert.equal(await ev("(async()=>!!await NotesLocal.get('drafts','legacy-draft'))()"),true);
 await ev("(()=>{const n=document.querySelector('#blocks [contenteditable]');n.focus();document.execCommand('insertText',false,' Changed');document.querySelector('#back').click()})()");
 await until("!!document.querySelector('.app-question[open]')","Unsaved navigation confirmation");
 await ev("peaBack()");
 await until("!document.querySelector('.app-question')","Cancel navigation");
 assert.equal(await ev("dirty"),true);
 await ev("document.querySelector('#back').click()");
 await until("!!document.querySelector('.app-question[open]')","Confirm discard");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await until("location.pathname==='/planner/'","Discard and leave");
 await go("/planner/edit/?id="+id);await until("ready&&!dirty","Reopen saved note");
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),"Saved fixture");
 console.log("PASS: renderer crash, no new recovery drafts, legacy draft ignored and retained, no recovery UI, discard/cancel preserves last explicit save.");

}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
