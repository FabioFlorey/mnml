"use strict";
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const elements=new Map(),handlers={},persisted=new Map([["phone-monitor-history-v1","old history"],["phone-monitor-theme","dark"]]);
const element=()=>{
 const classes=new Set();
 const el={classList:{add(...names){names.forEach(n=>classes.add(n));},remove(...names){names.forEach(n=>classes.delete(n));},contains(n){return classes.has(n);},toggle(n,force=!classes.has(n)){if(force)classes.add(n);else classes.delete(n);return force;}},hidden:false,dataset:{},parentElement:null,children:[],textContent:"",open:false,
  replaceChildren(...nodes){for(const n of this.children)n.parentElement=null;this.children=[];this.append(...nodes);},
  append(...nodes){for(const n of nodes){n.remove?.();this.children.push(n);n.parentElement=this;}},
  insertBefore(n,b){n.remove?.();const i=this.children.indexOf(b);if(i<0)this.children.push(n);else this.children.splice(i,0,n);n.parentElement=this;},
  remove(){if(this.parentElement?.children){const i=this.parentElement.children.indexOf(this);if(i>=0)this.parentElement.children.splice(i,1);}this.parentElement=null;},
  before(n){this.parentElement?.insertBefore(n,this);},setAttribute(){},removeAttribute(){},toggleAttribute(){},addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},
  closest(){return this.parentElement;},
  get firstElementChild(){return this.children[0];},
  get lastElementChild(){return this.children.at(-1);}
 };return el;
};
const document={hidden:true,body:element(),querySelectorAll:()=>[],getElementById(id){if(!elements.has(id)){const n=element();n.parentElement=element();elements.set(id,n);}return elements.get(id);},createElement:element,createElementNS:element,createTextNode:t=>({textContent:t}),addEventListener(event,fn){handlers[event]=fn;}};
const settingsFixture={isOpen:false,register(){}};
const context=vm.createContext({ViewSettings:settingsFixture,tr:x=>x,document,window:{scrollTo(){},addEventListener(event,fn){handlers[event]=fn;}},performance:{now:()=>10000},localStorage:{getItem:k=>persisted.get(k),setItem:(k,v)=>persisted.set(k,v),removeItem:k=>persisted.delete(k)},AppIcons:{set(){},svg:()=>element()},setInterval(){return 1;},clearInterval(){},setTimeout(){},clearTimeout(){},assert});
vm.runInContext(fs.readFileSync("shared/reading.js","utf8"),context);
vm.runInContext(fs.readFileSync("apps/device/device.js","utf8"),context);
// Identity comes from the current status payload.
for(const [system,expected] of [
 [{model:"Pixel 8",manufacturer:"Google"},"Pixel 8"],
 [{model:"23117RA68G",manufacturer:"Xiaomi"},"23117RA68G"],
 [{model:"  Another phone  "},"Another phone"],
 [{model:"unknown"},"Device"],
 [{model:" "},"Device"],
 [{model:null},"Device"],
 [{},"Device"]
]){
 context.fixtureSystem=system;
 vm.runInContext("render({system:fixtureSystem})",context);
 assert.equal(elements.get("device-model").textContent,expected);
}
assert.ok(!fs.readFileSync("apps/device/index.html","utf8").includes("Pixel 8"));
console.log("PASS: live model identity on different phones and generic fallback");
assert.equal(vm.runInContext("pingEnabled",context),false);
assert.equal(persisted.has("phone-monitor-history-v1"),false);
assert.equal(persisted.get("phone-monitor-theme"),"dark");
vm.runInContext([
 "const now=Date.now();",
 "history.system=Array.from({length:100},(_,i)=>({t:now-i,ram:10,cpu:{}}));",
 "history.ping=Array.from({length:120},(_,i)=>({t:now-i,rttMs:12}));",
 "prune();assert.equal(history.system.length,65);assert.equal(history.ping.length,95);",
 "resetLiveHistory();assert.equal(history.system.length+history.ping.length,0);",
 "history.system.push({t:now,ram:12,cpu:{}});",
].join("\n"),context);
handlers.visibilitychange();
vm.runInContext('assert.equal(history.system.length,0);assert.deepEqual(Object.keys(history),["system","ping"])',context);
assert.equal(persisted.has("phone-monitor-history-v1"),false);
console.log("PASS: volatile history, rolling limits, legacy storage removal, reset and hidden-page cleanup");

// Hold explanations: every currently rendered row has a specific definition.
vm.runInContext(`
const fixture={timestamp:new Date().toISOString(),battery:{percentage:75,temperature:31,voltage:3900,current:-100000,current_average:-120000,charge_counter:3000000,health:"GOOD",plugged:"UNPLUGGED",cycle:200,status:"DISCHARGING"},memory:{total:8000000000,available:2000000000,swapTotal:1000000000,swapFree:500000000},storage:{total:100000000000,used:80000000000,free:19000000000},cpu:{clusters:[{cores:[0,1],currentKHz:1000000,maxKHz:2000000}]},system:{model:"Test",manufacturer:"Vendor",device:"test",sdk:36,build:"build",securityPatch:"2026-01-01",kernel:"kernel",cpuCount:8,architecture:"arm64",bootloaderLocked:"1",verifiedBoot:"green"},network:{transport:"Wi-Fi",interface:"wlan0",ipv4:"192.0.2.1",ipv6:"2001:db8::1",wifi:{ssid:"Test",bssid:"00:11:22:33:44:55",frequency_mhz:2412,rssi:-60,link_speed_mbps:100}},uptime:1234};
render(fixture);
for(const id of ["battery-details","memory-details","storage-details","cpu-details","network-details","system-details","system-platform-details","system-security-details"])for(const row of $(id).children)assert.ok(helpText[row.monitorHelp.key],row.monitorHelp.key);
const avgRow=$("battery-details").children.find(r=>r.monitorHelp.key==="battery-details:Average current");
openHelp(avgRow);assert.equal($("monitor-help").open,true);assert.equal($("help-title").textContent,"Average current");assert.equal($("help-value").textContent,"-120.0 mA");assert.equal($("help-body").children.length,3);$("monitor-help").close();
assert.match(helpText["battery-details:Average current"][0],/Positive means charging, negative means discharging/);
`,context);
assert.equal(vm.runInContext("typeof window.peaMonitorSensors",context),"undefined");
console.log("PASS: Monitor reading explanations and no sensor controller");
elements.clear();document.hidden=true;
const instrumentContext=vm.createContext({ViewSettings:settingsFixture,AppUI:{explain(){},lightDismiss(){}},MutationObserver:class{observe(){}},tr:x=>x,document,window:{scrollTo(){},addEventListener(event,fn){handlers[event]=fn;}},performance:{now:()=>10000},localStorage:{getItem:k=>persisted.get(k),setItem:(k,v)=>persisted.set(k,v),removeItem:k=>persisted.delete(k)},AppIcons:{set(){},svg:()=>element()},setInterval(){return 1;},clearInterval(){},setTimeout(){},clearTimeout(){},assert});
vm.runInContext(fs.readFileSync("shared/reading.js","utf8"),instrumentContext);
vm.runInContext(fs.readFileSync("shared/instrument-geometry.js","utf8"),instrumentContext);
vm.runInContext(fs.readFileSync("apps/tools/altimeter.js","utf8"),instrumentContext);
vm.runInContext(fs.readFileSync("apps/tools/sensor-catalog.js","utf8"),instrumentContext);
instrumentContext.scrollY=0;
const toolsScripts = [...require("./render-view.cjs")("apps/tools/index.html")
 .matchAll(/<script src="\/tools\/([^"]+)" defer><\/script>/g)]
 .map(match=>match[1]);
const firstToolsScript = toolsScripts.indexOf("sensor-types.js");
const lastToolsScript = toolsScripts.indexOf("tools.js");
assert.ok(firstToolsScript >= 0 && lastToolsScript >= firstToolsScript);
for (const name of toolsScripts.slice(firstToolsScript, lastToolsScript+1)) {
 vm.runInContext(fs.readFileSync("apps/tools/"+name,"utf8"),instrumentContext);
}
vm.runInContext(`
const accel={id:1,name:"Accelerometer",type:"android.sensor.accelerometer",mode:0,values:[0,0,9.81],ageMs:100,state:"Reading",accuracy:3};
const event={id:2,name:"Gesture",type:"android.sensor.significant_motion",mode:2,values:null,state:"Waiting"};
const unknown={id:3,name:"Vendor",type:"vendor.sensor.unknown",mode:0,values:[2.12345,null,4],ageMs:6000,state:"Reading"};
assert.equal(sensorValue(accel),"X 0 m/s² · Y 0 m/s² · Z 9.81 m/s²");
assert.equal(sensorValue(event),"Waiting for event");
assert.equal(sensorValue(unknown),"2.12345 · — · 4");
assert.match(sensorAge(unknown),/Stale/);
assert.match(sensorAge({...event,state:"Reading",values:[1],ageMs:2100}),/Last event/);
assert.match(sensorExplanation(unknown).body[2],/No reliable/);
assert.equal(sensorValue({...event,state:"Permission required"}),"Permission required");
document.hidden=false;
window.PeaNative={setMonitorSensors(on,token){window.sensorCall={on,token}},monitorActivityAllowed(){return false},requestMonitorActivity(){},selectMonitorSensor(id,on){window.rawSensorCall={id,on}}};
selectPanel("sensors-section",false);assert.equal(window.sensorCall.on,true);
const firstToken=window.sensorCall.token;
window.peaMonitorSensors(firstToken-1,[accel]);assert.equal(sensorRows.size,0);
window.peaMonitorSensors(firstToken,[accel,event,unknown]);assert.equal(sensorRows.size,3);
const firstRow=sensorRows.get(1).div;
assert.equal(sensorRows.get(1).s.values,null);openSensor(sensorRows.get(1));
window.peaMonitorSensors(firstToken,[{...accel,values:[1,2,3]},event]);assert.equal(sensorRows.size,2);assert.equal(sensorRows.get(1).div,firstRow);
openHelp(firstRow);assert.equal($("help-value").textContent,"X 1 m/s² · Y 2 m/s² · Z 3 m/s²");$("monitor-help").close();
window.peaMonitorBackground();assert.equal(window.sensorCall.on,false);assert.equal(sensorRows.size,0);
window.peaMonitorSensors(firstToken,[accel]);assert.equal(sensorRows.size,0);
window.peaMonitorForeground();assert.equal(window.sensorCall.on,true);
selectPanel("instruments-section",false);assert.equal(window.sensorCall.on,false);
assert.equal($("instruments-section").hidden,false);assert.equal($("sensors-section").hidden,true);
assert.equal(sensorGroup({...accel,primary:false}),"Inertial");assert.equal(sensorGroup(accel),"Inertial");
assert.equal(sensorSummary(accel),"9.81 m/s²");
assert.equal(magnitude({...accel,values:[3,4,0]}),5);
assert.deepEqual(rotationAngles({type:"android.sensor.rotation_vector",values:[0,0,0,1]}).map(v=>Math.abs(v)),[0,0,0]);
assert.ok(Math.abs(rotationAngles({type:"android.sensor.rotation_vector",values:[0,0,Math.SQRT1_2,Math.SQRT1_2]})[0]-270)<1e-6);
`,instrumentContext);
console.log("PASS: metric definitions, signed battery current, live sensor units, event/stale states, vendor fallback, stable rows and lifecycle tokens");

vm.runInContext(`
const instrumentSample=(type,values,extra={})=>({id:1,type:"android.sensor."+type,name:type,state:"Reading",mode:0,ageMs:20,primary:true,accuracy:3,values,...extra});
const g=instrumentSample("gravity",[0,0,9.80665]);
const m=instrumentSample("magnetic_field",[0,40,-20]);
assert.equal(compassMeasurement([g,m]).heading,0);
assert.equal(compassMeasurement([g,m],1).heading,270);
assert.equal(compassMeasurement([g,instrumentSample("magnetic_field",[40,0,0])]).heading,270);
assert.equal(compassMeasurement([instrumentSample("gravity",[0,9.8,0]),m]),null);
assert.equal(compassMeasurement([g,{...m,ageMs:6000}]),null);
const q=instrumentSample("rotation_vector",[0,0,-Math.SQRT1_2,Math.SQRT1_2]);
assert.ok(Math.abs(compassMeasurement([q]).heading-90)<1e-8);
assert.equal(levelMeasurement([0,0,9.8]).tilt,0);
assert.equal(levelMeasurement([0,0,-9.8]).face,"Face down");
assert.ok(Math.abs(levelMeasurement([0,1,1]).tilt-45)<1e-8);
assert.equal(levelMeasurement([0,0,0]),null);
assert.equal(pressureAltitude(1013.25),0);
assert.ok(pressureAltitude(1000)>100&&pressureAltitude(1000)<120);
assert.equal(pressureAltitude(0),null);
assert.equal(magneticDifference([3,4,0],3),2);
assert.equal(magneticDifference([3,4,0],0),5);
assert.equal(magneticDifference([3,4,0],null),null);
assert.equal(direction(359),"N");
assert.equal(direction(90),"E");
`,instrumentContext);
console.log("PASS: magnetic compass and screen rotation, quaternion orientation, level, pressure altitude, and reference field calculations");

vm.runInContext(`
const slopePoints=[];assert.equal(slope(slopePoints,2000,4000,0,10),null);
slope(slopePoints,2000,4000,1000,12);assert.ok(Math.abs(slope(slopePoints,2000,4000,2000,14)-2)<1e-8);
assert.equal(instrumentTraces.size,0);
`,instrumentContext);
console.log("PASS: derived rate estimates and empty instrument traces");

vm.runInContext(`
sampleClockOffset=null;
const stampA=sampleStamp({id:1,state:"Reading",sampleMs:50000,ageMs:20},1000);
const stampB=sampleStamp({id:1,state:"Reading",sampleMs:50000,ageMs:120},1100);
assert.equal(stampA.key,stampB.key);assert.equal(stampA.t,stampB.t);
const stampC=sampleStamp({id:1,state:"Reading",sampleMs:50100,ageMs:20},1100);
assert.equal(stampC.t-stampA.t,100);
assert.notEqual(stampA.key,stampC.key);
assert.equal(sampleStamp({state:"Reading",ageMs:0},1200),null);
assert.equal(sampleStamp({state:"Unavailable",sampleMs:50000,ageMs:0},1200),null);
assert.deepEqual(stableBounds(null,[-10,10],[.01,.02]),[-10,10]);
const expanded=stableBounds(null,[-10,10],[.01,28.2]);
assert.ok(expanded[1]>=28.2);
assert.deepEqual(stableBounds(expanded,[-10,10],[.01]),expanded);
assert.deepEqual(rawBounds({type:"android.sensor.accelerometer",range:1000}),[-20,20]);
`,instrumentContext);
console.log("PASS: native sample timestamps, repeated publication identity, physical scale floors and expand-only scales");

vm.runInContext(`
assert.equal(referenceNumber("72,5"),72.5);
assert.equal(referenceNumber("72.5"),72.5);
for(const value of ["","72,5.1","1e2","0x40","Infinity","72 5"])assert.equal(referenceNumber(value),null);
assert.equal(rotationInclination({type:"android.sensor.rotation_vector",values:[0,0,0,1]}),0);
assert.ok(Math.abs(rotationInclination({type:"android.sensor.rotation_vector",values:[Math.SQRT1_2,0,0,Math.SQRT1_2]})-90)<1e-8);
assert.deepEqual(rawBounds({type:"android.sensor.pressure"}),[-.5,.5]);
assert.deepEqual(rawBounds({type:"android.sensor.rotation_vector"}),[0,90]);
assert.equal(Object.keys(sensorDescriptionsIT).length,Object.keys(sensorTypes).length);
`,instrumentContext);
console.log("PASS: decimal parsing, rotation inclination, pressure scale and full standard-sensor Italian descriptions");

// GPS distance uses only valid, distinct, recent satellite fixes.
vm.runInContext(`
(()=>{
 const f=(lat,lon,t,accuracy=4)=>({state:"Fix",latitude:lat,longitude:lon,sampleMs:t,ageMs:0,accuracy});
 const a=f(0,0,1000),b=f(0,.001,2000);
 assert.ok(Math.abs(distanceBetween(a,b)-111.195)<.01);
 assert.equal(distanceBetween(a,a),0);
 assert.ok(Math.abs(distanceBetween(f(0,179.999,0),f(0,-179.999,1))-222.39)<.02);
 assert.ok(Math.abs(distanceBetween(f(90,0,0),f(-90,180,1))-Math.PI*DISTANCE_RADIUS)<.1);
 assert.ok(Math.abs(distanceBearing(a,b)-Math.PI/2)<1e-8);
 const s=createDistanceSession();
 assert.equal(captureDistanceStart(s,0),false);
 assert.equal(acceptDistanceFix(s,{...a,accuracy:40},0),false);
 assert.equal(acceptDistanceFix(s,{...a,ageMs:4000},0),false);
 assert.equal(acceptDistanceFix(s,{...a,sampleMs:null},0),false);
 assert.ok(acceptDistanceFix(s,a,0));
 assert.equal(captureDistanceStart(s,3001),false);
 assert.ok(captureDistanceStart(s,0));
 assert.equal(s.direct,0);assert.equal(s.travelled,0);
 acceptDistanceFix(s,f(0,.00001,2000),1000);assert.equal(s.travelled,0);
 acceptDistanceFix(s,f(0,.001,3000),2000);
 assert.ok(Math.abs(s.travelled-111.195)<.01);
 acceptDistanceFix(s,f(0,.009,3000),2100);assert.ok(Math.abs(s.direct-111.195)<.01);
 acceptDistanceFix(s,f(0,0,4000),3000);assert.equal(s.direct,0);
 assert.ok(Math.abs(s.travelled-222.39)<.02);
 const total=s.travelled;
 acceptDistanceFix(s,{...a,state:"Stale fix"},4000);
 assert.equal(s.current,null);
 acceptDistanceFix(s,f(0,.01,9000),8000);assert.equal(s.travelled,total);
 acceptDistanceFix(s,f(0,.02,16000),15000);assert.equal(s.travelled,total);
 breakDistance(s);acceptDistanceFix(s,f(0,.03,17000),16000);assert.equal(s.travelled,total);
 acceptDistanceFix(s,f(0,.031,18000),17000);assert.ok(Math.abs(s.travelled-total-111.195)<.01);
})()
`,instrumentContext);
console.log("PASS: GPS distance geodesic approximation, antimeridian, antipodal points, uncertainty gate, duplicate/stale fixes, gaps, pause and return");

vm.runInContext(`
(()=>{
 const p=(latitude,longitude)=>({latitude,longitude,accuracy:4});
 const deg=180/(Math.PI*DISTANCE_RADIUS),s=100*deg;
 const square=[p(0,0),p(0,s),p(s,s),p(s,0)];
 const open=pathMetrics(square,false),closed=pathMetrics(square,true);
 assert.ok(Math.abs(open.total-300)<.001);assert.equal(open.area,null);
 assert.ok(Math.abs(closed.total-400)<.001);
 assert.ok(Math.abs(closed.area-10000)<.01,closed.area);
 assert.ok(Math.abs(pathArea(square.slice().reverse())-10000)<.01);
 assert.equal(pathArea([square[0],square[2],square[1],square[3]]),null);
 assert.equal(pathArea([square[0],square[1],square[1]]),null);
 assert.equal(pathArea([p(0,0),p(0,s),p(0,2*s)]),null);
 assert.equal(pathArea([p(0,0),p(0,2),p(2,2)]),null);
 const shifted=square.map(x=>p(x.latitude,((x.longitude+179.9997+180)%360)-180));
 assert.ok(Math.abs(pathArea(shifted)-10000)<.01);
 const tiny=square.map(x=>p(45+x.latitude/100,9+x.longitude/100));
 assert.ok(Math.abs(pathArea(tiny)-Math.SQRT1_2)<.00001);
 assert.equal(pathPoint({latitude:91,longitude:0,accuracy:4}),null);
 assert.equal(pathPoint({latitude:0,longitude:0,accuracy:-1}),null);
 assert.equal(pathPoint({latitude:0,longitude:0,accuracy:4,id:"saved"}).source,"saved");
})()
`,instrumentContext);
console.log("PASS: waypoint segments, local spherical area, reversed polygon, antimeridian, small area precision and invalid polygon rejection");
