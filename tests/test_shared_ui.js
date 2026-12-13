const loadAppUI=require("./app-ui-fixture.cjs");
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const context=vm.createContext({});
loadAppUI(context);
const ui=context.ui;
assert.equal(ui.formatTime(236),"3:56.000");
assert.equal(ui.formatTime(3600),"60:00.000");
assert.equal(ui.parseTime("1:23.456"),83.456);
assert.equal(ui.parseTime("1:00:00"),3600);
assert.ok(Number.isNaN(ui.parseTime("1:60")));
assert.ok(ui.nearingLimit(6*1024*1024,1024*1024,8*1024*1024));
assert.ok(!ui.nearingLimit(1024,1024,8*1024*1024));
console.log("PASS: common timestamp conversion and recording headroom");
// Element creation preserves the caller's text and class; formatting preserves
// the existing locale and consumer-controlled decimal precision.
const fakeDocument={documentElement:{lang:"en"},createElement:tag=>({tag,textContent:"",className:""})};
const elementContext=vm.createContext({document:fakeDocument,window:{addEventListener:()=>{}}});
fakeDocument.addEventListener=()=>{};
fakeDocument.readyState="loading";
loadAppUI(elementContext);
const common=elementContext.ui;
assert.deepEqual(common.element("span","<literal>","test"),{tag:"span",textContent:"<literal>",className:"test"});
assert.deepEqual(common.element("div"),{tag:"div",textContent:"",className:""});
assert.equal(common.formatNumber(1234.56,1),"1234.6");
assert.equal(common.formatNumber(1234.56),"1235");
fakeDocument.documentElement.lang="it";
assert.equal(common.formatNumber(-1234.56,1),"-1234,6");
console.log("PASS: common element factory and localized numeric precision");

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
 loadAppUI(ctx);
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

// The request client preserves HTTP status independently of response encoding.
// In particular, overload admission returns an empty 503 with Retry-After.
/** Verify JSON failure metadata and cancellation with and without static signal helpers. */
(async()=>{
 const requests=[],ctx=vm.createContext({AbortSignal,AbortController,DOMException,Response,clearTimeout,setTimeout});
 let respond;
 ctx.fetch=async (url,init)=>{requests.push({url,init});return respond(init);};
 loadAppUI(ctx);
 const call=(body,options)=>ctx.ui.request("Planner","save",body,options);
 respond=()=>new Response('{"ok":true}');
 assert.equal((await call({id:1})).ok,true);
 assert.equal(requests[0].url,"/api/planner/save");
 assert.equal(requests[0].init.headers["X-Local-Planner"],"1");
 assert.equal(requests[0].init.method,"POST");
 assert.equal(requests[0].init.body,'{"id":1}');
 respond=()=>new Response('{"error":"Conflict","revision":2}',{status:409});
 await assert.rejects(call({id:1}),e=>e.http===409&&e.message==="Conflict"&&e.data.revision===2&&!e.transport);
 const before=requests.length;
 respond=()=>new Response(null,{status:503,headers:{"Retry-After":"1"}});
 await assert.rejects(call({id:1},{error:"Service unavailable"}),e=>e.http===503&&e.message==="Service unavailable"&&e.retryAfter==="1"&&!e.transport);
 assert.equal(requests.length,before+1,"Never retry a mutation automatically");
 respond=()=>new Response("Forbidden",{status:403});
 await assert.rejects(call(),e=>e.http===403&&e.message==="Request failed"&&!e.transport);
 respond=()=>new Response("<html>invalid</html>");
 await assert.rejects(call(),e=>e.protocol===true&&!e.transport&&!e.http&&e.message==="Invalid server response");
 respond=()=>{throw new TypeError("fetch failed");};
 await assert.rejects(call(),e=>e.transport===true&&e.name==="TypeError"&&!e.http);
 const controller=new AbortController();controller.abort();
 respond=init=>{init.signal.throwIfAborted();};
 await assert.rejects(call(undefined,{signal:controller.signal,timeout:100}),e=>e.transport===true&&e.name==="AbortError");
 respond=init=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error("timeout signal not delivered")),1000);
  init.signal.addEventListener("abort",()=>{clearTimeout(timer);reject(init.signal.reason);},{once:true});
 });
 await assert.rejects(call(undefined,{timeout:5}),e=>e.transport===true&&e.name==="TimeoutError");
 ctx.AbortSignal={};
 await assert.rejects(call(undefined,{timeout:5}),/** Fallback deadlines preserve timeout metadata. */ e=>e.transport&&e.name==="TimeoutError");
 respond=/** Report caller cancellation before processing any data. */ init=>init.signal.throwIfAborted();
 await assert.rejects(call(undefined,{signal:controller.signal,timeout:100}),/** Fallback cancellation remains distinct from timeout. */ e=>e.transport&&e.name==="AbortError");
 respond=()=>({ok:true,status:200,headers:new Headers(),text:async()=>{throw new DOMException("Aborted","AbortError");}});
 await assert.rejects(call(),e=>e.transport===true&&e.name==="AbortError");
 console.log("PASS: JSON, HTTP status, retry metadata, malformed success, transport, abort and timeout");
})().catch(error=>{console.error(error);process.exitCode=1;});

// Scroll metadata is optional, bounded and never mirrored in another cache.
{
 const key = "mnml-view-position-v1";
 let stored = null, blocked = false, quota = false;
 const storage = {
  getItem(name) {
   assert.equal(name, key);
   if (blocked) throw Error("Storage blocked");
   return stored;
  },
  setItem(name, value) {
   assert.equal(name, key);
   if (blocked || quota) throw Error("Quota or policy");
   stored = value;
  },
 };
 const ctx = vm.createContext({sessionStorage:storage});
 loadAppUI(ctx);
 const position = ctx.ui.position;
 assert.equal(position.get("/"), null);
 assert.equal(position.put("/", {y:12}), true);
 assert.equal(position.get("/").y, 12);
 quota = true;
 assert.equal(position.put("/", {y:80}), false);
 assert.equal(position.get("/").y, 12);
 quota = false; blocked = true;
 assert.equal(position.get("/"), null);
 assert.equal(position.put("/", {y:80}), false);
 blocked = false;
 assert.equal(position.get("/").y, 12);
 stored = "[null,{},42,{\"route\":\"/\",\"value\":{\"y\":3}}]";
 assert.equal(position.get("/").y, 3);
 assert.equal(position.put("/a", {y:4}), true);
 assert.equal(JSON.parse(stored).length, 2);
 stored = "{invalid";
 assert.equal(position.get("/"), null);
 for (let i=0;i<40;i++) assert.equal(position.put("/"+i,{y:i}),true);
 assert.equal(JSON.parse(stored).length,32);
 assert.equal(position.get("/0"),null);
 assert.equal(position.get("/39").y,39);
 for (let i=0;i<40;i++) assert.equal(position.put("/large/"+i,{q:"x".repeat(3000)}),true);
 assert.ok(stored.length<=32768);
 const previous = stored;
 assert.equal(position.put("/huge",{q:"x".repeat(33000)}),false);
 assert.equal(position.put("/"+"x".repeat(4096),{y:1}),false);
 assert.equal(position.put("/bad",null),false);
 const cyclic={};cyclic.self=cyclic;
 assert.equal(position.put("/cyclic",cyclic),false);
 assert.equal(stored,previous);
 stored="x".repeat(33000);
 assert.equal(position.get("/"),null);
 console.log("PASS: optional session position, malformed/quota/blocked storage, route and serialized bounds");
}
