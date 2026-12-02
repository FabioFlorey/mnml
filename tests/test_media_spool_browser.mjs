// Delayed export completion against real synthetic video files and editor controls.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-media-borders-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn("python3",["-u","-c","import server; http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler); port=http.server_port; server.HOSTS={f'127.0.0.1:{port}'}; print(port,flush=True); http.serve_forever()"],{stdio:["ignore","pipe","ignore"]});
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
 await send("Runtime.enable");await send("Network.enable");
 await send("Page.navigate",{url:origin+"/media/#video"});
 await sleep(600);
 const run=async()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const root=await navigator.storage.getDirectory();
  check(!!globalThis.FileSystemFileHandle?.prototype.createWritable,"OPFS writable support");
  const entries=async(dir=root)=>{const a=[];for await(const [n,h] of dir.entries())a.push(n);return a;};
  const until=async(fn,m)=>{for(let i=0;i<100;i++){if(await fn())return;await sleep(30);}throw Error(m);};
  const bytes=new Uint8Array(512*1024);bytes[0]=23;bytes[bytes.length-1]=91;
  const file=new File([bytes],"fixture.wav",{type:"audio/wav"});
  file.arrayBuffer=()=>{throw Error("Whole-file copy forbidden");};
  const disk=await MediaSpool.copy(file);
  check(MediaSpool.isDisk(disk),"Disk-backed file");check(disk.size===file.size&&disk.type===file.type&&disk.name===file.name,"File metadata preserved");
  const actual=new Uint8Array(await disk.arrayBuffer());check(actual[0]===23&&actual.at(-1)===91,"Exact bytes");
  const name=(await entries()).find(n=>n.startsWith("mnml-media-"));
  const dir=await root.getDirectoryHandle(name);
  check((await entries(dir)).length===1,"One physical file");
  const retained=await MediaSpool.copy(disk);check(retained===disk,"Avoid duplicate copy");
  MediaSpool.release(disk);check((await entries(dir)).length===1,"Retained revision not deleted");
  MediaSpool.release(retained);await until(async()=>!(await entries(dir)).length,"Released file removed");
  const response=await MediaSpool.response(new Response(new ReadableStream({start(c){c.enqueue(bytes);c.close();}}),{headers:{"Content-Type":"video/mp4","Content-Length":String(bytes.length)}}),"edited");
  check(MediaSpool.isDisk(response)&&response.size===bytes.length,"Stream response stored on disk");
  MediaSpool.release(response);await until(async()=>!(await entries(dir)).length,"Output removed");
  const controller=new AbortController();let writes=0;
  const cancelled=MediaSpool.response(new Response(new ReadableStream({pull(c){c.enqueue(bytes);if(++writes===2)controller.abort();}}),{headers:{"Content-Type":"video/mp4"}}),"cancelled",128*1024*1024,controller.signal);
  let failed=false;try{await cancelled;}catch(e){failed=e.name==="AbortError";}check(failed,"Cancel stops download");
  await until(async()=>!(await entries(dir)).length,"Partial file removed");
  try{await MediaSpool.response(new Response(bytes,{headers:{"Content-Type":"video/mp4"}}),"oversized",1024);throw Error("Size limit bypassed");}catch(e){check(e.message.includes("limit"),"Streaming size bound");}
  await until(async()=>!(await entries(dir)).length,"Oversized partial file removed");
  window.dispatchEvent(new Event("pagehide"));
  await until(async()=>!(await entries()).includes(name),"Session cleanup");
  return "PASS: real OPFS files, exact bytes, no whole-file picker copy, retained revisions, cancellation, size limits and pagehide cleanup";
 };
 console.log(await ev("("+run.toString()+")()"));
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);

}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
