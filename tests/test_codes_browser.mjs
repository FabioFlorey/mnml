// Run on a machine with Chromium, Node.js and Python: node tests/test_codes_browser.mjs
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-codes-"));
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
 await send("Page.navigate",{url:origin+"/codes/"});
 await sleep(900);
 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),sleep=ms=>new Promise(r=>setTimeout(r,ms)),assert=(ok,message)=>{if(!ok)throw Error(message);};
  async function wait(fn,message){for(let i=0;i<180;i++){if(fn())return;await sleep(40);}throw Error(message);}
  await wait(()=>typeof CodeTools!=="undefined","Code engine unavailable");
  const samples={qrcode:"Caffè — 日本語 🔑",code128:"abc-12345",code39:"ABC-12345",ean13:"4006381333931",ean8:"12345670",upca:"036000291452",interleaved2of5:"12345678901234",datamatrix:"Local data 123",pdf417:"Local PDF417 123",azteccode:"Local Aztec 123"};
  const decoded=[];
  for(const [format,text] of Object.entries(samples)){
   const canvas=document.createElement("canvas");
   CodeTools.generate(canvas,format,text,"M");
   const value=CodeTools.decode(canvas);
   assert(value&&(format==="upca"?value.text==="0"+text&&value.alternate?.text===text:value.text===text),format+" round trip: "+JSON.stringify(value));
   decoded.push(format);
  }
  const retail=document.createElement("canvas"),retailText="0123456789012";
  // A synthetic zero-prefixed GTIN, equivalent to UPC-A, not personal data.
  CodeTools.generate(retail,"ean13",retailText);
  const gtin=CodeTools.decode(retail);
  assert(gtin?.text===retailText&&gtin.format==="ean13"&&gtin.alternate?.text===retailText.slice(1),"Leading zero lost");
  const retailFile=new DataTransfer();
  retailFile.items.add(new File([await new Promise(r=>retail.toBlob(r,"image/png"))],"retail.png",{type:"image/png"}));
  $("scan-file").files=retailFile.files;$("scan-file").dispatchEvent(new Event("change"));
  await wait(()=>$("scan-text").value===retailText,"Retail scan not preserved");
  assert(!$("scan-retail-row").hidden,"Representation choice missing");
  $("scan-retail").value="upca";$("scan-retail").dispatchEvent(new Event("change"));
  assert($("scan-text").value===retailText.slice(1),"UPC representation");
  $("scan-retail").value="ean13";$("scan-retail").dispatchEvent(new Event("change"));
  assert($("scan-text").value===retailText,"EAN representation");
  assert(window.peaBack()&&$("scan-result").hidden,"Back should clear scan result");
  assert(!CodeTools.decode(document.createElement("canvas")),"Blank canvas decoded");
  let rejected=false;try{CodeTools.options("ean13","4006381333932");}catch{rejected=true;}assert(rejected,"Bad checksum accepted");
  const png=document.createElement("canvas");CodeTools.generate(png,"qrcode","PEA local scan","H");
  const blob=await new Promise(r=>png.toBlob(r,"image/png"));
  assert(!$("source-camera").hidden&&!$("source-file").hidden,"Direct scan actions");
  const dt=new DataTransfer();dt.items.add(new File([blob],"code.png",{type:"image/png"}));
  $("scan-file").files=dt.files;$("scan-file").dispatchEvent(new Event("change"));
  await wait(()=>$("scan-text").value==="PEA local scan","File import failed: "+$("scan-status").textContent);
  $("scan-generate").click();
  await wait(()=>!$("code-save").disabled,"Generation failed: "+$("code-status").textContent);
  assert(CodeTools.decode($("code-preview")).text==="PEA local scan","Generated preview mismatch");
  $("code-format-open").click();
  assert($("code-format-dialog").open&&$("code-format-gallery").children.length===10,"Visual format gallery");
  const tiles=[...$("code-format-gallery").querySelectorAll("button")];
  assert(tiles.every(b=>{const c=b.querySelector("canvas");const d=CodeTools.decode(c);return d&&d.format&&(d.format===b.dataset.format||d.alternate?.format===b.dataset.format)}),"Every sample is a real code");
  assert($("code-format-gallery").querySelector('[data-format=qrcode]').getAttribute("aria-pressed")==="true","Current format marked");
  $("code-format-gallery").querySelector('[data-format=code128]').click();
  await wait(()=>!$("code-save").disabled,"Visual selection generates");
  assert($("code-format").value==="code128"&&$("code-format-label").textContent==="Code 128"&&$("code-text").value==="PEA local scan","Format selected without changing content");
  assert($("code-format-gallery").childElementCount===0&&tiles.every(b=>b.querySelector("canvas").width===1),"Gallery released");
  $("code-format-open").click();$("code-format-gallery").querySelector('[data-format=qrcode]').click();
  await wait(()=>!$("code-save").disabled,"Restore QR");
  $("code-format-open").click();assert(window.peaBack(),"Back closes format picker");await wait(()=>$("code-format-gallery").childElementCount===0,"Back releases format gallery");

  $("code-enlarge").click();assert($("code-fullscreen").open&&$("code-preview").parentNode===$("generate-stage")&&$("code-full-preview").width>1,"QR full screen");
  assert($("code-rotate").getAttribute("aria-pressed")==="false","QR stays upright");
  assert(window.peaBack(),"Back closes enlarged QR");await sleep(60);
  $("code-format").value="ean13";$("code-text").value="4006381333931";$("code-text").dispatchEvent(new Event("input"));
  await wait(()=>!$("code-save").disabled,"Generate EAN-13");
  const original=$("code-preview").toDataURL(),normal=$("code-preview").getBoundingClientRect(),originalStyle=$("code-preview").getAttribute("style");
  $("code-preview").click();await sleep(60);
  const expanded=$("code-full-preview").getBoundingClientRect();
  assert($("code-rotate").getAttribute("aria-pressed")==="true","Barcode enlarged vertically");
  assert(expanded.height>normal.width,"Vertical view uses longer dimension");
  assert(expanded.height<=$("code-full-stage").clientHeight&&expanded.width<=$("code-full-stage").clientWidth,"Fits viewport");
  $("code-rotate").click();assert($("code-rotate").getAttribute("aria-pressed")==="false","Rotate horizontal");
  $("code-full-close").click();assert($("code-preview").toDataURL()===original,"PNG and source canvas unchanged");
  function normalPreview(){
   const p=$("code-preview"),full=$("code-full-preview"),rect=p.getBoundingClientRect();
   assert(p.parentNode===$("generate-stage")&&p.getAttribute("style")===originalStyle&&getComputedStyle(p).transform==="none","Original canvas never rotated or reparented");
   assert(Math.abs(rect.width-normal.width)<1&&Math.abs(rect.height-normal.height)<1,"Original layout restored");
   assert(!$("code-fullscreen").open&&full.width===1&&full.height===1&&$("code-rotate").getAttribute("aria-pressed")==="false","Fullscreen state and memory cleared");
  }
  normalPreview();
  for(let i=0;i<6;i++){
   $("code-enlarge").click();assert($("code-rotate").getAttribute("aria-pressed")==="true","Default vertical on every open");
   if(i%2)$("code-rotate").click();
   assert($("code-preview").getAttribute("style")===originalStyle,"Source style unchanged while fullscreen");
   if(i%3===0)window.peaBack();else if(i%3===1)$("code-full-close").click();else $("code-fullscreen").dispatchEvent(new Event("cancel",{cancelable:true}));
   normalPreview();
  }
  $("code-enlarge").click();window.dispatchEvent(new Event("pagehide"));assert(!$("code-fullscreen").open&&$("code-full-preview").width===1&&$("code-preview").width===1,"Page exit releases both canvases");
  // Pagehide also releases the generator, so regenerate its preview for
  // later checks when the synthetic page resumes.
  window.dispatchEvent(new Event("pageshow"));
  $("code-text").dispatchEvent(new Event("input"));await wait(()=>!$("code-save").disabled,"Regenerated preview");

  $("code-text").value="PEA local scan";$("code-text").dispatchEvent(new Event("input"));
  await wait(()=>$("code-status").textContent.length>0,"Invalid input not reported");
  assert($("code-save").disabled,"Invalid preview downloadable");
  location.hash="scan";await wait(()=>$("generate").hidden,"Tab switch");assert($("code-preview").width===1&&$("code-preview").height===1,"Hidden preview released");
  $("scan-clear").click();
  let track;
  navigator.mediaDevices.getUserMedia=async()=>{
   const camera=document.createElement("canvas");camera.width=640;camera.height=480;
   const g=camera.getContext("2d");g.fillStyle="white";g.fillRect(0,0,640,480);g.imageSmoothingEnabled=false;g.drawImage(png,170,90,300,300);
   const stream=camera.captureStream(10);track=stream.getVideoTracks()[0];
   return stream;
  };
  $("source-camera").click();
  await wait(()=>$("scan-text").value==="PEA local scan","Camera scan failed: "+$("scan-status").textContent);
  assert(track.readyState==="ended"&&$("scan-video").srcObject===null,"Camera not released");
  // Saving is explicit: scanning alone must not create persistent records.
  const key="pea-code-cards-v1";
  assert(!localStorage.getItem(key),"Scan was stored automatically");
  $("scan-card").click();assert($("card-editor").open&&$("card-text").value==="PEA local scan","Scan to card");
  $("card-format-open").click();assert($("code-format-dialog").open&&$("card-editor").open,"Card picker above editor");
  $("code-format-gallery").querySelector('[data-format=datamatrix]').click();
  assert($("card-format-label").textContent==="Data Matrix"&&$("card-format").value==="datamatrix"&&$("card-text").value==="PEA local scan","Card format selection");
  $("card-format-open").click();assert(window.peaBack(),"Back from card format gallery");await sleep(60);
  assert($("card-editor").open&&$("code-format-gallery").childElementCount===0,"Card editor retained");

  $("card-name").value="Scan fixture";$("card-store").click();
  await wait(()=>location.hash==="#cards"&&!$("cards").hidden,"Cards tab not open");
  assert(JSON.parse(localStorage.getItem(key)).cards.length===1,"Card not saved");
  $("folder-new").click();assert(document.querySelector(".app-question[open]"),"Folder dialog missing");
  document.querySelector(".app-question input").value="Loyalty";document.querySelector(".app-question button[type=submit]").click();
  await wait(()=>JSON.parse(localStorage.getItem(key)).folders.length===1,"Folder not saved");
  const folder=JSON.parse(localStorage.getItem(key)).folders[0];
  assert($("card-folder-title").textContent==="Loyalty"&&!$("card-up").hidden,"Folder not opened");
  $("card-up").click();const folderRow=$("card-list").querySelector("[data-folder]");
  assert(folderRow&&folderRow.dataset.folder===folder.id,"Folder visible at root");assert(!$( "card-list").querySelector(".card-folder-row>button.icon-only"),"No duplicate folder context trigger");
  folderRow.dispatchEvent(new PointerEvent("pointerdown",{isPrimary:true,button:0,clientX:10,clientY:10,bubbles:true}));
  await wait(()=>$("card-context").open,"Hold opens folder options");
  folderRow.dispatchEvent(new PointerEvent("pointerup",{isPrimary:true,button:0,bubbles:true}));
  folderRow.dispatchEvent(new MouseEvent("click",{bubbles:true,detail:1,cancelable:true}));
  assert($("card-up").hidden,"Held folder must not open");
  $("card-context-close").click();await sleep(50);
  folderRow.dispatchEvent(new PointerEvent("pointerdown",{isPrimary:true,button:0,clientX:10,clientY:10,bubbles:true}));
  folderRow.dispatchEvent(new PointerEvent("pointerup",{isPrimary:true,button:0,bubbles:true}));
  folderRow.click();assert(!$("card-up").hidden,"Tap opens folder");

  $("card-new").click();assert(!$("card-folder-row").hidden&&$("card-folder").value===folder.id,"Visible destination inherits current folder");$("card-name").value="Fidaty fixture";$("card-format").value="ean13";$("card-text").value="4006381333931";$("card-store").click();
  await wait(()=>$("card-list").children.length===1,"Card not filed");
  $("card-list").firstElementChild.click();
  assert($("card-display").open&&CodeTools.decode($("card-preview")).text==="4006381333931","Saved barcode cannot be decoded");
  $("card-preview").click();assert($("code-fullscreen").open&&$("code-rotate").getAttribute("aria-pressed")==="true","Saved card enlarges vertically");
  const savedStyle=$("card-preview").getAttribute("style"),savedPNG=$("card-preview").toDataURL();
  assert(window.peaBack(),"Back from enlarged card");assert($("card-display").open&&$("card-preview").parentElement.classList.contains("card-code"),"Return to saved card");
  assert($("card-preview").getAttribute("style")===savedStyle&&$("card-preview").toDataURL()===savedPNG&&getComputedStyle($("card-preview")).transform==="none","Saved card source unmodified");
  assert($("code-full-preview").width===1,"Saved fullscreen buffer released");
  $("card-display-actions").querySelector("summary").click();$("card-change").click();await sleep(50);$("card-name").value="Updated fixture";$("card-store").click();
  await wait(()=>$("card-list").textContent.includes("Updated fixture"),"Card editing failed");
  $("card-folder-title").dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));
  assert($("card-context").open,"Folder hold options missing");
  $("card-context-actions").querySelector('[aria-label="Rename"]').click();
  await wait(()=>!!document.querySelector(".app-question[open]"),"Rename dialog");
  document.querySelector(".app-question input").value="Cards";document.querySelector(".app-question button[type=submit]").click();
  await wait(()=>JSON.parse(localStorage.getItem(key)).folders[0].name==="Cards","Folder rename failed");
  assert(JSON.parse(localStorage.getItem(key)).folders[0].name==="Cards","Folder rename failed");
  $("card-folder-title").dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));
  $("card-context-actions").querySelector('[aria-label="Delete"]').click();
  await wait(()=>!!document.querySelector(".app-question[open]"),"Delete folder dialog");
  document.querySelector(".app-question button[type=submit]").click();
  await wait(()=>JSON.parse(localStorage.getItem(key)).folders.length===0,"Folder not deleted");
  assert(JSON.parse(localStorage.getItem(key)).cards.every(c=>c.folder===""),"Folder deletion lost card");
  $("card-search").value="Updated";$("card-search").dispatchEvent(new Event("input"));
  assert($("card-list").children.length===1,"Search failed");
  $("card-list").firstElementChild.click();$("card-display-actions").querySelector("summary").click();$("card-remove").click();
  assert(window.peaBack()&&$("card-display").open,"Back must close confirmation before card");await sleep(60);
  $("card-display-actions").querySelector("summary").click();$("card-remove").click();document.querySelector(".app-question button[type=submit]").click();
  await wait(()=>JSON.parse(localStorage.getItem(key)).cards.length===1,"Card not deleted");
  assert(JSON.parse(localStorage.getItem(key)).cards.length===1,"Card deletion failed");
  $("card-search").value="";$("card-search").dispatchEvent(new Event("input"));
  $("folder-new").click();assert(window.peaBack(),"Back did not handle dialog");await sleep(50);assert(!document.querySelector(".app-question[open]"),"Back did not dismiss dialog");
  assert(window.peaBack(),"Back did not handle Cards tab");await wait(()=>!$("scan").hidden,"Back did not return to Scan");
  location.hash="cards";await wait(()=>!$("cards").hidden,"Cards tab missing");
  // Theme state and cycle are shared, with a truly black monochrome background.
  assert(document.title==="Codes","Codes name");
  const root=document.documentElement;
  assert(getComputedStyle(document.body).backgroundImage==="none"&&getComputedStyle(document.body).backgroundColor===getComputedStyle(document.querySelector("header")).backgroundColor,"Uniform background and header");
  assert(root.dataset.theme==="dark","Unexpected default theme");
  const color=id=>getComputedStyle($(id).querySelector("svg")).color;
  const accent="rgb(255, 92, 168)";
  assert([...document.querySelectorAll(".code-nav svg,#card-list svg,#cards .card-tools svg")].every(x=>getComputedStyle(x).color!==accent),"No permanently accent-colored icons");
  $("card-new").focus();assert(color("card-new")!==accent,"Focused icon neutral");$("card-new").blur();

  $("theme").click();assert(root.dataset.theme==="monochrome"&&getComputedStyle(root).getPropertyValue("--site-bg").trim()==="#000","Monochrome palette");
  $("theme").click();assert(root.dataset.theme==="light","Monochrome to light");
  $("theme").click();assert(root.dataset.theme==="dark","Light to dark");
  $("theme").click();assert(root.dataset.theme==="monochrome","Dark to monochrome");
  return "PASS: cards, folder CRUD, scan-to-card, scannable EAN-13, search, theme cycle; "+decoded.join(", ")+"; PNG import; tab navigation; checksum rejection; simulated camera and release";
 }).toString()+")()"));
 await send("Page.navigate",{url:origin+"/codes/#cards"});
 await sleep(600);
 assert.equal(await ev("document.documentElement.dataset.theme"),"monochrome","Theme not persisted");
 assert.equal(await ev("document.getElementById('card-list').textContent.includes('Scan fixture')"),true,"Card not persisted");
 for(const [width,height] of [[320,480],[393,740],[1018,783],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  assert.equal(await ev("document.documentElement.scrollWidth <= innerWidth"),true,"Horizontal overflow "+width);
 }
 // Verify the actual rendered enlarged barcode pixels, not just the
 // underlying unrotated PNG. Use synthetic data and a local screenshot.
 await ev("document.querySelector('#theme').click();document.querySelector('#theme').click();location.hash='generate'");
 await sleep(120);
 await ev("document.querySelector('#code-format').value='ean13';document.querySelector('#code-text').value='4006381333931';document.querySelector('#code-text').dispatchEvent(new Event('input'))");
 await sleep(350);
 for(const [width,height] of [[320,480],[393,740],[740,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  await ev("document.querySelector('#code-enlarge').click()");
  await sleep(100);
  const rect=await ev("document.querySelector('#code-full-preview').getBoundingClientRect().toJSON()");
  assert.ok(rect.left>=0&&rect.top>=0&&rect.right<=width+.5&&rect.bottom<=height+.5,"Enlarged code fits");
  assert.equal(await ev("getComputedStyle(document.querySelector('#code-rotate svg')).color"),"rgb(17, 17, 17)","Fullscreen rotate neutral");
  const rot=await ev("document.querySelector('#code-rotate').getAttribute('aria-pressed')==='true'");
  assert.equal(rot,height>=width);
  const clip={x:Math.floor(rect.x),y:Math.floor(rect.y),width:Math.ceil(rect.right)-Math.floor(rect.x),height:Math.ceil(rect.bottom)-Math.floor(rect.y),scale:1};
  const {data}=await send("Page.captureScreenshot",{format:"png",clip});
  const decoded=await ev(`(async()=>{const image=new Image();image.src="data:image/png;base64,${data}";await image.decode();const canvas=document.createElement("canvas");canvas.width=${rot}?image.height:image.width;canvas.height=${rot}?image.width:image.height;const g=canvas.getContext("2d");if(${rot}){g.translate(0,canvas.height);g.rotate(-Math.PI/2);}g.drawImage(image,0,0);return CodeTools.decode(canvas)?.text})()`);
  assert.equal(decoded,"4006381333931","Rendered barcode decodes at "+width+"x"+height);
  await ev("document.querySelector('#code-full-close').click()");await sleep(80);
 }
 console.log("PASS: independent fullscreen buffer, repeated rotate/close/back, original layouts, neutral icons and actual enlarged barcode pixels at portrait, landscape and desktop sizes");
 await ev("navigator.serviceWorker.ready");
 await sleep(250);
 assert.equal(await ev("(async()=> (await caches.keys()).some(k=>k.startsWith('local-apps-shell-')))()"),true,"Missing offline cache");
 assert.equal(await ev("(async()=> !!await caches.match('/codes/vendor/zxing.min.js')&&!!await caches.match('/codes/vendor/bwip-js.min.js'))()"),true,"Missing offline decoder");
 server.kill();
 await send("Page.navigate",{url:origin+"/codes/#generate"});
 await sleep(650);
 assert.equal(await ev("typeof CodeTools !== 'undefined'"),true,"Offline page unavailable");
 assert.equal(await ev("(()=>{const c=document.createElement('canvas');CodeTools.generate(c,'qrcode','offline');return CodeTools.decode(c).text})()"),"offline");
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log("PASS: responsive layout; offline generation and decoding; no external requests");
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
