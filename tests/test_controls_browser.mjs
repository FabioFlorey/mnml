// Expanded control audit: visible text and icon controls, native selects and unstyled fields.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-appearance-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,server
from apps.notes import backend as notes
from apps.rss import backend as rss
root=pathlib.Path(sys.argv[1])
notes.DB=root/'notes.sqlite3';rss.DB=root/'rss.sqlite3'
import uuid
notes.action("folder",{"operation":"add","name":"Folder"})
folder=notes.state()["folders"][0]["id"]
n=notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Pinned fixture","folder":folder,"blocks":[{"type":"text","runs":[{"text":"Save","marks":[]}]}]})
notes.action("pin",{"id":n["id"],"pinned":True})
notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Unfiled fixture","blocks":[{"type":"text","runs":[{"text":"Close","marks":[]}]}]})

import time
from apps.monitor import backend as monitor
monitor.snapshot=lambda:{"timestamp":"2026-11-29T12:00:00+00:00","battery":{"percentage":65,"status":"DISCHARGING"},"memory":{"total":8000000000,"available":4000000000},"storage":{"total":100000000000,"used":40000000000,"free":60000000000},"system":{"model":"Audit device","cpuCount":8},"network":{"transport":"Wi-Fi"}}
notes.action("point_folder_create",{"name":"Audit points"})
notes.action("point_create",{"name":"Audit destination","folder":"","latitude":40.0,"longitude":14.0,"accuracy":3,"captured":int(time.time()*1000)})
rss.action("preferences",{"foreground":0,"background":0,"images":0})
rss.save_feed({"url":"https://example.invalid/feed","title":"Settings","category":"Folder"})
with rss.db() as c:c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) SELECT id,'example','Save','https://example.invalid/article','Close',1,1 FROM feeds")
server.PUBLIC["/android-launcher/"]=server.ROOT/"android"/"assets"/"index.html"
for path,name in [("/nfc/","index.html"),("/nfc/nfc.js","nfc.js"),("/nfc/nfc.css","nfc.css")]:
 server.PUBLIC[path]=server.ROOT/"android"/"assets"/"nfc"/name
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(http.server_port,flush=True)
http.serve_forever()`,dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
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
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 const until=async(expression,message)=>{for(let i=0;i<150;i++){if(await ev(expression))return;await sleep(40);}throw Error(message);};
 const go=async path=>{await send("Page.navigate",{url:origin+path});await until("typeof PeaLanguage!=='undefined'&&document.readyState==='complete'","Load "+path);await sleep(100);};

 const output=process.argv[2];if(!output)throw Error("Provide an audit output directory");await fs.mkdir(output,{recursive:true});
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`
 window.calls=[];window.PeaNative={morseAllowed:()=>true,morseAvailable:()=>true,morseStart:()=>{},morseStop:()=>{},meshAllowed:()=>true,meshPrepare:token=>calls.push({kind:"prepare",token}),meshStart:()=>{},meshStop:()=>{},meshCreateGroup:()=>{},meshNfc:()=>{},meshTrustTap:()=>{},meshVisibleRoom:()=>{},meshPrivacy:()=>{},meshNotificationsAllowed:()=>false,meshCapture:()=>{},remindersAllowed:()=>true,requestReminderPermission:()=>{},nfcAvailable:()=>true,readNfc:()=>{},stopNfc:()=>{},monitorToolAllowed:()=>false,monitorActivityAllowed:()=>false,pointsAllowed:()=>true,opticalAllowed:()=>false,acousticAllowed:()=>false,setMonitorSensors:()=>{},setMonitorTool:()=>{},setPointSession:()=>{},setOpticalSession:()=>{},setAcousticSession:()=>{},setDiceShake:()=>{},setDiceTilt:()=>{},setTetrisTilt:()=>{},setRssShake:()=>{},setTheme:()=>{}};
 `});
 const rows=[];
 const configs=[["dark",360,740],["light",320,640],["monochrome",740,360]];
 const inspect=()=>{const css=getComputedStyle(document.documentElement),sample=document.createElement("span");document.body.append(sample);const rgb=v=>{sample.style.color=v;return getComputedStyle(sample).color;};const palette=Object.fromEntries(["fg","muted","accent"].map(k=>[k,rgb(css.getPropertyValue("--site-"+k).trim())]));sample.remove();
  const shown=n=>n.getClientRects().length&&!(n.closest("details:not([open])")&&!n.closest("summary"))&&getComputedStyle(n).visibility==="visible"&&!n.closest("[hidden]")&&(!n.closest("dialog")||n.closest("dialog").open);
  const name=n=>n.id?"#"+n.id:[n.tagName.toLowerCase(),...n.classList].slice(0,4).join(".")+(n.getAttribute("aria-label")?":"+n.getAttribute("aria-label"):"");
  const controls=[...document.querySelectorAll("button,a,summary")].filter(n=>shown(n)&&n.querySelector(":scope>.fa-icon,:scope>.instrument-icon"));
  const icons=[...document.querySelectorAll(".fa-icon,.instrument-icon")].filter(shown);
  const listSelectors=".app-index .app-name .fa-icon,#instrument-list button>:is(.instrument-icon,.fa-icon:first-child),.point-row>button:first-child>.fa-icon,.card-row>.fa-icon:first-child,.rss-folder-name>.fa-icon,.rss-library-open>.fa-icon,.mesh-avatar>.fa-icon,.notes-collection-name>.fa-icon";
  const listIcons=icons.filter(n=>n.matches(listSelectors)).map(n=>({item:name(n.closest("a,button")||n),w:Math.round(n.getBoundingClientRect().width),h:Math.round(n.getBoundingClientRect().height),color:getComputedStyle(n).color}));
  const iconDetail=icons.map(i=>{
   const n=i.closest("button,a,summary,[role=button]")||i.parentElement,ir=i.getBoundingClientRect(),r=n.getBoundingClientRect(),cs=getComputedStyle(n);
   const textRects=[];const walk=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let t;
   while((t=walk.nextNode())){
    if(!t.textContent.trim()||t.parentElement.closest("svg,[data-icon-count],[aria-hidden=true]")||!shown(t.parentElement))continue;
    const range=document.createRange();range.selectNodeContents(t);for(const q of range.getClientRects())if(q.width&&q.height)textRects.push({text:t.textContent.trim(),x:q.x,y:q.y,w:q.width,h:q.height});
   }
   const below=textRects.filter(q=>q.y>=ir.bottom-1&&q.x<ir.right+3&&q.x+q.w>ir.left-3).map(q=>q.text);
   return {item:name(n),glyph:i.getAttribute("class"),label:n.getAttribute("aria-label")||n.textContent.trim(),w:Math.round(ir.width),h:Math.round(ir.height),color:getComputedStyle(i).color,target:[Math.round(r.width),Math.round(r.height)],border:[cs.borderTopWidth,cs.borderRightWidth,cs.borderBottomWidth,cs.borderLeftWidth],tooltip:n.getAttribute("title"),textBelow:below,primary:n.matches("main>.app-nav>a"),iconOnly:n.classList.contains("icon-only")};
  });
  const primaryCaptions=iconDetail.filter(i=>i.primary&&(!i.iconOnly||i.textBelow.length)).map(i=>i.item);
  const belowIcons=iconDetail.filter(i=>i.textBelow.length).map(i=>({item:i.item,glyph:i.glyph,text:i.textBelow}));
  const allControls=[...document.querySelectorAll("button,a,summary,select,input,textarea,[role=button]")].filter(shown).map(n=>{
   const s=getComputedStyle(n),r=n.getBoundingClientRect();
   const label=n.getAttribute("aria-label")||n.textContent.trim().replace(/\s+/g," ").slice(0,100)||n.getAttribute("placeholder")||n.labels?.[0]?.textContent.trim().replace(/\s+/g," ").slice(0,100)||"";
   const type=n.tagName.toLowerCase(),border=["Top","Right","Bottom","Left"].map(k=>parseFloat(s["border"+k+"Width"]));
   return {item:name(n),type,inputType:n.type||"",label,classes:n.className?.baseVal??n.className,box:border.filter(v=>v>0).length>=3,border,appearance:s.appearance,background:s.backgroundColor,radius:s.borderRadius,selected:n.getAttribute("aria-pressed")||n.getAttribute("aria-current")||"",size:[Math.round(r.width),Math.round(r.height)],disabled:!!n.disabled,role:n.getAttribute("role")||"",context:n.closest("dialog")?.id||n.closest("section")?.id||"",font:s.fontFamily,options:type==="select"?[...n.options].map(o=>o.textContent.trim()).slice(0,20):[]};
  });
  return {allControls,iconDetail,primaryCaptions,belowIcons,page:location.pathname+location.hash,heading:document.querySelector("h1,h2")?.textContent?.trim(),palette,icons:icons.length,controls:controls.length,listIcons,
   overflow:document.documentElement.scrollWidth>innerWidth+1,
   hints:controls.filter(n=>n.hasAttribute("title")).map(name),
   unlabeled:controls.filter(n=>!n.getAttribute("aria-label")&&!n.textContent.trim()).map(name),
   boxes:controls.filter(n=>{const s=getComputedStyle(n);return ["Top","Bottom","Left","Right"].filter(k=>parseFloat(s["border"+k+"Width"])>0).length>=3;}).map(name),
   sizes:controls.map(n=>{const i=n.querySelector(":scope>.fa-icon,:scope>.instrument-icon"),r=i.getBoundingClientRect();return {item:name(n),w:Math.round(r.width),h:Math.round(r.height)};}).filter(x=>x.w!==17||x.h!==17),
   small:controls.filter(n=>!n.disabled&&n.id!=="dice-roll"&&(n.getBoundingClientRect().height<43||n.getBoundingClientRect().width<43)).map(name),
   nav: [...document.querySelectorAll("main>.app-nav a")].filter(shown).map(n=>({name:name(n),text:n.textContent.trim(),color:getComputedStyle(n).color,w:Math.round(n.getBoundingClientRect().width)}))};
 };
 const take=async(label,full=false)=>{
  for(const [theme,width,height] of configs){
   await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});await ev("PeaAppearance.select("+JSON.stringify(theme)+");document.fonts.ready.then(()=>true)");await sleep(50);
   const item=await ev("("+inspect.toString()+")()");rows.push({label,theme,width,height,...item});
   if(full&&theme==="dark"){const shot=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await fs.writeFile(output+"/"+label.replace(/[^a-z0-9_-]+/gi,"-")+".png",Buffer.from(shot.data,"base64"));}
  }
  console.log("AUDITED "+label);
 };
 const navigate=async(p)=>{await go(p);await sleep(80);};
 const click=async selector=>{const found=await ev("(()=>{const n=document.querySelector("+JSON.stringify(selector)+");if(!n||n.closest('[hidden]')||n.disabled)return false;n.click();return true;})()");await sleep(100);return found;};
 const dialog=async(label,selector,closer)=>{if(await click(selector)){await take(label,true);if(closer)await click(closer);else await ev("peaBack()");}};
 const rootViews=[["Launcher web","/"],["Launcher Android","/android-launcher/"],["Games","/games/"],["Settings","/settings/"],["Notes list","/notes/"],["Notes folders","/notes/folders/"],["Notes reminders","/notes/reminders/"],["Notes search","/notes/search/"],["Notes settings","/notes/settings/"],["Notes editor","/notes/edit/"],["RSS reader","/rss/"],["RSS folder","/rss/category/?category=Folder"],["RSS bookmarks","/rss/bookmarks/"],["RSS history","/rss/history/"],["RSS search","/rss/search/"],["RSS manage","/rss/manage/"],["RSS settings","/rss/settings/"],["RSS article","/rss/article/?id=1"],["Points","/points/"],["Codes","/codes/#scan"],["Media","/media/#images"],["NFC","/nfc/#read"],["Device","/monitor/"],["Instruments","/instruments/"],["Chance","/games/dice/"],["Tetris","/games/tetris/"]];
 for(const [label,p] of rootViews){
  await navigate(p);await take(label,true);
  if(label==="Settings"){await click("#preset-open");await dialog("Settings preset","#preset-list button","#preset-close");await click("#preset-gallery-close");await dialog("Settings custom palette","#custom-edit","#palette-close");await click("[data-section=wallpaper]");await dialog("Settings wallpaper","#wallpaper-edit","#wallpaper-cancel");}
  if(label==="Notes list"){await ev("document.querySelector('#note-list .note-row')?.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:160,clientY:280}))");await take("Notes row actions",true);await ev("peaBack()");}
  if(label==="Notes folders"){await dialog("Notes folder actions",".collection-row .row-menu summary");}
  if(label==="Notes editor"){
   await ev("document.querySelector('#page-menu').showModal();document.querySelectorAll('#page-menu details').forEach(n=>n.open=true)");
   await take("Notes editor page actions",true);await click("#close-page-menu");
   if(await click(".notes-toolbar-grip"))await take("Notes block actions",true);
  }
  if(label==="RSS reader"||label==="RSS manage"){await ev("document.querySelector('.rss-folder-name')?.dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}))");await take(label+" folder menu",true);await ev("peaBack()");}
  if(label==="RSS settings")await dialog("RSS filter rule","#new-rule");
  if(label==="Device")for(const hash of ["battery-section","memory-section","storage-section","cpu-section","network-section","system-section"]){if(await click('button[data-panel="'+hash+'"]'))await take("Device "+hash);}
  if(label==="Media"){
   const makeImage=async()=>{const c=document.createElement("canvas");c.width=640;c.height=480;const g=c.getContext("2d");g.fillStyle="#aaa";g.fillRect(0,0,640,480);const blob=await new Promise(r=>c.toBlob(r,"image/png"));return MediaImports.image(new File([blob],"fixture.png",{type:"image/png"}));};
   if(await ev("("+makeImage.toString()+")()")){await take("Media image editor",true);await dialog("Media crop ratios","#ratio-open","#ratio-close");await click("#tool-adjust");await take("Media image adjustments",true);await click("#tool-filters");await take("Media image filters",true);}
   for(const hash of ["video","audio","links","settings"]){if(await click('a[href="#'+hash+'"]'))await take("Media "+hash,true);}
  }
  if(label==="Codes"){
   for(const hash of ["generate","cards"]){if(await click('a[href="#'+hash+'"]'))await take("Codes "+hash,true);}
   await ev(`localStorage.setItem("pea-code-cards-v1",JSON.stringify({version:1,folders:[{id:"audit-folder",name:"Audit folder"}],cards:[{id:"audit-card",name:"Audit card",format:"qrcode",text:"Audit fixture",folder:"",updated:1}]}));location.reload()`);
   await until("typeof CodeCards!=='undefined'&&document.readyState==='complete'","Code fixture");await sleep(150);await take("Codes populated library",true);
   await ev("document.querySelector('[data-folder]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}))");await take("Codes folder menu",true);await click("#card-context-close");
   await dialog("Codes card editor","#card-new","#card-cancel");
   if(await click("[data-card]")){await take("Codes saved card",true);await dialog("Codes card actions","#card-display-actions summary");await ev("peaBack()");}
   if(await click("[data-folder]"))await take("Codes saved folder",true);
   await click('a[href="#generate"]');await dialog("Codes format gallery","#code-format-open","#code-format-close");

  }
  if(label==="NFC"){
   await ev('peaNfcEvent("result",JSON.stringify({uid:"01",kind:"NFC-A",info:"Audit tag"}))');await take("NFC result",true);
   await ev('localStorage.setItem("pea-nfc-library-v1",JSON.stringify([{id:"audit-tag",name:"Audit tag",date:1,kind:"NFC-A",uid:"01",info:"Audit fixture",data:""}]))');
   await navigate("/nfc/");for(const hash of ["write","emulate","library"]){if(await click('a[href="#'+hash+'"]'))await take("NFC "+hash,true);}
  }
  if(label==="Points"){
   await dialog("Points folder options",".point-row>button:last-child");
   if(await click(".point-row>button:first-child"))await take("Points folder",true);
   await navigate("/points/");if(await click(".point-row:nth-child(2)>button:first-child"))await take("Points guidance",true);
  }
  if(label==="Tetris"){await dialog("Tetris projection gallery","#projection-open","#projection-close");await dialog("Tetris game settings","#game-settings, #tetris-settings","#game-settings-cancel");}
  if(label==="Chance"){
   for(const mode of ["dice","ball","wheel"]){await click("#dice-mode-open");await take("Chance selector "+mode);await click('[data-mode="'+mode+'"]');await take("Chance "+mode,true);}
  }
  if(label==="Instruments"){
   const tools=await ev("[...document.querySelectorAll('#instrument-list [data-tool]')].map(n=>n.dataset.tool)");
   for(const tool of tools){await navigate("/instruments/");if(await click('[data-tool="'+tool+'"]')){
    await take("Instrument "+tool,true);
    const modes=await ev("[...document.querySelectorAll('#toolkit-modes button')].map(n=>n.dataset.toolkitMode).filter(Boolean)");
    for(const mode of modes.slice(1).filter(m=>m!=="points")){await navigate("/instruments/");await click('[data-tool="'+tool+'"]');await click('#toolkit-modes .tool-mode-open');if(await click('[data-toolkit-mode="'+mode+'"]'))await take("Instrument "+tool+" "+mode,true);}
   }}
   await navigate("/instruments/");if(await click("[data-heart]"))await take("Instrument heart",true);
   await navigate("/instruments/");if(await click("[data-measurement=voice]")){await take("Instrument voice",true);await click(".measurement-view .tool-mode-open");if(await click("[data-toolkit-mode=pitch]"))await take("Instrument pitch",true);}
   await navigate("/instruments/");await click("[data-measurement=voice]");await dialog("Voice saved measurements","#measurement-history");
   await navigate("/instruments/");if(await click('[data-panel="sensors-section"]'))await take("Instruments sensors");
   await navigate("/instruments/");await click("[data-communicator]");await take("Comms category",true);await click("#communicator-morse");await take("Morse light send",true);await click("#morse-rx");await take("Morse light receive",true);await click("#morse-audio");await take("Morse audio receive",true);await click("#morse-tx");await take("Morse audio send",true);await click("#morse-back");await click("#communicator-bluetooth");await take("Bluetooth setup",true);await click("#mesh-generate");
   await ev(`(()=>{const t=calls.find(c=>c.kind==="prepare")?.token;if(t){window.auditMesh=t;peaMeshUpdate(t,{sessionReady:true,fingerprint:"a".repeat(40),username:"mnml-1234567890ab",contacts:[],groups:[],invitations:[]});peaMeshUpdate(t,{state:"Room active",ready:true,contacts:[],groups:[],invitations:[]});}})()`);await take("Bluetooth room directory",true);await dialog("Bluetooth filters","#mesh-filter-open","#mesh-filter-close");
   await dialog("Bluetooth contact pairing","#mesh-pair","#mesh-pair-close");
   await click("#mesh-new-group");await take("Bluetooth create room",true);await click("#mesh-group-close");
   await ev(`peaMeshUpdate(auditMesh,{groups:[{id:"b".repeat(64),members:1,owner:true}],openRoom:"b".repeat(64),state:"Group created; invitations queued"})`);await ev('peaMeshUpdate(auditMesh,{id:"c".repeat(64),room:"b".repeat(64),author:"mnml-1234567890aa",text:"Audit fixture"})');await take("Bluetooth private room",true);
   await click("#mesh-room-invite");await take("Bluetooth NFC invite",true);await click("#mesh-pair-close");await click("#mesh-details");await take("Bluetooth room details");await click("#mesh-details-close");await click("#mesh-attach");await take("Bluetooth attachments",true);await click("#mesh-record-voice");await take("Bluetooth voice pending",true);await click("#mesh-voice-cancel");await ev("document.querySelector('#mesh-messages article')?.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");await take("Bluetooth message actions",true);
  }
 }
 // Targeted follow-up: dynamic controls not reachable in the normal
 // empty-state matrix. Use synthetic data, not a user's live files.
 await navigate("/notes/edit/?new=reminder");await until("!!document.querySelector('.reminder-dialog[open]')","Reminder editor");await take("Notes reminder editor",true);
 await ev("(()=>{const s=document.querySelector('#reminder-repeat'),e=document.querySelector('#reminder-end');s.value='weekdays';s.dispatchEvent(new Event('change'));e.value='date';e.dispatchEvent(new Event('change'))})()");await take("Notes reminder recurrence and end date",true);
 await navigate("/points/");await click(".point-row:nth-child(2)>button:last-child");await take("Points edit destination",true);
 await navigate("/points/");await click("#point-save");await take("Points save destination",true);
 await navigate("/codes/#generate");await click("#code-options");await take("Codes QR correction",true);
 await navigate("/codes/#cards");await ev("CodeCards.edit({format:'qrcode',text:'audit',ecc:'M'})");await take("Codes QR card editor",true);
 await navigate("/rss/manage/");await click("#add");await take("RSS add feed",true);
 await ev("document.querySelector('#feed-destination-row').hidden=false;document.querySelector('#discovered-feeds').replaceChildren(new Option('Audit feed A','0'),new Option('Audit feed B','1'));document.querySelector('#discovery-choice').hidden=false");await take("RSS feed discovery and destination controls (synthetic)",true);
 await navigate("/nfc/");await ev('peaNfcEvent("result",JSON.stringify({uid:"01",kind:"NFC-A",info:"Audit tag"}));peaNfcEvent("result",JSON.stringify({uid:"02",kind:"NFC-A",info:"Audit tag 2"}))');await take("NFC multi-tag history",true);
 // Use a real dynamic select inside an already open modal. Verify
 // selection, native change/input semantics, disabled state and Back.
 await navigate("/games/tetris/");await click("#game-settings");
 await until("!!document.querySelector('#game-speed+.app-selection button')","Speed segmented selector");
 await ev("window.events=[];for(const e of ['input','change'])document.querySelector('#game-speed').addEventListener(e,()=>events.push(e))");
 const initialSpeed=await ev("document.querySelector('#game-speed').value");
 const nextSpeed=initialSpeed==="0.5"?"1.5":"0.5";
 await click('#game-speed+.app-selection [data-choice="'+nextSpeed+'"]');
 assert.equal(await ev("document.querySelector('#game-speed').value"),nextSpeed);
 assert.deepEqual(await ev("events"),["input","change"]);
 await ev("document.querySelector('#game-speed').disabled=true");
 await until("[...document.querySelectorAll('#game-speed+.app-selection button')].every(b=>b.disabled)","Disabled segments");
 await ev("document.querySelector('#game-speed').disabled=false;document.querySelector('#game-speed').value="+JSON.stringify(initialSpeed));
 assert.equal(await ev("document.querySelector('#game-speed+.app-selection [aria-pressed=true]').dataset.choice"),initialSpeed);
 await take("Tetris selected speed",true);await ev("peaBack()");
 await navigate("/notes/edit/?new=reminder");await until("!!document.querySelector('.reminder-dialog[open]')","Reminder");
 const initialTime=await ev("document.querySelector('#reminder-due-time').value");
 await click(".reminder-clock-button");await until("!!document.querySelector('.reminder-clock-dialog[open]')","Clock dialog");
 await take("Reminder clock",true);await ev("peaBack()");await sleep(80);
 assert.equal(await ev("document.querySelector('#reminder-due-time').value"),initialTime);
 assert.equal(await ev("document.querySelector('.reminder-dialog').open"),true);
 await click(".reminder-clock-button");
 await ev("document.querySelectorAll('.reminder-clock-dialog input')[0].value='17';document.querySelectorAll('.reminder-clock-dialog input')[1].value='43';document.querySelector('.reminder-clock-dialog form').requestSubmit()");
 await sleep(80);assert.equal(await ev("document.querySelector('#reminder-due-time').value"),"17:43");
 await ev("(()=>{const s=document.querySelector('#reminder-repeat'),e=document.querySelector('#reminder-end');s.value='daily';s.dispatchEvent(new Event('change'));e.value='date';e.dispatchEvent(new Event('change'))})()");
 const dateBefore=await ev("document.querySelector('#reminder-until').value");
 await click("#reminder-until+.app-date-button");await until("!!document.querySelector('.app-calendar-grid')","Shared end date calendar");
 await take("Reminder end date calendar",true);await ev("peaBack()");await sleep(80);
 assert.equal(await ev("document.querySelector('#reminder-until').value"),dateBefore);
 await click("#reminder-until+.app-date-button");await click(".app-calendar-grid button:not([aria-pressed=true]):not(:disabled)");await sleep(80);
 assert.notEqual(await ev("document.querySelector('#reminder-until').value"),dateBefore);
 console.log("PASS: real segmented selection, value sync, event propagation, cancellation, nested dialog and calendar");
 await fs.writeFile(output+"/report.json",JSON.stringify({rows,errors,outside},null,2));
 console.log("AUDIT "+rows.length+" view/config combinations; "+errors.length+" runtime errors");
 if(errors.length||outside.length)throw Error("Unexpected browser errors or outside requests: "+JSON.stringify({errors,outside}));
 for(const r of rows){
  assert.equal(r.overflow,false,r.label+" overflow "+r.theme);
  assert.deepEqual(r.hints,[],r.label+" tooltips");
  assert.deepEqual(r.belowIcons,[],r.label+" icon captions");
  assert.deepEqual(r.small,[],r.label+" icon targets");
  assert.deepEqual(r.allControls.filter(c=>c.type==="select"||c.inputType==="date").map(c=>c.item),[],r.label+" visible native selection");
  assert.deepEqual(r.allControls.filter(c=>c.box&&["button","a","summary"].includes(c.type)&&!/(?:^|\\s)(?:visual-card|projection-card)(?:\\s|$)/.test(c.classes)).map(c=>c.item),[],r.label+" boxed ordinary action");
 }
 console.log("PASS: control matrix, no visible native selection, boxed ordinary actions, captions or overflow");


}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
