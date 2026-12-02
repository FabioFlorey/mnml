// Isolated Chromium profile, synthetic microphone/worklet/fetch, mobile touch.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";

const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-notes-live-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws;
try{
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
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
 for(const [width,height,file] of [[393,873,"notes_editor.html"],[393,873,"notes_selection.html"],[393,873,"notes_audio.html"],[320,420,"notes_mobile.html"],[320,640,"notes_spacing.html"]].filter(x=>!process.argv[2]||x[2]===process.argv[2])){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:2.75,mobile:true,screenWidth:width,screenHeight:height});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  const url=pathToFileURL(path.resolve("tests",file)).href;
  await send("Page.navigate",{url});
  let result;
  for(let i=0;i<150;i++){result=await ev("document.querySelector('#result')?.textContent");if(result&&result!=="RUNNING")break;await sleep(50);}
  assert.match(result||"",/^PASS/,file+": "+result);
  console.log("PASS",width+"x"+height,file,result);
  if(file==="notes_selection.html"){
   await ev("getSelection().removeAllRanges();document.querySelector('#blocks .block-text').blur()");
   const pt=await ev("(()=>{const n=document.querySelector('#blocks .block-text'),w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),t=w.nextNode(),r=document.createRange();r.setStart(t,1);r.setEnd(t,2);const b=r.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()");
   await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
   await sleep(700);
   await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await sleep(150);
   assert.equal(await ev("document.querySelector('#selection-tools').hidden"),false,"Touch hold exposes the formatting toolbar");
   assert.equal(await ev("getSelection().toString()"),"omega","Touch selects the actual word");
   const action=await ev("(()=>{const r=document.querySelector('#selection-tools [data-command=bold]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
   await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[action]});
   await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await sleep(150);
   assert.equal(await ev("NoteBlocks.blocks()[0].runs[0].marks.includes('bold')"),false,"Touch formatting toggles the selected mark");
   console.log("PASS: actual touch hold and toolbar action");
  }

 }
}finally{
 ws?.close();if(browser){browser.kill();await new Promise(r=>{if(browser.exitCode!==null)r();else browser.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
