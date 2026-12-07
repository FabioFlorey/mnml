"use strict";
const assert=require("node:assert/strict"),B=require("../apps/device/battery.js");
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=v=>v.map(x=>x/Math.hypot(...v));
function polyVolume(faces){
 let v=0;
 for(const f of faces)for(let i=1;i<f.length-1;i++)v+=dot(f[0],cross(f[i],f[i+1]))/6;
 return Math.abs(v);
}
for(const raw of [[0,1,0],[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,-1,0],[1,2,3],[-1,3,-2],[.00001,1,.00002],[.7,0,-.7]]){
 const n=unit(raw);
 for(const fill of [.001,.01,.1,.25,.5,.65,.9,.99,.999]){
  const h=B.plane(n,fill),g=B.clipped(n,h);
  assert.ok(Math.abs(B.fraction(n,h)-fill)<1e-6,"Plane fraction "+[raw,fill]);
  assert.ok(Math.abs(polyVolume([...g.faces,g.cap])/B.volume-fill)<.001,"Clipped liquid volume "+[raw,fill]);
  assert.ok(g.cap.length>=3&&g.cap.every(p=>Math.abs(dot(p,n)-h)<1e-5),"Planar surface");
  assert.ok([...g.faces,g.cap].flat().every(p=>B.contains(p)),"Contained geometry");
 }
}
const s=B.create();s.fill=.65;assert.equal(B.input(s,[0,1,0]),true);
assert.equal(B.input(s,[.001,1,0]),false);assert.equal(s.drops.length,0);
B.input(s,[.04,1,0]);assert.equal(s.drops.length,0,"Gentle motion has no droplets");
B.input(s,[.6,.8,0]);assert.ok(s.drops.length>0&&s.drops.length<=9,"Stronger motion creates bounded droplets");
const initial=s.normal.slice();assert.notDeepEqual(s.target,s.normal,"Lag");
let moving=true;
for(let i=0;i<600;i++){
 moving=B.step(s,1/60);
 assert.ok(s.drops.length<=9&&s.drops.every(d=>B.contains(d.p,d.r*Math.cbrt(d.mass))));
 const spheres=s.drops.reduce((sum,d)=>sum+4*Math.PI*d.r**3/3*d.mass,0);
 assert.ok(Math.abs(B.curvedFraction(s,B.surface(s))+spheres/B.volume-s.fill)<1e-6,"Droplets do not add charge");
}
assert.ok(s.wave.every(v=>v===0),"Propagating waves stop at equilibrium");
assert.notDeepEqual(s.normal,initial);assert.equal(moving,false);assert.equal(s.drops.length,0);assert.deepEqual(s.normal,s.target);assert.deepEqual(s.pose,[0,0,0]);
B.input(s,s.target.map(v=>-v));for(let i=0;i<360;i++)B.step(s,1/60);assert.ok(Math.hypot(...sub(s.normal,s.target))<.01,"Antipodal change settles");
for(const fill of [null,0,1]){const a=B.create();a.fill=fill;B.input(a,[0,1,0]);B.shake(a,3,[1,0,0]);assert.equal(a.drops.length,0);}
console.log("PASS: volume preservation at 90 cylindrical orientations/fills, liquid containment, gentle/strong motion, droplets, damping, opposite-pole motion and empty/full endpoints");

function sectionArea(ring){
 const p=[...ring.arc,...ring.top.slice(1,-1)];let area=0;
 for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];area+=a[1]*b[2]-a[2]*b[1];}
 return Math.abs(area)/2;
}
for(const raw of [[0,1,0],[0,0,1],[0,0,-1],[1,.0001,0],[-1,.001,.0002],[.6,.8,0],[1,2,3],[-1,3,-2],[.001,1,.0002]]){
 for(const fill of [.01,.1,.25,.5,.65,.9,.99]){
  for(const wave of [[0,0],[6,-3],[-7,2]]){
   const q=B.create();q.fill=fill;q.normal=unit(raw);q.wave=q.wave.map((_,i)=>wave[0]*Math.cos(2*Math.PI*i/(q.wave.length-1))+wave[1]*Math.sin(3*Math.PI*i/(q.wave.length-1)));
   const h=B.surface(q),g=B.fluidGeometry(q,h);
   assert.ok(Math.abs(B.curvedFraction(q,h)-fill)<1e-6,"Curved volume "+[raw,fill,wave]);
   assert.ok(g.body.concat(g.surface).flat().every(p=>B.contains(p)),"All curved mesh vertices contained");
   let measured=0;
   for(let i=1;i<g.rings.length;i++)measured+=(sectionArea(g.rings[i])+sectionArea(g.rings[i-1]))/2*(g.rings[i].x-g.rings[i-1].x);
   assert.ok(Math.abs(measured/B.volume-fill)<.004,"Actual curved mesh integrated volume "+[raw,fill,wave,measured/B.volume]);
  }
 }
}
console.log("PASS: 189 curved meniscus/wave volumes, numerical integration and cylinder containment");

// Exercise irregular display cadence and repeated real-direction impulses
// rather than relying only on a single synthetic slosh.
const restless=B.create();restless.fill=.48;B.input(restless,[0,1,0]);
let lastWaveSign=0,reversals=0,seenDrop=false,seenCurve=false;
B.shake(restless,2.4,[1,.3,0]);
for(let i=0;i<440;i++){
 const dt=[1/30,1/60,.045,.09,1/120][i%5];
 if(i<110&&i%13===0){const t=i*.23;B.input(restless,[Math.sin(t),Math.cos(t),.27]);}
 if(i<110&&i%19===0)B.shake(restless,1.8,[Math.cos(i),.3,Math.sin(i)]);
 B.step(restless,dt);
 const a=restless.wave[0],sign=Math.abs(a)>.12?Math.sign(a):0;
 if(sign&&lastWaveSign&&sign!==lastWaveSign)reversals++;
 if(sign)lastWaveSign=sign;
 seenDrop||=restless.drops.length>0;seenCurve||=Math.hypot(...restless.wave)>.4;
 assert.ok(restless.drops.length<=9&&restless.drops.every(d=>B.contains(d.p,d.r*Math.cbrt(d.mass))));
 assert.ok([...restless.normal,...restless.wave,...restless.velocity].every(Number.isFinite));
 assert.ok(Math.abs(B.curvedFraction(restless,B.surface(restless))-B.liquidFraction(restless))<1e-6);
}
assert.ok(reversals>=3&&seenDrop&&seenCurve,"Repeated impulses produce alternating waves and droplets");
assert.ok(restless.wave.every(v=>v===0));assert.ok(restless.waveVelocity.every(v=>v===0));assert.equal(restless.drops.length,0);
console.log("PASS: irregular frame cadence, repeated motion, alternating damped waves and final equilibrium");

// Verify that the approved preview does not emit from a fixed point and
// that droplets really pass through connected, detached and merging phases.
const varied=B.create();varied.fill=.65;B.input(varied,[0,1,0]);
const origins=new Set(),phases=new Set();
for(let cycle=0;cycle<6;cycle++){
 B.shake(varied,2.4,[1,.2,.25]);
 for(let i=0;i<300;i++){
  for(const d of varied.drops){
   origins.add(d.origin.map(v=>Math.round(v/4)).join(","));
   phases.add(d.phase);
   assert.ok(B.contains(d.p,d.r*Math.cbrt(d.mass))&&d.mass>=0&&d.mass<=1);
  }
  B.step(varied,1/60);
 }
}
assert.ok(origins.size>=16,"Spatially varied splash origins: "+origins.size);
assert.deepEqual([...phases].sort(),["air","jet","merge"]);
assert.equal(varied.drops.length,0);
console.log("PASS: "+origins.size+" distinct emission sites and all three droplet phases");

// Charging bubbles use real status and current, with a limited
// fallback only if the OS does not report either current field.
const charging=current=>({status:"CHARGING",current});
assert.equal(B.chargeRate(.65,{status:"DISCHARGING",current:2000000}),0);
assert.equal(B.chargeRate(.65,{status:"NOT_CHARGING",current:2000000}),0);
assert.equal(B.chargeRate(.65,{status:"FULL",current:2000000}),0);
for(const fill of [null,0,1])assert.equal(B.chargeRate(fill,charging(2000000)),0);
for(const current of [-1000000,0])assert.ok(B.chargeRate(.65,charging(current))>=10);
assert.equal(B.chargeRate(.65,{status:"CHARGING",current:-1000,current_average:840000}),B.chargeRate(.65,charging(840000)));
assert.ok(B.chargeRate(.65,charging(2200000))>B.chargeRate(.65,charging(200000)));
assert.ok(B.chargeRate(.99,charging(2200000))<B.chargeRate(.65,charging(2200000)));
assert.equal(B.chargeRate(.65,{status:"CHARGING",current_average:840000}),B.chargeRate(.65,charging(840000)));
assert.ok(B.chargeRate(.65,{status:"CHARGING"})>0);
// Temporary plugged charging pauses must not restart the plume. A
// genuine unplug/full/unknown state immediately cancels the grace.
const c0=B.chargingSample(null,{status:"CHARGING",plugged:"PLUGGED_USB",current:200000},1000);
const c1=B.chargingSample(c0,{status:"NOT_CHARGING",plugged:"PLUGGED_USB",current:0},2500);
assert.equal(c1.battery.status,"CHARGING");assert.equal(c1.graceUntil,5500);
assert.equal(B.chargingSample(c1,{status:"NOT_CHARGING",plugged:"PLUGGED_USB"},5500).battery,null);
for(const b of [{status:"DISCHARGING",plugged:"UNPLUGGED"},{status:"FULL",plugged:"PLUGGED_USB"},null])assert.equal(B.chargingSample(c1,b,2700).battery,null);
function fizzStudy(gravity,fill,current){
 const s=B.create();s.fill=fill;B.input(s,gravity);B.setCharging(s,charging(current));
 const origins=new Set();let sawRise=false,sawRipple=false,previous=new Map(),moving,peak=0,peakInward=0,peakWave=0;
 for(let i=0;i<720;i++){
  moving=B.step(s,1/60);
  const level=B.surface(s);
  for(const b of s.bubbles){
   const r=b.drawRadius??b.r;
   assert.ok(B.contains(b.p,r),"Contained gas sphere");
   assert.ok(B.freeDistance(s,b.p,level)<-r*.84,"Bubble must stay submerged");
   assert.ok(b.origin[0]>=B.inner[0]-2.41&&Math.hypot(b.origin[1],b.origin[2])+b.r<=B.inner[1]+.000001,"Positive terminal origin only");
   origins.add(b.origin.map(v=>v.toFixed(2)).join(","));
   if(previous.has(b)&&b.age>b.attach+.12&&dot(sub(b.p,previous.get(b)),s.target)>.01)sawRise=true;
  }
  peak=Math.max(peak,s.bubbles.length);peakWave=Math.max(peakWave,...s.wave.map(Math.abs));
  for(const b of s.bubbles)peakInward=Math.max(peakInward,b.origin[0]-b.p[0]);
  previous=new Map(s.bubbles.map(b=>[b,b.p.slice()]));
  sawRipple||=s.ripples.length>0;
  assert.ok(s.bubbles.length<=64&&s.ripples.length<=24);
  assert.equal(B.liquidFraction(s),fill,"Fizz does not alter charge");
 }
 const births=s.bubblesBorn,bursts=s.bubblesBurst;
 B.setCharging(s,{status:"DISCHARGING",current:-200000});
 for(let i=0;i<600;i++)moving=B.step(s,1/60);
 assert.equal(s.bubblesBorn,births,"Unplugging stops nucleation");
 assert.equal(s.bubbles.length,0);assert.equal(s.ripples.length,0);assert.equal(moving,false);
 return {births,bursts,origins:origins.size,sawRise,sawRipple,peak,peakInward,peakWave};
}
const slow=fizzStudy([0,1,0],.65,120000),fast=fizzStudy([0,1,0],.65,2200000);
assert.ok(slow.peakWave>.05&&fast.peakWave>.1&&fast.births>slow.births*2&&fast.origins>=8&&fast.bursts>0&&fast.sawRise&&fast.sawRipple,JSON.stringify({slow,fast}));
// Reproduce the actual handset gravity, 92% charge and USB current.
const phone=fizzStudy([.3307307385,.1620539853,.9297073112],.92,147812);
assert.ok(phone.peakWave>.05&&phone.births>=75&&phone.peak>=8&&phone.peakInward>=18,JSON.stringify(phone));
console.log("PASS: actual flat-phone pose at 92% and 148 mA "+JSON.stringify(phone));
const usb=fizzStudy([0,1,0],.92,200000);
assert.ok(usb.births>=35&&usb.peak>=6&&usb.peakInward>=8,JSON.stringify(usb));
assert.ok(slow.births>=35&&fast.births>=100&&fast.peak>=10,JSON.stringify({slow,fast}));
console.log("PASS: stronger terminal plume at low-current 92% charge "+JSON.stringify(usb));
const wet=fizzStudy([-1,0,0],.65,2200000),dry=fizzStudy([1,0,0],.65,2200000);
assert.ok(wet.births>0&&wet.sawRise&&wet.bursts>0,JSON.stringify(wet));assert.equal(dry.births,0);
for(const g of [[0,0,1],[0,0,-1],[.2,.9,.3872983346],[-.6,.8,0]]){
 const q=fizzStudy(g,.82,1400000);assert.ok(q.births>0&&q.sawRise,JSON.stringify({g,q}));
}
const both=B.create();both.fill=.65;B.input(both,[0,1,0]);B.setCharging(both,charging(1900000));
for(let i=0;i<120;i++)B.step(both,1/60);
B.shake(both,2.4,[1,.2,.1]);assert.ok(both.drops.length>0&&both.bubbles.length>0);
for(let i=0;i<300;i++){
 B.step(both,[.016,.031,.087][i%3]);const level=B.surface(both);
 assert.ok(both.bubbles.every(b=>B.contains(b.p,b.drawRadius??b.r)&&B.freeDistance(both,b.p,level)<0));
 const separated=both.drops.reduce((sum,d)=>sum+4*Math.PI*d.r**3/3*d.mass,0)/B.volume;
 assert.ok(Math.abs(B.curvedFraction(both,level)+separated-both.fill)<1e-6);
}
console.log("PASS: charging fizz, terminal nucleation, variable current, dry/wet orientation, buoyancy, bursts, bounded populations, unchanged charge, simultaneous slosh and stop/drain; slow "+slow.births+" vs fast "+fast.births+" births");

// Rewet while charging continuously, without any further setCharging
// calls. The dry scene can stop its frame loop and must still recover.
for(const fill of [.25,.65,.93]){
 const q=B.create();q.fill=fill;B.input(q,[0,1,0]);B.setCharging(q,charging(150000));
 for(let k=0;k<2;k++){
  B.input(q,[1,0,0]);let moving;
  for(let i=0;i<720;i++)moving=B.step(q,1/60);
  assert.equal(q.terminalWet,false,"Positive end completely dry");
  assert.equal(q.bubbles.length,0);assert.equal(moving,false,"Dry scene idles");
  const born=q.bubblesBorn;
  assert.ok(B.input(q,[0,1,0]),"Returning pose wakes dry scene");
  let firstWet=-1,firstBirth=-1;
  for(let i=0;i<300;i++){
   B.step(q,1/60);
   if(q.terminalWet&&firstWet<0)firstWet=i;
   if(q.bubblesBorn>born&&firstBirth<0)firstBirth=i;
  }
  assert.ok(firstWet>=0&&firstBirth>=firstWet&&firstBirth-firstWet<=8,JSON.stringify({fill,k,firstWet,firstBirth}));
  assert.ok(q.bubblesBorn>born+4&&q.chargeRate>0,"Rewet starts sustained fizz");
 }
}
console.log("PASS: six dry-idle-rewet cycles at 25%, 65%, 93% without any new charging telemetry");
