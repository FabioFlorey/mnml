"use strict";
const panels=["overview","battery-section","memory-section","storage-section","cpu-section","network-section","system-section"];
const panelNames={overview:"Overview","battery-section":"Battery","memory-section":"Memory","storage-section":"Storage","cpu-section":"CPU","network-section":"Connection","system-section":"System"};
let panel="overview",networkView="info",sensorForeground=true,pingEpoch=0;
const batteryScene=typeof BatteryLiquid!=="undefined"?BatteryLiquid.mount($("battery-graphic")):null;
let fastBattery=null,fastBatteryAt=-Infinity,batteryTimer=0;
let statusTimer=0,pingTimer=0;
function pollBattery(){
 if(panel!=="battery-section"||!sensorForeground||document.hidden||document.querySelector("dialog[open]")||typeof window.PeaNative?.batteryReading!=="function")return;
 try{
  const b=JSON.parse(window.PeaNative.batteryReading());
  if(!b||!finite(b.percentage)){fastBattery=null;fastBatteryAt=-Infinity;batteryScene?.clearCharging();return;}
  fastBattery=b;fastBatteryAt=performance.now();renderBattery(b);
 }catch{fastBattery=null;fastBatteryAt=-Infinity;batteryScene?.clearCharging();}
}
function syncBatteryPoll(){
 clearInterval(batteryTimer);batteryTimer=0;fastBattery=null;fastBatteryAt=-Infinity;
 if(panel==="battery-section"&&sensorForeground&&!document.hidden&&!ViewSettings.isOpen&&typeof window.PeaNative?.batteryReading==="function"){pollBattery();batteryTimer=setInterval(pollBattery,1000);}
}

function selectPanel(id,scroll=true){
 if(!panels.includes(id))id="overview";
 if(panel!==id)resetLiveHistory();
 panel=id;document.body.dataset.panel=id;
 $("device-view-title").textContent=tr(panelNames[id]);
 for(const p of panels)$(p).hidden=p!==id;
 for(const button of document.querySelectorAll(".quicknav [data-panel]")){
  if(button.dataset.panel===id){button.setAttribute("aria-current","page");if(scroll)button.scrollIntoView({block:"nearest",inline:"nearest"});}
  else button.removeAttribute("aria-current");
 }
 if(scroll)window.scrollTo(0,0);
 batteryScene?.sync();syncBatteryPoll();syncPollTimers();refresh();drawActiveHistory();
}
function selectNetwork(id){
 if(!["info","latency"].includes(id))id="info";
 if(panel==="network-section"&&networkView!==id)resetLiveHistory();
 networkView=id;document.body.dataset.network=id;
 for(const b of document.querySelectorAll("#device-network-nav button"))b.setAttribute("aria-pressed",String(b.dataset.network===id));
 for(const n of document.querySelectorAll("[data-network-panel]"))n.hidden=n.dataset.networkPanel!==id;
 window.scrollTo(0,0);drawActiveHistory();
 if(id==="latency"&&pingEnabled)$("ping-state").textContent=tr("Waiting");
 syncPollTimers();
}
window.peaMonitorForeground=()=>{sensorForeground=true;batteryScene?.resume();syncBatteryPoll();syncPollTimers();drawActiveHistory();refresh();};
window.peaMonitorBackground=()=>{sensorForeground=false;batteryScene?.sync();syncBatteryPoll();syncPollTimers();batteryScene?.clearCharging();pingEpoch++;for(const d of document.querySelectorAll("dialog[open]"))d.close();resetLiveHistory();$("state").textContent=tr("Paused");$("state").dataset.live="false";};
function setupMonitorHelp(){
 for(const [id,key,title,value] of [
  ["battery","Battery level","Battery level",()=>$("battery").textContent],
  ["memory","RAM used","RAM used",()=>$("memory").textContent],
  ["storage","Disk used","Disk used",()=>$("storage").textContent],
  ["signal","Wi-Fi signal","Wi-Fi signal",()=>$("rssi").textContent],
  ["transport","Transport","Connection",()=>$("transport").textContent],
  ["ping-live","Internet latency","Internet latency",()=>$("ping-live").textContent],
  ["ping-state","Internet latency","Probe status",()=>$("ping-state").textContent],
  ["ping-target","Internet latency","Probe target",()=>$("ping-target").textContent],
  ["ram-chart","RAM history","RAM history",()=>""],
  ["cpu-chart","CPU history","CPU history",()=>""],
  ["cpu-legend","CPU history","CPU clusters",()=>""],
  ["ping-chart","Ping history","Ping history",()=>""],
  ["battery-result","Battery level","Battery level",()=>$("battery-result").textContent],
  ["battery-graphic","Battery level","Battery level",()=>$("battery-result").textContent],
  ["memory-result","RAM used","RAM used",()=>$("memory-result").textContent],
  ["storage-result","Disk used","Disk used",()=>$("storage-result").textContent],
  ["storage-graphic","Disk used","Storage capacity",()=>$("storage-result").textContent],
  ["battery-status","Battery status","Battery status",()=>$("battery-status").textContent],
  ["device-model","Device model","Device model",()=>$("device-model").textContent],
  ["device-summary","Device model","Platform",()=>$("device-summary").textContent],
  ["state","Live status","Update status",()=>$("state").textContent],

 ]){
  const n=$(id);if(n)markHelp(["battery","memory","storage"].includes(id)?n.parentElement:n,key,title,value);
 }
 setupReadingHelp();
 if(typeof AppUI!=="undefined"){
  AppUI.lightDismiss($("monitor-help"));
  const purpose={overview:"Show the device identity and key readings.","battery-section":"Inspect battery level and charging measurements.","memory-section":"Inspect RAM usage, recent history and swap.","storage-section":"Inspect used, available and reserved filesystem capacity.","cpu-section":"Inspect current CPU cluster frequencies and recent history.","network-section":"Inspect current connection information and live latency.","system-section":"Inspect the device hardware, operating system and security information."};
  for(const a of document.querySelectorAll(".quicknav [data-panel]")){a.onclick=()=>selectPanel(a.dataset.panel);AppUI.explain(a,panelNames[a.dataset.panel],purpose[a.dataset.panel]);}
  for(const b of document.querySelectorAll("#device-network-nav button")){b.onclick=()=>selectNetwork(b.dataset.network);AppUI.explain(b,()=>b.textContent,{info:"Show the current connection and network addresses.",latency:"Measure Internet round-trip time when enabled."}[b.dataset.network]);}
  for(const b of document.querySelectorAll("[data-device-details]")){b.onclick=()=>$(b.dataset.deviceDetails).showModal();AppUI.explain(b,"Details","Inspect the supporting measurements and technical information.");}
  for(const d of document.querySelectorAll(".device-details-dialog")){d.querySelector("[data-device-close]").onclick=()=>d.close();AppUI.lightDismiss(d);}
  AppUI.explain($("ping-toggle"),"Internet latency","Start or pause Internet latency probes. Probes contact the displayed Cloudflare target only while the latency view is active.");
 }
 for(const [id,dest] of [["battery","battery-section"],["memory","memory-section"],["storage","storage-section"]]){
  const n=$(id).parentElement;n.monitorInspect=()=>selectPanel(dest);n.addEventListener("click",()=>{if(!n.monitorHeld&&!$("monitor-help").open)selectPanel(dest);});
 }
 window.peaAppBack=()=>{if(panel==="network-section"&&networkView!=="info"){selectNetwork("info");return true;}if(panel==="overview")return false;selectPanel("overview");return true;};
 selectPanel("overview",false);selectNetwork("info");
}
function bar(id,p){const el=$(id);el.hidden=!finite(p)||p<0||p>100;if(!el.hidden)el.value=p;}
function tile(id,p){const el=$(id);el.textContent=percentValue(p);}
const names={NOT_CHARGING:"Not charging",CHARGING:"Charging",DISCHARGING:"Discharging",FULL:"Full",GOOD:"Good",PLUGGED_USB:"USB",PLUGGED_AC:"AC",PLUGGED_WIRELESS:"Wireless",UNPLUGGED:"Unplugged"};
const translate=x=>present(x)?readingText(names[x]||x):null;
const show=(id,condition)=>{$(id).hidden=!condition;};
const channel=f=>f===2484?14:f>=2412&&f<=2472?(f-2407)/5:f>=5000&&f<5925?(f-5000)/5:f===5935?2:f>=5955&&f<=7115?(f-5950)/5:null;
function percentValue(p){return finite(p)&&p>=0&&p<=100?pctText(p):"—";}
function renderCapacity(b,m,s,bp,mp,sp){
 $("memory-result").textContent=percentValue(mp);
 $("storage-result").textContent=percentValue(sp);
 $("memory-capacity").textContent=finite(mp)&&finite(m?.total)&&finite(m?.available)?gib(m.total-m.available)+" / "+gib(m.total):"";
 $("storage-capacity").textContent=finite(sp)&&finite(s?.total)&&finite(s?.used)?tr("Total")+" "+gib(s.total):"";
 const valid=finite(s?.total)&&s.total>0&&finite(s.used)&&finite(s.free)&&s.used>=0&&s.free>=0&&s.used+s.free<=s.total;
 let x=15;
 for(const [id,value] of [["disk-used",valid?s.used:0],["disk-reserved",valid?s.total-s.used-s.free:0],["disk-available",valid?s.free:0]]){
  const w=valid?290*value/s.total:0;$(id).setAttribute("x",x);$(id).setAttribute("width",w);x+=w;
  $(id+"-text").textContent=valid?gib(value):"—";
 }
 $("storage-missing").toggleAttribute("hidden",valid);$("storage-legend").hidden=!valid;
}
function renderBattery(b){
 const bp=b?.percentage??null;
 tile("battery",bp);bar("battery-bar",bp);$("battery-result").textContent=percentValue(bp);batteryScene?.set(bp,b);
 if(!b){$("battery-status").textContent=tr("Unavailable");rows("battery-details",[["Status","Unavailable"]]);}
 if(b){$("battery-status").textContent=translate(b.status)||tr("Unavailable");rows("battery-details",[["Level",pctText(bp)],["Temperature",fmt(b.temperature,1," °C")],["Voltage",finite(b.voltage)?fmt(b.voltage/1000,3," V"):null],["Current",finite(b.current)?fmt(b.current/1000,1," mA"):null],["Average current",finite(b.current_average)?fmt(b.current_average/1000,1," mA"):null],["Charge remaining",finite(b.charge_counter)?fmt(b.charge_counter/1000,0," mAh"):null],["Health status",translate(b.health)],["Power source",translate(b.plugged)],["Charge cycles",b.cycle]]);}
}
function render(d){
 const b=panel==="battery-section"&&fastBattery&&performance.now()-fastBatteryAt<2500?fastBattery:d.battery,m=d.memory,s=d.storage,sys=d.system||{},net=d.network||{},w=net.wifi;
 const model=typeof sys.model==="string"?sys.model.trim():"";
 $("device-model").textContent=model&&model.toLowerCase()!=="unknown"?model:"Device";
 $("device-summary").textContent=[sys.soc,sys.android?"Android "+sys.android:null].filter(present).join(" / ");
 const bp=b?.percentage??null, used=m&&finite(m.available)?m.total-m.available:null, mp=pct(used,m?.total), sp=pct(s?.used,s?.total);
 tile("memory",mp);bar("memory-bar",mp);tile("storage",sp);bar("storage-bar",sp);renderCapacity(b,m,s,bp,mp,sp);

 renderBattery(b);

 if(!m)rows("memory-details",[["Status","Unavailable"]]);
 if(m){const su=finite(m.swapTotal)&&finite(m.swapFree)?m.swapTotal-m.swapFree:null;rows("memory-details",[["Used %",pctText(mp)],["Total RAM",gib(m.total)],["Used (estimate)",gib(used)],["Available",gib(m.available)],["Swap total",gib(m.swapTotal)],["Swap used",gib(su)],["Swap used %",pctText(pct(su,m.swapTotal))]]);}

 if(!s)rows("storage-details",[["Status","Unavailable"]]);
 if(s){const reserved=s.total-s.used-s.free;rows("storage-details",[["Used %",pctText(sp)],["Data filesystem capacity",gib(s.total)],["Used",gib(s.used)],["Available",gib(s.free)],["Reserved",reserved>0?gib(reserved):null]]);}
 const clusters=d.cpu?.clusters||[];cpuScale=Math.max(1,...clusters.map(c=>Math.ceil(Math.max(c.maxKHz||0,c.currentKHz||0)/1e5)/10));

 $("cpu-clusters").replaceChildren(...clusters.map(c=>{const box=document.createElement("div"),line=document.createElement("div"),a=document.createElement("span"),v=document.createElement("span");box.className="cluster";a.textContent=readingText("Cores")+" "+c.cores.join(",");v.textContent=(fmt(c.currentKHz/1e6,3)||"—")+" / "+(fmt(c.maxKHz/1e6,3," GHz")||"—");line.append(a,v);box.append(line);markHelp(box,"CPU frequency",a.textContent,()=>v.textContent);return box;}));
 if(!clusters.length)$("cpu-clusters").textContent=tr("Unavailable");
 rows("cpu-details",[["Logical cores",sys.cpuCount],["Architecture",sys.architecture]]);
$("transport").textContent=net.transport?tr(net.transport):tr("Unavailable");
 const r=w?.rssi;show("signal",finite(r));
 $("rssi").textContent=finite(r)?r+" dBm":"";
 const f=w?.frequency_mhz;const band=finite(f)?f<3000?"2.4 GHz":f<5925?"5 GHz":"6 GHz":null;
 rows("network-details",[["SSID",w?.ssid],["BSSID",w?.bssid],["Interface",net.interface],["IPv4",net.ipv4],["IPv6",net.ipv6],["Frequency",finite(f)?fmt(f,0," MHz")+" · "+band:null],["Channel",finite(f)?channel(f):null],["Wi-Fi link speed",fmt(w?.link_speed_mbps,0," Mbps")]]);
 const up=finite(d.uptime)?Math.floor(d.uptime/86400)+"d "+Math.floor(d.uptime%86400/3600)+"h "+Math.floor(d.uptime%3600/60)+"m":null;
rows("overview-details",[["Battery status",translate(b?.status)],["Temperature",fmt(b?.temperature,1," °C")],["CPU cores",sys.cpuCount],["Connection",net.transport],["Uptime",up]]);
 const groups=[
  ["system-hardware","system-details",[["Manufacturer",sys.manufacturer],["Device",sys.device]]],
  ["system-platform","system-platform-details",[["API level",sys.sdk],["Build",sys.build],["Kernel",sys.kernel],["Uptime",up]]],
  ["system-security","system-security-details",[["Security patch",sys.securityPatch],["Bootloader",sys.bootloaderLocked==="1"?tr("Locked"):sys.bootloaderLocked==="0"?tr("Unlocked"):null],["Verified Boot",sys.verifiedBoot?.toUpperCase()]]]
 ];
 for(const [section,id,items] of groups){
  rows(id,items,(row,key,dd)=>{const help="system-details:"+key;if(helpText[help])markHelp(row,help,key,()=>dd.textContent);});
  show(section,$(id).children.length>0);
 }
 show("system-empty",groups.every(([,id])=>!$(id).children.length));
}
let running=false,last=null,historyGeneration=0,cpuScale=3.5;
/** Read one complete status or ping sample within its own deadline. */
function readSample(path,timeout,headers={}){
 return AppUI.withDeadline(timeout,null,/** Reject failed status codes before decoding device data. */ async signal=>{
  const response=await fetch(path,{headers,cache:"no-store",signal});
  if(!response.ok)throw Error();
  return response.json();
 });
}
/** Update active monitor data only for the current foreground generation. */
async function refresh(){if(running||document.hidden||!sensorForeground||ViewSettings.isOpen)return;running=true;const generation=historyGeneration;
 try{const d=await readSample("/api/device/status",16000);if(document.hidden||!sensorForeground||generation!==historyGeneration)return;render(d);if(generation===historyGeneration&&!document.hidden)recordSystem(d);last=new Date(d.timestamp);$("state").textContent=readingText("Live")+" "+last.toLocaleTimeString("en-GB");$("state").dataset.live="true";}
 catch{if(document.hidden||!sensorForeground||generation!==historyGeneration)return;drawActiveHistory();if(!fastBattery||performance.now()-fastBatteryAt>=2500)batteryScene?.clearCharging();$("state").textContent=last?readingText("Stale")+" "+last.toLocaleTimeString("en-GB"):tr("Offline");$("state").dataset.live="false";}
 finally{running=false;if(generation!==historyGeneration&&!document.hidden&&sensorForeground)refresh();}}


const HISTORY_KEY="phone-monitor-history-v1",WINDOW=15*60*1000;
// A chart belongs only to its active foreground measurement view.
const emptyHistory=()=>({system:[],ping:[]});
let history=emptyHistory();
let pingRoute=null,pingRouteSegment=0;
// Remove the retired persistent format, never write measurement samples.
try{localStorage.removeItem(HISTORY_KEY);}catch{}
const trim=(items,limit)=>items.filter(x=>finite(x.t)&&x.t>=Date.now()-WINDOW&&x.t<=Date.now()+10000).slice(-limit);
function prune(){
 history.system=trim(history.system,65);history.ping=trim(history.ping,95);
}
function resetLiveHistory(){
 historyGeneration++;pingEpoch++;history=emptyHistory();
 pingRoute=null;pingRouteSegment=0;
 $("ping-live").textContent="—";$("ping-target").textContent="";
 $("ping-state").textContent=tr(pingEnabled?"Waiting":"Paused");
 for(const id of ["ram-chart","cpu-chart","ping-chart","cpu-legend","ping-details"])$(id).replaceChildren();
}
function append(items,item){if(!items.some(x=>x.t===item.t)){items.push(item);items.sort((a,b)=>a.t-b.t);}}
function recordSystem(d){
 if(document.hidden||!sensorForeground)return;
 const t=Date.parse(d.timestamp);
 if(finite(t)&&panel==="memory-section"){
  const m=d.memory;
  append(history.system,{t,ram:m&&finite(m.available)?pct(m.total-m.available,m.total):null});
 }else if(finite(t)&&panel==="cpu-section"){
  const clusters=d.cpu?.clusters||[];
  append(history.system,{t,cpu:Object.fromEntries(clusters.map(c=>[c.cores.join(","),c.currentKHz/1e6]))});
 }
 drawActiveHistory();
}
function chart(id,series,max,unit,losses=[]){
 const el=$(id),nodes=[],rect=el.getBoundingClientRect?.(),width=Math.max(280,Math.round(rect?.width||320)),height=Math.max(80,Math.round(rect?.height||112)),right=width-5,left=56,top=12,bottom=height-28,now=Date.now(),start=now-WINDOW;
 el.setAttribute("viewBox","0 0 "+width+" "+height);
 const X=t=>left+(t-start)/WINDOW*(right-left),Y=v=>bottom-Math.min(max,Math.max(0,v))/max*(bottom-top);
 for(const val of [max,max/2,0]){let y=Y(val);nodes.push(svgNode("line",{x1:left,y1:y,x2:right,y2:y,class:"ping-grid"}),textNode(0,y+3,Number(val.toFixed(2))+unit));}
 for(const [fraction,label] of [[0,"-15m"],[.5,"-7.5m"],[1,"now"]])nodes.push(textNode(left+(right-left)*fraction,height-7,tr(label),fraction===0?"start":fraction===1?"end":"middle"));
 // One path per series for segments and markers. Independent subpaths
 // preserve gaps and the dash restart of the former individual lines.
 const coord=value=>Number(value.toFixed(2));
 let overflow="",loss="";
 series.forEach((s,i)=>{
  let prev=null,lines="",dots="";
  for(const p of s.points){
   if(p.t<start||p.t>now+1000||!finite(p.v)){prev=null;continue;}
   const x=coord(X(p.t)),y=coord(Y(p.v));
   if(prev&&p.t-prev.t<=s.gap&&p.t>=prev.t){
    lines+="M"+coord(X(prev.t))+" "+coord(Y(prev.v))+"L"+x+" "+y;
   }
   // Filled two-arc circle, same radius as the former circle element.
   dots+="M"+coord(x-1.6)+" "+y+"a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z";
   if(p.v>max)overflow+="M"+coord(x-3)+" "+top+"l3 -5 3 5";
   prev=p;
  }
  if(lines)nodes.push(svgNode("path",{d:lines,class:"history-line series-"+i}));
  if(dots)nodes.push(svgNode("path",{d:dots,class:"history-dot series-"+i}));
 });
 if(overflow)nodes.push(svgNode("path",{d:overflow,class:"history-overflow"}));
 for(const p of losses)if(p.t>=start&&p.t<=now){
  loss+="M"+coord(X(p.t)-2)+" "+(bottom+4)+"l4 5m-4 0 4 -5";
 }
 if(loss)nodes.push(svgNode("path",{d:loss,class:"ping-loss"}));
 el.replaceChildren(...nodes);
}
function drawActiveHistory(){
 if(document.hidden||!sensorForeground)return;
 prune();
 if(panel==="memory-section")drawRam();
 else if(panel==="cpu-section")drawCpu();
 else if(panel==="network-section"&&networkView==="latency")drawPing();
}
function drawRam(){
 chart("ram-chart",[{points:history.system.map(p=>({t:p.t,v:p.ram})),gap:35000}],100,"%");
}
function drawCpu(){
 const keys=[...new Set(history.system.flatMap(p=>Object.keys(p.cpu||{})))].sort((a,b)=>Number(a.split(",")[0])-Number(b.split(",")[0]));
 chart("cpu-chart",keys.map(k=>({points:history.system.map(p=>({t:p.t,v:p.cpu?.[k]})),gap:35000})),Math.max(cpuScale,...history.system.flatMap(p=>Object.values(p.cpu||{})).filter(finite))," GHz");
 $("cpu-legend").replaceChildren(...keys.map((k,i)=>{const span=document.createElement("span");span.className="legend series-"+i;span.textContent=tr("Cores")+" "+k;return span;}));
}
// Values are sorted once per statistics calculation, not once per percentile.
function percentile(sortedValues,p){
 return sortedValues.length?sortedValues[Math.max(0,Math.ceil(p*sortedValues.length)-1)]:null;
}
function drawPing(){
 const samples=history.ping,values=samples.filter(x=>finite(x.rttMs)).map(x=>x.rttMs).sort((a,b)=>a-b);
 chart("ping-chart",[{points:samples.map(x=>({t:x.t,v:x.rttMs})),gap:25000}],250," ms",samples.filter(x=>x.state==="timeout"));
 const avg=values.length?values.reduce((a,b)=>a+b,0)/values.length:null,deltas=[];
 for(let i=1;i<samples.length;i++)if(finite(samples[i].rttMs)&&finite(samples[i-1].rttMs)&&samples[i].t-samples[i-1].t<=25000&&samples[i].route===samples[i-1].route)deltas.push(Math.abs(samples[i].rttMs-samples[i-1].rttMs));
 const jitter=deltas.length?deltas.reduce((a,b)=>a+b,0)/deltas.length:null;
 rows("ping-details",[["Average RTT",fmt(avg,1," ms")],["Median (p50)",fmt(percentile(values,.5),1," ms")],["p95",values.length>=20?fmt(percentile(values,.95),1," ms"):null],["Minimum",values.length?fmt(values[0],1," ms"):null],["Maximum",values.length?fmt(values.at(-1),1," ms"):null],["Jitter (mean RTT change)",fmt(jitter,1," ms")],["Packet loss",samples.length?fmt(100*(samples.length-values.length)/samples.length,1,"%"):null],["Replies / probes",samples.length?values.length+" / "+samples.length:null],["Above chart scale",values.some(v=>v>250)?values.filter(v=>v>250).length+" > 250 ms":null]]);
}
let pingEnabled=false,pinging=false;
try{pingEnabled=localStorage.getItem("phone-monitor-ping")==="on";}catch{}
/** Request latency only while enabled, foreground and on the active latency panel. */
async function pingRefresh(){
 if(!pingEnabled||document.hidden||!sensorForeground||ViewSettings.isOpen||panel!=="network-section"||networkView!=="latency"||pinging)return;pinging=true;const generation=historyGeneration,epoch=pingEpoch;const current=()=>pingEnabled&&!document.hidden&&sensorForeground&&!ViewSettings.isOpen&&panel==="network-section"&&networkView==="latency"&&epoch===pingEpoch&&generation===historyGeneration;
 try{
  const d=await readSample("/api/device/ping",6500,{"X-Local-Device":"ping"});
  if(!current())return;
  $("ping-target").textContent=d.target?"Cloudflare · "+d.target:"";
  if(d.state==="error"){$("ping-state").textContent=tr("Probe error");$("ping-live").textContent="—";return;}
  const t=Date.parse(d.timestamp);
  if(finite(t)){
   // Compare the current route only; samples retain a numeric segment,
   // not addresses or a connection-change log.
   const route=JSON.stringify(d.connection||{});
   if(route!==pingRoute){pingRoute=route;pingRouteSegment++;}
   append(history.ping,{t,state:d.state,rttMs:d.rttMs,route:pingRouteSegment});prune();
  }
  $("ping-state").textContent="";$("ping-live").textContent=finite(d.rttMs)?d.rttMs.toFixed(1)+" ms":tr("Timeout");
  drawActiveHistory();
 }catch{if(current()){$("ping-state").textContent=tr("Unable to measure latency");$("ping-live").textContent="—";}}
 finally{pinging=false;if(epoch!==pingEpoch&&pingEnabled)pingRefresh();}
}
AppIcons.set($("ping-toggle"),pingEnabled?"pause":"play",pingEnabled?"Pause ping":"Resume ping");
$("ping-state").textContent=tr(pingEnabled?"Waiting":"Paused");
function togglePing(){
 const next=!pingEnabled;
 try{localStorage.setItem("phone-monitor-ping",next?"on":"paused");}
 catch{$("ping-state").textContent=tr("Unable to save preference.");return;}
 pingEnabled=next;resetLiveHistory();drawActiveHistory();
 AppIcons.set($("ping-toggle"),pingEnabled?"pause":"play",pingEnabled?"Pause ping":"Resume ping");
 $("ping-toggle").setAttribute("aria-pressed",String(pingEnabled));
 $("ping-state").textContent=tr(pingEnabled?"Waiting":"Paused");
 syncPollTimers();
}
$("ping-toggle").setAttribute("aria-pressed",String(pingEnabled));
$("ping-toggle").addEventListener("click",togglePing);
setupMonitorHelp();
if(typeof ResizeObserver!=="undefined"){
 const bounds=new WeakMap();
 const resize=new ResizeObserver(entries=>{
  if(document.hidden||!sensorForeground)return;
  const activeId=panel==="memory-section"?"ram-chart":panel==="cpu-section"?"cpu-chart":
   panel==="network-section"&&networkView==="latency"?"ping-chart":null;
  for(const entry of entries){
   const {width,height}=entry.contentRect,previous=bounds.get(entry.target);
   bounds.set(entry.target,{width,height});
   if(entry.target.id===activeId&&width>0&&height>0&&
      (!previous||previous.width!==width||previous.height!==height)){
    drawActiveHistory();
   }
  }
 });
 for(const id of ["ram-chart","cpu-chart","ping-chart"])resize.observe($(id));
}
function syncPollTimers(){
 const active=sensorForeground&&!document.hidden&&!ViewSettings.isOpen;
 if(active&&!statusTimer)statusTimer=setInterval(refresh,15000);
 else if(!active&&statusTimer){clearInterval(statusTimer);statusTimer=0;}
 const latency=active&&pingEnabled&&panel==="network-section"&&networkView==="latency";
 if(latency&&!pingTimer){pingRefresh();pingTimer=setInterval(pingRefresh,10000);}
 else if(!latency&&pingTimer){clearInterval(pingTimer);pingTimer=0;}
}
drawActiveHistory();refresh();syncPollTimers();
document.addEventListener("visibilitychange",()=>{
 syncBatteryPoll();syncPollTimers();
 if(document.hidden){batteryScene?.clearCharging();resetLiveHistory();$("state").textContent=tr("Paused");$("state").dataset.live="false";return;}
 drawActiveHistory();refresh();
});
window.addEventListener("pagehide",()=>{
 sensorForeground=false;syncBatteryPoll();syncPollTimers();resetLiveHistory();
});
window.addEventListener("pageshow",()=>{
 sensorForeground=true;syncBatteryPoll();syncPollTimers();refresh();
});

ViewSettings.register(()=>({
 title:tr(panelNames[panel])+(panel==="network-section"&&networkView==="latency"?" · "+tr("Internet latency"):""),
 rows:()=>panel==="network-section"&&networkView==="latency"?[
  ViewSettings.group("",[ViewSettings.switchFor("Internet latency",()=>pingEnabled,value=>{if(value!==pingEnabled)togglePing();})])
 ]:[]
}));
window.addEventListener("mnml-view-settings",event=>{if(event.detail)resetLiveHistory();syncBatteryPoll();syncPollTimers();if(!event.detail&&!document.hidden&&sensorForeground)refresh();});
