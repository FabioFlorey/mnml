// Test Tetris in an isolated offline-capable browser.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-tetris-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn("python3",["-u","-c","import server; http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler); port=http.server_port; server.HOSTS={f'127.0.0.1:{port}'}; print(port,flush=True); http.serve_forever()"],{stdio:["ignore","pipe","ignore"]});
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
 await send("Runtime.enable");await send("Network.enable");
 await send("Page.navigate",{url:origin+"/games/"});
 await sleep(350);
 assert.equal(await ev("document.querySelectorAll('#game-library a').length===2&&!!document.querySelector('a[href=\"/games/tetris/\"]')"),true);
 await send("Page.navigate",{url:origin+"/games/tetris/"});
 await sleep(500);
 for(const [width,height] of [[320,480],[393,740],[412,915],[740,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  assert.equal(await ev("document.documentElement.scrollWidth <= innerWidth"),true,"Horizontal overflow "+width);
  await sleep(70);
  assert.equal(await ev(`(()=>{const r=document.getElementById("tetris-board").getBoundingClientRect();return r.height>0&&r.bottom<=innerHeight+1&&Math.abs(r.width/10-r.height/40)<.03})()`),true,"Square cells and full visible board "+width);

 }
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:740,deviceScaleFactor:1,mobile:true});
 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),assert=(ok,message)=>{if(!ok)throw Error(message);};
  assert(!$("tetris-overlay").hidden,"Ready screen missing");
  $("tetris-start").click();
  assert($("tetris-overlay").hidden&&!$("tetris-pause").disabled,"Start failed");
  const board=$("tetris-board"),ctx=board.getContext("2d");
  const pixelColors=()=>{const p=ctx.getImageData(0,0,board.width,board.height).data,colors=new Set();for(let i=0;i<p.length;i+=4)colors.add(Array.from(p.slice(i,i+3)).join(","));return colors;};
  for(const [name,rgb] of [["dark","255,92,168"],["light","10,103,195"],["monochrome","255,255,255"]]){
   PeaAppearance.select(name);assert(pixelColors().has(rgb),"Missing theme accent "+name);
   assert([...pixelColors()].every(c=>{const [r,g,b]=c.split(",").map(Number);return c===rgb||r===g&&g===b||name==="light";}),"Unexpected non-theme color "+name);
  }
  PeaAppearance.savePalette("#102030","#85d7ff");assert(pixelColors().has("133,215,255"),"Custom accent missing");
  PeaAppearance.reset();
  assert(!document.querySelector("[data-move],.tetris-control-panel,.tetris-hint,.tetris-gestures,#game-hints"),"Control instructions must be absent");
  assert(getComputedStyle(board).borderTopWidth==="0px","Outer board border must be absent");
  const score=$("tetris-score").textContent;
  assert(window.peaBack()&&!$("tetris-overlay").hidden,"Back must pause");
  assert($("tetris-state").textContent==="Paused","Pause state");
  await new Promise(r=>setTimeout(r,200));
  assert($("tetris-score").textContent===score,"Paused game changed");
  $("tetris-start").click();assert($("tetris-overlay").hidden,"Resume failed");
  PeaAppearance.select("monochrome");assert(document.documentElement.dataset.theme==="monochrome","Theme not applied");
  $("tetris-restart").click();document.querySelector(".app-question button[type=submit]").click();
  await new Promise(r=>setTimeout(r,50));
  assert($("tetris-score").textContent==="0"&&$("tetris-overlay").hidden,"Restart failed");
  assert(Number($("tetris-best").textContent)>=Number(score),"Best score lost");
  $("tetris-pause").click();
  return "PASS: mobile-only UI, pause/resume, theme, restart";
 }).toString()+")()"));
 // Actual browser touch input, not synthetic button clicks.
 await ev("document.getElementById('tetris-start').click()");
 const rect=await ev("(()=>{const r=document.getElementById('tetris-board').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,cell:r.width/10}})()");
 await ev("window.gestureCalls=[];for(const name of ['move','rotate','down','drop','hold']){const fn=TetrisEngine.Game.prototype[name];TetrisEngine.Game.prototype[name]=function(...args){if(name!=='down'||args[0]===true)gestureCalls.push([name,...args]);return fn.apply(this,args);}}");
 async function swipe(dx,dy,delay=0){
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:rect.x,y:rect.y}]});
  if(dx||dy){await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:rect.x+dx,y:rect.y+dy}]});}
  if(delay)await sleep(delay);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 }
 await swipe(0,0);
 await swipe(rect.cell*2.2,0);
 await swipe(0,-rect.cell*2.2);
 await swipe(0,rect.cell*2.2,400);
 await swipe(0,rect.cell*3);
 const calls=await ev("gestureCalls");
 assert.ok(calls.some(c=>c[0]==="rotate"),"Tap rotate");
 assert.ok(calls.filter(c=>c[0]==="move"&&c[1]===1).length>=2,"Horizontal drag");
 assert.ok(calls.some(c=>c[0]==="hold"),"Upward swipe hold");
 assert.ok(calls.some(c=>c[0]==="down"&&c[1]===true),"Slow drag");
 assert.ok(calls.some(c=>c[0]==="drop"),"Quick swipe drop");
 assert.ok(await ev("Number(document.getElementById('tetris-score').textContent)>0"),"Gesture scoring");
 console.log("PASS: actual touch gestures and flat theme palette");
 await send("Page.reload");await sleep(500);
 assert.equal(await ev("document.getElementById('tetris-state').textContent"),"Ready");
 assert.equal(await ev("Number(document.getElementById('tetris-best').textContent)>0"),true);
 await ev("navigator.serviceWorker.ready");await sleep(250);
 assert.equal(await ev("(async()=>!!await caches.match('/games/tetris-engine.js'))()"),true);
 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),assert=(ok,message)=>{if(!ok)throw Error(message);};
  $("game-settings").click();assert($("game-settings-dialog").open,"Settings dialog");
  const speed=$("game-speed"),form=$("game-settings-form"),visible=()=>document.querySelector('#game-speed+.app-selection [aria-pressed=true]')?.dataset.choice;
  speed.value="1.5";assert(visible()==="1.5","Programmatic speed update");
  form.reset();await new Promise(r=>setTimeout(r,60));
  assert(speed.value==="0.5"&&visible()===speed.value,"Form reset must synchronize speed segments");
  speed.value="1.5";
  form.addEventListener("reset",e=>e.preventDefault(),{once:true});
  form.reset();await new Promise(r=>setTimeout(r,60));
  assert(speed.value==="1.5"&&visible()==="1.5","Cancelled reset must preserve state");
  const disabled=speed.options[0];disabled.disabled=true;await new Promise(r=>setTimeout(r,60));
  assert(document.querySelector('#game-speed+.app-selection [data-choice="0.5"]').disabled,"Disabled option mirrors backing select");
  disabled.disabled=false;
  // Exercise an ordinary dynamic select in the same modal. The dialog must
  // not replace a value set by a newer operation while it was open.
  const select=document.createElement("select");select.setAttribute("aria-label","Fixture choice");
  select.append(new Option("A","a"),new Option("B","b"),new Option("C","c"));form.append(select);
  await new Promise(r=>setTimeout(r,60));
  let changes=0;select.addEventListener("change",()=>changes++);
  select.nextElementSibling.querySelector("button").click();
  assert(document.querySelector(".app-choice-dialog[open]"),"Choice dialog opened");
  select.value="b";
  [...document.querySelectorAll(".app-choice-dialog .app-choice-row")].find(b=>b.textContent==="C").click();
  await new Promise(r=>setTimeout(r,60));
  assert(select.value==="b"&&changes===0,"Stale dialog must not overwrite newer selection");
  const launcher=select.nextElementSibling.querySelector("button");
  const row=label=>[...document.querySelectorAll(".app-choice-dialog[open] .app-choice-row")].find(b=>b.textContent===label);
  const tick=()=>new Promise(r=>setTimeout(r,60));
  let inputs=0;select.addEventListener("input",()=>inputs++);
  launcher.focus();launcher.click();select.options[2].disabled=true;
  row("C").click();await tick();
  assert(select.value==="b"&&changes===0&&inputs===0,"Disabled stale option rejected");
  select.options[2].disabled=false;
  launcher.click();await tick();row("C").click();await tick();
  assert(select.value==="c"&&changes===1&&inputs===1,"Valid choice emits input/change once");
  assert(document.activeElement===launcher,"Focus restored to opening control");
  launcher.click();await tick();select.options[0].remove();row("A").click();await tick();
  assert(select.value==="c"&&changes===1,"Removed option cannot commit");
  launcher.click();await tick();select.remove();row("B").click();await tick();
  assert(select.value==="c"&&changes===1,"Detached control cannot commit");
  launcher.parentElement.remove();
  $("game-speed").value="0.5";$("game-ghost").checked=false;
  $("game-settings-cancel").click();assert(!localStorage.getItem("pea-tetris-unified-settings-v1"),"Cancelled settings persisted");
  $("game-settings").click();$("game-speed").value="0.5";$("game-ghost").checked=false;
  $("game-settings-form").requestSubmit();assert(JSON.parse(localStorage.getItem("pea-tetris-unified-settings-v1")).speed===.5,"Speed not saved");
  assert($("projection-label").textContent==="Classic","Classic default");
  await new Promise(r=>setTimeout(r,100));
  const rect=$("tetris-board").getBoundingClientRect();
  assert(rect.height>=innerHeight*.74&&rect.bottom<=innerHeight+1,"Classic board not using available space "+JSON.stringify(rect.toJSON()));
  assert($("tetris-board").width===300&&$("tetris-board").height===1200,"Square internal cells");
  assert(Math.abs(rect.width/10-rect.height/40)<.02,"Square rendered cells");
  return "PASS: larger classic board, settings Apply/Cancel";
 }).toString()+")()"));

 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),assert=(ok,message)=>{if(!ok)throw Error(message);};
  assert(document.title==="Tetris","Single game title");
  assert(TetrisProjections.options.length===18,"Classic, original projections and three 3D surfaces required");
  $("projection-open").click();assert($("projection-dialog").open&&$("projection-gallery").children.length===18,"Visual projection gallery missing");
  $("projection-gallery").querySelector('[data-projection="orthographic"]').click();
  assert($("projection-label").textContent==="Orthographic","Projection selection");
  $("game-settings").click();assert($("game-speed").value==="0.5"&&!$("game-ghost").checked,"Settings not shared");$("game-settings-cancel").click();
  const canvas=document.createElement("canvas"),renderer=TetrisProjections.renderer(canvas);
  for(const p of TetrisProjections.options){
   renderer.select(p.key);
   assert(canvas.width>0&&canvas.height>0,"Invalid canvas "+p.key);
   for(let y=0;y<=40;y++)for(let x=0;x<=10;x++){const q=renderer.point(x,y);assert(Number.isFinite(q.x)&&Number.isFinite(q.y),"Invalid geometry "+p.key);}
   renderer.draw([{x:0,y:0},{x:9,y:39},{x:5,y:20,ghost:true}],{bg:"#111111",accent:"#ff5ca8",muted:"#999999",border:"#2a2a2a"},true);
  }

  await new Promise(r=>setTimeout(r,100));const rect=$("tetris-board").getBoundingClientRect();
  assert(rect.width>=330&&Math.abs(rect.width-rect.height)<=2&&rect.bottom<=innerHeight+1,"Polar board layout "+JSON.stringify(rect.toJSON()));
  // Observe the actual live engine object through its tick method, then verify
  // every view changes only rendering, not board, piece, queue, timers or score.
  const tick=TetrisEngine.Game.prototype.tick;
  let live;TetrisEngine.Game.prototype.tick=function(ms){live=this;return tick.call(this,ms);};
  $("tetris-start").click();assert($("tetris-overlay").hidden,"Projection start");
  await new Promise(r=>setTimeout(r,60));
  assert(live&&live.height===40,"Unified 40-row engine");
  $("tetris-pause").click();
  live.drop();live.hold();
  const savedState=JSON.stringify(live);
  const snapshot=String(live.score);
  $("projection-next").click();$("projection-prev").click();
  assert($("tetris-score").textContent===snapshot,"Score fixture");
  for(const p of TetrisProjections.options){
   $("projection-open").click();$("projection-gallery").querySelector('[data-projection="'+p.key+'"]').click();
   assert($("projection-label").textContent===p.label,"Selection "+p.key);
   assert($("tetris-state").textContent==="Paused"&&JSON.stringify(live)===savedState,"State changed "+p.key);
   assert(!document.querySelector(".app-question[open]"),"Unexpected restart confirmation");
  }
  $("projection-open").click();$("projection-gallery").querySelector('[data-projection="orthographic"]').click();
  $("tetris-start").click();
  $("projection-next").click();assert($("projection-label").textContent==="Craig retroazimuthal"&&$("tetris-state").textContent==="Paused"&&!$("tetris-overlay").hidden,"Map switch must pause");
  const pixels=$("tetris-board").toDataURL();await new Promise(r=>setTimeout(r,450));assert($("tetris-board").toDataURL()===pixels&&$("tetris-score").textContent===snapshot,"Board changed while paused");
  $("projection-prev").click();assert($("projection-label").textContent==="Orthographic"&&$("tetris-state").textContent==="Paused","Map change back");
  $("projection-open").click();$("projection-gallery").querySelector('[data-projection="cylinder3d"]').click();
  assert($("projection-label").textContent==="Cylinder 3D"&&$("tetris-state").textContent==="Paused","3D selection must preserve paused game");
  assert($("tetris-score").textContent===snapshot,"3D switch lost score");
  renderer.select("cylinder3d");const fixture=[{x:5,y:8},{x:6,y:8},{x:0,y:30}];const palette={bg:"#111111",accent:"#ff5ca8",muted:"#999999",border:"#2a2a2a"};
  renderer.draw(fixture,palette,true,5);const firstView=canvas.toDataURL();renderer.draw(fixture,palette,true,6);assert(canvas.toDataURL()!==firstView,"Cylinder camera must rotate");
  renderer.select("hemisphere3d");
  const domeFixture=[{x:5,y:1},{x:6,y:1},{x:5,y:2},{x:9,y:39},{x:0,y:39},{x:2,y:36,ghost:true}];
  for(const pitch of [-24,0,24]){
   renderer.draw(domeFixture,palette,true,5,pitch);
   const pole=renderer.point(0,0),rim=renderer.point(0,40);
   for(let y=0;y<=40;y++)for(let x=0;x<=10;x++){
    const q=renderer.point(x,y);
    assert(Number.isFinite(q.depth)&&q.x>=0&&q.x<=canvas.width&&q.y>=0&&q.y<=canvas.height,"Hemisphere geometry clips");
    const wrapped=renderer.point(x+10,y);
    assert(Math.abs(q.x-wrapped.x)<1e-8&&Math.abs(q.y-wrapped.y)<1e-8,"Hemisphere seam");
    assert(Math.abs(Math.hypot(q.x-340,q.y-342,q.depth)-320)<1e-8,"Not a spherical surface");
   }
   assert(Math.abs(pole.x-340)<1e-8&&pole.y<rim.y,"Pole and floor order");
  }
  renderer.draw(domeFixture,palette,true,5,0);const dome=canvas.toDataURL();
  renderer.draw(domeFixture,palette,true,6,0);assert(dome!==canvas.toDataURL(),"Hemisphere camera must rotate");
  renderer.draw(domeFixture,palette,true,5,24);assert(dome!==canvas.toDataURL(),"Hemisphere pitch must change rendering");
  $("projection-open").click();$("projection-gallery").querySelector('[data-projection="hemisphere3d"]').click();
  assert($("projection-label").textContent==="Hemisphere 3D"&&JSON.stringify(live)===savedState,"Hemisphere selection preserves state");
  renderer.select("flower3d");
  renderer.draw(domeFixture,palette,true,5,-14);
  const radii=[];
  for(let x=0;x<=10;x++){
   const q=renderer.point(x,40);
   assert(Math.abs(q.y-730)<1e-8,"Flower base not level");
   radii.push(Math.hypot(q.x-285,q.distance));
  }
  assert(radii[0]>radii[1]*1.4&&Math.abs(radii[0]-radii[10])<1e-8,"Petal shape or wrap seam missing");
  for(let x=0;x<10;x+=2)assert(Math.abs(radii[x]-radii[0])<1e-8&&Math.abs(radii[x+1]-radii[1])<1e-8,"Five petals");
  for(const pitch of [-24,0,24]){
   renderer.draw(domeFixture,palette,true,5,pitch);
   for(let y=0;y<=40;y++)for(let x=0;x<=10;x+=.25){
    const q=renderer.point(x,y),w=renderer.point(x+10,y);
    assert([q.x,q.y,q.depth,q.distance].every(Number.isFinite)&&q.x>=0&&q.x<=canvas.width&&q.y>=0&&q.y<=canvas.height,"Flower geometry clips");
    assert(Math.abs(q.x-w.x)<1e-8&&Math.abs(q.y-w.y)<1e-8,"Flower seam");
   }
  }
  renderer.draw(domeFixture,palette,true,5,0);const flower=canvas.toDataURL();
  renderer.draw(domeFixture,palette,true,6,0);assert(flower!==canvas.toDataURL(),"Flower camera rotation");
  renderer.draw(domeFixture,palette,false,5,0);assert(flower!==canvas.toDataURL(),"Flower grid toggle");
  $("projection-open").click();$("projection-gallery").querySelector('[data-projection="flower3d"]').click();
  assert($("projection-label").textContent==="Flower Tower 3D"&&JSON.stringify(live)===savedState,"Flower selection preserves state");
  $("tetris-start").click();assert($("tetris-overlay").hidden,"Explicit resume failed");
  $("projection-open").click();assert($("tetris-state").textContent==="Paused","Gallery must pause");$("projection-gallery").querySelector('[data-projection="classic"]').click();
  assert(!document.querySelector(".app-question[open]"),"Classic change must not confirm");
  assert($("projection-label").textContent==="Classic"&&$("tetris-state").textContent==="Paused","Classic transition");
  assert($("tetris-score").textContent===snapshot&&live.height===40,"Classic lost progress");
  $("projection-open").click();$("projection-gallery").querySelector('[data-projection="orthographic"]').click();
  return "PASS: one Tetris, 18 visual choices, cylinder, hemisphere and flower tower, paused switching across every view, identical game state";
 }).toString()+")()"));
 const selector=await ev("(()=>{const r=document.getElementById('projection-open').getBoundingClientRect();return {x:r.x+r.width*.7,y:r.y+r.height/2,dx:Math.min(60,r.width*.4)}})()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:selector.x,y:selector.y}]});
 await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:selector.x-selector.dx,y:selector.y}]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await sleep(100);
 assert.equal(await ev("document.getElementById('projection-label').textContent"),"Craig retroazimuthal");
 assert.equal(await ev("document.getElementById('projection-dialog').open"),false);
 await send("Page.reload");await sleep(500);
 assert.equal(await ev("document.getElementById('projection-label').textContent"),"Craig retroazimuthal");
 // Native bridge mock: sensor data affects only camera, not engine movement.
 await send("Page.enable");
 await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.tiltCalls=[];window.PeaNative={tetrisTiltAvailable:()=>true,setTetrisTilt:(enabled,token)=>tiltCalls.push({enabled,token})};"});
 await send("Page.navigate",{url:origin+"/games/tetris/?native-test=1"});await sleep(700);
 console.log(await ev("("+ (async function(){
  const $=id=>document.getElementById(id),assert=(ok,message)=>{if(!ok)throw Error(message);};
  assert(!$("game-tilt-row").hidden,"Native tilt setting missing");
  $("projection-open").click();$("projection-gallery").querySelector('[data-projection="cylinder3d"]').click();
  assert(tiltCalls.length===0,"Sensor started before play");
  $("tetris-start").click();let session=tiltCalls.at(-1);
  assert(session.enabled,"Sensor did not start");
  const board=$("tetris-board"),before=board.toDataURL(),score=$("tetris-score").textContent;
  window.peaTetrisTilt(session.token,24,20);
  await new Promise(r=>requestAnimationFrame(r));
  assert(board.toDataURL()!==before&&$("tetris-score").textContent===score,"Tilt did not change camera only");
  const after=board.toDataURL();
  window.peaTetrisTilt(session.token+99,-40,-40);await new Promise(r=>requestAnimationFrame(r));assert(board.toDataURL()===after,"Stale sensor session accepted");
  $("tetris-pause").click();assert(!tiltCalls.at(-1).enabled,"Pause did not stop sensor");
  const paused=board.toDataURL();window.peaTetrisTilt(session.token,-30,30);assert(board.toDataURL()===paused,"Sensor changed paused view");
  $("tetris-start").click();session=tiltCalls.at(-1);assert(session.enabled,"Resume did not recalibrate");
  window.peaTetrisBackground();assert(!tiltCalls.at(-1).enabled&&$("tetris-state").textContent==="Paused","Background must pause sensor and play");
  $("game-settings").click();$("game-tilt").checked=false;$("game-settings-form").requestSubmit();
  assert(JSON.parse(localStorage.getItem("pea-tetris-unified-settings-v1")).tilt===false,"Tilt preference not saved");
  let count=tiltCalls.length;$("tetris-start").click();assert(tiltCalls.length===count,"Disabled tilt started");
  $("projection-next").click();assert($("projection-label").textContent==="Hemisphere 3D"&&$("tetris-state").textContent==="Paused","View change");
  $("game-settings").click();$("game-tilt").checked=true;$("game-settings-form").requestSubmit();
  $("tetris-start").click();session=tiltCalls.at(-1);assert(session.enabled,"Hemisphere tilt did not start");
  const domeBefore=board.toDataURL();
  window.peaTetrisTilt(session.token,20,20);await new Promise(r=>requestAnimationFrame(r));
  assert(board.toDataURL()!==domeBefore,"Hemisphere tilt did not rotate camera");
  $("projection-next").click();assert($("projection-label").textContent==="Flower Tower 3D"&&$("tetris-state").textContent==="Paused"&&!tiltCalls.at(-1).enabled,"Leaving hemisphere must pause and stop tilt");
  $("tetris-start").click();session=tiltCalls.at(-1);assert(session.enabled,"Flower tilt did not start");
  const flowerBefore=board.toDataURL();
  window.peaTetrisTilt(session.token,20,20);await new Promise(r=>requestAnimationFrame(r));
  assert(board.toDataURL()!==flowerBefore,"Flower tilt did not rotate camera");
  $("projection-next").click();assert($("projection-label").textContent==="Classic"&&$("tetris-state").textContent==="Paused"&&!tiltCalls.at(-1).enabled,"Leaving flower must pause and stop tilt");
  $("game-settings").click();$("game-tilt").checked=true;$("game-settings-form").requestSubmit();
  count=tiltCalls.length;$("tetris-start").click();assert(tiltCalls.length===count,"Sensor started outside cylinder");
  return "PASS: native tilt bridge, optional camera motion, stale-sample rejection, pause/resume/background and other views";
 }).toString()+")()"));
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log("PASS: responsive layout, local best score, offline cache; no external requests");
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
