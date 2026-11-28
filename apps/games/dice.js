"use strict";
(()=>{
 const $=id=>document.getElementById(id),canvas=$("dice-board"),ctx=canvas.getContext("2d");
 const TAU=2*Math.PI,MAX=4,KEY="pea-dice-v1",countField=$("dice-count"),shakeField=$("dice-shake");
 const native=window.PeaNative;
 const E=PeaDice,{add,mul,dot,cross,unit,rotate,settled,layout,height,result,readBody,isResting}=E;
 let mode="coin",answer="",answerFrame=0,answerVisual="",answerPhase="",lastInput=-Infinity,count=1,shake=true,shapes=[],dice=[],motion=null,frame=0,token=0,enabled=false,sensorFailed=false,foreground=true,hasRolled=false;
 try{const s=JSON.parse(localStorage.getItem(KEY)||"{}");if(["coin","dice","ball"].includes(s.mode))mode=s.mode;else if(Number.isInteger(s.count))mode="dice";if(Number.isInteger(s.count)&&s.count>=1)count=Math.min(MAX,s.count);if(typeof s.shake==="boolean")shake=s.shake;if(Array.isArray(s.shapes))shapes=s.shapes.slice(0,MAX).map(n=>E.types.includes(n)?n:6);}catch{}
 for(let i=1;i<=MAX;i++){const o=document.createElement("option");o.value=i;o.textContent=i;countField.append(o);}
 countField.value=count;shakeField.checked=shake;
 function save(){try{localStorage.setItem(KEY,JSON.stringify({mode,count,shake,shapes}));}catch{}}
 const randomUint=()=>{const n=new Uint32Array(1);crypto.getRandomValues(n);return n[0];};
 const rand=()=>randomUint()/4294967296;
 let eye=[0,Math.sin(70*Math.PI/180),Math.cos(70*Math.PI/180)],right=unit(cross([0,1,0],eye)),up=cross(eye,right),tiltRoll=0,tiltPitch=0;
 const theme=()=>{const s=getComputedStyle(document.documentElement);return {fg:s.getPropertyValue("--site-fg").trim(),muted:s.getPropertyValue("--site-muted").trim(),accent:s.getPropertyValue("--site-accent").trim()};};
 function camera(roll,pitch){
  if(!Number.isFinite(roll)||!Number.isFinite(pitch))return;
  tiltRoll=Math.max(-40,Math.min(40,roll));tiltPitch=Math.max(-40,Math.min(40,pitch));
  const yaw=tiltRoll*Math.PI/180,elevation=Math.max(42,Math.min(80,70+tiltPitch*.65))*Math.PI/180;
  eye=[Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation)];
  right=unit(cross([0,1,0],eye));up=cross(eye,right);if(!motion)render();
 }
 const modeDialog=$("dice-mode-dialog"),modes=["coin","dice","ball"],coin=()=>mode==="coin",ball=()=>mode==="ball",name=()=>ball()?"8 Ball":coin()?"Coin":"Dice",verb=()=>ball()?"ask":coin()?"flip":"roll";
 const targets=$("dice-targets"),dialog=$("dice-shape-dialog"),names={4:"Tetrahedron",6:"Cube",8:"Octahedron",10:"Pentagonal trapezohedron",12:"Dodecahedron",20:"Icosahedron"};
 let bounds={w:0,h:0,r:1},selected=-1,press=null,pressTimer=0;
 function applyMode(){
  $("dice-mode-label").textContent=name();$("dice-mode-count").textContent=(modes.indexOf(mode)+1)+" / "+modes.length;
  $("dice-count-row").hidden=mode!=="dice";$("dice-total-label").textContent=ball()?"Answer":coin()?"Result":"Total";
  $("dice-game").classList.toggle("ball-mode",ball());
  const label=ball()?"Ask 8 Ball":coin()?"Flip coin":"Roll dice",button=$("dice-roll");
  button.setAttribute("data-fa-label",label);button.setAttribute("aria-label",label);
  AppIcons.set(button,"arrows-rotate",label,true);
  $("dice-shake-label").textContent="Shake to "+verb();
  targets.setAttribute("aria-label",ball()?"8 Ball":coin()?"Coin":"Individual dice");
  for(const b of $("dice-mode-options").children)b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
 }
 function setMode(next){
  if(!modes.includes(next)||next===mode)return;
  mode=next;applyMode();reset();save();sensorStatus();
 }
 function stepMode(n){setMode(modes[(modes.indexOf(mode)+n+modes.length)%modes.length]);}
 $("dice-mode-prev").onclick=()=>stepMode(-1);$("dice-mode-next").onclick=()=>stepMode(1);
 $("dice-mode-open").onclick=()=>modeDialog.showModal();
 $("dice-mode-close").onclick=()=>modeDialog.close();
 for(const b of $("dice-mode-options").children)b.onclick=()=>{setMode(b.dataset.mode);modeDialog.close();};
 let swipe=null,suppressClickUntil=0;
 const carousel=$("dice-mode-carousel");
 carousel.addEventListener("pointerdown",e=>{swipe={x:e.clientX,y:e.clientY};});
 carousel.addEventListener("pointercancel",()=>{swipe=null;});
 carousel.addEventListener("pointerup",e=>{if(swipe&&Math.abs(e.clientX-swipe.x)>40&&Math.abs(e.clientY-swipe.y)<30){stepMode(e.clientX>swipe.x?-1:1);suppressClickUntil=performance.now()+350;}swipe=null;});
 carousel.addEventListener("click",e=>{if(performance.now()<suppressClickUntil){e.stopPropagation();e.preventDefault();}},{capture:true});
 function cancelPress(){clearTimeout(pressTimer);pressTimer=0;const p=press;press=null;if(p&&stage.hasPointerCapture(p.id))try{stage.releasePointerCapture(p.id);}catch{}}
 function choose(i){
  if(mode!=="dice"||motion||i<0||i>=dice.length)return;
  selected=i;$("dice-shape-title").textContent="Die "+(i+1)+" · D"+dice[i].sides;
  for(const button of $("dice-shape-options").children)button.setAttribute("aria-pressed",String(Number(button.dataset.sides)===dice[i].sides));
  dialog.showModal();
 }
 for(const sides of E.types){
  const button=document.createElement("button");button.type="button";button.dataset.sides=sides;
  const title=document.createElement("strong"),name=document.createElement("span");title.textContent="D"+sides;name.textContent=names[sides];button.append(title,name);
  button.onclick=()=>{
   if(selected<0||!dice[selected])return;
   shapes[selected]=sides;dice[selected].sides=sides;dice[selected].value=1;dice[selected].q=settled(sides,1,-.28);dice[selected].y=height(sides,dice[selected].q);
   hasRolled=false;save();selected=-1;dialog.close();updateResult();render();
  };$("dice-shape-options").append(button);
 }
 $("dice-shape-close").onclick=()=>dialog.close();
 dialog.addEventListener("close",()=>{if(!dialog.open)selected=-1;});
 function hitTargets(){
  targets.replaceChildren();
  if(mode!=="dice")return;
  dice.forEach((d,i)=>{
   const b=document.createElement("button");b.type="button";b.className="dice-hit";b.dataset.index=i;b.title="Hold to change die shape";
   b.oncontextmenu=e=>{e.preventDefault();};
   b.onclick=e=>{if(e.detail===0&&!dialog.open)choose(i);};
   targets.append(b);
  });
 }
 const stage=canvas.parentElement;
 function pointerStart(e){
  if(e.button!==0||dialog.open||modeDialog.open||press)return;
  const hit=e.target.closest(".dice-hit");
  e.preventDefault();
  press={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),i:hit&&!motion?Number(hit.dataset.index):-1,pulseX:e.clientX,pulseY:e.clientY,pulseT:performance.now(),samples:[{x:e.clientX,y:e.clientY,t:performance.now()}]};
  try{stage.setPointerCapture(e.pointerId);}catch{}
  if(press.i>=0)pressTimer=setTimeout(()=>{if(press){const i=press.i;cancelPress();choose(i);}},480);
 }
 function pointerMove(e){
  if(press?.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>12){clearTimeout(pressTimer);pressTimer=0;}
  const t=performance.now();press.samples.push({x:e.clientX,y:e.clientY,t});
  while(press.samples.length>2&&t-press.samples[0].t>110)press.samples.shift();
  // Feed sustained drag motion into the active throw as well as flicks.
  const dx=e.clientX-press.pulseX,dy=e.clientY-press.pulseY,dist=Math.hypot(dx,dy),dt=t-press.pulseT;
  if(dist>=20&&dt>=120){
   const force=Math.max(1.8,Math.min(4.5,1.8+dist/Math.max(32,dt)*1.65));
   press.pulseX=e.clientX;press.pulseY=e.clientY;press.pulseT=t;press.pulsed=true;
   launchScreen(force,dx/dist,dy/dist,.35);
  }

 }
 function pointerEnd(e){
  if(press?.id!==e.pointerId)return;
  const p=press;cancelPress();
  const dx=e.clientX-(p.pulsed?p.pulseX:p.x),dy=e.clientY-(p.pulsed?p.pulseY:p.y),distance=Math.hypot(dx,dy);
  if(distance<18)return;
  const now=performance.now(),recent=p.samples.find(a=>now-a.t<=130)||p.samples.at(-1);
  const recentSpeed=Math.hypot(e.clientX-recent.x,e.clientY-recent.y)/Math.max(16,now-recent.t);
  const average=distance/Math.max(32,now-(p.pulsed?p.pulseT:p.t));
  const speed=Math.max(average*.65,recentSpeed);
  const force=Math.max(1.8,Math.min(4.5,1.8+speed*1.65));
  launchScreen(force,dx/distance,dy/distance,.35);
 }
 stage.addEventListener("pointerdown",pointerStart);
 stage.addEventListener("pointermove",pointerMove);
 stage.addEventListener("pointerup",pointerEnd);
 stage.addEventListener("pointercancel",cancelPress);
 stage.addEventListener("lostpointercapture",cancelPress);
 stage.addEventListener("contextmenu",e=>e.preventDefault());
 // Invert the floor projection so a screen-right/up/down/left gesture
 // remains aligned with the visible motion, including a tilted camera.
 function launchScreen(force,sx,sy,lift){
  if(![sx,sy,lift].every(Number.isFinite)){roll(force);return;}
  const det=right[0]*(-up[2])-right[2]*(-up[0]);
  const x=(sx*(-up[2])-right[2]*sy)/det,z=(right[0]*sy+up[0]*sx)/det;
  const n=Math.hypot(x,z),scale=Math.min(1,Math.hypot(sx,sy))/Math.max(n,1e-8);
  roll(force,{x:x*scale,z:z*scale,lift});
 }
 function place(w,h){
  const r=Math.min(w,h)/7.6,tw=w/r-1.6,td=(h/r-2.2)/.94;
  bounds={w,h,r,tw,td};
  const l=layout(dice.length,tw,td);
  dice.forEach((d,i)=>Object.assign(d,{x:l.points[i].x-tw/2,z:l.points[i].y-td/2,y:height(d.sides,d.q)}));
 }
 // Fit the projected invisible tray and the maximum launch height. Camera
 // movement never changes the physics coordinates or the rolled outcome.
 let view={scale:1,x:0,y:0};
 function fitView(){
  const {w,h,tw,td}=bounds,points=[];
  const top=Math.max(3.8,...dice.map(d=>d.y+(d.sides===0?E.ballRadius:d.sides===2?1.36:1)));
  for(const x of [-tw/2,tw/2])for(const z of [-td/2,td/2])for(const y of [0,top]){
   const v=[x,y,z];points.push([dot(v,right),-dot(v,up)]);
  }
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const scale=Math.min(bounds.r,(w-12)/(maxX-minX),(h-12)/(maxY-minY));
  view={scale,x:w/2-(minX+maxX)*scale/2,y:h/2-(minY+maxY)*scale/2};
 }
 function screen(x,y,z){const v=[x,y,z];return [view.x+dot(v,right)*view.scale,view.y-dot(v,up)*view.scale];}
 function renderBall(d,c){
  const center=screen(d.x,d.y,d.z),r=E.ballRadius*view.scale,rotated=E.ballLines.map(([a,b])=>[rotate(d.q,a),rotate(d.q,b)]);
  const project=v=>[center[0]+dot(v,right)*view.scale,center[1]-dot(v,up)*view.scale];
  for(const front of [false,true]){
   ctx.strokeStyle=front?c.fg:c.muted;ctx.globalAlpha=front?.65:.27;ctx.lineWidth=1;ctx.setLineDash(front?[]:[3,4]);ctx.beginPath();
   for(const [a,b] of rotated){
    if((dot(add(a,b),eye)>0)!==front)continue;
    ctx.moveTo(...project(a));ctx.lineTo(...project(b));
   }
   ctx.stroke();
  }
  ctx.globalAlpha=.9;ctx.strokeStyle=c.fg;ctx.setLineDash([]);ctx.beginPath();ctx.arc(...center,r,0,TAU);ctx.stroke();
  // A clear reading window is camera-facing, like looking into the
  // floating answer die. Its outline stays transparent.
  ctx.save();ctx.translate(...center);ctx.strokeStyle=hasRolled&&!motion?c.accent:c.fg;ctx.lineWidth=1.5;ctx.globalAlpha=1;
  ctx.beginPath();ctx.moveTo(0,-r*.78);ctx.lineTo(r*.68,r*.40);ctx.lineTo(-r*.68,r*.40);ctx.closePath();ctx.stroke();
  ctx.fillStyle=hasRolled&&!motion?c.accent:c.fg;ctx.font=Math.max(15,r*.56)+'px "Pixelify Sans",monospace';ctx.textAlign="center";ctx.textBaseline="middle";
  // Keep the full answer in the accessible, wrapping result region.
  ctx.fillText(answerPhase?answerVisual.replace(/\s/g,"").slice(0,3)||"?":motion?"?":"8",0,-r*.02);ctx.restore();ctx.globalAlpha=1;
 }
 function render(){
  const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;if(w<1||h<1)return;
  if(w!==bounds.w||h!==bounds.h){
   if(bounds.w&&bounds.h){bounds.w=w;bounds.h=h;bounds.r=Math.min(w,h)/7.6;}else place(w,h);
  }
  const dpr=Math.min(2,devicePixelRatio||1),pw=Math.round(w*dpr),ph=Math.round(h*dpr);
  if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  fitView();const c=theme(),r=view.scale;
  dice.forEach((d,i)=>{
   const b=targets.children[i];if(!b)return;
   const [px,py]=screen(d.x,d.y,d.z);
   b.style.left=px+"px";b.style.top=py+"px";b.style.width=b.style.height=2*r+"px";
   b.disabled=!!motion;b.setAttribute("aria-label","Die "+(i+1)+", D"+d.sides+(hasRolled?", result "+d.value:"")+". Hold or press Enter to change shape");
  });
  const ordered=dice.slice().sort((a,b)=>dot([a.x,a.y,a.z],eye)-dot([b.x,b.y,b.z],eye));
  for(const d of ordered){
   if(d.sides===0){renderBall(d,c);continue;}
   const mesh=E.meshes[d.sides],proj=v=>screen(...add([d.x,d.y,d.z],rotate(d.q,v)));
   const facing=mesh.faces.map(f=>dot(rotate(d.q,f.n),eye));
   // Rear lines are dashed and muted, like the Tetris cylinder. No face
   // fill, background fill, tray lines, or shadow is ever drawn.
   for(const front of [false,true]){
    ctx.strokeStyle=front?c.fg:c.muted;ctx.globalAlpha=front?.82:.4;
    ctx.lineWidth=Math.max(.85,r*.022);ctx.setLineDash(front?[]:[3,4]);ctx.beginPath();
    for(const edge of mesh.edges){
     if(edge.faces.some(i=>facing[i]>0)!==front)continue;
     ctx.moveTo(...proj(mesh.vertices[edge.a]));ctx.lineTo(...proj(mesh.vertices[edge.b]));
    }
    ctx.stroke();ctx.setLineDash([]);
    for(let i=0;i<mesh.faces.length;i++){
     if((facing[i]>0)!==front)continue;
     const f=mesh.faces[i];
     // One affine transform per face, rather than projecting every
     // vertex of every circular pip. Even D20 remains inexpensive.
     const center=proj(f.center),u=rotate(d.q,f.u),v=rotate(d.q,f.v);
     const ux=dot(u,right)*r,uy=-dot(u,up)*r,vx=dot(v,right)*r,vy=-dot(v,up)*r;
     if(Math.abs(ux*vy-uy*vx)<.01)continue;
     ctx.save();ctx.transform(ux,uy,vx,vy,center[0],center[1]);
     if(d.sides===2){
      if(f.value){
       const chosen=hasRolled&&!motion&&f.value===d.value;
       ctx.strokeStyle=chosen?c.accent:front?c.fg:c.muted;ctx.globalAlpha=chosen?1:front?.9:.16;
       ctx.lineWidth=.035;ctx.setLineDash([]);ctx.beginPath();
       // Ring and H/T on each transparent cap. Opposite cap is muted.
       ctx.arc(0,0,.98,0,TAU);ctx.stroke();ctx.beginPath();
       if(f.value===1){ctx.moveTo(-.30,-.44);ctx.lineTo(-.30,.44);ctx.moveTo(.30,-.44);ctx.lineTo(.30,.44);ctx.moveTo(-.30,0);ctx.lineTo(.30,0);}
       else{ctx.moveTo(-.36,-.44);ctx.lineTo(.36,-.44);ctx.moveTo(0,-.44);ctx.lineTo(0,.44);}
       ctx.lineWidth=.085;ctx.stroke();
      }
      ctx.restore();continue;
     }
     for(const accent of [false,true]){
      ctx.fillStyle=accent?c.accent:front?c.fg:c.muted;ctx.globalAlpha=accent?1:front?.9:.38;ctx.beginPath();
      for(const pip of f.pips){
       if((hasRolled&&!motion&&pip.value===d.value)!==accent)continue;
       const delta=E.sub(pip.p,f.center),x=dot(delta,f.u),y=dot(delta,f.v);
       ctx.moveTo(x+pip.radius,y);ctx.arc(x,y,pip.radius,0,TAU);
      }
      ctx.fill();
     }
     ctx.restore();
    }
   }
  }
  ctx.globalAlpha=1;
 }
 const total=$("dice-total"),resultRegion=total.closest(".dice-result");
 function clearAnswerAnimation(){
  cancelAnimationFrame(answerFrame);answerFrame=0;answerPhase="";answerVisual="";
  resultRegion.removeAttribute("aria-busy");total.removeAttribute("aria-hidden");
 }
 function showNoise(text){
  answerVisual=text;total.textContent=text;total.setAttribute("aria-hidden","true");resultRegion.setAttribute("aria-busy","true");
 }
 function startNoise(){
  const previous=answerVisual||answer||"##################",began=performance.now();
  clearAnswerAnimation();answerPhase="noise";
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){showNoise("…");return;}
  let last=-Infinity;
  function animate(now){
   if(answerPhase!=="noise"||!ball())return;
   if(now-last>=55){
    last=now;const lock=Math.floor(previous.length*Math.max(0,1-(now-began)/300));
    showNoise(E.scrambleText(previous,lock));
   }
   answerFrame=requestAnimationFrame(animate);
  }
  showNoise(previous);answerFrame=requestAnimationFrame(animate);
 }
 function composeAnswer(){
  clearAnswerAnimation();
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){updateResult();render();return;}
  answerPhase="compose";const began=performance.now();let last=-Infinity;
  showNoise(E.scrambleText(answer,0));
  function animate(now){
   if(answerPhase!=="compose"||!ball())return;
   const progress=Math.min(1,(now-began)/650);
   if(progress>=1){clearAnswerAnimation();updateResult();render();return;}
   if(now-last>=55){last=now;showNoise(E.scrambleText(answer,Math.floor(progress*answer.length)));render();}
   answerFrame=requestAnimationFrame(animate);
  }
  answerFrame=requestAnimationFrame(animate);
 }
 function updateResult(){
  const values=dice.map(d=>d.value);
  $("dice-total").textContent=hasRolled?(ball()?answer:coin()?(values[0]===1?"Heads":"Tails"):values.reduce((a,b)=>a+b,0)):"–";
  $("dice-values").textContent=mode!=="dice"?"":hasRolled?values.join(" + "):dice.map(d=>"D"+d.sides).join(" · ");
  canvas.setAttribute("aria-label",ball()?(hasRolled?"8 Ball: "+answer:"Ready to ask 8 Ball"):coin()?(hasRolled?"Coin: "+$("dice-total").textContent:"Ready to flip coin"):hasRolled?"Dice: "+values.join(", "):"Ready to roll "+count+" dice");
 }
 function reset(){
  cancelAnimationFrame(frame);frame=0;motion=null;hasRolled=false;answer="";clearAnswerAnimation();cancelPress();
  while(shapes.length<count)shapes.push(6);
  dice=Array.from({length:mode!=="dice"?1:count},(_,i)=>{const sides=ball()?0:coin()?2:shapes[i];return {sides,value:1,q:settled(sides,1,-.28),x:0,y:0};});
  bounds.w=0;countField.disabled=false;$("dice-roll").disabled=false;hitTargets();updateResult();render();
 }
 function cancelRoll(){
  if(!motion&&!answerPhase)return;clearAnswerAnimation();cancelAnimationFrame(frame);frame=0;motion=null;hasRolled=false;countField.disabled=false;$("dice-roll").disabled=false;updateResult();render();sensorStatus(ball()?"Interrupted. Ask again.":coin()?"Flip interrupted. Flip again.":"Roll interrupted. Roll again.");
 }
 function finish(settled){
  if(!motion)return;cancelAnimationFrame(frame);frame=0;
  const values=dice.map(d=>result(d.sides,d.q));
  hasRolled=settled&&(ball()||values.every(v=>v!==null));
  if(hasRolled){if(ball())answer=E.ballAnswer(randomUint);else dice.forEach((d,i)=>d.value=values[i]);}
  motion=null;countField.disabled=false;$("dice-roll").disabled=false;
  if(ball()&&hasRolled)composeAnswer();else{clearAnswerAnimation();updateResult();render();}sensorStatus(hasRolled?undefined:(ball()?"Ball did not settle. Ask again.":coin()?"Coin did not settle. Flip again.":"Dice did not settle. Roll again."));
 }
 function tick(now){
  if(!motion)return;
  const m=motion;
  m.acc+=m.reduced?.75:Math.min(.10,Math.max(0,(now-m.last)/1000));m.last=now;
  let state="moving";
  while(m.acc>=1/120){
   state=E.advance(PeaCannon,m,dice,rand);m.acc-=1/120;
   if(state!=="moving"){m.acc=0;break;}
  }
  m.bodies.forEach((b,i)=>Object.assign(dice[i],readBody(b)));
  if(state!=="moving"&&now-lastInput>=720){finish(state==="settled");return;}
  if(!m.reduced)render();frame=requestAnimationFrame(tick);
 }
 function startThrow(force=2.6,direction=null){
  if(!direction)place(bounds.w,bounds.h);
  const physics=E.createWorld(PeaCannon,bounds.tw,bounds.td,dice,rand,force,direction),start=performance.now();
  motion={...physics,last:start,acc:0,elapsed:0,stable:0,force,reduced:matchMedia("(prefers-reduced-motion: reduce)").matches};
  sensorStatus(ball()?"Thinking…":coin()?"Flipping…":"Rolling…");frame=requestAnimationFrame(tick);
 }
 function roll(force=2.6,direction=null){
  if(dialog.open||modeDialog.open||document.hidden||!foreground||!bounds.w)return;
  force=Number.isFinite(force)?force:2.6;lastInput=performance.now();
  if(ball()&&!motion)startNoise();
  hasRolled=false;countField.disabled=true;$("dice-roll").disabled=true;
  if(!ball())$("dice-total").textContent="…";
  $("dice-values").textContent="";canvas.setAttribute("aria-label",ball()?"8 Ball shaking":coin()?"Coin flipping":"Dice rolling");
  if(motion){
   E.energize(PeaCannon,motion,dice,rand,force,direction);
   return;
  }
  startThrow(force,direction);
 }
 let peaks=0,lastPeak=-Infinity,lastShake=-Infinity,peakG=0,gravity=null,peakVector=[0,0,0];
 function browserMotion(e){
  const now=performance.now(),a=e.acceleration,raw=e.accelerationIncludingGravity;
  let v;
  if(a&&[a.x,a.y,a.z].every(Number.isFinite))v=[a.x,a.y,a.z];
  else{
   if(!raw||![raw.x,raw.y,raw.z].every(Number.isFinite))return;
   const values=[raw.x,raw.y,raw.z],rawG=Math.hypot(...values)/9.80665;
   if(rawG>=.65&&rawG<=1.35)gravity=gravity?gravity.map((x,i)=>x+.12*(values[i]-x)):values;
   if(!gravity)return;
   v=values.map((x,i)=>x-gravity[i]);
  }
  const n=Math.hypot(...v),g=n/9.80665;
  const active=now-lastShake<=650;
  if(g<(active?.65:1.2))return;if(now-lastPeak>550){peaks=0;peakG=0;}
  if(g>peakG){peakG=g;peakVector=v.map(x=>x/n);}
  if(now-lastPeak<75)return;lastPeak=now;
  if((++peaks>=2||active)&&now-lastShake>=160){peaks=0;lastShake=now;
   const angle=(window.screen.orientation?.angle||0)*Math.PI/180,[x,y,z]=peakVector;
   launchScreen(peakG+.6,x*Math.cos(angle)+y*Math.sin(angle),x*Math.sin(angle)-y*Math.cos(angle),z);peakG=0;}
 }
 function syncSensor(){
  const on=shake&&foreground&&!document.hidden&&!sensorFailed;
  if(on===enabled)return;
  enabled=on;token++;
  if(native?.setDiceShake)native.setDiceShake(on,token);
  else if(on)addEventListener("devicemotion",browserMotion);else removeEventListener("devicemotion",browserMotion);
 }
 function sensorStatus(message){
  $("dice-status").textContent=message||(ball()?(sensorFailed?"Motion sensor unavailable. Swipe to ask.":shake?"Ask a question, then shake or swipe.":"Ask a question, then swipe."):coin()?(sensorFailed?"Motion sensor unavailable. Swipe to flip.":shake?"Shake or swipe to flip.":"Swipe to flip."):(sensorFailed?"Motion sensor unavailable. Swipe to roll.":shake?"Shake or swipe to roll. Hold a die to change its shape." :"Swipe to roll. Hold a die to change its shape."));
 }
 window.peaDiceShake=(t,g,x,y,z)=>{if(enabled&&t===token)launchScreen(g,x,y,z);};
 window.peaDiceShakeUnavailable=t=>{if(t!==token)return;sensorFailed=true;shakeField.disabled=true;syncSensor();sensorStatus();};
 let tiltEnabled=false,tiltToken=0,baseOrientation=null;
 function browserTilt(e){
  if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return;
  if(!baseOrientation)baseOrientation=[e.gamma,e.beta];
  const delta=(a,b)=>((a-b+540)%360)-180;
  camera(delta(e.gamma,baseOrientation[0]),delta(e.beta,baseOrientation[1]));
 }
 function syncTilt(){
  const on=foreground&&!document.hidden;
  if(on===tiltEnabled)return;
  tiltEnabled=on;tiltToken++;baseOrientation=null;
  if(native?.setDiceTilt)native.setDiceTilt(on,tiltToken);
  else if(on)addEventListener("deviceorientation",browserTilt);else removeEventListener("deviceorientation",browserTilt);
 }
 window.peaDiceTilt=(t,roll,pitch)=>{if(tiltEnabled&&t===tiltToken)camera(roll,pitch);};
 window.peaDiceForeground=()=>{foreground=true;if(native?.setDiceShake)enabled=false;if(native?.setDiceTilt)tiltEnabled=false;syncSensor();syncTilt();};
 window.peaDiceBackground=()=>{foreground=false;cancelPress();cancelRoll();syncSensor();syncTilt();};
 $("dice-roll").onclick=()=>roll();
 countField.onchange=()=>{const n=Number(countField.value);if(Number.isInteger(n)&&n>=1&&n<=MAX&&!motion){count=n;reset();save();}};
 shakeField.onchange=()=>{shake=shakeField.checked;save();syncSensor();sensorStatus();};
 addEventListener("pea-appearance",render);new ResizeObserver(render).observe(canvas);
 document.addEventListener("visibilitychange",()=>{if(document.hidden){cancelPress();cancelRoll();}syncSensor();syncTilt();});
 addEventListener("pagehide",()=>{foreground=false;cancelPress();cancelRoll();syncSensor();syncTilt();});
 addEventListener("pageshow",()=>{foreground=true;syncSensor();syncTilt();});
 if(native?.diceShakeAvailable&&!native.diceShakeAvailable()){sensorFailed=true;shakeField.disabled=true;}
 applyMode();reset();save();syncSensor();syncTilt();sensorStatus();
})();
