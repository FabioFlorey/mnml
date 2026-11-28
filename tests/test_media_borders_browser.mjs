// Verify that media controls and focus outlines are inside the scrolling workspace.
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
 for(const [width,height,dpr,mobile] of [[320,480,3,true],[393,740,2.75,true],[412,915,2.625,true],[740,393,2.75,true],[1024,768,1.25,false],[1280,900,1,false]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:dpr,mobile});
  await send("Page.navigate",{url:origin+"/media/#links"});
  await sleep(350);
  console.log(await ev("("+ (async function(){
   const $=id=>document.getElementById(id),sleep=ms=>new Promise(r=>setTimeout(r,ms));
   const workspace=$("media-workspace");
   const check=(node)=>{
    const r=node.getBoundingClientRect(),clip=workspace.getBoundingClientRect(),s=getComputedStyle(node);
    if(r.left<clip.left+3||r.right>clip.right-3)throw Error(node.id+" clipped or insufficient focus clearance: "+JSON.stringify({left:r.left-clip.left,right:clip.right-r.right,width:r.width}));
    if(parseFloat(s.borderLeftWidth)<=0||parseFloat(s.borderRightWidth)<=0)throw Error(node.id+" missing side border");
    node.focus({preventScroll:true});
    const y=r.top+r.height/2;
    if(y>=clip.top&&y<clip.bottom&&y>=0&&y<innerHeight){
     for(const x of [r.left+.5,r.right-.5])if(document.elementFromPoint(x,y)!==node)throw Error(node.id+" side not hit-testable");
    }
    node.blur();
   };
   await document.fonts.ready;
   const url=$("media-link-url");
   url.value="https://example.invalid/"+"x".repeat(2000);
   check(url);
   $("media-link-cancel").hidden=false;
   check(url);
   $("media-link-cancel").hidden=true;
   location.hash="settings";
   for(let i=0;i<60&&$("settings").hidden;i++)await sleep(25);
   if($("settings").hidden)throw Error("Settings failed to open");
   for(const node of $("settings").querySelectorAll('input:not([type=checkbox]),select')){
    node.scrollIntoView({block:"center",inline:"nearest"});
    check(node);
   }
   if(workspace.scrollWidth>workspace.clientWidth+1||Math.abs(workspace.scrollLeft)>1)throw Error("Horizontal scroll in workspace");
   return "PASS "+innerWidth+"x"+innerHeight+" DPR "+devicePixelRatio+": URL and settings borders";
  }).toString()+")()"));
 }
 await send("Page.navigate",{url:origin+"/media/#images"});await sleep(500);
 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),assert=(ok,message)=>{if(!ok)throw Error(message);};
  const calls=[],released=[],opened=[];
  window.PeaNative={armMediaCapture:(...a)=>{calls.push(a);return true;},releaseMediaCapture:name=>released.push(name)};
  for(const kind of ["image","video"]){
   const picker=$(kind+"-capture-file");let launched=false;picker.click=()=>{launched=true;};
   MediaSources.open(kind);$("capture-"+kind).click();
   assert(launched&&calls.at(-1)[0]===kind&&!$("camera-capture-dialog").open,"Native capture not selected: "+kind);
   assert(calls.at(-1)[1]>0&&calls.at(-1)[2]>0,"Capture limits missing");
   if(kind==="image")MediaImports.image=async f=>{opened.push(f.name);};
   else MediaImports.chooseVideo=async(f,mode)=>{assert(mode==="video","Wrong video mode");opened.push(f.name);};
   const name=kind==="image"?"capture-fixture.jpg":"capture-fixture.mp4",transfer=new DataTransfer();
   transfer.items.add(new File(["fixture"],name,{type:kind==="image"?"image/jpeg":"video/mp4"}));
   picker.files=transfer.files;picker.dispatchEvent(new Event("change"));
   await new Promise(r=>setTimeout(r,25));
   assert(opened.at(-1)===name&&released.at(-1)===name&&picker.value==="","Capture import/cleanup: "+kind);
  }
  return "PASS: native photo/video capture routing, limits, import callback and cleanup";
 }).toString()+")()"));
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
