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

assert.equal(G.accuracyScale(5,25),25);
assert.equal(G.accuracyScale(32,25),50);
assert.equal(G.accuracyScale(3,50),50);
console.log("PASS: fixed/expand-only accuracy scale");

assert.equal(G.accuracyScale(4,10),10);
assert.equal(G.accuracyScale(12,10),20);
assert.equal(G.accuracyScale(2,20),20);


for(const value of [-500,-10.1,-.1,0,.1,10.1,500]){
 const l=G.elevationLayout(value);
 assert.ok(l.range>=Math.abs(value));
 assert.ok(Math.abs((l.y(0)-l.y(value))-value*l.scale)<1e-8);
 assert.ok(l.current.every(([x,y])=>x>=0&&x<=320&&y>=0&&y<=280));
 assert.equal(l.current[2][1],l.y(value));
 assert.equal(Math.sign(l.y(0)-l.y(value)),Math.sign(value));
}
assert.equal(G.elevationLayout(null).current,null);
assert.equal(G.elevationLayout(1,20).range,20);
assert.equal(G.elevationLayout(10.1,5).range,20);
console.log("PASS: elevation signed displacement, bounded planes, missing data and stable scale");

for(const v of [[3,-4,12],[0,0,0],[-100,20,-7],[0,0,-9.81]]){
 const f=G.vectorFrame(v,0,20);
 assert.ok(f.valid&&f.scale>=Math.hypot(...v));
 assert.ok(Math.abs(Math.hypot(...f.point)*f.scale-Math.hypot(...v))<1e-8);
 assert.deepEqual(f.point.map(x=>Math.sign(x)),v.map(x=>Math.sign(x)));
}
assert.equal(G.vectorFrame(null,20,20).valid,false);
assert.equal(G.vectorFrame([.01,0,0],20,20).scale,20);
console.log("PASS: signed equal-scale vector geometry, magnitude, zero and missing values");

// Sensor aspect crop and image rotation must preserve native geometry.
{
 const frame=[0,0,4000,3000],image={bufferWidth:640,bufferHeight:360,crop:[0,0,640,360],rotation:90,width:180,height:320};
 const f=G.faceImageTransform(frame,image);
 assert.deepEqual(f.point(2000,1500),[90,160]);
 assert.deepEqual(f.point(0,375),[180,0]);
 assert.deepEqual(f.point(4000,2625),[0,320]);
 assert.equal(G.faceImageTransform(frame,{...image,rotation:45}),null);
 const cropped=G.faceImageTransform([0,0,640,480],{bufferWidth:640,bufferHeight:480,crop:[80,40,560,440],rotation:0,width:240,height:200});
 assert.deepEqual(cropped.point(80,40),[0,0]);
 assert.deepEqual(cropped.point(560,440),[240,200]);
 for(const rot of [0,90,180,270]){
  const t=G.faceImageTransform([0,0,640,480],{bufferWidth:640,bufferHeight:480,crop:[0,0,640,480],rotation:rot,width:rot%180?240:320,height:rot%180?320:240});
  const a=t.point(200,150),b=t.point(400,150);
  assert.ok(Math.abs(Math.hypot(a[0]-b[0],a[1]-b[1])-100)<1e-8);
 }
}
console.log("PASS: native face overlay aspect crop, buffer crop and all quarter-turn rotations");

{
 const f=G.vectorFrame([1,2,-3],0,1),P=f.camera.project;
 assert.ok(P([1,0,0])[0]>0 && P([-1,0,0])[0]<0);
 assert.ok(P([0,1,0])[1]<0 && P([0,-1,0])[1]>0);
 const {right,up,eye}=f.camera;
 const cross=[right[1]*up[2]-right[2]*up[1],right[2]*up[0]-right[0]*up[2],right[0]*up[1]-right[1]*up[0]];
 assert.ok(cross.every((v,i)=>Math.abs(v-eye[i])<1e-8)&&eye[2]>0);
}
console.log("PASS: screen-facing signed orthographic axes and right-handed basis");
