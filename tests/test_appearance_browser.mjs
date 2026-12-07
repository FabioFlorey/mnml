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
 await send("Page.navigate",{url:origin+"/settings/"});
 await sleep(600);
 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),sleep=ms=>new Promise(r=>setTimeout(r,ms)),assert=(ok,message)=>{if(!ok)throw Error(message);};
  async function wait(fn,message){for(let i=0;i<100;i++){if(fn())return;await sleep(40);}throw Error(message);}
  const A=PeaAppearance;
  assert($("palette-preview").firstElementChild.textContent==="mnml","Theme preview brand");
  assert($("preset-preview").firstElementChild.textContent==="mnml","Preset preview brand");
  assert(A.current()==="dark","Initial theme");
  assert(A.themes().length===3&&document.querySelector('[data-theme-choice="custom"]').hidden,"Empty Custom must not appear");
  $("theme").click();assert(A.current()==="monochrome","Dark -> Monochrome");
  $("theme").click();assert(A.current()==="light","Without Custom: Monochrome -> Light");
  document.querySelector('[data-theme-choice="dark"]').click();
  const presetDialog=$("preset-dialog"),presetList=$("preset-list"),gallery=$("preset-gallery-dialog");
  const section=key=>{document.querySelector('[data-section="'+key+'"]').click();assert([...document.querySelectorAll("[data-settings-panel]")].filter(n=>!n.hidden).map(n=>n.dataset.settingsPanel).join()===key,"Only active panel visible");};
  const preset=name=>{if(!gallery.open)$("preset-open").click();presetList.querySelector('[data-preset="'+name+'"]').click();};
  const wall=()=>{section("wallpaper");$("wallpaper-edit").click();};
  section("language");assert($("language-options").getBoundingClientRect().width>0&&$("appearance-themes").getBoundingClientRect().width===0,"Inactive themes are hidden");
  section("themes");assert($("appearance-themes").querySelectorAll(".theme-sample").length===3,"Faithful base theme previews");
  const old=A.current(),raw=localStorage.getItem("phone-monitor-theme"),set=Storage.prototype.setItem;
  try{Storage.prototype.setItem=function(k,v){if(k==="phone-monitor-theme")throw Error("Fixture write failure");return set.call(this,k,v);};document.querySelector('[data-theme-choice="light"]').click();assert(A.current()===old&&localStorage.getItem("phone-monitor-theme")===raw&&$("appearance-status").textContent.includes("Unable to save"),"Failed theme selection preserves actual state");}
  finally{Storage.prototype.setItem=set;}
  document.querySelector('[data-theme-choice="light"]').click();document.querySelector('[data-theme-choice="dark"]').click();
  assert(A.current()==="dark"&&$("appearance-status").textContent==="Saved.","Successful choice saves quietly");
  const before=JSON.stringify(A.settings()),beforeTheme=A.current(),beforeRaw=localStorage.getItem("phone-monitor-theme");
  try{Storage.prototype.setItem=function(k,v){if(k==="pea-appearance-v1")throw Error("Fixture write failure");return set.call(this,k,v);};let failed=false;try{A.savePalette("#102030","#ffffff");}catch{failed=true;}assert(failed&&JSON.stringify(A.settings())===before&&A.current()===beforeTheme&&localStorage.getItem("phone-monitor-theme")===beforeRaw,"Failed palette commit rolls back theme selection");}finally{Storage.prototype.setItem=set;}

  assert(presetList.children.length===8,"Base themes missing");
  const positions=[...$("appearance-themes").children].map(b=>b.getBoundingClientRect().top);
  assert(positions.length===3&&positions.every(y=>y===positions[0]),"Base themes must share a row");
  for(const button of presetList.children){
   if(!gallery.open)$("preset-open").click();button.click();assert(presetDialog.open&&!$("palette-dialog").open,"Preset must open directly");
   assert($("preset-title").textContent===button.dataset.preset,"Preset name missing");
   assert(A.settings().custom===null,"Preset saved before Apply");
   assert(window.peaBack()&&!presetDialog.open&&gallery.open,"Back cancels preview and returns to gallery");
  }
  preset("Monokai");
  assert($("preset-preview").style.backgroundColor==="rgb(39, 40, 34)","Monokai background");
  assert($("preset-preview-accent").style.color==="rgb(166, 226, 46)","Monokai accent");
  $("preset-apply").click();
  assert(A.current()==="preset"&&A.settings().custom===null&&A.palette().background==="#272822"&&A.palette().accent==="#a6e22e","Monokai not saved");
  assert(A.themes().length===3,"Preset must not occupy the custom slot");
  section("themes");$("custom-edit").click();
  const color=(key,value)=>{document.querySelector('[data-color-choice="'+key+'"]').click();$("palette-hex").value=value;$("palette-hex").dispatchEvent(new Event("input"));};
  color("background","#102030");color("accent","#102030");
  assert($("palette-save").disabled&&$("palette-status").textContent.includes("contrast"),"Invalid contrast accepted");
  color("accent","#85d7ff");
  $("color-red").value="132";$("color-red").dispatchEvent(new Event("input"));
  assert($("palette-hex").value==="#84d7ff","RGB editing failed");
  $("palette-save").click();
  assert(A.current()==="custom"&&A.palette().background==="#102030"&&A.palette().accent==="#84d7ff","Custom palette not saved");
  assert(getComputedStyle(document.documentElement).getPropertyValue("--site-bg").trim()==="#102030","Custom palette not applied");
  assert(!document.querySelector('[data-theme-choice="custom"]').hidden,"Saved Custom hidden");
  section("themes");$("custom-edit").click();color("accent","#ffffff");assert(window.peaBack(),"Back should close palette dialog");await sleep(50);
  assert(!$("palette-dialog").open&&A.palette().accent==="#84d7ff","Cancelled edit changed theme");
  const c=document.createElement("canvas");c.width=1800;c.height=1000;const g=c.getContext("2d");g.fillStyle="#113355";g.fillRect(0,0,1800,1000);g.fillStyle="#dd9944";g.fillRect(400,0,300,1000);
  const blob=await new Promise(r=>c.toBlob(r,"image/png"));const dt=new DataTransfer();dt.items.add(new File([blob],"fixture.png",{type:"image/png"}));
  wall();
  $("wallpaper-file").files=dt.files;$("wallpaper-file").dispatchEvent(new Event("change"));
  await wait(()=>$("wallpaper-preview").hidden===false,"Wallpaper not previewed");
  assert(!A.settings().wallpaper&&!document.documentElement.hasAttribute("data-wallpaper"),"Wallpaper saved before Apply");
  await wait(()=>$("wallpaper-image").naturalWidth>0,"Wallpaper preview invalid");
  assert($("wallpaper-image").naturalWidth<=1600,"Wallpaper not resized");
  $("wallpaper-opacity").value="25";$("wallpaper-opacity").dispatchEvent(new Event("change"));
  assert($("wallpaper-image").style.opacity==="0.25"&&A.settings().opacity===15,"Wallpaper draft opacity");
  $("wallpaper-apply").click();await sleep(50);
  assert(A.settings().wallpaper&&document.documentElement.hasAttribute("data-wallpaper"),"Wallpaper not applied");
  assert(getComputedStyle(document.body,"::before").opacity==="0.25","Wallpaper opacity");
  wall();$("wallpaper-remove").click();assert(window.peaBack(),"Back should cancel wallpaper");await sleep(50);assert(A.settings().wallpaper,"Cancel removed saved wallpaper");
  $("theme").click();assert(A.current()==="light"&&A.palette().background==="#f5f5f5"&&!document.documentElement.hasAttribute("data-wallpaper"),"Custom -> Light");
  $("theme").click();assert(A.current()==="dark"&&A.palette().background==="#111111"&&!document.documentElement.hasAttribute("data-wallpaper"),"Light -> Dark");
  $("theme").click();assert(A.current()==="monochrome"&&!document.documentElement.hasAttribute("data-wallpaper"),"Dark -> Monochrome");
  $("theme").click();assert(A.current()==="custom"&&A.palette().background==="#102030"&&document.documentElement.hasAttribute("data-wallpaper"),"Monochrome -> Custom");
  section("themes");preset("Nord");$("preset-apply").click();
  assert(A.current()==="preset"&&A.palette().background==="#2e3440"&&A.settings().wallpaper&&A.settings().opacity===25&&A.settings().custom.background==="#102030","Preset overwrote manual palette or wallpaper");
  document.querySelector('[data-theme-choice="custom"]').click();assert(A.palette().background==="#102030","Manual palette not restored");
  section("themes");$("custom-edit").click();color("background","#102030");color("accent","#84d7ff");$("palette-save").click();
  wall();$("wallpaper-all").click();assert([...$("wallpaper-apps").querySelectorAll("input")].every(c=>!c.checked),"Clear all failed");
  assert(A.settings().apps.join(",")===A.apps.join(","),"Selection persisted before Apply");
  for(const name of ["launcher","planner","codes","games"]){document.querySelector('#wallpaper-apps input[value="'+name+'"]').click();}
  $("wallpaper-apply").click();await sleep(50);
  assert(A.settings().apps.join(",")==="launcher,planner,codes,games","Multi-selection failed");
  assert(!document.documentElement.hasAttribute("data-wallpaper"),"Excluded settings wallpaper");
  return "PASS: conditional Custom cycle, RGB/hex dialog, contrast guard, local JPEG, multi-selection";
 }).toString()+")()"));
 await send("Page.navigate",{url:origin+"/codes/#cards"});await sleep(500);
 assert.equal(await ev("PeaAppearance.palette().background"),"#102030");
 assert.equal(await ev("document.documentElement.hasAttribute('data-wallpaper')"),true);
 await send("Page.navigate",{url:origin+"/planner/"});await sleep(500);
 assert.equal(await ev("document.documentElement.hasAttribute('data-wallpaper')"),true);
 await send("Page.navigate",{url:origin+"/rss/settings/"});await sleep(500);
 assert.equal(await ev("document.documentElement.hasAttribute('data-wallpaper')"),false);
 await send("Page.navigate",{url:origin+"/"});await sleep(500);
 assert.equal(await ev("document.documentElement.hasAttribute('data-wallpaper')"),true);
 await send("Page.navigate",{url:origin+"/settings/"});await sleep(500);
 for(const [width,height] of [[320,480],[393,740],[740,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  for(const key of ["language","themes","wallpaper"]){
   await ev(`document.querySelector('[data-section="${key}"]').click()`);
   assert.equal(await ev("document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.settings-nav button')].every(b=>b.getBoundingClientRect().width>=44&&b.getBoundingClientRect().height>=44)&&document.querySelectorAll('[data-settings-panel]:not([hidden])').length===1"),true,"Section layout "+key+" "+width);
  }
  const audit=path.join(process.cwd(),"android/build/settings-ui-audit");await fs.mkdir(audit,{recursive:true});
  for(const key of ["language","themes","wallpaper"]){
   await ev(`document.querySelector('[data-section="${key}"]').click();document.fonts.ready.then(()=>true)`);
   const shot=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(audit,`${width}x${height}-${key}.png`),Buffer.from(shot.data,"base64"));
  }
  await ev("document.querySelector('[data-section=themes]').click();document.querySelector('#preset-open').click()");
  assert.equal(await ev("document.querySelector('#preset-gallery-dialog').open&&[...document.querySelectorAll('.preset-choice')].every(b=>b.getBoundingClientRect().width>=44&&b.getBoundingClientRect().height>=44&&b.querySelector('.theme-sample'))"),true,"Visual gallery "+width);
  const galleryShot=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(audit,`${width}x${height}-gallery.png`),Buffer.from(galleryShot.data,"base64"));
  await ev("document.querySelector('#preset-gallery-close').click()");
 }
 await ev("document.querySelector('[data-section=wallpaper]').click();document.getElementById('wallpaper-edit').click();document.getElementById('wallpaper-remove').click();document.getElementById('wallpaper-apply').click()");
 assert.equal(await ev("PeaAppearance.settings().wallpaper"),"");
 await ev("document.querySelector('[data-section=themes]').click();document.getElementById('appearance-reset').click()");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await sleep(100);
 assert.equal(await ev("PeaAppearance.current()"),"dark");
 assert.equal(await ev("PeaAppearance.settings().custom"),null);
 assert.equal(await ev("PeaAppearance.themes().length"),3);
 assert.equal(await ev("document.querySelector('[data-theme-choice=custom]').hidden"),true);
 // Legacy settings migrate to a stable Custom palette and retain both old colors.
 await ev("localStorage.setItem('pea-appearance-v1',JSON.stringify({palettes:{light:{background:'#eeeeee',accent:'#112233'},dark:{background:'#112233',accent:'#eeeeee'}},scope:'launcher'}));localStorage.setItem('phone-monitor-theme','light')");
 await send("Page.reload");await sleep(500);
 assert.equal(await ev("PeaAppearance.settings().custom.background"),"#eeeeee");
 assert.equal(await ev("PeaAppearance.settings().legacyPalettes.dark.background"),"#112233");
 assert.equal(await ev("PeaAppearance.settings().apps.join(',')"),"launcher,settings");
 assert.equal(await ev("PeaAppearance.palette().background"),"#f5f5f5");
 await ev("PeaAppearance.select('dark')");
 await send("Page.reload");await sleep(500);
 assert.equal(await ev("PeaAppearance.settings().custom.background"),"#eeeeee","Migration changed after reload");
 await ev("localStorage.setItem('pea-appearance-v1',JSON.stringify({version:2,custom:{background:'#102030',accent:'#84d7ff'},apps:['monitor'],opacity:15,wallpaper:''}))");
 await send("Page.reload");await sleep(500);
 assert.equal(await ev("PeaAppearance.settings().version"),3);
 assert.deepEqual(await ev("PeaAppearance.settings().apps.sort()"),["device","tools"]);
 await ev("PeaAppearance.saveWallpaper('',15,['device'])");
 await send("Page.reload");await sleep(500);
 assert.equal(await ev("PeaAppearance.settings().apps.join(',')"),"device");
 await ev("localStorage.setItem('pea-appearance-v1',JSON.stringify({version:3,custom:{background:'#102030',accent:'#84d7ff'},apps:['media-studio'],opacity:15,wallpaper:''}))");
 await send("Page.reload");await sleep(500);
 assert.equal(await ev("PeaAppearance.settings().apps.join(',')"),"media");
 await ev("PeaAppearance.reset()");
 await ev("navigator.serviceWorker.ready");
 await sleep(250);
 assert.equal(await ev("(async()=>!!await caches.match('/settings/settings.js'))()"),true,"Settings offline cache missing");
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log("PASS: cross-app persistence, scope, layout, reset, offline cache; no external requests");
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
