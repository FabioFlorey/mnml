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
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 await send("Page.navigate",{url:origin+"/media/#audio"});await sleep(600);
 const run=async()=>{
  const $=id=>document.getElementById(id),sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,m)=>{for(let i=0;i<200;i++){if(fn())return;await sleep(40);}throw Error(m+" | "+$("audio-wave-status").textContent);};
  const samples=16000,raw=new ArrayBuffer(44+samples*4),d=new DataView(raw),str=(o,v)=>{for(let i=0;i<v.length;i++)d.setUint8(o+i,v.charCodeAt(i));};
  str(0,"RIFF");d.setUint32(4,raw.byteLength-8,true);str(8,"WAVE");str(12,"fmt ");d.setUint32(16,16,true);
  d.setUint16(20,1,true);d.setUint16(22,2,true);d.setUint32(24,8000,true);d.setUint32(28,32000,true);d.setUint16(32,4,true);d.setUint16(34,16,true);
  str(36,"data");d.setUint32(40,samples*4,true);
  for(let i=0;i<samples;i++){const v=Math.round((i<8000?3000:24000)*Math.sin(i*Math.PI/8));d.setInt16(44+i*4,v,true);d.setInt16(46+i*4,-v,true);}
  const file=new File([raw],"fixture.wav",{type:"audio/wav"});
  let requests=0,responseBins=null,decoded=0;
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(Ctx)Ctx.prototype.decodeAudioData=()=>{decoded++;throw Error("Whole decoded buffer forbidden");};
  const real=window.fetch;
  window.fetch=async(...args)=>{
   const response=await real(...args);
   if(String(args[0]).endsWith("/api/media/waveform")){
    requests++;check(response.ok,"Native waveform response");
    responseBins=(await response.clone().json()).bins;
   }
   return response;
  };
  check(await MediaImports.audio(file,true),"Audio import");
  await until(()=>responseBins&&$("audio-wave-status").textContent==="","Waveform rendered");
  check(requests===1&&decoded===0,"No whole-file browser decode");
  check(responseBins.length===960&&Math.abs(responseBins[0]+3000/32768)<.0001&&Math.abs(responseBins[959]-24000/32768)<.0001,"Exact signed peak bins");
  check(Math.abs($("audio-preview").duration-2)<.01,"Original timeline duration");
  console.log("PASS: real audio editor, server waveform, signed stereo peaks, original duration, no Web Audio decode");
  return true;
 };
 assert.equal(await ev("("+run.toString()+")()"),true);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);

}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
