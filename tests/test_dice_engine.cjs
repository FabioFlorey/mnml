"use strict";
const assert=require("node:assert/strict"),E=require("../apps/games/dice-engine.js");
const sizes={4:3,6:4,8:3,10:4,12:5,20:3};
for(const sides of E.types){
 const m=E.meshes[sides];assert.equal(m.faces.length,sides);
 assert.deepEqual(Object.keys(m.tops).map(Number),Array.from({length:sides},(_,i)=>i+1));
 for(const f of m.faces){assert.equal(f.vertices.length,sizes[sides]);assert.ok(E.dot(f.n,f.center)>0);}
 for(const f of m.faces){
  const expected=sides===4?f.ids.reduce((a,id)=>a+id+1,0):f.value;
  assert.equal(f.pips.length,expected);
  for(const pip of f.pips){
   assert.ok(pip.radius>0);
   assert.ok(Math.abs(E.dot(E.sub(pip.p,f.center),f.n))<1e-8);
   for(let i=0;i<f.vertices.length;i++){
    const a=f.vertices[i],b=f.vertices[(i+1)%f.vertices.length],inside=E.unit(E.cross(f.n,E.sub(b,a)));
    assert.ok(E.dot(E.sub(pip.p,a),inside)>=pip.radius-1e-8,"Pip fits face");
   }
  }
  for(let i=0;i<f.pips.length;i++)for(let j=i+1;j<f.pips.length;j++){
   const a=f.pips[i],b=f.pips[j];assert.ok(Math.hypot(...E.sub(a.p,b.p))>=a.radius+b.radius-1e-8,"Non-overlapping pips");
  }
 }
 assert.ok(m.edges.every(e=>e.faces.length===2));
 for(let n=1;n<=sides;n++){
  const q=E.settled(sides,n,.3),top=sides===4?m.vertices[n-1]:m.faces.find(f=>f.value===n).n;
  assert.ok(E.dot(E.rotate(q,top),[0,1,0])>1-1e-8,"Selected outcome is up");
 }
 let seq=[4294967296-4294967296%sides,sides-1];
 if(4294967296%sides===0)seq.shift();
 assert.equal(E.uniform(sides,()=>seq.shift()),sides);
}
require("../apps/games/vendor/cannon-es.js");
const C=globalThis.PeaCannon;let seed=1234567;
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(const sides of E.types){
 let valid=false;
 for(let attempt=0;attempt<3&&!valid;attempt++){
  const p=E.createWorld(C,7,7,[{sides,x:0,z:0}],rand),b=p.bodies[0];
  assert.ok(b.shapes[0] instanceof C.ConvexPolyhedron);
  assert.equal(b.shapes[0].faces.length,sides);
  let state;
  for(let i=0;i<2162;i++){state=E.advance(C,p,[{sides}],rand);if(state!=="moving")break;}valid=state==="settled";
  if(valid){const d=E.readBody(b);assert.ok(Math.abs(d.y-E.height(sides,d.q))<.03);assert.ok(E.result(sides,d.q)>=1&&E.result(sides,d.q)<=sides);}
 }
 assert.ok(valid,"Settled d"+sides);
}
// Test actual convex contacts with no floor interaction during the collision.
const p=E.createWorld(C,12,12,[{sides:6,x:-1.5,z:0},{sides:6,x:1.5,z:0}],rand);
p.world.gravity.set(0,0,0);
const [a,b]=p.bodies;
for(const d of [a,b]){d.position.y=3;d.quaternion.set(0,0,0,1);d.angularVelocity.set(0,0,0);d.velocity.set(0,0,0);d.linearDamping=0;}
a.velocity.set(6,0,0);let collided=false;b.addEventListener("collide",e=>{if(e.body===a)collided=true;});
for(let i=0;i<90;i++)p.world.step(1/120);
assert.ok(collided&&b.velocity.x>0,"Convex body momentum transfer");
const w=E.createWorld(C,6,6,[{sides:6,x:1.7,z:0}],rand),d=w.bodies[0];w.world.gravity.set(0,0,0);d.position.y=3;d.velocity.set(7,0,0);d.angularVelocity.set(0,0,0);
for(let i=0;i<40;i++)w.world.step(1/120);
assert.ok(d.velocity.x<0&&d.position.x<3,"Rigid wall bounce");
const weakSeed=seed;
const weak=E.createWorld(C,7,7,[{sides:6,x:0,z:0}],rand,1.8).bodies[0];
seed=weakSeed;
const strong=E.createWorld(C,7,7,[{sides:6,x:0,z:0}],rand,4.5).bodies[0];
assert.ok(strong.velocity.length()>weak.velocity.length()*2);
assert.ok(strong.angularVelocity.length()>weak.angularVelocity.length()*2);
assert.equal(E.launchScale(100),1.7);
console.log("PASS: six convex meshes and face pips, all top outcomes, actual 3D gravity/contacts, momentum transfer, wall bounce and acceleration-dependent launch");

const coin=E.meshes[2];
assert.equal(coin.vertices.length,48);assert.equal(coin.faces.length,26);
assert.ok(coin.faces.every(f=>E.dot(f.n,f.center)>0));
assert.ok(coin.edges.every(e=>e.faces.length===2));
assert.equal(E.result(2,E.settled(2,1,0)),1);
assert.equal(E.result(2,E.settled(2,2,0)),2);
assert.equal(E.result(2,E.axis([1,0,0],Math.PI/2)),null);
const coinResults=new Set();
for(const force of [1.8,2.6,4.5]){
 let success=0;
 for(let trial=0;trial<8;trial++){
  const p=E.createWorld(C,6,6,[{sides:2,x:0,z:0}],rand,force),b=p.bodies[0];
  assert.ok(b.shapes[0] instanceof C.ConvexPolyhedron);
  let state;
  for(let i=0;i<2162;i++){state=E.advance(C,p,[{sides:2}],rand);if(state!=="moving")break;}
  if(state==="settled"){const v=E.result(2,E.readBody(b).q);assert.ok(v===1||v===2);assert.ok(b.position.y<.16);coinResults.add(v);success++;}
 }
 assert.ok(success>=2,"Coin settles for force "+force);
}
assert.deepEqual([...coinResults].sort(),[1,2]);
const coinSeed=seed;
const weakCoin=E.createWorld(C,6,6,[{sides:2,x:0,z:0}],rand,1.8).bodies[0];seed=coinSeed;
const strongCoin=E.createWorld(C,6,6,[{sides:2,x:0,z:0}],rand,4.5).bodies[0];
assert.ok(strongCoin.velocity.y>weakCoin.velocity.y*2);
assert.ok(strongCoin.angularVelocity.length()>weakCoin.angularVelocity.length()*2);
console.log("PASS: cylindrical coin convex geometry, heads and tails, invalid edge, simulated weak and strong flips");

// In-place correction must never teleport or rotate the die instantly.
const nudged=E.createWorld(C,6,6,[{sides:6,x:0,z:0}],rand).bodies[0];
const previous=E.readBody(nudged);
E.nudge(C,nudged,6,6,rand);
assert.deepEqual(E.readBody(nudged),previous);
assert.ok(nudged.velocity.length()>0);
let completed=0;
seed=1234567;
for(const [width,depth] of [[6,6],[6,9],[13,5.75]])for(const types of [[6,6,6,6],[4,8,12,20],[10,10,10,10]]){
 for(let trial=0;trial<8;trial++){
  const l=E.layout(types.length,width,depth),items=types.map((s,i)=>({sides:s,x:l.points[i].x-width/2,z:l.points[i].y-depth/2}));
  const p=E.createWorld(C,width,depth,items,rand,[1.8,2.6,4.5][trial%3]),original=p.bodies.slice();
  let state;
  for(let i=0;i<2162;i++){state=E.advance(C,p,items,rand);if(state!=="moving")break;}
  assert.deepEqual(p.bodies.map(b=>b.id),original.map(b=>b.id),"No replaced bodies");
  if(state==="settled"){completed++;assert.ok(p.bodies.every((b,i)=>E.isResting(b,items[i].sides)));}
 }
}
assert.ok(completed>=68,"At least 68 of 72 representative throws settle; observed "+completed);
console.log("PASS: "+completed+"/72 four-dice stress throws settled without replacing any bodies; correction impulse preserves pose");

const directionSeed=seed;
const item={sides:6,x:.1,z:-.2,y:E.height(6,E.settled(6,1,0)),q:E.settled(6,1,0)};
const east=E.createWorld(C,6,6,[item],rand,2.6,{x:1,z:0,lift:.35}).bodies[0];
seed=directionSeed;
const west=E.createWorld(C,6,6,[item],rand,2.6,{x:-1,z:0,lift:.35}).bodies[0];
assert.ok(east.velocity.x>0&&west.velocity.x<0&&Math.abs(east.velocity.x+west.velocity.x)<1e-8);
assert.equal(east.velocity.z,0);
assert.deepEqual(E.readBody(east).q,item.q);
assert.equal(east.position.x,item.x);
seed=directionSeed;
const north=E.createWorld(C,6,6,[item],rand,4.5,{x:0,z:-1,lift:.35}).bodies[0];
assert.ok(north.velocity.z<0&&Math.abs(north.velocity.z)>east.velocity.x);
assert.ok(east.angularVelocity.z<0&&west.angularVelocity.z>0);
console.log("PASS: opposite launch vectors, force-dependent velocity and spin, existing body pose");

// Gravity-like cap attraction is symmetric and never edits the pose.
seed=1234567;
for(const [x,z] of [[0,0],[1.6,0],[1.6,1.6]])for(const angle of [Math.PI/2-.15,Math.PI/2,Math.PI/2+.15]){
 const q=E.axis([0,0,1],angle),item={sides:2,x,z,q,y:E.height(2,q)},p=E.createWorld(C,6,6,[item],rand),b=p.bodies[0];
 b.position.set(x,item.y+.001,z);b.quaternion.set(q[1],q[2],q[3],q[0]);b.velocity.setZero();b.angularVelocity.setZero();
 const pose=E.readBody(b);assert.ok(E.settleCoin(C,b,6,6,rand));assert.deepEqual(E.readBody(b),pose);
 let state;for(let i=0;i<2162;i++){state=E.advance(C,p,[item],rand);if(state!=="moving")break;}
 assert.equal(state,"settled");assert.ok(p.elapsed<4);assert.ok(b.position.y<.16);
}
for(const v of [1,2]){
 const q=E.settled(2,v,0),p=E.createWorld(C,6,6,[{sides:2,x:0,z:0}],rand),b=p.bodies[0];
 b.position.set(0,.12,0);b.quaternion.set(q[1],q[2],q[3],q[0]);b.velocity.setZero();b.angularVelocity.setZero();
 assert.equal(E.settleCoin(C,b,6,6,rand),false);
 b.position.y=3;assert.equal(E.settleCoin(C,b,6,6,rand),false);
}
let coinSettled=0;
seed=1234567;
for(let i=0;i<36;i++){
 const q=E.settled(2,i%2+1,0),item={sides:2,x:0,z:0,q,y:.12},p=E.createWorld(C,6,6,[item],rand,[1.8,2.6,4.5][i%3],{x:Math.cos(i),z:Math.sin(i),lift:.35});
 let state;for(let j=0;j<2162;j++){state=E.advance(C,p,[item],rand);if(state!=="moving")break;}
 if(state==="settled")coinSettled++;
}
assert.ok(coinSettled>=34,"Directional flips settle: "+coinSettled);
console.log("PASS: nine rim/wall/corner landings, both flat faces undisturbed, "+coinSettled+"/36 directional flips settled");

// Directional launches have a higher horizontal gain, independent of
// the measured gesture strength. Stress both modes at three strengths.
let directionalSettled=0,wallHits=0,pairHits=0;
seed=1234567;
for(const [width,depth] of [[6,6],[6,9],[13,5.75]])for(const types of [[6,6,6,6],[4,8,12,20],[10,10,10,10],[2]]){
 for(let i=0;i<8;i++){
  const l=E.layout(types.length,width,depth),items=types.map((s,j)=>{const q=E.settled(s,1,0);return {sides:s,x:l.points[j].x-width/2,z:l.points[j].y-depth/2,y:E.height(s,q),q};});
  const force=[1.8,2.6,4.5][i%3],direction={x:Math.cos(i),z:Math.sin(i),lift:.35};
  const p=E.createWorld(C,width,depth,items,rand,force,direction);
  for(const b of p.bodies){
   const speed=Math.hypot(b.velocity.x,b.velocity.z);
   assert.ok(speed>=4.5*E.launchScale(force)*(types[0]===2?.65:1)*2.3-1e-8);
   assert.ok(speed<=7.5*E.launchScale(force)*(types[0]===2?.65:1)*2.3+1e-8);
   b.addEventListener("collide",e=>{if(e.body.mass===0&&Math.abs(e.body.position.x)+Math.abs(e.body.position.z)>0)wallHits++;if(e.body.mass>0)pairHits++;});
  }
  let state;for(let j=0;j<2162;j++){state=E.advance(C,p,items,rand);if(state!=="moving")break;}
  if(state==="settled")directionalSettled++;
 }
}
assert.ok(directionalSettled>=92);
assert.ok(wallHits>0&&pairHits>0);
console.log("PASS: boosted horizontal launch, "+directionalSettled+"/96 directional throws settled; wall and body collisions observed");

// Each supplied answer is reachable once in the 20-value mapping.
const expectedBallAnswers=[
 "It is certain","It is decidedly so","Without a doubt","Yes definitely","You may rely on it",
 "As I see it, yes","Most likely","Outlook good","Yes","Signs point to yes",
 "Reply hazy, try again","Ask again later","Better not tell you now","Cannot predict now","Concentrate and ask again",
 "Don't count on it","My reply is no","My sources say no","Outlook not so good","Very doubtful"
];
assert.deepEqual(E.ballAnswers,expectedBallAnswers);
for(let i=0;i<20;i++)assert.equal(E.ballAnswer(()=>i),expectedBallAnswers[i]);
let samples=[4294967295,19];
assert.equal(E.ballAnswer(()=>samples.shift()),"Very doubtful");
assert.equal(samples.length,0);
assert.ok(E.ballLines.every(line=>line.every(v=>Math.abs(Math.hypot(...v)-E.ballRadius)<1e-8)));
let ballSettled=0;
seed=1234567;
for(const force of [1.8,2.6,4.5])for(let i=0;i<12;i++){
 const item={sides:0,x:0,z:0,q:[1,0,0,0],y:E.ballRadius},p=E.createWorld(C,6,6,[item],rand,force,{x:Math.cos(i),z:Math.sin(i),lift:.35});
 assert.ok(p.bodies[0].shapes[0] instanceof C.Sphere);
 assert.ok(p.bodies[0].velocity.x*Math.cos(i)+p.bodies[0].velocity.z*Math.sin(i)>0);
 let state;for(let j=0;j<2162;j++){state=E.advance(C,p,[item],rand);if(state!=="moving")break;}
 if(state==="settled")ballSettled++;
}
assert.equal(ballSettled,36);
console.log("PASS: all 20 exact answers, unbiased uint32 selection, spherical geometry and 36/36 directional ball throws");

// Continuous input must preserve object identity and pose, bound speed,
// and prevent a terminal state while impulses keep arriving.
for(const sides of [0,2,6]){
 const q=E.settled(sides,1,0),item={sides,x:0,z:0,q,y:E.height(sides,q)},p=E.createWorld(C,6,6,[item],rand,2.6,{x:1,z:0,lift:.35}),b=p.bodies[0];
 for(let i=0;i<30;i++){
  const pose=E.readBody(b);
  E.energize(C,p,[item],rand,4.5,{x:Math.cos(i),z:Math.sin(i),lift:.35});
  assert.equal(p.bodies[0],b);
  assert.deepEqual(E.readBody(b),pose);
  assert.ok(Math.hypot(b.velocity.x,b.velocity.z)<=30+1e-8);
  assert.ok(b.angularVelocity.length()<=55+1e-8);
  assert.equal(p.elapsed,0);
  for(let j=0;j<24;j++){assert.equal(E.advance(C,p,[item],rand),"moving");assert.ok(Number.isFinite(b.position.y),"Finite continuous physics");}
 }
 let state;for(let i=0;i<2162;i++){state=E.advance(C,p,[item],rand);if(state!=="moving")break;}
 assert.equal(state,"settled","Continuous "+sides+" settles after input stops");
}
const airborneItem={sides:2,x:0,z:0,q:E.settled(2,1,0),y:.12};
const airborne=E.createWorld(C,6,6,[airborneItem],rand),airborneBody=airborne.bodies[0];
airborneBody.position.y=4;airborneBody.velocity.y=-2;
E.energize(C,airborne,[airborneItem],rand,4.5,{x:1,z:0,lift:1});
assert.equal(airborneBody.velocity.y,-2,"No extra lift in mid-air");
const phrase="It is certain";
assert.equal(E.scrambleText(phrase,phrase.length,()=>0),phrase);
assert.equal(E.scrambleText(phrase,0,()=>0),"00 00 0000000");
assert.equal(E.scrambleText(phrase,5,()=>0),"It is 0000000");
console.log("PASS: sustained impulses on all three modes without replacing bodies, settle after release, and progressive glyph locking");

{
 const E=require("../apps/games/dice-engine.js");
 assert.equal(E.ballWindow.length,72);
 for(const p of E.ballWindow)assert.ok(Math.abs(Math.hypot(...p)-E.ballRadius)<1e-10,"Triangle vertices lie on sphere");
 for(const phrase of E.ballAnswers){
  const layout=E.ballTextLayout(phrase,(text,size)=>text.length*size*.62);
  assert.equal(layout.map(x=>x.text).join(" "),phrase);
  for(const l of layout)assert.ok(l.text.length*l.size*.62<=2*(E.windowWidth(l.y+l.size*.53)-.065)+1e-8);
 }
 console.log("PASS: spherical triangle boundary and complete fitted answers");
}

// Both launch paths retain position and orientation exactly, including the
// rendered 8-ball pose. Uniform wheel outcomes agree with the pointer.
for(const sides of [0,2,...E.types]){
 const q=E.settled(sides,1,.43),item={sides,q,x:.24,z:-.33,y:E.height(sides,q)};
 for(const direction of [null,{x:.6,z:.8,lift:.35}]){
  const sim=E.createWorld(C,7,7,[item],rand,2.6,direction),body=E.readBody(sim.bodies[0]);
  assert.deepEqual(body.q,item.q);assert.equal(body.x,item.x);assert.equal(body.z,item.z);assert.equal(body.y,item.y);
 }
}
for(const draw of [0,1,1234567,1073741824,2147483648,3221225472,4294967295]){
 for(const sign of [-1,1]){
  const start=1.234,plan=E.spinnerTarget(start,()=>draw,sign,2.6);
  const target=draw/4294967296*2*Math.PI;
  const error=Math.atan2(Math.sin(plan.angle-target),Math.cos(plan.angle-target));
  assert.ok(Math.abs(error)<1e-10);
  assert.equal(E.spinnerDegrees(plan.angle),Math.round(draw/4294967296*360)%360);
  assert.ok(sign*(plan.angle-start)>2*Math.PI*2);
 }
}
console.log("PASS: button and directional launches preserve displayed pose; continuous uniformly sampled bottle angle and both spin directions");

// All Chance renderers use the same unmirrored, orthonormal overhead camera.
const flat=E.overheadCamera();
assert.deepEqual(flat.right,[1,0,0]);assert.deepEqual(flat.up,[0,0,-1]);assert.deepEqual(flat.eye,[0,1,0]);
for(const [r,p] of [[30,0],[-30,0],[0,30],[0,-30],[35,-40],[89,89]]){
 const c=E.overheadCamera(r,p);
 for(const v of [c.right,c.up,c.eye])assert.ok(Math.abs(Math.hypot(...v)-1)<1e-10);
 assert.ok(E.dot(E.cross(c.right,c.up),c.eye)>1-1e-10);
 for(const [v,target] of [[[1,0,0],c.right],[[0,1,0],c.up],[[0,0,1],c.eye]])assert.ok(E.dot(E.rotate(c.pose,v),target)>1-1e-10);
 if(r)assert.equal(Math.sign(c.right[1]),Math.sign(r));
 if(p)assert.equal(Math.sign(-c.up[1]),Math.sign(p));
 assert.ok(c.eye[1]>0);
}
console.log("PASS: shared overhead camera, correct directional axes, right-handed projection and ball reading pose");

// A pixel locks permanently once its resolution threshold is reached.
for(const target of [true,false]){
 let firstMismatch=false;
 for(let y=0;y<20;y++)for(let x=0;x<20;x++){
  assert.equal(E.ballPixel(x,y,target,1,1),target);
  assert.equal(E.ballPixel(x,y,target,1,999),target);
  if(E.ballPixel(x,y,target,0,1)!==target)firstMismatch=true;
  const locked=E.ballPixel(x,y,target,.999,1);
  if(locked!==target)assert.equal(E.ballPixel(x,y,target,1,2),target);
 }
 assert.ok(firstMismatch,"Initial field differs from final glyph mask");
}
assert.ok(E.ballTextLayout("Yes",(text,size)=>text.length*size*.62)[0].size>.25,"Short answers use more of the triangle");
console.log("PASS: pixel noise resolves into a stable mask and short answers fill the triangle");

// Coin trajectory on its physical support plane; no penetration at any
// orientation, exact endpoints, and bounded directed landing.
for(const chosen of [1,2]){
 const start=[0,E.height(2,E.settled(2,1,-.28)),0],plan={from:0,target:(chosen===1?6:7)*Math.PI,chosen,start,end:[.28,0],lift:2};
 const first=E.coinFlight(plan,0),last=E.coinFlight(plan,1);
 assert.ok(Math.abs(first.y-start[1])<1e-8);
 assert.ok(Math.abs(last.y-E.height(2,last.q))<1e-8);
 assert.equal(E.result(2,last.q),chosen);
 assert.ok(Math.abs(last.x-.28)<1e-8);
 let peak=0;for(let i=0;i<=200;i++){const p=E.coinFlight(plan,i/200);assert.ok(p.y>=E.height(2,p.q)-1e-9);peak=Math.max(peak,p.y-E.height(2,p.q));}
 assert.ok(peak>.8);
}
console.log("PASS: coin plane launch, multi-turn flight, contact and exact landed face");

// The fixed playfield camera must contain every corner of the entire
// launch envelope for both phone orientations and extreme tilt.
for(const [w,h] of [[320,550],[700,230],[760,720]]){
 for(const [roll,pitch] of [[0,0],[45,0],[0,45],[55,-55],[-60,20]]){
  const c=E.overheadCamera(roll,pitch);
  const a=E.playfieldView(w,h,c.right,c.up,4.2,4.2,6.1,Math.min(w,h)*.145);
  for(const x of [-2.1,2.1])for(const z of [-2.1,2.1])for(const y of [0,6.1]){
   const X=a.x+E.dot([x,y,z],c.right)*a.scale,Y=a.y-E.dot([x,y,z],c.up)*a.scale;
   assert.ok(X>=11.99&&X<=w-11.99&&Y>=11.99&&Y<=h-11.99,"Flight envelope inside view");
  }
  assert.ok(a.scale<=Math.min(w,h)*.145+1e-8);
 }
}
const impactPlan={from:0,target:6*Math.PI,chosen:1,start:[0,.12,0],end:[.2,0],lift:3};
const contact=E.coinFlight(impactPlan,.82),rebound=E.coinFlight(impactPlan,.88),landed=E.coinFlight(impactPlan,1);
assert.ok(Math.abs(contact.y-E.height(2,contact.q))<1e-8);
assert.ok(rebound.y>E.height(2,rebound.q));
assert.ok(Math.abs(landed.y-E.height(2,landed.q))<1e-8);
assert.equal(E.result(2,landed.q),1);
console.log("PASS: fixed launch envelope for all camera tilts, contact, rebound and stable final pose");

// Torque follows the lever arm and tangential velocity, not just swipe X.
{
 const flat=E.overheadCamera(),near=[0,-.7],far=[0,.7],right=[4,0],left=[-4,0];
 const cw=E.bottleImpulse(0,flat,near,right);
 assert.ok(cw>0);
 assert.ok(Math.abs(E.bottleImpulse(0,flat,near,left)+cw)<1e-10);
 assert.ok(Math.abs(E.bottleImpulse(0,flat,far,right)+cw)<1e-10);
 assert.equal(E.bottleImpulse(0,flat,near,[0,4]),0);
 assert.equal(E.bottleImpulse(0,flat,[0,0],right),0);
 assert.ok(E.bottleImpulse(0,flat,near,[8,0])>cw);
 assert.ok(E.bottleImpulse(0,flat,[0,-.25],right)<cw);
 for(const angle of [0,.5,1.7,3.8,5.9])for(const [r,p] of [[0,0],[32,-20],[-45,42]]){
  const c=E.overheadCamera(r,p),s=Math.sin(angle),k=Math.cos(angle);
  const pos=[.7*s,.215,-.7*k],vel=[4*k,0,4*s];
  const point=[E.dot(pos,c.right),-E.dot(pos,c.up)],v=[E.dot(vel,c.right),-E.dot(vel,c.up)];
  assert.ok(Math.abs(E.bottleImpulse(angle,c,point,v)-cw)<1e-9,"Tilt and rotation invariant torque");
 }
 assert.equal(E.bottleImpulse(0,flat,near,[1e5,0]),E.bottleMaxSpeed);
 for(const velocity of [-18,-5,0,5,18]){
  const start=.37,elapsed=Math.abs(velocity)/E.bottleFriction,end=E.bottleStep(start,velocity,100);
  assert.equal(end.velocity,0);
  assert.ok(Math.abs(Math.atan2(Math.sin(end.angle-start-velocity*elapsed/2),Math.cos(end.angle-start-velocity*elapsed/2)))<1e-10);
  let state={angle:start,velocity};
  for(let i=0;i<500;i++)state=E.bottleStep(state.angle,state.velocity,.016);
  assert.ok(Math.abs(Math.atan2(Math.sin(state.angle-end.angle),Math.cos(state.angle-end.angle)))<1e-8);
  assert.equal(state.velocity,0);
 }
 assert.ok(E.bottleStep(0,10,.1).velocity<10);
 console.log("PASS: signed lever-arm torque, push speed, radial force, tilted projection, bounded momentum, friction and frame-rate independence");
}
