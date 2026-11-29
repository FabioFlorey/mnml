const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../shared/ui.js"),"utf8")+"\nglobalThis.ui=AppUI;",context);
const ui=context.ui;
assert.equal(ui.formatTime(236),"3:56.000");
assert.equal(ui.formatTime(3600),"60:00.000");
assert.equal(ui.parseTime("1:23.456"),83.456);
assert.equal(ui.parseTime("1:00:00"),3600);
assert.ok(Number.isNaN(ui.parseTime("1:60")));
assert.ok(ui.nearingLimit(6*1024*1024,1024*1024,8*1024*1024));
assert.ok(!ui.nearingLimit(1024,1024,8*1024*1024));
console.log("PASS: common timestamp conversion and recording headroom");

// Deliberately pause the first Blob read to simulate navigation during
// preparation, rather than only testing the document-picker phase.
(async()=>{
 const handlers={},calls=[],native={};
 let active=null,nextId=0,failAppend=false,failFinish=false;
 native.beginExport=(name,mime,size)=>{if(active)return "";active="export-"+(++nextId);calls.push(["begin",active]);return active;};
 native.appendExport=(token,chunk)=>{calls.push(["append",token]);return active===token&&!failAppend;};
 native.finishExport=token=>{calls.push(["finish",token]);return active===token&&!failFinish;};
 native.cancelExport=token=>{calls.push(["cancel",token]);if(active===token)active=null;};
 const window={PeaNative:native,addEventListener:(name,fn)=>handlers[name]=fn};
 const ctx=vm.createContext({window,PeaNative:native,Uint8Array,Blob,btoa});
 vm.runInContext(fs.readFileSync(path.join(__dirname,"../shared/ui.js"),"utf8")+"\nglobalThis.ui=AppUI;",ctx);
 const ui=ctx.ui,blob=new Blob([new Uint8Array(300000)]);
 const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error("Export test timed out");};
 const complete=(id,ok,message)=>{if(active===id)active=null;window.peaDownloadComplete(id,ok,message);};
 let release;
 const first=ui.download({size:300000,type:"application/octet-stream",slice:()=>({arrayBuffer:()=>new Promise(r=>release=r)})},"first.bin");
 const firstId=active;
 await assert.rejects(ui.download(blob,"concurrent.bin"),/Another export/);
 handlers.pagehide();assert.equal(active,null);
 const second=ui.download(blob,"second.bin"),secondId=active;
 release(new ArrayBuffer(262144));assert.equal(await first,false);
 await until(()=>calls.some(c=>c[0]==="finish"&&c[1]===secondId));
 assert.ok(!calls.some(c=>c[0]==="append"&&c[1]===firstId));
 complete(firstId,true,"Saved.");assert.equal(active,secondId);
 complete(secondId,true,"Saved.");assert.equal(await second,true);
 failAppend=true;await assert.rejects(ui.download(blob,"append.bin"),/prepare export/);assert.equal(active,null);failAppend=false;
 failFinish=true;await assert.rejects(ui.download(blob,"finish.bin"),/open export/);assert.equal(active,null);failFinish=false;
 for(const [ok,message,result] of [[false,"Export cancelled.",false],[false,"Unable to write the selected document.",null]]){
  const job=ui.download(blob,"document.bin"),id=active;
  await until(()=>calls.some(c=>c[0]==="finish"&&c[1]===id));
  if(result===null){const failure=assert.rejects(job,/Unable to write/);complete(id,ok,message);await failure;}
  else{complete(id,ok,message);assert.equal(await job,result);}
 }
 const leaving=ui.download(blob,"leaving.bin"),id=active;
 await until(()=>calls.some(c=>c[0]==="finish"&&c[1]===id));handlers.pagehide();assert.equal(await leaving,false);
 assert.equal(active,null);complete(id,true,"Saved.");
 console.log("PASS: native export preparation cancellation, exclusivity, stale callback isolation, append/finish failure, picker cancellation and destination failure");
})().catch(error=>{console.error(error);process.exitCode=1;});
