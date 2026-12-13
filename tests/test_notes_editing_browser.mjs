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
 let seq=0,loaded=false,completed=null;const pending=new Map();
 /** Route CDP replies and wait for each fixture document before evaluating its result. */
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.method==="Page.loadEventFired")loaded=true;if(x.method==="Runtime.bindingCalled"&&x.params.name==="reportFixture")completed=JSON.parse(x.params.payload);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},10000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>(await send("Runtime.evaluate",{expression,returnByValue:true})).result.value;
 await send("Page.enable");await send("Runtime.enable");
 // Push completion from the fixture's own document. Polling Runtime.evaluate
 // while Chromium swaps renderers could leave the command in the old context.
 await send("Runtime.addBinding",{name:"reportFixture"});
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`
  addEventListener("DOMContentLoaded",()=>{
   const out=document.querySelector("#result");
   if(!out)return;
   const watch=new MutationObserver(report);
   function report(){
    const result=out.textContent;
    if(!result||result==="RUNNING")return;
    watch.disconnect();reportFixture(JSON.stringify({url:location.href,result}));
   }
   watch.observe(out,{subtree:true,characterData:true,childList:true});report();
  },{once:true});
 `});
 for(const [width,height,file] of [[393,873,"notes_editor.html"],[393,873,"notes_selection.html"],[393,873,"notes_audio.html"],[320,420,"notes_mobile.html"],[320,640,"notes_spacing.html"]].filter(x=>!process.argv[2]||x[2]===process.argv[2])){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:2.75,mobile:true,screenWidth:width,screenHeight:height});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  const url=pathToFileURL(path.resolve("tests",file)).href;
  loaded=false;completed=null;
  await send("Page.navigate",{url});
  for(let i=0;i<200&&!loaded;i++)await sleep(30);
  assert.ok(loaded,"Fixture load "+file);
  for(let i=0;i<150&&completed?.url!==url;i++)await sleep(50);
  assert.equal(completed?.url,url,"Fixture completion "+file);
  const result=completed.result;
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
   const point=selector=>ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});n.scrollIntoView({block:'center'});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
   const tap=async selector=>{const p=await point(selector);await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p]});await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await sleep(100);};
   const hold=async selector=>{const p=await point(selector);await sleep(100);await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p]});await sleep(700);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await sleep(150);};
   assert.equal(await ev("document.querySelector('#selection-tools .notes-toolbar-grip').hidden"),true,"Block actions move into selection actions");
   await tap('#selection-tools [aria-label="More selection actions"]');
   await tap('.block-menu [aria-label="Block actions"]');
   assert.equal(await ev("document.querySelector('.block-menu').hidden"),false);
   await tap('.block-menu [aria-label="Delete block"]');
   assert.equal(await ev("NoteBlocks.blocks().length"),1,"Delete text block from selection toolbar");
   await ev("NoteBlocks.load([{type:'text',runs:[{text:'Keep me',marks:[]}]},{type:'image',url:'https://example.invalid/image.png',size:'full'}]);");
   await hold('[data-type=image] .block-image button');
   assert.equal(await ev("document.querySelector('.block-menu').hidden"),false,"Hold on Load linked image opens actions");
   assert.equal(await ev("remoteLoads"),0,"Hold release does not load image");
   assert.equal(await ev("NoteBlocks.blocks().length"),2,"Hold release does not delete");
   await tap('.block-menu [aria-label="Delete block"]');
   assert.deepEqual(await ev("NoteBlocks.blocks().map(b=>b.type)"),["text"]);
   await ev("NoteBlocks.load([{type:'text',runs:[{text:'Keep me',marks:[]}]},{type:'image',asset:'picture',size:'full'}]);document.querySelector('.block-image img').style.minHeight='80px';document.querySelector('.block-image img').style.minWidth='80px'");
   await hold('[data-type=image] .block-image img');
   assert.equal(await ev("document.querySelector('.block-menu').hidden"),false,"Hold on actual image");
   await tap('.block-menu [aria-label="Small image"]');
   assert.equal(await ev("NoteBlocks.blocks()[1].size"),"small");
   await hold('[data-type=image] .block-image');
   await tap('.block-menu [aria-label="Delete block"]');
   assert.deepEqual(await ev("NoteBlocks.blocks().map(b=>b.type)"),["text"]);
   await ev("NoteBlocks.load([{type:'columns',columns:[[{type:'text',runs:[{text:'Left',marks:[]}]},{type:'image',url:'https://example.invalid/image.png',size:'medium'}],[{text:'Right',marks:[]}]]}]);");
   await hold('.note-column-media .block-image button');
   assert.equal(await ev("document.querySelector('.block-menu').hidden"),false,"Nested image hold");
   await tap('.block-menu [aria-label="Remove column item"]');
   assert.deepEqual(await ev("NoteBlocks.blocks()[0].columns.map(c=>c.map(x=>x.type||x.text))"),[["text"],["Right"]]);
   await ev("NoteBlocks.load([{type:'image',url:'https://example.invalid/image.png',size:'full'}]);");
   await tap('.block-image button');assert.equal(await ev("remoteLoads"),1,"Ordinary tap still loads");
   // Motion exceeding the hold threshold cancels contextual actions.
   const p=await point('.block-image button');await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p]});await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:p.x,y:p.y+35}]});await sleep(600);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await sleep(100);
   assert.equal(await ev("!document.querySelector('.block-menu:not([hidden])')"),true,"Scrolling does not open block actions");
   console.log("PASS: touch block actions during selection, image hold, legacy load hold, safe release, resize, deletion, nested item deletion, short tap and scroll cancellation");
  }

 }
}finally{
 ws?.close();if(browser){browser.kill();await new Promise(r=>{if(browser.exitCode!==null)r();else browser.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
