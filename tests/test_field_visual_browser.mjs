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
  for(const [theme,width,height] of [["dark",360,740],["light",320,640],["monochrome",740,360]]){
   await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});await ev("PeaAppearance.select("+JSON.stringify(theme)+");document.fonts.ready.then(()=>true)");await sleep(80);
   const detail=await ev(`(()=>{const shown=n=>n.getClientRects().length&&!n.closest("[hidden]");const stages=[...document.querySelectorAll("svg[role=img],canvas")].filter(shown).map(n=>({id:n.id||n.getAttribute("class")||n.getAttribute("aria-label"),label:n.getAttribute("aria-label"),width:Math.round(n.getBoundingClientRect().width),height:Math.round(n.getBoundingClientRect().height),geometry:n instanceof SVGElement?[...n.querySelectorAll("path,line,circle,ellipse,rect,polygon,polyline")].map(e=>({type:e.tagName,cls:e.getAttribute("class"),fill:getComputedStyle(e).fill,stroke:getComputedStyle(e).stroke,dash:getComputedStyle(e).strokeDasharray})):[],visible:n instanceof SVGElement?[...n.children].filter(e=>e.getAttribute("visibility")!=="hidden").length:null}));const text=[...document.querySelectorAll("#instrument-headline,#instrument-status,#heart-headline,#heart-status,.measurement-result,.point-result,.point-instruction,#dice-total,#projection-label,#dipole-status")].filter(shown).map(n=>n.textContent);return {stages,text,overflow:document.documentElement.scrollWidth>innerWidth+1,visibleTabs:[...document.querySelectorAll(".toolkit-modes,.magnetic-modes,.point-navigation")].filter(shown).map(n=>({text:n.textContent,top:Math.round(n.getBoundingClientRect().top)}))};})()`);
   rows.push({label,theme,width,height,...detail});
   if(full&&theme==="dark"){const shot=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await fs.writeFile(output+"/"+label.replace(/[^a-z0-9_-]+/gi,"-")+".png",Buffer.from(shot.data,"base64"));}
  }
  console.log("REVIEWED "+label);
 };
 const open=async(id,mode=null)=>{await go("/instruments/");await ev("chooseTool("+JSON.stringify(id)+","+JSON.stringify(mode)+")");await sleep(80);};
 const base=[sample("gravity",[0,0,9.81]),sample("magnetic_field",[0,40,-20])];
 await open("magnetic","field");await take("Waiting");
 await sensor([sample("magnetic_field",[0,25,-40])]);await take("Phone relative");
 for(const [label,pose] of [["Flat",[0,0,0,1]],["Yaw 90",q([0,0,1],90)],["Standing",q([1,0,0],90)],["Face down",q([1,0,0],180)],["Oblique",q([.70710678,.70710678,0],55)]]){
 const v=await ev("InstrumentGeometry.rotate("+JSON.stringify(pose.map((v,i)=>i===3?v:-v))+",[0,25,-40])");
 await sensor([sample("magnetic_field",v),sample("rotation_vector",pose),sample("game_rotation_vector",pose)]);await take(label);
 }
 for(const [label,v] of [["Front vector",[20,-50,20]],["Behind vector",[-20,50,-20]],["Axial front",[0,0,50]],["Axial behind",[0,0,-50]]]){
  await sensor([sample("magnetic_field",v),sample("rotation_vector",[0,0,0,1]),sample("game_rotation_vector",[0,0,0,1])]);await take(label);
 }
 await sensor([sample("magnetic_field",[0,0,0]),sample("rotation_vector",[0,0,0,1]),sample("game_rotation_vector",[0,0,0,1])]);await take("Zero");
 await fs.writeFile(output+"/report.json",JSON.stringify(rows,null,2));
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.ok(rows.every(r=>!r.overflow));
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
