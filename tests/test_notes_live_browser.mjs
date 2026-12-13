// Isolated Chromium profile, synthetic microphone/worklet/fetch, mobile touch.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";

const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-notes-live-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws,closed;
try{
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 /** Track Chromium and its streams even if startup fails before CDP connects. */
 closed=new Promise(/** Resolve when the profile owner closes its stdio. */ resolve=>browser.once("close",resolve));
 let port;
 for(let i=0;i<100;i++){try{port=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(port,"Chromium startup");
 const pages=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},10000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>(await send("Runtime.evaluate",{expression,returnByValue:true})).result.value;
 await send("Page.enable");await send("Runtime.enable");
 for(const [width,height,file] of [[393,873,"notes_live.html"],[873,393,"notes_live.html"],[393,873,"notes_audio.html"],[393,873,"notes_long.html"]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:2.75,mobile:true,screenWidth:width,screenHeight:height});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  const url=pathToFileURL(path.resolve("tests",file)).href;
  await send("Page.navigate",{url});
  let result;
  for(let i=0;i<150;i++){result=await ev("document.querySelector('#result')?.textContent");if(result&&result!=="RUNNING")break;await sleep(50);}
  assert.match(result||"",/^PASS/,file+": "+result);
  console.log("PASS",width+"x"+height,file,result);
 }
}finally{
 if(browser){
  if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify({id:900000,method:"Browser.close"}));
  else browser.kill();
  /** Bound shutdown when a browser stops responding to CDP. */
  const fallback=setTimeout(/** Terminate only this test process. */ ()=>browser.kill("SIGKILL"),4000);
  await closed;clearTimeout(fallback);ws?.close();
 }
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:120});
}
