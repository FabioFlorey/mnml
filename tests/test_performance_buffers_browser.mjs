import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {auditFixture} from "./browser-fixture.mjs";

const output = await fs.mkdtemp(path.join(os.tmpdir(),"mnml-performance-"));
let fixture;
try {
  fixture = await auditFixture("",output);
  const {ev,go,until} = fixture;
  await go("/device/");
  await until("!running","Initial snapshot");
  const result = await ev(`(() => {
    selectPanel("cpu-section");
    const now=Date.now();
    const series=Array.from({length:3},(_,s)=>({
      gap:35000,
      points:Array.from({length:60},(_,i)=>({t:now-885000+i*15000,v:1+s*.4+i/100})),
    }));
    const nodes=[];
    const create=document.createElementNS.bind(document);
    let count=0;
    document.createElementNS=(...args)=>{count++;return create(...args);};
    const timings=[];
    try {
      for(let i=0;i<30;i++){
        const start=performance.now();
        chart("cpu-chart",series,4," GHz");
        document.querySelector("#cpu-chart").getBoundingClientRect();
        timings.push(performance.now()-start);
        nodes.push(document.querySelector("#cpu-chart").childElementCount);
      }
    } finally {document.createElementNS=create;}
    timings.sort((a,b)=>a-b);
    return {nodes:nodes.at(-1),created:count,medianMs:timings[15]};
  })()`);
  console.log("CPU chart workload",JSON.stringify(result));
  if(process.env.MNML_PERF_BASELINE!=="1"){
    assert.ok(result.nodes<=15,JSON.stringify(result));
    assert.ok(result.created<=450,JSON.stringify(result));
    const geometry=await ev(`(() => {
      const now=Date.now();
      chart("cpu-chart",[{gap:35000,points:[
        {t:now-80000,v:1},{t:now-65000,v:2},{t:now-50000,v:null},
        {t:now-35000,v:3},{t:now-1000,v:5}
      ]}],4," GHz",[{t:now-1000}]);
      const svg=document.querySelector("#cpu-chart");
      return {
        segments:(svg.querySelector(".history-line")?.getAttribute("d").match(/M/g)||[]).length,
        dots:(svg.querySelector(".history-dot")?.getAttribute("d").match(/M/g)||[]).length,
        overflow:svg.querySelectorAll(".history-overflow").length,
        losses:svg.querySelectorAll(".ping-loss").length,
      };
    })()`);
    assert.deepEqual(geometry,{segments:2,dots:4,overflow:1,losses:1});
  }
  if(process.env.MNML_PERF_BASELINE!=="1"){
    assert.equal(await ev("statusTimer!==0&&pingTimer===0"),true);
    await ev("selectPanel('network-section');selectNetwork('latency')");
    // Prevent any real probe: mock the local endpoint with synthetic data.
    await ev(`window.fetch=new Proxy(window.fetch,{apply(target,self,args){
      if(String(args[0])==="/api/device/ping")return Promise.resolve(new Response(
        JSON.stringify({state:"reply",rttMs:12,timestamp:new Date().toISOString()})));
      return Reflect.apply(target,self,args);
    }});if(!pingEnabled)togglePing();`);
    assert.equal(await ev("pingTimer!==0"),true);
    await ev("selectNetwork('info')");
    assert.equal(await ev("pingTimer"),0);
    await ev("peaMonitorBackground()");
    assert.equal(await ev("statusTimer+pingTimer+batteryTimer"),0);
    await ev("peaMonitorForeground()");
    assert.equal(await ev("statusTimer!==0&&pingTimer===0"),true);
    await go("/tools/");
    const trimmed=await ev(`(()=>{
      const points=Array.from({length:250},(_,i)=>({t:i,v:i}));
      const original=points;
      trimTrace(points,100,200);
      const first=points[0].t,length=points.length;
      trimTrace(points,150,80);
      return {same:points===original,first,length,lastFirst:points[0].t,lastLength:points.length};
    })()`);
    assert.deepEqual(trimmed,{same:true,first:100,length:150,lastFirst:170,lastLength:80});
    console.log("PASS: foreground-only timers and in-place bounded trace eviction");
  }
  assert.deepEqual(fixture.errors,[]);
} finally {
  await fixture?.close();
  await fs.rm(output,{recursive:true,force:true});
}
