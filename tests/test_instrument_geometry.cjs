"use strict";
const assert=require("node:assert/strict"),G=require("../shared/instrument-geometry.js");
const dot=G.dot;
const flat=G.camera([0,0,9.81]);assert.deepEqual(flat.matrix,[1,0,0,1]);assert.equal(flat.flat,true);
for(const [x,y,z] of [[2,0,9.6],[-2,0,9.6],[0,2,9.6],[0,-2,9.6],[0,9.81,0],[0,0,-9.81],[3,4,8]]){
 const c=G.camera([x,y,z]);for(const v of [c.right,c.up,c.eye])assert.ok(Math.abs(Math.hypot(...v)-1)<1e-8);
 assert.ok(Math.abs(dot(c.right,c.up))<1e-8&&Math.abs(dot(c.right,c.eye))<1e-8&&Math.abs(dot(c.up,c.eye))<1e-8);
 assert.ok(c.eye[2]>=.62);
 const depth=c.project([0,0,1]);if(x)assert.equal(Math.sign(depth[0]),Math.sign(x));if(y)assert.equal(Math.sign(-depth[1]),Math.sign(y));
}
const sample=(type,values)=>({type:"android.sensor."+type,state:"Reading",ageMs:0,values});
assert.deepEqual(G.gravity([sample("gravity",[1,2,3])],1),[2,-1,3]);
const g=G.gravity([sample("rotation_vector",[Math.SQRT1_2,0,0,Math.SQRT1_2])]);assert.ok(Math.abs(g[1]-1)<1e-8&&Math.abs(g[2])<1e-8);
assert.equal(G.gravity([{...sample("gravity",[0,0,9.81]),ageMs:6000}]),null);
console.log("PASS: orthonormal instrument projection, overhead plane, signed roll/pitch, screen rotation and stale input");

for(const a of [0,Math.PI/2,Math.PI/4,-Math.PI/4]){
 assert.equal(G.vialSlope(0,0,a),0);
 assert.ok(Math.abs(G.vialSlope(Math.sin(a),-Math.cos(a),a))<1e-8);
 assert.ok(Math.abs(G.vialSlope(Math.cos(a),Math.sin(a),a)-90)<1e-5);
}
assert.equal(G.vialOffset(90,20),20);assert.equal(G.vialOffset(-90,20),-20);assert.equal(G.vialOffset(2.5,20,5),10);
console.log("PASS: fixed physical horizontal, vertical and both oblique vial axes; bounded signed bubble displacement");

const arc=G.angularArc([0,0,Math.PI]);
assert.equal(arc.speed,180);assert.equal(arc.limit,360);
assert.ok(arc.points.every(p=>Math.abs(dot(p,arc.axis))<1e-8&&Math.abs(Math.hypot(...p)-1)<1e-8));
for(const v of [[1,2,3],[-1,-2,-3],[0,0,Math.PI],[0,0,-Math.PI]]){
 const a=G.angularArc(v),p=a.points[0],q=a.points[1],c=[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
 assert.ok(dot(c,v)>0,"Right hand rule");
}
assert.equal(G.angularArc([0,0,0]).points.length,0);
assert.equal(G.angularArc(null),null);
assert.equal(G.vibrationScale([[.1,.2,-.4]],.5),.5);
assert.equal(G.vibrationScale([[1,2,-3]],4),5);
console.log("PASS: measured angular arc, signed rotation, quiet and bounded equal-axis vibration scale");

const world=G.worldCamera();
for(const v of [world.right,world.up,world.eye])assert.ok(Math.abs(Math.hypot(...v)-1)<1e-8);
assert.ok(Math.abs(dot(world.right,world.up))<1e-8&&Math.abs(dot(world.right,world.eye))<1e-8&&Math.abs(dot(world.up,world.eye))<1e-8);
assert.ok(world.project([0,0,1])[1]<0);
assert.equal(G.fieldScale([30,40,0]),100);
assert.equal(G.fieldScale([150,0,0]),200);
assert.equal(G.fieldScale([1000,0,0]),1000);
console.log("PASS: orthonormal world projection and measured magnetic scale");

const qz=a=>[0,0,Math.sin(a/2),Math.cos(a/2)];
const v=[30,40,-20],yaw=G.magneticYawAnchor(qz(Math.PI/4),qz(-Math.PI/4));
const anchored=G.multiplyQuaternion(yaw,qz(-Math.PI/4));
assert.ok(G.rotate(anchored,v).every((x,i)=>Math.abs(x-G.rotate(qz(Math.PI/4),v)[i])<1e-8));
const quarter=qz(Math.PI/2),local=G.rotate(qz(-Math.PI/2),v);
assert.ok(G.rotate(quarter,local).every((x,i)=>Math.abs(x-v[i])<1e-8));
assert.ok(Math.abs(Math.hypot(...G.rotate(quarter,v))-Math.hypot(...v))<1e-8);
console.log("PASS: fixed magnetic reference, device-to-world rotation, invariant magnitude");

for(const [pose,up] of [[[0,0,0,1],[0,0,1]],[[Math.SQRT1_2,0,0,Math.SQRT1_2],[0,1,0]],[[1,0,0,0],[0,0,-1]],[[0,Math.SQRT1_2,0,Math.SQRT1_2],[-1,0,0]]]){
 for(const rotation of [0,1,2,3]){
  const frame=G.handheldFrame(pose,rotation,null),vertical=G.rotate(frame.phone,up);
  assert.ok(Math.hypot(vertical[0],vertical[1],vertical[2]-1)<1e-8,"Gravity-aligned scene preserves actual phone tilt");
 }
}
const headingFrame=G.handheldFrame(qz(Math.PI/2));
assert.ok(Math.abs(headingFrame.phone[2])<1e-8);
assert.ok(Math.abs(headingFrame.phone[3]-1)<1e-8);
console.log("PASS: heading-following camera preserves pitch and roll including edge-on and face-down poses");

for(const v of [[50,0,0],[30,0,40],[30,0,-40],[0,50,0],[0,0,50],[0,0,-50]]){
 const d=G.fieldDisplay(v,100,98);
 assert.ok(Math.abs(d.length-49)<1e-8);
 assert.equal(d.behind,v[2]<0);
 if(!d.axial)assert.ok(Math.abs(Math.hypot(...d.offset)-49)<1e-8);
}
assert.equal(G.fieldDisplay([0,0,0],100,98),null);
assert.equal(G.fieldDisplay([0,0,-50],100,98).inclination,-90);
assert.equal(G.fieldDisplay([0,100,0],100,98).length,98);
console.log("PASS: full magnetic magnitude, azimuth, signed depth, axial limit and zero field");

for(const [delta,range] of [[0,5],[5,5],[5.01,15],[-15,15],[29,30],[60,60],[90,90],[-180,180]])assert.equal(G.compareRange(delta),range);
console.log("PASS: symmetric differential level scale includes the full signed range");
