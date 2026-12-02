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
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--autoplay-policy=no-user-gesture-required","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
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
 await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.calls=[];window.meshPermission=false;window.meshBluetooth='on';window.PeaNative={morseAllowed:()=>true,morseAvailable:()=>true,morseStart:(token,receive,text,sound,hz)=>calls.push({kind:'morse-start',token,receive,text,sound,hz}),morseStop:()=>calls.push({kind:'morse-stop'}),meshAllowed:()=>meshPermission,meshBluetoothState:()=>meshPermission?meshBluetooth:\"permission\",requestMeshBluetooth:()=>calls.push({kind:\"mesh-enable-bluetooth\"}),requestMeshPermission:()=>calls.push({kind:'mesh-permission'}),meshPrepare:token=>calls.push({kind:'mesh-prepare',token}),meshTrustTap:(fp,room)=>calls.push({kind:'mesh-trust-tap',fp,room}),meshCreateGroup:selected=>calls.push({kind:'mesh-group',selected}),meshAcceptInvitation:id=>calls.push({kind:'mesh-accept-invite',id}),meshDeclineInvitation:id=>calls.push({kind:'mesh-decline-invite',id}),meshLeaveGroup:id=>calls.push({kind:'mesh-leave-group',id}),meshRemoveContact:fp=>calls.push({kind:'mesh-remove-contact',fp}),meshStart:()=>calls.push({kind:'mesh-start'}),meshStop:()=>calls.push({kind:'mesh-stop'}),meshNfc:(mode,type,recipient,token,request)=>calls.push({kind:'mesh-nfc',mode,type,recipient,token,request}),meshSend:(text,recipient,reply,mime,media)=>calls.push({kind:'mesh-send',text,recipient,reply,mime,media}),meshPick:(kind,token)=>calls.push({kind:'mesh-pick',type:kind,token}),meshCapture:(kind,token)=>calls.push({kind:'mesh-capture',type:kind,token}),meshDeleteForMe:(id,room)=>calls.push({kind:'mesh-delete',id,room}),monitorToolAllowed:()=>true,pointsAllowed:()=>true,opticalAllowed:()=>true,acousticAllowed:()=>true,setHeartSession:(duration,token)=>calls.push({kind:'heart',duration,token}),setMonitorTool:(kind,token)=>calls.push({kind,token}),setPointSession:(kind,token,...coords)=>calls.push({kind,token,coords}),setOpticalSession:(kind,token)=>calls.push({kind,token}),setAcousticSession:(kind,token)=>calls.push({kind,token})};"});
 await go("/");
 assert.equal(await ev("!!document.querySelector('.app-index a[href=\"/points/\"]')"),false,"Points is not a launcher app");
 await go("/instruments/");
 await until("!!document.querySelector('[data-toolkit=navigation]')","Navigation in Instruments");
 await ev("document.querySelector('[data-toolkit=navigation]').click();document.querySelector('[data-toolkit-mode=points]').click()");
 await until("location.pathname==='/points/'&&typeof PointLibrary!=='undefined'","Open Points");
 assert.equal(await ev("document.querySelector('header .brand').getAttribute('href')"),"/instruments/");
 await until("document.querySelector('#point-list').textContent.includes('No points')","Empty library");
 assert.equal(await ev("calls.length"),0);
 assert.equal(await ev("document.querySelector('.point-navigation [aria-current=page]').textContent"),"Points");
 await ev("document.querySelector('.point-navigation button[data-route*=gps]').click()");
 await until("location.pathname==='/instruments/'&&document.querySelector('[data-toolkit-mode=gps][aria-pressed=true]')","Return directly to GPS");
 await ev("document.querySelector('[data-toolkit-mode=points]').click()");
 await until("location.pathname==='/points/'&&typeof PointLibrary!=='undefined'","Return to Points");
 await until("document.querySelector('#point-list').textContent.includes('No points')","Points library restored");

 await ev("document.querySelector('#point-save').click()");
 const fix={state:"Fix",latitude:40.8,longitude:14.2,accuracy:4,captured:Date.now(),ageMs:0,distance:250,bearingTrue:1,declination:0};
 assert.equal(await ev("!!document.querySelector('.point-view')&&!document.querySelector('dialog[open]')&&document.querySelector('main').hidden"),true,"Save is a dedicated view");
 await ev("peaPointFix(calls.at(-1).token,"+JSON.stringify({...fix,accuracy:38})+")");
 assert.equal(await ev("document.querySelector('.point-view button[aria-label=Save]').disabled"),true,"Reject inaccurate position");
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"±38 m");
 await ev("peaPointFix(calls.at(-1).token,"+JSON.stringify({...fix,ageMs:3100})+")");
 assert.equal(await ev("document.querySelector('.point-view button[aria-label=Save]').disabled"),true,"Reject stale fix");
 await ev("peaPointFix(calls.at(-1).token,"+JSON.stringify(fix)+")");
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"±4 m");
 await ev("document.querySelector('.point-view input').value='Trailhead';document.querySelector('.point-view button[aria-label=Save]').click()");
 await until("document.querySelector('#point-list').textContent.includes('Trailhead')","Saved waypoint");
 const p=(await api("points_list")).points[0];
 await ev("document.querySelector('.point-row button').click()");
 await until("calls.at(-1).kind==='guide'","Guidance starts");
 const guideToken=await ev("calls.at(-1).token");
 assert.equal(await ev("!!document.querySelector('.point-view')&&!document.querySelector('dialog[open]')&&document.querySelector('main').hidden"),true,"Guide is a dedicated view");

 const visibleCompass="(()=>{const r=document.querySelector('.point-compass').getBoundingClientRect();return r.width>0&&r.height>0})()";
 assert.equal(await ev(visibleCompass),true,"Compass housing exists before GPS");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true);
 const magnetic={type:"android.sensor.rotation_vector",state:"Reading",accuracy:3,ageMs:0,values:[0,0,0,1,.1]};
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([magnetic])+",0)");
 assert.equal(await ev("document.querySelector('.point-dial').getAttribute('visibility')"),"visible","Magnetic compass works before GPS");
 assert.equal(await ev("document.querySelector('.point-reference').textContent"),"Magnetic north");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true);

 await ev("peaPointFix("+guideToken+","+JSON.stringify(fix)+")");
 const sample={type:"android.sensor.rotation_vector",state:"Reading",accuracy:3,ageMs:0,values:[0,0,0,1,.1]};
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([sample])+",0)");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),false);
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"250 m");
 assert.equal(await ev("document.querySelector('.point-reference').textContent"),"True north");
 await ev("peaPointFix("+guideToken+","+JSON.stringify({...fix,accuracy:25})+")");
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"—");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true);
 assert.match(await ev("document.querySelector('.point-accuracy').textContent"),/25 m/);
 await ev("peaPointFix("+guideToken+","+JSON.stringify(fix)+")");
 // Full attitude: pitch/roll through vertical, both landscape rotations,
 // and heading from raw gravity + magnetometer when fusion is unavailable.
 const quat=(axis,d)=>[...axis.map(v=>v*Math.sin(d*Math.PI/360)),Math.cos(d*Math.PI/360)];
 const mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
 for(const rotation of [0,1,2,3])for(const axis of [[1,0,0],[0,1,0],[Math.SQRT1_2,Math.SQRT1_2,0]])for(const tilt of [-90,-65,0,30,65,90]){
  const pose=mul(mul(quat([0,0,1],-37),quat(axis,tilt)),quat([0,0,1],-90*rotation));
  const q={...sample,values:[...pose,.1]};
  const h=await ev("PointLibrary.heading("+JSON.stringify([q])+","+rotation+")");
  assert.ok(Math.abs(h-37)<.00001,"Tilt/rotation "+rotation+" "+tilt+" "+h);
 }
 const invRot=(q,v)=>{const a=[-q[0],-q[1],-q[2],q[3]],r=mul(mul(a,[...v,0]),q);return r.slice(0,3)};
 for(const tilt of [0,45,90]){
  const q=mul(quat([0,0,1],-37),quat([1,0,0],tilt));
  const g={type:"android.sensor.gravity",state:"Reading",ageMs:0,values:invRot(q,[0,0,9.80665]),accuracy:3};
  const m={type:"android.sensor.magnetic_field",state:"Reading",ageMs:0,values:invRot(q,[0,40,-20]),accuracy:3};
  const h=await ev("PointLibrary.heading("+JSON.stringify([g,m])+",0)");
  assert.ok(Math.abs(h-37)<.00001,"Upright magnetic fallback "+h);
 }

 assert.equal(await ev("document.querySelector('.point-arrow').style.transform"),"rotate(1deg)");
 assert.equal(await ev("document.querySelector('.point-instruction').textContent"),"Walk straight");
 assert.equal(await ev("PointLibrary.walkingInstruction(90)"),"Turn right 90°");
 assert.equal(await ev("PointLibrary.walkingInstruction(-90)"),"Turn left 90°");
 assert.equal(await ev("PointLibrary.walkingInstruction(180)"),"Turn around");
 // Crossing north uses a two-degree short arc, not a full rotation.
 const northAngle=d=>({...sample,values:[0,0,-Math.sin(d*Math.PI/360),Math.cos(d*Math.PI/360),.1]});
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([northAngle(359)])+",0)");
 const from=await ev("parseFloat(document.querySelector('.point-arrow').style.transform.slice(7))");
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([northAngle(1)])+",0)");
 const to=await ev("parseFloat(document.querySelector('.point-arrow').style.transform.slice(7))");
 assert.ok(Math.abs((to-from)+2)<.01,"Short arc across north");
 for(const [w,h] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});await sleep(100);
  assert.equal(await ev(visibleCompass),true);
  assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth+1"));
 }
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});await sleep(100);

 sample.accuracy=1;
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([sample])+",0)");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true);
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"250 m");
 assert.equal(await ev("PointLibrary.signed(1-359)"),2);
 assert.equal(await ev(visibleCompass),true,"Unreliable heading leaves shell visible");
 assert.equal(await ev("document.querySelector('.point-dial').getAttribute('visibility')"),"hidden");
 const gravity={type:"android.sensor.gravity",state:"Reading",ageMs:0,values:[0,0,9.81],accuracy:3};
 const mag={type:"android.sensor.magnetic_field",state:"Reading",ageMs:0,values:[0,40,-20],accuracy:3};
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([sample,gravity,mag])+",0)");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),false,"Reliable magnetic fallback");
 mag.accuracy=1;
 await ev("peaPointHeading("+guideToken+","+JSON.stringify([sample,gravity,mag])+",0)");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true,"Reject unreliable fallback");

 await ev("peaPointFix("+guideToken+","+JSON.stringify({...fix,distance:3})+")");
 assert.equal(await ev("document.querySelector('.point-result').textContent"),"Nearby");
 await ev("peaPointBackground()");
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("peaPointFix("+guideToken+","+JSON.stringify(fix)+")");
 assert.equal(await ev("document.querySelector('.point-arrow').hidden"),true);
 await ev("peaBack()");
 await ev("peaBack()");await until("location.pathname==='/instruments/'","Points Back returns to Instruments");
 const folder=await api("point_folder_create",{name:"Trip"});
 await api("point_update",{id:p.id,name:"Renamed",folder:folder.id});
 const nid=await ev("crypto.randomUUID()");
 await api("save",{id:nid,revision:0,title:"Fixture",blocks:[{type:"point",point_id:p.id}]});
 await go("/notes/edit/?id="+nid);
 await until("document.querySelector('[data-type=point] button.block-page')?.textContent.includes('Renamed')","Current point name");
 await ev("document.querySelector('#title').value='Edited draft';document.querySelector('#title').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-type=point] button.block-page').click()");
 await until("!!document.querySelector('.point-view')","Guidance from note");
 await ev("peaBack()");
 assert.equal(await ev("document.querySelector('#title').value"),"Edited draft");
 assert.equal(await ev("location.pathname"),"/notes/edit/");
 assert.equal(await ev("!document.querySelector('.point-view')&&!document.querySelector('main').hidden"),true);
 await api("point_delete",{id:p.id});
 await go("/notes/edit/?id="+nid);
 await until("document.querySelector('[data-type=point] button.block-page')?.textContent.includes('Point unavailable')","Deleted point link");
 await go("/instruments/");
 await until("document.querySelectorAll('[data-measurement]').length===1","Measurement tools");
 assert.deepEqual(await ev("[...document.querySelectorAll('[data-measurement]')].map(b=>b.dataset.measurement)"),["voice"]);
 assert.doesNotMatch(await ev("document.querySelector('#instrument-menu').textContent"),/experimental|breathing tempo/i);
 // Native Heart chunks use actual relative integer timestamps. The
 // worker analyzes the same synthetic six-channel data used by the engine tests.
 await ev("document.querySelector('[data-heart]').click()");
 assert.equal(await ev("!document.querySelector('#heart-view').hidden&&!document.querySelector('dialog[open]')&&document.querySelector('#instrument-menu').hidden"),true);
 const beforeHeart=await ev("calls.length");
 await ev("document.querySelector('#heart-start').click()");
 const heartToken=await ev("calls.at(-1).token");
 assert.equal(await ev("calls.length"),beforeHeart+1);
 assert.equal(await ev("calls.at(-1).duration"),30);
 await ev(`window.heartRows=(()=>{
  const a=[],g=[],T=60/72,k=d=>d>=0&&d<.23?Math.exp(-d/.045)*Math.sin(2*Math.PI*18*d):0;
  for(let i=0;i<6600;i++){
   const t=i/200+.0001*Math.sin(i*1.17),ns=Math.round(t*1e9),n=.0006*Math.sin(i*2.345);
   const wave=offset=>{const u=(t-offset+10*T)%T;return (k(u)+.35*k(u-T*.42))*(1+.12*Math.sin(2*Math.PI*.23*t));};
   a.push([ns,n,.02*Math.sin(t*1.4),9.80665+.1*wave(0)+n+.025*Math.sin(t*1.4),3,false]);
   g.push([ns,n*.1,.018*wave(.04)+n*.1,0,3,false]);
  }
  return {a,g};
 })()`);
 await ev("peaHeartUpdate("+heartToken+",{state:'Preparing measurement',device:'Synthetic fixture',accResolution:.00001,gyroResolution:.000001})");
 for(let i=0;i<22;i++)await ev("peaHeartUpdate("+heartToken+",{state:"+JSON.stringify(i===21?"Processing":"Recording")+",sequence:"+i+",elapsed:"+((i+1)*1.5)+",accelerometer:heartRows.a.slice("+i*300+","+((i+1)*300)+"),gyroscope:heartRows.g.slice("+i*300+","+((i+1)*300)+"),anomalies:0,done:"+(i===21)+"})");
 await until("!document.querySelector('#heart-result').hidden","Completed worker analysis");
 assert.equal(await ev("document.querySelector('#heart-headline').textContent"),"72 bpm");
 assert.ok(await ev("document.querySelectorAll('#heart-plot .measurement-marker').length>=30"));
 assert.equal(await ev("document.querySelector('#heart-source').options.length"),2);
 await ev("document.querySelector('#heart-source').value='GCG';document.querySelector('#heart-source').dispatchEvent(new Event('change'))");
 assert.match(await ev("document.querySelector('#heart-trace-label').textContent"),/GCG.*rad\/s/);
 // Explicit export, not automatic persistence.
 assert.equal(await ev("document.querySelector('#heart-export').hidden"),false);
 assert.equal(await ev("document.querySelector('#heart-raw').checked"),false);
 assert.equal(await ev("document.querySelector('#heart-modes [aria-pressed=true]').dataset.toolkitMode"),"mechanical");
 await ev("window.heartExports=[];window.realDownload=AppUI.download;AppUI.download=async b=>{heartExports.push(JSON.parse(await b.text()));return true;};document.querySelector('#heart-export').click()");
 await until("heartExports.length===1","Compact default export");
 assert.equal(await ev("!('accelerometer' in heartExports[0])&&!('gyroscope' in heartExports[0])"),true);
 assert.ok(await ev("heartExports[0].result.traces.every(t=>t.segments.every(s=>Array.isArray(s.bins)&&!s.values))"));
 await ev("AppUI.download=realDownload");

 // Opt-in raw export uses the original row shape and actual sample count.
 await ev("document.querySelector('#heart-raw').checked=true;document.querySelector('#heart-start').click()");
 const rawToken=await ev("calls.at(-1).token");
 await ev("peaHeartUpdate("+rawToken+",{state:'Preparing measurement',device:'Synthetic fixture',accResolution:.00001,gyroResolution:.000001})");
 for(let i=0;i<22;i++)await ev("peaHeartUpdate("+rawToken+",{state:"+JSON.stringify(i===21?"Processing":"Recording")+",sequence:"+i+",elapsed:"+((i+1)*1.5)+",accelerometer:heartRows.a.slice("+i*300+","+((i+1)*300)+"),gyroscope:heartRows.g.slice("+i*300+","+((i+1)*300)+"),anomalies:0,done:"+(i===21)+"})");
 await until("!document.querySelector('#heart-result').hidden","Raw-opt-in worker analysis");
 await ev("AppUI.download=async b=>{heartExports.push(JSON.parse(await b.text()));return true;};document.querySelector('#heart-export').click()");
 await until("heartExports.length===2","Raw opt-in export");
 assert.equal(await ev("heartExports[1].accelerometer.length"),6600);
 assert.equal(await ev("heartExports[1].gyroscope.length"),6600);
 assert.equal(await ev("JSON.stringify(heartExports[1].accelerometer[6599])===JSON.stringify(heartRows.a[6599])"),true);
 await ev("AppUI.download=realDownload");
 await ev("document.querySelector('#heart-start').click();peaMeasurementBackground()");
 assert.equal(await ev("calls.at(-1).duration"),0);
 await ev("peaHeartUpdate("+heartToken+",{state:'Processing',sequence:0,accelerometer:[],gyroscope:[],done:true})");
 assert.equal(await ev("document.querySelector('#heart-headline').textContent"),"—");
 await ev("peaBack()");
 assert.equal(await ev("document.querySelector('#heart-view').hidden&&!document.querySelector('#instrument-menu').hidden"),true);
 await ev("document.querySelector('[data-toolkit=acoustics]').click();document.querySelector('[data-toolkit-mode=room]').click()");
 assert.equal(await ev("document.querySelector('.measurement-view [data-toolkit-mode=room]').getAttribute('aria-pressed')"),"true");
 await ev("document.querySelector('.measurement-view button[aria-label=Start]').click()");
 assert.equal(await ev("calls.at(-1).kind"),"room");
 const roomToken=await ev("calls.at(-1).token");
 await ev("document.querySelector('[data-toolkit-mode=spectrum]').click()");
 assert.equal(await ev("calls.at(-2).kind"),"");
 await ev("peaAcousticUpdate("+roomToken+",{state:'Measurement complete',done:true,duration:.68,low:.6,high:.76})");
 assert.equal(await ev("document.querySelector('.measurement-view')===null"),true);
 await ev("peaBack()");
 await ev("document.querySelector('[data-measurement=voice]').click();document.querySelector('[data-toolkit-mode=pitch]').click()");
 assert.equal(await ev("document.querySelector('[data-toolkit-mode=pitch]').getAttribute('aria-pressed')"),"true");
 await ev("document.querySelector('.measurement-view button[aria-label=Start]').click()");
 const livePitch=await ev("calls.at(-1).token");
 assert.equal(await ev("calls.at(-1).kind"),"pitch");
 await ev("peaAcousticUpdate("+livePitch+",{state:'Reading',pitch:184,source:'Unprocessed'})");
 assert.equal(await ev("document.querySelector('.measurement-result').textContent"),"184 Hz");
 await ev("peaAcousticUpdate("+livePitch+",{state:'Waiting for stable pitch',pitch:null})");
 assert.equal(await ev("document.querySelector('.measurement-result').textContent"),"—");
 await ev("document.querySelector('[data-toolkit-mode=voice]').click()");
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("peaAcousticUpdate("+livePitch+",{state:'Reading',pitch:184})");
 assert.equal(await ev("document.querySelector('.measurement-result').textContent"),"—");

 assert.doesNotMatch(await ev("document.querySelector('.measurement-view').textContent"),/experimental|validated|medical|clinical/i);
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("document.querySelector('.measurement-view button[aria-label=Start]').click()");
 const voice=await ev("calls.at(-1).token");
 await ev("peaAcousticUpdate("+voice+",{state:'Measurement complete',done:true,duration:8.4,pitch:184,source:'Unprocessed',times:[0,.1,.2],trace:[0,null,1]})");
 assert.equal(await ev("document.querySelector('.measurement-view .measurement-result').textContent"),"8.4 s · 184 Hz");
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("document.querySelector('.measurement-view button[aria-label=Save]').click()");
 await until("document.querySelector('.measurement-view button[aria-label=Save]').hidden","Explicit save");
 const stored=await api("measurement_list");assert.equal(stored.length,1);assert.ok(!stored[0].result.flags.includes("experimental"));
 await ev("peaBack()");
 await ev("document.querySelector('[data-heart]').click();document.querySelector('[data-toolkit-mode=pulse]').click()");
 assert.equal(await ev("!!document.querySelector('.measurement-view .pulse-placement')&&!document.querySelector('dialog[open]')&&document.querySelector('#instrument-menu').hidden"),true);
 await ev("document.querySelector('.measurement-view button[aria-label=Start]').click()");
 const pulse=await ev("calls.at(-1).token");
 await ev("peaOpticalUpdate("+pulse+",{state:'Measuring pulse',progress:.2})");
 assert.equal(await ev("document.querySelector('.measurement-view progress').value"),.2);
 await ev("peaMeasurementBackground()");
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("peaOpticalUpdate("+pulse+",{state:'Measurement complete',done:true,rate:72,cycles:7})");
 assert.equal(await ev("document.querySelector('.measurement-view .measurement-result').textContent"),"—");
 await ev("document.querySelector('.measurement-view button[aria-label=Start]').click()");
 const livePulse=await ev("calls.at(-1).token");
 await ev("document.querySelector('.measurement-view [data-toolkit-mode=pcg]').click()");
 assert.equal(await ev("calls.at(-1).kind"),"");
 assert.equal(await ev("document.querySelector('.measurement-view [data-toolkit-mode=pcg]').getAttribute('aria-pressed')"),"true");
 await ev("peaOpticalUpdate("+livePulse+",{state:'Measurement complete',done:true,rate:72,cycles:7})");
 assert.equal(await ev("document.querySelector('.measurement-view .measurement-result').textContent"),"—");
 await ev("document.querySelector('.measurement-view button[aria-label=Start]').click()");
 const pcg=await ev("calls.at(-1).token");
 assert.equal(await ev("calls.at(-1).kind"),"pcg");
 await ev("peaAcousticUpdate("+pcg+",{state:'Recording',progress:.5})");
 assert.equal(await ev("document.querySelector('.measurement-view progress').value"),.5);
 await ev(`window.pcgFixture=()=>{
  const bytes=new Uint8Array(480000),view=new DataView(bytes.buffer);
  for(let i=0;i<240000;i++)view.setInt16(i*2,Math.round(1000*Math.sin(i*2*Math.PI*80/8000)),true);
  let str="";for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return {state:"Heart sounds recorded",done:true,duration:30,sampleRate:8000,pcm:btoa(str),times:[.025,.075,.125],trace:[.02,.08,.04],source:"Unprocessed"};
 }`);
 await ev("peaAcousticUpdate("+pcg+",pcgFixture())");
 assert.equal(await ev("document.querySelector('.measurement-view .measurement-result').textContent"),"30 s");
 assert.equal(await ev("document.querySelector('.measurement-view audio').hidden"),false);
 assert.equal(await ev("document.querySelector('.measurement-view audio').getAttribute('src').startsWith('blob:')"),true);
 await ev("window.pcgURL=document.querySelector('.measurement-view audio').src;document.querySelector('.measurement-view audio').load()");
 await until("document.querySelector('.measurement-view audio').readyState>=1","Filtered WAV metadata");
 assert.equal(await ev("document.querySelector('.measurement-view audio').duration"),30);
 await ev("window.pcgBytes=null;AppUI.download=async b=>{const ab=await b.arrayBuffer(),dv=new DataView(ab);pcgBytes=[b.size,dv.getUint32(24,true),dv.getUint32(40,true)];return true;};document.querySelector('.measurement-view button[aria-label=\"Export audio\"]').click()");
 await until("pcgBytes!==null","Filtered WAV export");
 assert.deepEqual(await ev("pcgBytes"),[480044,8000,480000]);
 await ev("AppUI.download=realDownload");
 await ev("window.pcgRevoked=false;window.realRevoke=URL.revokeObjectURL;URL.revokeObjectURL=u=>{if(u===pcgURL)pcgRevoked=true;realRevoke(u);};document.querySelector('.measurement-view [data-toolkit-mode=mechanical]').click()");
 assert.equal(await ev("!document.querySelector('#heart-view').hidden&&!document.querySelector('.measurement-view')"),true);
 assert.equal(await ev("pcgRevoked"),true);
 await ev("URL.revokeObjectURL=realRevoke");
 await ev("peaBack()");
 assert.equal(await ev("document.querySelector('[data-measurement=pulse]')===null"),true);
 assert.equal(await ev("document.querySelector('[data-pulse]')===null"),true);
 assert.equal(await ev("document.querySelector('[data-dipole]')===null"),true,"No separate localization entry");
 await ev("document.querySelector('[data-tool=magnetic]').click();document.querySelector('[data-magnetic-mode=locate]').click()");
 assert.equal(await ev("document.querySelector('#magnetic-modes [aria-pressed=true]').dataset.magneticMode"),"locate");
 assert.equal(await ev("document.querySelector('#magnetic-modes').parentElement.id"),"dipole-view");
 assert.equal(await ev("calls.at(-1).kind"),"");

 assert.equal(await ev("!document.querySelector('#dipole-view').hidden&&document.querySelector('#instrument-menu').hidden&&!document.querySelector('dialog[open]')"),true);
 await ev("document.querySelector('#dipole-start').click()");
 const scan=await ev("calls.at(-1).token");
 assert.equal(await ev("calls.at(-1).kind"),"dipole");
 // Generate camera frames from a measured five-centimetre square.
 await ev(`window.syntheticMarker=(p,sample)=>{
 const w=320,h=240,K=[200,200,160,120,0],cm=5,gray=new Uint8Array(w*h).fill(230);
 const size=K[0]*cm/-p[2],left=K[2]+(-cm/2-p[0])*K[0]/-p[2],top=K[3]+(-cm/2-p[1])*K[1]/-p[2];
 for(let y=Math.ceil(top);y<top+size;y++)for(let x=Math.ceil(left);x<left+size;x++){
 if(x<0||x>=w||y<0||y>=h)continue;
 const row=Math.min(6,Math.floor((y-top)*7/size)),col=Math.min(6,Math.floor((x-left)*7/size));
 gray[y*w+x]=Dipole.pattern[row][col]?20:230;
 }
 const corners=Dipole.detect(gray,w,h),pose=Dipole.pose(corners,K,cm);
 if(!pose)throw Error("Fixture marker not visible "+p);
 const magnetic=Dipole.field(pose.position,[.7,-1.2,2],[140000,50000,240000]).map((v,i)=>v+[20,-18,42][i]);
 const preview=btoa(String.fromCharCode(...gray));
 return {state:"Scan marker",width:w,height:h,preview,intrinsics:K,rotation:[0,0,0,1],magnetic,sample};
 }`);
 await ev("document.querySelector('#dipole-stop').click();document.querySelector('#dipole-size').value='50';document.querySelector('#dipole-start').click()");
 const currentScan=await ev("calls.at(-1).token");
 let dipoleSample=0;
 for(const z of [-14,-18])for(const x of [-4,-2,0,2,4])for(const y of [-4,0,4]){
   const p=[x,y,z];
   for(let repeat=0;repeat<2;repeat++)await ev("peaDipoleUpdate("+currentScan+",syntheticMarker("+JSON.stringify(p)+","+(++dipoleSample)+"))");
 }
 assert.ok(Number((await ev("document.querySelector('#dipole-count').textContent")).split("/")[0])>=24);
 assert.equal(await ev("document.querySelector('#dipole-fit').disabled"),false);
 await ev("document.querySelector('#dipole-fit').click()");
 await until("!document.querySelector('#dipole-result').hidden","Dipole result");
 assert.match(await ev("document.querySelector('#dipole-status').textContent"),/fit/);
 assert.equal(await ev("calls.at(-1).kind"),"");
 assert.equal(await ev("document.querySelector('#dipole-camera').width"),1);
 await ev("document.querySelector('#dipole-start').click();peaMeasurementBackground()");
 assert.equal(await ev("calls.at(-1).kind"),"");
 await ev("peaDipoleUpdate("+currentScan+",syntheticMarker([0,0,-14],999))");
 assert.equal(await ev("document.querySelector('#dipole-camera').width"),1);
 await ev("document.querySelector('[data-magnetic-mode=field]').click()");
 assert.equal(await ev("calls.at(-1).kind"),"magnetic");
 assert.equal(await ev("document.querySelector('#dipole-view').hidden&&!document.querySelector('#instrument-view').hidden"),true);
 assert.equal(await ev("document.querySelector('#magnetic-modes').parentElement.id"),"instrument-view");
 await ev("document.querySelector('[data-magnetic-mode=locate]').click();document.querySelector('#dipole-start').click()");
 const liveScan=await ev("calls.at(-1).token");
 await ev("document.querySelector('[data-magnetic-mode=ac]').click()");
 assert.equal(await ev("calls.at(-2).kind"),"");
 assert.equal(await ev("calls.at(-1).kind"),"magnetic_ac");
 await ev("peaDipoleUpdate("+liveScan+",syntheticMarker([0,0,-14],1000))");
 assert.equal(await ev("document.querySelector('#dipole-camera').width"),1);
 await ev("peaBack()");
 assert.equal(await ev("document.querySelector('#dipole-view').hidden&&!document.querySelector('#instrument-menu').hidden&&document.querySelector('#magnetic-modes').hidden"),true);
 console.log("PASS: dedicated magnetic scan view, camera-derived marker observations, fitted source, stop/background cleanup");
 assert.equal(await ev("document.querySelector('[data-communicator] strong').textContent"),"Comms");
 assert.equal(await ev("document.querySelector('[data-communicator] small').textContent"),"Bluetooth · Morse");
 assert.equal(await ev("document.querySelector('[data-communicator] small').getClientRects().length>0"),true);
 assert.equal(await ev("getComputedStyle(document.querySelector('[data-communicator] small')).fontFamily===getComputedStyle(document.querySelector('[data-toolkit=navigation] small')).fontFamily"),true);
 await ev("document.querySelector('[data-communicator]').click();document.querySelector('#communicator-morse').click()");
 assert.equal(await ev("document.querySelector('#morse-view').hidden"),false);
 await ev("document.querySelector('#morse-text').value='Ciao SOS';document.querySelector('#morse-text').dispatchEvent(new Event('input'))");
 assert.equal(await ev("document.querySelector('#morse-code').textContent"),"-.-. .. .- --- / ... --- ...");
 await ev("document.querySelector('#morse-start').click()");
 assert.equal(await ev("calls.at(-1).text"),"CIAO SOS");
 const txMorse=await ev("calls.at(-1).token");
 await ev("peaMorseUpdate("+txMorse+",{state:'Sending',level:1,signal:true})");
 assert.equal(await ev("document.querySelector('#morse-signal').classList.contains('signal')"),true);
 await ev("peaMorseUpdate("+txMorse+",{state:'Sent',done:true,level:0})");
 assert.equal(await ev("document.querySelector('#morse-start').hidden"),false);
 await ev("document.querySelector('#morse-rx').click();document.querySelector('#morse-start').click()");
 const rxMorse=await ev("calls.at(-1).token");
 assert.equal(await ev("calls.at(-1).receive"),true);
 await ev("peaMorseUpdate("+rxMorse+",{state:'Listening',text:'SOS',level:.8,signal:true})");
 assert.equal(await ev("document.querySelector('#morse-output').textContent"),"SOS");
 await ev("peaMeasurementBackground(false)");
 assert.equal(await ev("calls.at(-1).kind"),"morse-stop");
 assert.equal(await ev("document.querySelector('#morse-output').textContent"),"");
 await ev("peaMorseUpdate("+rxMorse+",{state:'Listening',text:'LATE'})");
 assert.equal(await ev("document.querySelector('#morse-output').textContent"),"");
 await ev("document.querySelector('#morse-audio').click();document.querySelector('#morse-tx').click()");
 assert.equal(await ev("document.querySelector('#morse-carriers').hidden"),false);
 assert.equal(await ev("document.querySelector('#morse-frequency').textContent"),"20 kHz");
 assert.equal(await ev("getComputedStyle(document.querySelector('#morse-audio')).borderLeftWidth"),"0px");
 assert.equal(await ev("getComputedStyle(document.querySelector('#morse-text')).backgroundColor"),"rgba(0, 0, 0, 0)");
 assert.equal(await ev("document.querySelector('#morse-trace').hidden"),true);
 await ev("document.querySelector('[data-hz=\"19000\"]').click()");
 assert.equal(await ev("document.querySelector('[data-hz=\"19000\"]').getAttribute('aria-pressed')"),"true");

 await ev("document.querySelector('#morse-text').value='SOS';document.querySelector('#morse-text').dispatchEvent(new Event('input'));document.querySelector('#morse-start').click()");
 assert.equal(await ev("calls.at(-1).sound"),true);
 assert.equal(await ev("calls.at(-1).hz"),19000);
 assert.equal(await ev("calls.at(-1).receive"),false);
 const audioTx=await ev("calls.at(-1).token");
 await ev("peaMorseUpdate("+audioTx+",{state:'Sent',done:true,level:0})");
 await ev("document.querySelector('#morse-rx').click();document.querySelector('#morse-start').click()");
 assert.equal(await ev("calls.at(-1).sound&&calls.at(-1).receive"),true);
 const audioRx=await ev("calls.at(-1).token");
 await ev("peaMorseUpdate("+audioRx+",{state:'Listening',text:'CIAO',level:.5,signal:true})");
 assert.equal(await ev("document.querySelector('#morse-output').textContent"),"CIAO");
 assert.equal(await ev("document.querySelector('#morse-light').disabled"),true);
 await ev("document.querySelector('#morse-stop').click()");
 assert.equal(await ev("calls.at(-1).kind"),"morse-stop");
 await ev("document.querySelector('#morse-light').click()");
 assert.equal(await ev("document.querySelector('#morse-frequency').hidden"),true);
 assert.equal(await ev("document.querySelector('#morse-output').textContent"),"");
 console.log("PASS: audio Morse medium selection, 20 kHz, TX/RX callbacks, stop and medium isolation");
 await ev("document.querySelector('#morse-back').click();document.querySelector('#communicator-back').click()");
 console.log("PASS: Comms Morse encode, send, receive UI and background cleanup");
 const beforeMesh=await ev("calls.length");
 await ev("document.querySelector('[data-communicator]').click()");
 assert.equal(await ev("document.querySelector('#communicator-menu').hidden"),false);
 assert.equal(await ev("document.querySelector('#communicator-view').hidden"),true);
 assert.equal(await ev("calls.length"),beforeMesh,"opening category does not start Bluetooth");
 await ev("document.querySelector('#communicator-bluetooth').click()");
 assert.equal(await ev("calls.length"),beforeMesh);
 assert.equal(await ev("document.querySelector('#mesh-title').textContent"),"Bluetooth");
 assert.equal(await ev("document.querySelector('#communicator-view').hidden"),false);
 const key="-----BEGIN PGP PUBLIC KEY BLOCK-----\nfixture\n-----END PGP PUBLIC KEY BLOCK-----",fp="1234567890abcdef1234567890abcdef12345678";
 const peer="234567890abcdef1234567890abcdef123456789",peer2="34567890abcdef1234567890abcdef1234567890",group="d".repeat(64),otherGroup="e".repeat(64);
 await ev("document.querySelector('#mesh-generate').click()");
 assert.equal(await ev("calls.at(-1).kind"),"mesh-permission");
 await ev("meshPermission=true;meshBluetooth='off';peaMeshPermission();document.querySelector('#mesh-generate').click()");
 assert.equal(await ev("calls.at(-1).kind"),"mesh-enable-bluetooth");
 assert.equal(await ev("document.querySelector('#mesh-status').textContent"),"Enable Bluetooth");
 const beforeEnable=await ev("calls.length");
 await ev("peaMeshBluetoothResult()");
 assert.equal(await ev("calls.length"),beforeEnable,"Declining Bluetooth leaves session stopped");
 await ev("meshBluetooth='on';peaMeshBluetoothResult()");
 assert.equal(await ev("document.querySelector('#mesh-status').textContent"),"Tap Join Everyone");
 assert.equal(await ev("calls.length"),beforeEnable,"Enabling alone must not start a session");
 await ev("document.querySelector('#mesh-generate').click()");

 const meshToken=await ev("calls.at(-1).token");
 assert.equal(await ev("calls.at(-1).kind"),"mesh-prepare");
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({sessionReady:true,fingerprint:fp,username:"mnml-1234567890ab",contacts:[],groups:[],invitations:[],state:"Ready to join public room"})+")");
 assert.equal(await ev("calls.at(-1).kind"),"mesh-start");
 await ev("peaMeshUpdate("+meshToken+",{state:'Room active',ready:true,contacts:[],groups:[],invitations:[]})");
 assert.equal(await ev("document.querySelector('#mesh-link-state').textContent"),"Searching for nearby devices");
 await ev("peaMeshUpdate("+meshToken+",{nearby:1,recentExchange:false})");
 assert.equal(await ev("document.querySelector('#mesh-link-state').textContent"),"1 nearby device detected");
 await ev("peaMeshUpdate("+meshToken+",{nearby:1,recentExchange:true})");
 assert.equal(await ev("document.querySelector('#mesh-link-state').textContent"),"Recent Bluetooth exchange completed");

 assert.equal(await ev("document.querySelector('#mesh-directory').hidden"),false);
 assert.equal(await ev("document.querySelector('#mesh-privacy')===null&&document.querySelector('#communicator-view select')===null"),true);
 assert.equal(await ev("document.querySelector('#mesh-room [data-room=public]').textContent.includes('Everyone')"),true);
 assert.equal(await ev("document.querySelector('#mesh-room').children.length"),1);
 assert.equal(await ev("document.querySelector('#mesh-conversation').hidden"),true);
 for(const width of [320,390,768]){
  await send("Emulation.setDeviceMetricsOverride",{width,height:800,deviceScaleFactor:1,mobile:true});
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,"room directory width "+width);
 }
 await send("Emulation.clearDeviceMetricsOverride");
 assert.equal(await ev("document.querySelector('#mesh-new-group').disabled"),false);
 await ev("document.querySelector('#mesh-new-group').click();document.querySelector('#mesh-create-group').click()");
 assert.equal(await ev("calls.at(-1).selected"),"[]");
 await ev("document.querySelector('#mesh-group-close').click()");
 await ev("document.querySelector('#mesh-room [data-room=public]').click();document.querySelector('#mesh-text').value='Hello';document.querySelector('#mesh-compose').requestSubmit()");
 assert.equal(await ev("calls.at(-1).recipient"),"public");
 const message={id:"0123456789abcdef".repeat(4),room:"public",text:"<img src=x onerror=alert(1)>",own:false,author:"mnml-abcdef123456"};
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify(message)+");peaMeshUpdate("+meshToken+","+JSON.stringify(message)+")");
 assert.equal(await ev("document.querySelectorAll('#mesh-messages article').length"),1);
 assert.equal(await ev("document.querySelector('#mesh-messages p').textContent"),message.text);
 assert.equal(await ev("document.querySelector('#mesh-directory').hidden"),true);
 assert.equal(await ev("getComputedStyle(document.querySelector('#mesh-messages article')).borderLeftWidth"),"0px");
 for(const width of [320,390,768]){
  await send("Emulation.setDeviceMetricsOverride",{width,height:800,deviceScaleFactor:1,mobile:true});
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,"conversation width "+width);
 }
 await send("Emulation.clearDeviceMetricsOverride");
 assert.equal(await ev("document.querySelector('#mesh-messages img')===null"),true);
 await ev("peaMeshUpdate("+meshToken+",{id:'1'.padStart(64,'0'),room:'public',text:'Hello',own:true,author:'mnml-1234567890ab'})");
 assert.equal(await ev("document.querySelector('#mesh-text').value"),"");
 const stopsBefore=await ev("calls.filter(c=>c.kind==='mesh-stop').length");
 await ev("document.querySelector('#mesh-text').value='Unsent draft';document.querySelector('#mesh-back').click();document.querySelector('#mesh-room [data-room=public]').click()");
 assert.equal(await ev("document.querySelectorAll('#mesh-messages article').length"),2,"history survives room navigation");
 assert.equal(await ev("document.querySelector('#mesh-text').value"),"Unsent draft","draft survives room navigation");
 await ev("document.querySelector('#mesh-back').click();document.querySelector('#mesh-back').click()");
 assert.equal(await ev("document.querySelector('#communicator-view').hidden&&!document.querySelector('#communicator-menu').hidden"),true);
 await ev("document.querySelector('#communicator-back').click()");
 assert.equal(await ev("calls.filter(c=>c.kind==='mesh-stop').length"),stopsBefore,"return to Instruments does not stop radio");
 await ev("peaMeshUpdate("+meshToken+",{id:'f'.repeat(64),room:'public',text:'Received while hidden',own:false,author:'mnml-abcdef123456'})");
 await ev("document.querySelector('[data-communicator]').click();document.querySelector('#communicator-bluetooth').click();document.querySelector('#mesh-room [data-room=public]').click()");
 assert.equal(await ev("document.querySelectorAll('#mesh-messages article').length"),3,"history and incoming messages survive closing communicator");
 assert.equal(await ev("document.querySelector('#mesh-room [data-room=public] .mesh-room-count').hidden"),true,"opening room clears unread count");
 assert.equal(await ev("document.querySelector('#mesh-messages .own').getBoundingClientRect().right>document.querySelector('#mesh-messages article:not(.own)').getBoundingClientRect().right"),true,"outgoing message aligns right");
 assert.equal(await ev("document.querySelector('#mesh-text').value"),"Unsent draft");
 await ev("document.querySelector('#mesh-text').value='';document.querySelector('#mesh-back').click();document.querySelector('#mesh-pair').click();document.querySelector('#mesh-receive-nfc').click()");
 const nfcRequest=await ev("calls.at(-1).request");
 assert.equal(await ev("calls.at(-1).type"),"contact");
 await ev("peaMeshNfc("+meshToken+","+nfcRequest+",'Ready to receive. Tap the sharing phone.','')");
 assert.equal(await ev("document.querySelector('#mesh-nfc-status').textContent"),"Ready to receive. Tap the sharing phone.");
 await ev("peaMeshNfc("+meshToken+","+nfcRequest+",'No compatible key received. Reposition both phones and retry.','')");
 assert.equal(await ev("!document.querySelector('#mesh-nfc-stop').hidden&&document.querySelector('#mesh-trust').hidden"),true,"Invalid NFC read remains retryable without trusting anything");
 await ev("peaMeshNfc("+meshToken+","+nfcRequest+",'Public key received. Verify and import.','');peaMeshUpdate("+meshToken+","+JSON.stringify({tapFingerprint:peer,state:"Compare the fingerprint before trusting."})+")");
 assert.equal(await ev("document.querySelector('#mesh-trust').hidden"),false);
 await ev("document.querySelector('#mesh-trust').click()");
 assert.equal(await ev("calls.at(-1).kind"),"mesh-trust-tap");
 assert.equal(await ev("calls.at(-1).fp"),peer);
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({contacts:[peer,peer2],groups:[],invitations:[],state:"Touched contact trusted"})+")");
 assert.equal(await ev("document.querySelector('#mesh-room').children.length"),3);
 assert.equal(await ev("document.querySelector('#mesh-trust').hidden"),true);
 await ev("document.querySelector('#mesh-pair-close').click()");
 await ev("document.querySelector('#mesh-room [data-room=\\\"dm:"+peer+"\\\"]').click();document.querySelector('#mesh-text').value='Secret';document.querySelector('#mesh-compose').requestSubmit()");
 assert.equal(await ev("calls.at(-1).recipient"),"dm:"+peer);
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({id:"a".repeat(64),room:"dm:"+peer,text:"Secret",own:true,author:""})+")");
 assert.equal(await ev("document.querySelectorAll('#mesh-messages .private').length"),1);
 assert.equal(await ev("document.querySelector('#mesh-text').value"),"");
 await ev("document.querySelector('#mesh-back').click();document.querySelector('#mesh-new-group').click();for(const box of document.querySelectorAll('#mesh-group-contacts button'))box.click();document.querySelector('#mesh-create-group').click()");
 assert.equal(await ev("calls.at(-1).kind"),"mesh-group");
 assert.deepEqual(JSON.parse(await ev("calls.at(-1).selected")),[peer,peer2]);
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({groups:[{id:group,members:1,owner:true}],openRoom:group,state:"Group created; invitations queued"})+")");
 assert.equal(await ev("document.querySelector('#mesh-title').textContent"),"Group "+group.slice(0,8));
 assert.equal(await ev("document.querySelector('#mesh-room-invite').hidden"),false);
 await ev("document.querySelector('#mesh-room-invite').click();document.querySelector('#mesh-receive-nfc').click()");
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({tapFingerprint:peer})+")");
 await ev("document.querySelector('#mesh-trust').click()");
 assert.equal(await ev("calls.at(-1).room"),group);
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({groups:[{id:group,members:2,owner:true}],state:"Member invited"})+")");
 await ev("document.querySelector('#mesh-pair-close').click()");
 assert.equal(await ev("document.querySelector('#mesh-title').textContent"),"Group "+group.slice(0,8));
 assert.equal(await ev("getComputedStyle(document.querySelector('#mesh-stop')).borderTopWidth"),"0px");
 assert.equal(await ev("document.querySelector('#mesh-stop').textContent.trim()"),"");
 assert.equal(await ev("document.querySelector('#mesh-messages').children.length"),0);
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({id:"b".repeat(64),room:group,text:"Group only",own:false,author:"mnml-1234567890aa"})+")");
 assert.equal(await ev("document.querySelector('#mesh-messages p').textContent"),"Group only");
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({invitations:[{id:otherGroup,from:peer,members:3}],state:"New group invitation"})+")");
 await ev("document.querySelector('#mesh-back').click();document.querySelector('#mesh-invite-list button').click()");
 assert.equal(await ev("calls.at(-1).kind"),"mesh-accept-invite");
 assert.equal(await ev("calls.at(-1).id"),otherGroup);
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify({groups:[{id:group,members:3},{id:otherGroup,members:3}],invitations:[],openRoom:otherGroup,state:"Group invitation accepted"})+")");
 assert.equal(await ev("document.querySelector('#mesh-room').children.length"),5);
 assert.equal(await ev("document.querySelector('#mesh-title').textContent"),"Group "+otherGroup.slice(0,8));
 assert.equal(await ev("document.querySelector('#mesh-messages').children.length"),0);
 await ev("document.querySelector('#mesh-back').click();document.querySelector('#mesh-filter-open').click();document.querySelector('#mesh-filter-gallery [data-filter=groups]').click()");
 assert.equal(await ev("document.querySelector('#mesh-room').children.length"),2);
 assert.equal(await ev("document.querySelector('#mesh-invitations').hidden"),true);
 assert.equal(await ev("document.querySelector('#mesh-filter-label').textContent"),"My groups");
 await ev("document.querySelector('#mesh-filter-prev').click()");
 assert.equal(await ev("document.querySelector('#mesh-room').children.length"),4);
 await ev("document.querySelector('#mesh-filter-next').click()");
 assert.equal(await ev("document.querySelector('#mesh-room').children.length"),2);
 assert.equal(await ev("document.querySelector('#mesh-directory').hidden"),false);
 await ev("document.querySelector('#mesh-filter-open').click();document.querySelector('#mesh-filter-gallery [data-filter=all]').click()");
 assert.equal(await ev("document.querySelector('#mesh-room').children.length"),5);
 await ev("document.querySelector('#mesh-room [data-room=public]').click()");
 assert.equal(await ev("document.querySelectorAll('#mesh-messages article').length"),3);
 await ev("for(let i=2;i<70;i++)peaMeshUpdate("+meshToken+",{id:i.toString(16).padStart(64,'0'),room:'public',author:'mnml-abcdef123456',text:'Message '+i})");
 assert.equal(await ev("document.querySelector('#mesh-messages').children.length"),48);
 await send("Emulation.setDeviceMetricsOverride",{width:360,height:740,deviceScaleFactor:1,mobile:true});
 await sleep(100);
 assert.equal(await ev("document.querySelector('#mesh-compose').getBoundingClientRect().bottom<=innerHeight+1"),true,"composer fits viewport");
 assert.equal(await ev("document.querySelector('#mesh-messages').getBoundingClientRect().top<120"),true,"transcript starts immediately below room header");
 await ev("document.querySelector('#mesh-messages').scrollTop=0");
 await ev("peaMeshUpdate("+meshToken+",{id:'9'.repeat(64),room:'public',author:'mnml-abcdef123456',text:'Incoming while reading'})");
 assert.equal(await ev("document.querySelector('#mesh-new-messages').hidden"),false,"new-message affordance while reading older messages");
 assert.equal(await ev("document.querySelector('#mesh-messages').scrollTop<100"),true,"preserved reading position");
 await ev("document.querySelector('#mesh-new-messages').click()");
 assert.equal(await ev("document.querySelector('#mesh-new-messages').hidden"),true);
 await ev("document.querySelector('#mesh-messages article:last-child').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));document.querySelector('#mesh-action-reply').click()");
 assert.equal(await ev("document.querySelector('#mesh-reply').hidden"),false);
 await ev("document.querySelector('#mesh-text').value='Reply fixture';document.querySelector('#mesh-compose').requestSubmit()");
 assert.equal(await ev("calls.at(-1).reply"),"9".repeat(64));
 await ev("peaMeshUpdate("+meshToken+",{id:'8'.repeat(64),room:'public',text:'Reply fixture',own:true,author:'mnml-1234567890ab',reply:'9'.repeat(64)})");
 assert.equal(await ev("document.querySelector('#mesh-messages article:last-child .mesh-quote').textContent"),"Incoming while reading");
 await ev("document.querySelector('#mesh-attach').click();document.querySelector('#mesh-attach-dialog [data-pick=image]').click()");
 assert.equal(await ev("calls.at(-1).type"),"image");
 await ev("peaMeshAttachment("+meshToken+",'image/png','iVBORw0KGgo=','')");
 assert.equal(await ev("document.querySelector('#mesh-attachment').hidden"),false);
 await ev("document.querySelector('#mesh-compose').requestSubmit()");
 assert.equal(await ev("calls.at(-1).mime"),"image/png");
 await ev("peaMeshUpdate("+meshToken+",{id:'7'.repeat(64),room:'public',text:'',mime:'image/png',media:'iVBORw0KGgo=',own:true,author:'mnml-1234567890ab'})");
 assert.equal(await ev("!!document.querySelector('#mesh-messages article:last-child img.mesh-media')"),true);
 assert.equal(await ev("document.querySelector('#mesh-attachment').hidden"),true);

 // Use real Chromium MediaRecorder with a synthetic audio source, never the
 // user's microphone. Confirm the result is bounded, playable and volatile.
 await ev("window.auditAudio= [];navigator.mediaDevices.getUserMedia=async()=>{const c=new AudioContext(),d=c.createMediaStreamDestination(),o=c.createOscillator();o.frequency.value=440;o.connect(d);o.start();await c.resume();const track=d.stream.getAudioTracks()[0];auditAudio.push({c,o,track});return d.stream;}");
 const beginVoice="document.querySelector('#mesh-attach').click();document.querySelector('#mesh-record-voice').click()";
 await ev(beginVoice);
 assert.equal(await ev("calls.at(-1).kind"),"mesh-capture");
 await ev("peaMeshCaptureReady("+meshToken+",'voice',true)");
 await until("!document.querySelector('#mesh-voice-stop').disabled","Synthetic voice recording started");
 await sleep(900);
 await ev("document.querySelector('#mesh-voice-stop').click()");
 await until("!document.querySelector('#mesh-attachment').hidden&&!!document.querySelector('#mesh-attachment audio')","Recorded audio preview");
 assert.equal(await ev("auditAudio.at(-1).track.readyState"),"ended","Microphone track released after recording");
 await ev("document.querySelector('#mesh-compose').requestSubmit()");
 assert.match(await ev("calls.at(-1).mime"),/^audio\/(webm|ogg|mp4)$/);
 assert.ok(await ev("atob(calls.at(-1).media).length>100&&atob(calls.at(-1).media).length<=49152"),"Voice packet within mesh limit");
 await ev("(()=>{const a=calls.at(-1);peaMeshUpdate("+meshToken+",{id:'6'.repeat(64),room:'public',text:'',mime:a.mime,media:a.media,own:true,author:'mnml-1234567890ab'});})()");
 assert.equal(await ev("!!document.querySelector('#mesh-messages article:last-child audio')"),true);
 await ev(beginVoice);
 await ev("peaMeshCaptureReady("+meshToken+",'voice',false)");
 assert.equal(await ev("document.querySelector('#mesh-voice').hidden"),true,"Permission denial releases voice state");
 await ev(beginVoice);
 await ev("peaMeshCaptureReady("+meshToken+",'voice',true)");
 await until("!document.querySelector('#mesh-voice-stop').disabled","Second recording started");
 await ev("document.querySelector('#mesh-voice-cancel').click()");
 assert.equal(await ev("auditAudio.at(-1).track.readyState"),"ended");
 assert.equal(await ev("document.querySelector('#mesh-attachment').hidden&&document.querySelector('#mesh-voice').hidden"),true,"Cancelled voice discarded");
 await ev("for(const a of auditAudio){try{a.o.stop();}catch{}a.c.close();}");
 console.log("PASS: real synthetic voice recording, bounded audio, send/preview, permission denial and cancellation");
 await ev("document.querySelector('#mesh-stop').click()");
 assert.equal(await ev("!!document.querySelector('.app-question[open]')"),true,"end session requires confirmation");
 await ev("peaBack()");
 assert.equal(await ev("document.querySelector('#mesh-messages').children.length"),48,"cancel preserves chat");
 await send("Emulation.clearDeviceMetricsOverride");
 await ev(beginVoice);
 await ev("peaMeasurementBackground(true)");
 assert.equal(await ev("document.querySelector('#mesh-voice').hidden"),false,"Controlled permission handoff retains pending recording");
 await ev("peaMeasurementBackground(false)");
 assert.equal(await ev("document.querySelector('#mesh-voice').hidden"),true,"Ordinary background clears pending recording");
 await ev("peaMeshCaptureReady("+meshToken+",'voice',true)");
 assert.equal(await ev("document.querySelector('#mesh-voice').hidden"),true,"Late microphone callback ignored");
 await ev("document.querySelector('#mesh-back').click();document.querySelector('#communicator-back').click()");

 assert.equal(await ev("calls.at(-1).kind"),"mesh-stop");
 await ev("document.querySelector('[data-communicator]').click();document.querySelector('#communicator-bluetooth').click()");
 assert.equal(await ev("document.querySelector('#mesh-setup').hidden"),false);
 assert.equal(await ev("document.querySelector('#mesh-messages').children.length"),0);
 await ev("peaMeshUpdate("+meshToken+","+JSON.stringify(message)+")");
 assert.equal(await ev("document.querySelector('#mesh-messages').children.length"),0);
 await ev("peaBack();peaBack()");
 assert.equal(await ev("document.querySelector('#communicator-view').hidden&&!document.querySelector('#instrument-menu').hidden&&document.querySelector('#mesh-fingerprint').textContent===''"),true);
 console.log("PASS: Communicator public room, NFC trust, independent direct and group rooms, invitation acceptance, safe rendering, bounded history and cleanup");
 // Saved readings are local to the instrument that recorded them.
 assert.equal(await ev("document.querySelector('#instrument-menu h2')===null&&document.querySelector('#measurement-saved')===null"),true,"No redundant Tools heading or global history");
 await api("measurement_save",{kind:"pulse",result:{rate:72,cycles:7,flags:["regional_agreement"]}});
 await api("measurement_save",{kind:"room",result:{duration:.68,low:.6,high:.76,flags:["three_claps"]}});
 await ev("document.querySelector('[data-measurement=voice]').click();document.querySelector('#measurement-history').click()");
 await until("document.querySelector('.measurement-history-dialog').textContent.includes('184 Hz')","Voice history");
 assert.equal(await ev("document.querySelectorAll('.measurement-history-row').length"),1);
 await ev("document.querySelector('.measurement-history-row').click()");
 assert.equal(await ev("document.querySelector('.measurement-history-detail .measurement-result').textContent"),"8.4 s · 184 Hz");
 await ev("document.querySelector('.measurement-history-dialog [aria-label=Back]').click()");
 await ev("peaBack()");
 await until("!document.querySelector('.measurement-history-dialog')","History closed");
 assert.equal(await ev("document.querySelector('.measurement-view [data-toolkit-mode=voice]').getAttribute('aria-pressed')"),"true");
 await ev("peaBack();document.querySelector('[data-heart]').click();document.querySelector('[data-toolkit-mode=pulse]').click();document.querySelector('#measurement-history').click()");
 await until("document.querySelector('.measurement-history-dialog').textContent.includes('72 bpm')","Optical history");
 assert.equal(await ev("document.querySelectorAll('.measurement-history-row').length"),1);
 await ev("peaBack();peaBack();document.querySelector('[data-tool=sound]').click();document.querySelector('[data-toolkit-mode=room]').click();document.querySelector('#measurement-history').click()");
 await until("document.querySelector('.measurement-history-dialog').textContent.includes('0.68 s')","Room history");
 assert.equal(await ev("document.querySelectorAll('.measurement-history-row').length"),1);
 await ev("peaBack();peaBack()");
 assert.equal((await api("measurement_list")).length,3,"Existing saved measurements preserved");
 console.log("PASS: clean Tools menu, scoped measurement histories, result details and return navigation");
 assert.deepEqual(errors,[]);
 console.log("PASS: waypoint capture, guidance uncertainty, note UUID links and drafts, explicit measurement save, pulse capture cleanup, late callback rejection");
}finally{
 if(ws)ws.close();if(browser)browser.kill();server.kill();await sleep(150);await fs.rm(dir,{recursive:true,force:true});
}
