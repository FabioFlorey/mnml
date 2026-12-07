// Staged Android HTTP runtime + real Chromium, synthetic local data only.
// Run after android/stage.py. No device or production databases are accessed.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
import {once} from "node:events";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"mnml-backend-recovery-"));
const listener=net.createServer();
await new Promise((resolve,reject)=>{listener.once("error",reject);listener.listen(0,"127.0.0.1",resolve);});
const port=listener.address().port;
await new Promise(resolve=>listener.close(resolve));
const origin="http://127.0.0.1:"+port;
let backend,browser,ws,token,exit;
async function start(){
 token=crypto.randomBytes(32).toString("hex");
 backend=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import os,pathlib,sys,time
sys.path.insert(0,"android/tests")
import test_runtime
from test_runtime import runtime
runtime.PORT=int(sys.argv[2]);runtime.HOST=f"127.0.0.1:{runtime.PORT}"
import server
root=pathlib.Path(sys.argv[1])
reply=server.Handler.reply
def crash_after_commit(self,status,*args,**kwargs):
    marker=root/"drop-next-save"
    if status==200 and self.command=="POST" and self.path=="/api/planner/save" and marker.exists():
        marker.unlink()
        os._exit(73)
    return reply(self,status,*args,**kwargs)
server.Handler.reply=crash_after_commit
runtime.start(str(root),"",sys.argv[3])
print("READY",flush=True)
while True:time.sleep(60)`,dir,String(port),token],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
 exit=once(backend,"exit");
 await Promise.race([once(backend.stdout,"data").then(([data])=>assert.match(data.toString(),/READY/)),exit.then(([code])=>{throw Error("Backend exited "+code);}),sleep(8000).then(()=>{throw Error("Backend startup timeout");})]);
}
async function stop(){
 if(backend&&backend.exitCode===null&&backend.signalCode===null)backend.kill("SIGKILL");
 if(exit)await exit;
}
try{
 await start();
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;
 for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Browser did not start");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const until=async(expression,message)=>{for(let i=0;i<200;i++){if(await ev(expression))return;await sleep(40);}throw Error(message);};
 const cookie=async()=>assert.ok((await send("Network.setCookie",{name:"pea_session",value:token,url:origin+"/",path:"/",httpOnly:true,sameSite:"Strict"})).success);
 const type=async text=>ev("(()=>{const n=document.querySelector('#blocks [contenteditable]');n.focus();document.execCommand('insertText',false,"+JSON.stringify(text)+");})()");
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 await cookie();
 await send("Page.navigate",{url:origin+"/planner/edit/"});
 await until("typeof NoteBlocks!=='undefined'&&typeof ready!=='undefined'&&ready","New note ready");
 await ev("window.__sameDocument='retained'");
 // The live editor retains unsaved changes in memory only. Explicit save
 // fails when the backend dies; no autosave or recovery draft is created.
 const noDrafts=async()=>assert.equal(await ev("(async()=> (await NotesLocal.all('drafts')).length)()"),0);
 const save=async()=>ev("document.querySelector('#save-note').click()");
 const dismissError=async()=>{
  await until("!!document.querySelector('.app-question[open]')","Save failure dialog");
  await ev("document.querySelector('.app-question button[type=submit]').click()");
  await until("!document.querySelector('.app-question')","Dismiss save failure");
 };
 await stop();
 await type("Offline fixture");
 await until("dirty&&!saving","Unsaved live editor");
 await noDrafts();
 const id=await ev("note.id");
 await save();await until("dirty&&!saving&&offline","Explicit save failed offline");
 await dismissError();await noDrafts();
 assert.equal(await ev("note.revision"),0);
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),"Offline fixture");
 await start();
 assert.equal(await ev("fetch('/api/planner/state',{headers:{'X-Local-Planner':'1'}}).then(r=>r.status)"),403);
 await cookie();
 await save();
 await until("note.revision===1&&!dirty&&!saving","Explicit retry after backend restart");
 assert.equal(await ev("window.__sameDocument"),"retained");
 assert.equal(await ev("(async()=>plainBlocks((await api('get',{id:note.id})).blocks))()"),"Offline fixture");
 await noDrafts();
 console.log("PASS: real backend death; live unsaved editor, no recovery draft, session rotation and explicit save");

 // Crash exactly after SQLite commit, before the HTTP response is sent.
 await fs.writeFile(dir+"/drop-next-save","");
 await type(" acknowledged later");
 await until("dirty&&!saving","Second edit pending");
 const expected=await ev("plainBlocks(NoteBlocks.blocks())");
 await save();
 const [code]=await Promise.race([exit,sleep(15000).then(()=>{throw Error("Post-commit crash timeout");})]);
 assert.equal(code,73,"Expected post-commit backend crash");
 await until("dirty&&!saving&&offline","Unacknowledged explicit save");
 await dismissError();await noDrafts();
 assert.equal(await ev("note.revision"),1);
 await start();await cookie();
 assert.equal(await ev("(async()=>{const n=await api('get',{id:note.id});return n.revision})()"),2);
 await save();
 await until("note.revision===2&&!dirty&&!saving","Lost acknowledgement reconciliation");
 assert.equal(await ev("(async()=>{const n=await api('get',{id:note.id});return n.revision})()"),2);
 assert.equal(await ev("(async()=>plainBlocks((await api('get',{id:note.id})).blocks))()"),expected);
 assert.equal(await ev("window.__sameDocument"),"retained");
 await noDrafts();
 assert.equal(await ev("note.id"),id);
 console.log("PASS: committed write with lost acknowledgement; exact revision recovered without duplicate save or durable draft");
}finally{
 ws?.close();browser?.kill();await stop();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
