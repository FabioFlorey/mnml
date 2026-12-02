// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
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
 window.calls=[];window.PeaNative={meshAllowed:()=>true,meshPrepare:token=>calls.push({kind:"prepare",token}),meshStart:()=>{},meshStop:()=>{},meshCreateGroup:()=>{},meshNfc:()=>{},meshTrustTap:()=>{},meshVisibleRoom:()=>{},meshPrivacy:()=>{},meshNotificationsAllowed:()=>false,meshCapture:()=>{},remindersAllowed:()=>true,requestReminderPermission:()=>{},nfcAvailable:()=>true,readNfc:()=>{},stopNfc:()=>{},monitorToolAllowed:()=>true,monitorActivityAllowed:()=>true,pointsAllowed:()=>true,opticalAllowed:()=>true,acousticAllowed:()=>true,setMonitorSensors:(enabled,token)=>calls.push({kind:"raw",enabled,token}),setMonitorTool:(kind,token)=>calls.push({kind,token}),setPointSession:(kind,token)=>calls.push({kind,token}),setOpticalSession:(kind,token)=>calls.push({kind,token}),setAcousticSession:(kind,token)=>calls.push({kind,token}),setDiceShake:()=>{},setDiceTilt:(enabled,token,absolute)=>calls.push({kind:"diceTilt",enabled,token,absolute}),setTetrisTilt:(enabled,token)=>calls.push({kind:"tetrisTilt",enabled,token}),tetrisTiltAvailable:()=>true,setHeartSession:(duration,token)=>calls.push({kind:"heart",duration,token}),setRssShake:()=>{},setTheme:()=>{}};
 `});

 const rows=[];
 const sample=(type,values,extra={})=>({type:"android.sensor."+type,name:type,state:"Reading",ageMs:0,accuracy:3,values,samples:1,sampleMs:performance.now(),...extra});
 const sensor=async(list,rotation=0)=>ev("peaMonitorToolSensors(toolToken,"+JSON.stringify(list)+","+rotation+")");
 const privateData=async(data)=>ev("peaMonitorTool(toolToken,"+JSON.stringify(data)+")");
 const q=(axis,deg)=>[...axis.map(v=>v*Math.sin(deg*Math.PI/360)),Math.cos(deg*Math.PI/360)];
 const take=async(label,full=true)=>{
  for(const [theme,width,height] of [["dark",360,740],["light",320,480],["monochrome",740,360],["dark",1280,900],["light",393,873]]){
   await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});await ev("PeaAppearance.select("+JSON.stringify(theme)+");document.fonts.ready.then(()=>true)");await sleep(80);
   const detail=await ev(`(()=>{const shown=n=>n.getClientRects().length&&!n.closest("[hidden]");const stages=[...document.querySelectorAll("svg[role=img],canvas")].filter(shown).map(n=>({id:n.id||n.getAttribute("class")||n.getAttribute("aria-label"),label:n.getAttribute("aria-label"),width:Math.round(n.getBoundingClientRect().width),height:Math.round(n.getBoundingClientRect().height),geometry:n instanceof SVGElement?[...n.querySelectorAll("path,line,circle,ellipse,rect,polygon,polyline")].map(e=>({type:e.tagName,cls:e.getAttribute("class"),fill:getComputedStyle(e).fill,stroke:getComputedStyle(e).stroke,dash:getComputedStyle(e).strokeDasharray})):[],visible:n instanceof SVGElement?[...n.children].filter(e=>e.getAttribute("visibility")!=="hidden").length:null}));const text=[...document.querySelectorAll("#instrument-headline,#instrument-status,#heart-headline,#heart-status,.measurement-result,.point-result,.point-instruction,#dice-total,#projection-label,#dipole-status")].filter(shown).map(n=>n.textContent);const box=n=>n?{x:n.getBoundingClientRect().x,y:n.getBoundingClientRect().y,width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height,bottom:n.getBoundingClientRect().bottom}:null;const modal=[...document.querySelectorAll("dialog[open]")].at(-1);const active=modal||document.querySelector("#instrument-view:not([hidden]),#heart-view:not([hidden]),#dipole-view:not([hidden]),#morse-view:not([hidden]),.measurement-view");const workspace=active?{id:active.id||active.className,stage:box(active.querySelector(".tool-stage")),footer:box(active.querySelector(".tool-footer")),result:box(active.querySelector(".tool-result")),scrollHeight:active.scrollHeight,clientHeight:active.clientHeight}:null;return {workspace,stages,text,overflow:document.documentElement.scrollWidth>innerWidth+1,visibleTabs:[...document.querySelectorAll(".toolkit-modes,.magnetic-modes,.point-navigation")].filter(shown).map(n=>({text:n.textContent,top:Math.round(n.getBoundingClientRect().top)}))};})()`);
   rows.push({label,theme,width,height,...detail});
   if(full){const shot=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await fs.writeFile(output+"/"+label.replace(/[^a-z0-9_-]+/gi,"-")+"-"+theme+"-"+width+"x"+height+".png",Buffer.from(shot.data,"base64"));}
  }
  console.log("REVIEWED "+label);
 };
 const open=async(id,mode=null)=>{await go("/instruments/");await ev("chooseTool("+JSON.stringify(id)+","+JSON.stringify(mode)+")");await sleep(80);};
 if(process.argv.includes("--level-only")){
  const vector=d=>[0,9.80665*Math.sin(d*Math.PI/180),9.80665*Math.cos(d*Math.PI/180)];
  await open("level","absolute");await take("Level waiting");
  await sensor([sample("gravity",[-.2,0,9.81])]);await take("Level left");
  await sensor([sample("gravity",vector(12.3))]);await take("Level forward");
  await sensor([sample("gravity",[0,9.81,0])]);await take("Level standing");
  await open("level","compare");await sensor([sample("gravity",vector(2))]);await take("Compare waiting");
  await ev("document.querySelector('#level-reference').click()");
  for(let i=0;i<9;i++){await sleep(100);await sensor([sample("gravity",vector(2),{sampleMs:await ev("performance.now()"),samples:i+1})]);}
  assert.ok(Math.abs(await ev("compareReference")-2)<1e-6);
  await take("Compare aligned");
  await sensor([sample("gravity",vector(-2))]);await take("Compare negative");
  await sensor([sample("gravity",vector(26))]);await take("Compare expanded");
  await ev("document.querySelector('#level-clear').click()");await take("Compare cleared");
  assert.ok(rows.every(row=>!row.overflow));
  await fs.writeFile(output+"/report.json",JSON.stringify({rows,errors,outside},null,2));
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  console.log("PASS: "+rows.length+" Level and Compare visual samples, no overflow or script errors");
 }else{
 const base=[sample("gravity",[0,0,9.81]),sample("magnetic_field",[0,40,-20])];
 await go("/instruments/");await take("Tools catalog");await ev("chooseTool('compass');document.querySelector('#toolkit-modes .tool-mode-open').click()");await take("Navigation chooser");await ev("peaBack()");

 await open("compass");await take("Compass waiting");
 await sensor(base);await sleep(400);await take("Compass flat north");
 await sensor([sample("rotation_vector",[...q([0,0,1],-90),.1]),sample("gravity",[0,0,9.81])]);await sleep(600);await take("Compass flat east");
 await sensor([sample("rotation_vector",[...q([1,0,0],60),.1]),sample("gravity",[0,8.4957,4.905])]);await sleep(400);await take("Compass tilted 60");
 await sensor([sample("rotation_vector",[...q([1,0,0],90),.1]),sample("gravity",[0,9.81,0])]);await sleep(150);await take("Compass standing singularity");
 await ev("document.querySelector('#instrument-toggle').click()");await take("Compass paused");
 await open("gps");await privateData({state:"Fix",latitude:40,longitude:14,accuracy:4,altitude:126,verticalAccuracy:6,speed:1.5,bearing:50,satellites:7,used:4,sky:[{azimuth:20,elevation:40,used:true},{azimuth:95,elevation:22,used:false},{azimuth:210,elevation:70,used:true},{azimuth:300,elevation:9,used:true}],ageMs:0});await take("GPS sky");
 await open("magnetic","field");await take("Field waiting");await sensor([sample("magnetic_field",[30,40,-20]),...base.slice(0,1)]);await take("Field vector");
 await open("magnetic","finder");await sensor([sample("magnetic_field",[0,40,0])]);await ev("document.querySelector('#instrument-zero').click()");await sensor([sample("magnetic_field",[0,65,0])]);await take("Finder positive");await sensor([sample("magnetic_field",[0,25,0])]);await take("Finder negative");
 await open("magnetic","ac");await sensor([sample("magnetic_field",[0,40,0],{ac50:2.4,ac60:.4,sampleHz:100})]);await take("Magnetic AC");
 await go("/instruments/");await ev("chooseTool('magnetic');document.querySelector('[data-magnetic-mode=locate]').click()");await take("Magnetic Locate");
 await open("level","absolute");await sensor([sample("gravity",[0,0,9.81])]);await take("Level flat");
 await sensor([sample("gravity",[1.7,0,9.66])]);await take("Level side tilt");
 await sensor([sample("gravity",[0,9.81,0])]);await take("Level standing");
 await sensor([sample("gravity",[0,0,-9.81])]);await take("Level face down");
 await open("level","compare");await sensor([sample("gravity",[0,0,9.81])]);await take("Level compare waiting");await ev("compareGraphic(2.5)");await take("Level compare +2.5 synthetic");
 await open("orientation");await take("Orientation waiting");for(const [label,pose] of [["flat",[0,0,0,1]],["standing",q([1,0,0],90)],["face down",q([1,0,0],180)],["side",q([0,1,0],90)]]){await sensor([sample("rotation_vector",pose)]);await take("Orientation "+label);}
 await open("altitude");await sensor([sample("pressure",[1013.25])]);await sensor([sample("pressure",[1011.8],{sampleMs:performance.now()+1000,samples:2})]);await take("Altimeter live");
 await open("motion","acceleration");await sensor([sample("accelerometer",[2,0,9.81]),sample("linear_acceleration",[2,0,0])]);await take("Motion acceleration");
 await open("motion","rotation");await sensor([sample("gyroscope",[.4,.8,.2])]);await take("Motion rotation");await sensor([]);await take("Motion rotation unavailable");
 await open("vibration");await sensor([sample("linear_acceleration",[0,1,0],{rms:.4,peak:1.2,sampleHz:98})]);await take("Vibration live");
 await open("sound");await privateData({state:"Reading",rmsDbfs:-24,peakDbfs:-12,source:"Unprocessed",ageMs:0,sampleMs:performance.now()});await take("Acoustics level");
 await open("spectrum");await privateData({state:"Reading",rmsDbfs:-30,peakDbfs:-20,peakHz:440,spectralPeakDb:-25,spectrum:Array.from({length:72},(_,i)=>-80+55*Math.exp(-(((i-35)/5)**2))),source:"Unprocessed",ageMs:0,sampleMs:performance.now()});await take("Spectrum live");
 await go("/instruments/");await ev("openMeasurement('room')");await take("Room decay ready");
 for(const [mode,type,value] of [["light","light",450],["proximity","proximity",2],["temperature","ambient_temperature",22],["humidity","relative_humidity",48]]){await open("environment",mode);await sensor([sample(type,[value])]);await take("Environment "+mode);}
 await open("activity");await sensor([sample("step_counter",[1000])]);await sensor([sample("step_counter",[1020],{sampleMs:performance.now()+1000,samples:2})]);await take("Activity steps");
 await go("/instruments/");await ev("document.querySelector('[data-heart]').click()");await take("Heart mechanical ready");
 for(const mode of ["pulse","pcg","voice","pitch"]){await go("/instruments/");await ev("openMeasurement("+JSON.stringify(mode)+")");await take("Measurement "+mode+" ready");}
 await go("/instruments/");await ev("document.querySelector('[data-measurement=voice]').click();document.querySelector('#measurement-history').click()");await take("Saved measurement library");
 await go("/instruments/");await ev("document.querySelector('#instrument-nav button[data-panel=\"sensors-section\"]').click()");await ev("(()=>{const c=calls.findLast(x=>x.kind==='raw');if(c)peaMonitorSensors(c.token,"+JSON.stringify(base.map((s,i)=>({...s,id:i+1,mode:0,primary:true})))+")})()");await take("Raw Sensors");
 await ev("document.querySelector('.sensor-group dl>div').click()");await ev("(()=>{const c=calls.findLast(x=>x.kind==='raw');if(c)peaMonitorSensors(c.token,"+JSON.stringify(base.map((s,i)=>({...s,id:i+1,mode:0,primary:true})))+")})()");await take("Sensor inspector");
 await go("/points/");await take("Points list");await ev("document.querySelector('.point-row:nth-child(2)>button:first-child')?.click()");await sleep(200);await take("Points guidance waiting");
 await ev(`(()=>{const c=calls.findLast(x=>x.kind==="guide");if(c){peaPointFix(c.token,{state:"Fix",latitude:40,longitude:14,accuracy:3,captured:Date.now(),ageMs:0,distance:126,bearingTrue:45,declination:0});peaPointHeading(c.token,[{type:"android.sensor.rotation_vector",state:"Reading",ageMs:0,accuracy:3,values:[0,0,0,1,.1]}],0);}})()`);await take("Points guidance live");
 if(!process.argv.includes("--tools-only")){
 for(const mode of ["coin","dice","ball","wheel"]){await go("/games/dice/");await ev("document.querySelector('#dice-mode-open').click();document.querySelector('[data-mode="+mode+"]').click()");await sleep(150);await ev("(()=>{const c=calls.findLast(x=>x.kind===\x27diceTilt\x27);if(c)peaDiceTilt(c.token,0,0)})()");await take("Chance "+mode+" flat");await ev("(()=>{const c=calls.findLast(x=>x.kind==='diceTilt');if(c)peaDiceTilt(c.token,35,25)})()");await take("Chance "+mode+" tilted");}
 await go("/games/tetris/");await ev("document.querySelector('#projection-open').click()");await take("Tetris projection gallery");
 const projections=await ev("[...document.querySelectorAll('[data-projection]')].map(n=>n.dataset.projection)");
 for(const mode of projections){await go("/games/tetris/");await ev("document.querySelector('#projection-open').click();document.querySelector('[data-projection="+mode+"]').click()");await ev("document.querySelector('#tetris-start').click()");await sleep(200);await take("Tetris "+mode+" active");if(mode.endsWith("3d")){await ev("(()=>{const c=calls.findLast(x=>x.kind==='tetrisTilt');if(c)peaTetrisTilt(c.token,25,30)})()");await take("Tetris "+mode+" tilted");}}
 }
 for(const [mode,data] of [["room",{duration:.68,low:.6,high:.76}],["pulse",{rate:72,cycles:7}],["voice",{duration:8.4,pitch:184,source:"Unprocessed"}],["pcg",{duration:5,sampleRate:8000,pcm:null}]]){
  await go("/instruments/");await ev("openMeasurement("+JSON.stringify(mode)+")");await ev("document.querySelector('.measurement-view .measurement-toolbar button[aria-label=Start]').click()");
  const cb=mode==="pulse"?"peaOpticalUpdate":"peaAcousticUpdate";
  await ev("(()=>{const c=calls.findLast(x=>x.kind==="+JSON.stringify(mode)+");if(c)"+cb+"(c.token,{state:'Measuring',progress:.5,accepted:1})})()");await take("Measurement "+mode+" running");
  const fixture={...data,state:"Measurement complete",done:true,times:Array.from({length:50},(_,i)=>i/10),trace:Array.from({length:50},(_,i)=>mode==="room"?-i*.8:Math.sin(i*.65)),trace2:mode==="room"?Array.from({length:50},(_,i)=>-i*.9):undefined};
  await ev("(()=>{const c=calls.findLast(x=>x.kind==="+JSON.stringify(mode)+");if(c){const d="+JSON.stringify(fixture)+";if(d.pcm===null)d.pcm=btoa(String.fromCharCode(...new Uint8Array(80000)));"+cb+"(c.token,d)}})()");
  await take("Measurement "+mode+" result");
 }
 await go("/instruments/");await ev("openMeasurement('pitch')");await ev("document.querySelector('.measurement-view .measurement-toolbar button[aria-label=Start]').click()");
 for(let i=0;i<5;i++){await ev("(()=>{const c=calls.findLast(x=>x.kind==='pitch');if(c)peaAcousticUpdate(c.token,{state:'Reading',pitch:"+ (184+i)+",source:'Unprocessed'})})()");await sleep(100);}
 await take("Measurement pitch live");
 await go("/instruments/");await ev("document.querySelector('[data-communicator]').click()");await take("Comms catalog");
 await ev("document.querySelector('#communicator-morse').click()");await take("Morse send");await ev("document.querySelector('#morse-rx').click()");await take("Morse receive");await ev("document.querySelector('#morse-audio').click()");await take("Morse audio receive");
 await ev("peaBack();document.querySelector('#communicator-bluetooth').click()");await take("Bluetooth setup");
 await ev("document.querySelector('#mesh-generate').click()");await ev(`(()=>{const t=calls.find(c=>c.kind==="prepare")?.token;if(t){window.auditMesh=t;peaMeshUpdate(t,{sessionReady:true,fingerprint:"a".repeat(40),username:"mnml-1234567890ab",contacts:[],groups:[],invitations:[]});peaMeshUpdate(t,{state:"Room active",ready:true,contacts:[],groups:[],invitations:[]});}})()`);await take("Bluetooth directory");
 await ev("document.querySelector('#mesh-room [data-room=public]')?.click()");await take("Bluetooth conversation");
 await fs.writeFile(output+"/report.json",JSON.stringify({rows,errors,outside},null,2));
 console.log("REVIEW "+rows.length+" samples, "+errors.length+" runtime errors");
 if(errors.length||outside.length)throw Error(JSON.stringify({errors,outside}));
 }
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
