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
 let unloadPrompts=0;
 let seq=0;const pending=new Map(),errors=[],outside=[];
 /** Resolve CDP replies and explicitly confirm the synthetic edit discard on reload. */
 ws.onmessage=e=>{const x=JSON.parse(e.data);
  if(x.method==="Page.javascriptDialogOpening"&&x.params.type==="beforeunload"){
   unloadPrompts++;
   void send("Page.handleJavaScriptDialog",{accept:true});
   return;
  }
  if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}else if(x.method==="Runtime.exceptionThrown")errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text);else if(x.method==="Network.requestWillBeSent"&&/^https?:/.test(x.params.request.url)&&!x.params.request.url.startsWith(origin+"/"))outside.push(x.params.request.url);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await send("Page.enable");await send("Runtime.enable");await send("Network.enable");await send("Page.bringToFront");await send("Emulation.setFocusEmulationEnabled",{enabled:true});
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
   if(url.defaultValue!=="https://")throw Error("Media URL starter");
   $("media-link-form").reset();
   if(url.value!=="https://")throw Error("Media URL starter");
   const paste=(field,value)=>{const data=new DataTransfer();data.setData("text/plain",value);return !field.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));};
   if(!paste(url,"http://example.invalid/video.mp4")||url.value!=="http://example.invalid/video.mp4")throw Error("Full URL replaces scheme starter");
   if(paste(url,"https://other.invalid"))throw Error("Edited URL must keep ordinary paste behavior");
   url.value="";url.dispatchEvent(new Event("input",{bubbles:true}));if(url.value!=="")throw Error("URL prefix must remain removable");

   url.value="https://example.invalid/"+"x".repeat(2000);
   for(const theme of ["dark","light","monochrome"]){
    document.documentElement.dataset.theme=theme;
    check(url);
    url.focus({preventScroll:true});
    const cs=getComputedStyle(url),r=url.getBoundingClientRect(),panel=$("links").getBoundingClientRect();
    if(cs.outlineOffset!=="-1px"||cs.outlineWidth!=="1px"||cs.borderRadius!=="0px"||cs.borderLeftColor!==cs.outlineColor)throw Error("Shared single inset focus border "+theme+" "+JSON.stringify([cs.outlineOffset,cs.outlineWidth,cs.borderRadius,cs.borderLeftColor,cs.outlineColor]));
    if(r.left<panel.left+3||r.right>panel.right-3)throw Error("URL border clips in nested panel");
    const start=r.width,action=$("media-link-import").getBoundingClientRect();
    $("media-link-import").hidden=true;$("media-link-cancel").hidden=false;
    const stop=$("media-link-cancel").getBoundingClientRect();
    if(action.x!==stop.x||action.y!==stop.y||action.width!==stop.width||action.height!==stop.height||url.getBoundingClientRect().width!==start)throw Error("Import and cancel must share stable slot");
    $("media-link-cancel").hidden=true;$("media-link-import").hidden=false;
    url.blur();
   }
   document.documentElement.dataset.theme="dark";
   location.hash="settings";
   for(let i=0;i<60&&$("settings").hidden;i++)await sleep(25);
   if($("settings").hidden)throw Error("Settings failed to open");
   for(const section of $("media-settings-nav").querySelectorAll("button")){
    if(section.textContent.trim()||section.querySelectorAll("svg.fa-icon").length!==1||!section.getAttribute("aria-label")||!section.classList.contains("app-explain"))throw Error("Settings section must be an accessible icon-only command");
    const target=section.getBoundingClientRect();if(target.width<44||target.height<44)throw Error("Settings section target too small");

    section.click();
    const panel=$("settings").querySelector("[data-settings-panel]:not([hidden])");
    if(!panel||panel.dataset.settingsPanel!==section.dataset.settingsSection)throw Error("Settings section");
    if(parseFloat(getComputedStyle(section).borderBottomWidth)>0&&getComputedStyle(section).borderBottomColor!=="rgba(0, 0, 0, 0)")throw Error("Decorative selected section border");
    if(panel.querySelector("h2").getBoundingClientRect().height<1)throw Error("Selected subsection title missing");

    for(const node of panel.querySelectorAll(".app-bounded,.studio-setting-selector")){
     const r=node.getBoundingClientRect();if(r.right>workspace.getBoundingClientRect().right+1||r.left<workspace.getBoundingClientRect().left-1)throw Error("Settings selector overflow");
     if(node.matches(".studio-setting-selector")&&node.querySelectorAll('[aria-pressed=true]').length!==1)throw Error("Setting selection");
    }
   }
   if(workspace.scrollWidth>workspace.clientWidth+1||Math.abs(workspace.scrollLeft)>1)throw Error("Horizontal scroll in workspace");
   return "PASS "+innerWidth+"x"+innerHeight+" DPR "+devicePixelRatio+": URL and settings borders";
  }).toString()+")()"));
 }
 // Real initial touch on the left of the prefilled scheme must append,
 // rather than insert before the scheme. Subsequent intentional caret
 // placement and deletion are unrestricted.
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 await send("Page.navigate",{url:origin+"/media/#links"});await sleep(350);
 const field=await ev("(()=>{const f=document.querySelector('#media-link-url');f.value='https://';document.activeElement?.blur();const r=f.getBoundingClientRect();return {x:r.left+3,y:r.top+r.height/2}})()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[field]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await sleep(180);
 assert.equal(await ev("document.querySelector('#media-link-url').selectionStart"),8);
 await send("Input.insertText",{text:"example.invalid"});
 assert.equal(await ev("document.querySelector('#media-link-url').value"),"https://example.invalid");
 await ev("document.querySelector('#media-link-form').reset();document.activeElement.blur()");
 console.log("PASS: real touch positions URL caret after editable HTTPS prefix");
 await send("Page.navigate",{url:origin+"/media/#images"});await sleep(500);
 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m)};
  check(document.title==="Media","Media name");
  for(const [initial,expected] of [["","https://"],["http://example.invalid/old","http://example.invalid/old"]]){
   const result=AppUI.ask("Web URL (empty removes link)",initial,{inputMode:"url",maxLength:8192});
   const dialog=document.querySelector(".app-question[open]"),input=dialog.querySelector("input");
   check(input.value===expected,"New URL starter / existing URL preserved");
   if(!initial)check(input.selectionStart===8&&input.selectionEnd===8,"Caret follows HTTPS scheme");
   input.value="";dialog.querySelector("form").requestSubmit();check(await result==="","Empty URL removal preserved");
  }
  const ordinary=AppUI.ask("Name","");check(document.querySelector(".app-question[open] input").value==="","Ordinary text input stays empty");peaBack();check(await ordinary===null,"Cancel URL test");

  check($("media-view-title").textContent==="Images","Visible view identity");
  const nav=document.querySelector('[data-view="video"]');
  check(nav.tagName==="BUTTON"&&nav.classList.contains("app-explain"),"Local button navigation and purpose help");
  nav.dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));
  check($("app-icon-help")?.open&&location.hash==="#images","Help does not navigate");
  peaBack();check(!$("app-icon-help").open,"Back dismisses help");

  let fileOpened=false;const picker=$("image-file"),oldClick=picker.click;picker.click=()=>{fileOpened=true;};
  $("open-image").click();check(fileOpened&&!$("media-source-dialog").open,"Direct file import");picker.click=oldClick;
  check(!$("direct-image").closest(".studio-sources").matches('[hidden]'),"Direct capture");
  const img=document.createElement("canvas");img.width=640;img.height=480;const g=img.getContext("2d");g.fillStyle="#aaa";g.fillRect(0,0,640,480);
  const blob=await new Promise(r=>img.toBlob(r,"image/png"));check(await MediaImports.image(new File([blob],"fixture.png",{type:"image/png"}),true),"image import");
  const c=$("crop-preview");check(c.width*c.height>1,"image canvas active");
  check(getComputedStyle($("open-image").parentElement).display==="none","Loaded image hides sources");
  check($("custom-ratio").hidden,"Free crop hides custom fields");
  $("ratio-open").click();check($("ratio-dialog").open&&$("ratio-dialog").querySelectorAll(".visual-card svg").length===9,"Visual crop ratios");
  $("ratio-dialog").querySelector('[data-ratio="16/9"]').click();
  check(!$("ratio-dialog").open&&$("ratio-label").textContent==="16:9","Ratio selected");
  $("ratio-open").click();$("ratio-custom").click();check(!$("custom-ratio").hidden,"Custom fields available");
  $("ratio-w").value=2;$("ratio-h").value=3;$("ratio-set").click();
  check($("ratio-label").textContent==="2:3"&&$("custom-ratio").hidden,"Custom ratio set");
  $("ratio-open").click();$("ratio-dialog").querySelector('[data-ratio="free"]').click();
  check($("ratio-label").textContent==="Free"&&$("custom-ratio").hidden,"Return to free crop");
  check($("image-actions").querySelectorAll(":scope > button, :scope > .media-disabled-help > button").length===4&&$("replace-image").closest(".app-menu-panel"),"Compact footer");
  const disabled=$("image-undo").disabled?$("image-undo"):$("image-redo");
  check(disabled.disabled&&disabled.parentElement.getAttribute("role")==="button"&&
      disabled.parentElement.tabIndex===0&&getComputedStyle(disabled).pointerEvents==="none"&&
      ["flex","inline-flex"].includes(getComputedStyle(disabled.parentElement).display)&&
      disabled.parentElement.getBoundingClientRect().width>=44,
      "Disabled command retains separate help target "+JSON.stringify({
       role:disabled.parentElement.getAttribute("role"),tab:disabled.parentElement.tabIndex,
       pointer:getComputedStyle(disabled).pointerEvents,
       display:getComputedStyle(disabled.parentElement).display,
       width:disabled.parentElement.getBoundingClientRect().width}));
  disabled.parentElement.dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));
  check($("app-icon-help").open&&$("app-icon-help").querySelector("p").textContent.includes("unavailable"),"Disabled action help");
  peaBack();

  $("image-actions").querySelector("summary").click();check($("image-actions").querySelector("details").open,"Context actions");
  peaBack();check(!$("image-actions").querySelector("details").open,"Back closes context menu");
  location.hash="settings";await sleep(100);
  document.querySelector('[data-settings-section="preview"]').click();
  const settingsWave=document.querySelector('[data-settings-section="waveform"]');
  settingsWave.dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true}));
  check($("app-icon-help").open&&$("app-help-title").textContent==="Waveform"&&settingsWave.getAttribute("aria-pressed")==="false","Section icon purpose help without changing selection");
  peaBack();

  document.querySelector('[data-setting="media-preview-quality"] [data-value=fast]').click();
  check(MediaPrefs.quality==="fast","Quality selector updates preference");
  document.querySelector('[data-settings-section="recording"]').click();
  const limit=$("media-import-limit"),prior=MediaPrefs.importMiB,stored=localStorage.getItem("pea-media-preferences");
  check(limit.hidden&&limit.nextElementSibling.classList.contains("app-bounded"),"Bounded import size");
  const write=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){if(key==="pea-media-preferences")throw Error("fixture write failure");return write.call(this,key,value);};
  try{limit.value="37";limit.dispatchEvent(new Event("change",{bubbles:true}));check(MediaPrefs.importMiB===prior&&Number(limit.value)===prior&&localStorage.getItem("pea-media-preferences")===stored,"Failed write rolls back");check($("media-settings-status").textContent==="Unable to save media preferences.","Write failure explained");}finally{Storage.prototype.setItem=write;}
  const pick=limit.nextElementSibling.querySelector(".app-bounded-value");
  pick.click();await sleep(50);check(document.querySelector(".app-choice-dialog[open]"),"Limit chooser");
  peaBack();await sleep(50);check(MediaPrefs.importMiB===prior,"Cancel preserves limit");
  document.querySelector('[data-settings-section="waveform"]').click();
  const wave=$("media-waveform"),oldWave=wave.checked,waveLimit=$("media-wave-seconds").value;
  wave.checked=false;wave.dispatchEvent(new Event("change",{bubbles:true}));check($("media-wave-seconds").closest(".settings-row").hidden,"Inactive waveform limit hidden");
  wave.checked=true;wave.dispatchEvent(new Event("change",{bubbles:true}));check(!$("media-wave-seconds").closest(".settings-row").hidden&&$("media-wave-seconds").value===waveLimit,"Waveform limits retained");
  wave.checked=oldWave;wave.dispatchEvent(new Event("change",{bubbles:true}));

  location.hash="images";await sleep(100);check(c.width*c.height<=197500,"Fast canvas budget");

  $("tool-adjust").click();$("adjust-value").value="20";$("adjust-value").dispatchEvent(new Event("input"));await sleep(80);
  const dirty=MediaUnsaved.image();check(dirty,"pending image adjustment");
  location.hash="links";await sleep(100);check(c.width*c.height===1,"hidden image buffer released");check(MediaUnsaved.image()===dirty,"pending image retained");
  location.hash="images";await sleep(100);check(c.width*c.height>1&&MediaUnsaved.image()===dirty,"image preview reconstructed");
  // Short local mono WAV; no external media or filesystem input.
  const rate=8000,n=rate*3,buffer=new ArrayBuffer(44+n*2),view=new DataView(buffer);
  function str(i,x){for(const ch of x)view.setUint8(i++,ch.charCodeAt(0))}
  str(0,"RIFF");view.setUint32(4,36+n*2,true);str(8,"WAVEfmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);str(36,"data");view.setUint32(40,n*2,true);
  for(let i=0;i<n;i++)view.setInt16(44+2*i,Math.round(1000*Math.sin(i*.1)),true);
  location.hash="audio";await sleep(100);check(await MediaImports.audio(new File([buffer],"fixture.wav",{type:"audio/wav"}),true),"audio import");
  $("audio-start").value="0:00.500";$("audio-start").dispatchEvent(new Event("input"));const start=$("audio-start").value;
  const player=$("audio-preview");await sleep(150);player.currentTime=.75;await sleep(100);
  location.hash="images";await sleep(150);check(!player.hasAttribute("src"),"hidden audio decoder detached");
  location.hash="audio";for(let i=0;i<80&&player.readyState<1;i++)await sleep(25);
  check(player.hasAttribute("src")&&player.readyState>=1,"audio decoder restored");check($("audio-start").value===start,"trim preserved");for(let i=0;i<80&&Math.abs(player.currentTime-.75)>=.15;i++)await sleep(25);check(Math.abs(player.currentTime-.75)<.15,"playhead restored: "+player.currentTime);
  return "PASS: inactive image buffers and audio decoder released; pending edit, trim and playhead preserved";
 }).toString()+")()"));
 await send("Page.navigate",{url:origin+"/media/#images"});await send("Page.reload");await sleep(500);
 assert.equal(unloadPrompts,1,"Reload protects unsaved media edits exactly once");

 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),assert=(ok,message)=>{if(!ok)throw Error(message);};
  const calls=[],released=[],opened=[];
  window.PeaNative={armMediaCapture:(...a)=>{calls.push(a);return true;},releaseMediaCapture:name=>released.push(name)};
  for(const kind of ["image","video"]){
   const picker=$(kind+"-capture-file");let launched=false;picker.click=()=>{launched=true;};
   $("direct-"+kind).click();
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
