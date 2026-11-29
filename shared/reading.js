"use strict";
const $=id=>document.getElementById(id);
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const present=v=>v!==null&&v!==undefined&&v!=="";
const fmt=(v,n=1,s="")=>finite(v)?v.toFixed(n)+s:null;
const gib=v=>finite(v)?fmt(v/1073741824,2," GiB"):null;
const pct=(a,b)=>finite(a)&&finite(b)&&b>0?100*a/b:null;
const pctText=v=>fmt(v,1,"%");
// Explanations use the scope of each metric, not arbitrary health grades.
const helpText={
 "Battery level":["Percentage of the battery's estimated usable charge that remains.","Indicates how much charge is left before recharging.","0–100%. Low charge means less remaining runtime, not necessarily poor battery health. Around 20% or less is a useful recharge reminder; 100% is not a measure of battery capacity or health."],
 "RAM used":["Estimated occupied physical memory: total minus Android's available-memory estimate.","Shows current memory pressure rather than total app allocations.","High usage alone is normal: Android caches data and reclaims it. Persistently little available RAM, frequent app reloads or slowdowns are more useful warning signs."],
 "Disk used":["Fraction of the internal data filesystem occupied by files.","Shows capacity pressure on the space used by apps and their data.","More free space is useful for updates and temporary files. Above roughly 90% used, investigate large files if updates or writes fail. This is a practical guideline, not a hardware fault threshold."],
 "battery-details:Temperature":["Battery temperature reported by its fuel gauge, in degrees Celsius.","Heat affects charging speed, cell aging and safety.","Room-temperature operation is typical. Sustained temperatures around or above 40 °C deserve attention, especially while charging; limits depend on the device. Stop charging if the phone issues a heat warning. Very cold batteries may also charge slowly."],
 "battery-details:Voltage":["Instantaneous battery terminal voltage in volts (Android reports millivolts).","Shows the electrical potential of the battery, which changes with charge and load.","For many single-cell phone batteries, roughly 3–4.5 V is expected; exact limits depend on chemistry and pack design. Voltage alone cannot diagnose health or state of charge."],
 "battery-details:Current":["Instantaneous net battery current in milliamperes. Android defines positive as charge entering the battery and negative as discharge.","Shows whether the battery is gaining or losing charge and how fast, not the charger's total output.","Near zero means little net flow. Large negative values are expected during demanding work; compare with the same screen brightness, workload and connection at idle. A large persistent idle drain may indicate background activity."],
 "battery-details:Average current":["Net battery current averaged by the device's fuel gauge, in milliamperes. The averaging window depends on its hardware/firmware. Positive means charging, negative means discharging.","Smooths short spikes to reveal sustained battery drain or charging. It is not an average calculated from the Monitor chart.","No universal good or bad current. For illustration, −100 mA drains about 100 mAh per hour if sustained, while −1000 mA drains about 1000 mAh. Compare similar workloads; a sustained large negative current at idle warrants investigation. Charging rate depends on charge level, temperature and charger."],
 "battery-details:Charge remaining":["Estimated charge still stored in the battery, in milliampere-hours (mAh).","Useful for comparing remaining capacity over time.","Normally falls while discharging and rises while charging. A single value is not the full-charge capacity or a reliable health percentage."],
 "battery-details:Health status":["Android's coarse battery-health status from the battery controller.","Flags conditions such as overheating, cold, overvoltage or failure.","Good indicates no reported fault, not a capacity test. Non-good flags deserve attention in context; follow Android's battery warnings."],
 "battery-details:Power source":["Type of power connection reported by Android.","Distinguishes USB, AC, wireless and unplugged operation.","There is no best reading. A connected charger may still be unable to supply enough power for a heavy load."],
 "battery-details:Charge cycles":["Battery-controller cycle count, when provided; a cycle generally represents cumulative equivalent full charge/discharge usage.","Provides context for battery age and wear.","More cycles generally mean more use, but actual capacity, heat exposure and manufacturer ratings matter more than a universal cycle limit."],
 "memory-details:Total RAM":["Physical RAM usable by Android, excluding some hardware-reserved space.","Provides the denominator for memory usage.","More RAM can help multitasking; this value is fixed by the phone, not a fault indicator."],
 "memory-details:Used (estimate)":["Total RAM minus estimated available RAM. Includes memory not currently considered available for new workloads.","Tracks overall memory demand.","Compare similar tasks. High used RAM can be normal; persistent low availability with slowdowns is more informative."],
 "memory-details:Available":["Android/Linux estimate of RAM available for new applications, including reclaimable cache.","A better indicator of memory headroom than completely free RAM.","More headroom helps multitasking. A very low persistent value and repeated app reloads may indicate pressure."],
 "memory-details:Swap total":["Configured swap capacity. Android commonly uses compressed RAM (zRAM), but this reading does not identify its backing store.","Provides extra virtual-memory capacity.","Not inherently good or bad; depends on the system configuration. Zero can be normal."],
 "memory-details:Swap used":["Amount of configured swap currently occupied, not the amount of physical RAM it consumes.","Shows memory that has been moved out of normal pages.","Nonzero swap is normal; heavy sustained swap activity together with slowdowns may indicate memory pressure."],
 "memory-details:Swap used %":["Occupied swap as a percentage of configured swap capacity.","Shows how full swap is.","A high percentage alone does not prove a problem. Look for low RAM availability and slowdowns."],
 "storage-details:Data filesystem capacity":["Total size of the internal data filesystem visible to this app.","Provides context for storage usage; it can differ from advertised device capacity.","Fixed capacity, not a health rating."],
 "storage-details:Used":["Filesystem space occupied by data.","Shows how much storage has been consumed.","High usage reduces headroom; check available space before updates or large writes."],
 "storage-details:Available":["Filesystem space available to ordinary app writes.","Shows storage headroom.","Several GiB of free space can help large updates and temporary files, depending on workload. Very little free space can cause write failures."],
 "storage-details:Reserved":["Filesystem capacity unavailable to ordinary apps and not counted as used.","Accounts for filesystem reservations and allocation differences.","Normally system-managed; not necessarily wasted or recoverable space."],
 "CPU frequency":["Current and maximum reported frequency for a group of CPU cores, in GHz.","Shows the frequency selected by the CPU governor, not CPU utilization.","Low frequencies at idle save power. High frequencies during work are normal. Sustained reduced frequencies under load can reflect thermal or power limits; frequency alone does not prove throttling."],
 "cpu-details:Logical cores":["Number of logical processors reported to the app.","Describes available CPU parallelism.","Fixed hardware/system configuration; more cores do not guarantee faster performance."],
 "cpu-details:Architecture":["Processor instruction-set/ABI reported by Android.","Indicates what native software can run.","Compatibility information, not a performance or health score."],
 "Wi-Fi signal":["Received Wi-Fi signal strength in dBm. Less negative is stronger.","Helps diagnose wireless coverage.","As a rough guide, −50 dBm is strong, −67 dBm is often adequate, and below −80 dBm may be unreliable. Interference, band and access-point quality also matter."],
 "network-details:SSID":["Name broadcast by the connected Wi-Fi network.","Helps identify the network.","No numeric quality range. Android may hide this information without appropriate access."],
 "network-details:BSSID":["MAC identifier of the connected Wi-Fi access point or radio.","Distinguishes access points sharing a network name.","Not a quality score; it can change when roaming."],
 "network-details:Interface":["Name of the network interface used by the active route.","Helps distinguish Wi-Fi, cellular, VPN and other routes.","No good/bad range."],
 "network-details:IPv4":["IPv4 address assigned to the phone's active network interface.","Used to route network traffic.","Not necessarily your public internet address; no good/bad numeric range."],
 "network-details:IPv6":["IPv6 address assigned to the active network interface.","Used for IPv6 routing.","No quality range; absence does not necessarily mean internet access is broken."],
 "network-details:Frequency":["Radio frequency and approximate Wi-Fi band in use.","Identifies the radio band.","2.4 GHz often reaches farther, while 5/6 GHz may offer more capacity. Actual speed and coverage depend on the network."],
 "network-details:Channel":["Wi-Fi radio channel calculated from its center frequency.","Helps identify the channel used by the access point.","No universally best channel: congestion and local regulations matter."],
 "network-details:Wi-Fi link speed":["Negotiated physical Wi-Fi link rate in Mbps.","Shows the radio link's theoretical data rate.","Higher may help throughput, but real download speed is lower and depends on interference, protocol overhead and the internet connection."],
 "Transport":["Android's active network transport.","Identifies the connection used for traffic.","No universally best transport; Wi-Fi, cellular and VPN have different tradeoffs."],
 "Internet latency":["ICMP round-trip time to Cloudflare 1.1.1.1 when probes are enabled.","Shows responsiveness of that particular internet path.","Roughly under 30 ms is responsive; 30–100 ms is often usable; sustained over 150 ms can affect real-time applications. It is not a speed test, and ICMP may be deprioritized."],
 "ping-details:Average RTT":["Arithmetic mean of successful round-trip probe times in the last 15 minutes (up to 95 samples).","Summarizes typical path latency.","Lower is generally better for interactive work. Under about 30 ms is responsive; sustained over 150 ms may cause noticeable delay. Timeouts are not included in this mean."],
 "ping-details:Median (p50)":["Middle successful round-trip time (nearest-rank 50th percentile).","Shows a typical probe less affected by extreme spikes than the mean.","Lower is generally better; a low median with high p95 suggests intermittent delays."],
 "ping-details:p95":["Nearest-rank 95th percentile of successful round-trip times, shown after at least 20 replies.","Exposes unusually slow responses.","Lower and closer to the median is preferable. A large gap suggests latency spikes."],
 "ping-details:Minimum":["Fastest successful round-trip time in the recent window.","Approximates the best observed path latency.","Lower is generally better, but one fast probe does not guarantee consistent service."],
 "ping-details:Maximum":["Slowest successful round-trip time in the recent window.","Reveals the largest observed delay.","Large isolated spikes are possible; repeated high delays matter more."],
 "ping-details:Jitter (mean RTT change)":["Mean absolute change between adjacent successful RTT samples on the same connection, excluding large sampling gaps.","Estimates latency variability, not formal one-way network jitter.","A few milliseconds of change is usually preferable for calls and gaming. Tens of milliseconds of sustained variation can be disruptive."],
 "ping-details:Packet loss":["Percentage of recorded probes that timed out, not an estimate of all application packets.","Shows probe reliability.","0% is preferable. Repeated losses can cause disruptions, but a router may rate-limit ICMP even when normal traffic works."],
 "ping-details:Replies / probes":["Number of successful replies over all recorded reply/timeout probes.","Shows sample size and response reliability.","A high reply ratio is desirable. A small sample is less representative."],
 "ping-details:Above chart scale":["Count of successful RTT samples exceeding the chart's 250 ms display ceiling.","Explains clipped points in the graph.","Repeated values over 250 ms indicate high measured latency; the chart ceiling is a display choice, not a fault threshold."],
 "Connection change":["Observed change in active transport, interface or IP address during this Monitor session.","Helps correlate latency changes with network switching.","Roaming and address changes are normal. Frequent unexpected switching may explain interruptions."],
 "system-details:Manufacturer":["Manufacturer reported by Android firmware.","Identifies the device vendor.","Descriptive, not a quality score."],
 "system-details:Device":["Internal Android device identifier, which may differ from the retail name.","Helps identify firmware and hardware variants.","Descriptive, not a quality score."],
 "system-details:API level":["Android framework API version number.","Indicates software compatibility.","Higher levels provide newer APIs; not a direct measure of security or speed."],
 "system-details:Build":["Firmware build identifier.","Identifies the installed OS build.","Compare with the device vendor's update information; the code itself is not a health score."],
 "system-details:Security patch":["Security patch date reported by Android.","Indicates the declared patch level of the firmware.","More recent supported patches are generally preferable. This date alone does not prove the device is fully secure."],
 "system-details:Kernel":["Linux kernel release used by Android.","Identifies the underlying OS kernel.","Version alone does not establish security or performance because fixes can be backported."],
 "system-details:Uptime":["Elapsed time since boot, including time asleep.","Helps correlate performance or connection changes with a reboot.","Long or short uptime is not inherently good or bad."],
 "system-details:Bootloader":["Firmware-reported bootloader lock state.","Indicates whether normal bootloader restrictions are enabled.","Locked is generally preferable for ordinary security. Unlocked may be intentional for development and weakens some integrity protections."],
 "system-details:Verified Boot":["Firmware-reported Android Verified Boot state.","Indicates the boot-chain verification status.","Green generally means verified with the expected trusted key; orange commonly indicates unlocked. Other states are device-dependent and should be investigated if unexpected."],
 "RAM history":["Recent estimates of used RAM as a percentage of usable RAM.","Shows changes over the last 15 minutes of the current Monitor session.","High usage alone is not a fault; look for sustained pressure and symptoms. Gaps are missing readings."],
 "CPU history":["Recent reported CPU cluster frequencies in GHz, sampled rather than continuously measured.","Shows frequency scaling over the last 15 minutes.","Low idle speeds and high load speeds are normal. Gaps are missing readings, and values above the chart ceiling are clipped."],
 "Ping history":["Recent probe round-trip times, with timeout markers and a 250 ms display ceiling.","Reveals latency spikes and missing replies over the last 15 minutes.","Lower, stable latency with few timeouts is preferable. It measures only the selected destination."],
 "Battery status":["Charging state reported by Android.","Distinguishes charging, full, discharging and not charging.","Depends on power connection, battery level and charging policy. A plugged-in device may intentionally pause charging."],
 "Device model":["Model and platform identifiers supplied by the device firmware.","Identifies the phone and Android version.","Not a health or performance measurement."],
 "Sensor status":["Count of Android-exposed sensor instances.","The list is a passive catalog. Tap a sensor to start its individual measurement.","No required count. Some sensors need permission or report only events. Closing a sensor releases its listener and clears its data."],
 "Live status":["Time of the last successful local system snapshot.","Shows whether system values are being refreshed.","Live indicates a successful update; stale/offline means the displayed system readings may no longer be current."]
};

Object.assign(helpText,{"battery-details:Level":helpText["Battery level"],"memory-details:Used %":helpText["RAM used"],"storage-details:Used %":helpText["Disk used"],"overview-details:Battery status":helpText["Battery status"],"overview-details:Temperature":helpText["battery-details:Temperature"],"overview-details:CPU cores":helpText["cpu-details:Logical cores"],"overview-details:Connection":helpText["Transport"],"overview-details:Uptime":helpText["system-details:Uptime"]});
const readingText=value=>typeof tr==="function"?tr(value):value;
function markHelp(node,key,title,value,extra=null){
 node.monitorHelp={key,title,value,extra};
 node.tabIndex=0;
 node.setAttribute("role","button");node.setAttribute("aria-haspopup","dialog");
 node.setAttribute("aria-label",readingText(title)+"; "+readingText("hold for explanation"));
}
function openHelp(node){
 const info=node?.monitorHelp;if(!info)return;
 const dialog=$("monitor-help");if(dialog.open)return;
 const details=info.extra?.()||{body:helpText[info.key]};
 if(!details.body)return;
 $("help-title").textContent=readingText(info.title);$("help-value").textContent=info.value?.()||"";
 const body=$("help-body");body.replaceChildren();
 for(let i=0;i<details.body.length;i++){
  const p=document.createElement("p"),b=document.createElement("strong");
  b.textContent=readingText(["Definition","Purpose","Interpretation"][i])+": ";p.append(b,document.createTextNode(readingText(details.body[i])));body.append(p);
 }
 if(details.meta){const p=document.createElement("p");p.className="sensor-meta";p.textContent=details.meta;body.append(p);}
 document.body.append(dialog);dialog.showModal();
}
function rows(id,items,configure=null){
 const dl=$(id),valid=items.filter(([,v])=>present(v)),old=new Map([...dl.children].map(n=>[n.dataset.key,n]));
 for(const [i,[k,v]] of valid.entries()){
  let div=old.get(k);old.delete(k);
  if(!div){div=document.createElement("div");div.dataset.key=k;const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=readingText(k);div.append(dt,dd);const key=id==="connection-history"?"Connection change":id+":"+k;if(configure)configure(div,k,dd);else if(helpText[key])markHelp(div,key,k,()=>dd.textContent);}
  if(dl.children[i]!==div)dl.insertBefore(div,dl.children[i]||null);
  const dd=div.lastElementChild,display=["Status","Accuracy","Power source","Health status","Source","Clipping","Field change"].includes(k)?readingText(String(v)):String(v);if(dd.textContent!==display)dd.textContent=display;
 }
 for(const div of old.values())div.remove();
}
const svgNode=(tag,attrs)=>{const el=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};
function textNode(x,y,value,anchor="start"){const el=svgNode("text",{x,y,class:"ping-axis","text-anchor":anchor});el.textContent=value;return el;}
function setupReadingHelp(){
 $("help-close").addEventListener("click",()=>$("monitor-help").close());
 $("monitor-help").addEventListener("close",()=>{if(!$("monitor-help").open){$("help-value").textContent="";$("help-body").replaceChildren();$("help-title").textContent="";}});
 let press=null,timer=0;
 const stop=()=>{clearTimeout(timer);timer=0;press=null;};
 const target=e=>e.target.closest?.("[aria-haspopup=dialog]");
 document.addEventListener("pointerdown",e=>{
  if(!e.isPrimary){stop();return;}
  if(e.button!==0)return;const n=target(e);if(!n?.monitorHelp)return;
  stop();n.monitorHeld=false;press={node:n,id:e.pointerId,x:e.clientX,y:e.clientY};
  timer=setTimeout(()=>{if(press){const n=press.node;stop();if(n.isConnected!==false){n.monitorHeld=true;openHelp(n);}}},500);
 });
 document.addEventListener("pointermove",e=>{if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)stop();});
 for(const type of ["pointerup","pointercancel","scroll"])document.addEventListener(type,stop,true);
 document.addEventListener("contextmenu",e=>{const n=target(e);if(n?.monitorHelp){e.preventDefault();stop();n.monitorHeld=true;openHelp(n);}});
 document.addEventListener("click",e=>{const n=target(e);if(n)n.monitorHeld=false;});
 document.addEventListener("keydown",e=>{const n=target(e);if(n?.monitorHelp&&(["Enter"," ","ContextMenu"].includes(e.key)||(e.shiftKey&&e.key==="F10"))){e.preventDefault();if(n.monitorInspect&&["Enter"," "].includes(e.key)){n.monitorHeld=false;n.monitorInspect();}else openHelp(n);}});
 document.addEventListener("visibilitychange",stop);
 window.addEventListener("pagehide",stop);
}
