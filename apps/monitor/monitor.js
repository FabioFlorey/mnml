"use strict";
const panels=["overview","battery-section","memory-section","storage-section","cpu-section","network-section","system-section"];
let panel="overview",sensorForeground=true;
function selectPanel(id,scroll=true){
 if(!panels.includes(id))id="overview";
 panel=id;
 for(const p of panels)$(p).hidden=p!==id;
 for(const a of document.querySelectorAll(".quicknav a")){
  if(a.getAttribute("href")==="#"+id){a.setAttribute("aria-current","page");if(scroll)a.scrollIntoView({block:"nearest",inline:"nearest"});}
  else a.removeAttribute("aria-current");
 }
 if(scroll)window.scrollTo(0,0);
 if(id==="network-section")pingRefresh();
 refresh();
}
window.peaMonitorForeground=()=>{sensorForeground=true;refresh();pingRefresh();};
window.peaMonitorBackground=()=>{sensorForeground=false;if($("monitor-help").open)$("monitor-help").close();clearHistory();};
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
  ["battery-status","Battery status","Battery status",()=>$("battery-status").textContent],
  ["device-model","Device model","Device model",()=>$("device-model").textContent],
  ["device-summary","Device model","Platform",()=>$("device-summary").textContent],
  ["state","Live status","Update status",()=>$("state").textContent],

 ]){
  const n=$(id);if(n)markHelp(["battery","memory","storage"].includes(id)?n.parentElement:n,key,title,value);
 }
 setupReadingHelp();
 for(const a of document.querySelectorAll(".quicknav a"))a.addEventListener("click",e=>{e.preventDefault();selectPanel(a.getAttribute("href").slice(1));});
 for(const [id,dest] of [["battery","battery-section"],["memory","memory-section"],["storage","storage-section"]]){
  const n=$(id).parentElement;n.monitorInspect=()=>selectPanel(dest);n.addEventListener("click",()=>{if(!n.monitorHeld&&!$("monitor-help").open)selectPanel(dest);});
 }
 window.peaAppBack=()=>{if(panel==="overview")return false;selectPanel("overview");return true;};
 selectPanel("overview",false);
}
function bar(id,p){const el=$(id);el.hidden=!finite(p);if(finite(p))el.value=Math.max(0,Math.min(p,100));}
function tile(id,p){const el=$(id);el.textContent=pctText(p)||"";el.parentElement.hidden=!finite(p);}
const names={NOT_CHARGING:"Not charging",CHARGING:"Charging",DISCHARGING:"Discharging",FULL:"Full",GOOD:"Good",PLUGGED_USB:"USB",PLUGGED_AC:"AC",PLUGGED_WIRELESS:"Wireless",UNPLUGGED:"Unplugged"};
const translate=x=>present(x)?readingText(names[x]||x):null;
const show=(id,condition)=>{$(id).hidden=!condition;};
const channel=f=>f===2484?14:f>=2412&&f<=2472?(f-2407)/5:f>=5000&&f<5925?(f-5000)/5:f===5935?2:f>=5955&&f<=7115?(f-5950)/5:null;
function render(d){
 const b=d.battery,m=d.memory,s=d.storage,sys=d.system||{},net=d.network||{},w=net.wifi;
 const model=typeof sys.model==="string"?sys.model.trim():"";
 $("device-model").textContent=model&&model.toLowerCase()!=="unknown"?model:"Device";
 $("device-summary").textContent=[sys.soc,sys.android?"Android "+sys.android:null].filter(present).join(" / ");
 const bp=b?.percentage??null, used=m&&finite(m.available)?m.total-m.available:null, mp=pct(used,m?.total), sp=pct(s?.used,s?.total);
 tile("battery",bp);bar("battery-bar",bp);tile("memory",mp);bar("memory-bar",mp);tile("storage",sp);bar("storage-bar",sp);show("overview-tiles",[bp,mp,sp].some(finite));

 if(!b){$("battery-status").textContent="";rows("battery-details",[["Status","Unavailable"]]);}
 if(b){$("battery-status").textContent=translate(b.status)||"";rows("battery-details",[["Level",pctText(bp)],["Temperature",fmt(b.temperature,1," °C")],["Voltage",finite(b.voltage)?fmt(b.voltage/1000,3," V"):null],["Current",finite(b.current)?fmt(b.current/1000,1," mA"):null],["Average current",finite(b.current_average)?fmt(b.current_average/1000,1," mA"):null],["Charge remaining",finite(b.charge_counter)?fmt(b.charge_counter/1000,0," mAh"):null],["Health status",translate(b.health)],["Power source",translate(b.plugged)],["Charge cycles",b.cycle]]);}

 if(!m)rows("memory-details",[["Status","Unavailable"]]);
 if(m){const su=finite(m.swapTotal)&&finite(m.swapFree)?m.swapTotal-m.swapFree:null;rows("memory-details",[["Used %",pctText(mp)],["Total RAM",gib(m.total)],["Used (estimate)",gib(used)],["Available",gib(m.available)],["Swap total",gib(m.swapTotal)],["Swap used",gib(su)],["Swap used %",pctText(pct(su,m.swapTotal))]]);}

 if(!s)rows("storage-details",[["Status","Unavailable"]]);
 if(s){const reserved=s.total-s.used-s.free;rows("storage-details",[["Used %",pctText(sp)],["Data filesystem capacity",gib(s.total)],["Used",gib(s.used)],["Available",gib(s.free)],["Reserved",reserved>0?gib(reserved):null]]);}
 const clusters=d.cpu?.clusters||[];cpuScale=Math.max(1,...clusters.map(c=>Math.ceil(Math.max(c.maxKHz||0,c.currentKHz||0)/1e5)/10));

 $("cpu-clusters").replaceChildren(...clusters.map(c=>{const box=document.createElement("div"),line=document.createElement("div"),a=document.createElement("span"),v=document.createElement("span");box.className="cluster";a.textContent=readingText("Cores")+" "+c.cores.join(",");v.textContent=fmt(c.currentKHz/1e6,3)+" / "+fmt(c.maxKHz/1e6,3," GHz");line.append(a,v);box.append(line);markHelp(box,"CPU frequency",a.textContent,()=>v.textContent);return box;}));
 rows("cpu-details",[["Logical cores",sys.cpuCount],["Architecture",sys.architecture]]);
$("transport").textContent=net.transport||"";
 const r=w?.rssi;show("signal",finite(r));
 if(finite(r))$("rssi").textContent=r+" dBm";
 const f=w?.frequency_mhz;const band=finite(f)?f<3000?"2.4 GHz":f<5925?"5 GHz":"6 GHz":null;
 rows("network-details",[["SSID",w?.ssid],["BSSID",w?.bssid],["Interface",net.interface],["IPv4",net.ipv4],["IPv6",net.ipv6],["Frequency",finite(f)?fmt(f,0," MHz")+" · "+band:null],["Channel",finite(f)?channel(f):null],["Wi-Fi link speed",fmt(w?.link_speed_mbps,0," Mbps")]]);
 const up=finite(d.uptime)?Math.floor(d.uptime/86400)+"d "+Math.floor(d.uptime%86400/3600)+"h "+Math.floor(d.uptime%3600/60)+"m":null;
rows("overview-details",[["Battery status",translate(b?.status)],["Temperature",fmt(b?.temperature,1," °C")],["CPU cores",sys.cpuCount],["Connection",net.transport],["Uptime",up]]);
 rows("system-details",[["Manufacturer",sys.manufacturer],["Device",sys.device],["API level",sys.sdk],["Build",sys.build],["Security patch",sys.securityPatch],["Kernel",sys.kernel],["Uptime",up],["Bootloader",sys.bootloaderLocked==="1"?"Locked":sys.bootloaderLocked==="0"?"Unlocked":null],["Verified Boot",sys.verifiedBoot?.toUpperCase()]]);
}
let running=false,last=null,historyGeneration=0,cpuScale=3.5;
async function refresh(){if(running||document.hidden||!sensorForeground)return;running=true;const generation=historyGeneration;
 try{const r=await fetch("/api/monitor/status",{cache:"no-store",signal:AbortSignal.timeout(16000)});if(!r.ok)throw Error();const d=await r.json();if(document.hidden||!sensorForeground||generation!==historyGeneration)return;render(d);if(generation===historyGeneration&&!document.hidden)recordSystem(d);last=new Date(d.timestamp);$("state").textContent=readingText("Live")+" "+last.toLocaleTimeString("en-GB");$("state").dataset.live="true";}
 catch{$("state").textContent=last?readingText("Stale")+" "+last.toLocaleTimeString("en-GB"):"Offline";$("state").dataset.live="false";}
 finally{running=false;}}


const HISTORY_KEY="phone-monitor-history-v1",WINDOW=15*60*1000;
const emptyHistory=()=>({system:[],ping:[],events:[],connection:null});
let history=emptyHistory();
// History is intentionally volatile. Remove the previous persistent format.
try{localStorage.removeItem(HISTORY_KEY);}catch{}
const trim=(items,limit)=>items.filter(x=>finite(x.t)&&x.t>=Date.now()-WINDOW&&x.t<=Date.now()+10000).slice(-limit);
function prune(){
 history.system=trim(history.system,65);history.ping=trim(history.ping,95);history.events=trim(history.events,20);
 if(!finite(history.connectionTime)||history.connectionTime<Date.now()-WINDOW){history.connection=null;delete history.connectionTime;}
}
function clearHistory(){
 historyGeneration++;history=emptyHistory();drawSystem();drawPing();drawEvents();
}
function append(items,item){if(!items.some(x=>x.t===item.t)){items.push(item);items.sort((a,b)=>a.t-b.t);}}
function connection(n,t){
 if(!n||!n.transport||n.transport==="Unknown")return;
 const next={type:n.transport,iface:n.interface||"",ip:n.ipv4||n.ipv6||""},old=history.connection;
 if(finite(history.connectionTime)&&t<=history.connectionTime)return;
 history.connectionTime=t;
 if(old&&JSON.stringify(old)!==JSON.stringify(next)){
  history.events.push({t,from:old.type+(old.ip?" "+old.ip:""),to:next.type+(next.ip?" "+next.ip:"")});
 }
 history.connection=next;
}
function recordSystem(d){
 const t=Date.parse(d.timestamp),m=d.memory,clusters=d.cpu?.clusters||[];
 if(finite(t)){
  append(history.system,{t,ram:m&&finite(m.available)?pct(m.total-m.available,m.total):null,cpu:Object.fromEntries(clusters.map(c=>[c.cores.join(","),c.currentKHz/1e6]))});
  connection(d.network,t);prune();
 }
 drawSystem();drawEvents();
}
function chart(id,series,max,unit,losses=[]){
 const el=$(id),nodes=[],right=316,left=48,top=10,bottom=84,now=Date.now(),start=now-WINDOW;
 const X=t=>left+(t-start)/WINDOW*(right-left),Y=v=>bottom-Math.min(max,Math.max(0,v))/max*(bottom-top);
 for(const val of [max,max/2,0]){let y=Y(val);nodes.push(svgNode("line",{x1:left,y1:y,x2:right,y2:y,class:"ping-grid"}),textNode(0,y+3,Number(val.toFixed(2))+unit));}
 for(const [fraction,label] of [[0,"-15m"],[.5,"-7.5m"],[1,"now"]])nodes.push(textNode(left+(right-left)*fraction,105,label,fraction===0?"start":fraction===1?"end":"middle"));
 series.forEach((s,i)=>{
  let prev=null;
  for(const p of s.points){
   if(p.t<start||p.t>now+1000||!finite(p.v)){prev=null;continue;}
   const x=X(p.t),y=Y(p.v);
   if(prev&&p.t-prev.t<=s.gap&&p.t>=prev.t)nodes.push(svgNode("line",{x1:X(prev.t),y1:Y(prev.v),x2:x,y2:y,class:"history-line series-"+i}));
   nodes.push(svgNode("circle",{cx:x,cy:y,r:1.6,class:"history-dot series-"+i}));
   if(p.v>max)nodes.push(svgNode("path",{d:"M"+(x-3)+" 10 l3 -5 l3 5",class:"history-overflow"}));
   prev=p;
  }
 });
 for(const p of losses)if(p.t>=start&&p.t<=now){const x=X(p.t);nodes.push(svgNode("path",{d:"M"+(x-2)+" 88 l4 5 m-4 0 l4 -5",class:"ping-loss"}));}
 el.replaceChildren(...nodes);
}
function drawSystem(){
 prune();chart("ram-chart",[{points:history.system.map(p=>({t:p.t,v:p.ram})),gap:35000}],100,"%");
 const keys=[...new Set(history.system.flatMap(p=>Object.keys(p.cpu||{})))].sort((a,b)=>Number(a.split(",")[0])-Number(b.split(",")[0]));
 chart("cpu-chart",keys.map(k=>({points:history.system.map(p=>({t:p.t,v:p.cpu?.[k]})),gap:35000})),Math.max(cpuScale,...history.system.flatMap(p=>Object.values(p.cpu||{})).filter(finite))," GHz");
 $("cpu-legend").replaceChildren(...keys.map((k,i)=>{const span=document.createElement("span");span.className="legend series-"+i;span.textContent="Cores "+k;return span;}));
}
function drawEvents(){
 prune();show("connection-events",true);
 rows("connection-history",history.events.slice(-8).reverse().map(e=>[new Date(e.t).toLocaleString("en-GB",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit"}),e.from+" → "+e.to]));
}
function percentile(values,p){if(!values.length)return null;const s=[...values].sort((a,b)=>a-b);return s[Math.max(0,Math.ceil(p*s.length)-1)];}
function drawPing(){
 prune();const samples=history.ping,values=samples.filter(x=>finite(x.rttMs)).map(x=>x.rttMs);
 chart("ping-chart",[{points:samples.map(x=>({t:x.t,v:x.rttMs})),gap:25000}],250," ms",samples.filter(x=>x.state==="timeout"));
 const avg=values.length?values.reduce((a,b)=>a+b,0)/values.length:null,deltas=[];
 for(let i=1;i<samples.length;i++)if(finite(samples[i].rttMs)&&finite(samples[i-1].rttMs)&&samples[i].t-samples[i-1].t<=25000&&samples[i].route===samples[i-1].route)deltas.push(Math.abs(samples[i].rttMs-samples[i-1].rttMs));
 const jitter=deltas.length?deltas.reduce((a,b)=>a+b,0)/deltas.length:null;
 rows("ping-details",[["Average RTT",fmt(avg,1," ms")],["Median (p50)",fmt(percentile(values,.5),1," ms")],["p95",values.length>=20?fmt(percentile(values,.95),1," ms"):null],["Minimum",values.length?fmt(Math.min(...values),1," ms"):null],["Maximum",values.length?fmt(Math.max(...values),1," ms"):null],["Jitter (mean RTT change)",fmt(jitter,1," ms")],["Packet loss",samples.length?fmt(100*(samples.length-values.length)/samples.length,1,"%"):null],["Replies / probes",samples.length?values.length+" / "+samples.length:null],["Above chart scale",values.some(v=>v>250)?values.filter(v=>v>250).length+" > 250 ms":null]]);
}
let pingEnabled=false,pinging=false;
try{pingEnabled=localStorage.getItem("phone-monitor-ping")==="on";}catch{}
async function pingRefresh(){
 if(!pingEnabled||document.hidden||!sensorForeground||panel!=="network-section"||pinging)return;pinging=true;const generation=historyGeneration;
 try{
  const r=await fetch("/api/monitor/ping",{headers:{"X-Phone-Monitor":"ping"},cache:"no-store",signal:AbortSignal.timeout(6500)});if(!r.ok)throw Error();const d=await r.json();
  if(!pingEnabled||document.hidden||!sensorForeground||panel!=="network-section"||generation!==historyGeneration)return;
  $("ping-target").textContent=d.target?"Cloudflare · "+d.target:"";
  if(d.state==="error"){$("ping-state").textContent="Probe error";$("ping-live").textContent="";return;}
  const t=Date.parse(d.timestamp);if(finite(t)){append(history.ping,{t,state:d.state,rttMs:d.rttMs,route:JSON.stringify(d.connection||{})});connection(d.connection,t);prune();}
  $("ping-state").textContent="";$("ping-live").textContent=finite(d.rttMs)?d.rttMs.toFixed(1)+" ms":"Timeout";
  drawPing();drawEvents();
 }catch{$("ping-state").textContent="Backend error";$("ping-live").textContent="";}
 finally{pinging=false;}
}
AppIcons.set($("ping-toggle"),pingEnabled?"pause":"play",pingEnabled?"Pause ping":"Resume ping");
if(!pingEnabled)$("ping-state").textContent=tr("Paused");
$("ping-toggle").addEventListener("click",()=>{pingEnabled=!pingEnabled;try{localStorage.setItem("phone-monitor-ping",pingEnabled?"on":"paused");}catch{}AppIcons.set($("ping-toggle"),pingEnabled?"pause":"play",pingEnabled?"Pause ping":"Resume ping");if(pingEnabled)pingRefresh();else $("ping-state").textContent=tr("Paused");});
$("clear-history").addEventListener("click",clearHistory);
setupMonitorHelp();prune();drawSystem();drawPing();drawEvents();refresh();pingRefresh();
setInterval(()=>{if(!document.hidden){prune();drawSystem();drawPing();drawEvents();refresh();}},15000);setInterval(pingRefresh,10000);
document.addEventListener("visibilitychange",()=>{
 if(document.hidden){clearHistory();return;}
 prune();drawSystem();drawPing();drawEvents();refresh();pingRefresh();
});
window.addEventListener("pagehide",clearHistory);
