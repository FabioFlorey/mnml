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
  assert(!window.ZXing&&!window.bwipjs,"Idle Codes loads neither engine");
  const pending=CodeTools.ensure("generate");
  assert(pending===CodeTools.ensure("generate"),"Concurrent engine requests shared");
  await pending;assert(!!window.bwipjs&&!window.ZXing,"Generator does not load decoder");
  await CodeTools.ensure("decode");assert(!!window.ZXing,"Decoder available on demand");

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
  assert($("generate-wireframe").dataset.polygons==="744"&&$("generate-wireframe").dataset.depth==="2"&&$("generate-wireframe").querySelector(".card-printed-code").getAttribute("href")===$("code-preview").toDataURL(),"Generator uses the approved live card scene");
  assert($("code-format-count").textContent==="1 / 10","Format ordinal");
  $("code-format-next").click();await wait(()=>!$("code-save").disabled,"Next format renders");
  assert($("code-format").value==="code128"&&$("code-format-count").textContent==="2 / 10","Next format");
  $("code-format-prev").click();await wait(()=>!$("code-save").disabled,"Previous format renders");
  $("code-format-prev").click();await wait(()=>!$("code-save").disabled,"Cyclic previous format renders");
  assert($("code-format").value==="azteccode"&&$("code-format-count").textContent==="10 / 10","Format wraps");
  $("code-format-next").click();await wait(()=>!$("code-save").disabled,"Cyclic next format renders");
  assert($("code-format").value==="qrcode"&&$("code-text").value==="PEA local scan","Format changes preserve payload");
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

  const genNative=window.PeaNative;let genToken,genCalls=[];
  window.PeaNative={...(genNative||{}),setCardTilt:(on,token)=>{genCalls.push([on,token]);if(on)genToken=token;}};
  window.peaCardBackground();window.peaCardForeground();
  assert(genToken!==undefined,"Generator subscribes to gravity");
  const genFace=$("generate-wireframe").querySelector("g:has(.card-face)"),genMatrix=()=>genFace.getAttribute("transform");
  window.peaCardTilt(genToken,.6,0,.8);await sleep(80);
  assert(genMatrix()==="matrix(1 0 0 1 160 110)","Generator opens flat at arbitrary angle");
  window.peaCardTilt(genToken,.1,0,Math.sqrt(.99));await wait(()=>genMatrix()!=="matrix(1 0 0 1 160 110)","Generated card responds to movement");
  await sleep(40);
  const oldGenToken=genToken;
  $("code-enlarge").click();assert($("code-fullscreen").open&&$("code-preview").parentNode===$("generate-stage")&&$("code-full-preview").width>1,"QR full screen");
  assert(genCalls.at(-1)[0]===true&&genToken===oldGenToken,"Generated full card keeps sensor");

  assert($("code-fullscreen").dataset.presentation==="card"&&!$("code-only").hidden,"Generator presents the full card");
  assert($("code-full-preview").getAnimations().length>0,"Approach animation starts from the card face");
  const approach=$("code-full-preview").getAnimations()[0];
  window.dispatchEvent(new Event("resize"));assert($("code-full-preview").getAnimations().includes(approach),"Redundant resize does not cancel approach");
  const projected=$("code-full-preview").getBoundingClientRect();
  assert(approach.effect.getTiming().duration===220&&projected.width>0&&projected.height>0,"Bounded visible approach");

  await sleep(280);
  assert(getComputedStyle($("code-full-preview")).transform==="none","Approach settles");
  window.peaCardTilt(genToken,0,1,0);await wait(()=>getComputedStyle($("code-full-tilt")).transform!=="none","Full card tilts");
  await sleep(1000);const heldFull=getComputedStyle($("code-full-tilt")).transform;await sleep(250);assert(getComputedStyle($("code-full-tilt")).transform===heldFull,"Full card holds inclination");
  window.peaCardTilt(genToken,.6,0,.8);await wait(()=>getComputedStyle($("code-full-tilt")).transform==="none","Return to reference");
  const fullStage=$("code-full-stage"),rotCanvas=$("code-full-preview");
  const center=()=>{const r=rotCanvas.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
  const fixedCenter=center(),initialAngle=$("code-fullscreen").dataset.rotation;
  $("code-rotate").click();assert(rotCanvas.getAnimations().length===1,"Centered quarter-turn animation");
  await sleep(90);const mid=center(),stage=fullStage.getBoundingClientRect(),box=rotCanvas.getBoundingClientRect();
  assert(Math.hypot(mid[0]-fixedCenter[0],mid[1]-fixedCenter[1])<1.5,"Rotation keeps center fixed");
  assert(box.width<=stage.width+.5&&box.height<=stage.height+.5,"Intermediate rotation fits stage");
  $("code-rotate-left").click();await sleep(280);
  assert($("code-fullscreen").dataset.rotation===initialAngle&&getComputedStyle(rotCanvas).transform==="none","Rapid opposite turns settle exactly");


  $("code-only").click();assert($("code-fullscreen").dataset.presentation==="code","Generator code-only mode available");await wait(()=>genCalls.at(-1)[0]===false,"Code only suspends sensor");

  assert(window.peaBack(),"Back closes enlarged QR");await sleep(60);
  assert(genToken!==oldGenToken&&genCalls.at(-1)[0]===true,"Generator resumes after presentation");
  window.peaCardBackground();assert(genCalls.at(-1)[0]===false,"Generator background stops sensor");
  if(genNative)window.PeaNative=genNative;else delete window.PeaNative;
  window.peaCardForeground();

  $("code-format").value="ean13";$("code-text").value="4006381333931";$("code-text").dispatchEvent(new Event("input"));
  await wait(()=>!$("code-save").disabled,"Generate EAN-13");
  const original=$("code-preview").toDataURL(),normal=$("generate-wireframe").getBoundingClientRect(),originalStyle=$("code-preview").getAttribute("style");
  $("generate-wireframe-open").click();$("code-only").click();await sleep(280);
  const expanded=$("code-full-preview").getBoundingClientRect();
  assert(Number($("code-fullscreen").dataset.rotation)%180===90,"Barcode enlarged vertically");
  assert(expanded.height>normal.width,"Vertical code-only view uses longer dimension");
  assert(expanded.height<=$("code-full-stage").clientHeight&&expanded.width<=$("code-full-stage").clientWidth,"Fits viewport");
  $("code-rotate").click();assert(Number($("code-fullscreen").dataset.rotation||0)%180===0,"Rotate horizontal");
  $("code-full-close").click();assert($("code-preview").toDataURL()===original,"PNG and source canvas unchanged");
  function normalPreview(){
   const p=$("code-preview"),full=$("code-full-preview"),rect=$("generate-wireframe").getBoundingClientRect();
   assert(p.parentNode===$("generate-stage")&&p.getAttribute("style")===originalStyle&&getComputedStyle(p).transform==="none","Original canvas never rotated or reparented");
   assert(Math.abs(rect.width-normal.width)<1&&Math.abs(rect.height-normal.height)<1,"Original layout restored");
   assert(!$("code-fullscreen").open&&full.width===1&&full.height===1&&Number($("code-fullscreen").dataset.rotation||0)%180===0,"Fullscreen state and memory cleared");
  }
  normalPreview();
  for(let i=0;i<6;i++){
   $("code-enlarge").click();assert(Number($("code-fullscreen").dataset.rotation)%180===90,"Default vertical on every open");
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
  assert($("generate-wireframe").childElementCount===0,"Hidden generator mesh released");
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
  const scene=$("card-wireframe"),plane=()=>scene.querySelector("g:has(.card-printed-code)"),matrix=()=>plane().getAttribute("transform"),sourcePNG=$("card-preview").toDataURL();
  const nativeBefore=window.PeaNative;let tiltRequest=null,tiltCalls=[];
  window.PeaNative={...(nativeBefore||{}),setCardTilt:(on,token)=>{tiltCalls.push([on,token]);if(on)tiltRequest=token;}};
  window.peaCardBackground();window.peaCardForeground();
  assert(tiltRequest!==null,"Card subscribes only when displayed");
  const token=tiltRequest,centered=()=>matrix().endsWith("160 110)");
  assert(scene.querySelector(".card-printed-code").getAttribute("href")===sourcePNG,"Actual saved code on card face");
  const faceNode=plane(),frameRect=scene.getBoundingClientRect().toJSON();
  const displayRect=$("card-display").getBoundingClientRect(),footerRect=document.querySelector(".card-view-footer").getBoundingClientRect();
  assert(Math.abs(displayRect.height-innerHeight)<2&&Math.abs(displayRect.width-innerWidth)<2&&getComputedStyle($("card-display")).borderTopWidth==="0px","Game-like full viewport without enclosing modal border");
  assert(frameRect.bottom<=footerRect.top+1&&footerRect.bottom>=innerHeight-12,"Stable footer outside scene at bottom");

  window.peaCardTilt(token,0,0,1);await wait(()=>matrix()==="matrix(1 0 0 1 160 110)","True overhead view");
  assert(scene.dataset.meshDensity==="standard"&&scene.dataset.depth==="2"&&scene.dataset.polygons==="744","Approved mesh and depth");
  assert([...scene.querySelectorAll(":scope > path")].every(n=>n.getAttribute("d")===""),"Overhead depth coincident paths suppressed");
  assert(getComputedStyle(scene.querySelector(".card-face")).fill==="rgb(255, 255, 255)"&&Number(scene.querySelector(".card-face").getAttribute("rx"))>15,"Rounded white substrate");
  const flat="matrix(1 0 0 1 160 110)";
  const ribCenter=()=>{const ns=scene.querySelector(".card-ribs").getAttribute("d").match(/-?\d+(?:\.\d+)?/g).map(Number),ys=ns.filter((_,i)=>i%2);return ys.reduce((n,y)=>n+y,0)/ys.length;};
  const settle=async(g)=>{window.peaCardTilt(token,...g);await wait(()=>matrix()===flat,"Returning to reference restores flat");};
  const hold=async(g)=>{
   window.peaCardTilt(token,...g);await wait(()=>matrix()!==flat,"Card responds to inclination");
   await sleep(1000);const held=matrix();
   for(let i=0;i<5;i++){window.peaCardTilt(token,...g);await sleep(100);}
   assert(held!==flat&&matrix()===held,"Card maintains the held inclination");
  };
  await hold([.6,0,.8]);
  const rightDepth=scene.querySelector(".card-ribs").getAttribute("d");
  assert(centered()&&plane()===faceNode&&rightDepth.length>0&&Number(matrix().slice(7).split(" ")[0])>=Math.cos(18*Math.PI/180)-.00002,"Small bounded motion and stable projection");
  await settle([0,0,1]);await hold([-.6,0,.8]);
  assert(scene.querySelector(".card-ribs").getAttribute("d")!==rightDepth,"Opposite inclination reverses visible side");
  await settle([0,0,1]);
  await hold([0,.7,Math.sqrt(.51)]);
  assert(ribCenter()<110,"Corrected vertical axis: positive gravity Y reveals upper edge");
  await settle([0,0,1]);await hold([0,-.7,Math.sqrt(.51)]);
  assert(ribCenter()>110,"Corrected vertical axis: negative gravity Y reveals lower edge");
  await settle([0,0,1]);
  for(const g of [[1,0,0],[0,1,0],[-1,0,0],[0,0,-1],[.45,.45,Math.sqrt(.595)]]){
   window.peaCardTilt(token,...g);await sleep(100);assert(centered(),"Fixed center during movement");
   await settle([0,0,1]);
  }
  assert(scene.getBoundingClientRect().width===frameRect.width&&scene.getBoundingClientRect().height===frameRect.height,"No per-frame fitting or reflow");
  window.peaCardTilt(token,.001,.001,Math.sqrt(.999998));await sleep(100);assert(matrix()===flat,"Tiny sensor jitter ignored");
  // A phone held upright changes Z much more than Y. Test both pitch
  // directions against an upright reference and a display rotation reset.
  window.peaCardTilt(token,0,1,0,1);await wait(()=>matrix()===flat,"Rotation re-references");
  const pitch=10*Math.PI/180;
  window.peaCardTilt(token,0,Math.cos(pitch),Math.sin(pitch),1);await wait(()=>matrix()!==flat,"Upright forward tilt");
  await sleep(500);const forward=scene.querySelector(".card-ribs").getAttribute("d");
  window.peaCardTilt(token,0,Math.cos(pitch),-Math.sin(pitch),1);await sleep(500);
  assert(matrix()!==flat&&scene.querySelector(".card-ribs").getAttribute("d")!==forward,"Upright backward tilt reverses depth");
  window.peaCardTilt(token,0,1,0,1);await wait(()=>matrix()===flat,"Upright reference is flat");
  assert($("card-preview").toDataURL()===sourcePNG,"Motion never modifies source pixels");
  const flipMenu=$("card-display-actions").querySelector("details");
  flipMenu.open=true;
  flipMenu.querySelector('[aria-label="Flip card"]').click();
  assert(scene.querySelector(".card-back-metadata").style.display!=="none"&&scene.querySelector(".card-printed-code").style.display==="none","Reverse metadata face");
  flipMenu.open=true;flipMenu.querySelector('[aria-label="Flip card"]').click();
  assert(scene.querySelector(".card-back-metadata").style.display==="none"&&scene.querySelector(".card-printed-code").style.display!=="none","Front face restored");
  assert($("card-preview").toDataURL()===sourcePNG,"Metadata and sheen never alter scan source");

  $("card-wireframe-open").click();assert($("code-fullscreen").open,"Wireframe tap opens flat scanning");
  assert(tiltCalls.at(-1)[0]===true,"Enlarged card keeps sensor");
  await sleep(260);window.peaCardTilt(token,0,.8,.6,1);
  await wait(()=>getComputedStyle($("code-full-tilt")).transform!=="none","Enlarged saved card tilts");
  $("code-only").click();await wait(()=>tiltCalls.at(-1)[0]===false,"Code only stops sensor");
  const paused=matrix();window.peaCardTilt(token,.4,.4,.8);await sleep(100);assert(matrix()===paused&&getComputedStyle($("code-full-tilt")).transform==="none","Code only remains flat");
  window.peaBack();await wait(()=>tiltRequest!==token,"Returning to card resumes tilt");
  window.peaCardBackground();assert(tiltCalls.at(-1)[0]===false,"Background stops tilt");
  if(nativeBefore)window.PeaNative=nativeBefore;else delete window.PeaNative;
  window.peaCardForeground();
  window.dispatchEvent(new DeviceOrientationEvent("deviceorientation",{beta:20,gamma:5}));await sleep(80);
  assert(matrix()==="matrix(1 0 0 1 160 110)","Browser orientation fallback");
  $("card-preview").click();assert($("code-fullscreen").open&&Number($("code-fullscreen").dataset.rotation)%180===90,"Saved card enlarges vertically");
  const savedStyle=$("card-preview").getAttribute("style"),savedPNG=$("card-preview").toDataURL();
  const fullCanvas=$("code-full-preview"),fullView=$("code-fullscreen");
  assert(fullView.dataset.presentation==="card"&&!$("code-only").hidden,"Whole card is the default presentation");
  assert(fullCanvas.getContext("2d").getImageData(0,0,1,1).data[3]===0,"Rounded transparent card corners");
  const checkCard=()=>{
   const q=Number(fullView.dataset.rotation)/90,c=document.createElement("canvas");
   c.width=q%2?fullCanvas.height:fullCanvas.width;c.height=q%2?fullCanvas.width:fullCanvas.height;
   const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);
   if(q===1)g.setTransform(0,-1,1,0,0,c.height);else if(q===2)g.setTransform(-1,0,0,-1,c.width,c.height);else if(q===3)g.setTransform(0,1,-1,0,c.width,0);
   g.drawImage(fullCanvas,0,0);const result=CodeTools.decode(c);c.width=c.height=1;return result?.text;
  };
  for(const deg of [90,180,270,0]){
   assert(Number(fullView.dataset.rotation)===deg,"Quarter-turn direction");
   assert(checkCard()==="4006381333931","Whole card decodes at "+deg);
   $("code-rotate").click();
  }
  $("code-rotate-left").click();assert(fullView.dataset.rotation==="0","Counterclockwise rotation");
  $("code-rotate-left").click();assert(fullView.dataset.rotation==="270","Counterclockwise wrap");
  $("code-only").click();assert(fullView.dataset.presentation==="code"&&$("code-only").getAttribute("aria-pressed")==="true"&&checkCard()==="4006381333931","Maximum code-only fallback");
  $("code-only").click();assert(fullView.dataset.presentation==="card"&&fullView.dataset.rotation==="270","Restore card at same orientation");

  assert(window.peaBack(),"Back from enlarged card");assert($("card-display").open&&$("card-preview").parentElement.classList.contains("card-code"),"Return to saved card");
  assert($("card-preview").getAttribute("style")===savedStyle&&$("card-preview").toDataURL()===savedPNG&&getComputedStyle($("card-preview")).transform==="none","Saved card source unmodified");
  assert($("code-full-preview").width===1,"Saved fullscreen buffer released");
  assert($("code-full-preview").getAnimations().length===0,"Closed presentation releases transition");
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
  $("card-find").click();assert(!$("card-search-row").hidden,"Search revealed");$("card-search").value="Updated";$("card-search").dispatchEvent(new Event("input"));
  assert($("card-list").children.length===1,"Search failed");
  $("card-list").firstElementChild.click();$("card-display-actions").querySelector("summary").click();$("card-remove").click();
  assert(window.peaBack()&&$("card-display").open,"Back must close confirmation before card");await sleep(60);
  $("card-display-actions").querySelector("summary").click();$("card-remove").click();document.querySelector(".app-question button[type=submit]").click();
  await wait(()=>JSON.parse(localStorage.getItem(key)).cards.length===1,"Card not deleted");
  assert(JSON.parse(localStorage.getItem(key)).cards.length===1,"Card deletion failed");
  $("card-find").click();assert($("card-search-row").hidden&&$("card-search").value==="","Search cleared and closed");
  $("folder-new").click();assert(window.peaBack(),"Back did not handle dialog");await sleep(50);assert(!document.querySelector(".app-question[open]"),"Back did not dismiss dialog");
  assert(window.peaBack(),"Back did not handle Cards tab");await wait(()=>!$("scan").hidden,"Back did not return to Scan");
  location.hash="cards";await wait(()=>!$("cards").hidden,"Cards tab missing");
  // Verify the new compact collection layout and the actual backup workflow.
  assert($("card-folder-title").textContent==="Cards"&&$("card-search-row").hidden,"Collection title and collapsed search");
  assert($("card-count").firstElementChild.textContent==="1"&&$("card-count").lastElementChild.textContent==="card","Exact labeled card count");
  assert([...document.querySelectorAll(".code-nav button")].length===3&&!document.querySelector(".code-nav a"),"Button navigation");
  const originalLibrary=localStorage.getItem(key),originalDownload=AppUI.download;
  let exported;
  AppUI.download=async(blob,name)=>{exported={name,data:JSON.parse(await blob.text())};return true;};
  $("card-data").click();await wait(()=>!!document.querySelector(".app-choice-dialog[open]"),"Data chooser");
  [...document.querySelectorAll(".app-choice-dialog button")].find(b=>b.textContent==="Export cards").click();
  await wait(()=>!!exported,"Card backup exported");
  assert(exported.name==="mnml-cards.json"&&exported.data.format==="mnml-code-cards"&&JSON.stringify(exported.data.library)===originalLibrary,"Complete backup");
  AppUI.download=originalDownload;
  async function importBackup(data){
   const f=new File([JSON.stringify(data)],"cards.json",{type:"application/json"}),t=new DataTransfer();t.items.add(f);
   $("card-import-file").files=t.files;$("card-import-file").dispatchEvent(new Event("change"));await sleep(50);
  }
  const fixture={...exported.data,library:{version:1,folders:[{id:"fixture-folder",name:"Folder"}],cards:[
   {id:"z",name:"Zulu",folder:"",format:"qrcode",text:"Exact Unicode — 日本語  🔑",ecc:"H"},
   {id:"a",name:"Alpha",folder:"",format:"ean13",text:"0123456789012",ecc:"M"},
   {id:"f",name:"Folder card",folder:"fixture-folder",format:"code128",text:"00123",ecc:"M"}
  ]}};
  await importBackup({...fixture,library:{...fixture.library,cards:[{...fixture.library.cards[0],folder:"missing"}]}});
  await wait(()=>$("cards-status").textContent.includes("Invalid"),"Reject dangling folder");
  assert(localStorage.getItem(key)===originalLibrary&&!document.querySelector(".app-question[open]"),"Invalid import left storage unchanged");
  await importBackup(fixture);await wait(()=>!!document.querySelector(".app-question[open]"),"Restore confirmation");
  window.peaBack();await sleep(60);assert(localStorage.getItem(key)===originalLibrary,"Cancel restore preserves library");
  await importBackup(fixture);await wait(()=>!!document.querySelector(".app-question[open]"),"Restore confirmation again");
  document.querySelector(".app-question button[type=submit]").click();
  await wait(()=>JSON.parse(localStorage.getItem(key)).cards.length===3,"Backup restored");
  assert(JSON.stringify(JSON.parse(localStorage.getItem(key)))===JSON.stringify(fixture.library),"Exact card/folder content restored");
  assert($("card-count").firstElementChild.textContent==="3"&&$("card-count").lastElementChild.textContent==="items","Root result count includes folders");
  $("card-sort-desc").click();assert([...$("card-list").querySelectorAll("[data-card]")].map(b=>b.dataset.card).join(",")==="z,a","Descending sort");
  $("card-sort-asc").click();assert([...$("card-list").querySelectorAll("[data-card]")].map(b=>b.dataset.card).join(",")==="a,z","Ascending sort");
  $("card-find").click();$("card-search").value="Folder card";$("card-search").dispatchEvent(new Event("input"));
  assert($("card-count").firstElementChild.textContent==="1"&&$("card-list").firstElementChild.dataset.card==="f","Root search across folders");
  $("card-list").firstElementChild.click();await wait(()=>$("card-display").open,"Open search result");$("card-close").click();await sleep(50);
  assert($("card-search").value==="Folder card"&&!$("card-search-row").hidden&&$("card-count").firstElementChild.textContent==="1","Search preserved after opening");
  $("card-find").click();assert($("card-search-row").hidden,"Search collapsed");
  // Unsaved edits are never recovered automatically or silently committed.
  $("card-new").click();$("card-name").value="Discard fixture";$("card-text").value="unsaved";
  window.peaBack();await wait(()=>!!document.querySelector(".app-question[open]"),"Dirty editor confirmation");
  window.peaBack();await sleep(50);assert($("card-editor").open&&$("card-name").value==="Discard fixture","Cancel discard retains fields");
  $("card-cancel").click();await wait(()=>!!document.querySelector(".app-question[open]"),"Cancel button protects edits");
  document.querySelector(".app-question button[type=submit]").click();await wait(()=>!$("card-editor").open,"Discard closes editor");await sleep(50);
  assert(JSON.parse(localStorage.getItem(key)).cards.length===3,"No implicit card save");
  // Simulate cancellation while a new-card submission is waiting for its
  // lazy engine, then reopen another new card (both editing IDs are null).
  const originalEngine=window.bwipjs,originalEnsure=CodeTools.ensure;
  let unblock;const barrier=new Promise(r=>unblock=r);
  window.bwipjs=undefined;CodeTools.ensure=kind=>kind==="generate"?barrier:originalEnsure(kind);
  $("card-new").click();$("card-name").value="Old request";$("card-text").value="old";$("card-store").click();
  assert($("card-store").disabled,"In-flight submission disables Save");
  $("card-cancel").click();await wait(()=>!!document.querySelector(".app-question[open]"),"Cancel pending save");
  document.querySelector(".app-question button[type=submit]").click();await wait(()=>!$("card-editor").open,"Old session closed");await sleep(50);
  $("card-new").click();$("card-name").value="New request";$("card-text").value="new";
  window.bwipjs=originalEngine;CodeTools.ensure=originalEnsure;unblock();await sleep(80);
  assert($("card-editor").open&&$("card-name").value==="New request"&&!$("card-store").disabled&&JSON.parse(localStorage.getItem(key)).cards.length===3,"Stale save cannot commit newer draft");
  $("card-store").click();await wait(()=>!$("card-editor").open,"New session saves");await sleep(50);
  assert(JSON.parse(localStorage.getItem(key)).cards.some(c=>c.name==="New request"),"Explicit save works after canceled request");
  // Malformed legacy data must remain untouched. Restore is the only
  // explicit replacement path and can repair a broken library.
  const malformed=JSON.stringify({...fixture.library,cards:[{...fixture.library.cards[0],format:"unsupported"}]});
  localStorage.setItem(key,malformed);CodeCards.refresh();
  assert($("card-count").firstElementChild.textContent==="—"&&$("cards-status").textContent,"Corruption reported without false count");
  $("card-new").click();assert(!$("card-editor").open&&localStorage.getItem(key)===malformed,"Corrupt library not overwritten");
  await importBackup(exported.data);await wait(()=>!!document.querySelector(".app-question[open]"),"Restore over malformed data");
  document.querySelector(".app-question button[type=submit]").click();await wait(()=>localStorage.getItem(key)===originalLibrary,"Original backup restored");
  // A fake oversized PNG header must be rejected before bitmap decoding.
  location.hash="scan";await wait(()=>!$("scan").hidden,"Scan for image checks");
  const header=new Uint8Array(24);header.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);const dv=new DataView(header.buffer);dv.setUint32(16,100000);dv.setUint32(20,100000);
  const oldBitmap=window.createImageBitmap;let decodedOversize=false;window.createImageBitmap=async(...args)=>{decodedOversize=true;return oldBitmap(...args);};
  const oversized=new DataTransfer();oversized.items.add(new File([header],"oversize.png",{type:"image/png"}));$("scan-file").files=oversized.files;$("scan-file").dispatchEvent(new Event("change"));
  await wait(()=>$("scan-status").textContent.includes("64 megapixels"),"Oversize preflight rejection");
  window.createImageBitmap=oldBitmap;assert(!decodedOversize,"Oversized image never decoded");
  // Worker cancellation must not deliver a stale result after navigation.
  const realWorker=window.Worker;let stopped=false;
  window.Worker=function(){return {postMessage(){},terminate(){stopped=true;}};};
  const slow=new DataTransfer();slow.items.add(new File([blob],"slow.png",{type:"image/png"}));$("scan-file").files=slow.files;$("scan-file").dispatchEvent(new Event("change"));
  await sleep(120);$("scan-stop").click();window.Worker=realWorker;await sleep(80);
  assert(stopped&&$("scan-result").hidden&&$("scan-controls").hidden,"Import cancellation terminates worker");
  location.hash="cards";await wait(()=>!$("cards").hidden,"Return to cards");
  // Ordinary hold opens an explanation without navigation.
  const nav=document.querySelector('.code-nav [data-mode=generate]');
  nav.dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));
  await wait(()=>document.querySelector("#app-icon-help[open]"),"Navigation help");
  assert(location.hash==="#cards","Help did not navigate");window.peaBack();await sleep(60);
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
  return "PASS: card backup/restore, malformed data, cancel and stale saves, sort/search/count, image preflight and worker cancellation; cards, folder CRUD, scan-to-card, scannable EAN-13, search, theme cycle; "+decoded.join(", ")+"; PNG import; tab navigation; checksum rejection; simulated camera and release";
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
  await ev("document.querySelector('#code-enlarge').click();document.querySelector('#code-only').click()");
  await sleep(280);
  const rect=await ev("document.querySelector('#code-full-preview').getBoundingClientRect().toJSON()");
  assert.ok(rect.left>=0&&rect.top>=0&&rect.right<=width+.5&&rect.bottom<=height+.5,"Enlarged code fits");
  assert.equal(await ev("getComputedStyle(document.querySelector('#code-rotate svg')).color"),"rgb(17, 17, 17)","Fullscreen rotate neutral");
  const rot=await ev("Number(document.querySelector('#code-fullscreen').dataset.rotation)%180===90");
  assert.equal(rot,height>=width);
  const clip={x:Math.floor(rect.x),y:Math.floor(rect.y),width:Math.ceil(rect.right)-Math.floor(rect.x),height:Math.ceil(rect.bottom)-Math.floor(rect.y),scale:1};
  const {data}=await send("Page.captureScreenshot",{format:"png",clip});
  const decoded=await ev(`(async()=>{const image=new Image();image.src="data:image/png;base64,${data}";await image.decode();const canvas=document.createElement("canvas");canvas.width=${rot}?image.height:image.width;canvas.height=${rot}?image.width:image.height;const g=canvas.getContext("2d");if(${rot}){g.translate(0,canvas.height);g.rotate(-Math.PI/2);}g.drawImage(image,0,0);return CodeTools.decode(canvas)?.text})()`);
  assert.equal(decoded,"4006381333931","Rendered barcode decodes at "+width+"x"+height);
  await ev("document.querySelector('#code-full-close').click()");await sleep(80);
 }
 console.log("PASS: independent fullscreen buffer, repeated rotate/close/back, original layouts, neutral icons and actual enlarged barcode pixels at portrait, landscape and desktop sizes");
 // Review all three real views at representative widths and themes.
 const audit=path.join(process.cwd(),"android/build/codes-ui-audit");await fs.mkdir(audit,{recursive:true});
 for(const [w,h,theme] of [[320,480,"dark"],[393,873,"light"],[740,393,"monochrome"],[1280,900,"dark"]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
  await ev("document.documentElement.dataset.theme="+JSON.stringify(theme));
  for(const mode of ["scan","generate","cards"]){
   await ev("location.hash="+JSON.stringify(mode));await sleep(210);
   const layout=await ev(`(()=>{const q=s=>document.querySelector(s),title=q('.code-view-head').getBoundingClientRect(),nav=q('.code-nav').getBoundingClientRect(),buttons=[...document.querySelectorAll('.code-nav button'+(location.hash==='#cards'?',.card-tools button:not([hidden])':''))];const stage=q('#generate-stage').getBoundingClientRect(),canvas=q('#generate-wireframe').getBoundingClientRect();return {titleAbove:title.bottom<=nav.top+.5,overflow:document.documentElement.scrollWidth>innerWidth+1,targets:buttons.every(b=>b.getBoundingClientRect().width>=43.99&&b.getBoundingClientRect().height>=44),selected:!!q('.code-nav button[aria-current=page]'),borderless:buttons.every(b=>getComputedStyle(b).borderTopWidth==='0px'&&getComputedStyle(b).borderLeftWidth==='0px'),preview:location.hash!=='#generate'||canvas.width>0&&canvas.height>0&&canvas.left>=stage.left-1&&canvas.right<=stage.right+1&&canvas.top>=stage.top-1&&canvas.bottom<=stage.bottom+1}})()`);
   assert.ok(layout.titleAbove&&layout.targets&&layout.selected&&layout.borderless&&!layout.overflow&&layout.preview,JSON.stringify({w,h,theme,mode,layout}));
   if(mode==="generate"){
    const generator=await ev(`(()=>{const q=s=>document.querySelector(s),r=s=>q(s).getBoundingClientRect(),stage=r('#generate-stage'),selector=r('#code-format-carousel'),footer=r('.generate-footer');return {fit:selector.bottom<=stage.top+.5&&stage.bottom<=footer.top+.5&&footer.bottom<=innerHeight+.5,stage:stage.height,targets:[...document.querySelectorAll('#code-format-carousel button,#code-actions button:not([hidden])')].every(b=>b.getBoundingClientRect().width>=43.99&&b.getBoundingClientRect().height>=44),scene:!!q('#generate-wireframe .card-face')}})()`);
    assert.ok(generator.fit&&generator.stage>=72&&generator.targets&&generator.scene,JSON.stringify({w,h,generator}));
   }

   const shot=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(audit,theme+"-"+w+"x"+h+"-"+mode+".png"),Buffer.from(shot.data,"base64"));
  }
 }
 // Reduced motion still provides the exact final presentation immediately.
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 await ev("location.hash='generate'");await sleep(350);
 await ev("document.querySelector('#code-enlarge').click()");
 assert.equal(await ev("document.querySelector('#code-fullscreen').open&&document.querySelector('#code-full-preview').getAnimations().length===0"),true,"Reduced motion skips approach");
 await ev("document.querySelector('#code-full-close').click()");
 await send("Emulation.setEmulatedMedia",{features:[]});
 // The selected saved card uses the same fixed card model at each size.
 await ev("location.hash='cards'");await sleep(200);
 for(const [w,h,theme] of [[320,480,"dark"],[393,873,"light"],[740,393,"monochrome"],[1280,900,"dark"]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
  await ev("document.documentElement.dataset.theme="+JSON.stringify(theme)+";document.querySelector('#card-list [data-card]').click()");
  await sleep(220);
  for(const [label,beta,gamma] of [["flat",0,0],["tilted",26,-32],["reverse",-26,32]]){
   await ev("window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta:"+beta+",gamma:"+gamma+"}))");await sleep(label==="flat"?850:100);
   const fit=await ev(`(()=>{const s=document.querySelector('#card-wireframe'),r=s.getBoundingClientRect(),code=s.querySelector('.card-printed-code'),face=s.querySelector('rect.instrument-case'),svg=s.getScreenCTM();return {w:r.width,h:r.height,valid:!!code&&!!face&&Math.abs(Number(face.getAttribute('width'))-258.84)<.001,fits:[r.left,r.top,r.right,r.bottom].every(Number.isFinite)&&r.left>=0&&r.right<=innerWidth+.5&&document.documentElement.scrollWidth<=innerWidth+.5,outline:getComputedStyle(face).strokeWidth,workspace:(()=>{const d=document.querySelector('#card-display').getBoundingClientRect(),f=document.querySelector('.card-view-footer').getBoundingClientRect(),t=document.querySelector('.card-view-title').getBoundingClientRect();return Math.abs(d.height-innerHeight)<2&&Math.abs(d.width-innerWidth)<2&&r.top>=t.bottom-1&&r.bottom<=f.top+1&&f.bottom>=innerHeight-12&&[...document.querySelectorAll('#card-close,#card-theme,#card-enlarge,#card-display-actions summary')].every(b=>b.getBoundingClientRect().width>=44&&b.getBoundingClientRect().height>=44)})(),hidden:label=>label}})()`.replace(",hidden:label=>label",""));
   assert.ok(fit.valid&&fit.fits&&fit.workspace&&fit.w>0&&fit.h>0&&fit.outline==="0.8px",JSON.stringify({w,h,label,fit}));
   const shot=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(audit,theme+"-"+w+"x"+h+"-wireframe-"+label+".png"),Buffer.from(shot.data,"base64"));
  }
  await ev("document.querySelector('#card-close').click()");await sleep(80);
  assert.equal(await ev("document.querySelector('#card-wireframe').childElementCount"),0,"Closed card releases geometry and encoded image");
 }
 console.log("PASS: 12 card wireframe views, physical geometry, corrected vertical response, persistent inclination, upright pitch and rotation reset, lifecycle and browser fallback");
 // Test the actual displayed rounded card (not only the backing canvas)
 // in all four presentation directions, using synthetic saved-code data.
 for(const [w,h,theme] of [[320,480,"dark"],[393,873,"light"],[740,393,"monochrome"],[1280,900,"dark"]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
  for(const [format,payload] of [["qrcode","mnml presentation"],["ean13","4006381333931"]]){
   await ev(`(()=>{document.documentElement.dataset.theme=${JSON.stringify(theme)};const c=document.createElement("canvas");CodeTools.generate(c,${JSON.stringify(format)},${JSON.stringify(payload)});window.presentationSource=c;CodeTools.enlarge(c,${JSON.stringify(format)},true)})()`);
   for(let i=0;i<4;i++){
    await sleep(280);
    const state=await ev(`(()=>{const d=document.querySelector('#code-fullscreen'),c=document.querySelector('#code-full-preview'),r=c.getBoundingClientRect(),stage=document.querySelector('#code-full-stage').getBoundingClientRect();return {rect:r.toJSON(),turn:Number(d.dataset.rotation)/90,card:d.dataset.presentation==='card',fit:r.left>=stage.left&&r.right<=stage.right+.5&&r.top>=stage.top&&r.bottom<=stage.bottom+.5,targets:[...d.querySelectorAll('button:not([hidden])')].every(b=>b.getBoundingClientRect().width>=44&&b.getBoundingClientRect().height>=44),corner:c.getContext('2d').getImageData(0,0,1,1).data[3]}})()`);
    assert.ok(state.card&&state.fit&&state.targets&&state.corner===0,JSON.stringify({w,h,format,state}));
    const r=state.rect,q=state.turn,clip={x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.right)-Math.floor(r.x),height:Math.ceil(r.bottom)-Math.floor(r.y),scale:1};
    const shot=await send("Page.captureScreenshot",{format:"png",clip});
    const result=await ev(`(async()=>{const image=new Image();image.src="data:image/png;base64,${shot.data}";await image.decode();const c=document.createElement("canvas"),q=${q};c.width=q%2?image.height:image.width;c.height=q%2?image.width:image.height;const g=c.getContext("2d");if(q===1)g.setTransform(0,-1,1,0,0,c.height);else if(q===2)g.setTransform(-1,0,0,-1,c.width,c.height);else if(q===3)g.setTransform(0,1,-1,0,c.width,0);g.drawImage(image,0,0);return CodeTools.decode(c)?.text})()`);
    if(result!==payload){await fs.writeFile(path.join(audit,"presentation-failed.png"),Buffer.from(shot.data,"base64"));console.log("Presentation failure",JSON.stringify({w,h,q,format,state,source:await ev("[presentationSource.width,presentationSource.height,document.querySelector('#code-full-preview').width,document.querySelector('#code-full-preview').height]")}));}
    assert.equal(result,payload,"Rendered "+format+" card decodes at "+w+"x"+h+" angle "+q*90);
    if(w===393&&format==="qrcode"){const full=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(audit,"presentation-"+q*90+".png"),Buffer.from(full.data,"base64"));}
    await ev("document.querySelector('#code-rotate').click()");
   }
   await ev("document.querySelector('#code-full-close').click();window.presentationSource.width=window.presentationSource.height=1;delete window.presentationSource");
  }
 }
 console.log("PASS: 32 rendered full-card presentations, QR and EAN-13, all four quarter-turns, four viewport/theme configurations");
 console.log("PASS: 12 real view layouts, title order, 44 px controls, borderless strips and bounded preview");
 await ev("navigator.serviceWorker.ready");
 await sleep(250);
 assert.equal(await ev("(async()=> (await caches.keys()).some(k=>k.startsWith('local-apps-shell-')))()"),true,"Missing offline cache");
 assert.equal(await ev("(async()=> !!await caches.match('/codes/vendor/zxing.min.js')&&!!await caches.match('/codes/vendor/bwip-js.min.js'))()"),true,"Missing offline decoder");
 server.kill();
 await send("Page.navigate",{url:origin+"/codes/#generate"});
 await sleep(650);
 assert.equal(await ev("typeof CodeTools !== 'undefined'"),true,"Offline page unavailable");
 assert.equal(await ev("(async()=>{await Promise.all([CodeTools.ensure('generate'),CodeTools.ensure('decode')]);const c=document.createElement('canvas');CodeTools.generate(c,'qrcode','offline');return CodeTools.decode(c).text})()"),"offline");
 // Offline file scanning must use the same local worker and precached
 // engine, not merely the already-loaded main-thread decoder.
 await ev("location.hash='scan'");await sleep(100);
 await ev(`(async()=>{const c=document.createElement("canvas");CodeTools.generate(c,"qrcode","offline import");const b=await new Promise(r=>c.toBlob(r,"image/png"));const t=new DataTransfer();t.items.add(new File([b],"offline.png",{type:"image/png"}));const f=document.querySelector("#scan-file");f.files=t.files;f.dispatchEvent(new Event("change"));})()`);
 let offlineResult=false;for(let i=0;i<100;i++){if(await ev("document.querySelector('#scan-text').value==='offline import'")){offlineResult=true;break;}await sleep(50);}
 assert.ok(offlineResult,"Offline worker import");
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log("PASS: responsive layout; offline generation and decoding; no external requests");
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
