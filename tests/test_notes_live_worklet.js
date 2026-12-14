"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
let Processor;
const messages=[];
class Base{constructor(){this.port={postMessage:(data)=>messages.push(data),onmessage:null};}}
vm.runInNewContext(fs.readFileSync("apps/planner/live-worklet.js","utf8"),{sampleRate:16000,AudioWorkletProcessor:Base,registerProcessor:(name,p)=>{assert.equal(name,"notes-live-pcm");Processor=p;}});
const p=new Processor();
const channel=new Float32Array(128).fill(.5);
for(let i=0;i<250;i++)assert.equal(p.process([[channel]]),true);
assert.equal(messages.length,1);assert.equal(messages[0].byteLength,64000);
assert.equal(new Int16Array(messages[0])[0],16384);
p.process([[new Float32Array([1,-1,.25]),new Float32Array([1,-1,-.25])]]);
p.port.onmessage({data:"finish"});
assert.deepEqual([...new Int16Array(messages[1])],[32767,-32768,0]);
assert.equal(messages[2],"finished");assert.equal(p.process([[channel]]),false);
p.port.onmessage({data:"finish"});assert.equal(messages.length,3);
console.log("PASS: 16kHz two-second windows, mono mixing, saturation, final tail");

messages.length=0;vm.runInNewContext(fs.readFileSync("apps/planner/live-worklet.js","utf8"),{sampleRate:48000,AudioWorkletProcessor:Base,registerProcessor:(name,p)=>Processor=p});
const resampled=new Processor();
for(let i=0;i<750;i++)resampled.process([[channel]]);
assert.equal(messages.length,1);assert.equal(messages[0].byteLength,64000);
assert.equal(new Int16Array(messages[0])[31999],16384);
console.log("PASS: 48kHz fallback resampling");

messages.length=0;
const dictation=new Processor({processorOptions:{dictation:true}});
for(let i=0;i<188;i++)dictation.process([[channel]]);
assert.equal(messages.length,1);assert.equal(messages[0].byteLength,16000);
dictation.port.onmessage({data:"finish"});
assert.equal(messages[1].byteLength,42);assert.equal(messages[2],"finished");
console.log("PASS: half-second dictation frame and final resampled tail");
