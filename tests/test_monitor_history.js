"use strict";
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const elements=new Map(),handlers={},persisted=new Map([["phone-monitor-history-v1","old history"],["phone-monitor-theme","dark"]]);
const element=()=>({hidden:false,dataset:{},parentElement:{setAttribute(){}},children:[],textContent:"",replaceChildren(...nodes){this.children=nodes;},append(...nodes){this.children.push(...nodes);},remove(){},setAttribute(){},addEventListener(){},showModal(){this.open=true;},close(){this.open=false;}});
const document={hidden:true,getElementById(id){if(!elements.has(id))elements.set(id,element());return elements.get(id);},createElement:element,createElementNS:element,createTextNode:t=>({textContent:t}),addEventListener(event,fn){handlers[event]=fn;}};
const context=vm.createContext({document,window:{addEventListener(event,fn){handlers[event]=fn;}},localStorage:{getItem:k=>persisted.get(k),setItem:(k,v)=>persisted.set(k,v),removeItem:k=>persisted.delete(k)},AppIcons:{set(){}},setInterval(){},setTimeout(){},clearTimeout(){},assert});
vm.runInContext(fs.readFileSync("apps/monitor/monitor.js","utf8"),context);
// Identity comes from the current status payload.
for(const [system,expected] of [
 [{model:"Pixel 8",manufacturer:"Google"},"Pixel 8"],
 [{model:"23117RA68G",manufacturer:"Xiaomi"},"23117RA68G"],
 [{model:"  Another phone  "},"Another phone"],
 [{model:"unknown"},"Phone Monitor"],
 [{model:" "},"Phone Monitor"],
 [{model:null},"Phone Monitor"],
 [{},"Phone Monitor"]
]){
 context.fixtureSystem=system;
 vm.runInContext("render({system:fixtureSystem})",context);
 assert.equal(elements.get("device-model").textContent,expected);
}
assert.ok(!fs.readFileSync("apps/monitor/index.html","utf8").includes("Pixel 8"));
console.log("PASS: live model identity on different phones and generic fallback");
assert.equal(vm.runInContext("pingEnabled",context),false);
assert.equal(persisted.has("phone-monitor-history-v1"),false);
assert.equal(persisted.get("phone-monitor-theme"),"dark");
vm.runInContext([
 "const now=Date.now();",
 "history.system=Array.from({length:100},(_,i)=>({t:now-i,ram:10,cpu:{}}));",
 "history.ping=Array.from({length:120},(_,i)=>({t:now-i,rttMs:12}));",
 "history.events=[{t:now-WINDOW-1},...Array.from({length:30},(_,i)=>({t:now-i}))];",
 "history.connection={type:'Wi-Fi'};history.connectionTime=now-WINDOW-1;",
 "prune();assert.equal(history.system.length,65);assert.equal(history.ping.length,95);assert.equal(history.events.length,20);assert.equal(history.connection,null);",
 "clearHistory();assert.equal(history.system.length+history.ping.length+history.events.length,0);",
 "history.system.push({t:now,ram:12,cpu:{}});",
].join("\n"),context);
handlers.visibilitychange();
vm.runInContext("assert.equal(history.system.length,0);assert.equal(history.connection,null)",context);
assert.equal(persisted.has("phone-monitor-history-v1"),false);
console.log("PASS: volatile history, retention limits, legacy storage removal, clear and hidden-page cleanup");

// Hold explanations: every currently rendered row has a specific definition.
vm.runInContext(`
const fixture={timestamp:new Date().toISOString(),battery:{percentage:75,temperature:31,voltage:3900,current:-100000,current_average:-120000,charge_counter:3000000,health:"GOOD",plugged:"UNPLUGGED",cycle:200,status:"DISCHARGING"},memory:{total:8000000000,available:2000000000,swapTotal:1000000000,swapFree:500000000},storage:{total:100000000000,used:80000000000,free:19000000000},cpu:{clusters:[{cores:[0,1],currentKHz:1000000,maxKHz:2000000}]},system:{model:"Test",manufacturer:"Vendor",device:"test",sdk:36,build:"build",securityPatch:"2026-01-01",kernel:"kernel",cpuCount:8,architecture:"arm64",bootloaderLocked:"1",verifiedBoot:"green"},network:{transport:"Wi-Fi",interface:"wlan0",ipv4:"192.0.2.1",ipv6:"2001:db8::1",wifi:{ssid:"Test",bssid:"00:11:22:33:44:55",frequency_mhz:2412,rssi:-60,link_speed_mbps:100}},uptime:1234};
render(fixture);
for(const id of ["battery-details","memory-details","storage-details","cpu-details","network-details","system-details"])for(const row of $(id).children)assert.ok(helpText[row.monitorHelp.key],row.monitorHelp.key);
const avgRow=$("battery-details").children.find(r=>r.monitorHelp.key==="battery-details:Average current");
openHelp(avgRow);assert.equal($("monitor-help").open,true);assert.equal($("help-title").textContent,"Average current");assert.equal($("help-value").textContent,"-120.0 mA");assert.equal($("help-body").children.length,3);$("monitor-help").close();
assert.match(helpText["battery-details:Average current"][0],/Positive means charging, negative means discharging/);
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
window.PeaNative={setMonitorSensors(on,token){window.sensorCall={on,token}},monitorActivityAllowed(){return false},requestMonitorActivity(){}};
syncSensors(true);assert.equal(window.sensorCall.on,true);
const firstToken=window.sensorCall.token;
window.peaMonitorSensors(firstToken-1,[accel]);assert.equal(sensorRows.size,0);
window.peaMonitorSensors(firstToken,[accel,event,unknown]);assert.equal(sensorRows.size,3);
const firstRow=sensorRows.get(1).div;
window.peaMonitorSensors(firstToken,[{...accel,values:[1,2,3]},event]);assert.equal(sensorRows.size,2);assert.equal(sensorRows.get(1).div,firstRow);
openHelp(firstRow);assert.equal($("help-value").textContent,"X 1 m/s² · Y 2 m/s² · Z 3 m/s²");$("monitor-help").close();
window.peaMonitorBackground();assert.equal(window.sensorCall.on,false);assert.equal(sensorRows.size,0);
window.peaMonitorSensors(firstToken,[accel]);assert.equal(sensorRows.size,0);
window.peaMonitorForeground();assert.equal(window.sensorCall.on,true);
`,context);
console.log("PASS: metric definitions, signed battery current, live sensor units, event/stale states, vendor fallback, stable rows and lifecycle tokens");
