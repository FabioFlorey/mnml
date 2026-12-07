// Exercise the actual NFC page with a simulated native bridge.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn,execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-nfc-ui-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,server,ws;
try{
 await fs.mkdir(dir+"/nfc");
 for(const name of ["nfc.css","nfc.js"])await fs.symlink(path.resolve("android/assets/nfc",name),dir+"/nfc/"+name);
 await fs.writeFile(dir+"/nfc/index.html",execFileSync("python3",["-c","from shared.views import render_view; import pathlib,sys; sys.stdout.buffer.write(render_view(pathlib.Path(\"android/assets/nfc/index.html\"),android=True))"]));
 await fs.symlink(path.resolve("shared"),dir+"/shared","dir");
 server=spawn("python3",["-u","-c","import http.server,os,sys; os.chdir(sys.argv[1]); s=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler); print(s.server_port,flush=True); s.serve_forever()",dir],{stdio:["ignore","pipe","ignore"]});
 const port=await new Promise((resolve,reject)=>{server.stdout.once("data",d=>resolve(Number(d.toString().trim())));server.once("exit",()=>reject(Error("server exited")));});
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Chromium startup");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},10000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const until=async(expression,message)=>{for(let i=0;i<100;i++){if(await ev(expression))return;await sleep(40);}throw Error(message);};
 await send("Page.enable");await send("Runtime.enable");await send("Page.bringToFront");await send("Emulation.setFocusEmulationEnabled",{enabled:true});
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`
 window.calls=[];window.confirm=window.prompt=()=>{throw Error("Native dialog regression")};
 const mk=(text,format="text")=>({tnf:1,type:btoa("T"),id:"",payload:btoa(text),data:btoa(JSON.stringify({text,format})),format,label:format,text,title:""});
 const message=records=>({records,data:btoa(JSON.stringify(records.map(r=>r.data))),size:records.reduce((n,r)=>n+atob(r.payload).length+4,0)});
 const describe=data=>message(JSON.parse(atob(data)).map(x=>{const r=JSON.parse(atob(x));return mk(r.text,r.format);}));
 window.fixture=message([mk("hello"),mk("second")]);
 window.PeaNative={readNfc(continuous,identifyOnly){calls.push(["read",continuous,identifyOnly]);peaNfcEvent("reading","Scan");},stopNfc(){calls.push(["stop"]);peaNfcEvent("idle","Stopped.");},
 ndefEncode(format,text,title){return JSON.stringify(message([mk(text,format)]));},
 ndefCombine(data){return JSON.stringify(describe(btoa(data)));},ndefDescribe(data){try{return JSON.stringify(describe(data));}catch{return JSON.stringify({error:"Invalid NDEF"});}},
 writeNdef(...args){calls.push(["write",...args]);peaNfcEvent("writing","Write");},emulateNdef(...args){calls.push(["emulate",...args]);peaNfcEvent("emulating","Ready");}};
 `});
 const answer=async(value=true)=>{
  await until("!!document.querySelector('.app-question[open]')","mnml question");
  if(value===false)await ev("document.querySelector('.app-question[open] [aria-label=Cancel]').click()");
  else{
   if(typeof value==="string")await ev("document.querySelector('.app-question[open] input').value="+JSON.stringify(value));
   await ev("document.querySelector('.app-question[open] button[type=submit]').click()");
  }

  await sleep(60);
 };
 for(const [width,height] of [[320,480],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:2.75,mobile:true});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  await send("Page.navigate",{url:"http://127.0.0.1:"+port+"/nfc/"});
  await until("typeof peaNfcEvent==='function'","NFC initialization");
  await ev("localStorage.removeItem('pea-nfc-library-v1')");
  await ev("location.hash='read'");await until("!document.querySelector('#read').hidden","Read panel");
  for(const theme of ["dark","light","monochrome"]){
   await ev("document.documentElement.dataset.theme="+JSON.stringify(theme));
   for(const [view,title] of [["read","Read"],["write","Write"],["emulate","Emulate"],["library","Library"]]){
    await ev("location.hash="+JSON.stringify(view));
    await until("document.querySelector('#nfc-view-title').textContent==="+JSON.stringify(title),"Visible title");
    assert.equal(await ev(`(()=>{const nav=document.querySelector(".nfc-nav"),h=document.querySelector("#nfc-view-title"),r=nav.getBoundingClientRect();return (matchMedia("(min-width:540px) and (max-height:520px) and (orientation:landscape)").matches?h.getBoundingClientRect().right<=r.left+1:h.getBoundingClientRect().bottom<=r.top+1)&&getComputedStyle(nav).borderTopWidth==="0px"&&getComputedStyle(nav).borderBottomWidth==="0px"&&[...nav.children].every(b=>b.tagName==="BUTTON"&&b.classList.contains("app-explain")&&b.getBoundingClientRect().width>=44&&b.getBoundingClientRect().height>=44)&&nav.querySelectorAll('[aria-current=page]').length===1&&document.documentElement.scrollWidth<=innerWidth+1;})()`),true);
    if(view==="write"||view==="emulate")assert.equal(await ev(`(()=>{const n=document.querySelector("#compose-operation").getBoundingClientRect();return n.height>=44&&n.bottom<=innerHeight+1})()`),true);
   }
  }
  await ev("document.documentElement.dataset.theme='dark';location.hash='read'");await until("!document.querySelector('#read').hidden","Read restored");
  await ev("document.querySelector('[data-view=write]').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true}))");
  await until("document.querySelector('#app-icon-help')?.open","Navigation purpose");
  assert.equal(await ev("document.querySelector('#nfc-view-title').textContent"),"Read");
  await ev("peaBack()");await until("!document.querySelector('#app-icon-help').open","Help dismissed");

  await ev("document.querySelector('#identify-only').checked=true;document.querySelector('#read-start').click()");
  assert.deepEqual(await ev("calls.at(-1)"),["read",false,true]);
  assert.equal(await ev("document.querySelector('#identify-only').disabled"),true);
  await ev("peaNfcEvent('result',JSON.stringify({uid:'F10203',kind:'NFC-A (MIFARE Classic 1K-compatible)',info:'Identifier length: 3 bytes; NDEF: Not checked (chip identification mode)'}))");
  assert.match(await ev("document.querySelector('#read-status').textContent"),/Detected.*MIFARE Classic/);
  assert.match(await ev("document.querySelector('#tag-info').value"),/Not checked/);
  assert.equal(await ev("document.querySelector('#read-edit').disabled"),true);
  assert.equal(await ev("document.querySelector('#identify-only').disabled"),false);
  await ev("document.querySelector('#read-clear').click();document.querySelector('#identify-only').checked=false");
  await ev("document.querySelector('#read-start').click()");
  await ev("peaNfcEvent('result',JSON.stringify({uid:'03',kind:'NFC-A',info:'NDEF: Not detected'+String.fromCharCode(10)+'Readable Type 2 memory (hex | ASCII)'+String.fromCharCode(10)+'Page 004: 41 42 43 44  |ABCD|'}))");
  assert.equal(await ev("document.querySelector('.nfc-memory').open"),true);
  assert.match(await ev("document.querySelector('.nfc-memory textarea').value"),/41 42 43 44/);
  assert.equal(await ev("document.querySelector('#tag-info').value"),"NDEF: Not detected");
  await ev("document.querySelector('#read-save').click()");await answer("Fixture saved");
  assert.match(await ev("JSON.parse(localStorage.getItem('pea-nfc-library-v1'))[0].info"),/Page 004/);
  await ev("localStorage.removeItem('pea-nfc-library-v1');location.reload()");
  await until("typeof peaNfcEvent==='function'&&calls.length===0","Reload");
  await ev("document.querySelector('#read-clear').click()");
  await ev("location.hash='write'");await until("!document.querySelector('#compose').hidden","Compose page");
  await until("!!document.querySelector('#ndef-format+.app-selection button')","JS selection");
  assert.equal(await ev("document.querySelector('#ndef-format').getClientRects().length"),0);
  await ev("document.querySelector('#ndef-format+.app-selection button').click()");
  await until("!!document.querySelector('.app-choice-dialog[open]')","NDEF format dialog");
  const original=await ev("document.querySelector('#ndef-format').value");
  await ev("peaBack()");await sleep(60);
  assert.equal(await ev("document.querySelector('#ndef-format').value"),original);
  await ev("const nf=document.querySelector('#ndef-format');nf.value='url';nf.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#ndef-text').focus()");
  await sleep(180);
  assert.deepEqual(await ev("(()=>{const f=document.querySelector('#ndef-text');return [f.value,f.inputMode,f.selectionStart,document.querySelector('#add-record').disabled]})()"),["https://","url",8,true]);
  await ev("document.querySelector('#ndef-format').value='text';document.querySelector('#ndef-format').dispatchEvent(new Event('change',{bubbles:true}))");
  assert.equal(await ev("document.querySelector('#ndef-text').value"),"");

  await ev("location.hash='read'");await until("!document.querySelector('#read').hidden","Read page");

  await ev("document.querySelector('#continuous').checked=true;document.querySelector('#read-start').click()");
  assert.deepEqual(await ev("calls.at(-1)"),["read",true,false]);
  assert.equal(await ev("document.querySelector('#read-stop').disabled"),false);
  await ev("peaNfcEvent('scan',JSON.stringify({uid:'01',kind:'NFC-A',info:'NDEF: Not available'}))");
  await ev("peaNfcEvent('scan',JSON.stringify({uid:'02',kind:'NFC-A',info:'NDEF message',message:fixture}))");
  await ev("peaNfcEvent('scan',JSON.stringify({uid:'02',kind:'NFC-A',info:'NDEF message',message:fixture}))");
  assert.equal(await ev("document.querySelector('#scan-history').options.length"),2);
  assert.equal(await ev("document.querySelectorAll('#read-records article').length"),2);
  await ev("document.querySelector('#read-records details').open=true");
  await until("document.querySelector('#read-records details textarea')?.value.includes('68 65 6C 6C 6F')","hex view");
  await ev("document.querySelector('#read-stop').click();document.querySelector('#read-save').click()");await answer("Fixture saved");
  assert.equal(await ev("JSON.parse(localStorage.getItem('pea-nfc-library-v1')).length"),1);
  await ev("document.querySelector('#read-edit').click()");
  await until("!document.querySelector('#write-options').hidden","Write tab");
  assert.equal(await ev("document.querySelectorAll('#compose-records article').length"),2);
  await ev("document.querySelector('#compose-records button[aria-label=\"Move record down\"]').click()");
  assert.equal(await ev("document.querySelector('#compose-records .nfc-record-text').textContent"),"second");
  await ev("document.querySelector('#compose-records button[aria-label=\"Edit record\"]').click();document.querySelector('#ndef-text').value='edited';document.querySelector('#ndef-text').dispatchEvent(new Event('input'));document.querySelector('#add-record').click()");
  assert.equal(await ev("document.querySelector('#compose-records .nfc-record-text').textContent"),"edited");
  await ev("document.querySelector('#ndef-text').value='third';document.querySelector('#ndef-text').dispatchEvent(new Event('input'));document.querySelector('#add-record').click()");
  assert.equal(await ev("document.querySelectorAll('#compose-records article').length"),3);
  await ev("document.querySelector('#replace-existing').checked=true;document.querySelector('#compose-start').click()");
  await answer(false);assert.equal(await ev("calls.filter(c=>c[0]==='write').length"),0,"declined overwrite");
  await ev("document.querySelector('#replace-existing').checked=false;document.querySelector('#compose-start').click()");
  assert.deepEqual(await ev("calls.at(-1).slice(2)"),[false,false]);
  assert.equal(await ev("document.querySelector('#ndef-text').disabled"),true);
  await ev("peaNfcEvent('idle','Written and verified.')");
  assert.equal(await ev("document.querySelector('#compose-status').textContent"),"Written and verified.");
  await ev("document.querySelector('#replace-existing').checked=true;document.querySelector('#format-tag').checked=true;document.querySelector('#compose-start').click()");
  await answer(true);await answer(true);await until("calls.at(-1)[0]==='write'","confirmed write");assert.deepEqual(await ev("calls.at(-1).slice(2)"),[true,true]);
  await ev("location.hash='emulate'");
  await until("document.querySelector('#write-options').hidden&&!document.querySelector('#compose-start').disabled","Emulate tab");
  assert.equal(await ev("calls.at(-1)[0]"),"stop");
  await ev("document.querySelector('#compose-start').click()");
  assert.equal(await ev("calls.at(-1)[0]"),"emulate");
  await ev("peaAppBack();location.hash='library'");
  await until("!document.querySelector('#library').hidden","library");
  assert.equal(await ev("document.querySelectorAll('#saved-tags article').length"),1);
  await send("Page.reload");
  await until("typeof peaNfcEvent==='function' && document.querySelectorAll('#saved-tags article').length===1","saved library persists on reload");
  assert.equal(await ev("document.querySelectorAll('#saved-tags button').length"),1,"Single tap target per saved item");
  const openSaved=async()=>{
   await ev("document.querySelector('.nfc-library-row').scrollIntoView({block:'center'})");await sleep(150);
   const pt=await ev("(()=>{const n=document.querySelector('.nfc-library-row'),r=n.getBoundingClientRect();for(let y=Math.max(2,r.top+2);y<Math.min(innerHeight-2,r.bottom-2);y+=4){const x=r.x+r.width/2;if(n.contains(document.elementFromPoint(x,y)))return {x,y};}throw Error('Saved row outside tappable viewport')})()");
   await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
   await sleep(650);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await until("!!document.querySelector('.nfc-saved-actions[open]')","Saved item hold");
   assert.equal(await ev("location.hash"),"#library");
  };
  await openSaved();await ev("peaBack()");await until("!document.querySelector('.nfc-saved-actions[open]')","Back dismisses menu");
  await ev("document.querySelector('.nfc-library-row').click()");
  await until("location.hash==='#read'","Tap inspects saved item");
  await ev("location.hash='library'");await until("!document.querySelector('#library').hidden","Return to library");
  await openSaved();
  await ev("window.exported=null;AppUI.download=async(blob,name)=>{exported={name,data:btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))};return true;};document.querySelector('.nfc-saved-actions button[aria-label=\"Export saved item\"]').click()");
  await until("exported!==null","binary export");
  assert.deepEqual(await ev("exported"),{name:"tag.ndef",data:await ev("fixture.data")});

  await openSaved();
  await ev("document.querySelector('.nfc-saved-actions button[aria-label=\"Use saved NDEF in editor\"]').click()");
  await until("location.hash==='#write'","reopen saved tag");
  assert.equal(await ev("document.querySelectorAll('#compose-records article').length"),2);
  await ev("document.querySelector('#ndef-text').value='unfinished';document.querySelector('#ndef-text').dispatchEvent(new Event('input'));peaBack()");
  await answer(false);assert.equal(await ev("document.querySelector('#ndef-text').value"),"unfinished");
  await ev("peaBack()");await answer(true);assert.equal(await ev("document.querySelector('#ndef-text').value"),"");
  assert.equal(await ev("location.hash"),"#write");
  await ev("peaNfcEvent('suspended','')");

  assert.equal(await ev("document.querySelectorAll('#compose-records article').length"),2);
  await ev("const f=new File([Uint8Array.from(atob(fixture.data),c=>c.charCodeAt(0))],'test.ndef',{type:'application/octet-stream'});const dt=new DataTransfer();dt.items.add(f);document.querySelector('#ndef-file').files=dt.files;document.querySelector('#ndef-file').dispatchEvent(new Event('change'))");
  await answer(true);await until("document.querySelector('#compose-status').textContent.startsWith('Imported 2')","NDEF import");
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
  await ev("location.hash='library'");
  await until("!document.querySelector('#library').hidden","library");
  await openSaved();
  await ev("document.querySelector('.nfc-saved-actions button[aria-label=\"Delete saved item\"]').click()");
  await answer(true);assert.equal(await ev("JSON.parse(localStorage.getItem('pea-nfc-library-v1')).length"),0);
  console.log("PASS",width+"x"+height,"continuous scan, hex, multi-record editing, import, saved library and write/emulation");
 }
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
