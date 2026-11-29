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
