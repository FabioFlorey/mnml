// Host-only production-origin rehearsal, with a new browser profile and
// synthetic databases. Never connect to a phone or an existing web server.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
import {once} from "node:events";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const legacy=path.resolve(process.argv[2]||"");
assert.ok(process.argv[2],"Supply staged v0.100 Python source directory");
await fs.access(path.join(legacy,"pea_runtime.py"));
const current=path.resolve("android/build/generated/pea/python");
await fs.access(path.join(current,"pea_runtime.py"));
const port=18764,origin="http://127.0.0.1:"+port;
const reservation=net.createServer();
await new Promise((resolve,reject)=>{reservation.once("error",reject);reservation.listen(port,"127.0.0.1",resolve);});
await new Promise(resolve=>reservation.close(resolve));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"mnml-origin-rehearsal-"));
let backend,browser,ws,token,exit;
async function start(source,lazy){
 token=crypto.randomBytes(32).toString("hex");
 backend=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import sys,time,types,json
sys.path.insert(0,sys.argv[1])
class Native:
    systemJson=staticmethod(lambda:'{"model":"fixture","android":"fixture"}')
    deviceSnapshotJson=staticmethod(lambda:'{}')
    memoryJson=staticmethod(lambda:'{}')
    batteryJson=staticmethod(lambda:'{}')
    networkJson=staticmethod(lambda:'{}')
    pingJson=staticmethod(lambda:'{}')
    uptimeSeconds=staticmethod(lambda:0)
    notesRecordingEpoch=staticmethod(lambda:0)
    notificationsAllowed=staticmethod(lambda:False)
    postReminder=staticmethod(lambda *a:False)
    postRssAlert=staticmethod(lambda *a:False)
    removeReminder=staticmethod(lambda *a:None)
    scheduleReminder=staticmethod(lambda *a:None)
    scheduleRss=staticmethod(lambda *a:None)
    restoreNativeSchedules=staticmethod(lambda:True)
sys.modules["java"]=types.SimpleNamespace(jclass=lambda _:Native)
import pea_runtime as runtime
runtime.PORT=18764;runtime.HOST="127.0.0.1:18764"
if sys.argv[4]=="1":runtime.prepare(sys.argv[2],"",lazy_backends=True)
runtime.start(sys.argv[2],"",sys.argv[3])
print("READY",flush=True)
while True:time.sleep(60)`,source,dir,token,lazy?"1":"0"],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
 exit=once(backend,"exit");
 await Promise.race([once(backend.stdout,"data").then(([data])=>assert.match(data.toString(),/READY/)),exit.then(([code])=>{throw Error("Backend exited "+code);}),sleep(8000).then(()=>{throw Error("Startup timeout");})]);
}
async function stop(){
 if(backend&&backend.exitCode===null&&backend.signalCode===null)backend.kill("SIGTERM");
 if(exit)await exit;
}
try{
 await start(legacy,false);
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
 const until=async(expression,message)=>{for(let i=0;i<250;i++){if(await ev(expression).catch(()=>false))return;await sleep(40);}throw Error(message);};
 const cookie=async()=>assert.ok((await send("Network.setCookie",{name:"pea_session",value:token,url:origin+"/",path:"/",httpOnly:true,sameSite:"Strict"})).success);
 const type=async text=>ev("(()=>{const n=document.querySelector('#blocks [contenteditable]');n.focus();document.execCommand('insertText',false,"+JSON.stringify(text)+");})()");
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 await cookie();
 await send("Page.navigate",{url:origin+"/planner/edit/"});
 await until("typeof ready!=='undefined'&&ready","Legacy editor");
 await type("Legacy committed text");
 await until("note.revision===1&&!dirty&&!saving","Legacy commit");
 const id=await ev("note.id");
 await ev(`(async()=>{localStorage.setItem("mnml-origin-fixture","legacy");const root=await navigator.storage.getDirectory();const f=await root.getFileHandle("migration.fixture",{create:true});const w=await f.createWritable();await w.write("opaque media fixture");await w.close();return true})()`);
 await stop();
 await type(" unsaved during upgrade");
 await until("draftStored&&dirty&&!saving&&offline","Legacy offline draft");
 const expected=await ev("plainBlocks(NoteBlocks.blocks())");
 await start(current,true);
 assert.equal(await ev("fetch('/api/planner/state',{headers:{'X-Local-Planner':'1'}}).then(r=>r.status)"),403);
 await cookie();
 await send("Page.navigate",{url:origin+"/planner/edit/?id="+id});
 await until("typeof ready!=='undefined'&&ready&&note.revision===2&&!dirty&&!saving","Candidate restored legacy draft");
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),expected);
 assert.equal(await ev("localStorage.getItem('mnml-origin-fixture')"),"legacy");
 assert.equal(await ev(`(async()=>await (await (await navigator.storage.getDirectory()).getFileHandle("migration.fixture")).getFile().then(f=>f.text()))()`),"opaque media fixture");
 await type(" candidate committed");
 await until("note.revision===3&&!dirty&&!saving","Candidate committed write");
 await stop();
 await type(" unsaved during rollback");
 await until("draftStored&&dirty&&!saving&&offline","Candidate offline draft");
 const after=await ev("plainBlocks(NoteBlocks.blocks())");
 await start(legacy,false);
 assert.equal(await ev("fetch('/api/planner/state',{headers:{'X-Local-Planner':'1'}}).then(r=>r.status)"),403);
 await cookie();
 await send("Page.navigate",{url:origin+"/planner/edit/?id="+id});
 await until("typeof ready!=='undefined'&&ready&&note.revision===4&&!dirty&&!saving","Legacy recovered candidate draft");
 assert.equal(await ev("plainBlocks(NoteBlocks.blocks())"),after);
 assert.equal(await ev("(async()=>{const n=await api('get',{id:note.id});return plainBlocks(n.blocks)})()"),after);
 assert.equal(await ev("localStorage.getItem('mnml-origin-fixture')"),"legacy");
 assert.equal(await ev(`(async()=>await (await (await navigator.storage.getDirectory()).getFileHandle("migration.fixture")).getFile().then(f=>f.text()))()`),"opaque media fixture");
 assert.equal(await ev("(async()=>!(await NotesLocal.all('drafts')).some(x=>x.payload.id===note.id))()"),true);
 console.log("PASS: host production origin 18764, v0.100 -> candidate -> v0.100; committed revisions 1–4, two offline drafts, localStorage, OPFS, rotated authentication");
}finally{
 ws?.close();browser?.kill();await stop();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
