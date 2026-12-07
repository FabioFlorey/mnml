// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-appearance-"));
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
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:740,deviceScaleFactor:1,mobile:true});

 await send("Page.enable");
 await send("Network.setCacheDisabled",{cacheDisabled:true});
 await send("Page.addScriptToEvaluateOnNewDocument",{source:
  'window.PeaNative={setTheme:()=>{}};window.paintFrames=[];function record(){if(document.body)paintFrames.push({theme:document.documentElement.dataset.theme,background:getComputedStyle(document.documentElement).backgroundColor,icons:typeof AppIcons!=="undefined"});if(paintFrames.length<200)requestAnimationFrame(record)}requestAnimationFrame(record);'
 });
 await send("Page.navigate",{url:origin+"/"});await sleep(600);
 const modes=[
  ["light","rgb(245, 245, 245)","light",{}],
  ["dark","rgb(17, 17, 17)","dark",{}],
  ["monochrome","rgb(0, 0, 0)","monochrome",{}],
  ["custom","rgb(16, 32, 48)","custom",{version:3,custom:{background:"#102030",accent:"#ffffff"}}],
  ["preset","rgb(39, 40, 34)","custom",{version:3,preset:{name:"Monokai",background:"#272822",accent:"#a6e22e"}}]
 ];
 for(const [mode,color,theme,palette] of modes){
  await ev("localStorage.setItem('phone-monitor-theme',"+JSON.stringify(mode)+");localStorage.setItem('pea-appearance-v1',"+JSON.stringify(JSON.stringify(palette))+")");
  for(const page of ["/","/rss/settings/","/planner/","/tools/","/games/chance/","/codes/"]){
   await send("Page.navigate",{url:origin+page});
   for(let i=0;i<100;i++){if(await ev("document.readyState==='complete'&&typeof PeaAppearance!=='undefined'"))break;await sleep(40);}
   await sleep(100);
   const frames=await ev("paintFrames");
   assert.ok(frames.length>0,mode+" "+page+" captured frames");
   assert.ok(frames.every(f=>f.theme===theme&&f.background===color),mode+" "+page+" wrong root paint "+JSON.stringify(frames.filter(f=>f.theme!==theme||f.background!==color).slice(0,3)));
   assert.equal(await ev("PeaAppearance.current()"),mode);
  }
  console.log("PASS: "+mode+" first-paint palette on six pages");
 }
 console.log("PASS: 30 first-paint navigation combinations");
 for(const width of [320,393,900]){
  await send("Emulation.setDeviceMetricsOverride",{width,height:800,deviceScaleFactor:1,mobile:width<600});
  let reference;
  for(const page of ["/","/rss/","/planner/","/device/","/codes/","/media/","/settings/","/games/"]){
   await send("Page.navigate",{url:origin+page});
   for(let i=0;i<100;i++){if(await ev("document.readyState==='complete'&&!!document.querySelector('.app-section-heading')"))break;await sleep(40);}
   const box=await ev(`(async()=>{await document.fonts.ready;const row=document.querySelector('.app-section-heading'),heading=row.matches('h1')?row:row.querySelector('h1'),head=document.querySelector('body>header'),r=row.getBoundingClientRect();return {header:head.getBoundingClientRect().height,top:r.top,height:r.height,font:parseFloat(getComputedStyle(heading).fontSize)}})()`);
   if(!reference)reference=box;
   for(const key of ["header","top","height","font"])assert.ok(Math.abs(box[key]-reference[key])<=1,width+" "+page+" "+key+" "+JSON.stringify({box,reference}));
  }
 }
 console.log("PASS: launcher and seven app heading rows share geometry at three widths");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:740,deviceScaleFactor:1,mobile:true});
 await send("Page.navigate",{url:origin+"/rss/settings/"});
 for(let i=0;i<100;i++){if(await ev("document.readyState==='complete'&&typeof AppUI!=='undefined'"))break;await sleep(40);}
 const switches=await ev(`(()=>{const original=document.querySelector(".app-switch");
  const {row,input}=AppUI.switchField("Synthetic binary choice",{id:"fixture-switch",checked:true});
  document.querySelector("main").prepend(row);
  const dimensions=r=>{const t=r.querySelector(".app-switch-track"),b=t.getBoundingClientRect();return [Math.round(b.width),Math.round(b.height),r.getBoundingClientRect().height>=44]};
  const track=original.querySelector(".app-switch-track"),style=getComputedStyle(track);
  return {static:dimensions(original),dynamic:dimensions(row),role:input.getAttribute("role"),label:input.labels[0].textContent.trim(),trackHidden:track.getAttribute("aria-hidden")};
 })()`);
 assert.deepEqual(switches.static,switches.dynamic);
 assert.equal(switches.role,"switch");assert.equal(switches.label,"Synthetic binary choice");
 assert.equal(switches.trackHidden,"true");
 await ev("document.querySelector('#fixture-switch').focus()");
 await send("Input.dispatchKeyEvent",{type:"keyDown",key:" ",code:"Space",windowsVirtualKeyCode:32});
 await send("Input.dispatchKeyEvent",{type:"keyUp",key:" ",code:"Space",windowsVirtualKeyCode:32});
 assert.equal(await ev("document.querySelector('#fixture-switch').checked"),false);
 assert.equal(await ev("(()=>{const n=document.querySelector('#fixture-switch');n.disabled=true;n.click();return n.checked})()"),false);
 console.log("PASS: shared static/dynamic switch dimensions, accessibility, keyboard activation and disabled state");
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
