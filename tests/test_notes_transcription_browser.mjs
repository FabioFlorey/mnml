// Distinct consecutive recordings in the actual editor, with isolated storage and synthetic speech recognition.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-lesson-e2e-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws,server;
try{
 server=spawn("python3",["-u","-c",`
import pathlib,sys,server,uuid,io,base64,time,threading
from apps.planner import backend as notes, transcription
notes.DB=pathlib.Path(sys.argv[1])/'notes.sqlite3'
raw=pathlib.Path("tests/fixtures/silence.webm").read_bytes()
nid,first,second=[str(uuid.uuid4()) for _ in range(3)]
audio=lambda aid:{"type":"audio","asset":aid,"duration":200}
one=raw+b"first-fixture"
two=raw+b"second-fixture"
n=notes.action("save",{"id":nid,"revision":0,"title":"Two recordings","blocks":[audio(first)],"assets":[{"id":first,"mime":"audio/webm","data":base64.b64encode(one).decode()}]})
notes.save_recording({**n,"blocks":[audio(first),audio(second)]},second,io.BytesIO(two))
# Stub only speech recognition, not HTTP, storage or editor logic.
# Distinguish the actual bytes of each saved asset; reject overlap.
guard=threading.Lock()
def recognize(source,cancel=None,check_active=None):
    if not guard.acquire(blocking=False):raise ValueError("Unexpected concurrent inference")
    try:
        data=source.read_bytes() if isinstance(source,pathlib.Path) else source
        if data==one:text="First recording says alpha."
        elif data==two:text="Second recording says beta."
        else:raise ValueError("Incorrect audio bytes")
        with open(pathlib.Path(sys.argv[1])/"jobs.log","a") as f:f.write(text+chr(10))
        for _ in range(8):
            time.sleep(.075)
            transcription.check_cancel(cancel)
            if check_active:check_active()
        return text
    finally:guard.release()
transcription.transcribe=recognize
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(str(http.server_port)+" "+nid,flush=True)
http.serve_forever()
`,dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
 const [port,id]=await new Promise((resolve,reject)=>{server.stdout.once("data",d=>resolve(d.toString().trim().split(" ")));server.once("exit",()=>reject(Error("server exited")));});
 const origin="http://127.0.0.1:"+port;
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Chromium startup");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},15000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const until=async(expression,message)=>{for(let i=0;i<200;i++){if(await ev(expression))return;await sleep(40);}throw Error(message+"; "+await ev("document.querySelector('.audio-status')?.textContent||document.querySelector('#status')?.textContent"));};
 await send("Page.enable");await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});
 await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`
 window.awake=[];
 window.PeaNative={setNotesAwake(kind,on){awake.push({kind,on})}};
 `});
 await send("Page.navigate",{url:origin+"/planner/edit/?id="+id});
 await until("typeof ready!=='undefined'&&ready&&document.querySelectorAll('.audio-transcribe').length===2","two saved recordings");
 const click=i=>ev("document.querySelectorAll('.audio-transcribe')["+i+"].click()");
 const result=()=>ev("NoteBlocks.blocks().map(b=>b.type==='transcript'?b.runs.map(r=>r.text).join(''):b.type)");
 const jobs=async()=>{try{return (await fs.readFile(dir+"/jobs.log","utf8")).trim().split("\n");}catch{return [];}};
 const get=async()=>await (await fetch(origin+"/api/planner/get",{method:"POST",headers:{"X-Local-Planner":"1","Origin":origin,"Content-Type":"application/json"},body:JSON.stringify({id})})).json();
 const initial=await get(),first="First recording says alpha.",second="Second recording says beta.";
 assert.equal(initial.assets.length,2);
 assert.notEqual(initial.assets[0].id,initial.assets[1].id);
 // First result marks the note dirty, but must not block a second
 // already-saved recording. Neither request saves the note implicitly.
 await click(0);await until("document.querySelectorAll('.note-block[data-type=transcript]').length===1","first transcript");
 assert.equal(await ev("dirty"),true);
 await click(1);await until("document.querySelectorAll('.note-block[data-type=transcript]').length===2","second transcript without intervening save");
 assert.deepEqual(await result(),["audio",first,"audio",second]);
 assert.deepEqual(await jobs(),[first,second]);
 assert.equal((await get()).revision,initial.revision);
 assert.equal((await get()).blocks.length,2);
 // Reload the saved note in the same isolated profile to test two
 // requests submitted immediately one after the other.
 await ev("setFields(note);dirty=false;status('SAVED')");
 await ev("document.querySelectorAll('.audio-transcribe')[0].click();document.querySelectorAll('.audio-transcribe')[1].click()");
 assert.equal(await ev("document.querySelectorAll('.audio-transcript-status')[1].textContent"),"Queued");
 await until("document.querySelectorAll('.note-block[data-type=transcript]').length===2","queued distinct transcripts");
 assert.deepEqual(await result(),["audio",first,"audio",second]);
 assert.deepEqual(await jobs(),[first,second,first,second]);
 assert.equal((await get()).revision,initial.revision);
 // Cancel the second request while queued; it must never reach engine.
 await ev("setFields(note);dirty=false;status('SAVED')");
 await ev("document.querySelectorAll('.audio-transcribe')[0].click();document.querySelectorAll('.audio-transcribe')[1].click();document.querySelectorAll('.audio-transcribe')[1].click()");
 await until("document.querySelectorAll('.note-block[data-type=transcript]').length===1&&document.querySelectorAll('.audio-transcribe')[0].getAttribute('aria-label')==='Transcribe audio'","first finishes while queued second cancels");
 assert.deepEqual(await result(),["audio",first,"audio"]);
 assert.deepEqual(await jobs(),[first,second,first,second,first]);
 // Retry the canceled item; both results can then be explicitly saved.
 await click(1);await until("document.querySelectorAll('.note-block[data-type=transcript]').length===2","retry canceled recording");
 assert.deepEqual(await result(),["audio",first,"audio",second]);
 await until("awake.at(-1)?.on===false","wake lock released");
 assert.equal((await get()).revision,initial.revision);
 await ev("document.querySelector('#save-note').click()");
 await until("!dirty&&!saving&&note.revision>"+initial.revision,"manual save");
 const saved=await get();
 assert.deepEqual(saved.blocks.map(b=>b.type==="transcript"?b.runs.map(r=>r.text).join(""):b.type),["audio",first,"audio",second]);
 assert.deepEqual(saved.assets,initial.assets);
 console.log("PASS: actual Notes editor and HTTP/storage, distinct inline/streamed audio bytes, sequential dirty-note transcription, FIFO queue, cancellation and retry, manual save, unchanged assets");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
