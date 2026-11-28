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
 "Sensor status":["Number of Android-exposed sensors that have delivered at least one sample since monitoring started, over the number enumerated.","Shows which sensors have reported. Permission-restricted, unavailable and event-only sensors may not have readings yet.","No required ratio. A gesture detector may correctly remain waiting. Continuous samples marked stale are not current. Polling is foreground-only and can consume power."],
 "Live status":["Time of the last successful local system snapshot.","Shows whether system values are being refreshed.","Live indicates a successful update; stale/offline means the displayed system readings may no longer be current."]
};

const sensorTypes={
 accelerometer:["Acceleration","m/s²","X Y Z","Acceleration including gravity, along the phone's three natural axes.","Motion and orientation detection.","Stationary magnitude is about 9.81 m/s²; individual axes depend on orientation. Movement changes the values. A stationary phone does not normally report zero on all three axes."],
 magnetic_field:["Magnetic field","µT","X Y Z","Calibrated magnetic field along three device axes.","Compass and orientation.","Earth's field is roughly 25–65 µT in magnitude away from metal and magnets. Local interference can make readings much larger or distort direction."],
 orientation:["Orientation","°","Azimuth Pitch Roll","Legacy Android orientation angles: azimuth, pitch and roll.","Describes device attitude; modern apps generally use rotation vectors.","Angles depend on position. Azimuth wraps at 360°; there is no preferred direction."],
 gyroscope:["Rotation rate","rad/s","X Y Z","Angular velocity around the three natural device axes.","Measures how fast the phone rotates.","Near zero when still; positive and negative rotation while moving are normal. Persistent offset when still may reflect sensor bias."],
 light:["Ambient light","lx","","Illuminance at the phone's light sensor in lux.","Automatic screen brightness and ambient-light detection.","Near zero in darkness, roughly 100–500 lx indoors, and thousands or more outdoors. Values depend on sensor placement and lighting, not device health."],
 pressure:["Air pressure","hPa","","Ambient atmospheric pressure, in hectopascals.","Altitude changes and weather-related measurements.","Around 1013 hPa is standard sea-level pressure; altitude and weather cause normal variation. A single value is not a weather forecast."],
 temperature:["Temperature","°C","","Legacy device temperature sensor reported by Android.","Reports a device-dependent temperature.","Compare similar conditions; this may not be the battery or room temperature."],
 proximity:["Proximity","cm","","Distance to a nearby object, or a binary near/far reading expressed in centimetres.","Used to turn off the screen near the face during calls.","Many phones report only a near value and the sensor maximum for far; it is not a precision distance meter."],
 gravity:["Gravity","m/s²","X Y Z","Estimated gravity vector relative to the device axes.","Separates orientation from movement.","Magnitude near 9.81 m/s² at rest is typical; individual components vary with tilt."],
 linear_acceleration:["Linear acceleration","m/s²","X Y Z","Estimated acceleration after gravity is removed.","Detects movement independently of phone orientation.","Near zero when motionless; changes with movement. Small residual offsets and noise are normal."],
 rotation_vector:["Rotation vector","","X Y Z W Error","Orientation encoded as quaternion components; the optional last component estimates heading uncertainty in radians.","Combines motion and magnetic data for orientation.","Quaternion components are normally between −1 and 1; when all four are present their squared sum is near one. Heading error is smaller when more certain; −1 means unavailable."],
 relative_humidity:["Humidity","%","","Relative humidity of surrounding air.","Environmental monitoring.","0–100% relative humidity is the ordinary physical range. Humidity depends on the environment, not the phone's health."],
 ambient_temperature:["Ambient temperature","°C","","Temperature of the surrounding air as reported by a dedicated sensor.","Environmental monitoring.","Depends on surroundings and sensor heating. It is not necessarily the battery temperature."],
 magnetic_field_uncalibrated:["Uncalibrated magnetic field","µT","X Y Z Bias-X Bias-Y Bias-Z","Magnetic field before hard-iron bias correction, with estimated biases.","Calibration and magnetic-interference diagnosis.","Compare with the calibrated field. Bias and local magnets can change the values; no universal ideal per axis."],
 game_rotation_vector:["Game rotation vector","","X Y Z W","Orientation quaternion derived without magnetic north correction.","Smooth relative orientation for games.","Components are normally between −1 and 1; the reference heading may drift, which is expected."],
 gyroscope_uncalibrated:["Uncalibrated rotation rate","rad/s","X Y Z Bias-X Bias-Y Bias-Z","Angular velocity without drift compensation, followed by estimated biases.","Shows raw rotation measurements and calibration estimates.","Near stationary bias when still; rotation changes the axes. Some offset is normal."],
 significant_motion:["Significant motion","","","One-shot event indicating movement significant enough to change location.","Power-efficient motion detection.","No live numeric quality range. The last event is retained until another arrives; no event while still is normal."],
 step_detector:["Step detector","","","Event emitted when a step is detected.","Activity tracking.","Each detected step typically reports 1. No event while stationary is normal."],
 step_counter:["Step counter","steps","","Cumulative steps reported since reboot while the sensor is activated.","Counts walking activity.","Normally increases with steps; it is not necessarily today's total. No universal good or bad count."],
 geomagnetic_rotation_vector:["Geomagnetic rotation vector","","X Y Z W Error","Orientation quaternion derived primarily from accelerometer and magnetometer; optional heading error in radians.","Lower-power orientation tracking.","Quaternion components are normally between −1 and 1. Magnetic interference can reduce heading accuracy."],
 heart_rate:["Heart rate","bpm","","Heart rate reported by a dedicated Android sensor.","Fitness or wellness monitoring.","Depends on the person and activity; a phone sensor is not a diagnosis. Unreliable/no-contact readings should not be interpreted."],
 tilt_detector:["Tilt detector","","","Event reporting a significant change in device tilt.","Gesture and orientation awareness.","Event-driven, not a continuous angle or health score."],
 wake_gesture:["Wake gesture","","","One-shot event intended to wake a device.","Gesture-based wake.","Waiting without a gesture is normal; it is not a continuous measurement."],
 glance_gesture:["Glance gesture","","","One-shot event indicating a glance-like gesture.","Context-aware display behavior.","Event-only; no universal numeric quality range."],
 pick_up_gesture:["Pick-up gesture","","","One-shot event indicating the phone was picked up.","Lift-to-wake and context detection.","No event when untouched is normal."],
 wrist_tilt_gesture:["Wrist tilt","","","Event indicating a wrist-tilt gesture.","Wearable display wake.","No continuous angle or good/bad range."],
 device_orientation:["Device orientation","","","Discrete orientation state relative to the phone's natural orientation.","Screen rotation decisions.","Typically 0–3 for the four orientations; a changing state while rotating is normal."],
 pose_6dof:["Six-axis pose","","","Position and orientation estimate with vendor/framework-defined pose components.","Motion tracking in three-dimensional space.","No universal good/bad vector; position depends on the reference frame."],
 stationary_detect:["Stationary detection","","","Event indicating the device has become stationary.","Power-aware context detection.","No event during movement is normal."],
 motion_detect:["Motion detection","","","Event indicating movement.","Power-aware context detection.","No continuous value; waiting while stationary is normal."],
 heart_beat:["Heartbeat","","","Heartbeat event with confidence reported by the sensor.","Beat detection, not a continuous heart-rate reading.","Confidence is sensor-dependent; this is not a medical assessment."],
 low_latency_offbody_detect:["Off-body detection","","","Reports whether a wearable is detected on or off the body.","Wearable context and power management.","State depends on whether the device is worn."],
 accelerometer_uncalibrated:["Uncalibrated acceleration","m/s²","X Y Z Bias-X Bias-Y Bias-Z","Acceleration including gravity before bias correction, followed by estimated biases.","Calibration and motion diagnosis.","At rest, corrected magnitude should be near gravity; raw axes and biases vary with orientation and calibration."],
 hinge_angle:["Hinge angle","°","","Angle of a foldable device's hinge.","Adapts UI to folded and unfolded positions.","Depends on hinge position and supported range; neither folded nor unfolded is inherently bad."],
 head_tracker:["Head tracker","","","Head orientation and angular velocity supplied by a compatible sensor.","Spatial-audio orientation tracking.","Values depend on reference frame and movement; no universal preferred angle."],
 accelerometer_limited_axes:["Limited-axis acceleration","","","Acceleration on supported axes, with axis-support flags.","Motion sensing on devices that lack all three axes.","Only supported axes are meaningful; no universal preferred value."],
 gyroscope_limited_axes:["Limited-axis rotation","","","Angular velocity on supported axes, with axis-support flags.","Rotation sensing on devices that lack all three axes.","Near zero on supported axes when still; flags describe capabilities."],
 accelerometer_limited_axes_uncalibrated:["Limited-axis raw acceleration","","","Uncalibrated acceleration, bias and supported-axis information.","Motion calibration on limited-axis hardware.","Only supported axes are meaningful; no universal preferred value."],
 gyroscope_limited_axes_uncalibrated:["Limited-axis raw rotation","","","Uncalibrated angular velocity, bias and supported-axis information.","Rotation calibration on limited-axis hardware.","Only supported axes are meaningful; no universal preferred value."],
 heading:["Heading","°","Heading Error","Heading and estimated heading accuracy in degrees.","Direction estimation.","Heading wraps around 360°; smaller estimated error is better. Direction itself has no good/bad value."],
 dynamic_sensor_meta:["Dynamic sensor metadata","","","Framework metadata about dynamic sensor availability.","Identifies sensor connections and disconnections.","Not a physical measurement; some devices do not expose event data to ordinary apps."]
};
const sensorType=s=>typeof s.type==="string"&&s.type.startsWith("android.sensor.")?sensorTypes[s.type.slice(15)]:null;
const sensorNumber=v=>finite(v)?Number(v.toPrecision(6)).toString():"—";
function sensorValue(s){
 if(!Array.isArray(s.values))return s.state==="Waiting"?(s.mode===2||s.mode===3?"Waiting for event":"Waiting"):s.state||"Unavailable";
 const type=sensorType(s),unit=type?.[1]||"",labels=type?.[2]?.split(" ")||[];
 return s.values.map((v,i)=>{
  let u=unit;if(labels[i]==="Error"&&s.type!=="android.sensor.heading")u="rad";
  return (labels[i]?labels[i]+" ":"")+sensorNumber(v)+(u?" "+u:"");
 }).join(" · ")||"Event";
}
function sensorAge(s){
 if(!Array.isArray(s.values)||!finite(s.ageMs))return "";
 if(s.mode===0&&s.ageMs>5000)return "Stale · "+Math.floor(s.ageMs/1000)+"s";
 if(s.state!=="Reading")return s.state+" · last sample "+Math.floor(s.ageMs/1000)+"s ago";
 if(s.mode===2||s.mode===3)return "Last event · "+Math.floor(s.ageMs/1000)+"s ago";
 return "";
}
const accuracyNames={[-1]:"No contact",0:"Unreliable",1:"Low",2:"Medium",3:"High"};
function sensorExplanation(s){
 const t=sensorType(s),mode=["Continuous","On change","One-shot","Event-driven"][s.mode]||"Unknown";
 const body=t?t.slice(3):["Android exposes this sensor's values but its manufacturer-specific format is not documented here.","Raw values help inspect whether the sensor reports data. Units and component meanings may be vendor-specific.","No reliable general good/bad range is available. Compare against the manufacturer's documentation rather than interpreting raw values as physical units."];
 const meta=[s.vendor,s.type,mode,finite(s.range)?"Max range: "+sensorNumber(s.range)+(t?.[1]?" "+t[1]:""):"",finite(s.resolution)?"Resolution: "+sensorNumber(s.resolution):"",finite(s.power)?"Nominal sensor power: "+sensorNumber(s.power)+" mA":"",s.wakeUp?"Wake-up sensor":"",accuracyNames[s.accuracy]?"Reported accuracy: "+accuracyNames[s.accuracy]:"",sensorAge(s)].filter(Boolean).join(" · ");
 return {body,meta};
}
function markHelp(node,key,title,value,extra=null){
 node.monitorHelp={key,title,value,extra};
 node.tabIndex=0;
 node.setAttribute("role","button");node.setAttribute("aria-haspopup","dialog");
 node.setAttribute("aria-label",title+"; hold for explanation");
}
function openHelp(node){
 const info=node?.monitorHelp;if(!info)return;
 const dialog=$("monitor-help");if(dialog.open)return;
 const details=info.extra?.()||{body:helpText[info.key]};
 if(!details.body)return;
 $("help-title").textContent=info.title;$("help-value").textContent=info.value?.()||"";
 const body=$("help-body");body.replaceChildren();
 for(let i=0;i<details.body.length;i++){
  const p=document.createElement("p"),b=document.createElement("strong");
  b.textContent=["Definition","Purpose","Interpretation"][i]+": ";p.append(b,document.createTextNode(details.body[i]));body.append(p);
 }
 if(details.meta){const p=document.createElement("p");p.className="sensor-meta";p.textContent=details.meta;body.append(p);}
 dialog.showModal();
}
let sensorEnabled=true,sensorForeground=true,sensorToken=0,sensorActive=false,sensorRows=new Map();
function renderSensors(list){
 const dl=$("sensor-details"),seen=new Set();let reading=0;
 for(const s of list){
  if(!s||!Number.isInteger(s.id)||typeof s.name!=="string"||seen.has(s.id))continue;
  seen.add(s.id);let row=sensorRows.get(s.id);
  if(!row){
   const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd"),value=document.createElement("span"),age=document.createElement("small");
   dd.append(value,age);div.append(dt,dd);row={div,dt,value,age,s};sensorRows.set(s.id,row);
   markHelp(div,"sensor",s.name,()=>sensorValue(row.s),()=>sensorExplanation(row.s));dl.append(div);
  }
  row.s=s;row.dt.textContent=s.name;row.value.textContent=sensorValue(s);row.age.textContent=sensorAge(s);row.age.hidden=!row.age.textContent;
  if(Array.isArray(s.values))reading++;
 }
 for(const [id,row] of sensorRows)if(!seen.has(id)){row.div.remove();sensorRows.delete(id);}
 $("sensor-status").textContent=list.length?reading+" / "+list.length+" received":"No sensors exposed";
 const steps=list.some(s=>s.type==="android.sensor.step_detector"||s.type==="android.sensor.step_counter");
 $("sensor-permission").hidden=!(steps&&window.PeaNative?.requestMonitorActivity&&!window.PeaNative?.monitorActivityAllowed?.());
}
function resetSensors(message){
 sensorRows.clear();$("sensor-details").replaceChildren();$("sensor-status").textContent=message;
}
function syncSensors(force=false){
 const native=window.PeaNative?.setMonitorSensors;
 if(!native){resetSensors("Android sensor access unavailable");$("sensors-toggle").hidden=true;return;}
 const active=sensorEnabled&&sensorForeground&&!document.hidden;
 if(!force&&active===sensorActive)return;
 sensorActive=active;sensorToken++;
 resetSensors(active?"Connecting…":"Paused");
 window.PeaNative.setMonitorSensors(active,sensorToken);
}
window.peaMonitorSensors=(token,list)=>{
 if(!sensorActive||token!==sensorToken||document.hidden||!sensorForeground||!Array.isArray(list))return;
 renderSensors(list);
};
window.peaMonitorForeground=()=>{sensorForeground=true;syncSensors(true);};
window.peaMonitorBackground=()=>{sensorForeground=false;syncSensors(true);};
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
  ["sensor-status","Sensor status","Sensors",()=>$("sensor-status").textContent]
 ]){
  const n=$(id);if(n)markHelp(["battery","memory","storage"].includes(id)?n.parentElement:n,key,title,value);
 }
 $("help-close").addEventListener("click",()=>$("monitor-help").close());
 let press=null,timer=0;
 const stop=()=>{clearTimeout(timer);timer=0;press=null;};
 const target=e=>e.target.closest?.("[aria-haspopup=dialog]");
 document.addEventListener("pointerdown",e=>{
  if(!e.isPrimary){stop();return;}
  if(e.button!==0)return;const n=target(e);if(!n?.monitorHelp)return;
  stop();press={node:n,id:e.pointerId,x:e.clientX,y:e.clientY};
  timer=setTimeout(()=>{if(press){const n=press.node;stop();openHelp(n);}},500);
 });
 document.addEventListener("pointermove",e=>{if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)stop();});
 for(const type of ["pointerup","pointercancel","scroll"])document.addEventListener(type,stop,true);
 document.addEventListener("contextmenu",e=>{const n=target(e);if(n?.monitorHelp){e.preventDefault();stop();openHelp(n);}});
 document.addEventListener("keydown",e=>{const n=target(e);if(n?.monitorHelp&&(["Enter"," ","ContextMenu"].includes(e.key)||(e.shiftKey&&e.key==="F10"))){e.preventDefault();openHelp(n);}});
 $("sensors-toggle").addEventListener("click",()=>{
  sensorEnabled=!sensorEnabled;AppIcons.set($("sensors-toggle"),sensorEnabled?"pause":"play",sensorEnabled?"Pause sensors":"Resume sensors");syncSensors(true);
 });
 $("sensor-permission").addEventListener("click",()=>window.PeaNative?.requestMonitorActivity?.());
 document.addEventListener("visibilitychange",()=>{stop();syncSensors();});
 window.addEventListener("pagehide",()=>{stop();sensorForeground=false;syncSensors(true);});
 window.addEventListener("pageshow",()=>{sensorForeground=true;syncSensors();});
 syncSensors();
}

function rows(id,items){const dl=$(id);dl.replaceChildren(...items.filter(([,v])=>present(v)).map(([k,v])=>{const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=k;dd.textContent=String(v);div.append(dt,dd);markHelp(div,id==="connection-history"?"Connection change":id+":"+k,k,()=>String(v));return div;}));}
function bar(id,p){const el=$(id);el.hidden=!finite(p);if(finite(p))el.value=Math.max(0,Math.min(p,100));}
function tile(id,p){const el=$(id);el.textContent=pctText(p)||"";el.parentElement.hidden=!finite(p);}
const names={NOT_CHARGING:"Not charging",CHARGING:"Charging",DISCHARGING:"Discharging",FULL:"Full",GOOD:"Good",PLUGGED_USB:"USB",PLUGGED_AC:"AC",PLUGGED_WIRELESS:"Wireless",UNPLUGGED:"Unplugged"};
const translate=x=>present(x)?names[x]||x:null;
const show=(id,condition)=>{$(id).hidden=!condition;};
const channel=f=>f===2484?14:f>=2412&&f<=2472?(f-2407)/5:f>=5000&&f<5925?(f-5000)/5:f===5935?2:f>=5955&&f<=7115?(f-5950)/5:null;
function render(d){
 const b=d.battery,m=d.memory,s=d.storage,sys=d.system||{},net=d.network||{},w=net.wifi;
 const model=typeof sys.model==="string"?sys.model.trim():"";
 $("device-model").textContent=model&&model.toLowerCase()!=="unknown"?model:"Phone Monitor";
 $("device-summary").textContent=[sys.soc,sys.android?"Android "+sys.android:null].filter(present).join(" / ");
 const bp=b?.percentage??null, used=m&&finite(m.available)?m.total-m.available:null, mp=pct(used,m?.total), sp=pct(s?.used,s?.total);
 tile("battery",bp);bar("battery-bar",bp);tile("memory",mp);bar("memory-bar",mp);tile("storage",sp);bar("storage-bar",sp);show("overview",[bp,mp,sp].some(finite));
 show("battery-section",!!b);
 if(b){$("battery-status").textContent=translate(b.status)||"";rows("battery-details",[["Temperature",fmt(b.temperature,1," °C")],["Voltage",finite(b.voltage)?fmt(b.voltage/1000,3," V"):null],["Current",finite(b.current)?fmt(b.current/1000,1," mA"):null],["Average current",finite(b.current_average)?fmt(b.current_average/1000,1," mA"):null],["Charge remaining",finite(b.charge_counter)?fmt(b.charge_counter/1000,0," mAh"):null],["Health status",translate(b.health)],["Power source",translate(b.plugged)],["Charge cycles",b.cycle]]);}
 show("memory-section",!!m);
 if(m){const su=finite(m.swapTotal)&&finite(m.swapFree)?m.swapTotal-m.swapFree:null;rows("memory-details",[["Total RAM",gib(m.total)],["Used (estimate)",gib(used)],["Available",gib(m.available)],["Swap total",gib(m.swapTotal)],["Swap used",gib(su)],["Swap used %",pctText(pct(su,m.swapTotal))]]);}
 show("storage-section",!!s);
 if(s){const reserved=s.total-s.used-s.free;rows("storage-details",[["Data filesystem capacity",gib(s.total)],["Used",gib(s.used)],["Available",gib(s.free)],["Reserved",reserved>0?gib(reserved):null]]);}
 const clusters=d.cpu?.clusters||[];
 show("cpu-section",clusters.length>0||present(sys.cpuCount));
 $("cpu-clusters").replaceChildren(...clusters.map(c=>{const box=document.createElement("div"),line=document.createElement("div"),a=document.createElement("span"),v=document.createElement("span");box.className="cluster";a.textContent="Cores "+c.cores.join(",");v.textContent=fmt(c.currentKHz/1e6,3)+" / "+fmt(c.maxKHz/1e6,3," GHz");line.append(a,v);box.append(line);markHelp(box,"CPU frequency",a.textContent,()=>v.textContent);return box;}));
 rows("cpu-details",[["Logical cores",sys.cpuCount],["Architecture",sys.architecture]]);
 show("network-section",true);$("transport").textContent=net.transport||"";
 const r=w?.rssi;show("signal",finite(r));
 if(finite(r))$("rssi").textContent=r+" dBm";
 const f=w?.frequency_mhz;const band=finite(f)?f<3000?"2.4 GHz":f<5925?"5 GHz":"6 GHz":null;
 rows("network-details",[["SSID",w?.ssid],["BSSID",w?.bssid],["Interface",net.interface],["IPv4",net.ipv4],["IPv6",net.ipv6],["Frequency",finite(f)?fmt(f,0," MHz")+" · "+band:null],["Channel",finite(f)?channel(f):null],["Wi-Fi link speed",fmt(w?.link_speed_mbps,0," Mbps")]]);
 const up=finite(d.uptime)?Math.floor(d.uptime/86400)+"d "+Math.floor(d.uptime%86400/3600)+"h "+Math.floor(d.uptime%3600/60)+"m":null;
 show("system-section",true);rows("system-details",[["Manufacturer",sys.manufacturer],["Device",sys.device],["API level",sys.sdk],["Build",sys.build],["Security patch",sys.securityPatch],["Kernel",sys.kernel],["Uptime",up],["Bootloader",sys.bootloaderLocked==="1"?"Locked":sys.bootloaderLocked==="0"?"Unlocked":null],["Verified Boot",sys.verifiedBoot?.toUpperCase()]]);
}
let running=false,last=null,historyGeneration=0;
async function refresh(){if(running||document.hidden)return;running=true;const generation=historyGeneration;
 try{const r=await fetch("/api/monitor/status",{cache:"no-store",signal:AbortSignal.timeout(16000)});if(!r.ok)throw Error();const d=await r.json();render(d);if(generation===historyGeneration&&!document.hidden)recordSystem(d);last=new Date(d.timestamp);$("state").textContent="Live "+last.toLocaleTimeString("en-GB");$("state").dataset.live="true";}
 catch{$("state").textContent=last?"Stale "+last.toLocaleTimeString("en-GB"):"Offline";$("state").dataset.live="false";}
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
const svgNode=(tag,attrs)=>{const el=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};
function textNode(x,y,value,anchor="start"){const el=svgNode("text",{x,y,class:"ping-axis","text-anchor":anchor});el.textContent=value;return el;}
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
 chart("cpu-chart",keys.map(k=>({points:history.system.map(p=>({t:p.t,v:p.cpu?.[k]})),gap:35000})),3.5," GHz");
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
 if(!pingEnabled||document.hidden||pinging)return;pinging=true;const generation=historyGeneration;
 try{
  const r=await fetch("/api/monitor/ping",{headers:{"X-Phone-Monitor":"ping"},cache:"no-store",signal:AbortSignal.timeout(6500)});if(!r.ok)throw Error();const d=await r.json();
  if(!pingEnabled||document.hidden||generation!==historyGeneration)return;
  $("ping-target").textContent=d.target?"Cloudflare · "+d.target:"";
  if(d.state==="error"){$("ping-state").textContent="Probe error";$("ping-live").textContent="";return;}
  const t=Date.parse(d.timestamp);if(finite(t)){append(history.ping,{t,state:d.state,rttMs:d.rttMs,route:JSON.stringify(d.connection||{})});connection(d.connection,t);prune();}
  $("ping-state").textContent="";$("ping-live").textContent=finite(d.rttMs)?d.rttMs.toFixed(1)+" ms":"Timeout";
  drawPing();drawEvents();
 }catch{$("ping-state").textContent="Backend error";$("ping-live").textContent="";}
 finally{pinging=false;}
}
AppIcons.set($("ping-toggle"),pingEnabled?"pause":"play",pingEnabled?"Pause ping":"Resume ping");
if(!pingEnabled)$("ping-state").textContent="Paused";
$("ping-toggle").addEventListener("click",()=>{pingEnabled=!pingEnabled;try{localStorage.setItem("phone-monitor-ping",pingEnabled?"on":"paused");}catch{}AppIcons.set($("ping-toggle"),pingEnabled?"pause":"play",pingEnabled?"Pause ping":"Resume ping");if(pingEnabled)pingRefresh();else $("ping-state").textContent="Paused";});
$("clear-history").addEventListener("click",clearHistory);
setupMonitorHelp();prune();drawSystem();drawPing();drawEvents();refresh();pingRefresh();
setInterval(()=>{if(!document.hidden){prune();drawSystem();drawPing();drawEvents();refresh();}},15000);setInterval(pingRefresh,10000);
document.addEventListener("visibilitychange",()=>{
 if(document.hidden){clearHistory();return;}
 prune();drawSystem();drawPing();drawEvents();refresh();pingRefresh();
});
window.addEventListener("pagehide",clearHistory);
