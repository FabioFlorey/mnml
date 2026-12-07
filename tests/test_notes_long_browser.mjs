// End-to-end synthetic capture against an isolated loopback Notes database.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-lesson-e2e-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws,server;
try{
 server=spawn("python3",["-u","-c","import pathlib,sys,server; server.notes.DB=pathlib.Path(sys.argv[1])/'notes.sqlite3'; http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler); server.HOSTS={f'127.0.0.1:{http.server_port}'}; print(http.server_port,flush=True); http.serve_forever()",dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
 const port=await new Promise((resolve,reject)=>{server.stdout.once("data",d=>resolve(Number(d.toString().trim())));server.once("exit",()=>reject(Error("server exited")));});
 const origin="http://127.0.0.1:"+port;
 const fixture=(await fs.readFile("tests/fixtures/silence.webm")).toString("base64");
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
 window.PeaNative={setNotesAwake(){}};window.confirm=()=>true;
 Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}});
 let actualNow=performance.now.bind(performance);window.offset=0;Object.defineProperty(performance,"now",{value:()=>actualNow()+window.offset});
 window.MediaRecorder=class{static isTypeSupported(){return true;}constructor(){window.rec=this;this.state="inactive";}start(){this.state="recording";}stop(){this.state="inactive";this.ondataavailable({data:new Blob(["end"],{type:"audio/webm"})});this.onstop();}};
 window.sendFixture=()=>{const bytes=Uint8Array.from(atob("${fixture}"),c=>c.charCodeAt(0));rec.ondataavailable({data:new Blob([bytes,new Uint8Array(9*1024*1024)],{type:"audio/webm"})});};
 `});
 await send("Page.navigate",{url:origin+"/planner/edit/"});
 await until("!!document.querySelector('#blocks [contenteditable]')","editor");
 await ev("(()=>{const e=document.querySelector('#blocks [contenteditable]');e.textContent='/audio';e.dispatchEvent(new Event('input',{bubbles:true}));})()");
 await until("[...document.querySelectorAll('.block-menu button')].some(b=>b.getAttribute('aria-label')==='Audio note')","audio block menu");
 await ev("[...document.querySelectorAll('.block-menu button')].find(b=>b.getAttribute('aria-label')==='Audio note').click()");
 await until("!document.querySelector('.audio-dialog [aria-label=Record]')?.disabled&&!!document.querySelector('.audio-dialog')","dialog");
 await ev("document.querySelector('.audio-dialog [aria-label=Record]').click()");
 await until("window.rec?.state==='recording'","capture");
 await ev("window.offset=7200000;sendFixture()");
 await until("NotesLocal.recordingEntries().then(a=>a.some(x=>x.parts===1))","durable chunk");
 await ev("document.querySelector('.audio-dialog [aria-label=\"Stop recording\"]').click()");
 await until("!document.querySelector('.audio-dialog [aria-label=\"Save recording\"]')?.disabled&&!!document.querySelector('.audio-dialog')","preview");
 await ev("document.querySelector('.audio-dialog [aria-label=\"Save recording\"]').click()");
 await until("!document.querySelector('.audio-dialog')&&!!document.querySelector('.audio-block audio')","atomic upload");
 const id=await ev("new URL(location.href).searchParams.get('id')");
 const note=await (await fetch(origin+"/api/planner/get",{method:"POST",headers:{"X-Local-Planner":"1","Origin":origin,"Content-Type":"application/json"},body:JSON.stringify({id})})).json();
 assert.ok(note.assets[0].stream&&note.assets[0].size>8*1024*1024);
 assert.ok(note.blocks.some(b=>b.type==="audio"&&b.duration>=7200000));
 const audio=await ev("document.querySelector('.audio-block audio').src");assert.ok(audio.includes("/api/planner/audio/"));
 await send("Page.navigate",{url:origin+"/planner/edit/?id="+id});
 await until("!!document.querySelector('.audio-block audio')","reopen");
 console.log("PASS: real Notes editor, simulated 2-hour >9 MiB recording, atomic streaming save, metadata playback and reopen");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true});
}
