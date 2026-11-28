// Monitor interaction tests with synthetic local telemetry.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-monitor-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws,server;
try{
 server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import server,time
from apps.monitor import backend as monitor
from datetime import datetime,timezone
def snapshot():
 return {"timestamp":datetime.now(timezone.utc).isoformat(),"battery":{"percentage":65,"current_average":-125000,"current":-100000,"temperature":31.2,"status":"DISCHARGING"},"memory":{"total":8000000000,"available":4000000000},"storage":{"total":100000000000,"used":40000000000,"free":60000000000},"system":{"model":"Synthetic phone","cpuCount":8},"network":{"transport":"Wi-Fi"}}
monitor.snapshot=snapshot
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(http.server_port,flush=True)
http.serve_forever()`],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
 const port=await new Promise((resolve,reject)=>{server.stdout.once("data",d=>resolve(Number(d.toString().trim())));server.once("exit",()=>reject(Error("server exited")));});
 const origin="http://127.0.0.1:"+port;
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Chromium startup");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},15000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const until=async(expression,message)=>{for(let i=0;i<200;i++){if(await ev(expression))return;await sleep(40);}throw Error(message+"; "+await ev("document.querySelector('.audio-status')?.textContent||document.querySelector('#feed-status')?.textContent||document.querySelector('#rss-status')?.textContent"));};
 await send("Page.enable");await send("Runtime.enable");
 await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.sensorCalls=[];window.permissionRequests=0;window.PeaNative={setMonitorSensors:(on,token)=>sensorCalls.push({on,token}),monitorActivityAllowed:()=>false,requestMonitorActivity:()=>permissionRequests++};"});
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});
 await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
 await send("Page.navigate",{url:origin+"/monitor/"});
 await until("typeof peaMonitorSensors==='function'&&sensorCalls.length&&document.querySelector('#device-model').textContent==='Synthetic phone'","Monitor initialized");
 const hold=async(selector,ms=650,move=false)=>{
  const pt=await ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});n.scrollIntoView({block:"center"});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
  if(move)await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:pt.x,y:pt.y+40}]});
  await sleep(ms);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 };
 const avg='#battery-details [aria-label="Average current; hold for explanation"]';
 await hold(avg,650,true);assert.equal(await ev("document.querySelector('#monitor-help').open"),false);
 await hold(avg);
 await until("document.querySelector('#monitor-help').open","Long press opens definition");
 assert.equal(await ev("document.querySelector('#help-title').textContent"),"Average current");
 assert.equal(await ev("document.querySelector('#help-value').textContent"),"-125.0 mA");
 assert.match(await ev("document.querySelector('#help-body').textContent"),/Positive means charging/);
 await ev("peaBack()");assert.equal(await ev("document.querySelector('#monitor-help').open"),false);
 const fixture=[{id:1,name:"Accelerometer",type:"android.sensor.accelerometer",mode:0,values:[0,0,9.81],ageMs:100,state:"Reading",accuracy:3},{id:2,name:"Step counter",type:"android.sensor.step_counter",mode:1,values:null,state:"Permission required"},{id:3,name:"Vendor sensor",type:"vendor.unknown",mode:2,values:[1,2],ageMs:9000,state:"Reading"}];
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 await until("document.querySelectorAll('#sensor-details>div').length===3","Sensor rows");
 assert.match(await ev("document.querySelector('#sensor-details').textContent"),/9.81 m\/s²/);
 assert.match(await ev("document.querySelector('#sensor-details').textContent"),/Permission required/);
 assert.match(await ev("document.querySelector('#sensor-details').textContent"),/Last event/);
 await ev("document.querySelector('#sensor-permission').click()");assert.equal(await ev("permissionRequests"),1);
 await hold('#sensor-details [aria-label="Accelerometer; hold for explanation"]');
 await until("document.querySelector('#monitor-help').open","Sensor long press");
 assert.match(await ev("document.querySelector('#help-body').textContent"),/9.81 m\/s²/);
 await ev("peaBack()");
 for(const [width,height] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  await sleep(100);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
 }
 await ev("document.querySelector('#sensors-toggle').click()");
 assert.equal(await ev("sensorCalls.at(-1).on"),false);
 assert.equal(await ev("document.querySelector('#sensor-details').childElementCount"),0);
 await ev("document.querySelector('#sensors-toggle').click()");
 assert.equal(await ev("sensorCalls.at(-1).on"),true);
 await ev("peaMonitorBackground()");assert.equal(await ev("sensorCalls.at(-1).on"),false);
 await ev("peaMonitorForeground()");assert.equal(await ev("sensorCalls.at(-1).on"),true);
 console.log("PASS: actual touch hold, scroll cancellation, metric explanations, sensor readings, optional step permission, pause/resume, responsive layout");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
