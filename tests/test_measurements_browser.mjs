// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-appearance-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,server
from apps.notes import backend as notes
from apps.rss import backend as rss
root=pathlib.Path(sys.argv[1])
notes.DB=root/'notes.sqlite3';rss.DB=root/'rss.sqlite3'
import uuid
notes.action("folder",{"operation":"add","name":"Folder"})
folder=notes.state()["folders"][0]["id"]
n=notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Pinned fixture","folder":folder,"blocks":[{"type":"text","runs":[{"text":"Save","marks":[]}]}]})
notes.action("pin",{"id":n["id"],"pinned":True})
notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Unfiled fixture","blocks":[{"type":"text","runs":[{"text":"Close","marks":[]}]}]})

rss.action("preferences",{"foreground":0,"background":0,"images":0})
rss.save_feed({"url":"https://example.invalid/feed","title":"Settings","category":"Folder"})
with rss.db() as c:c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) SELECT id,'example','Save','https://example.invalid/article','Close',1,1 FROM feeds")
for path,name in [("/nfc/","index.html"),("/nfc/nfc.js","nfc.js"),("/nfc/nfc.css","nfc.css")]:
 server.PUBLIC[path]=server.ROOT/"android"/"assets"/"nfc"/name
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(http.server_port,flush=True)
http.serve_forever()`,dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
let browser,ws;
try{
 const port=await Promise.race([new Promise((resolve,reject)=>{server.stdout.once("data",data=>resolve(Number(data.toString().trim())));server.once("error",reject);server.once("exit",()=>reject(Error("Test server exited")));}),sleep(8000).then(()=>{throw Error("Server startup timeout");})]);
 const origin="http://127.0.0.1:"+port;
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;
 for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Browser did not start");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map(),errors=[],outside=[];
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}else if(x.method==="Runtime.exceptionThrown")errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text);else if(x.method==="Network.requestWillBeSent"&&/^https?:/.test(x.params.request.url)&&!x.params.request.url.startsWith(origin+"/"))outside.push(x.params.request.url);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 const until=async(expression,message)=>{for(let i=0;i<150;i++){if(await ev(expression))return;await sleep(40);}throw Error(message);};
 const go=async path=>{await send("Page.navigate",{url:origin+path});await until("typeof PeaLanguage!=='undefined'&&document.readyState==='complete'","Load "+path);await sleep(100);};
 const api=async(op,body={})=>await ev(`fetch("/api/notes/"+${JSON.stringify(op)},{method:"POST",headers:{"Content-Type":"application/json","X-Local-Notes":"1"},body:JSON.stringify(${JSON.stringify(body)})}).then(r=>r.json())`);
 await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.calls=[];window.PeaNative={pointsAllowed:()=>true,opticalAllowed:()=>true,acousticAllowed:()=>true,setPointSession:(kind,token,...coords)=>calls.push({kind,token,coords}),setOpticalSession:(kind,token)=>calls.push({kind,token}),setAcousticSession:(kind,token)=>calls.push({kind,token})};"});
 await go("/points/");
 await until("document.querySelector('#point-list').textContent.includes('No points')","Empty library");
 assert.equal(await ev("calls.length"),0);
 await ev("document.querySelector('#point-save').click()");
 const fix={state:"Fix",latitude:40.8,longitude:14.2,accuracy:4,captured:Date.now(),ageMs:0,distance:250,bearingTrue:1,declination:0};
 await ev("peaPointFix(calls.at(-1).token,"+JSON.stringify(fix)+")");
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"±4 m");
 await ev("document.querySelector('.point-dialog input').value='Trailhead';document.querySelector('.point-dialog button[aria-label=Save]').click()");
 await until("document.querySelector('#point-list').textContent.includes('Trailhead')","Saved waypoint");
 const p=(await api("points_list")).points[0];
 await ev("document.querySelector('.point-row button').click()");
 await until("calls.at(-1).kind==='guide'","Guidance starts");
 const guideToken=await ev("calls.at(-1).token");
 await ev("peaPointFix("+guideToken+","+JSON.stringify(fix)+")");
 const sample={type:"android.sensor.rotation_vector",state:"Reading",accuracy:3,ageMs:0,values:[0,0,0,1,.1]};
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([sample])+",0)");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),false);
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"250 m");
 sample.accuracy=1;
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([sample])+",0)");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true);
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"250 m");
 assert.equal(await ev("PointLibrary.signed(1-359)"),2);
 await ev("peaPointFix("+guideToken+","+JSON.stringify({...fix,distance:3})+")");
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"Nearby");
 await ev("peaPointBackground()");
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("peaPointFix("+guideToken+","+JSON.stringify(fix)+")");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true);
 await ev("document.querySelector('.point-dialog').close()");
 const folder=await api("point_folder_create",{name:"Trip"});
 await api("point_update",{id:p.id,name:"Renamed",folder:folder.id});
 const nid=await ev("crypto.randomUUID()");
 await api("save",{id:nid,revision:0,title:"Fixture",blocks:[{type:"point",point_id:p.id}]});
 await go("/notes/edit/?id="+nid);
 await until("document.querySelector('[data-type=point] button.block-page')?.textContent.includes('Renamed')","Current point name");
 await ev("document.querySelector('#title').value='Edited draft';document.querySelector('#title').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-type=point] button.block-page').click()");
 await until("!!document.querySelector('.point-dialog[open]')","Guidance from note");
 await ev("document.querySelector('.point-dialog').close()");
 assert.equal(await ev("document.querySelector('#title').value"),"Edited draft");
 assert.equal(await ev("location.pathname"),"/notes/edit/");
 await api("point_delete",{id:p.id});
 await go("/notes/edit/?id="+nid);
 await until("document.querySelector('[data-type=point] button.block-page')?.textContent.includes('Point unavailable')","Deleted point link");
 await go("/instruments/");
 await until("document.querySelectorAll('[data-measurement]').length===4","Experimental instruments");
 await ev("document.querySelector('[data-measurement=voice]').click()");
 assert.equal(await ev("calls.length"),0);
 await ev("document.querySelector('.measurement-dialog button[aria-label=Start]').click()");
 const voice=await ev("calls.at(-1).token");
 await ev("peaAcousticUpdate("+voice+",{state:'Measurement complete',done:true,duration:8.4,pitch:184,source:'Unprocessed',times:[0,.1,.2],trace:[0,null,1]})");
 assert.equal(await ev("document.querySelector('.measurement-result').textContent"),"8.4 s · 184 Hz");
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("document.querySelector('.measurement-dialog button[aria-label=Save]').click()");
 await until("document.querySelector('.measurement-dialog button[aria-label=Save]').hidden","Explicit save");
 assert.equal((await api("measurement_list")).length,1);
 await ev("document.querySelector('.measurement-dialog').close()");
 await ev("document.querySelector('[data-measurement=breath]').click();document.querySelector('.measurement-dialog[open] button[aria-label=Start]').click()");
 const breath=await ev("calls.at(-1).token");
 await ev("peaOpticalUpdate("+breath+",{state:'Measuring breathing',progress:.2,preview:btoa(String.fromCharCode(...new Uint8Array(9216).fill(80)))})");
 assert.equal(await ev("document.querySelector('.measurement-preview').width"),96);
 await ev("peaMeasurementBackground()");
 assert.equal(await ev("document.querySelector('.measurement-preview').width"),1);
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("peaOpticalUpdate("+breath+",{state:'Measurement complete',done:true,rate:14,cycles:7})");
 assert.equal(await ev("document.querySelector('.measurement-result').textContent"),"—");
 await ev("document.querySelector('.measurement-dialog').close()");
 await ev("document.querySelector('#measurement-saved').click()");
 await until("document.querySelector('.measurement-dialog[open]').textContent.includes('184 Hz')","Saved result library");
 assert.deepEqual(errors,[]);
 console.log("PASS: waypoint capture, guidance uncertainty, note UUID links and drafts, explicit measurement save, camera preview cleanup, late callback rejection");
}finally{
 if(ws)ws.close();if(browser)browser.kill();server.kill();await sleep(150);await fs.rm(dir,{recursive:true,force:true});
}
