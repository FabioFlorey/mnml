"use strict";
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
 if(s.mode===1&&s.ageMs>=1000)return "Last update · "+Math.floor(s.ageMs/1000)+"s ago";
 return "";
}
const accuracyNames={[-1]:"No contact",0:"Unreliable",1:"Low",2:"Medium",3:"High"};
function sensorExplanation(s){
 const t=sensorType(s),mode=["Continuous","On change","One-shot","Event-driven"][s.mode]||"Unknown";
 const body=t?t.slice(3):["Android exposes this sensor's values but its manufacturer-specific format is not documented here.","Raw values help inspect whether the sensor reports data. Units and component meanings may be vendor-specific.","No reliable general good/bad range is available. Compare against the manufacturer's documentation rather than interpreting raw values as physical units."];
 const meta=[s.vendor,s.type,mode,finite(s.range)?"Max range: "+sensorNumber(s.range)+(t?.[1]?" "+t[1]:""):"",finite(s.resolution)?"Resolution: "+sensorNumber(s.resolution):"",finite(s.power)?"Nominal sensor power: "+sensorNumber(s.power)+" mA":"",s.wakeUp?"Wake-up sensor":"",accuracyNames[s.accuracy]?"Reported accuracy: "+accuracyNames[s.accuracy]:"",sensorAge(s)].filter(Boolean).join(" · ");
 return {body,meta};
}
const panels=["instruments-section","sensors-section"];
let panel="instruments-section";
function selectPanel(id,scroll=true){
 if(!panels.includes(id))id="instruments-section";
 if(panel==="instruments-section"&&id!==panel)closeTool();
 if(panel!==id&&$("sensor-inspector").open){$("sensor-inspector").close();resumeSensor=null;}
 panel=id;
 for(const p of panels)$(p).hidden=p!==id;
 for(const a of document.querySelectorAll(".quicknav a")){
  if(a.getAttribute("href")==="#"+id){a.setAttribute("aria-current","page");if(scroll)a.scrollIntoView({block:"nearest",inline:"nearest"});}
  else a.removeAttribute("aria-current");
 }
 if(scroll)window.scrollTo(0,0);
 syncSensors();
}
const sensorGroups=["Motion","Orientation","Environment","Activity","Advanced"];
const groupTypes={
 Motion:["accelerometer","gyroscope","gravity","linear_acceleration"],
 Orientation:["magnetic_field","rotation_vector","game_rotation_vector","geomagnetic_rotation_vector","orientation","heading","device_orientation"],
 Environment:["light","pressure","proximity","relative_humidity","ambient_temperature","temperature","hinge_angle"],
 Activity:["step_detector","step_counter","significant_motion","tilt_detector","motion_detect","stationary_detect","heart_rate","heart_beat","pick_up_gesture","wake_gesture","glance_gesture","wrist_tilt_gesture","low_latency_offbody_detect"]
};
const sensorKey=s=>s.type?.startsWith("android.sensor.")?s.type.slice(15):"";
const vectors=new Set(["accelerometer","gyroscope","magnetic_field","gravity","linear_acceleration","accelerometer_uncalibrated","gyroscope_uncalibrated","magnetic_field_uncalibrated"]);
const rotations=new Set(["rotation_vector","game_rotation_vector","geomagnetic_rotation_vector"]);
const shortNames={accelerometer:"Accelerometer",gyroscope:"Gyroscope",magnetic_field:"Magnetometer",gravity:"Gravity",linear_acceleration:"Linear acceleration",light:"Light",pressure:"Pressure",proximity:"Proximity",rotation_vector:"Rotation",game_rotation_vector:"Game rotation",geomagnetic_rotation_vector:"Geomagnetic rotation",step_counter:"Steps",step_detector:"Step detector"};
function sensorGroup(s){if(s.primary===false)return "Advanced";return sensorGroups.find(g=>groupTypes[g]?.includes(sensorKey(s)))||"Advanced";}
function sensorName(s){const label=shortNames[sensorKey(s)]||sensorType(s)?.[0];return label?readingText(label):s.name;}
function rounded(v,d=2){return finite(v)?Number(v.toFixed(d)).toString():"—";}
function magnitude(s){return vectors.has(sensorKey(s))&&s.values?.length>=3&&s.values.slice(0,3).every(finite)?Math.hypot(...s.values.slice(0,3)):null;}
function rotationAngles(s){
 if(!rotations.has(sensorKey(s))||!s.values||s.values.length<3||!s.values.slice(0,3).every(finite))return null;
 let [x,y,z,w]=s.values;if(s.values.length>=4&&!finite(w))return null;if(!finite(w))w=Math.sqrt(Math.max(0,1-x*x-y*y-z*z));
 const norm=Math.hypot(x,y,z,w);if(!norm)return null;[x,y,z,w]=[x,y,z,w].map(v=>v/norm);
 const deg=180/Math.PI;
 return [((Math.atan2(2*(x*y-z*w),1-2*(x*x+z*z))*deg)+360)%360,Math.asin(Math.max(-1,Math.min(1,-2*(y*z+x*w))))*deg,Math.atan2(-2*(x*z-y*w),1-2*(x*x+y*y))*deg];
}
function sensorSummary(s){
 if(!s.values?.length)return sensorValue(s);
 const key=sensorKey(s),mag=magnitude(s),unit=sensorType(s)?.[1]||"",v=s.values[0];
 if(s.mode===2||s.mode===3)return "Event"+(finite(s.samples)?" · "+s.samples:"");
 if(finite(mag))return rounded(mag)+" "+unit;
 if(key==="proximity"&&finite(v)&&finite(s.range))return (v===0?"Near · ":v>=s.range?"Far · ":"")+rounded(v)+" cm";
 const angles=rotationAngles(s);
 if(angles)return (key==="game_rotation_vector"?"Yaw ":"Az ")+rounded(angles[0],0)+"° · P "+rounded(angles[1],0)+"° · R "+rounded(angles[2],0)+"°";
 if(key==="device_orientation"&&Number.isInteger(v)&&v>=0&&v<=3)return ["0°","90°","180°","270°"][v];
 if(!sensorType(s)&&s.values.length>2)return s.values.slice(0,2).map(sensorNumber).join(" · ")+" · …";
 return s.values.length===1?sensorNumber(v)+(unit?" "+unit:""):sensorValue(s);
}
function sensorComponents(s){
 if(!s.values?.length)return [];
 const t=sensorType(s),labels=t?.[2]?.split(" ")||[],unit=t?.[1]||"";
 const rows=s.values.map((v,i)=>[labels[i]||"Value "+(i+1),sensorNumber(v)+(labels[i]==="Error"&&sensorKey(s)!=="heading"?" rad":unit?" "+unit:"")]);
 const mag=magnitude(s);if(finite(mag))rows.unshift(["Magnitude",rounded(mag,3)+" "+unit]);
 const angles=rotationAngles(s);if(angles)rows.unshift(...angles.map((v,i)=>[["Azimuth / relative yaw","Pitch","Roll"][i],rounded(v,1)+"°"]));
 return rows;
}
let sensorEnabled=true,sensorForeground=true,sensorToken=0,sensorActive=false,sensorRows=new Map(),groupNodes=new Map(),selectedSensor=null,scopeSamples=[],scopeLast=null,resumeSensor=null;
function groupNode(group){
 let g=groupNodes.get(group);if(g)return g;
 const details=document.createElement("details"),summary=document.createElement("summary"),title=document.createElement("span"),count=document.createElement("small"),list=document.createElement("dl");
 details.className="sensor-group";details.open=group!=="Advanced";title.textContent=readingText(group);summary.append(title,count);details.append(summary,list);
 $("sensor-details").append(details);g={details,list,count};groupNodes.set(group,g);return g;
}
const sensorIdentity=s=>JSON.stringify([s.id,s.type,s.name,s.vendor,s.wakeUp]);
const sensorMetaHelp={
 Type:["Android sensor type identifier, which identifies the measurement contract rather than a specific chip.","Distinguishes framework-standard types from manufacturer-specific types.","Vendor identifiers have no standardized numerical interpretation."],
 Mode:["How Android delivers measurements: continuous, on change, one-shot or special event.","Determines whether a reading should update continuously or only when something changes.","A long gap is normal for an unchanged or event-driven sensor, but may be stale for continuous sensors."],
 Accuracy:["Android's reported calibration/reliability category. Not every sensor supplies meaningful accuracy flags.","Helps interpret whether calibrated measurements are trustworthy.","High is generally preferable; lower accuracy can be normal during calibration or magnetic interference. It is not a guaranteed numerical error bound."],
 Range:["Maximum range reported by the sensor driver, expressed in the sensor's measurement units where known.","Indicates the documented measurement limit, not the current reading.","Larger range is not inherently better; readings near a limit may saturate. Vendor formats may not use physical units."],
 Resolution:["Smallest reported increment in the sensor's measurement units where known.","Describes quantization of reported values.","A smaller increment gives finer nominal resolution, but does not guarantee accuracy."],
 "Nominal power":["Current consumption declared by Android's sensor metadata, in milliamperes.","Estimates sensor cost when active.","Lower is generally preferable for equivalent measurements. This is not measured total phone current; shared hardware and sampling rates affect actual consumption."],
 Samples:["Number of sensor callbacks received during this monitoring session.","Distinguishes real incoming measurements or events from repeated display updates.","Continuous sensors normally accumulate samples; event-driven or unchanged sensors may correctly remain at zero or a fixed count."],
 Magnitude:["Euclidean length of the first three vector components: √(X² + Y² + Z²).","Provides an orientation-independent size of the measured vector.","Interpret against the specific sensor: gravity is near 9.81 m/s² at rest, while angular velocity and linear acceleration are near zero."],
 "Azimuth / relative yaw":["Horizontal orientation angle derived from the Android rotation quaternion. The reference is magnetic north for magnetic rotation vectors and arbitrary for game rotation.","Summarizes rotation around the vertical reference axis.","Angles wrap at 360°. Game rotation can drift; magnetic references may be affected by nearby metal."],
 Pitch:["Tilt around the device's X axis in Android's orientation convention, derived from the rotation vector.","Describes forward/backward tilt.","No preferred value; Euler angles become ambiguous near extreme tilt."],
 Roll:["Tilt around the device's Y axis in Android's orientation convention, derived from the rotation vector.","Describes side-to-side tilt.","No preferred value; Euler angles become ambiguous near extreme tilt."]
};
function inspectorRows(id,items,s){
 rows(id,items,(div,k,dd)=>markHelp(div,"sensor",k,()=>dd.textContent,()=>{
  const current=sensorRows.get(selectedSensor)?.s||s,details=sensorExplanation(current);
  if(sensorMetaHelp[k])return {body:sensorMetaHelp[k]};
  if(["X","Y","Z"].includes(k)&&vectors.has(sensorKey(current)))return {body:["The "+k+" component along the phone's natural device coordinate axis.",details.body[1],details.body[2]]};
  if(k.startsWith("Bias-"))return {body:["Estimated calibration bias on the "+k.slice(5)+" axis, reported alongside the uncalibrated measurement.","Helps compare corrected and uncorrected sensor measurements.","Bias depends on hardware and environment; no universal ideal per-axis value."]};
  return details;
 }));
}
function graphComponents(s){
 if(!sensorType(s)||s.mode>1||["step_counter","device_orientation","proximity","low_latency_offbody_detect"].includes(sensorKey(s)))return [];
 const n=vectors.has(sensorKey(s))?3:rotations.has(sensorKey(s))?Math.min(4,s.values?.length||0):s.values?.length===1?1:0;
 const labels=sensorType(s)[2].split(" ");
 return Array.from({length:n},(_,i)=>({label:labels[i]||sensorName(s),value:s.values?.[i]}));
}
function updateScope(s,record){
 const series=graphComponents(s),now=performance.now(),pointTime=now-Math.max(0,s.ageMs||0);
 $("sensor-scope").hidden=!series.length;
 if(!series.length)return;
 if(record&&s.state==="Reading"&&finite(s.ageMs)&&s.ageMs<5000&&series.some(x=>finite(x.value))&&scopeLast!==(s.samples??pointTime)){
  scopeLast=s.samples??pointTime;scopeSamples.push({t:pointTime,v:series.map(x=>x.value)});scopeSamples=scopeSamples.filter(p=>p.t>=now-20000).slice(-80);
 }
 const points=scopeSamples.filter(p=>p.t>=now-20000);
 const values=points.flatMap(p=>p.v.filter(finite));
 let low=values.length?Math.min(...values):0,high=values.length?Math.max(...values):1;
 if(vectors.has(sensorKey(s))||rotations.has(sensorKey(s))){low=Math.min(low,0);high=Math.max(high,0);}
 const padding=Math.max((high-low)*.08,Math.abs(high)*.005,.001);
 low-=padding;high+=padding;
 const X=t=>48+(t-(now-20000))/20000*268,Y=v=>116-(v-low)/(high-low)*104;
 const nodes=[];
 for(const v of [high,(low+high)/2,low]){const y=Y(v);nodes.push(svgNode("line",{x1:48,y1:y,x2:316,y2:y,class:"ping-grid"}),textNode(0,y+3,Number(v.toPrecision(3))));}
 for(const [x,label,anchor] of [[48,"-20s","start"],[182,"-10s","middle"],[316,"now","end"]])nodes.push(textNode(x,138,label,anchor));
 series.forEach((c,i)=>{
  let prev=null;for(const p of points){if(!finite(p.v[i])){prev=null;continue;}const x=X(p.t),y=Y(p.v[i]);if(prev&&p.t-prev.t<1500)nodes.push(svgNode("line",{x1:X(prev.t),y1:Y(prev.v[i]),x2:x,y2:y,class:"history-line series-"+i}));nodes.push(svgNode("circle",{cx:x,cy:y,r:1.6,class:"history-dot series-"+i}));prev=p;}
 });
 $("sensor-chart").replaceChildren(...nodes);
 $("sensor-scale").textContent=sensorType(s)?.[1]||"";
 const legend=$("sensor-legend"),sig=series.map(x=>x.label).join("|");
 if(legend.dataset.sig!==sig){legend.dataset.sig=sig;legend.replaceChildren(...series.map((c,i)=>{const span=document.createElement("span");span.className="legend series-"+i;span.textContent=readingText(c.label);return span;}));}
}
function updateInspector(s,record=true){
 $("sensor-title").textContent=sensorName(s);$("sensor-headline").textContent=sensorSummary(s);
 $("sensor-device").textContent=[s.name,s.vendor,!sensorEnabled?"Paused":sensorAge(s)].filter(Boolean).join(" · ");
 inspectorRows("sensor-components",sensorComponents(s),s);
 inspectorRows("sensor-specs",[["Type",s.type],["Mode",["Continuous","On change","One-shot","Event-driven"][s.mode]],["Accuracy",accuracyNames[s.accuracy]],["Range",finite(s.range)?sensorNumber(s.range)+(sensorType(s)?.[1]?" "+sensorType(s)[1]:""):null],["Resolution",finite(s.resolution)?sensorNumber(s.resolution):null],["Nominal power",finite(s.power)?rounded(s.power,3)+" mA":null],["Samples",s.samples]],s);
 updateScope(s,record&&sensorActive);
}
function openSensor(row,request=true){
 selectedSensor=row.s.id;scopeSamples=[];scopeLast=null;
 const p=$("sensor-description");p.textContent=sensorExplanation(row.s).body.map(readingText).join(" ");
 const dialog=$("sensor-inspector");document.body.append(dialog);sensorEnabled=true;
 AppIcons.set($("sensor-freeze"),"pause","Pause sensor");updateInspector(row.s,false);dialog.showModal();
 const needsSteps=["step_counter","step_detector"].includes(sensorKey(row.s))&&!window.PeaNative?.monitorActivityAllowed?.();
 $("sensor-inspector-permission").hidden=!needsSteps;
 window.PeaNative?.selectMonitorSensor?.(selectedSensor,true);
 if(needsSteps&&request)window.PeaNative?.requestMonitorActivity?.();
}
function renderSensors(list){
 const seen=new Set(),counts=new Map();let received=0;
 for(const group of sensorGroups)groupNode(group);
 for(let s of list){
  if(!s||!Number.isInteger(s.id)||typeof s.name!=="string"||seen.has(s.id))continue;
  seen.add(s.id);const group=sensorGroup(s);counts.set(group,(counts.get(group)||0)+1);
  let row=sensorRows.get(s.id);
  if(!row){
   const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd"),value=document.createElement("span"),age=document.createElement("small");
   dd.append(value,age);div.append(dt,dd);row={div,dt,value,age,s};sensorRows.set(s.id,row);
   markHelp(div,"sensor",sensorName(s),()=>selectedSensor===row.s.id&&$("sensor-inspector").open?sensorValue(row.s):"",()=>sensorExplanation(row.s));
   div.monitorInspect=()=>openSensor(row);groupNode(group).list.append(div);
   div.addEventListener("click",()=>{if(!div.monitorHeld&&!$("monitor-help").open&&!$("sensor-inspector").open)openSensor(row);});
  }
  if(selectedSensor!==s.id||!$("sensor-inspector").open)s={...s,values:null,ageMs:null,samples:0,state:"Open to measure"};
  row.s=s;row.dt.textContent=s.primary===false||group==="Advanced"?s.name:sensorName(s);row.value.textContent=selectedSensor===s.id&&$("sensor-inspector").open?sensorSummary(s):sensorType(s)?.[1]||["Continuous","On change","One-shot","Event"][s.mode]||"Open";const xyz=vectors.has(sensorKey(s))&&s.values?.length>=3?"X "+rounded(s.values[0])+" · Y "+rounded(s.values[1])+" · Z "+rounded(s.values[2]):"";
  row.age.textContent=selectedSensor===s.id&&$("sensor-inspector").open?[xyz,sensorAge(s)].filter(Boolean).join(" · "):"";row.age.hidden=!row.age.textContent;
  if(Array.isArray(s.values))received++;
  if(selectedSensor===s.id&&$("sensor-inspector").open&&sensorEnabled)updateInspector(s);
 }
 for(const [id,row] of sensorRows)if(!seen.has(id)){row.div.remove();sensorRows.delete(id);if(selectedSensor===id&&$("sensor-inspector").open)$("sensor-inspector").close();}
 for(const group of sensorGroups){const g=groupNodes.get(group);if(g){g.details.hidden=!counts.has(group);g.count.textContent=String(counts.get(group)||0);}}
  $("sensor-status").textContent=list.length?list.length+" "+readingText("available · tap to measure"):readingText("No sensors exposed");
 if(resumeSensor){const row=[...sensorRows.values()].find(r=>sensorIdentity(r.s)===resumeSensor);resumeSensor=null;if(row)openSensor(row,false);}
 const steps=list.some(s=>["step_detector","step_counter"].includes(sensorKey(s)));
 $("sensor-permission").hidden=!(steps&&window.PeaNative?.requestMonitorActivity&&!window.PeaNative?.monitorActivityAllowed?.());
}
function resetSensors(message){
 if($("monitor-help").open&&(!sensorForeground||document.hidden))$("monitor-help").close();
 sensorRows.clear();groupNodes.clear();scopeSamples=[];scopeLast=null;selectedSensor=null;
 $("sensor-chart").replaceChildren();$("sensor-components").replaceChildren();$("sensor-specs").replaceChildren();$("sensor-headline").textContent="";$("sensor-device").textContent="";
 if($("sensor-inspector").open)$("sensor-inspector").close();
 $("sensor-details").replaceChildren();$("sensor-status").textContent=readingText(message);
}
function syncSensors(force=false){
 const native=window.PeaNative?.setMonitorSensors;
 if(!native){resetSensors("Android sensor access unavailable");return;}
 const active=sensorForeground&&!document.hidden&&panel==="sensors-section";
 if(active===sensorActive&&(!force||!active))return;
 sensorActive=active;sensorToken++;
 if(!active&&panel==="sensors-section"&&$("sensor-inspector").open&&selectedSensor!==null&&sensorRows.has(selectedSensor))resumeSensor=sensorIdentity(sensorRows.get(selectedSensor).s);
 else if(panel!=="sensors-section")resumeSensor=null;
 if(active&&$("sensor-inspector").open&&selectedSensor!==null&&sensorRows.has(selectedSensor))resumeSensor=sensorIdentity(sensorRows.get(selectedSensor).s);
 resetSensors(active?"Connecting…":"Stopped");
 window.PeaNative.setMonitorSensors(active,sensorToken);
}
window.peaMonitorSensors=(token,list)=>{
 if(!sensorActive||token!==sensorToken||document.hidden||!sensorForeground||!Array.isArray(list))return;
 renderSensors(list);
};
window.peaMonitorForeground=()=>{sensorForeground=true;syncSensors(true);if(tool&&toolWanted&&hasToolPermission(tool))startTool(false);};
window.peaMonitorBackground=()=>{sensorForeground=false;if($("monitor-help").open)$("monitor-help").close();stopTool(true);syncSensors(true);};
const instruments={
 compass:{title:"Compass",icon:"compass",hint:"Magnetic north",note:"Tilt-compensated magnetic heading. Hold the phone away from magnets and steel; rotate it in a figure-eight if accuracy is low. Not a true-north navigation instrument."},
 magnetic:{title:"Magnetic field",icon:"magnet",hint:"Field strength · metal detection",note:"Detects changes in the local magnetic field, including nearby ferromagnetic objects and magnets. Zero away from the object, then approach it. Cannot identify metals, detect all metals or estimate depth."},
 level:{title:"Level",icon:"level",hint:"Surface tilt",note:"Place the phone flat against the surface. Gravity determines tilt; movement and acceleration can disturb the reading. The phone case and sensor alignment limit precision."},
 orientation:{title:"3D orientation",icon:"cube",hint:"Attitude · rotation",note:"Wireframe follows the Android orientation quaternion. Magnetic orientation is north-referenced; game rotation has an arbitrary heading that can drift."},
 altitude:{title:"Altimeter",icon:"altitude",hint:"Pressure · elevation change",note:"Pressure altitude assumes standard atmosphere (1013.25 hPa), not local sea-level pressure. Zero at a known point for relative change; weather and indoor pressure affect accuracy."},
 motion:{title:"Motion",icon:"motion",hint:"G-force · acceleration · rotation",note:"Includes gravity in G-force; linear acceleration excludes gravity. Peaks are maxima of displayed samples, not guaranteed maximum instantaneous forces. No drift-prone displacement integration."},
 vibration:{title:"Vibration",icon:"motion",hint:"RMS · peak · sample rate",note:"Measures gravity-removed acceleration over the last second using native sensor callbacks. Useful for comparing vibration on surfaces or machines; not a calibrated seismometer. Do not place the phone on hazardous moving machinery."},
 spectrum:{title:"Spectrum",icon:"motion",hint:"Frequency · spectral peak",note:"Live windowed FFT of microphone samples (31 Hz–8 kHz, nominal 7.8 Hz bin spacing). Strongest spectral component, not necessarily fundamental pitch. Values are digital dBFS, not acoustic SPL. Audio is never recorded."},
 environment:{title:"Environment",icon:"sun",hint:"Light · proximity · climate",note:"Only real Android-exposed environment sensors are shown. Battery temperature is not ambient temperature; most phones lack a dedicated air thermometer or humidity sensor."},
 activity:{title:"Activity",icon:"steps",hint:"Steps · significant motion",note:"Steps since reboot are reported by Android's step counter. Session steps are the difference from the first observed count; significant motion is an event, not continuous speed."},
 gps:{title:"GPS",icon:"gps",hint:"Position · speed · altitude",note:"Uses the Android satellite location provider. Requires precise location permission and an outdoor sky view. Altitude is above the WGS84 ellipsoid, not necessarily mean sea level. No position history or network upload."},
 sound:{title:"Sound level",icon:"microphone",hint:"RMS · peak · decibels",note:"Unweighted digital amplitude in dBFS (0 dBFS is full scale). Not calibrated dB SPL or dBA. Optional reference calibration gives an approximate SPL estimate for the same microphone/gain conditions; not suitable for safety or occupational noise assessments."}
};
let tool=null,toolActive=false,toolToken=0,toolSnapshot=null,toolReference=null,toolPeaks={},toolCalibration=null,toolSoundSamples=[],toolRotation=0,toolWanted=false,toolPermissionPending=false;
const privateTool=t=>t==="gps"||t==="sound"||t==="spectrum";
const hasToolPermission=t=>privateTool(t)?!!window.PeaNative?.monitorToolAllowed?.(t):t==="activity"?!!window.PeaNative?.monitorActivityAllowed?.():true;
const instrumentIconPaths={
 compass:"M160 12 A148 148 0 1 1 159.9 12 M160 36 L160 58 M284 160 L262 160 M160 284 L160 262 M36 160 L58 160 M192 92 L176 176 L92 228 L144 144 Z",
 magnet:"M65 45 V176 A95 95 0 0 0 255 176 V45 H192 V176 A32 32 0 0 1 128 176 V45 Z M65 94 H128 M192 94 H255",
 level:"M25 92 H295 V228 H25 Z M160 115 A45 45 0 1 1 159.9 115 M100 92 V228 M220 92 V228",
 cube:"M160 22 L286 90 V230 L160 298 L34 230 V90 Z M34 90 L160 158 L286 90 M160 158 V298 M160 22 V158",
 altitude:"M25 260 L124 108 L170 172 L215 75 L295 260 Z M160 25 V100 M135 50 L160 25 L185 50",
 motion:"M15 160 H65 L105 68 L154 255 L204 96 L245 160 H305",
 steps:"M85 35 A32 55 -20 1 1 84.9 35 M220 128 A32 55 20 1 1 219.9 128 M70 158 L105 148 M207 250 L242 260",
 gps:"M160 16 A144 144 0 1 1 159.9 16 M160 68 A92 92 0 1 1 159.9 68 M160 5 V95 M160 225 V315 M5 160 H95 M225 160 H315"
};
function instrumentIcon(name){
 if(!instrumentIconPaths[name])return AppIcons.svg(name);
 const svg=svgNode("svg",{viewBox:"0 0 320 320",class:"instrument-icon","aria-hidden":"true"});
 svg.append(svgNode("path",{d:instrumentIconPaths[name],fill:"none",stroke:"currentColor","stroke-width":14,"stroke-linejoin":"round","stroke-linecap":"round"}));return svg;
}
function toolSensor(list,key){
 const s=list.find(x=>sensorKey(x)===key&&x.primary!==false)||list.find(x=>sensorKey(x)===key);
 return s&&s.state==="Reading"&&Array.isArray(s.values)&&finite(s.ageMs)&&(s.mode!==0||s.ageMs<5000)?s:null;
}
function vector(s){return s?.values?.length>=3&&s.values.slice(0,3).every(finite)?s.values.slice(0,3):null;}
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function unitVector(v){if(!v)return null;const n=Math.hypot(...v);return n>1e-8?v.map(x=>x/n):null;}
function quaternion(s){
 const v=vector(s);if(!v)return null;
 let w=s.values[3];if(s.values.length>=4&&!finite(w))return null;if(!finite(w))w=Math.sqrt(Math.max(0,1-dot(v,v)));
 return unitVector([...v,w]);
}
function rotateVector(q,v){const u=q.slice(0,3),t=cross(u,v).map(x=>2*x),d=cross(u,t);return v.map((x,i)=>x+q[3]*t[i]+d[i]);}
function screenTop(rotation){return [[0,1,0],[-1,0,0],[0,-1,0],[1,0,0]][rotation]||[0,1,0];}
function compassMeasurement(list,rotation=0){
 const top=screenTop(rotation);
 for(const key of ["rotation_vector","geomagnetic_rotation_vector"]){
  const s=toolSensor(list,key),q=quaternion(s);
  if(q){const v=rotateVector(q,top);if(Math.hypot(v[0],v[1])<.15)return null;
   return {heading:(Math.atan2(v[0],v[1])*180/Math.PI+360)%360,source:sensorName(s),accuracy:s.accuracy,error:finite(s.values[4])&&s.values[4]>=0?s.values[4]*180/Math.PI:null};}
 }
 const grav=toolSensor(list,"gravity")||toolSensor(list,"accelerometer"),mag=toolSensor(list,"magnetic_field"),g=unitVector(vector(grav)),m=vector(mag);
 if(!g||!m)return null;
 const east=unitVector(cross(m,g));if(!east||Math.hypot(...cross(m,g))<1)return null;
 const north=cross(g,east),e=dot(east,top),n=dot(north,top);
 if(Math.hypot(e,n)<.15)return null;
 return {heading:(Math.atan2(e,n)*180/Math.PI+360)%360,source:"Gravity + magnetometer",accuracy:mag.accuracy,error:null};
}
function levelMeasurement(v,rotation=0){
 const g=unitVector(v);if(!g)return null;
 const top=screenTop(rotation),right=[top[1],-top[0],0],x=dot(g,right),y=dot(g,top);
 return {x,y,tilt:Math.acos(Math.min(1,Math.abs(g[2])))*180/Math.PI,face:g[2]>=0?"Face up":"Face down",side:Math.atan2(x,Math.abs(g[2]))*180/Math.PI,forward:Math.atan2(y,Math.abs(g[2]))*180/Math.PI};
}
function pressureAltitude(p,reference=1013.25){return finite(p)&&p>0&&finite(reference)&&reference>0?44330*(1-Math.pow(p/reference,.190294957)):null;}
function magneticDifference(v,ref){return v&&finite(ref)?Math.hypot(...v)-ref:null;}
function direction(angle){return ["N","NE","E","SE","S","SW","W","NW"][Math.round(angle/45)%8];}
function graphic(nodes,label){
 cancelCompass();const svg=$("instrument-graphic");svg.setAttribute("viewBox","0 0 320 210");svg.hidden=!nodes.length;svg.setAttribute("aria-label",label);svg.replaceChildren(...nodes);
}
const gLine=(x1,y1,x2,y2,accent=false)=>svgNode("line",{x1,y1,x2,y2,class:accent?"instrument-accent":"instrument-line"});
const gCircle=(cx,cy,r,accent=false)=>svgNode("circle",{cx,cy,r,class:accent?"instrument-accent":"instrument-line"});
function gText(x,y,value,accent=false){const n=svgNode("text",{x,y,"text-anchor":"middle",class:accent?"instrument-text accent":"instrument-text"});n.textContent=value;return n;}
// A transparent physical compass: stationary case, raised dial and
// north/south needle. The dial turns in its own plane, with rear housing
// edges dashed just as in the Chance and Tetris wireframes.
let compassDial=null,compassAngle=0,compassTarget=0,compassFrame=0,compassClock=0;
function cancelCompass(finish=false){
 if(compassFrame&&typeof cancelAnimationFrame==="function")cancelAnimationFrame(compassFrame);
 compassFrame=0;compassClock=0;
 if(finish&&compassDial){compassAngle=compassTarget;applyCompassAngle();}
 else compassDial=null;
}
function applyCompassAngle(){
 compassDial?.setAttribute("transform","translate(160 113) scale(1 .82) rotate("+(-compassAngle)+")");
}
function animateCompass(now){
 compassFrame=0;
 if(!compassDial||!toolActive||tool!=="compass"||document.hidden||!sensorForeground)return;
 const dt=compassClock?Math.min(50,now-compassClock):16;compassClock=now;
 compassAngle+=(compassTarget-compassAngle)*(1-Math.exp(-dt/65));
 if(Math.abs(compassTarget-compassAngle)<.12){compassAngle=compassTarget;compassClock=0;applyCompassAngle();return;}
 applyCompassAngle();compassFrame=requestAnimationFrame(animateCompass);
}
function compassGraphic(h){
 const svg=$("instrument-graphic");
 if(!compassDial){
  const ring=(rx,ry,cy,cls)=>svgNode("ellipse",{cx:160,cy,rx,ry,class:cls});
  const nodes=[ring(126,103,127,"instrument-rear")];
  // The visible rim and its underside form an open cylindrical case.
  nodes.push(svgNode("path",{d:"M34 113 A126 103 0 0 0 286 113 L286 127 A126 103 0 0 1 34 127 Z",class:"instrument-case"}));
  nodes.push(ring(126,103,113,"instrument-case"),ring(119,97.5,113,"instrument-line"),ring(111,91,113,"instrument-line"));
  for(let i=0;i<24;i++){const a=i*Math.PI/12,x=160+126*Math.sin(a),y=113-103*Math.cos(a);
   nodes.push(svgNode("line",{x1:x,y1:y,x2:x,y2:y+14,class:Math.cos(a)>0?"instrument-rear":"instrument-line"}));
  }
  const rotor=svgNode("g",{"aria-hidden":"true"});
  rotor.append(gCircle(0,0,105),gCircle(0,0,84),gCircle(0,0,63));
  for(let i=0;i<72;i++){
   const a=i*Math.PI/36,outer=105,inner=i%18===0?91:i%6===0?94:i%2===0?97:101;
   rotor.append(gLine(Math.sin(a)*inner,-Math.cos(a)*inner,Math.sin(a)*outer,-Math.cos(a)*outer,i===0));
  }
  for(const [angle,label] of [[0,"N"],[45,"NE"],[90,"E"],[135,"SE"],[180,"S"],[225,"SW"],[270,"W"],[315,"NW"]]){
   const a=angle*Math.PI/180,n=gText(Math.sin(a)*73,-Math.cos(a)*73+4,label,angle===0);
   n.setAttribute("class","compass-letter"+(angle===0?" accent":""));rotor.append(n);
  }
  for(let d=30;d<360;d+=30){
   if(d%90===0)continue;const a=d*Math.PI/180;
   rotor.append(gText(Math.sin(a)*91,-Math.cos(a)*91+3,String(d)));
  }
  for(let i=0;i<8;i++){const a=i*Math.PI/4,b=a+Math.PI/8,r=i%2?38:56;
   rotor.append(svgNode("path",{d:"M0 0 L"+Math.sin(a)*r+" "+(-Math.cos(a)*r)+" L"+Math.sin(b)*13+" "+(-Math.cos(b)*13)+" Z",class:"instrument-rear"}));
  }
  // Real needle: a long accent north half, a distinct muted south half,
  // triangular shoulders and central pivot, no filled face or shadow.
  rotor.append(svgNode("path",{d:"M0 -61 L-12 0 L0 9 L12 0 Z M0 -61 V9",class:"compass-needle"}));
  rotor.append(svgNode("path",{d:"M0 61 L-12 0 L0 -9 L12 0 Z M0 61 V-9",class:"instrument-case"}));
  rotor.append(gCircle(0,0,5,true));
  nodes.push(rotor,svgNode("path",{d:"M154 3 L160 15 L166 3",class:"compass-needle"}),gLine(160,17,160,29,true));
  svg.setAttribute("viewBox","0 0 320 246");svg.setAttribute("aria-label","Transparent compass rose with magnetic north needle and fixed heading index");svg.hidden=false;svg.replaceChildren(...nodes);
  compassDial=rotor;compassAngle=compassTarget=h;applyCompassAngle();
 }else{
  compassTarget=compassAngle+((h-compassAngle+540)%360+360)%360-180;
  if(typeof requestAnimationFrame==="function"){
   if(!compassFrame)compassFrame=requestAnimationFrame(animateCompass);
  }else{compassAngle=compassTarget;applyCompassAngle();}
 }
}
function levelGraphic(l){
 const r=80,cx=160,cy=105,scale=r/Math.sin(10*Math.PI/180),d=Math.hypot(l.x,l.y),gain=Math.min(scale,d>0?(r-12)/d:scale);
 graphic([gCircle(cx,cy,r),gCircle(cx,cy,14),gLine(cx-r,cy,cx+r,cy),gLine(cx,cy-r,cx,cy+r),gCircle(cx+l.x*gain,cy-l.y*gain,12,true)],"Level bubble, central scale ±10 degrees");
}
function orientationGraphic(q,relative=false){
 const verts=[[-.62,-1,-.12],[.62,-1,-.12],[.62,1,-.12],[-.62,1,-.12],[-.62,-1,.12],[.62,-1,.12],[.62,1,.12],[-.62,1,.12]];
 const project=v=>[160+57*(v[0]-.48*v[1]),105-57*(v[2]+.38*v[1]+.18*v[0])];
 const p=verts.map(v=>project(rotateVector(q,v))),edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]],nodes=edges.map(([a,b])=>gLine(...p[a],...p[b],a>=4&&b>=4));
 const base=project([0,0,0]);for(const [v,label] of [[[1.25,0,0],relative?"X":"E"],[[0,1.25,0],relative?"Y":"N"],[[0,0,1.25],"Up"]]){const end=project(v);nodes.push(gLine(...base,...end),gText(end[0],end[1]-5,label));}
 graphic(nodes,"Device orientation wireframe");
}
function meterGraphic(value,low,high,reference,label){
 const x=v=>20+280*Math.max(0,Math.min(1,(v-low)/(high-low)));
 const nodes=[gLine(20,105,300,105),gLine(20,99,20,111),gLine(300,99,300,111),gText(20,128,rounded(low)),gText(300,128,rounded(high))];
 if(finite(reference)){const ref=x(reference);nodes.push(gLine(ref,87,ref,123),gText(ref,78,"Ref"));}
 if(finite(value)){const pos=x(value);nodes.push(gLine(20,105,pos,105,true),gCircle(pos,105,7,true));}
 graphic(nodes,label);
}
const instrumentHelp={
 "Magnetic heading":["Tilt-compensated heading of the top of the display relative to magnetic north.","Compass direction from Android's rotation or gravity/magnetic sensors.","0–360°. Low calibration or nearby magnets/steel may distort heading. A nearly vertical display-top direction is undefined."],
 "Field strength":["Magnitude of the calibrated magnetic field vector in microteslas.","Detects nearby magnetic-field changes.","Earth's field is often about 25–65 µT. Local fields vary; large changes may indicate magnets or ferromagnetic objects, not a particular metal."],
 "Field change":["Current magnetic field magnitude minus the captured reference magnitude.","Highlights field changes from a local baseline.","Zero means unchanged magnitude, not absence of metal. Positive and negative differences are both meaningful."],
 "Tilt":["Angle between the phone's normal axis and vertical, ignoring which face is up.","Measures departure from a horizontal surface.","0° is horizontal; 90° is vertical. Sensor and case alignment limit accuracy."],
 "Pressure altitude":["Estimated height from pressure assuming a standard atmosphere at sea level.","Provides an approximate barometric elevation.","Not a surveyed height; weather and pressure calibration can shift it by tens or hundreds of metres."],
 "Relative altitude":["Pressure-derived change in elevation from the selected reference pressure.","Measures small elevation changes without GPS.","Positive means higher, negative means lower. Pressure changes unrelated to altitude introduce error."],
 "G-force":["Accelerometer vector magnitude divided by standard gravity (9.80665 m/s²). Includes gravity.","Shows total measured specific force relative to standard gravity.","About 1 g when still, near 0 in free fall; larger values during movement. This is not a calibrated safety instrument."],
 "Linear acceleration":["Magnitude of Android's gravity-removed acceleration vector.","Shows movement-related acceleration.","Near zero at rest; values vary with motion. Do not integrate it to claim accurate speed or distance."],
 "Rotation speed":["Magnitude of gyroscope angular velocity converted from rad/s to degrees per second.","Shows how quickly the device rotates.","Near zero when still; positive magnitude during rotation. Bias and limits depend on hardware."],
 "RMS level":["Root-mean-square digital microphone amplitude, expressed relative to full scale (dBFS).","Indicates relative sound signal strength over a short sampling window.","0 dBFS is full scale; lower values are quieter digitally. Without calibration this is not sound pressure level."],
 "Peak level":["Highest absolute digital amplitude in the microphone sample window, in dBFS.","Detects transient peaks and clipping.","Approaching 0 dBFS can indicate saturation. It is not a physical sound-pressure measurement."],
 "Estimated SPL":["Unweighted digital RMS level plus a user-supplied reference calibration offset.","Estimates acoustic sound pressure level under comparable microphone and gain conditions.","Accuracy is not certified; frequency response, gain and clipping affect results. Do not use for hearing-safety decisions."],
 "Horizontal accuracy":["Android's estimated horizontal position uncertainty radius in metres.","Provides context for the GPS fix.","Smaller is generally better; obstructions and signal conditions affect accuracy. Not a guaranteed error bound."],
 "Vertical accuracy":["Android's estimated vertical altitude uncertainty in metres.","Provides context for GNSS altitude.","Smaller is generally better; vertical positioning is often less accurate than horizontal."],
 "GPS altitude":["Height above the WGS84 reference ellipsoid from the satellite location provider.","Reports vertical position.","Not necessarily elevation above mean sea level. Interpret with vertical uncertainty."],
 "Speed":["GNSS-reported speed over ground, converted to km/h.","Shows movement speed without integrating accelerometer noise.","No universal good/bad value. At rest small reported speeds may be positioning noise."],
 "Course":["GNSS-reported direction of movement relative to true north.","Describes movement direction, not the phone's facing direction.","Meaningful while moving; at rest it may be absent or unreliable."],
 "Latitude":["Angular latitude of the satellite position, in decimal degrees.","Identifies north/south geographic position.","−90° to +90°; accuracy depends on the fix."],
 "Longitude":["Angular longitude of the satellite position, in decimal degrees.","Identifies east/west geographic position.","−180° to +180°; accuracy depends on the fix."],
 "Satellites":["Number of GNSS satellites visible to Android and used in the current solution.","Helps interpret satellite reception.","More used satellites can help, but geometry, signal quality and obstruction also matter."],
 "Session steps":["Difference between the latest hardware step count and the first count in this instrument session.","Counts steps since opening or resetting the instrument.","Not a daily total. A missing baseline or reset is not evidence of zero activity."],
 "Session peak":["Largest sampled magnitude seen in the current instrument session.","Summarizes recorded motion since opening/reset.","Depends on sampling rate and workload; brief peaks may be missed."]
};
Object.assign(instrumentHelp,{
 "Vertical speed":["Slope of the pressure-derived altitude over the last four seconds.","Estimates ascent or descent.","Pressure changes, weather, drafts and motion affect it. No reading until enough samples exist."],
 "Cadence":["Recent step count change per minute, estimated over up to ten seconds.","Shows walking or running rhythm.","Depends on activity and hardware step-counter update latency. It is not a continuous gait assessment."],
 "Vibration RMS":["Root-mean-square magnitude of gravity-removed acceleration over the preceding second.","Measures the overall level of measured vibration.","Compare the same placement and frequency range. Phone sensors are not calibrated industrial vibration instruments."],
 "Vibration peak":["Largest gravity-removed acceleration magnitude received during the preceding second.","Shows transient vibration peaks.","Brief events between native samples may be missed."],
 "Sample rate":["Estimated actual sensor callback rate over the last second.","Shows the measurement time resolution.","Higher rates can resolve faster vibration; phone filtering and hardware limits still apply."],
 "Spectral peak":["Frequency of the strongest component in a short Hann-windowed microphone FFT.","Explores audible tones and sound frequency content.","Not necessarily the fundamental pitch; low signal, clipping and microphone response affect results."],
 "Peak amplitude":["Digital amplitude of the strongest FFT bin relative to full scale.","Describes strength of a spectral component.","Not sound pressure level; depends on input gain and windowing."]
});
function toolRows(items,secondary=false){
 rows(secondary?"instrument-secondary":"instrument-readings",items,(div,k,dd)=>{
  const aliases={"Side tilt":"Tilt","Forward tilt":"Tilt","Uncalibrated rotation":"Rotation speed","Reference":"Field change","Since reboot":"Session steps","Detected steps":"Session steps","Speed accuracy":"Horizontal accuracy","Course accuracy":"Course","Fix age":"Live status","Heading uncertainty":"Magnetic heading"};
  const types={"Pressure":"pressure","Ambient light":"light","Proximity":"proximity","Ambient temperature":"ambient_temperature","Humidity":"relative_humidity","Significant motion":"significant_motion"};
  const base=instrumentHelp[k]||instrumentHelp[aliases[k]]||(k.startsWith("Peak ")?instrumentHelp["Session peak"]:null)||sensorMetaHelp[k]||helpText[aliases[k]]||sensorTypes[types[k]]?.slice(3);
  if(base)markHelp(div,"tool",k,()=>dd.textContent,()=>({body:base}));
 });
}
function toolMessage(message){$("instrument-status").textContent=readingText(message);}
function toolDisplay(head,items=[],secondary=[]){if($("instrument-headline").textContent!==head)$("instrument-headline").textContent=head;toolRows(items);toolRows(secondary,true);}
function resetToolReadings(){
 toolSnapshot=null;toolReference=null;toolPeaks={};toolCalibration=null;toolSoundSamples=[];resetInstrumentGraphs();
 toolDisplay("");graphic([],"Instrument");$("instrument-zero").hidden=true;$("instrument-calibrate").hidden=true;
}
function setToolToggle(){
 AppIcons.set($("instrument-toggle"),toolActive?"pause":"play",toolActive?"Pause instrument":"Start instrument");
}
function stopTool(clear=false){
 if(toolActive){toolActive=false;window.PeaNative?.setMonitorTool?.("",++toolToken);}
 else toolToken++;
 setToolToggle();
 if(clear){resetToolReadings();if(tool)toolMessage("Stopped");}
 else if(tool){cancelCompass(true);$("instrument-zero").hidden=true;$("instrument-calibrate").hidden=true;toolMessage("Paused · last readings");}
}
function startTool(request=true){
 if(!tool||toolActive||panel!=="instruments-section"||document.hidden||!sensorForeground)return;
 if(!window.PeaNative?.setMonitorTool){toolMessage("Android instrument access unavailable");return;}
 toolWanted=true;
 if(!hasToolPermission(tool)){
  toolMessage(tool==="gps"?"Precise location permission required":tool==="activity"?"Physical activity permission required":"Microphone permission required");
  if(request&&!toolPermissionPending){
   toolPermissionPending=true;
   if(tool==="activity")window.PeaNative?.requestMonitorActivity?.();else window.PeaNative?.requestMonitorToolPermission?.(tool);
  }
  return;
 }
 toolPermissionPending=false;
 resetToolReadings();toolActive=true;setToolToggle();toolMessage("Waiting for readings…");window.PeaNative.setMonitorTool(tool,++toolToken);
}
function chooseTool(id){
 if(!instruments[id])return;
 stopTool(true);tool=id;toolWanted=true;toolPermissionPending=false;
 $("instrument-menu").hidden=true;$("instrument-view").hidden=false;
 $("instrument-title").textContent=readingText(id==="level"&&typeof PeaLanguage!=="undefined"&&PeaLanguage.current()==="it"?"Bubble level":instruments[id].title);$("instrument-note").textContent=readingText(instruments[id].note);
 toolMessage("Waiting for readings…");startTool();
}
function closeTool(){
 toolWanted=false;toolPermissionPending=false;stopTool(true);tool=null;$("instrument-menu").hidden=false;$("instrument-view").hidden=true;
}
function updateToolSensors(list,rotation=0){
 toolSnapshot=list;toolRotation=rotation;
 const get=k=>toolSensor(list,k),scalar=k=>{const s=get(k);return finite(s?.values?.[0])?s.values[0]:null;},mag=k=>magnitude(get(k)||{});
 const field=get("magnetic_field"),v=vector(field),gravity=vector(get("gravity")||get("accelerometer")),pressure=scalar("pressure");
 let items=[],secondary=[],head="";
 $("instrument-zero").hidden=true;
 toolMessage(list.length?"Live":"Sensor unavailable");
 if(tool==="compass"){
  const c=compassMeasurement(list,rotation);
  if(c){head=(Math.round(c.heading)%360)+"° "+direction(c.heading);items=[["Magnetic heading",rounded(c.heading,1)+"°"],["Source",c.source],["Accuracy",accuracyNames[c.accuracy]],["Heading uncertainty",finite(c.error)?rounded(c.error,1)+"°":null]];compassGraphic(c.heading);if(c.accuracy===0||c.accuracy===1)toolMessage("Low magnetic accuracy");}
  else {toolMessage(list.length?"Waiting for heading · hold top edge away from vertical":"Compass sensors unavailable");graphic([],"Compass");}
 }else if(tool==="magnetic"){
  if(v){const strength=Math.hypot(...v),delta=magneticDifference(v,toolReference);
   head=rounded(strength,1)+" µT";items=[["Field strength",head],["Field change",finite(delta)?(delta>0?"+":"")+rounded(delta,1)+" µT":"Set reference"],["Reference",finite(toolReference)?rounded(toolReference,1)+" µT":null]];if(field.accuracy===0||field.accuracy===1)toolMessage("Low magnetic accuracy");
   secondary=v.map((x,i)=>[["X","Y","Z"][i],rounded(x,2)+" µT"]);$("instrument-zero").hidden=false;
   fieldGraphic(v);
  }else toolMessage(list.length?"Waiting for magnetic field":"Magnetometer unavailable");
 }else if(tool==="level"){
  const l=levelMeasurement(gravity,rotation);if(l){head=rounded(l.tilt,1)+"°";items=[["Tilt",head],["Side tilt",rounded(l.side,1)+"°"],["Forward tilt",rounded(l.forward,1)+"°"],["Position",l.face]];levelGraphic(l);}
  else toolMessage("Waiting for gravity");
 }else if(tool==="orientation"){
  const s=get("rotation_vector")||get("game_rotation_vector")||get("geomagnetic_rotation_vector"),q=quaternion(s);
  if(q){const a=rotationAngles(s);head=sensorKey(s)==="game_rotation_vector"?"Relative":"Magnetic";items=[["Azimuth / relative yaw",rounded(a?.[0],1)+"°"],["Pitch",rounded(a?.[1],1)+"°"],["Roll",rounded(a?.[2],1)+"°"]];secondary=q.map((v,i)=>[["X","Y","Z","W"][i],rounded(v,4)]);orientationGraphic(q,sensorKey(s)==="game_rotation_vector");}
  else toolMessage("Waiting for rotation");
 }else if(tool==="altitude"){
  if(finite(pressure)&&pressure>0){const alt=pressureAltitude(pressure);if(toolReference===null)toolReference=alt;const change=alt-toolReference;
   head=(change>0?"+":"")+rounded(change,1)+" m";items=[["Relative altitude",head],["Pressure altitude",rounded(alt,1)+" m"],["Pressure",rounded(pressure,2)+" hPa"]];toolPeaks.vertical=slope(altitudePoints,2000,4000,performance.now(),alt);items.push(["Vertical speed",fmt(toolPeaks.vertical,2," m/s")]);$("instrument-zero").hidden=false;
   const scale=Math.max(10,Math.ceil(Math.abs(change)/10)*10);meterGraphic(change,-scale,scale,0,"Relative barometric altitude");
  }else toolMessage("Barometer unavailable or waiting");
 }else if(tool==="motion"){
  const a=mag("accelerometer"),linear=mag("linear_acceleration"),gyro=mag("gyroscope"),raw=mag("gyroscope_uncalibrated");
  const g=finite(a)?a/9.80665:null,r=finite(gyro)?gyro*180/Math.PI:null;
  for(const [k,val] of [["g",g],["linear",linear],["rotation",r]])if(finite(val))toolPeaks[k]=Math.max(toolPeaks[k]??0,val);
  head=finite(g)?rounded(g,2)+" g":"";
  items=[["G-force",fmt(g,3," g")],["Linear acceleration",fmt(linear,3," m/s²")],["Rotation speed",fmt(r,2," °/s")],["Uncalibrated rotation",finite(raw)?fmt(raw*180/Math.PI,2," °/s"):null]];
  secondary=[["Peak G-force",fmt(toolPeaks.g,3," g")],["Peak linear acceleration",fmt(toolPeaks.linear,3," m/s²")],["Peak rotation speed",fmt(toolPeaks.rotation,2," °/s")]];
  $("instrument-zero").hidden=!items.some(x=>present(x[1]));if(finite(g))meterGraphic(g,0,Math.max(2,Math.ceil(g)),1,"G-force");
 }else if(tool==="vibration"){
  const s=get("linear_acceleration");
  if(s&&finite(s.rms)){head=fmt(s.rms,3," m/s²");items=[["Vibration RMS",head],["Vibration peak",fmt(s.peak,3," m/s²")],["Sample rate",fmt(s.sampleHz,1," Hz")]];meterGraphic(s.rms,0,Math.max(1,Math.ceil(s.peak||s.rms)),null,"One-second vibration RMS");}
  else toolMessage("Waiting for linear acceleration");
 }else if(tool==="environment"){
  for(const k of ["light","proximity","ambient_temperature","relative_humidity"]){const s=get(k);items.push([sensorType({type:"android.sensor."+k})[0],s?sensorSummary(s):"Unavailable / waiting"]);}
 }else if(tool==="activity"){
  const counter=scalar("step_counter"),detector=get("step_detector"),event=get("significant_motion");
  if(finite(counter)){if(toolReference===null||counter<toolReference)toolReference=counter;head=rounded(counter-toolReference,0)+" steps";items.push(["Session steps",head],["Since reboot",rounded(counter,0)]);const rate=slope(stepPoints,5000,10000,performance.now(),counter);toolPeaks.cadence=finite(rate)?Math.max(0,rate*60):null;items.push(["Cadence",fmt(toolPeaks.cadence,0," steps/min")]);}
  items.push(["Detected steps",detector?String(detector.samples??"—"):"Waiting"],["Significant motion",event?sensorAge(event)||"Event":"Waiting"]);
  $("instrument-zero").hidden=!finite(counter);
 }
 if(!head&&["compass","magnetic","level","orientation","altitude","motion","vibration"].includes(tool))graphic([],"Instrument");
 if(!head&&items.every(x=>!present(x[1]))&&tool==="motion")toolMessage(list.length?"Waiting for readings":"Sensor unavailable");
 toolDisplay(head,items,secondary);sensorInstrumentTraces(list,rotation);
}
function updatePrivateTool(data){
 toolSnapshot=data;toolMessage(data.state||"Waiting");
 if(tool==="gps"){
  const valid=data.state==="Fix"||data.state==="Stale fix";
  toolDisplay(valid?finite(data.speed)?fmt(data.speed*3.6,1," km/h"):"Fix":"",[
   ["Latitude",valid?fmt(data.latitude,6,"°"):null],["Longitude",valid?fmt(data.longitude,6,"°"):null],["Horizontal accuracy",valid?fmt(data.accuracy,1," m"):null],
   ["GPS altitude",valid?fmt(data.altitude,1," m"):null],["Vertical accuracy",valid?fmt(data.verticalAccuracy,1," m"):null],["Speed",valid&&finite(data.speed)?fmt(data.speed*3.6,1," km/h"):null],["Speed accuracy",valid?fmt(data.speedAccuracy,2," m/s"):null],["Course",valid?fmt(data.bearing,1,"°"):null],["Course accuracy",valid?fmt(data.bearingAccuracy,1,"°"):null],
   ["Satellites",finite(data.satellites)?data.used+" / "+data.satellites+" used":null],["Fix age",valid&&finite(data.ageMs)?fmt(data.ageMs/1000,1," s"):null]]);satelliteGraphic(data.sky);
 }else if(tool==="spectrum"){
  const peak=finite(data.peakHz)?fmt(data.peakHz,1," Hz"):null;
  toolDisplay(peak||"—",[["Spectral peak",peak],["Peak amplitude",fmt(data.spectralPeakDb,1," dBFS")],["RMS level",fmt(data.rmsDbfs,1," dBFS")],["Input",data.source],["Clipping",data.clipped?"Clipping detected":null]]);spectrumGraphic(data.spectrum);
 }else if(tool==="sound"){
  const rms=data.rmsDbfs,peak=data.peakDbfs;
  if(finite(rms)&&!data.clipped){toolSoundSamples.push(rms);toolSoundSamples=toolSoundSamples.slice(-12);}else toolSoundSamples=[];
  const spl=finite(rms)&&finite(toolCalibration)&&!data.clipped?rms+toolCalibration:null;
  toolDisplay(finite(spl)?fmt(spl,1," dB SPL (est.)"):fmt(rms,1," dBFS")||"",[["RMS level",fmt(rms,1," dBFS")],["Peak level",fmt(peak,1," dBFS")],["Estimated SPL",fmt(spl,1," dB SPL")],["Input",data.source],["Clipping",data.clipped?"Clipping detected":data.state==="Reading"?"No":null]]);
  $("instrument-calibrate").hidden=toolSoundSamples.length<4||data.clipped||!finite(rms);
  if(finite(rms))meterGraphic(rms,-100,0,null,"Digital microphone amplitude, dBFS");else graphic([],"Sound level");
 }
 privateInstrumentTraces(data);
 if(["Permission required","GPS unavailable","Microphone unavailable","Microphone interrupted","Enable device location"].includes(data.state)){
  toolActive=false;setToolToggle();window.PeaNative?.setMonitorTool?.("",++toolToken);
 }
}
window.peaMonitorToolSensors=(token,list,rotation)=>{
 if(toolActive&&token===toolToken&&panel==="instruments-section"&&!document.hidden&&sensorForeground&&!privateTool(tool)&&Array.isArray(list))updateToolSensors(list,rotation);
};
window.peaMonitorTool=(token,data)=>{
 if(toolActive&&token===toolToken&&panel==="instruments-section"&&!document.hidden&&sensorForeground&&privateTool(tool)&&data)updatePrivateTool(data);
};
window.peaMonitorToolPermission=()=>{toolPermissionPending=false;if(tool&&toolWanted&&!toolActive){if(hasToolPermission(tool))startTool(false);else toolMessage("Permission required · tap to retry");}};
const TRACE_MS=20000;
let instrumentTraces=new Map(),traceDrawTime=-Infinity,altitudePoints=[],stepPoints=[];
function resetInstrumentGraphs(){
 instrumentTraces.clear();traceDrawTime=-Infinity;altitudePoints=[];stepPoints=[];
 $("instrument-graphs").replaceChildren();
}
// Each graph has a single physical unit. Null readings produce gaps;
// wrapped angular readings are not connected across the discontinuity.
function plotTrace(group,now){
 const {svg,legend,series,unit,points}=group,valid=points.flatMap(p=>p.values.filter(finite));
 if(!valid.length){group.wrap.hidden=true;return;}
 group.wrap.hidden=false;
 let lo=Math.min(...valid),hi=Math.max(...valid);
 if(group.bounds){lo=Math.min(lo,group.bounds[0]);hi=Math.max(hi,group.bounds[1]);}
 else {const pad=Math.max((hi-lo)*.12,Math.max(Math.abs(hi),Math.abs(lo))*.002,.001);lo-=pad;hi+=pad;}
 if(hi-lo<1e-8)hi=lo+1;
 const X=t=>46+(t-(now-TRACE_MS))/TRACE_MS*270,Y=v=>104-(v-lo)/(hi-lo)*90,nodes=[];
 for(const n of [hi,(hi+lo)/2,lo]){const y=Y(n);nodes.push(svgNode("line",{x1:46,y1:y,x2:316,y2:y,class:"ping-grid"}),textNode(2,y+3,Number(n.toPrecision(3))));}
 for(const [x,txt,anchor] of [[46,"-20s","start"],[181,"-10s","middle"],[316,"now","end"]])nodes.push(textNode(x,123,txt,anchor));
 series.forEach((name,i)=>{
  let path="",last=null;
  for(const p of points){const v=p.values[i];if(!finite(v)){last=null;continue;}const x=X(p.t),y=Y(v),connect=last&&p.t-last.t<=group.gap&&(!group.wrapAngle||Math.abs(last.v-v)<=180);
   path+=(connect?"L":"M")+x.toFixed(2)+" "+y.toFixed(2);
   if(!connect)nodes.push(svgNode("circle",{cx:x,cy:y,r:1.5,class:"history-dot series-"+i}));
   last={t:p.t,v};
  }
  if(path)nodes.push(svgNode("path",{d:path,fill:"none",class:"history-line series-"+i}));
 });
 svg.replaceChildren(...nodes);
}
function traceInstrument(specs){
 const now=performance.now();
 for(const spec of specs){
  const [name,unit,series,values,options={}]=spec;
  let g=instrumentTraces.get(name);
  if(!g&&!values.some(finite))continue;
  if(!g){
   const wrap=document.createElement("section"),title=document.createElement("h3"),svg=svgNode("svg",{viewBox:"0 0 320 128",role:"img","aria-label":name+" · recent 20 seconds",class:"history-chart"}),legend=document.createElement("div");
   wrap.className="instrument-trace";title.textContent=readingText(name)+(unit?" · "+unit:"");
   legend.className="history-legend";
   for(const [i,label] of series.entries()){const span=document.createElement("span");span.className="legend series-"+i;span.textContent=readingText(label);legend.append(span);}
   wrap.append(title,svg,legend);$("instrument-graphs").append(wrap);
   g={wrap,svg,legend,unit,series,points:[],gap:options.gap||1500,bounds:options.bounds,wrapAngle:options.wrapAngle};instrumentTraces.set(name,g);
  }
  g.points.push({t:now,values:values.map(x=>finite(x)?x:null)});
  g.points=g.points.filter(p=>p.t>=now-TRACE_MS).slice(-200);
 }
 if(now-traceDrawTime>=240){traceDrawTime=now;for(const g of instrumentTraces.values())plotTrace(g,now);}
}
function slope(points,minSpan,windowMs,now,value){
 if(finite(value))points.push({t:now,v:value});
 while(points.length&&(points[0].t<now-windowMs||points.length>160))points.shift();
 if(points.length<2||points.at(-1).t-points[0].t<minSpan)return null;
 const n=points.length,t0=points[0].t,mt=points.reduce((s,p)=>s+(p.t-t0)/1000,0)/n,mv=points.reduce((s,p)=>s+p.v,0)/n;
 let cov=0,variance=0;
 for(const p of points){const dt=(p.t-t0)/1000-mt;cov+=dt*(p.v-mv);variance+=dt*dt;}
 return variance>0?cov/variance:null;
}
function sensorInstrumentTraces(list,rotation){
 const get=k=>toolSensor(list,k),scalar=k=>{const s=get(k);return finite(s?.values?.[0])?s.values[0]:null;},mag=k=>magnitude(get(k)||{}),v=k=>vector(get(k))||[null,null,null];
 let specs=[];
 if(tool==="compass"){const c=compassMeasurement(list,rotation);specs=[["Heading","°",["Magnetic"],[c?.heading],{bounds:[0,360],wrapAngle:true}]];}
 else if(tool==="magnetic"){const m=mag("magnetic_field");specs=[["Field strength","µT",["Magnitude","Reference"],[m,toolReference]],["Field axes","µT",["X","Y","Z"],v("magnetic_field")],["Field change","µT",["Δ"],[finite(m)&&finite(toolReference)?m-toolReference:null]]];}
 else if(tool==="level"){const l=levelMeasurement(vector(get("gravity")||get("accelerometer")),rotation);specs=[["Tilt","°",["Side","Forward","Total"],[l?.side,l?.forward,l?.tilt],{bounds:[-5,5]}]];}
 else if(tool==="orientation"){const s=get("rotation_vector")||get("game_rotation_vector")||get("geomagnetic_rotation_vector"),a=s?rotationAngles(s):null;specs=[["Orientation","°",["Azimuth / yaw","Pitch","Roll"],a||[null,null,null],{wrapAngle:true}]];}
 else if(tool==="altitude"){const p=scalar("pressure"),a=pressureAltitude(p);specs=[["Elevation change","m",["Relative"],[finite(a)&&finite(toolReference)?a-toolReference:null]],["Pressure","hPa",["Pressure"],[p]],["Vertical speed","m/s",["Estimate"],[toolPeaks.vertical]]];}
 else if(tool==="motion"){const a=mag("accelerometer"),r=mag("gyroscope"),u=mag("gyroscope_uncalibrated");specs=[["G-force","g",["Total"],[finite(a)?a/9.80665:null]],["Linear acceleration","m/s²",["X","Y","Z"],v("linear_acceleration")],["Angular velocity","°/s",["Calibrated","Uncalibrated"],[finite(r)?r*180/Math.PI:null,finite(u)?u*180/Math.PI:null]]];}
 else if(tool==="vibration"){const s=get("linear_acceleration");specs=[["Vibration","m/s²",["RMS","Peak"],[s?.rms,s?.peak]],["Acceleration axes","m/s²",["X","Y","Z"],v("linear_acceleration")]];}
 else if(tool==="environment"){specs=[["Light","lx",["Illuminance"],[scalar("light")]],["Proximity","cm",["Distance"],[scalar("proximity")]],["Air temperature","°C",["Temperature"],[scalar("ambient_temperature")]],["Humidity","%",["Relative"],[scalar("relative_humidity")],{bounds:[0,100]}]];}
 else if(tool==="activity"){const count=scalar("step_counter");specs=[["Session steps","steps",["Steps"],[finite(count)&&finite(toolReference)?Math.max(0,count-toolReference):null]],["Cadence","steps/min",["Estimate"],[toolPeaks.cadence]]];}
 if(specs.length)traceInstrument(specs);
}
function privateInstrumentTraces(data){
 if(tool==="gps"){
  const valid=data.state==="Fix",speed=valid&&finite(data.speed)?data.speed*3.6:null;
  traceInstrument([["Speed","km/h",["Speed"],[speed],{gap:2500}],["Altitude","m",["Ellipsoid height"],[valid?data.altitude:null],{gap:2500}],["Position uncertainty","m",["Horizontal","Vertical"],[valid?data.accuracy:null,valid?data.verticalAccuracy:null],{gap:2500}],["Satellites","count",["Visible","Used"],[data.satellites,data.used],{gap:2500}]]);
 }else if(tool==="sound"||tool==="spectrum"){
  const specs=[["Sound amplitude","dBFS",["RMS","Peak"],[data.rmsDbfs,data.peakDbfs],{bounds:[-80,0]}]];
  if(tool==="spectrum")specs.push(["Spectral peak","Hz",["Strongest bin"],[data.peakHz]]);
  if(tool==="sound"&&finite(toolCalibration))specs.push(["Estimated SPL","dB SPL",["Estimate"],[!data.clipped&&finite(data.rmsDbfs)?data.rmsDbfs+toolCalibration:null]]);
  traceInstrument(specs);
 }
}
function satelliteGraphic(list){
 if(!Array.isArray(list)){graphic([],"Satellite sky plot");return;}
 const cx=160,cy=104,r=82,nodes=[gCircle(cx,cy,r),gCircle(cx,cy,r*2/3),gCircle(cx,cy,r/3),gLine(cx-r,cy,cx+r,cy),gLine(cx,cy-r,cx,cy+r),gText(cx,13,"N"),gText(cx+r+12,cy+4,"E"),gText(cx,cy+r+16,"S"),gText(cx-r-12,cy+4,"W")];
 for(const p of list){if(!finite(p.azimuth)||!finite(p.elevation)||p.elevation<0||p.elevation>90)continue;const a=p.azimuth*Math.PI/180,d=r*(90-p.elevation)/90;
  const x=cx+Math.sin(a)*d,y=cy-Math.cos(a)*d;
  nodes.push(gCircle(x,y,p.used?4:2.8,p.used));}
 nodes.push(gText(cx,207,"Accent = used in fix"));
 graphic(nodes,"GNSS sky plot: horizon outside, zenith at centre");
}
function spectrumGraphic(bands){
 if(!Array.isArray(bands)||bands.length!==72||!bands.every(finite)){graphic([],"Spectrum");return;}
 const x=i=>35+i*279/72,y=v=>174-Math.max(0,Math.min(1,(v+100)/100))*152,nodes=[];
 for(const db of [0,-25,-50,-75,-100])nodes.push(gLine(35,y(db),314,y(db)),gText(17,y(db)+3,String(db)));
 for(const f of [31.25,125,500,2000,8000]){const pos=x(Math.log(f/31.25)/Math.log(256)*72);nodes.push(gLine(pos,22,pos,174),gText(Math.max(38,Math.min(302,pos)),191,f>=1000?(f/1000)+"k":rounded(f,0)));}
 for(let i=0;i<bands.length;i++)nodes.push(gLine(x(i+.5),174,x(i+.5),y(bands[i]),true));
 nodes.push(gText(160,207,"Hz · logarithmic"));
 graphic(nodes,"Live spectrum amplitude dBFS versus frequency");
}
function fieldGraphic(v){
 const n=unitVector(v);if(!n){graphic([],"Magnetic field vector");return;}
 const project=p=>[160+70*(p[0]-.48*p[1]),105-70*(p[2]+.42*p[1]+.17*p[0])],center=project([0,0,0]),nodes=[];
 for(const [p,label] of [[[1,0,0],"X"],[[0,1,0],"Y"],[[0,0,1],"Z"]]){
  const a=project(p.map(x=>-x)),b=project(p);nodes.push(svgNode("line",{x1:a[0],y1:a[1],x2:center[0],y2:center[1],class:"instrument-rear"}),gLine(...center,...b),gText(b[0],b[1]-7,label));
 }
 const end=project(n);nodes.push(gLine(...center,...end,true),gCircle(...end,4,true),gCircle(...center,3));
 nodes.push(gText(160,201,"Field direction · phone axes"));
 graphic(nodes,"Magnetic field direction relative to phone axes");
}

function setupInstruments(){
 const list=$("instrument-list");if(!list)return;
 for(const [id,t] of Object.entries(instruments)){
  const b=document.createElement("button"),label=document.createElement("span"),title=document.createElement("strong"),small=document.createElement("small");
  b.type="button";b.dataset.tool=id;b.setAttribute("aria-label",readingText(id==="level"&&typeof PeaLanguage!=="undefined"&&PeaLanguage.current()==="it"?"Bubble level":t.title));title.textContent=readingText(id==="level"&&typeof PeaLanguage!=="undefined"&&PeaLanguage.current()==="it"?"Bubble level":t.title);small.textContent=readingText(t.hint);label.append(title,small);
  b.append(instrumentIcon(t.icon),label,AppIcons.svg("chevron-right"));b.addEventListener("click",()=>chooseTool(id));list.append(b);
 }
 $("instrument-back").onclick=closeTool;
 $("instrument-toggle").onclick=()=>{if(toolActive){toolWanted=false;stopTool();}else{toolPermissionPending=false;startTool();}};
 $("instrument-zero").onclick=()=>{
  if(!toolActive||!Array.isArray(toolSnapshot))return;
  const list=toolSnapshot,get=k=>toolSensor(list,k);
  if(tool==="magnetic")toolReference=magnitude(get("magnetic_field")||{});
  if(tool==="altitude")toolReference=pressureAltitude(get("pressure")?.values?.[0]);
  resetInstrumentGraphs();
  if(tool==="motion")toolPeaks={};
  if(tool==="activity")toolReference=get("step_counter")?.values?.[0]??null;
  updateToolSensors(list,toolRotation);
 };
 $("instrument-calibrate").onclick=async()=>{
  if(tool!=="sound"||!toolActive||toolSoundSamples.length<4||toolSnapshot?.clipped)return;
  const token=toolToken,referenceRms=10*Math.log10(toolSoundSamples.reduce((a,v)=>a+10**(v/10),0)/toolSoundSamples.length);
  const answer=await AppUI.ask("Enter the reference sound pressure level (dB SPL) measured by a calibrated meter in the same sound field.","",{title:"Sound calibration",maxLength:8});
  if(answer===null||tool!=="sound"||token!==toolToken||!toolActive)return;
  const db=Number(String(answer).trim());if(!String(answer).trim()||!finite(db)||db<0||db>150){toolMessage("Enter a reference from 0 to 150 dB SPL");return;}
  toolCalibration=db-referenceRms;if(toolSnapshot)updatePrivateTool(toolSnapshot);
 };
}

function setupSensorHelp(){
 setupReadingHelp();
 markHelp($("sensor-status"),"Sensor status","Sensors",()=>$("sensor-status").textContent);
 $("sensor-freeze").addEventListener("click",()=>{
  if(selectedSensor===null)return;
  sensorEnabled=!sensorEnabled;
  AppIcons.set($("sensor-freeze"),sensorEnabled?"pause":"play",sensorEnabled?"Pause sensor":"Resume sensor");
  window.PeaNative?.selectMonitorSensor?.(selectedSensor,sensorEnabled);
  if(sensorEnabled){scopeSamples=[];scopeLast=null;$("sensor-chart").replaceChildren();$("sensor-device").textContent=tr("Waiting…");}
  else $("sensor-device").textContent=tr("Paused · last reading");
 });
 $("sensor-permission").addEventListener("click",()=>window.PeaNative?.requestMonitorActivity?.());
 $("sensor-inspector-permission").addEventListener("click",()=>window.PeaNative?.requestMonitorActivity?.());
 document.addEventListener("visibilitychange",()=>{stop();if(document.hidden){if($("monitor-help").open)$("monitor-help").close();stopTool(true);}syncSensors();if(!document.hidden&&tool&&toolWanted&&hasToolPermission(tool))startTool(false);});
 window.addEventListener("pagehide",()=>{stop();sensorForeground=false;stopTool(true);syncSensors(true);});
 window.addEventListener("pageshow",()=>{sensorForeground=true;syncSensors();if(tool&&toolWanted&&hasToolPermission(tool))startTool(false);});
 $("sensor-close").addEventListener("click",()=>$("sensor-inspector").close());
 $("sensor-inspector").addEventListener("close",()=>{if(!$("sensor-inspector").open){
  if(selectedSensor!==null&&sensorActive)window.PeaNative?.selectMonitorSensor?.(selectedSensor,false);
  for(const r of sensorRows.values()){r.s={...r.s,values:null,ageMs:null,samples:0,state:"Open to measure"};r.value.textContent=sensorType(r.s)?.[1]||["Continuous","On change","One-shot","Event"][r.s.mode]||"Open";r.age.textContent="";r.age.hidden=true;}
  selectedSensor=null;scopeSamples=[];scopeLast=null;sensorEnabled=true;
  $("sensor-chart").replaceChildren();$("sensor-components").replaceChildren();$("sensor-specs").replaceChildren();$("sensor-headline").textContent="";$("sensor-device").textContent="";
 }});
 for(const a of document.querySelectorAll(".quicknav a"))a.addEventListener("click",e=>{e.preventDefault();selectPanel(a.getAttribute("href").slice(1));});
 window.peaAppBack=()=>{if(panel==="instruments-section"&&tool){closeTool();return true;}if(panel==="instruments-section")return false;selectPanel("instruments-section");return true;};
 selectPanel("instruments-section",false);
}
setupInstruments();setupSensorHelp();
