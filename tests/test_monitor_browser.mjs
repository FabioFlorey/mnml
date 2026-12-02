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
monitor.ping_sample=lambda:{"state":"reply","target":"1.1.1.1","rttMs":24.2,"connection":{"transport":"Wi-Fi","interface":"wlan0","ipv4":"192.0.2.1"},"timestamp":datetime.now(timezone.utc).isoformat()}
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
 assert.equal(await ev("document.querySelector('#battery-result').textContent"),"65.0%");
 assert.equal(await ev("document.querySelector('#battery-info').open"),false);
 await ev("document.querySelector('[data-device-details=battery-info]').click()");
 assert.equal(await ev("document.querySelector('#battery-info').open"),true);

 const avg='#battery-details [aria-label="Average current; hold for explanation"]';
 await hold(avg,650,true);assert.equal(await ev("document.querySelector('#monitor-help').open"),false);
 await ev("document.querySelector("+JSON.stringify(avg)+").click()");
 assert.equal(await ev("document.querySelector('#monitor-help').open"),false,"Single tap does not open a gesture-only explanation");
 assert.equal(await ev("document.querySelectorAll('.reading-help').length"),0,"No info affordances");
 assert.equal(await ev("getComputedStyle(document.querySelector("+JSON.stringify(avg)+"),'::after').content"),"none");
 await hold(avg,650);
 await until("document.querySelector('#monitor-help').open","Long press opens definition");
 assert.equal(await ev("document.querySelector('#help-title').textContent"),"Average current");
 assert.equal(await ev("document.querySelector('#help-value').textContent"),"-125.0 mA");
 assert.match(await ev("document.querySelector('#help-body').textContent"),/Positive means charging/);
 const outsidePoint=await ev(`(()=>{const r=document.querySelector("#monitor-help").getBoundingClientRect();return {x:r.x>8?2:innerWidth/2,y:r.y>8?2:Math.min(innerHeight-2,r.bottom+2)};})()`);
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[outsidePoint]});await sleep(60);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until("!document.querySelector('#monitor-help').open","Reading explanation outside dismiss");
 assert.equal(await ev("document.querySelector('#battery-info').open"),true);
 await ev("peaBack()");assert.equal(await ev("document.querySelector('#battery-info').open"),false);
 assert.equal(await ev("document.querySelector('#battery-section').hidden"),false);
 await ev("peaBack()");assert.equal(await ev("document.querySelector('#overview').hidden"),false);
 assert.equal(await ev("document.querySelectorAll('#instrument-list,#sensor-details').length"),0);
 // Device visual and interaction acceptance, with isolated synthetic
 // telemetry and a mocked backend probe (no external network traffic).
 await hold(".quicknav [data-panel=memory-section]");
 await until("document.querySelector('#app-icon-help')?.open","Device navigation hold");
 assert.equal(await ev("panel"),"overview");
 await ev("peaBack()");
 await ev(`(()=>{window.deviceFixture={timestamp:new Date().toISOString(),battery:{percentage:65,status:"DISCHARGING",temperature:31.2,current_average:-125000,current:-100000,voltage:3900,health:"GOOD",plugged:"UNPLUGGED"},memory:{total:8000000000,available:4000000000,swapTotal:1000000000,swapFree:500000000},storage:{total:100000000000,used:40000000000,free:59000000000},system:{model:"Synthetic phone",manufacturer:"Fixture",device:"test",sdk:36,android:"16",soc:"Fixture SoC",cpuCount:8,architecture:"arm64",build:"fixture",securityPatch:"2026-01-01",kernel:"fixture",bootloaderLocked:"1",verifiedBoot:"green"},cpu:{clusters:[{cores:[0,1,2,3],currentKHz:1400000,maxKHz:1800000},{cores:[4,5,6],currentKHz:2200000,maxKHz:2600000},{cores:[7],currentKHz:2800000,maxKHz:3100000}]},network:{transport:"Wi-Fi",interface:"wlan0",ipv4:"192.0.2.1",ipv6:"2001:db8::1",wifi:{ssid:"Audit network",bssid:"00:11:22:33:44:55",frequency_mhz:5180,rssi:-60,link_speed_mbps:433}},uptime:123456};const original=window.fetch;window.deviceProbes=0;window.fetch=(url,options)=>url==="/api/monitor/status"?Promise.resolve(new Response(JSON.stringify({...deviceFixture,timestamp:new Date().toISOString()}),{headers:{"Content-Type":"application/json"}})):url==="/api/monitor/ping"?(deviceProbes++,original(url,options)):original(url,options);render(deviceFixture);const t=Date.now();for(let i=40;i>=0;i--)recordSystem({...deviceFixture,timestamp:new Date(t-i*20000).toISOString()});})()`);
 await ev("selectPanel('network-section');pingRefresh()");
 assert.equal(await ev("deviceProbes"),0);
 await ev("selectNetwork('latency');document.querySelector('#ping-toggle').click()");
 await until("document.querySelector('#ping-live').textContent==='24.2 ms'","Latency probe result");
 assert.equal(await ev("deviceProbes"),1);
 await ev("selectNetwork('info');pingRefresh()");
 assert.equal(await ev("deviceProbes"),1,"Connection info does not probe");
 await ev("selectNetwork('latency')");
 await until("!pinging","Latency settled");
 await hold("#ping-toggle");await until("document.querySelector('#app-icon-help')?.open","Ping toggle hold");
 assert.equal(await ev("pingEnabled"),true);
 await ev("peaBack();document.querySelector('#ping-toggle').click()");
 assert.equal(await ev("pingEnabled"),false);
 assert.equal(await ev("document.querySelector('#ping-state').textContent"),"Paused");
 // Paused preferences stay unchanged on a failed write.
 await ev(`(()=>{const set=Storage.prototype.setItem;try{Storage.prototype.setItem=function(k,v){if(k==="phone-monitor-ping")throw Error("Fixture");return set.call(this,k,v);};togglePing();}finally{Storage.prototype.setItem=set;}})()`);
 assert.equal(await ev("pingEnabled"),false);
 assert.equal(await ev("document.querySelector('#ping-state').textContent"),"Unable to save preference.");
 await ev("render({});");
 assert.deepEqual(await ev("['battery-result','memory-result','storage-result'].map(id=>document.getElementById(id).textContent)"),["—","—","—"]);
 assert.equal(await ev("document.querySelector('#storage-legend').hidden"),true);
 await ev("render(deviceFixture);history.events=[{t:Date.now(),from:'Mobile',to:'Wi-Fi'}];drawEvents();");
 assert.equal(await ev("document.querySelector('#connection-count').textContent"),"1 change");
 assert.equal(await ev("Number(document.querySelector('#disk-used').getAttribute('width'))"),116);
 assert.ok(Math.abs(await ev("['disk-used','disk-available','disk-reserved'].reduce((sum,id)=>sum+Number(document.getElementById(id).getAttribute('width')),0)")-290)<1e-8);
 const audit=path.join(process.cwd(),"android/build/device-redesign-audit");await fs.mkdir(audit,{recursive:true});
 for(const [theme,width,height] of [["dark",360,740],["light",320,480],["monochrome",873,393],["dark",1280,900],["light",393,873]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  await ev("PeaAppearance.select("+JSON.stringify(theme)+");document.fonts.ready.then(()=>true)");
  for(const [key,mode] of [["overview","info"],["battery-section","info"],["memory-section","info"],["storage-section","info"],["cpu-section","info"],["network-section","info"],["network-section","latency"],["network-section","history"],["system-section","info"]]){
   await ev("selectPanel("+JSON.stringify(key)+");selectNetwork("+JSON.stringify(mode)+");render(deviceFixture)");await sleep(60);
   const fit=await ev(`(()=>{const q=s=>document.querySelector(s),r=n=>n.getBoundingClientRect(),nav=r(q(".quicknav")),title=r(q(".device-title-row")),stage=q(".device-workspace:not([hidden]):not(#ping-monitor) .device-stage")||(panel==="network-section"&&networkView==="latency"?q("#ping-monitor .device-stage"):null),footer=stage?.parentElement.querySelector(".device-footer");return {overflow:document.documentElement.scrollWidth>innerWidth+1,titleFirst:title.bottom<=nav.top+.5,navTargets:[...q(".quicknav").querySelectorAll("button")].every(b=>r(b).width>=43.99&&r(b).height>=44),selected:q(".quicknav [aria-current=page]")?.dataset.panel===panel,borderless:parseFloat(getComputedStyle(q(".quicknav")).borderTopWidth)===0&&parseFloat(getComputedStyle(q(".quicknav")).borderBottomWidth)===0,stage:stage?r(stage).height:null,footer:footer?r(footer).bottom:null,fit:!stage||r(stage).bottom<=r(footer).top+.5,chart:stage?.querySelector(".history-chart")?.getAttribute("viewBox")||null};})()`);
   assert.ok(!fit.overflow&&fit.titleFirst&&fit.navTargets&&fit.selected&&fit.borderless&&fit.fit&&(fit.stage===null||fit.stage>=80&&fit.footer<=height+.5),JSON.stringify({key,mode,width,height,fit}));
   const shot=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(audit,[key,mode,theme,width+"x"+height].join("-")+".png"),Buffer.from(shot.data,"base64"));
  }
 }
 await ev("selectPanel('network-section');selectNetwork('history');document.querySelector('#clear-history').click()");
 const retainedEvents=await ev("history.events.length");
 await until("[...document.querySelectorAll('dialog[open]')].some(d=>d.textContent.includes('Clear all temporary device history?'))","Confirm history clear");
 await ev("peaBack()");
 assert.equal(await ev("history.events.length"),retainedEvents,"Cancel clear retains history");
 await ev("document.querySelector('#clear-history').click()");
 await until("[...document.querySelectorAll('dialog[open]')].some(d=>d.textContent.includes('Clear all temporary device history?'))","Confirm history clear again");
 await ev("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='Clear')?.click()");
 await until("history.events.length===0","Explicit clear");
 assert.equal(await ev("document.querySelector('#connection-count').textContent"),"0 changes");
 console.log("PASS: 45 Device layouts, title hierarchy, stage/footer, real hold help, measured capacity, unavailable readings, scoped latency, failed preference write and confirmed history clear");
 await ev("PeaAppearance.select('dark')");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});
 await send("Page.navigate",{url:origin+"/instruments/"});
 await until("typeof peaMonitorSensors==='function'&&document.querySelectorAll('#instrument-list button[data-tool]').length===8","Instruments initialized");
 assert.equal(await ev("document.querySelector('#device-model')===null&&document.querySelector('#instruments-section').hidden===false"),true);
 assert.equal(await ev("typeof refresh==='undefined'&&typeof pingRefresh==='undefined'"),true);
 assert.equal(await ev("toolCalls.length===0&&sensorCalls.length===0"),true);
 await ev("document.querySelector('.quicknav button[data-panel=\"sensors-section\"]').click()");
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
 await sleep(80);
 assert.equal(await ev("document.querySelector('#sensor-scope').hidden"),false,"Vector scope reserved before first sample");
 assert.equal(await ev("document.querySelector('#sensor-rate').textContent"),"Observed rate: —");
 const waitingChart=await ev("document.querySelector('#sensor-chart').getBoundingClientRect().toJSON()");
 fixture[0].observedHz=19.8;fixture[0].minDelayUs=2500;
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");
 await sleep(80);
 assert.equal(await ev("document.querySelector('#sensor-rate').textContent"),"Observed rate: 19.8 Hz");
 assert.match(await ev("document.querySelector('#sensor-specs').textContent"),/Maximum nominal rate400 Hz/);
 assert.equal(await ev("sensorRows.get(1).kind.textContent"),"Physical measurement");
 assert.equal(await ev("sensorRows.get(2).kind.textContent"),"Derived / fused");
 assert.equal(await ev("sensorRows.get(3).kind.textContent"),"Vendor-specific");
 const readingChart=await ev("document.querySelector('#sensor-chart').getBoundingClientRect().toJSON()");
 assert.ok(Math.abs(waitingChart.height-readingChart.height)<1&&Math.abs(waitingChart.width-readingChart.width)<1,"Stage unchanged by first sample");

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
 const sensorAudit=path.join(process.cwd(),"android/build/sensors-redesign-audit");await fs.mkdir(sensorAudit,{recursive:true});
 for(const [width,height] of [[320,480],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(100);
  const layout=await ev(`(()=>{const q=s=>document.querySelector(s),r=n=>n.getBoundingClientRect(),c=q("#sensor-chart"),b=r(c),v=c.getAttribute("viewBox").split(" ").map(Number),footer=r(q("#sensor-inspector>.tool-footer")),stage=r(q("#sensor-inspector>.tool-stage"));return {w:b.width,h:b.height,v,fit:stage.bottom<=footer.top+.5&&footer.bottom<=innerHeight+.5,buttons:[...q("#sensor-inspector").querySelectorAll("button:not([hidden])")].filter(b=>b.getBoundingClientRect().width>0).every(b=>r(b).width>=44&&r(b).height>=44),bottom:q("#sensor-freeze").closest(".tool-footer")!==null};})()`);
  assert.ok(layout.fit&&layout.buttons&&layout.bottom&&layout.h>80&&Math.abs(layout.v[2]-layout.w)<1&&Math.abs(layout.v[3]-layout.h)<1,JSON.stringify({width,height,layout}));
  assert.equal(await ev("scopeSamples.length"),scopeCount);
  assert.deepEqual(await ev("scopeBounds"),scopeScale);
  const shot=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(path.join(sensorAudit,"accelerometer-"+width+"x"+height+".png"),Buffer.from(shot.data,"base64"));
 }
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});await sleep(80);
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify([{...fixture[0],ageMs:6000},fixture[1],fixture[2]])+")");
 assert.equal(await ev("document.querySelector('#sensor-rate').textContent"),"Observed rate: —");
 assert.match(await ev("document.querySelector('#sensor-device').textContent"),/Stale/);
 await ev("peaMonitorSensors(sensorCalls.at(-1).token,"+JSON.stringify(fixture)+")");

 assert.match(await ev("document.querySelector('#sensor-components').textContent"),/Magnitude/);
 assert.equal(await ev("document.querySelector('.sensor-group:last-child').open"),false);
 await ev("document.querySelector('#sensor-freeze').click()");
 assert.deepEqual(await ev("rawSensorCalls.at(-1)"),{id:1,on:false});
 assert.equal(await ev("document.querySelector('#sensor-inspector').open"),true);
 assert.match(await ev("document.querySelector('#sensor-device').textContent"),/Paused/);
 assert.equal(await ev("document.querySelector('#sensor-rate').textContent"),"Observed rate: —");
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
 const openTool=async id=>{const group={gps:"compass",orientation:"level",vibration:"motion",spectrum:"sound"}[id]||id;await ev("document.querySelector('[data-tool="+group+"]').click()");if(group!==id)await ev("document.querySelector('[data-toolkit-mode="+id+"]').click()");assert.equal(await ev("document.querySelector('#instrument-view').hidden"),false);};
 let sampleSequence=0;
 const sample=(type,values,extra={})=>({samples:++sampleSequence,id:1,type:"android.sensor."+type,name:type,state:"Reading",mode:0,ageMs:20,primary:true,accuracy:3,values,...extra});
 const sensors=async(list,rotation=0)=>ev("peaMonitorToolSensors(toolCalls.at(-1).token,"+JSON.stringify(list)+","+rotation+")");
 const back=async()=>{await ev("peaBack()");assert.equal(await ev("document.querySelector('#instrument-menu').hidden"),false);assert.equal(await ev("instrumentTraces.size===0&&toolSnapshot===null&&document.querySelector('#instrument-graphs').childElementCount===0&&document.querySelector('#instrument-graphs-primary').childElementCount===0&&compassFrame===0&&document.querySelector('#instrument-nav').hidden===false"),true);};
 await ev("document.querySelector('.quicknav button[data-panel=\"instruments-section\"]').click()");
 assert.equal(await ev("document.querySelectorAll('#instrument-list button[data-tool]').length"),8);
 assert.equal(await ev("toolCalls.some(c=>c.tool)"),false);
 await openTool("compass");
 assert.equal(await ev("toolCalls.at(-1).tool"),"compass");
 assert.equal(await ev("document.querySelector('#toolkit-modes .tool-mode-open small').textContent"),"1 / 3");
 await ev("document.querySelector('#toolkit-modes .tool-mode-open').click()");
 assert.equal(await ev("document.querySelector('#toolkit-modes .tool-mode-dialog').open"),true);
 await ev("peaBack()");
 assert.equal(await ev("tool==='compass'&&!document.querySelector('#toolkit-modes .tool-mode-dialog').open"),true);
 await ev("document.querySelector('#toolkit-modes .tool-carousel>button:last-of-type').click()");
 assert.deepEqual(await ev("[tool,document.querySelector('#toolkit-modes .tool-mode-open small').textContent]"),['gps','2 / 3']);
 await ev("document.querySelector('#toolkit-modes .tool-carousel>button:first-of-type').click()");
 assert.equal(await ev("tool==='compass'"),true);
 await hold("#instrument-toggle");
 await until("document.querySelector('#app-icon-help')?.open","Ordinary command hold");
 assert.equal(await ev("toolActive"),true,"Hold does not pause measurement");
 await ev("peaBack()");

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
 await ev("document.querySelector('#instrument-details').open=false");
 for(const [width,height] of [[320,480],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(75);
  assert.equal(await ev(`(()=>{const svg=document.querySelector("#instrument-graphic"),h=document.querySelector("#instrument-headline"),r=svg.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&h.getBoundingClientRect().top>=r.bottom-1&&document.documentElement.scrollWidth<=innerWidth+1})()`),true,"Compass layout "+width);
 }

 await ev("document.querySelector('#instrument-toggle').click()");
 assert.equal(await ev("toolActive"),false);
 await ev("document.querySelector('#instrument-reset').click()");
 assert.equal(await ev("!toolActive&&instrumentTraces.size===0"),true,"Reset paused measurement without starting sensors");
 await ev("document.querySelector('#instrument-toggle').click()");
 await sensors([sample("rotation_vector",[0,0,0,1])]);
 await ev("document.querySelector('#instrument-reset').click()");
 assert.equal(await ev("toolActive&&instrumentTraces.size===0"),true,"Reset live measurement restarts clean session");
 await back();
 await send("Emulation.setDeviceMetricsOverride",{width:320,height:420,deviceScaleFactor:1,mobile:true});await sleep(60);
 const catalogScroll=await ev("(()=>{const n=document.querySelector('#instrument-list [data-tool=environment]');n.scrollIntoView({block:'center'});return scrollY})()");
 await openTool("environment");await back();
 assert.ok(Math.abs((await ev("scrollY"))-catalogScroll)<4,"Tool catalog position restored");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});await sleep(60);
 await openTool("magnetic");await sensors([sample("magnetic_field",[30,40,0])]);
 assert.equal(await ev("document.querySelector('#instrument-title').textContent"),"Magnetics");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"50 µT");
 const fieldVectorLength=()=>ev("(()=>{const n=document.querySelector('[data-field-vector]');return Math.hypot(+n.getAttribute('x2')- +n.getAttribute('x1'),+n.getAttribute('y2')- +n.getAttribute('y1'))})()");
 const half=await fieldVectorLength();
 await sensors([sample("magnetic_field",[60,80,0])]);
 assert.ok(Math.abs((await fieldVectorLength())/half-2)<1e-4);
 assert.equal(await ev("document.querySelector('#instrument-graphic').dataset.fieldScale"),"100");
 await sensors([sample("magnetic_field",[0,0,0])]);
 assert.equal(await ev("!!document.querySelector('[data-field-vector]')"),false);
 await sensors([sample("magnetic_field",[30,40,0])]);

 const identity=[0,0,0,1],q90=[0,0,Math.SQRT1_2,Math.SQRT1_2];
 const frame=()=>ev("document.querySelector('#instrument-graphic').dataset.fieldFrame");
 const shaft=()=>ev("document.querySelector('[data-field-vector]').outerHTML");
 const phone=()=>ev("document.querySelector('[data-field-phone]').innerHTML.replace(/-?\\d+\\.\\d+(?:e[+-]?\\d+)?/gi,x=>String(Math.round(Number(x)*1000)/1000))");
 assert.equal(await frame(),"phone");
 await sensors([sample("magnetic_field",[30,40,-20]),sample("rotation_vector",identity),sample("game_rotation_vector",identity)]);
 assert.equal(await frame(),"world");
 const originalArrow=await shaft(),originalPhone=await phone();
 const axes=()=>ev("[...document.querySelectorAll('[data-field-axis]')].map(n=>n.outerHTML).join('')");
 const originalAxes=await axes();
 const pitch=[Math.SQRT1_2,0,0,Math.SQRT1_2];
 await sensors([sample("magnetic_field",[30,-20,-40]),sample("rotation_vector",pitch),sample("game_rotation_vector",pitch)]);
 assert.equal(await phone(),originalPhone,"Phone is static during pitch");
 assert.notEqual(await shaft(),originalArrow,"Pitch rotates the field around the phone");
 assert.notEqual(await axes(),originalAxes);
 const roll=[0,Math.sin(Math.PI/8),0,Math.cos(Math.PI/8)];
 const rawRoll=await ev("InstrumentGeometry.rotate("+JSON.stringify([0,-roll[1],0,roll[3]])+",[30,40,-20])");
 await sensors([sample("magnetic_field",rawRoll),sample("rotation_vector",roll),sample("game_rotation_vector",roll)]);
 assert.equal(await phone(),originalPhone,"Phone is static during roll");
 assert.notEqual(await shaft(),originalArrow);

 await sensors([sample("magnetic_field",[40,-30,-20]),sample("rotation_vector",q90),sample("game_rotation_vector",q90)]);
 assert.notEqual(await shaft(),originalArrow);
 assert.equal(await phone(),originalPhone);
 assert.notEqual(await axes(),originalAxes);
 const rotatedArrow=await shaft(),rotatedAxes=await axes();
 // Magnetic disturbance: the independently tracked reference stays
 // unchanged while the measured field vector changes.
 await sensors([sample("magnetic_field",[30,-40,-20]),sample("rotation_vector",identity),sample("game_rotation_vector",q90)]);
 assert.equal(await frame(),"world");
 assert.equal(await axes(),rotatedAxes);
 assert.notEqual(await shaft(),rotatedArrow);
 await sensors([sample("magnetic_field",[40,-30,-20],{sampleMs:1000}),sample("rotation_vector",q90,{sampleMs:1000}),sample("game_rotation_vector",q90,{sampleMs:700,ageMs:320})]);
 assert.equal(await frame(),"phone");
 assert.ok(await ev("!!document.querySelector('[data-field-vector]')"),"Raw measured field remains visible when orientation is stale");
 await sensors([sample("magnetic_field",[40,-30,-20]),sample("rotation_vector",q90),sample("game_rotation_vector",q90)]);
 assert.equal(await shaft(),rotatedArrow);
 assert.equal(await axes(),rotatedAxes);
 await sensors([sample("magnetic_field",[40,-30,-20]),sample("rotation_vector",q90),sample("game_rotation_vector",q90)],1);
 assert.notEqual(await shaft(),rotatedArrow,"Display rotation remaps the physical measurement");
 assert.equal(await phone(),originalPhone,"Handset stays front-facing after display rotation");
 await ev("document.querySelector('#instrument-toggle').click();document.querySelector('#instrument-toggle').click()");
 assert.equal(await ev("magneticAnchor===null"),true);
 await sensors([sample("magnetic_field",[30,40,0]),sample("game_rotation_vector",identity)]);
 assert.equal(await frame(),"local");
 await sensors([sample("magnetic_field",[30,40,0]),sample("rotation_vector",identity)]);
 assert.equal(await frame(),"world");
 await sensors([sample("magnetic_field",[30,40,0])]);
 assert.equal(await frame(),"phone");
 // Check the actual projected vertical poles against independent,
 // physically known gravity samples. Android gravity is proper
 // acceleration (upwards), not the downward gravitational force.
 for(const [pose,gravity] of [
  [identity,[0,0,9.81]],
  [[Math.SQRT1_2,0,0,Math.SQRT1_2],[0,9.81,0]],
  [[1,0,0,0],[0,0,-9.81]],
  [[-Math.SQRT1_2,0,0,Math.SQRT1_2],[0,-9.81,0]],
  [[0,Math.SQRT1_2,0,Math.SQRT1_2],[-9.81,0,0]]
 ]){
  for(const rotation of [0,1,2,3]){
   await sensors([sample("magnetic_field",[0,25,-40]),sample("rotation_vector",pose),sample("gravity",gravity)],rotation);
   const expected=[[gravity[0],-gravity[1]],[gravity[1],gravity[0]],[-gravity[0],gravity[1]],[-gravity[1],-gravity[0]]][rotation];
   const actual=await ev("(()=>{const u=document.querySelector('[data-field-pole=up]'),d=document.querySelector('[data-field-pole=down]');return {x:+u.getAttribute('x')-+d.getAttribute('x'),y:+u.getAttribute('y')-+d.getAttribute('y'),up:u.textContent,down:d.textContent}})()");
   if(Math.hypot(...expected)<1e-8){
    assert.ok(actual.up.endsWith(gravity[2]>0?"⊙":"⊗"));
    assert.ok(actual.down.endsWith(gravity[2]>0?"⊗":"⊙"));
   }else{
    assert.ok(actual.x*expected[0]+actual.y*expected[1]>0);
    assert.ok(Math.abs(actual.x*expected[1]-actual.y*expected[0])<1e-6);
   }
   assert.equal(await phone(),originalPhone,"No pose or display rotation changes the silhouette");
  }
 }
 await sensors([sample("magnetic_field",[30,40,0])]);
 assert.equal(await ev("document.querySelectorAll('[data-field-pole]').length"),0,"No world vertical labels without a pose");
 assert.equal(await frame(),"phone");
 const depth=()=>ev("(()=>{const a=document.querySelector('[data-field-arrow-depth]'),p=document.querySelector('[data-field-phone]'),line=a.querySelector('[data-field-vector]');return {depth:a.dataset.fieldArrowDepth,dash:getComputedStyle(line).strokeDasharray,stroke:getComputedStyle(line).stroke,before:!!(a.compareDocumentPosition(p)&Node.DOCUMENT_POSITION_FOLLOWING)}})()");
 for(const theme of ["dark","light","monochrome"]){
  await ev("PeaAppearance.select("+JSON.stringify(theme)+")");
  // Toward the eye and away from it, with equal projected vector length.
  await sensors([sample("magnetic_field",[20,-50,20]),sample("rotation_vector",identity)]);
  const front=await depth();
  assert.equal(front.depth,"front");assert.equal(front.before,false);assert.equal(front.dash,"none");
  await sensors([sample("magnetic_field",[-20,50,-20]),sample("rotation_vector",identity)]);
  const behind=await depth();
  assert.equal(behind.depth,"behind");assert.equal(behind.before,true);assert.notEqual(behind.dash,"none");assert.notEqual(behind.stroke,front.stroke);
 }
 await ev("PeaAppearance.select('dark')");
 await sensors([sample("magnetic_field",[50,0,0]),sample("rotation_vector",identity)]);
 const fifty=await fieldVectorLength();
 assert.ok(Math.abs(fifty-49)<1e-5);
 await sensors([sample("magnetic_field",[30,0,40]),sample("rotation_vector",identity)]);
 assert.ok(Math.abs(await fieldVectorLength()-fifty)<1e-5,"Total strength, not transverse component, determines arrow length");
 await sensors([sample("magnetic_field",[30,0,-40]),sample("rotation_vector",identity)]);
 assert.ok(Math.abs(await fieldVectorLength()-fifty)<1e-5);
 await sensors([sample("magnetic_field",[60,0,80]),sample("rotation_vector",identity)]);
 assert.ok(Math.abs(await fieldVectorLength()-2*fifty)<1e-5,"Double strength doubles arrow length on same scale");
 for(const z of [50,-50]){
  await sensors([sample("magnetic_field",[0,0,z]),sample("rotation_vector",identity)]);
  assert.equal(await ev("document.querySelector('[data-field-depth]').dataset.fieldDepth"),z>0?"toward":"away");
  assert.ok(Math.abs(Number(await ev("document.querySelector('[data-field-axial-ring]').getAttribute('r')"))-fifty)<1e-5);
  assert.equal(await ev("document.querySelector('[data-field-vector]').getAttribute('visibility')"),"hidden");
  assert.equal(await phone(),originalPhone);
 }
 console.log("PASS: static front elevation, rotating world reference, total strength scale, signed axial marker and depth styling across themes");

 assert.equal(await ev("document.querySelector('#instrument-zero').hidden"),true);
 assert.equal(await ev("document.querySelector('#magnetic-modes [aria-pressed=true]').dataset.magneticMode"),"field");
 assert.equal(await ev("document.querySelector('#magnetic-modes').hidden"),false);
 const fieldToken=await ev("toolCalls.at(-1).token");
 await ev("document.querySelector('[data-magnetic-mode=finder]').click()");
 assert.equal(await ev("toolCalls.at(-2).tool"),"");
 await ev("peaMonitorToolSensors("+fieldToken+","+JSON.stringify([sample("magnetic_field",[100,0,0])])+",0)");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"");
 await sensors([sample("magnetic_field",[30,40,0])]);
 assert.equal(await ev("document.querySelector('#instrument-zero').hidden"),false);
 await ev("document.querySelector('#instrument-zero').click()");
 await sensors([sample("magnetic_field",[0,80,0])]);
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/\+30 µT/);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"+30 µT");
 assert.equal(await ev("!!document.querySelector('#instrument-graphic .magnetic-fill')"),true);
 await ev("document.querySelector('#instrument-toggle').click();document.querySelector('#instrument-toggle').click()");
 await sensors([sample("magnetic_field",[0,80,0])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"+30 µT");
 await ev("document.querySelector('[data-magnetic-mode=ac]').click()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"magnetic_ac");
 await sensors([sample("magnetic_field",[0,40,0],{sampleHz:80,acState:"Insufficient magnetic sampling rate"})]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"");
 assert.equal(await ev("document.querySelector('#instrument-status').textContent"),"Insufficient magnetic sampling rate");
 await sensors([sample("magnetic_field",[0,40,0],{sampleHz:198,ac50:2.5,ac60:.2,acState:"Live"})]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"2.5 µT · 50 Hz");
 assert.equal(await ev("document.querySelectorAll('#instrument-graphic .magnetic-fill').length"),2);
 await ev("peaMonitorBackground();peaMonitorForeground()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"");
 await ev("document.querySelector('[data-magnetic-mode=field]').click()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"magnetic");
 await sensors([sample("magnetic_field",[0,40,0])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"40 µT");
 for(const [width,height] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(75);
  assert.equal(await ev("document.querySelector('#magnetic-modes').getBoundingClientRect().width>0&&document.documentElement.scrollWidth<=innerWidth+1"),true);
 }
 await back();
 await openTool("level");assert.equal(await ev("!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!document.querySelector('.level-bubble')"),true);await sensors([sample("gravity",[0,0,9.81])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0.0°");
 const vialOffset=a=>ev("Number(document.querySelector("+JSON.stringify('[data-vial-angle="'+a+'"] .level-bubble')+").dataset.offset)");
 assert.equal(await ev("document.querySelectorAll('.level-vial').length"),4);
 assert.equal(await ev("document.querySelector('#instrument-primary-label').textContent"),"");
 const levelLayout=()=>ev(`(()=>{const h=document.querySelector('#instrument-headline'),g=document.querySelector('#instrument-graphic'),r=h.getBoundingClientRect();return {height:r.height,nowrap:getComputedStyle(h).whiteSpace,overflows:h.scrollWidth>h.clientWidth+1,viewBox:g.getAttribute('viewBox'),transform:g.firstElementChild.getAttribute('transform')}})()`);
 for(const [w,h] of [[320,640],[393,873],[740,360]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:true});await sleep(50);
  await sensors([sample("gravity",[-.2,0,9.81])]);const left=await levelLayout();
  await sensors([sample("gravity",[0,2.1,9.58])]);const forward=await levelLayout();
  assert.deepEqual(left,forward,"Level layout cannot jump or foreshorten as direction changes");
  assert.equal(left.nowrap,"nowrap");assert.equal(left.overflows,false);
  assert.match(await ev("document.querySelector('#instrument-headline').textContent"),/^\d+\.\d°$/);
 }
 await sensors([sample("gravity",[0,0,9.81])]);
 assert.equal(await ev("[...document.querySelectorAll('.level-bubble')].every(b=>Number(b.dataset.offset)===0)"),true,"All four bubbles center on a flat phone");
 await sensors([sample("gravity",[1,0,9.81])]);
 assert.ok(await vialOffset(0)>0);assert.ok(Math.abs(await vialOffset(90))<1e-8);
 await sensors([sample("gravity",[0,9.81,0])]);
 assert.equal(await ev("document.querySelector('#instrument-graphic').dataset.placement"),"standing");
 assert.ok(Math.abs(await vialOffset(0))<1e-8);assert.ok(await vialOffset(90)>0);
 await sensors([sample("gravity",[9.81,0,0])]);
 assert.ok(Math.abs(await vialOffset(90))<1e-8);assert.ok(await vialOffset(0)>0);
 await sensors([sample("gravity",[6.9367,-6.9367,0])]);
 assert.ok(Math.abs(await vialOffset(45))<1e-8);
 await sensors([sample("gravity",[6.9367,6.9367,0])]);
 assert.ok(Math.abs(await vialOffset(-45))<1e-8);
 await sensors([sample("gravity",[0,0,-9.81])]);
 assert.equal(await ev("document.querySelector('#instrument-graphic').dataset.placement"),"face-down");
 assert.equal(await ev("getComputedStyle(document.querySelector('.level-bubble')).strokeWidth"),"1.05px");
 assert.equal(await ev("getComputedStyle(document.querySelector('#instrument-graphic .instrument-case')).strokeWidth"),"0.8px");
 await sensors([]);assert.equal(await ev("!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!document.querySelector('.level-bubble')"),true);

 await back();
 await openTool("level");
 const tiltVector=d=>[0,9.80665*Math.sin(d*Math.PI/180),9.80665*Math.cos(d*Math.PI/180)];
 await sensors([sample("gravity",tiltVector(2))]);
 await ev("document.querySelector('[data-toolkit-mode=compare]').click()");
 assert.equal(await ev("document.querySelector('#level-clear').disabled"),true);
 await hold(".tool-help-target:has(>#level-clear)");
 await until("document.querySelector('#app-icon-help')?.open","Disabled command help");
 assert.equal(await ev("document.querySelector('#level-clear').disabled&&compareReference===null"),true);
 await ev("peaBack()");

 assert.equal(await ev("document.querySelector('#level-reference').textContent"),"");
 assert.equal(await ev("document.querySelector('#level-reference').getAttribute('aria-label')"),"Set reference");
 assert.equal(await ev("document.querySelector('#level-clear').getAttribute('aria-label')"),"Clear reference");
 assert.equal(await ev("document.querySelector('#level-reference').getBoundingClientRect().width>=44"),true);
 await ev("document.querySelector('#level-reference').click()");
 assert.equal(await ev("document.querySelector('#level-reference').disabled"),true);
 for(let i=0;i<8;i++){await sleep(100);await sensors([sample("gravity",tiltVector(2)),sample("gyroscope",[0,0,.4])]);}
 assert.equal(await ev("compareReference"),null,"Reject rotating phone");
 for(let i=0;i<9;i++){await sleep(100);await sensors([sample("gravity",tiltVector(2)),sample("gyroscope",[0,0,0])]);}
 assert.ok(Math.abs(await ev("compareReference")-2)<1e-6);
 assert.equal(await ev("document.querySelector('.compare-bubble').dataset.aligned"),"true");
 assert.equal(await ev("document.querySelector('#instrument-graphic').dataset.levelGraphic"),"compare");
 assert.equal(await ev("document.querySelectorAll('#instrument-graphic .instrument-rear').length"),0);
 await sensors([sample("gravity",tiltVector(26))]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"+24.0°");
 assert.equal(await ev("document.querySelector('#instrument-graphic').dataset.compareRange"),"30");
 assert.ok(await ev("Number(document.querySelector('.compare-bubble').dataset.offset)>0"));
 await sensors([sample("gravity",tiltVector(2))]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0.0°");
 await sensors([sample("gravity",tiltVector(-2))],1);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"−4.0°");
 await ev("document.querySelector('#instrument-toggle').click();document.querySelector('#instrument-toggle').click()");
 await sensors([sample("gravity",tiltVector(-2))],3);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"−4.0°");
 await back();
 await openTool("level");await sensors([sample("gravity",tiltVector(2))]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0.0°");
 await ev("document.querySelector('#level-clear').click()");
 assert.equal(await ev("compareReference===null&&compareMode"),true);
 assert.equal(await ev("document.querySelector('#level-clear').disabled&&!document.querySelector('.compare-bubble')"),true);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"");
 await ev("document.querySelector('[data-toolkit-mode=absolute]').click()");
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
 assert.equal(await ev("!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!!document.querySelector('#instrument-graphic .instrument-accent')"),true,"Altimeter dial supplements the planar elevation trace");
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
 await openTool("motion");
 assert.equal(await ev("toolCalls.at(-1).tool"),"motion_acceleration");
 await sensors([sample("accelerometer",[0,0,9.80665]),sample("linear_acceleration",[0,3,4])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"1 g");
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/5.000 m\/s²/);
 const motionToken=await ev("toolCalls.at(-1).token");
 await ev("document.querySelector('[data-toolkit-mode=rotation]').click()");
 assert.equal(await ev("toolCalls.at(-2).tool"),"");
 assert.equal(await ev("toolCalls.at(-1).tool"),"motion_rotation");
 await ev("peaMonitorToolSensors("+motionToken+","+JSON.stringify([sample("accelerometer",[0,0,9.80665])])+",0)");
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"");
 await sensors([sample("gyroscope",[0,0,Math.PI])]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"180.00 °/s");
 assert.equal(await ev("instrumentTraces.has('G-force')"),false);
 assert.equal(await ev("instrumentTraces.has('Angular velocity')"),true);
 const arc=await ev("document.querySelector('[data-rotation-arc]').getAttribute('d')");
 await sensors([sample("gyroscope",[0,0,-Math.PI])]);
 assert.notEqual(await ev("document.querySelector('[data-rotation-arc]').getAttribute('d')"),arc);
 await sensors([sample("gyroscope",[0,0,0])]);
 assert.equal(await ev("!!document.querySelector('[data-rotation-arc]')"),false);
 assert.equal(await ev("document.querySelector('#instrument-graphic').dataset.motionGeometry"),"rotation");

 await ev("document.querySelector('[data-toolkit-mode=vibration]').click()");
 assert.equal(await ev("toolCalls.at(-1).tool"),"vibration");
 await back();
 await openTool("environment");
 assert.equal(await ev("toolCalls.at(-1).tool"),"environment_light");
 await sensors([sample("light",[200],{mode:1})]);
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/200 lx/);
 for(const [mode,key,value,unit] of [["proximity","proximity",5,"cm"],["temperature","ambient_temperature",22,"°C"],["humidity","relative_humidity",60,"%"]]){
  await ev("document.querySelector('[data-toolkit-mode="+mode+"]').click()");
  assert.equal(await ev("toolCalls.at(-1).tool"),"environment_"+mode);
  await sensors([]);
  assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"");
  await sensors([sample(key,[value],{mode:1})]);
  assert.ok((await ev("document.querySelector('#instrument-headline').textContent")).includes(unit));
  assert.equal(await ev("instrumentTraces.size"),1);
 }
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
 await openTool("vibration");await sensors([sample("linear_acceleration",[0,1,0],{rms:.4,peak:1.2,sampleHz:98,vibrationWindow:[[0,0,0],[.4,.2,.1],[-.2,.3,-.4],[0,1,0]]})]);
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"0.400 m/s²");
 assert.match(await ev("document.querySelector('#instrument-readings').textContent"),/98.0 Hz/);
 assert.equal(await ev("instrumentTraces.size"),2);
 assert.equal(await ev("!!document.querySelector('#instrument-graphs-primary .history-chart')&&!document.querySelector('#instrument-graphic').hasAttribute('hidden')&&!!document.querySelector('[data-vibration-trace]')"),true,"Vibration has both measured 3D and time traces");
 assert.equal(await ev("document.querySelector('[data-vibration-trace]').getAttribute('d').split('L').length"),4);
 await sensors([]);
 assert.equal(await ev("!!document.querySelector('[data-vibration-trace]')"),false,"No invented samples");
 assert.equal(await ev("getComputedStyle(document.querySelector('#instruments-section')).borderBottomWidth"),"0px");
 assert.equal(await ev("document.querySelector('#instrument-list [data-tool=vibration]')===null&&document.querySelector('#instrument-list [data-tool=spectrum]')===null"),true);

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
 assert.equal(await ev("document.querySelector('#instrument-headline').textContent"),"2,1°");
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
 await ev("sensorRows.get(4).div.click()");await sleep(60);
 assert.equal(await ev("document.querySelector('#sensor-scope').hidden"),false,"Scalar scope reserved before first sample");
 assert.equal(await ev("document.querySelector('#sensor-rate').hidden"),true,"On-change sensor has no nominal continuous rate");
 await raw();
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
 console.log("PASS: grouped automatic permission-gated instruments, compass rotation and gauges, reference zeroing, calibration, clipping, stale callback rejection, responsive layouts and Back");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
