"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const context=vm.createContext({});
for(const file of ["presets.js","grading.js"])vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/media",file),"utf8"),context);
vm.runInContext("globalThis.grading=MediaGrading;globalThis.presets=MediaPresets",context);
const {transform,buildLUT,presetLUT}=context.grading,presets=context.presets;
assert.equal(presets.length,31);
assert.equal(new Set(presets.map(p=>p[0])).size,31);
const pixels=new Uint8ClampedArray([40,90,160,255,190,120,70,128,100,100,100,255,10,20,30,0]);
const apply=(values,strength=1,lut=null,source=pixels)=>{
 const result=new Uint8ClampedArray(source);transform(values,strength,lut)(result,4,1);return result;
};
assert.deepEqual(apply({}),pixels);
for(const p of presets.slice(1)){
 const lut=presetLUT(p),out=apply(p[2],1,lut);
 assert.ok(lut.table.every(Number.isFinite),p[0]+" finite LUT");
 assert.notDeepEqual(out,pixels,p[0]+" visible effect");
 assert.deepEqual(apply(p[2],0,lut),pixels,p[0]+" zero intensity");
 for(let i=3;i<out.length;i+=4)assert.equal(out[i],pixels[i]);
 if(p[3]==="Monochrome")for(let i=0;i<12;i+=4)assert.equal(out[i],out[i+1]),assert.equal(out[i+1],out[i+2]);
}
assert.ok(apply({brightness:30})[0]>pixels[0]);
assert.ok(apply({vibrance:40})[2]>pixels[2]);
// Verify the interpolation engine used internally by built-in looks.
const identity=buildLUT({},17);
assert.deepEqual(apply({},1,identity),pixels);
const halfway=apply(presets[1][2],.5,presetLUT(presets[1]));
const fullStrength=apply(presets[1][2],1,presetLUT(presets[1]));
for(let i=0;i<halfway.length;i++)assert.ok(Math.abs(halfway[i]-(pixels[i]+fullStrength[i])/2)<=1);
const flat=new Uint8ClampedArray(16*16*4);
for(let i=0;i<flat.length;i+=4)flat.set([128,128,128,255],i);
const full=new Uint8ClampedArray(flat),chunked=new Uint8ClampedArray(flat),filter=transform({grain:80,vignette:80});
filter(full,16,16);
filter(chunked.subarray(0,16*8*4),16,16,0);filter(chunked.subarray(16*8*4),16,16,8);
assert.deepEqual(full,chunked,"deterministic grain across chunks");
assert.ok(full[0]<full[(8*16+8)*4],"vignette darkens edges");
console.log("PASS: 30 looks, internal color interpolation, strength, alpha, monochrome, manual grading, deterministic grain, vignette");
