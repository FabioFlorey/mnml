const assert=require("node:assert/strict"),D=require("../apps/instruments/dipole.js");
const K=[240,240,160,120,0],cm=10,w=320,h=240;
function frame(turn=0){
 const a=new Uint8Array(w*h).fill(230),s=12,ox=110,oy=70;
 for(let y=0;y<84;y++)for(let x=0;x<84;x++){
  let u=Math.floor(x/s),v=Math.floor(y/s);
  for(let k=0;k<turn;k++)[u,v]=[v,6-u];
  a[(oy+y)*w+ox+x]=D.pattern[v][u]?20:230;
 }
 return a;
}
for(let turn=0;turn<4;turn++){
 const c=D.detect(frame(turn),w,h);assert.ok(c,"Find all four marker rotations");
 const p=D.pose(c,K,cm);assert.ok(p,"Recover metric pose");
 assert.ok(Math.abs(p.position[2]+240*10/83)<.001);
 const first=[[110,70],[193,70],[193,153],[110,153]][turn];
 assert.deepEqual(c[0],first);
}
assert.equal(D.detect(new Uint8Array(w*h).fill(100),w,h),null);
const fake=frame();for(let y=94;y<130;y++)for(let x=134;x<170;x++)fake[y*w+x]=20;
assert.equal(D.detect(fake,w,h),null);
const known=[1.2,-2.5,2],moment=[8000,4000,16000],background=[22,-18,41],obs=[];
for(const z of [-8,-12,-16])for(const x of [-8,-4,0,4,8])for(const y of [-8,-4,0,4,8]){
 const p=[x,y,z];obs.push({p,b:D.field(p,known,moment).map((v,i)=>v+background[i]+.2*Math.sin(obs.length*4+i))});
}
const f=D.fit(obs);
assert.ok(!f.reason,JSON.stringify(f));
assert.ok(Math.hypot(...f.source.map((v,i)=>v-known[i]))<.15,JSON.stringify(f));
assert.ok(Math.abs(f.orientation.reduce((s,v,i)=>s+v*moment[i]/Math.hypot(...moment),0)-1)<.001);
assert.ok(f.validation<.3);
assert.ok(Math.hypot(...f.background.map((v,i)=>v-background[i]))<.3);
assert.equal(D.fit(obs.slice(0,20)).reason,"Collect more positions");
assert.equal(D.fit(obs.map(o=>({...o,b:background}))).reason,"Magnetic variation too small");
assert.equal(D.fit(obs.map((o,i)=>({...o,p:[i,i,i]}))).reason,"Scan wider and at two heights");
assert.ok(D.fit(obs.map((o,i)=>({...o,b:o.b.map((v,j)=>v+20*Math.sin(i*12.3+j*9.1))}))).reason);
const flat=obs.filter(o=>o.p[2]===-8);
assert.equal(D.fit(flat).reason,"Scan wider and at two heights");
const q=[Math.SQRT1_2,0,0,Math.SQRT1_2];
assert.ok(Math.abs(D.rotate(q,[0,1,0])[2]-1)<1e-8);
console.log("PASS: marker identity/orientation, metric pose, vector rotation, 3D dipole and uniform background recovery, held-out residual, degenerate/weak/noisy scan rejection");
