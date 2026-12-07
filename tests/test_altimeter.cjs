"use strict";
const assert=require("node:assert/strict"),Estimator=require("../apps/tools/altimeter.js");
let t=0,id=0;const e=new Estimator();
const sample=(h,dt=100)=>e.read(h,t+=dt,++id);
const noise=i=>Math.sin(i*2.7)*.09;
assert.equal(sample(100),null);
assert.equal(e.read(200,t,id),null,"Duplicate event is not a new sample");
assert.equal(sample(100.06),null);assert.equal(sample(99.96),null);
assert.equal(sample(100).change,0);
for(let i=0;i<20;i++)sample(100+noise(i));
const stable=e.output().change;
for(let i=0;i<300;i++){
 const r=sample(100+noise(i)+(i%47===0?2:0));
 assert.equal(r.change,stable,"Stationary noise and isolated spikes must not move the reading");
 assert.equal(r.tracking,false);
}
assert.ok(Math.abs(e.output().speed)<.05);
const ref=e.reference;
let r;
for(let i=0;i<50;i++){r=sample(100+(i+1)*.12+noise(i));if(i===9)assert.ok(r.change>.4&&r.tracking);}
assert.ok(r.change>5.3&&r.change<6.2);
assert.ok(r.speed>1&&r.speed<1.4);
for(let i=0;i<60;i++)r=sample(106+noise(i));
assert.ok(Math.abs(r.change-6)<.2);assert.equal(r.tracking,false);
const plateau=r.change;
for(let i=0;i<100;i++)assert.equal(sample(106+noise(i)).change,plateau);
for(let i=0;i<80;i++){r=sample(106-(i+1)*.025+noise(i));if(i===59)assert.equal(r.tracking,true,"Slow steady descent still tracks");}
assert.ok(r.change<4.4&&r.speed<-.15);
for(let i=0;i<60;i++)r=sample(104+noise(i));
assert.ok(Math.abs(r.change-4)<.2);assert.equal(r.tracking,false);
const previous=r;
assert.deepEqual(e.read(999,t-100,++id),previous,"Out of order sample ignored");
assert.deepEqual(e.read(999,t,id),previous,"Duplicate timestamp ignored");
e.interrupt();assert.equal(e.output(),null);
assert.equal(sample(107),null);assert.equal(sample(107),null);assert.equal(sample(107),null);
assert.ok(Math.abs(sample(107).change-7)<.2);
assert.equal(e.reference,ref);assert.equal(e.output().speed,null);
assert.equal(e.zero(),true);assert.equal(e.output().change,0);assert.equal(e.output().speed,null);
for(let i=0;i<40;i++)assert.equal(sample(107+noise(i)).change,0);
assert.equal(sample(108,2100),null,"Long sample gaps require fresh stabilization");
assert.equal(e.read(NaN,t+=100,++id),null);
assert.equal(e.zero(),false);
console.log("PASS: initial stabilization, 30 s stationary noise/spikes, fast climb, stable plateau, slow descent, duplicate/out-of-order, gap recovery, reference preservation and zero");
