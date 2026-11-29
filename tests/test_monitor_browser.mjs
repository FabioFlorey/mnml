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
 await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.sensorCalls=[];window.rawSensorCalls=[];window.toolCalls=[];window.toolPermissions=[];window.toolAllowed=false;window.activityAllowed=false;window.permissionRequests=0;window.PeaNative={setMonitorSensors:(on,token)=>sensorCalls.push({on,token}),selectMonitorSensor:(id,on)=>rawSensorCalls.push({id,on}),monitorActivityAllowed:()=>activityAllowed,requestMonitorActivity:()=>permissionRequests++,setMonitorTool:(tool,token)=>toolCalls.push({tool,token}),monitorToolAllowed:()=>toolAllowed,requestMonitorToolPermission:tool=>toolPermissions.push(tool)};"});
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});
 await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
 await send("Page.navigate",{url:origin+"/"});
 await until("!!document.querySelector('.app-index a[href=\"/instruments/\"] .fa-compass')","Shared compass launcher glyph");
 for(const theme of ["dark","light","monochrome"]){
  await ev("PeaAppearance.select("+JSON.stringify(theme)+")");
  assert.equal(await ev(`(()=>{const root=document.documentElement,style=getComputedStyle(root),sample=document.createElement("span");document.body.append(sample);const rgb=v=>{sample.style.color=v;return getComputedStyle(sample).color;};const fg=rgb(style.getPropertyValue("--site-fg").trim()),muted=rgb(style.getPropertyValue("--site-muted").trim());sample.remove();return [...document.querySelectorAll(".app-index>a")].every(a=>getComputedStyle(a.querySelector(".app-name .fa-icon")).color===fg&&getComputedStyle(a.querySelector(":scope>span:last-child .fa-icon")).color===muted);})()`),true,"Launcher identity vs arrow "+theme);
 }
 await ev("PeaAppearance.select('dark')");
 await send("Page.navigate",{url:origin+"/monitor/"});
 await until("typeof peaMonitorSensors==='undefined'&&document.querySelector('#device-model')?.textContent==='Synthetic phone'","Monitor initialized");
 const hold=async(selector,ms=650,move=false)=>{
  const pt=await ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});n.scrollIntoView({block:"center"});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
  if(move)await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:pt.x,y:pt.y+40}]});
  await sleep(ms);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 };
 assert.equal(await ev("document.querySelector('#overview').hidden"),false);
 assert.equal(await ev("sensorCalls.some(c=>c.on)"),false);
 assert.equal(await ev("document.querySelectorAll('main>section:not([hidden])').length"),1);
 await ev("document.querySelector('#overview-tiles>div:first-child').click()");
 assert.equal(await ev("document.querySelector('#battery-section').hidden"),false);
 const avg='#battery-details [aria-label="Average current; hold for explanation"]';
 await hold(avg,650,true);assert.equal(await ev("document.querySelector('#monitor-help').open"),false);
 await hold(avg);
 await until("document.querySelector('#monitor-help').open","Long press opens definition");
 assert.equal(await ev("document.querySelector('#help-title').textContent"),"Average current");
 assert.equal(await ev("document.querySelector('#help-value').textContent"),"-125.0 mA");
 assert.match(await ev("document.querySelector('#help-body').textContent"),/Positive means charging/);
 await ev("peaBack()");assert.equal(await ev("document.querySelector('#monitor-help').open"),false);
 await ev("peaBack()");assert.equal(await ev("document.querySelector('#overview').hidden"),false);
 assert.equal(await ev("document.querySelectorAll('#instrument-list,#sensor-details').length"),0);
 await send("Page.navigate",{url:origin+"/instruments/"});
 await until("typeof peaMonitorSensors==='function'&&document.querySelectorAll('#instrument-list button[data-tool]').length===12","Instruments initialized");
 assert.equal(await ev("document.querySelector('#device-model')===null&&document.querySelector('#instruments-section').hidden===false"),true);
 assert.equal(await ev("typeof refresh==='undefined'&&typeof pingRefresh==='undefined'"),true);
 assert.equal(await ev("toolCalls.length===0&&sensorCalls.length===0"),true);
 await ev("document.querySelector('.quicknav a[href=\"#sensors-section\"]').click()");
 assert.equal(await ev("sensorCalls.at(-1).on"),true);
 const fixture=[{id:1,name:"Accelerometer",type:"android.sensor.accelerometer",mode:0,values:[0,0,9.81],ageMs:100,state:"Reading",accuracy:3,primary:true,samples:1,range:39.2,resolution:0.01,power:0.2},{id:2,name:"Step counter",type:"android.sensor.step_counter",mode:1,values:null,state:"Permission required"},{id:3,name:"Vendor sensor",type:"vendor.unknown",mode:2,values:[1,2],ageMs:9000,state:"Reading"}];
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 await until("document.querySelectorAll('#sensor-details dl>div').length===3","Sensor rows");
 assert.equal(await ev("rawSensorCalls.length"),0);
 assert.equal(await ev("[...sensorRows.values()].every(r=>r.s.values===null)"),true);
 assert.match(await ev("document.querySelector('#sensor-status').textContent"),/3 available/);
 await ev("document.querySelector('#sensor-permission').click()");assert.equal(await ev("permissionRequests"),1);
 await hold('#sensor-details [aria-label="Accelerometer; hold for explanation"]');
 await until("document.querySelector('#monitor-help').open","Sensor long press");
 assert.match(await ev("document.querySelector('#help-body').textContent"),/9.81 m\/s²/);
 await ev("peaBack()");
 await ev("document.querySelector('#sensor-details [aria-label=\"Accelerometer; hold for explanation\"]').click()");
 // A real tap clears long-press suppression; programmatic click after a
 // hold is intentionally ignored until the next pointer-down.
 await hold('#sensor-details [aria-label="Accelerometer; hold for explanation"]',60);
 await until("document.querySelector('#sensor-inspector').open","Sensor inspector opens on tap");
 assert.deepEqual(await ev("rawSensorCalls.at(-1)"),{id:1,on:true});
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 assert.match(await ev("document.querySelector('#sensor-headline').textContent"),/9.81 m\/s²/);
 assert.equal(await ev("document.querySelector('#sensor-scope').hidden"),false);
 for(let i=2;i<=5;i++){
  fixture[0].samples=i;fixture[0].values=[i,-i,9.81];
  await sleep(250);await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 }
 assert.ok(await ev("scopeSamples.length>=4"));
 const scopeCount=await ev("scopeSamples.length");
 const scopeScale=await ev("scopeBounds");
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 assert.equal(await ev("scopeSamples.length"),scopeCount);
 assert.deepEqual(await ev("scopeBounds"),scopeScale);
 assert.equal(await ev("document.querySelector('#sensor-diagnostics').open"),false);

 assert.ok(await ev("document.querySelectorAll('#sensor-chart .history-line').length>0"));
 assert.match(await ev("document.querySelector('#sensor-components').textContent"),/Magnitude/);
 assert.equal(await ev("document.querySelector('.sensor-group:last-child').open"),false);
 await ev("document.querySelector('#sensor-freeze').click()");
 assert.deepEqual(await ev("rawSensorCalls.at(-1)"),{id:1,on:false});
 assert.equal(await ev("document.querySelector('#sensor-inspector').open"),true);
 assert.match(await ev("document.querySelector('#sensor-device').textContent"),/Paused/);
 const rawBeforeBackground=await ev("rawSensorCalls.length");
 await ev("peaMonitorBackground();peaMonitorForeground()");
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 await until("document.querySelector('#sensor-inspector').open","Inspector restored stopped");
 assert.equal(await ev("rawSensorCalls.length"),rawBeforeBackground);
 assert.equal(await ev("sensorEnabled"),false);
 assert.equal(await ev("scopeSamples.length"),scopeCount);
 assert.match(await ev("document.querySelector('#sensor-device').textContent"),/resume to measure/);
 await ev("document.querySelector('#sensor-freeze').click()");
 assert.deepEqual(await ev("rawSensorCalls.at(-1)"),{id:1,on:true});
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 await until("document.querySelector('#sensor-inspector').open","Resume inspector");
 await ev("peaBack()");
 await until("rawSensorCalls.at(-1).on===false&&scopeSamples.length===0","Close stops exactly the selected sensor");
 assert.equal(await ev("[...sensorRows.values()].every(r=>r.s.values===null)"),true);
 for(const [width,height] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  await sleep(100);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
 }
 await ev("peaMonitorBackground()");assert.equal(await ev("sensorCalls.at(-1).on"),false);
 await ev("peaMonitorForeground()");assert.equal(await ev("sensorCalls.at(-1).on"),true);
 await ev("peaBack()");assert.equal(await ev("document.querySelector('#instruments-section').hidden"),false);
 assert.equal(await ev("sensorCalls.at(-1).on"),false);
 console.log("PASS: focused panels, touch hold, scroll cancellation, live grouped sensor inspector and scope, optional step permission, pause/resume, responsive layout and Back");
 const openTool=async id=>{await ev("document.querySelector('[data-tool="+id+"]').click()");assert.equal(await ev("document.querySelector('#instrument-view').hidden"),false);};
 let sampleSequence=0;
 const sample=(type,values,extra={})=>({samples:++sampleSequence,id:1,type:"android.sensor."+type,name:type,state:"Reading",mode:0,ageMs:20,primary:true,accuracy:3,values,...extra});
 const sensors=async(list,rotation=0)=>ev("peaMonitorToolSensors(toolCalls.at(-1).token,"+JSON.stringify(list)+","+rotation+")");
 const back=async()=>{await ev("peaBack()");assert.equal(await ev("document.querySelector('#instrument-menu').hidden"),false);assert.equal(await ev("instrumentTraces.size===0&&toolSnapshot===null&&document.querySelector('#instrument-graphs').childElementCount===0&&document.querySelector('#instrument-graphs-primary').childElementCount===0&&compassFrame===0&&document.querySelector('#instrument-nav').hidden===false"),true);};
 await ev("document.querySelector('.quicknav a[href=\"#instruments-section\"]').click()");
 assert.equal(await ev("document.querySelectorAll('#instrument-list button[data-tool]').length"),12);
 assert.equal(await ev("toolCalls.some(c=>c.tool)"),false);
 await openTool("compass");
 assert.equal(await ev("toolCalls.at(-1).tool"),"compass");
 assert.equal(await ev("!!document.querySelector('#instrument-nav .fa-compass')&&!!document.querySelector('[data-tool=compass] .fa-compass')"),true);
 assert.equal(await ev("document.querySelector('#instrument-nav').hidden"),true);
 const idleCompass="!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!!document.querySelector('.compass-index')&&document.querySelector('.compass-dial').getAttribute('visibility')==='hidden'&&document.querySelector('#instrument-headline').textContent===''&&compassFrame===0";
 assert.equal(await ev(idleCompass),true,"Waiting compass is visible without invented heading");
 assert.equal(await ev("document.querySelector('#instrument-view').dataset.readingState"),"waiting");
 await sensors([]);assert.equal(await ev(idleCompass),true,"No sensor data");

 await sensors([sample("gravity",[0,0,9.8]),sample("magnetic_field",[0,40,-20])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0° North");
 assert.ok(await ev("document.querySelectorAll('#instrument-graphic line').length>72"));
 await sensors([sample("gravity",[0,0,9.8]),sample("magnetic_field",[0,40,-20])],1);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"270° West");
 assert.equal(await ev("document.querySelector('.compass-dial').getAttribute('visibility')"),"visible");
 assert.equal(await ev("getComputedStyle(document.querySelector('.compass-north-tip')).fill"),"rgb(255, 92, 168)");
 assert.ok(await ev("document.querySelectorAll('#instrument-graphic .instrument-rear').length>0"));
 await ev("document.querySelector('#instrument-toggle').click()");
 assert.equal(await ev("document.querySelector('#instrument-view').dataset.readingState"),"paused");
 assert.match(await ev("document.querySelector('#instrument-status').textContent"),/Paused/);
 assert.equal(await ev("compassFrame===0&&document.querySelector('#instrument-headline').textContent==='270° West'"),true);
 await ev("document.querySelector('#instrument-toggle').click()");
 assert.equal(await ev(idleCompass),true,"Restart clears last heading");
 await sensors([sample("gravity",[0,9.81,0]),sample("magnetic_field",[0,40,-20])]);
 assert.equal(await ev(idleCompass),true,"Vertical heading unavailable");
 await sensors([sample("rotation_vector",[0,0,0,1])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0° North");
 await sensors([sample("rotation_vector",[0,0,0,1],{ageMs:6000})]);
 assert.equal(await ev(idleCompass),true,"Stale reading hides needle");
 const repeated=sample("rotation_vector",[0,0,0,1],{sampleMs:100000,ageMs:20});
 await sensors([repeated]);
 const headingCount=await ev("instrumentTraces.get('Heading').points[0].length");
 for(let i=0;i<4;i++){await sleep(100);await sensors([{...repeated,ageMs:20+i*100}]);}
 assert.equal(await ev("instrumentTraces.get('Heading').points[0].length"),headingCount,"Republished readings are not samples");
 await sensors([{...repeated,sampleMs:100500,samples:repeated.samples+1,ageMs:20}]);
 assert.equal(await ev("instrumentTraces.get('Heading').points[0].length"),headingCount+1,"Equal value, distinct sample");
 assert.deepEqual(await ev("instrumentTraces.get('Heading').bounds"),[0,360]);
 const t0=await ev("instrumentTraces.get('Heading').points[0].at(-1).t");
 await sensors([]);
 await sleep(120);
 await sensors([{...repeated,sampleMs:100620,samples:repeated.samples+2,ageMs:0}]);
 assert.equal(await ev("instrumentTraces.get('Heading').points[0].at(-1).breakBefore"),true,"Missing observations break the trace");
 assert.ok(await ev("instrumentTraces.get('Heading').points[0].at(-1).t")>=t0);

 assert.equal(await ev("document.querySelector('#instrument-details').open"),false);
 await ev("document.querySelector('#instrument-details').open=true");await sleep(100);
 assert.ok(await ev("!!document.querySelector('#instrument-graphs path.history-line')"));
 const beforeSuspend=await ev("toolCalls.at(-1).token");
 await ev("peaMonitorBackground();peaMonitorForeground()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"");
 assert.equal(await ev("!toolActive&&traceTimer===0&&instrumentTraces.size>0"),true);
 await ev("peaMonitorToolSensors("+beforeSuspend+","+JSON.stringify([repeated])+",0)");
 assert.equal(await ev("!toolActive&&compassFrame===0&&document.querySelector('#instrument-view').dataset.readingState==='paused'"),true);
 await ev("document.querySelector('#instrument-toggle').click()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"compass");
 await sensors([sample("rotation_vector",[0,0,0,1])]);
 for(const [width,height] of [[320,480],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(75);
  assert.equal(await ev(`(()=>{const svg=document.querySelector("#instrument-graphic"),h=document.querySelector("#instrument-headline"),r=svg.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&h.getBoundingClientRect().bottom<=r.top+1&&document.documentElement.scrollWidth<=innerWidth+1})()`),true,"Compass layout "+width);
 }

 await back();
 await openTool("magnetic");await sensors([sample("magnetic_field",[30,40,0])]);
 await ev("document.querySelector('#instrument-zero').click()");
 await sensors([sample("magnetic_field",[0,80,0])]);
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/\+30 µT/);
 await back();
 await openTool("level");assert.equal(await ev("!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!document.querySelector('.level-bubble')"),true);await sensors([sample("gravity",[0,0,9.81])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0°");
 assert.equal(await ev("document.querySelector('.level-bubble').getAttribute('cx')"),"160");
 await sensors([sample("gravity",[1,0,9.81])]);
 assert.ok(await ev("Number(document.querySelector('.level-bubble').getAttribute('cx'))>160"));
 await sensors([]);assert.equal(await ev("!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!document.querySelector('.level-bubble')"),true);

 await back();
 await openTool("level");
 const tiltVector=d=>[0,9.80665*Math.sin(d*Math.PI/180),9.80665*Math.cos(d*Math.PI/180)];
 await sensors([sample("gravity",tiltVector(2))]);
 await ev("document.querySelector('#level-compare').click();document.querySelector('#level-reference').click()");
 for(let i=0;i<8;i++){await sleep(100);await sensors([sample("gravity",tiltVector(2)),sample("gyroscope",[0,0,.4])]);}
 assert.equal(await ev("compareReference"),null,"Reject rotating phone");
 for(let i=0;i<9;i++){await sleep(100);await sensors([sample("gravity",tiltVector(2)),sample("gyroscope",[0,0,0])]);}
 assert.ok(Math.abs(await ev("compareReference")-2)<1e-6);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"Aligned");
 await sensors([sample("gravity",tiltVector(-2))],1);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"4° Lower");
 await ev("document.querySelector('#instrument-toggle').click();document.querySelector('#instrument-toggle').click()");
 await sensors([sample("gravity",tiltVector(-2))],3);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"4° Lower");
 await back();
 await openTool("level");await sensors([sample("gravity",tiltVector(2))]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"Aligned");
 await ev("document.querySelector('#level-clear').click()");
 assert.equal(await ev("compareReference===null&&!compareMode"),true);
 await back();
 await openTool("orientation");await sensors([sample("rotation_vector",[0,0,0,1])]);
 assert.ok(await ev("document.querySelector('#instrument-graphic').childElementCount>=12"));
 assert.equal(await ev("!!document.querySelector('.orientation-screen')&&!!document.querySelector('.orientation-top')"),true,"Visible screen and top marker");
 await sensors([sample("rotation_vector",[1,0,0,0])]);
 assert.equal(await ev("!!document.querySelector('.orientation-screen-hidden')"),true,"Rear-facing screen is dashed");
 await sensors([]);assert.equal(await ev("!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!document.querySelector('.orientation-screen')&&!document.querySelector('.orientation-screen-hidden')"),true);

 await back();
 await openTool("altitude");
 const pressureAt=m=>1013.25*Math.pow(1-m/44330,1/.190294957);
 await sensors([sample("pressure",[1013.25],{mode:1})]);
 await sensors([sample("pressure",[pressureAt(9.9)],{mode:1})]);
 assert.match(await ev("document.querySelector('#instrument-headline').textContent"),/^\+9.9 m$/);
 await sensors([sample("pressure",[pressureAt(10.1)],{mode:1})]);
 assert.match(await ev("document.querySelector('#instrument-headline').textContent"),/^\+10.1 m$/);
 assert.equal(await ev("document.querySelector('#instrument-graphic').hasAttribute('hidden')"),true);
 assert.equal(await ev("!!document.querySelector('#instrument-graphs-primary .history-chart')"),true);
 assert.equal(await ev("instrumentTraces.get('Elevation change').points[0].at(-1).v>instrumentTraces.get('Elevation change').points[0].at(-2).v"),true);
 const altRef=await ev("toolReference");
 const altHistory=await ev("instrumentTraces.get('Elevation change').points[0].length");
 await ev("document.querySelector('#instrument-toggle').click()");
 await ev("document.querySelector('#instrument-toggle').click()");
 await sensors([sample("pressure",[pressureAt(10.1)],{mode:1})]);
 assert.equal(await ev("toolReference"),altRef);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"+10.1 m");
 assert.equal(await ev("instrumentTraces.get('Elevation change').points[0].length"),altHistory+1);
 assert.equal(await ev("instrumentTraces.get('Elevation change').points[0].at(-1).breakBefore"),true);

 assert.match(await ev("document.querySelector('#instrument-headline').textContent"),/^\+/);
 await ev("document.querySelector('#instrument-zero').click()");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0 m");
 await back();
 await openTool("motion");await sensors([sample("accelerometer",[0,0,9.80665]),sample("linear_acceleration",[0,3,4]),sample("gyroscope",[0,0,Math.PI])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"1 g");
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/180.00 °\/s/);
 const a=sample("accelerometer",[0,0,9.80665]),g=sample("gyroscope",[0,0,Math.PI]);
 await sensors([a,g]);
 const gCount=await ev("instrumentTraces.get('G-force').points[0].length");
 const gyroCount=await ev("instrumentTraces.get('Angular velocity').points[0].length");
 await sensors([a,sample("gyroscope",[0,0,Math.PI])]);
 assert.equal(await ev("instrumentTraces.get('G-force').points[0].length"),gCount,"Gyroscope updates must not refresh accelerometer points");
 assert.equal(await ev("instrumentTraces.get('Angular velocity').points[0].length"),gyroCount+1);

 await back();
 await openTool("environment");await sensors([sample("light",[200],{mode:1}),sample("proximity",[5],{mode:1,range:5})]);
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/200 lx/);
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/Unavailable/);
 await back();
 await openTool("activity");assert.notEqual(await ev("toolCalls.at(-1).tool"),"activity");
 assert.equal(await ev("permissionRequests"),2);
 await ev("activityAllowed=true;peaMonitorToolPermission()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"activity");
 await sensors([sample("step_counter",[100],{mode:1})]);await sensors([sample("step_counter",[107],{mode:1})]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"7 steps");
 const stepHistory=await ev("instrumentTraces.get('Session steps').points[0].length");
 await ev("drawInstrumentTraces(performance.now(),true)");
 assert.match(await ev("document.querySelector('#instrument-graphs-primary path.history-line').getAttribute('d')"),/H[0-9.]+V[0-9.]+/);
 const pausedToken=await ev("toolCalls.at(-1).token");
 await ev("document.querySelector('#instrument-toggle').click()");
 await ev("peaMonitorToolSensors("+pausedToken+","+JSON.stringify([sample("step_counter",[150],{mode:1})])+",0)");
 assert.equal(await ev("sessionSteps"),7);
 await ev("document.querySelector('#instrument-toggle').click()");
 await sensors([sample("step_counter",[107],{mode:1})]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"7 steps");
 assert.equal(await ev("instrumentTraces.get('Session steps').points[0].length"),stepHistory+1);
 assert.equal(await ev("instrumentTraces.get('Session steps').points[0].at(-1).breakBefore"),true);
 await ev("peaMonitorBackground();peaMonitorForeground()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"");
 await ev("document.querySelector('#instrument-toggle').click()");
 await sensors([sample("step_counter",[117],{mode:1})]);
 assert.equal(await ev("sessionSteps"),7,"Unobserved steps during background excluded");
 await sensors([sample("step_counter",[120],{mode:1})]);
 assert.equal(await ev("sessionSteps"),10);
 await ev("document.querySelector('#instrument-zero').click()");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0 steps");
 assert.equal(await ev("instrumentTraces.get('Session steps').points[0].length"),1);

 await back();
 await openTool("gps");assert.notEqual(await ev("toolCalls.at(-1).tool"),"gps");
 assert.equal(await ev("toolPermissions.at(-1)"),"gps");
 await ev("toolAllowed=true;peaMonitorToolPermission()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"gps");
 const gpsToken=await ev("toolCalls.at(-1).token");
 await ev("peaMonitorTool("+gpsToken+",{state:'Fix',latitude:0,longitude:0,altitude:123,accuracy:5,speed:10,ageMs:30})");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"36.0 km/h");
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/123.0 m/);
 await ev("peaMonitorBackground()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"");
 const frozenGps=await ev("document.querySelector('#instrument-readings').textContent");
 assert.match(frozenGps,/123.0 m/);
 await ev("peaMonitorForeground();peaMonitorTool("+gpsToken+",{state:'Fix',latitude:0,longitude:0})");
 assert.equal(await ev("document.querySelector('#instrument-readings').textContent"),frozenGps);
 await back();
 await openTool("sound");assert.equal(await ev("toolCalls.at(-1).tool"),"sound");
 for(let i=0;i<5;i++)await ev("peaMonitorTool(toolCalls.at(-1).token,{state:'Reading',sampleMs:performance.now(),ageMs:0,rmsDbfs:-30,peakDbfs:-20,clipped:false,source:'Unprocessed'})");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"-30.0 dBFS");
 assert.equal(await ev("document.querySelector('#instrument-calibrate').hidden"),false);
 await ev("document.querySelector('#instrument-calibrate').click()");
 await until("!!document.querySelector('.app-question[open]')","Sound calibration dialog");
 await ev("document.querySelector('.app-question input').value='60';document.querySelector('.app-question button[type=submit]').click()");
 await until("document.querySelector('#instrument-headline').textContent==='60.0 dB SPL (est.)'","Reference calibration");
 await ev("document.querySelector('#instrument-toggle').click();document.querySelector('#instrument-toggle').click()");
 await ev("peaMonitorTool(toolCalls.at(-1).token,{state:'Reading',sampleMs:performance.now(),ageMs:0,rmsDbfs:-30,peakDbfs:-20,clipped:false,source:'Unprocessed'})");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"60.0 dB SPL (est.)");
 assert.equal(await ev("toolCalibration"),90);
 await ev("document.querySelector('#instrument-zero').click()");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"-30.0 dBFS");
 assert.equal(await ev("toolCalibration"),null);

 await ev("peaMonitorTool(toolCalls.at(-1).token,{state:'Reading',rmsDbfs:-1,peakDbfs:0,clipped:true})");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"-1.0 dBFS");
 for(const [width,height] of [[320,480],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  await sleep(70);assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
 }
 await back();assert.equal(await ev("toolCalls.at(-1).tool"),"");
 await openTool("vibration");await sensors([sample("linear_acceleration",[0,1,0],{rms:.4,peak:1.2,sampleHz:98})]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0.400 m/s²");
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/98.0 Hz/);
 assert.equal(await ev("instrumentTraces.size"),2);
 assert.equal(await ev("!!document.querySelector('#instrument-graphs-primary .history-chart')&&document.querySelector('#instrument-graphic').hasAttribute('hidden')"),true,"Vibration trace is primary");
 assert.equal(await ev("new Set(['motion','vibration','spectrum'].map(id=>document.querySelector('[data-tool='+id+'] svg path').getAttribute('d'))).size"),3);

 await back();
 await openTool("spectrum");assert.equal(await ev("toolCalls.at(-1).tool"),"spectrum");
 for(let i=0;i<5;i++){await ev("peaMonitorTool(toolCalls.at(-1).token,{state:'Reading',sampleMs:performance.now(),ageMs:0,rmsDbfs:-30,peakDbfs:-20,peakHz:440,spectralPeakDb:-25,spectrum:Array(72).fill(-60),clipped:false})");await sleep(100);}
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"440.0 Hz");
 assert.ok(await ev("document.querySelectorAll('#instrument-graphic line').length>=72"));
 await ev("document.querySelector('#instrument-details').open=true");await sleep(100);assert.ok(await ev("document.querySelectorAll('#instrument-graphs path.history-line').length>0"));
 await back();
 assert.equal(await ev("peaAppBack()"),false);
 await ev("localStorage.setItem('mnml-language','it')");
 await send("Page.reload");await until("typeof peaMonitorToolSensors==='function'&&document.documentElement.lang==='it'","Italian instruments");
 await openTool("compass");
 await sensors([sample("gravity",[0,0,9.81]),sample("magnetic_field",[40,0,0],{accuracy:1})]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"270° Ovest");
 assert.equal(await ev("document.querySelector('#instrument-status').textContent"),"Precisione bassa");
 assert.equal(await ev("document.querySelector('#instrument-details').open"),false);
 await ev("document.querySelector('#instrument-details').open=true");await sleep(100);
 const italian=await ev("document.querySelector('#instrument-details').textContent");
 assert.match(italian,/Direzione · °/);assert.match(italian,/Ora/);assert.match(italian,/Nord magnetico/);assert.match(italian,/Gravità \+ magnetometro/);
 assert.equal(await ev("document.querySelector('.compass-dial').textContent.includes('O')&&!document.querySelector('.compass-dial').textContent.includes('W')"),true);
 assert.equal(await ev("tr('Heading')"),"Titolo","Notes terminology stays intact");
 await back();
 await openTool("level");await sensors([sample("gravity",[-.36,0,9.81])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"2,1° a sinistra");
 assert.equal(await ev("document.querySelector('#instrument-details summary').textContent"),"Dettagli");
 await back();
 await ev("toolAllowed=true");
 await openTool("sound");
 for(let i=0;i<5;i++){await sleep(20);await ev("peaMonitorTool(toolCalls.at(-1).token,{state:'Reading',sampleMs:performance.now(),ageMs:0,rmsDbfs:-30,peakDbfs:-20,clipped:false,source:'Unprocessed'})");}
 assert.equal(await ev("document.querySelector('#instrument-primary-label').textContent"),"Livello del microfono");
 await ev("document.querySelector('#instrument-calibrate').click()");
 await until("!!document.querySelector('.app-question[open]')","Italian calibration dialog");
 assert.equal(await ev("document.querySelector('.app-question input').inputMode"),"decimal");
 await ev("document.querySelector('.app-question input').value='72,5';document.querySelector('.app-question button[type=submit]').click()");
 await until("document.querySelector('#instrument-headline').textContent==='72,5 dB SPL (stima)'","Comma calibration");
 await ev("document.querySelector('#instrument-toggle').click();document.querySelector('#instrument-toggle').click()");
 await ev("peaMonitorTool(toolCalls.at(-1).token,{state:'Reading',sampleMs:performance.now(),ageMs:0,rmsDbfs:-30,peakDbfs:-20,clipped:false,source:'Unprocessed'})");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"72,5 dB SPL (stima)");
 await ev("peaMonitorTool(toolCalls.at(-1).token,{state:'Reading',sampleMs:performance.now(),ageMs:0,rmsDbfs:-30,peakDbfs:-20,clipped:false,source:'Mic'})");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"-30,0 dBFS");
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/Ingresso cambiato/);
 await back();
 await ev("selectPanel('sensors-section')");
 const rawFixtures=[{...fixture[0],samples:1},{...sample("pressure",[1013.25],{mode:1,range:1100}),id:4,name:"Barometer"},{...sample("game_rotation_vector",[0,0,0,1]),id:5,name:"Rotation"}];
 const raw=async()=>await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(rawFixtures)+")");
 await raw();
 await ev("sensorRows.get(1).div.click()");await raw();
 const explanation=await ev("document.querySelector('#sensor-description').textContent");
 assert.match(explanation,/Accelerazione, inclusa la gravità/);assert.match(explanation,/9,81 m\/s²/);assert.doesNotMatch(explanation,/Stationary|Motion and orientation detection/);
 await ev("document.querySelector('#sensor-inspector').close()");
 await until("selectedSensor===null","Raw sensor closed");
 await ev("sensorRows.get(5).div.click()");await raw();
 assert.equal(await ev("document.querySelector('#sensor-headline').textContent"),"Inclinazione 0°");
 assert.equal(await ev("document.querySelector('#sensor-legend').textContent"),"Inclinazione");
 assert.match(await ev("document.querySelector('#sensor-components').textContent"),/Beccheggio/);
 await ev("document.querySelector('#sensor-inspector').close()");
 await until("selectedSensor===null","Rotation closed");
 await ev("sensorRows.get(4).div.click()");await raw();
 rawFixtures[1].values=[1014.25];rawFixtures[1].samples++;
 await sleep(100);await raw();
 assert.equal(await ev("document.querySelector('#sensor-headline').textContent"),"1014,25 hPa");
 assert.equal(await ev("document.querySelector('#sensor-scale').textContent"),"Δ hPa");
 assert.match(await ev("document.querySelector('#sensor-baseline').textContent"),/1013,25 hPa/);
 assert.equal(await ev("scopeSamples.at(-1).v[0]"),1);
 assert.ok(await ev("scopeBounds[1]-scopeBounds[0]<5"));
 const pressureHistory=await ev("scopeSamples.length");
 await ev("document.querySelector('#sensor-freeze').click();document.querySelector('#sensor-freeze').click()");
 rawFixtures[1].samples++;
 await sleep(100);await raw();
 assert.equal(await ev("scopeReference"),1013.25);
 assert.equal(await ev("scopeSamples.length"),pressureHistory+1);
 assert.equal(await ev("scopeSamples.at(-1).breakBefore"),true);
 await ev("document.querySelector('#sensor-zero').click()");
 assert.equal(await ev("scopeReference"),1014.25);
 assert.equal(await ev("scopeSamples.at(-1).v[0]"),0);
 await ev("document.querySelector('#sensor-inspector').close()");
 console.log("PASS: preserved session, pause gaps, stair-step plot, relative pressure/elevation, Italian rotation, descriptions and decimal calibration");
 console.log("PASS: live Italian compass/level, contextual terminology, decimal comma and directions");
 console.log("PASS: all twelve automatic permission-gated instruments, compass rotation and gauges, reference zeroing, calibration, clipping, stale callback rejection, responsive layouts and Back");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
