// Test Dice in an isolated offline-capable browser.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-dice-"));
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
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`
 window.shakeCalls=[];window.tiltCalls=[];
 window.PeaNative={diceShakeAvailable:()=>true,setDiceShake:(enabled,token)=>shakeCalls.push({enabled,token}),setDiceTilt:(enabled,token,absolute)=>tiltCalls.push({enabled,token,absolute})};
 // Test fixture only: seeded random initial conditions.
 window.seed=1234567;
 Object.defineProperty(crypto,"getRandomValues",{value:a=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;a[0]=seed;return a;}});
 // Seed migration from the old 12-dice limit on first load.
 if(!localStorage.getItem('pea-dice-v1'))localStorage.setItem('pea-dice-v1',JSON.stringify({count:12,shake:false,shapes:[6,6,6,6,20]}));
 `});
 const until=async(expr,msg)=>{for(let i=0;i<650;i++){if(await ev(expr))return;await sleep(35);}throw Error(msg);};
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});
 await send("Page.navigate",{url:origin+"/games/"});
 await until("!!document.querySelector('a[href=\"/games/tetris/\"] .icon-only')&&!!document.querySelector('a[href=\"/games/chance/\"] .icon-only')","Game icons initialized");
 assert.equal(await ev("getComputedStyle(document.querySelector('a[href=\"/games/chance/\"] .icon-only')).color===getComputedStyle(document.querySelector('a[href=\"/games/tetris/\"] .icon-only')).color"),true);
 assert.equal(await ev("document.querySelector('#game-library a').getAttribute('href')"),"/games/chance/");
 assert.equal(await ev("document.querySelector('#game-library a .app-name').textContent.trim()"),"Chance");
 await ev("document.querySelector('a[href=\"/games/chance/\"]').click()");
 await until("typeof peaDiceShake==='function' && shakeCalls.length>0","Dice startup");
 assert.equal(await ev("document.title"),"Chance");
 assert.equal(await ev("document.querySelector('#dice-mode-label').textContent"),"Dice");
 assert.equal(await ev("document.querySelector('#dice-count').children.length"),4);
 assert.equal(await ev("document.querySelector('#dice-game .topline').children.length"),1);
 assert.equal(await ev("document.querySelector('.dice-controls').contains(document.querySelector('#dice-count-row'))"),true);
 assert.equal(await ev("document.querySelector('#dice-count-row').getBoundingClientRect().top>=document.querySelector('.dice-stage').getBoundingClientRect().bottom"),true);

 assert.equal(await ev("document.querySelector('#dice-count button[aria-pressed=true]').dataset.count"),'4');
 assert.equal(await ev("JSON.parse(localStorage.getItem('pea-dice-v1')).shapes.length"),4);
 await ev("document.querySelector('#dice-count').children[0].click()");
 assert.equal(await ev("document.querySelectorAll('#dice-count button[aria-pressed=true]').length"),1);
 assert.equal(await ev("document.querySelector('#dice-count button[aria-pressed=true]').dataset.count"),"1");
 assert.equal(await ev("shakeCalls.at(-1).enabled"),true);
 assert.equal(await ev("document.querySelector('#dice-total').textContent"),"–");
 assert.equal(await ev("getComputedStyle(document.querySelector('.dice-stage')).borderTopWidth"),"0px");
 assert.equal(await ev("getComputedStyle(document.querySelector('.dice-stage')).backgroundColor"),"rgba(0, 0, 0, 0)");
 assert.equal(await ev("document.querySelector('#dice-board').getContext('2d').getImageData(0,0,1,1).data[3]"),0);
 const transparent=await ev("(()=>{const c=document.querySelector('#dice-board'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<a.length;i+=4)if(!a[i])n++;return n/(a.length/4);})()");
 assert.ok(transparent>.95,"Wireframe leaves almost all canvas pixels transparent");
 assert.equal(await ev("tiltCalls.at(-1).enabled"),true);
 const original=await ev("document.querySelector('#dice-board').toDataURL()");
 await ev("peaDiceTilt(tiltCalls.at(-1).token,30,-25)");
 assert.ok(await ev("document.querySelector('#dice-board').toDataURL()")!==original,"Orientation changes projection");
 await ev("peaDiceTilt(tiltCalls.at(-1).token,0,0)");
 assert.ok(await ev("document.querySelector('#dice-board').toDataURL()")===original,"Camera returns to initial projection");
 // Inspect draw operations without changing the renderer: only pip paths
 // may be filled; no face fill, shadow ellipse, or background rectangle.
 await ev(`window.drawStats={fills:0,pips:0,rects:0,ellipses:0,accentPips:0};{
 const ctx=document.querySelector('#dice-board').getContext('2d');
 for(const name of ['clearRect','fillRect','ellipse','arc','fill']){
  const old=ctx[name].bind(ctx);ctx[name]=(...args)=>{
   if(name==='clearRect')drawStats.accentPips=0;if(name==='fillRect')drawStats.rects++;if(name==='ellipse')drawStats.ellipses++;
   if(name==='arc'){drawStats.pips++;if(ctx.fillStyle===getComputedStyle(document.documentElement).getPropertyValue('--site-accent').trim().toLowerCase())drawStats.accentPips++;}
   if(name==='fill')drawStats.fills++;return old(...args);
  };
 }
 const create=PeaDice.createWorld;window.forces=[];PeaDice.createWorld=(...a)=>{forces.push(a[5]);return window.lastWorld=create(...a);};
 }`);
 const before=await ev("document.querySelector('#dice-board').toDataURL()");
 await ev("document.querySelector('#dice-roll').click()");
 assert.equal(await ev("document.querySelector('#dice-total').textContent"),"…");
 assert.equal(await ev("[...document.querySelectorAll('#dice-count button')].every(b=>b.disabled)"),true);
 await sleep(400);
 assert.deepEqual(errors,[]);
 assert.ok(await ev("document.querySelector('#dice-board').toDataURL()")!==before,"Canvas updates while rolling");
 await until("/^[1-6]$/.test(document.querySelector('#dice-total').textContent)","Single physically settled die");
 const stats=await ev("drawStats");
 assert.equal(stats.rects,0);assert.equal(stats.ellipses,0);assert.ok(stats.pips>0);
 assert.equal(stats.accentPips,Number(await ev("document.querySelector('#dice-total').textContent")),"Exactly the result pips use accent");
 assert.equal(await ev("forces[0]"),2.6);
 assert.equal(await ev(`(()=>{const before=PeaDice.readBody(lastWorld.bodies[0]);document.querySelector("#dice-roll").click();const after=PeaDice.readBody(lastWorld.bodies[0]);return ["x","y","z"].every(k=>Math.abs(before[k]-after[k])<1e-8)&&before.q.every((v,i)=>Math.abs(v-after.q[i])<1e-8)})()`),true,"Button launch retains last displayed resting pose");
 await ev("peaDiceBackground();peaDiceForeground()");

 // Swipe actual touch input across the canvas, then inspect the physical
 // initial direction via the injected world factory.
 await ev(`window.launches=[];{const create=PeaDice.createWorld;PeaDice.createWorld=(...a)=>{const world=create(...a);launches.push({force:a[5],direction:a[6],velocity:world.bodies[0].velocity.toArray()});return world;};}`);
 const box=await ev("document.querySelector('#dice-board').getBoundingClientRect().toJSON()");
 const p0={x:box.x+box.width*.25,y:box.y+box.height*.25},p1={x:box.x+box.width*.75,y:p0.y};
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p0]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 assert.equal(await ev("launches.length"),0,"Tap does not throw");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p0]});
 await sleep(50);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[p1]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until("launches.length===1","Swipe launches");
 assert.ok(await ev("launches[0].velocity[0]>0 && launches[0].direction.x>.9"));
 await ev("peaDiceBackground();peaDiceForeground()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[p1]});
 await sleep(350);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[p0]});
 await sleep(120);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until("launches.length===2","Reverse swipe launches");
 assert.ok(await ev("launches[1].velocity[0]<0 && launches[1].force<launches[0].force"));
 await ev("peaDiceBackground();peaDiceForeground();peaDiceShake(shakeCalls.at(-1).token,3.8,0,-1,.1)");
 assert.ok(await ev("launches[2].velocity[2]<0 && launches[2].force===3.8"));
 await ev("peaDiceBackground();peaDiceForeground()");

 await ev("document.querySelector('#dice-count').children[2].click();seed=1234567;");
 await ev("peaDiceShake(shakeCalls.at(-1).token,2.6)");
 assert.equal(await ev("forces.at(-1)"),2.6);
 await until("!document.querySelector('#dice-roll').disabled","Shake roll completion");
 assert.ok(await ev("Number(document.querySelector('#dice-total').textContent)>=3&&Number(document.querySelector('#dice-total').textContent)<=18"));
 assert.equal(await ev("getComputedStyle(document.querySelector('.dice-hit')).webkitTapHighlightColor"),"rgba(0, 0, 0, 0)");
 assert.equal(await ev("getComputedStyle(document.querySelector('.dice-hit')).userSelect"),"none");
 // Long press the actual first die using touch input, then choose a D20.
 const pt=await ev("(()=>{const r=document.querySelector('.dice-hit').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
 await sleep(600);
 await until("document.querySelector('#dice-shape-dialog').open","Long press selects die");
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 assert.equal(await ev("document.querySelectorAll('#dice-shape-options button').length"),6);
 assert.equal(await ev(`(()=>{const tiles=[...document.querySelectorAll('#dice-shape-options canvas')];return tiles.length===6&&new Set(tiles.map(c=>c.toDataURL())).size===6&&tiles.every(c=>c.width===144&&c.height===120&&c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0))})()`),true,"Six distinct nonblank mesh previews");

 await ev("document.querySelector('[data-sides=\"20\"]').click()");
 assert.match(await ev("document.querySelector('.dice-hit').getAttribute('aria-label')"),/D20/);
 await until("!document.querySelector('#dice-shape-options canvas')","Closed die gallery releases buffers");
 assert.equal(await ev("JSON.parse(localStorage.getItem('pea-dice-v1')).shapes[0]"),20);
 // Keyboard-accessible per-die selection, then restore D6 for earlier tests.
 await ev("document.querySelectorAll('.dice-hit')[1].click()");
 await until("document.querySelector('#dice-shape-dialog').open","Keyboard selection");
 await ev("document.querySelector('[data-sides=\"4\"]').click()");
 await until("!document.querySelector('#dice-shape-dialog').open","Shape selector closed");
 assert.match(await ev("document.querySelectorAll('.dice-hit')[1].getAttribute('aria-label')"),/D4/);
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 const beforeMixed=await ev("forces.length");
 await ev("seed=1234567;document.querySelector('#dice-roll').click()");
 await until("!document.querySelector('#dice-roll').disabled","Mixed physics roll");
 assert.equal(await ev("forces.length"),beforeMixed+1,"One physical world per roll, no respawning");
 const values=(await ev("document.querySelector('#dice-values').textContent")).split(" + ").map(Number);
 assert.equal(values.length,3);
 assert.ok(values.every((v,i)=>v>=1&&v<=[20,4,6][i]));
 assert.equal(Number(await ev("document.querySelector('#dice-total').textContent")),values.reduce((a,b)=>a+b,0));
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"no-preference"}]});
 await ev("document.querySelectorAll('.dice-hit')[0].click();document.querySelector('[data-sides=\"6\"]').click();document.querySelectorAll('.dice-hit')[1].click();document.querySelector('[data-sides=\"6\"]').click()");
 assert.equal(await ev("document.querySelector('#dice-shake')===null&&document.querySelector('#dice-status')===null"),true);
 assert.equal(await ev("shakeCalls.at(-1).enabled"),true);
 assert.equal(await ev("tiltCalls.at(-1).enabled"),true);
 const finished=await ev("document.querySelector('#dice-board').toDataURL()");
 await ev("peaDiceShake(shakeCalls.at(-1).token-1)");
 assert.equal(await ev("document.querySelector('#dice-board').toDataURL()"),finished);
 await ev("peaDiceShake(shakeCalls.at(-1).token,4.2)");
 assert.equal(await ev("forces.at(-1)"),4.2);
 await ev("peaDiceBackground()");
 assert.equal(await ev("tiltCalls.at(-1).enabled"),false);
 assert.equal(await ev("shakeCalls.at(-1).enabled"),false);
 await ev("peaDiceForeground()");
 assert.equal(await ev("tiltCalls.at(-1).enabled"),true);
 assert.equal(await ev("shakeCalls.at(-1).enabled"),true);
 for(const [w,h] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
  await ev("document.querySelector('#dice-count').children[3].click()");
  await sleep(100);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
  const rect=await ev("document.querySelector('#dice-board').getBoundingClientRect().toJSON()");
  assert.ok(rect.width>0&&rect.height>100&&rect.bottom<=h+1,JSON.stringify(rect));
  const img=await ev("document.querySelector('#dice-board').toDataURL()");
  await ev("PeaAppearance.select('light')");
  await sleep(50);
  assert.notEqual(await ev("document.querySelector('#dice-board').toDataURL()"),img);
  await ev("PeaAppearance.select('dark')");
 }
 await ev("peaDiceShakeUnavailable(shakeCalls.at(-1).token)");
 assert.equal(await ev("shakeCalls.at(-1).enabled"),false);
 assert.equal(await ev("document.querySelector('#dice-status')===null"),true);
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 await ev("seed=1234567;document.querySelector('#dice-roll').click()");
 await until("!document.querySelector('#dice-roll').disabled","Reduced motion roll");
 assert.ok(await ev("Number(document.querySelector('#dice-total').textContent)>=4&&Number(document.querySelector('#dice-total').textContent)<=24"));
 await ev("document.querySelectorAll('.dice-hit')[0].click();document.querySelector('[data-sides=\"12\"]').click()");
 await send("Page.reload");
 await until("typeof peaDiceShake==='function'&&document.querySelector('#dice-count button[aria-pressed=true]').dataset.count==='4'","Count preference persists");
 assert.equal(await ev("shakeCalls.at(-1).enabled"),true);
 assert.match(await ev("document.querySelector('.dice-hit').getAttribute('aria-label')"),/D12/);
 // Tetris-style mode switch and saved dice configuration.
 await ev("document.querySelector('#dice-mode-prev').click()");
 assert.equal(await ev("document.querySelector('#dice-mode-label').textContent"),"Coin");
 assert.equal(await ev("document.querySelector('#dice-mode-count').textContent"),"1 / 4");
 assert.equal(await ev("document.querySelector('#dice-count-row').hidden"),true);
 assert.equal(await ev("document.querySelector('#dice-roll').getAttribute('aria-label')"),"Flip coin");
 assert.equal(await ev("document.querySelector('#dice-roll').textContent.trim()"),"","Action uses only its icon");
 assert.equal(await ev("document.querySelectorAll('.dice-hit').length"),0);
 assert.equal(await ev("document.querySelector('#dice-total-label').textContent"),"Result");
 assert.equal(await ev("document.querySelector('#dice-board').getContext('2d').getImageData(0,0,1,1).data[3]"),0);
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 await ev("seed=1234567;document.querySelector('#dice-roll').click()");
 await until("!document.querySelector('#dice-roll').disabled","Coin tap completion");
 assert.ok(["Heads","Tails"].includes(await ev("document.querySelector('#dice-total').textContent")));
 await ev("seed=763521;peaDiceShake(shakeCalls.at(-1).token,4.2)");
 await until("!document.querySelector('#dice-roll').disabled","Coin shake completion");
 assert.ok(["Heads","Tails"].includes(await ev("document.querySelector('#dice-total').textContent")));
 // The coin lifts from the plane, rotates, and lands without lateral drift
 // from a stationary flip. Use real tilted canvas frames and the flight
 // samples actually passed to the renderer, not a center-lock assertion.
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"no-preference"}]});
 // The only pixels at rest belong to the coin, not an arena outline.
 await ev("peaDiceTilt(tiltCalls.at(-1).token,0,0)");
 const coinFootprint=await ev(`(()=>{const c=document.querySelector('#dice-board'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let min=c.width,max=-1;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(a[(y*c.width+x)*4+3]>16){min=Math.min(min,x);max=Math.max(max,x);}return (max-min+1)/Math.min(c.width,c.height);})()`);
 assert.ok(coinFootprint>.20&&coinFootprint<.43,"Only a smaller coin is visible: "+coinFootprint);
 await ev("peaDiceTilt(tiltCalls.at(-1).token,0,45);window.coinFrames=[];{const flight=PeaDice.coinFlight;PeaDice.coinFlight=(p,t)=>{const pose=flight(p,t);coinFrames.push({t,...pose,clearance:pose.y-PeaDice.height(2,pose.q)});return pose;};}");
 await ev("document.querySelector('#dice-roll').click()");
 await until("!document.querySelector('#dice-roll').disabled","Coin flight lands");
 const coinFrames=await ev("coinFrames");
 assert.ok(coinFrames.length>12);
 assert.ok(Math.max(...coinFrames.map(p=>p.clearance))>.8,"Coin rises above plane");
 assert.ok(coinFrames.every(p=>p.clearance>=-1e-8),"Rotating coin never penetrates plane");
 assert.ok(coinFrames.every(p=>Math.abs(p.x)<1e-8&&Math.abs(p.z)<1e-8),"Undirected launch has no lateral drift");
 assert.ok(coinFrames.at(-1).clearance<1e-8,"Coin contacts plane at landing");
 assert.ok(coinFrames.at(-1).angle-coinFrames[0].angle>Math.PI*2,"Coin rotates through multiple turns");
 await ev("window.coinFrames=[];peaDiceShake(shakeCalls.at(-1).token,3.8,1,0,.2)");
 await until("!document.querySelector('#dice-roll').disabled","Directed coin launch lands");
 const directed=await ev("coinFrames");
 assert.ok(Math.hypot(directed.at(-1).x,directed.at(-1).z)>.05,"Directed flick shifts landing");
 assert.ok(directed.every(p=>Math.hypot(p.x,p.z)<=.360001),"Landing remains within plane");
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 const coinImage=await ev("document.querySelector('#dice-board').toDataURL()");
 await ev("peaDiceTilt(tiltCalls.at(-1).token,25,-25)");
 assert.ok(await ev("document.querySelector('#dice-board').toDataURL()")!==coinImage,"Coin responds to tilt");
 await ev("document.querySelector('#dice-mode-open').click()");
 assert.equal(await ev("document.querySelector('#dice-mode-dialog').open"),true);
 assert.equal(await ev(`(()=>{const tiles=[...document.querySelectorAll('#dice-mode-options canvas')];return tiles.length===4&&new Set(tiles.map(c=>c.toDataURL())).size===4&&tiles.every(c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0))})()`),true,"Coin, die, ball and spinner previews");

 await ev("document.querySelector('[data-mode=\"dice\"]').click()");
 assert.equal(await ev("document.querySelector('#dice-count-row').hidden"),false);
 assert.equal(await ev("document.querySelector('#dice-count button[aria-pressed=true]').dataset.count"),"4");
 assert.match(await ev("document.querySelector('.dice-hit').getAttribute('aria-label')"),/D12/);
 await ev("document.querySelector('#dice-mode-prev').click()");
 await send("Page.reload");
 await until("typeof peaDiceShake==='function'&&document.querySelector('#dice-mode-label').textContent==='Coin'","Coin mode persists");
 assert.equal(await ev("document.querySelector('#dice-count-row').hidden"),true);
 await ev("document.querySelector('#dice-mode-next').click()");
 assert.equal(await ev("document.querySelector('#dice-mode-label').textContent"),"Dice");
 assert.match(await ev("document.querySelector('.dice-hit').getAttribute('aria-label')"),/D12/);
 // 8 Ball is third in the selector and retains the other modes' settings.
 await ev("document.querySelector('#dice-mode-next').click()");
 assert.equal(await ev("document.querySelector('#dice-mode-label').textContent"),"8 Ball");
 assert.equal(await ev("document.querySelector('#dice-mode-count').textContent"),"3 / 4");
 assert.equal(await ev("document.querySelector('#dice-count-row').hidden"),true);
 assert.equal(await ev("document.querySelectorAll('.dice-hit').length"),0);
 assert.equal(await ev("document.querySelector('#dice-total-label').textContent"),"Answer");
 assert.equal(await ev("document.querySelector('#dice-board').getContext('2d').getImageData(0,0,1,1).data[3]"),0);
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 await ev("seed=1234567;peaDiceShake(shakeCalls.at(-1).token,3.8,1,0,.2)");
 await until("!document.querySelector('#dice-roll').disabled","8 Ball shake completes");
 assert.equal(await ev("PeaDice.ballAnswers.includes(document.querySelector('#dice-total').textContent)"),true);
 const windowStats=await ev(`(()=>{const c=document.querySelector('#dice-board'),g=c.getContext('2d');let erased=0,clipped=0,ink=0;const borders=[],colors=[];
 const fill=g.fill.bind(g),clip=g.clip.bind(g),stroke=g.stroke.bind(g),line=g.lineTo.bind(g);
 g.lineTo=(...a)=>{ink++;return line(...a)};
 g.fill=(...a)=>{if(g.globalCompositeOperation==='destination-out')erased++;else colors.push(g.fillStyle);return fill(...a)};
 g.clip=(...a)=>{clipped++;return clip(...a)};g.stroke=(...a)=>{borders.push(g.strokeStyle);return stroke(...a)};
 peaDiceTilt(tiltCalls.at(-1).token,0,0);
 g.fill=fill;g.clip=clip;g.stroke=stroke;g.lineTo=line;
 const css=getComputedStyle(document.documentElement);
 return {erased,clipped,ink,border:borders.at(-1),inkColor:colors.at(-1),foreground:css.getPropertyValue('--site-fg').trim().toLowerCase(),accent:css.getPropertyValue('--site-accent').trim().toLowerCase(),pixels:c.width*c.height};})()`);
 assert.equal(windowStats.erased,1);assert.equal(windowStats.clipped,1);assert.ok(windowStats.pixels<=602000);
 assert.ok(windowStats.ink>100,"Pixel mask renders a complete answer");
 assert.equal(windowStats.border,windowStats.foreground,"Triangle outline remains foreground colored");
 assert.equal(windowStats.inkColor,windowStats.accent,"Only answer pixels use accent");
 const ballImage=await ev("document.querySelector('#dice-board').toDataURL()");
 await ev("peaDiceTilt(tiltCalls.at(-1).token,30,-25)");
 assert.ok(await ev("document.querySelector('#dice-board').toDataURL()")!==ballImage,"8 Ball tilt");
 const ballBox=await ev("document.querySelector('#dice-board').getBoundingClientRect().toJSON()");
 const ballStart={x:ballBox.x+ballBox.width*.25,y:ballBox.y+ballBox.height*.35};
 const ballEnd={x:ballBox.x+ballBox.width*.75,y:ballStart.y};
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[ballStart]});
 await sleep(50);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[ballEnd]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until("document.querySelector('#dice-roll').disabled","8 Ball swipe starts");
 await until("!document.querySelector('#dice-roll').disabled","8 Ball swipe completes");
 assert.equal(await ev("PeaDice.ballAnswers.includes(document.querySelector('#dice-total').textContent)"),true);
 for(const [w,h] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
  await sleep(100);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
  const rect=await ev("document.querySelector('#dice-board').getBoundingClientRect().toJSON()");
  assert.ok(rect.width>0&&rect.height>100&&rect.bottom<=h+1,JSON.stringify(rect));
 }
 await send("Page.reload");
 await until("typeof peaDiceShake==='function'&&document.querySelector('#dice-mode-label').textContent==='8 Ball'","8 Ball persists");
 assert.equal(await ev("document.querySelector('#dice-total').textContent"),"–");
 await ev("document.querySelector('#dice-mode-next').click()");
 assert.equal(await ev("document.querySelector('#dice-mode-label').textContent"),"Bottle");
 await ev("document.querySelector('#dice-mode-next').click()");
 assert.equal(await ev("document.querySelector('#dice-mode-label').textContent"),"Coin");
 await ev("document.querySelector('#dice-mode-next').click()");
 assert.equal(await ev("document.querySelector('#dice-mode-label').textContent"),"Dice");
 assert.match(await ev("document.querySelector('.dice-hit').getAttribute('aria-label')"),/D12/);
 // Hold each mode in motion with repeated real-time native pulses.
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"no-preference"}]});
 await ev(`window.worlds=0;window.pulses=0;{const create=PeaDice.createWorld,energize=PeaDice.energize;
 PeaDice.createWorld=(...a)=>{worlds++;return create(...a);};PeaDice.energize=(...a)=>{pulses++;return energize(...a);};}`);
 // Measure the real camera used by each render. A landing, answer
 // reveal, or changing result text must not change its origin or scale.
 await ev("window.cameraFrames=[];{const view=PeaDice.playfieldView;PeaDice.playfieldView=(...a)=>{const v=view(...a);cameraFrames.push({...v,w:a[0],h:a[1]});return v;};}");
 for(const mode of ["dice","coin","ball"]){
  await ev("document.querySelector('#dice-mode-open').click();document.querySelector('[data-mode="+mode+"]').click()");
  await sleep(100);
  await ev("window.cameraFrames=[];peaDiceTilt(tiltCalls.at(-1).token,15,-25)");
  const w0=await ev("worlds"),p0=await ev("pulses");
  await ev("peaDiceShake(shakeCalls.at(-1).token,3.8,1,0,.2)");
  for(let i=0;i<6;i++){
   await sleep(220);
   await ev("peaDiceShake(shakeCalls.at(-1).token,3.8,"+(i%2?1:-1)+",0,.2)");
   assert.equal(await ev("document.querySelector('#dice-roll').disabled"),true);
  }
  assert.equal(await ev("worlds"),w0+(mode==="coin"?0:1));assert.equal(await ev("pulses"),p0+(mode==="coin"?0:6));
  if(mode==="ball"){
   assert.equal(await ev("document.querySelector('.dice-result').getAttribute('aria-busy')"),"true");
   assert.equal(await ev("PeaDice.ballAnswers.includes(document.querySelector('#dice-total').textContent)"),false);
  }
  await until("!document.querySelector('#dice-roll').disabled","Continuous "+mode+" settles after stopping");
  if(mode==="ball")await until("PeaDice.ballAnswers.includes(document.querySelector('#dice-total').textContent)","Pixel noise resolves into answer");
  await sleep(100);
  const cameras=await ev("cameraFrames");
  assert.ok(cameras.length>5,"Rendered animation frames");
  assert.ok(cameras.every(v=>["scale","x","y","w","h"].every(k=>Math.abs(v[k]-cameras[0][k])<1e-6)),mode+" camera/viewport must not jump at start, landing or reveal "+JSON.stringify([cameras[0],cameras.at(-1)]));
  if(mode==="ball"){
   await until("PeaDice.ballAnswers.includes(document.querySelector('#dice-total').textContent)","Pixel noise resolves into answer");
   const oldAnswer=await ev("document.querySelector('#dice-total').textContent");
   await sleep(100);assert.equal(await ev("document.querySelector('#dice-total').textContent"),oldAnswer);
   await ev("peaDiceShake(shakeCalls.at(-1).token,3.8,-1,0,.2)");
   await sleep(400);
   assert.equal(await ev("PeaDice.ballAnswers.includes(document.querySelector('#dice-total').textContent)"),false);
   assert.equal(await ev("document.querySelector('.dice-result').getAttribute('aria-busy')"),"true");
   await ev("peaDiceBackground()");
   assert.equal(await ev("document.querySelector('#dice-board').width*document.querySelector('#dice-board').height"),1);
   assert.equal(await ev("document.querySelector('#dice-total').textContent"),"–");
   assert.equal(await ev("document.querySelector('.dice-result').hasAttribute('aria-busy')"),false);
   await ev("peaDiceForeground()");
  }
 }
 await ev("document.querySelector('#dice-mode-open').click();document.querySelector('[data-mode=\"ball\"]').click()");
 const liveBox=await ev("document.querySelector('#dice-board').getBoundingClientRect().toJSON()");
 const left={x:liveBox.x+liveBox.width*.25,y:liveBox.y+liveBox.height*.30},right={x:liveBox.x+liveBox.width*.75,y:left.y};
 const worldBefore=await ev("worlds"),pulseBefore=await ev("pulses");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[left]});
 await sleep(180);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[right]});
 await sleep(180);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[left]});
 await sleep(180);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[right]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 assert.equal(await ev("worlds"),worldBefore+1);
 assert.ok(await ev("pulses")>=pulseBefore+2,"Continuous drag adds impulses");
 await ev("peaDiceBackground();peaDiceForeground()");
 // Spinner uses the same mode gallery but not the rigid-body simulation.
 await ev("document.querySelector('#dice-mode-open').click();document.querySelector('[data-mode=wheel]').click()");
 await until("!document.querySelector('#dice-mode-dialog').open","Spinner selected");
 assert.equal(await ev("document.querySelector('#wheel-options')===null"),true);
 assert.equal(await ev("document.querySelector('#dice-count-row').hidden"),true);
 assert.equal(await ev("tiltCalls.at(-1).enabled&&tiltCalls.at(-1).absolute"),true);
 // Bottle uses absolute gravity (not the relative camera of dice).
 await ev("peaDiceTilt(tiltCalls.at(-1).token,0,0)");
 const flatBottle=await ev("document.querySelector('#dice-board').toDataURL()");
 // Capture the projected bottle edges; no separate plane is drawn.
 // Positive screen-up reference must displace the elevated bottle toward
 // that side of the screen, rather than mirroring the camera.
 const projection=await ev("("+(()=>{
  const canvas=document.querySelector('#dice-board'),g=canvas.getContext('2d');
  const originals={stroke:g.stroke,moveTo:g.moveTo,lineTo:g.lineTo};
  let strokes=0,points=[];
  g.stroke=function(...args){strokes++;return originals.stroke.apply(this,args);};
  for(const name of ['moveTo','lineTo'])g[name]=function(x,y){points.push([x,y]);return originals[name].call(this,x,y);};
  function sample(roll,pitch){strokes=0;points=[];peaDiceTilt(tiltCalls.at(-1).token,roll,pitch);if(strokes!==4)throw Error("Unexpected plane or bezel strokes: "+strokes);return [0,1].map(i=>(Math.min(...points.map(p=>p[i]))+Math.max(...points.map(p=>p[i])))/2);}
  try{return [sample(30,0),sample(-30,0),sample(0,30),sample(0,-30)];}
  finally{for(const key of Object.keys(originals))g[key]=originals[key];peaDiceTilt(tiltCalls.at(-1).token,0,0);}
 }).toString()+")()");
 assert.ok(projection[0][0]>projection[1][0]+10,"Roll projection must not be mirrored");
 assert.ok(projection[2][1]>projection[3][1]+10,"Pitch projection must not be mirrored");

 await ev("peaDiceTilt(tiltCalls.at(-1).token,25,-30)");
 assert.notEqual(await ev("document.querySelector('#dice-board').toDataURL()"),flatBottle);
 await ev("peaDiceTilt(tiltCalls.at(-1).token,0,0)");
 assert.equal(await ev("document.querySelector('#dice-board').toDataURL()"),flatBottle);
 const bottleTransparency=await ev("(()=>{const c=document.querySelector('#dice-board'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<a.length;i+=4)if(!a[i])n++;return n/(a.length/4);})()");
 assert.ok(bottleTransparency>.94,"No solid faces or plane shadow");
 await ev(`window.bottleFills=0;{const g=document.querySelector('#dice-board').getContext('2d');for(const name of ['fill','fillRect','fillText']){const fn=g[name].bind(g);g[name]=(...a)=>{bottleFills++;return fn(...a);};}}window.dispatchEvent(new Event('pea-appearance'));`);
 assert.equal(await ev("bottleFills"),0);
 // Observe the actual gesture-to-physics path without adding a test
 // interface to production. Reset the mode between comparable gestures.
 await ev(`window.bottlePushes=[];window.bottleSteps=[];{const impulse=PeaDice.bottleImpulse,step=PeaDice.bottleStep;PeaDice.bottleImpulse=(...args)=>{const v=impulse(...args);bottlePushes.push(v);return v;};PeaDice.bottleStep=(...args)=>{const s=step(...args);bottleSteps.push({before:args[1],after:s.velocity});return s;};}`);
 const resetBottle=async()=>{await ev("document.querySelector('#dice-mode-next').click();document.querySelector('#dice-mode-prev').click();peaDiceTilt(tiltCalls.at(-1).token,0,0);bottlePushes=[];bottleSteps=[]");await sleep(70);};
 const swipeBottle=async(side,dx,delay)=>{
  const box=await ev("document.querySelector('#dice-board').getBoundingClientRect().toJSON()"),r=Math.min(box.width,box.height)*.43;
  const start={x:box.x+box.width/2,y:box.y+box.height/2+side*r*.68},end={x:start.x+dx,y:start.y};
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[start]});
  await sleep(delay);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[end]});
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  return await ev("bottlePushes[0]");
 };
 await resetBottle();const slow=await swipeBottle(-1,65,260);assert.ok(slow>0,"Neck pushed right spins clockwise");
 await resetBottle();const fast=await swipeBottle(-1,65,90);assert.ok(fast>slow*1.35,"Faster push has more torque");
 await resetBottle();const reverse=await swipeBottle(-1,-65,90);assert.ok(reverse<0,"Opposite direction");
 await resetBottle();const base=await swipeBottle(1,65,90);assert.ok(base<0,"Pushing base reverses torque");
 await resetBottle();await swipeBottle(-1,65,100);
 const activeSteps=await ev("bottleSteps.length");
 await swipeBottle(-1,-65,90);
 assert.ok(await ev("bottlePushes.length>=2&&bottleSteps.length>="+activeSteps),"Push during spin is admitted");
 await resetBottle();
 const wheelWorlds=await ev("worlds");
 await ev("document.querySelector('#dice-roll').click()");
 assert.equal(await ev("document.querySelector('#dice-roll').disabled"),true);
 assert.equal(await ev("document.querySelector('.dice-result').hidden"),true);
 await until("!document.querySelector('#dice-roll').disabled","Bottle decelerates and stops");
 assert.equal(await ev("document.querySelector('#dice-total').textContent"),"");
 assert.equal(await ev("worlds"),wheelWorlds);
 // The chosen direction is conveyed only by the projected 3D object.
 const bottleImage=await ev("document.querySelector('#dice-board').toDataURL()");
 assert.equal(await ev("document.querySelector('.dice-result').hidden"),true);
 assert.equal(await ev("document.querySelector('#dice-board').getAttribute('aria-label')"),"Bottle");
 await ev("document.querySelector('#dice-roll').click();peaDiceBackground()");
 assert.equal(await ev("document.querySelector('#dice-total').textContent"),"");
 assert.equal(await ev("document.querySelector('#dice-board').width*document.querySelector('#dice-board').height"),1);
 await ev("peaDiceForeground()");
 assert.equal(await ev("document.querySelector('#dice-roll').disabled"),false);
 await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
 const wb=await ev("document.querySelector('#dice-board').getBoundingClientRect().toJSON()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:wb.x+wb.width/2,y:wb.y+wb.height/2}]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 assert.equal(await ev("document.querySelector('.dice-result').hidden&&document.querySelector('#dice-total').textContent===''"),true);
 await ev("peaDiceShake(shakeCalls.at(-1).token,3,1,0,.2)");
 assert.notEqual(await ev("document.querySelector('#dice-board').toDataURL()"),bottleImage);
 assert.equal(await ev("document.querySelector('.dice-result').hidden&&document.querySelector('#dice-total').textContent===''"),true);
 assert.equal(await ev("worlds"),wheelWorlds);
 for(const [w,h] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});await sleep(100);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
  assert.ok(await ev("document.querySelector('#dice-board').getBoundingClientRect().width>0"));
 }
 // The result is a real bottom footer. The stage must consume the
 // remaining viewport, not a fixed fraction with dead space below.
 for(const [w,h] of [[320,480],[360,740],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
  for(const mode of ["coin","dice","ball","wheel"]){
   await ev("document.querySelector('#dice-mode-open').click();document.querySelector('[data-mode="+mode+"]').click();document.activeElement?.blur()");
   await sleep(80);
   const v=await ev(`(()=>{const box=s=>document.querySelector(s).getBoundingClientRect().toJSON();return {stage:box(".dice-stage"),footer:box(".dice-footer"),result:box(".dice-result"),picker:box(".topline"),hidden:document.querySelector(".dice-result").hidden,viewport:innerHeight,height:document.documentElement.scrollHeight,width:document.documentElement.scrollWidth};})()`);
   assert.ok(v.stage.top-v.picker.bottom<12,JSON.stringify(v));
   assert.ok(v.stage.height>100&&v.height<=h+1&&v.width<=w+1,JSON.stringify({mode,w,h,...v}));
   if(mode==="wheel"){assert.equal(v.hidden,true);assert.ok(v.stage.bottom>=h-20,JSON.stringify(v));}
   else{assert.equal(v.hidden,false);assert.ok(v.stage.bottom<=v.footer.top+1&&v.footer.top-v.stage.bottom<12&&v.result.bottom>=h-20&&v.result.bottom<=h+1,JSON.stringify({mode,w,h,...v}));}
  }
 }
 console.log("PASS: expanded stage and bottom result footer across all four modes and five viewport sizes");
 await send("Page.reload");
 await until("typeof peaDiceShake==='function'&&document.querySelector('#dice-mode-label').textContent==='Bottle'","Spinner preference persists");
 assert.equal(await ev("document.querySelector('#wheel-options')===null"),true);
 assert.equal(await ev("document.querySelector('#dice-total').textContent"),"");
 console.log("PASS: bottle animation, continuous direction, touch/shake, cancellation, reduced motion, responsive layout and preferences");
 assert.deepEqual(errors,[]);
 assert.deepEqual(outside,[]);
 console.log("PASS: transparent wireframe, result pips, tilt and variable launch force; physical roll and four-dice migration, multi-dice totals, sensor lifecycle, themes, responsive layout, reduced motion and local preferences");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
