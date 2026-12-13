"use strict";
/** Own the Chance board, stable throw envelope and localized controls for this page. */
(()=>{
 const $=id=>document.getElementById(id),canvas=$("dice-board"),ctx=canvas.getContext("2d");
 const TAU=2*Math.PI,MAX=4,KEY="pea-dice-v1",countField=$("dice-count");
 const native=window.PeaNative;
 const E=PeaDice,{add,mul,dot,cross,unit,rotate,settled,layout,height,result,readBody,isResting}=E;
 let wheelAngle=0,wheelMotion=null,wheelFrame=0,bottleRoll=0,bottlePitch=0,coinAngle=0;
 let mode="coin",answer="",answerFrame=0,answerPhase="",lastInput=-Infinity,count=1,shapes=[],dice=[],motion=null,frame=0,token=0,enabled=false,sensorFailed=false,foreground=true,hasRolled=false;
 try{const s=JSON.parse(localStorage.getItem(KEY)||"{}");if(["coin","dice","ball","wheel"].includes(s.mode))mode=s.mode;else if(Number.isInteger(s.count))mode="dice";if(Number.isInteger(s.count)&&s.count>=1)count=Math.min(MAX,s.count);if(Array.isArray(s.shapes))shapes=s.shapes.slice(0,MAX).map(n=>E.types.includes(n)?n:6);}catch{}
 for(let i=1;i<=MAX;i++){
  const b=document.createElement("button");b.type="button";b.dataset.count=i;b.textContent=i;
  b.setAttribute("aria-label",tr(i===1?"1 die":i+" dice"));
  b.onclick=()=>{if(mode==="dice"&&!motion&&count!==i){count=i;reset();save();}};
  countField.append(b);
 }
 function syncCount(disabled=false){
  for(const b of countField.children){b.disabled=disabled;b.setAttribute("aria-pressed",String(Number(b.dataset.count)===count));}
 }
 syncCount();
 function save(){try{localStorage.setItem(KEY,JSON.stringify({mode,count,shapes}));}catch{}}
 const randomUint=()=>{const n=new Uint32Array(1);crypto.getRandomValues(n);return n[0];};
 const rand=()=>randomUint()/4294967296;
 let {eye,right,up,pose:cameraPose}=E.overheadCamera();
 const theme=()=>{const s=getComputedStyle(document.documentElement);return {fg:s.getPropertyValue("--site-fg").trim(),muted:s.getPropertyValue("--site-muted").trim(),accent:s.getPropertyValue("--site-accent").trim(),bg:s.getPropertyValue("--site-bg").trim()};};
 function camera(roll,pitch){
  if(!Number.isFinite(roll)||!Number.isFinite(pitch))return;
  bottleRoll=roll;bottlePitch=pitch;
  ({eye,right,up,pose:cameraPose}=E.overheadCamera(roll,pitch));
  // Retain the ball's physical orientation once a result has been shown.
  if(!motion)render();
 }
 const modeDialog=$("dice-mode-dialog"),modes=["coin","dice","ball","wheel"],coin=()=>mode==="coin",ball=()=>mode==="ball",wheel=()=>mode==="wheel",name=()=>wheel()?"Bottle":ball()?"8 Ball":coin()?"Coin":"Dice";
 const targets=$("dice-targets"),dialog=$("dice-shape-dialog"),names={4:"Tetrahedron",6:"Cube",8:"Octahedron",10:"Pentagonal trapezohedron",12:"Dodecahedron",20:"Icosahedron"};
 let bounds={w:0,h:0,r:1},selected=-1,press=null,pressTimer=0;
 function applyMode(){
  $("dice-mode-label").textContent=tr(name());$("dice-mode-count").textContent=(modes.indexOf(mode)+1)+" / "+modes.length;
  $("dice-count-row").hidden=mode!=="dice";$("dice-total-label").textContent=tr(ball()?"Answer":coin()?"Result":"Total");
  $("dice-game").classList.toggle("ball-mode",ball());$("dice-game").classList.toggle("bottle-mode",wheel());$("dice-total").closest(".dice-result").hidden=wheel();
  const label=wheel()?"Spin":ball()?"Ask 8 Ball":coin()?"Flip coin":"Roll dice",button=$("dice-roll");
  button.setAttribute("data-fa-label",label);button.setAttribute("aria-label",label);
  AppIcons.set(button,"arrows-rotate",label);
  targets.setAttribute("aria-label",wheel()?tr("Bottle"):ball()?"8 Ball":coin()?"Coin":"Individual dice");
  for(const b of $("dice-mode-options").children)b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
 }
 function setMode(next){
  if(!modes.includes(next)||next===mode)return;
  mode=next;applyMode();reset();save();syncTilt();
 }
 function stepMode(n){setMode(modes[(modes.indexOf(mode)+n+modes.length)%modes.length]);}
 $("dice-mode-prev").onclick=()=>stepMode(-1);$("dice-mode-next").onclick=()=>stepMode(1);
 $("dice-mode-open").onclick=()=>{fillPreviewCards($("dice-mode-options"));modeDialog.showModal();};
 $("dice-mode-close").onclick=()=>modeDialog.close();
 for(const b of $("dice-mode-options").children){
  b.classList.add("visual-card");const label=document.createElement("span");label.textContent=b.textContent;b.replaceChildren(label);
  b.onclick=()=>{setMode(b.dataset.mode);modeDialog.close();};
 }
 modeDialog.addEventListener("close",()=>{if(!modeDialog.open)releasePreviewCards($("dice-mode-options"));});
 let swipe=null,suppressClickUntil=0;
 const carousel=$("dice-mode-carousel");
 carousel.addEventListener("pointerdown",e=>{swipe={x:e.clientX,y:e.clientY};});
 carousel.addEventListener("pointercancel",()=>{swipe=null;});
 carousel.addEventListener("pointerup",e=>{if(swipe&&Math.abs(e.clientX-swipe.x)>40&&Math.abs(e.clientY-swipe.y)<30){stepMode(e.clientX>swipe.x?-1:1);suppressClickUntil=performance.now()+350;}swipe=null;});
 carousel.addEventListener("click",e=>{if(performance.now()<suppressClickUntil){e.stopPropagation();e.preventDefault();}},{capture:true});
 function cancelPress(){clearTimeout(pressTimer);pressTimer=0;const p=press;press=null;if(p&&stage.hasPointerCapture(p.id))try{stage.releasePointerCapture(p.id);}catch{}}
 /** Substitute the one-based die number, side count and optional rolled value after translation. */
 function dieLabel(pattern,i){
  return tr(pattern).replace("{number}",i+1).replace("{sides}",dice[i].sides).replace("{value}",dice[i].value);
 }
 /** Open the shape chooser only for an idle die in the current set. */
 function choose(i){
  if(mode!=="dice"||motion||i<0||i>=dice.length)return;
  selected=i;$("dice-shape-title").textContent=dieLabel("Die {number} · D{sides}",i);
  for(const button of $("dice-shape-options").children)button.setAttribute("aria-pressed",String(Number(button.dataset.sides)===dice[i].sides));
  fillPreviewCards($("dice-shape-options"));dialog.showModal();
 }
 for(const sides of E.types){
  const button=document.createElement("button");button.type="button";button.className="visual-card";button.dataset.sides=sides;
  const title=document.createElement("strong"),name=document.createElement("span");title.textContent="D"+sides;name.textContent=tr(names[sides]);button.append(title,name);
  button.onclick=()=>{
   if(selected<0||!dice[selected])return;
   shapes[selected]=sides;dice[selected].sides=sides;dice[selected].value=1;dice[selected].q=settled(sides,1,-.28);dice[selected].y=height(sides,dice[selected].q);
   hasRolled=false;save();selected=-1;dialog.close();updateResult();render();
  };$("dice-shape-options").append(button);
 }
 $("dice-shape-close").onclick=()=>dialog.close();
 dialog.addEventListener("close",()=>{if(!dialog.open){selected=-1;releasePreviewCards($("dice-shape-options"));}});
 function hitTargets(){
  targets.replaceChildren();
  if(mode!=="dice")return;
  dice.forEach((d,i)=>{
   const b=document.createElement("button");b.type="button";b.className="dice-hit";b.dataset.index=i;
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
  if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>=8)press.moved=true;
  if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>12){clearTimeout(pressTimer);pressTimer=0;}
  const t=performance.now();press.samples.push({x:e.clientX,y:e.clientY,t});
  while(press.samples.length>2&&t-press.samples[0].t>110)press.samples.shift();
  if(wheel()){
   const dx=e.clientX-press.pulseX,dy=e.clientY-press.pulseY,dt=t-press.pulseT;
   if(Math.hypot(dx,dy)>=18&&dt>=80){
    pushBottle(press.pulseX,press.pulseY,dx,dy,dt);
    press.pulseX=e.clientX;press.pulseY=e.clientY;press.pulseT=t;press.pulsed=true;
   }
   return;
  }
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
  if(wheel()){
   if(distance>=8)pushBottle(p.pulsed?p.pulseX:p.x,p.pulsed?p.pulseY:p.y,dx,dy,performance.now()-(p.pulsed?p.pulseT:p.t));
   else if(!p.pulsed&&!p.moved&&distance<8)roll();
   return;
  }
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
  if(wheel()){
   // A shake acts at the neck; direction is in screen coordinates.
   const c=E.overheadCamera(bottleRoll,bottlePitch),tip=[.78*Math.sin(wheelAngle),.215,-.78*Math.cos(wheelAngle)];
   const point=[dot(tip,c.right),-dot(tip,c.up)];
   spinWheel(E.bottleImpulse(wheelAngle,c,point,[sx*force*3,sy*force*3]));
   return;
  }
  const det=right[0]*(-up[2])-right[2]*(-up[0]);
  const x=(sx*(-up[2])-right[2]*sy)/det,z=(right[0]*sy+up[0]*sx)/det;
  const n=Math.hypot(x,z),scale=Math.min(1,Math.hypot(sx,sy))/Math.max(n,1e-8);
  roll(force,{x:x*scale,z:z*scale,lift});
 }
 function place(w,h){
  const r=Math.min(w,h)/7.6,tw=w/r-1.6,td=(h/r-2.2)/.94;
  bounds={w,h,r,tw,td};
  if(!dice.length)return;
  const l=layout(dice.length,tw,td);
  dice.forEach((d,i)=>Object.assign(d,{x:coin()?0:l.points[i].x-tw/2,z:coin()?0:l.points[i].y-td/2,y:height(d.sides,d.q)}));
 }
 // Frame the invisible physical arena, not the current object bounds.
 // Neither landing nor the answer reveal changes scale or screen origin.
 let view={scale:1,x:0,y:0};
 function fitView(){
  const {w,h,tw,td}=bounds;
  const unit=Math.min(w,h);
  view=coin()?E.playfieldView(w,h,right,up,4.2,4.2,6.1,unit*.145):
   E.playfieldView(w,h,right,up,tw+.3,td+.3,6.5,bounds.r);
 }
 function screen(x,y,z){const v=[x,y,z];return [view.x+dot(v,right)*view.scale,view.y-dot(v,up)*view.scale];}
 // The physical sphere spins normally. Once a throw has settled, the
 // reading surface turns toward the reader; this cosmetic reveal does not
 // change the collision simulation or the independently selected answer.
 let ballPose=null,ballRevealFrom=null,ballRevealTo=null,ballLayoutKey="",ballLayout=[],ballPixels=[],pixelProgress=1,pixelFrame=0;
 const pixelGrid=80,pixelCanvas=document.createElement("canvas");pixelCanvas.width=136;pixelCanvas.height=120;
 const pixelContext=pixelCanvas.getContext("2d",{willReadFrequently:true});
 function readerPose(){return cameraPose.slice();}
 function renderBall(d,c){
  const center=screen(d.x,d.y,d.z),r=E.ballRadius*view.scale,q=motion?d.q:ballPose||readerPose();
  const axes=[[1,0,0],[0,1,0],[0,0,1]].map(v=>rotate(q,v));
  const sx=axes.map(v=>dot(v,right)*view.scale),sy=axes.map(v=>-dot(v,up)*view.scale),depth=axes.map(v=>dot(v,eye));
  const project=v=>[center[0]+dot(v,sx),center[1]+dot(v,sy)];
  for(const front of [false,true]){
   ctx.strokeStyle=c.fg;ctx.globalAlpha=front?.8:.28;ctx.lineWidth=front?.8:.55;ctx.setLineDash(front?[]:[2.5,3.5]);ctx.beginPath();
   for(const [a,b] of E.ballLines){
    if(((dot(a,depth)+dot(b,depth))>0)!==front)continue;
    ctx.moveTo(...project(a));ctx.lineTo(...project(b));
   }
   ctx.stroke();
  }
  ctx.globalAlpha=.8;ctx.strokeStyle=c.fg;ctx.lineWidth=.8;ctx.setLineDash([]);ctx.beginPath();ctx.arc(...center,r,0,TAU);ctx.stroke();
  // Clip the curved window against the sphere's visible hemisphere.
  // Normalized edge intersections lie exactly on the sphere silhouette.
  const visible=[],verts=E.ballWindow;
  for(let i=0;i<verts.length;i++){
   const a=verts[i],b=verts[(i+1)%verts.length],da=dot(a,depth),db=dot(b,depth);
   if(da>=0)visible.push(a);
   if((da>=0)!==(db>=0))visible.push(mul(unit(add(a,mul(E.sub(b,a),da/(da-db)))),E.ballRadius));
  }
  if(visible.length<3)return;
  // A true transparent knockout: neither the near nor the rear wireframe
  // shows through the reading window. No opaque background is added.
  ctx.save();ctx.globalAlpha=1;ctx.beginPath();
  visible.forEach((v,i)=>{const p=project(v);if(i)ctx.lineTo(...p);else ctx.moveTo(...p);});ctx.closePath();
  ctx.globalCompositeOperation="destination-out";ctx.fill();ctx.globalCompositeOperation="source-over";
  ctx.strokeStyle=c.fg;ctx.lineWidth=.8;ctx.stroke();ctx.clip();
  const text=answerPhase==="compose"?answer:answerPhase==="noise"?answer||"8":hasRolled?answer:"8";
  const progress=answerPhase?pixelProgress:1;
  if(text!==ballLayoutKey){
   ballLayoutKey=text;ballLayout=E.ballTextLayout(text,(line,size)=>{pixelContext.font=(size*1000)+'px "Pixelify Sans",monospace';return pixelContext.measureText(line).width/1000;});
   pixelContext.clearRect(0,0,pixelCanvas.width,pixelCanvas.height);
   pixelContext.fillStyle="#fff";pixelContext.textAlign="center";pixelContext.textBaseline="middle";
   for(const line of ballLayout){
    pixelContext.font=(line.size*pixelGrid)+'px "Pixelify Sans",monospace';
    pixelContext.fillText(line.text,pixelCanvas.width/2,(.98-line.y)*pixelGrid);
   }
   const data=pixelContext.getImageData(0,0,pixelCanvas.width,pixelCanvas.height).data;
   ballPixels=[];
   for(let iy=0;iy<pixelCanvas.height;iy++)for(let ix=0;ix<pixelCanvas.width;ix++){
    const x=(ix+.5-pixelCanvas.width/2)/pixelGrid,y=.98-(iy+.5)/pixelGrid;
    if(y<-.435||y>.86||Math.abs(x)>E.windowWidth(y+1/pixelGrid)-.05)continue;
    const target=data[(iy*pixelCanvas.width+ix)*4+3]>105;
    // Cache each tiny spherical quad. The pixels follow the curved window
    // instead of behaving like a flat screen-space overlay.
    const d=.49/pixelGrid;
    ballPixels.push({ix,iy,target,normal:E.ballSurface(x,y),corners:[E.ballSurface(x-d,y+d),E.ballSurface(x+d,y+d),E.ballSurface(x+d,y-d),E.ballSurface(x-d,y-d)]});
   }
  }
  ctx.fillStyle=hasRolled&&!motion||answerPhase?c.accent:c.fg;ctx.beginPath();
  for(const pixel of ballPixels){
   if(dot(pixel.normal,depth)<=0||!E.ballPixel(pixel.ix,pixel.iy,pixel.target,progress,pixelFrame))continue;
   pixel.corners.forEach((v,i)=>{const p=project(v);if(i)ctx.lineTo(...p);else ctx.moveTo(...p);});ctx.closePath();
  }
  ctx.fill();
  ctx.restore();ctx.globalAlpha=1;
 }
 // The same front/rear line language as Compass and the other 3D dice.
 // The bottle is a free-standing wireframe, without a platform or bezel.
 function drawWheel(g,w,h,c,angle,selected=false,roll=0,pitch=0){
  const r=Math.max(12,Math.min(w,h)*.43),cx=w/2,cy=h/2;
  const camera=E.overheadCamera(roll,pitch);
  const sn=Math.sin(angle),cs=Math.cos(angle);
  const world=(x,y,z)=>[x*cs-z*sn,y,x*sn+z*cs];
  const project=p=>[cx+r*dot(p,camera.right),cy-r*dot(p,camera.up)];
  const facing=p=>dot(p,camera.eye);
  const path=(points,closed=false)=>{g.beginPath();points.forEach((v,i)=>{const p=project(v);if(i)g.lineTo(...p);else g.moveTo(...p);});if(closed)g.closePath();g.stroke();};
  const line=(color,width,opacity=1,dash=[])=>{g.strokeStyle=color;g.lineWidth=width;g.globalAlpha=opacity;g.setLineDash(dash);};
  g.save();g.lineCap="round";g.lineJoin="round";
  const profile=[[.70,.13],[.68,.19],[.62,.215],[.34,.215],[-.07,.215],[-.19,.215],[-.30,.185],[-.40,.11],[-.46,.079],[-.68,.079],[-.70,.095],[-.80,.095],[-.83,.078]];
  const n=24,y0=.215;
  const rings=profile.map(([z,radius])=>Array.from({length:n},(_,i)=>{const a=i*TAU/n;return world(radius*Math.cos(a),y0+radius*Math.sin(a),z);}));
  const edges=[];
  const normal=(a,slope=0)=>world(...unit([Math.cos(a),Math.sin(a),-slope]));
  const slopeAt=j=>{const [z0,r0]=profile[j], [z1,r1]=profile[j+1];return (r1-r0)/(z1-z0);};
  const faceFront=(j,i)=>j<0?facing(world(0,0,1))>0:j>=rings.length-1?facing(world(0,0,-1))>0:facing(normal((i+.5)*TAU/n,slopeAt(j)))>0;
  // Circumferential hoops and sparse longitudinal generatrices: no filled faces.
  for(let j=0;j<rings.length;j++){
   for(let i=0;i<n;i++){
    const k=(i+1)%n;edges.push({a:rings[j][i],b:rings[j][k],front:faceFront(j-1,i)||faceFront(j,i),cap:j>=10});
    if(j+1<rings.length&&i%3===0)edges.push({a:rings[j][i],b:rings[j+1][i],front:faceFront(j,i)||faceFront(j,(i+n-1)%n),cap:j>=10});
   }
   // Add the exact projected silhouette, including between sampled meridians.
   if(j+1<rings.length)for(const side of [-1,1]){
    const [z0,r0]=profile[j],[z1,r1]=profile[j+1];
    const a=side*r0,b=side*r1;
    // The projected circular section's tangent is perpendicular to the
    // projected axis. Solve its radial direction in the local cross-section.
    const center=project(world(0,y0,z0)),end=project(world(0,y0,z1));
    const dx=end[0]-center[0],dy=end[1]-center[1];
    const px=project(world(1,y0,z0)),py=project(world(0,y0+1,z0));
    const kx=dx*(px[1]-center[1])-dy*(px[0]-center[0]),ky=dx*(py[1]-center[1])-dy*(py[0]-center[0]);
    const norm=Math.hypot(kx,ky)||1;
    edges.push({a:world(a*kx/norm,y0+a*ky/norm,z0),b:world(b*kx/norm,y0+b*ky/norm,z1),front:true,cap:j>=10});
   }
  }
  for(const front of [false,true])for(const cap of [false,true]){
   line(front&&cap&&selected?c.accent:c.fg,front?(cap&&selected?1.05:.8):.55,front?.8:.28,front?[]:[2.5,3.5]);
   g.beginPath();for(const e of edges){if(e.front!==front||e.cap!==cap)continue;g.moveTo(...project(e.a));g.lineTo(...project(e.b));}g.stroke();
  }
  g.restore();
 }
 function stopWheel(){
  cancelAnimationFrame(wheelFrame);wheelFrame=0;wheelMotion=null;
 }
 function pushBottle(x,y,dx,dy,elapsed){
  const rect=canvas.getBoundingClientRect(),r=Math.max(12,Math.min(rect.width,rect.height)*.43);
  const dt=Math.max(.025,elapsed/1000);
  const point=[(x-rect.left-rect.width/2)/r,(y-rect.top-rect.height/2)/r];
  const camera=E.overheadCamera(bottleRoll,bottlePitch);
  spinWheel(E.bottleImpulse(wheelAngle,camera,point,[dx/r/dt,dy/r/dt]));
 }
 function spinWheel(impulse){
  if(!foreground||document.hidden||!wheel()||!Number.isFinite(impulse)||Math.abs(impulse)<.12)return;
  // A new push adds to the current momentum, or brakes/reverses it.
  // Never pick a new random target for a directional push.
  const now=performance.now();
  if(wheelMotion){
   const state=E.bottleStep(wheelAngle,wheelMotion.velocity,(now-wheelMotion.last)/1000);
   wheelAngle=state.angle;impulse+=state.velocity;
  }
  const plan={velocity:Math.max(-E.bottleMaxSpeed,Math.min(E.bottleMaxSpeed,impulse)),last:now};
  stopWheel();wheelMotion=plan;hasRolled=false;$("dice-roll").disabled=true;
  $("dice-total").textContent="";canvas.setAttribute("aria-label",tr("Spinning bottle"));
  function finishWheel(){stopWheel();hasRolled=true;$("dice-roll").disabled=false;updateResult();render();}
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){
   wheelAngle=E.bottleStep(wheelAngle,plan.velocity,Math.abs(plan.velocity)/E.bottleFriction).angle;finishWheel();return;
  }
  function animate(now){
   if(wheelMotion!==plan||!foreground||document.hidden)return;
   const state=E.bottleStep(wheelAngle,plan.velocity,Math.max(0,now-plan.last)/1000);
   wheelAngle=state.angle;plan.velocity=state.velocity;plan.last=now;
   if(!plan.velocity){finishWheel();return;}
   render();wheelFrame=requestAnimationFrame(animate);
  }
  wheelFrame=requestAnimationFrame(animate);
 }
 /** Adapt the idle arena to a rotated screen without rolling again or changing a live simulation. */
 function resizeArena(w,h){
  if(motion){bounds.w=w;bounds.h=h;bounds.r=Math.min(w,h)/7.6;bounds.deferred=true;return;}
  if(!hasRolled||!bounds.tw||coin()||wheel()){place(w,h);return;}
  const old=bounds,previous=dice.map(/** Retain the landed ground coordinates before computing a new footprint. */ d=>[d.x,d.z]);
  place(w,h);
  const padded=ball()?E.ballRadius:1;
  /** Preserve fractional travel between the two inner wall limits. */
  const remap=(x,a,b)=>x*Math.max(0,b-2*padded)/Math.max(.01,a-2*padded);
  const next=previous.map(/** Map horizontal and depth coordinates independently. */ ([x,z])=>[remap(x,old.tw,bounds.tw),remap(z,old.td,bounds.td)]);
  // Keep the new evenly spaced layout if a narrower footprint would merge two dice.
  for(let i=0;i<next.length;i++)for(let j=0;j<i;j++)
   if(Math.hypot(next[i][0]-next[j][0],next[i][1]-next[j][1])<2)return;
  for(let i=0;i<dice.length;i++)[dice[i].x,dice[i].z]=next[i];
 }
 /** Project the arena and synchronize accessible hit areas with this frame's settled or moving objects. */
 function render(){
  if(document.hidden||!foreground)return;
  const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;if(w<1||h<1)return;
  if(w!==bounds.w||h!==bounds.h||(!motion&&bounds.deferred))resizeArena(w,h);
  const dpr=Math.min(1.5,devicePixelRatio||1,Math.sqrt(600000/(w*h))),pw=Math.round(w*dpr),ph=Math.round(h*dpr);
  if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  if(wheel()){drawWheel(ctx,w,h,theme(),wheelAngle,hasRolled,bottleRoll,bottlePitch);return;}
  fitView();const c=theme(),r=view.scale;
  dice.forEach(/** Position the interactive shape control over its own projected die. */ (d,i)=>{
   const b=targets.children[i];if(!b)return;
   const [px,py]=screen(d.x,d.y,d.z);
   const size=Math.min(w,h,Math.max(44,2*r)),half=size/2;
   b.style.left=Math.max(half,Math.min(w-half,px))+"px";b.style.top=Math.max(half,Math.min(h-half,py))+"px";b.style.width=b.style.height=size+"px";
   b.disabled=!!motion;b.setAttribute("aria-label",dieLabel(hasRolled?"Die {number}, D{sides}, result {value}. Hold or press Enter to change shape":"Die {number}, D{sides}. Hold or press Enter to change shape",i));
  });
  const ordered=dice.slice().sort((a,b)=>dot([a.x,a.y,a.z],eye)-dot([b.x,b.y,b.z],eye));
  for(const d of ordered){
   if(d.sides===0){renderBall(d,c);continue;}
   drawMesh(ctx,d,c,eye,right,up,r,v=>screen(...add([d.x,d.y,d.z],v)),hasRolled&&!motion);
  }
  ctx.globalAlpha=1;
 }
 function drawMesh(ctx,d,c,eye,right,up,r,project,highlight){
   const mesh=E.meshes[d.sides],proj=v=>project(rotate(d.q,v));
   const facing=mesh.faces.map(f=>dot(rotate(d.q,f.n),eye));
   // Rear lines are dashed and muted, like the Tetris cylinder. No face
   // fill, background fill, tray lines, or shadow is ever drawn.
   for(const front of [false,true]){
    ctx.strokeStyle=c.fg;ctx.globalAlpha=front?.8:.28;
    ctx.lineWidth=front?.8:.55;ctx.setLineDash(front?[]:[2.5,3.5]);ctx.beginPath();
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
      ctx.restore();
      if(f.value){
       const chosen=highlight&&f.value===d.value;
       const point=(x,y)=>[center[0]+x*ux+y*vx,center[1]+x*uy+y*vy];
       ctx.strokeStyle=c.fg;ctx.globalAlpha=front?.8:.28;ctx.lineWidth=front?.6:.55;ctx.setLineDash(front?[]:[2.5,3.5]);ctx.beginPath();
       for(let j=0;j<=96;j++){const a=j*TAU/96,p=point(.98*Math.cos(a),.98*Math.sin(a));if(j)ctx.lineTo(...p);else ctx.moveTo(...p);}ctx.stroke();
       ctx.strokeStyle=chosen?c.accent:c.fg;ctx.globalAlpha=chosen?1:front?.8:.22;ctx.lineWidth=chosen?1.05:.8;ctx.setLineDash([]);ctx.beginPath();
       const segment=(x,y,X,Y)=>{ctx.moveTo(...point(x,y));ctx.lineTo(...point(X,Y));};
       if(f.value===1){segment(-.30,-.44,-.30,.44);segment(.30,-.44,.30,.44);segment(-.30,0,.30,0);}
       else{segment(-.36,-.44,.36,-.44);segment(0,-.44,0,.44);}
       ctx.stroke();
      }
      continue;
     }
     for(const accent of [false,true]){
      ctx.fillStyle=accent?c.accent:front?c.fg:c.muted;ctx.globalAlpha=accent?1:front?.9:.38;ctx.beginPath();
      for(const pip of f.pips){
       if((highlight&&pip.value===d.value)!==accent)continue;
       const delta=E.sub(pip.p,f.center),x=dot(delta,f.u),y=dot(delta,f.v);
       ctx.moveTo(x+pip.radius,y);ctx.arc(x,y,pip.radius,0,TAU);
      }
      ctx.fill();
     }
     ctx.restore();
    }
   }
  ctx.globalAlpha=1;
 }
 // Static thumbnails use the same physical meshes and face markings.
 // No separate simulation, sensor subscription, or animation per tile.
 function previewShape(canvas,sides){
  canvas.width=144;canvas.height=120;
  const g=canvas.getContext("2d"),c=theme();
  const e=unit([.34,.62,.71]),right=unit(cross([0,1,0],e)),up=cross(e,right);
  const r=sides===0?32:sides===2?40:52;
  const project=v=>[72+dot(v,right)*r,60-dot(v,up)*r];
  if(sides===0){
   const q=E.qmul(E.axis([0,1,0],Math.atan2(e[0],e[2])),E.axis([1,0,0],-Math.asin(e[1])));
   const p=v=>project(rotate(q,v)),depth=v=>dot(rotate(q,v),e);
   for(const front of [false,true]){
    g.strokeStyle=c.fg;g.globalAlpha=front?.8:.28;g.lineWidth=front?.8:.55;g.setLineDash(front?[]:[2.5,3.5]);g.beginPath();
    for(const [a,b] of E.ballLines){if(((depth(a)+depth(b))>0)!==front)continue;g.moveTo(...p(a));g.lineTo(...p(b));}
    g.stroke();
   }
   g.globalAlpha=1;g.setLineDash([]);g.strokeStyle=c.fg;g.beginPath();g.arc(72,60,E.ballRadius*r,0,TAU);g.stroke();
   g.beginPath();E.ballWindow.forEach((v,i)=>{if(i)g.lineTo(...p(v));else g.moveTo(...p(v));});g.closePath();
   g.globalCompositeOperation="destination-out";g.fill();g.globalCompositeOperation="source-over";g.strokeStyle=c.fg;g.stroke();
   g.fillStyle=c.fg;g.font='12px "Pixelify Sans",monospace';g.textAlign="center";g.textBaseline="middle";g.fillText("8",72,63);
  }else drawMesh(g,{sides,value:1,q:settled(sides,1,-.28)},c,e,right,up,r,project,false);
 }
 function fillPreviewCards(container){
  for(const button of container.children){
   let c=button.querySelector("canvas");
   if(!c){c=document.createElement("canvas");c.setAttribute("aria-hidden","true");button.prepend(c);}
   const sides=button.dataset.mode==="coin"?2:button.dataset.mode==="ball"?0:button.dataset.mode==="dice"?6:Number(button.dataset.sides);
   if(button.dataset.mode==="wheel"){c.width=144;c.height=120;drawWheel(c.getContext("2d"),144,120,theme(),.7);}else previewShape(c,sides);
  }
 }
 function releasePreviewCards(container){
  for(const c of container.querySelectorAll("canvas")){c.width=c.height=1;c.remove();}
 }
 const total=$("dice-total"),resultRegion=total.closest(".dice-result");
 function clearAnswerAnimation(){
  cancelAnimationFrame(answerFrame);answerFrame=0;answerPhase="";pixelProgress=1;pixelFrame=0;
  resultRegion.removeAttribute("aria-busy");total.removeAttribute("aria-hidden");
 }
 function showNoise(){
  total.textContent="…";total.setAttribute("aria-hidden","true");resultRegion.setAttribute("aria-busy","true");
 }
 function startNoise(){
  const began=performance.now();
  clearAnswerAnimation();answerPhase="noise";showNoise();
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){pixelProgress=0;return;}
  let last=-Infinity;
  function animate(now){
   if(answerPhase!=="noise"||!ball())return;
   if(now-last>=55){last=now;pixelProgress=Math.max(0,1-(now-began)/300);pixelFrame++;}
   answerFrame=requestAnimationFrame(animate);
  }
  answerFrame=requestAnimationFrame(animate);
 }
 function composeAnswer(){
  clearAnswerAnimation();
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){ballPose=ballRevealTo;updateResult();render();return;}
  answerPhase="compose";pixelProgress=0;showNoise();const began=performance.now();let last=-Infinity;
  function animate(now){
   if(answerPhase!=="compose"||!ball())return;
   const progress=Math.min(1,(now-began)/1050);
   if(ballRevealFrom&&ballRevealTo)ballPose=E.slerp(ballRevealFrom,ballRevealTo,1-Math.pow(1-progress,3));
   if(progress>=1){ballPose=ballRevealTo;clearAnswerAnimation();updateResult();render();return;}
   if(now-last>=45){last=now;pixelProgress=progress;pixelFrame++;render();}
   answerFrame=requestAnimationFrame(animate);
  }
  answerFrame=requestAnimationFrame(animate);
 }
 /** Announce the same outcome as the footer and localize the pending state. */
 function updateResult(){
  const values=dice.map(d=>d.value);
  $("dice-total").textContent=wheel()?"":hasRolled?(ball()?answer:coin()?(values[0]===1?tr("Heads"):tr("Tails")):values.reduce((a,b)=>a+b,0)):"–";
  $("dice-values").textContent=mode!=="dice"?"":hasRolled?values.join(" + "):dice.map(d=>"D"+d.sides).join(" · ");
  canvas.setAttribute("aria-label",wheel()?(hasRolled?tr("Bottle"):tr("Bottle")):ball()?(hasRolled?"8 Ball: "+answer:tr("Ready to ask 8 Ball")):coin()?(hasRolled?tr("Coin")+": "+$("dice-total").textContent:tr("Ready to flip coin")):hasRolled?tr("Dice")+": "+values.join(", "):count===1?tr("Ready to roll one die"):tr("Ready to roll {count} dice").replace("{count}",count));
 }
 function reset(){
  stopWheel();wheelAngle=0;coinAngle=0;cancelAnimationFrame(frame);frame=0;motion=null;hasRolled=false;answer="";clearAnswerAnimation();cancelPress();
  while(shapes.length<count)shapes.push(6);
  dice=Array.from({length:wheel()?0:mode!=="dice"?1:count},(_,i)=>{const sides=ball()?0:coin()?2:shapes[i];return {sides,value:1,q:settled(sides,1,-.28),x:0,y:0};});
  ballPose=ball()?readerPose():null;ballRevealFrom=ballRevealTo=null;ballLayoutKey="";ballLayout=[];ballPixels=[];
  bounds.w=0;syncCount();$("dice-roll").disabled=false;hitTargets();updateResult();render();
 }
 function cancelRoll(){
  if(wheelMotion){stopWheel();hasRolled=false;$("dice-roll").disabled=false;updateResult();return;}
  if(!motion&&!answerPhase)return;if(motion?.coin){coinAngle=0;const q=settled(2,1,-.28);Object.assign(dice[0],{q,x:0,z:0,y:height(2,q)});}clearAnswerAnimation();cancelAnimationFrame(frame);frame=0;motion=null;hasRolled=false;if(ball())ballPose=readerPose();syncCount();$("dice-roll").disabled=false;updateResult();render();
 }
 function finish(settled){
  if(!motion)return;cancelAnimationFrame(frame);frame=0;
  const values=dice.map(d=>result(d.sides,d.q));
  hasRolled=settled&&(ball()||values.every(v=>v!==null));
  if(hasRolled){if(ball())answer=tr(E.ballAnswer(randomUint));else dice.forEach((d,i)=>d.value=values[i]);}
  motion=null;syncCount();$("dice-roll").disabled=false;
  if(ball()&&hasRolled){ballRevealFrom=dice[0].q;ballRevealTo=readerPose();ballPose=ballRevealFrom;composeAnswer();}else{clearAnswerAnimation();updateResult();render();}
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
  if(state!=="moving"&&now-lastInput>=720){if(!m.reduced)render();finish(state==="settled");return;}
  if(!m.reduced)render();frame=requestAnimationFrame(tick);
 }
 function startThrow(force=2.6,direction=null){
  if(ball()&&ballPose)dice[0].q=ballPose.slice();
  if(!direction){const a=rand()*TAU;direction={x:Math.cos(a),z:Math.sin(a),lift:.35};}
  const physics=E.createWorld(PeaCannon,bounds.tw,bounds.td,dice,rand,force,direction),start=performance.now();
  motion={...physics,last:start,acc:0,elapsed:0,stable:0,force,reduced:matchMedia("(prefers-reduced-motion: reduce)").matches};
  frame=requestAnimationFrame(tick);
 }
 function coinPose(angle){return E.qmul(E.axis([1,0,0],angle),settled(2,1,-.28));}
 function flipCoin(force,direction){
  const now=performance.now(),reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const active=motion?.coin,chosen=active?motion.chosen:1+(randomUint()&1);
  const halfTurns=Math.ceil(coinAngle/Math.PI)+Math.max(4,Math.min(10,Math.round(force*2)));
  const target=(halfTurns+((halfTurns&1)!==(chosen-1)?1:0))*Math.PI;
  const d=dice[0],dx=Number.isFinite(direction?.x)?direction.x:0,dz=Number.isFinite(direction?.z)?direction.z:0;
  // A directed flick can shift the landing slightly; the coin never
  // slides across the floor or gets pushed by camera tilt.
  const end=[d.x+dx*.28,d.z+dz*.28],length=Math.hypot(...end);
  if(length>.36){end[0]*=.36/length;end[1]*=.36/length;}
  const plan={coin:true,chosen,from:coinAngle,target,start:[d.x,d.y,d.z],end,lift:Math.max(.35,Math.min(3.2,2.1+force*.24,4.1-d.y*.65)),began:now,duration:Math.max(1200,Math.min(1800,1050+force*160))};
  motion=plan;hasRolled=false;$("dice-roll").disabled=true;$("dice-total").textContent="…";canvas.setAttribute("aria-label","Coin flipping");
  cancelAnimationFrame(frame);
  function finishCoin(){
   if(motion!==plan)return;
   coinAngle=chosen===1?0:Math.PI;const q=coinPose(coinAngle);Object.assign(dice[0],{q,value:chosen,x:plan.end[0],z:plan.end[1],y:height(2,q)});
   motion=null;frame=0;hasRolled=true;$("dice-roll").disabled=false;updateResult();render();
  }
  if(reduced){finishCoin();return;}
  function animate(t){
   if(motion!==plan||!foreground||document.hidden)return;
   const f=Math.min(1,(t-plan.began)/plan.duration);
   const pose=E.coinFlight(plan,f);coinAngle=pose.angle;Object.assign(dice[0],pose);
   if(f>=1){finishCoin();return;}render();frame=requestAnimationFrame(animate);
  }
  frame=requestAnimationFrame(animate);
 }
 function roll(force=2.6,direction=null){
  if(dialog.open||modeDialog.open||document.hidden||!foreground||!bounds.w)return;
  force=Number.isFinite(force)?force:2.6;if(wheel()){
   // Tap/keyboard is the random game fallback. Preserve the uniform
   // endpoint by converting the chosen angular travel into momentum.
   if(!wheelMotion){const sign=randomUint()%2?1:-1,end=randomUint()/4294967296*TAU;
    const travel=TAU*3+E.wheelNormalize(sign*(end-wheelAngle));
    spinWheel(sign*Math.sqrt(2*E.bottleFriction*travel));
   }return;
  }if(coin()){flipCoin(force,direction);return;}lastInput=performance.now();
  if(ball()&&!motion)startNoise();
  hasRolled=false;syncCount(true);$("dice-roll").disabled=true;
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
  const on=foreground&&!document.hidden&&!sensorFailed&&!ViewSettings.isOpen;
  if(on===enabled)return;
  enabled=on;token++;
  if(native?.setDiceShake)native.setDiceShake(on,token);
  else if(on)addEventListener("devicemotion",browserMotion);else removeEventListener("devicemotion",browserMotion);
 }
 window.peaDiceShake=(t,g,x,y,z)=>{if(enabled&&t===token)launchScreen(g,x,y,z);};
 window.peaDiceShakeUnavailable=t=>{if(t!==token)return;sensorFailed=true;syncSensor();};
 let tiltEnabled=false,tiltToken=0;
 function browserTilt(e){
  if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return;
  const beta=e.beta*Math.PI/180,gamma=e.gamma*Math.PI/180;
  const x=Math.sin(gamma)*Math.cos(beta),y=Math.sin(beta);
  const a=(screen.orientation?.angle||0)*Math.PI/180;
  camera(Math.asin(Math.max(-1,Math.min(1,x*Math.cos(a)+y*Math.sin(a))))*180/Math.PI,Math.asin(Math.max(-1,Math.min(1,y*Math.cos(a)-x*Math.sin(a))))*180/Math.PI);
 }
 function syncTilt(){
  const on=foreground&&!document.hidden&&!ViewSettings.isOpen;
  if(on===tiltEnabled)return;
  tiltEnabled=on;tiltToken++;
  if(native?.setDiceTilt)native.setDiceTilt(on,tiltToken,true);
  else if(on)addEventListener("deviceorientation",browserTilt);else removeEventListener("deviceorientation",browserTilt);
 }
 window.peaDiceTilt=(t,roll,pitch)=>{if(tiltEnabled&&t===tiltToken)camera(roll,pitch);};
 window.peaDiceForeground=()=>{foreground=true;render();if(native?.setDiceShake)enabled=false;if(native?.setDiceTilt)tiltEnabled=false;syncSensor();syncTilt();};
 window.peaDiceBackground=()=>{if(modeDialog.open)modeDialog.close();if(dialog.open)dialog.close();releasePreviewCards($("dice-mode-options"));releasePreviewCards($("dice-shape-options"));foreground=false;cancelPress();cancelRoll();syncSensor();syncTilt();canvas.width=canvas.height=1;};
 $("dice-roll").onclick=()=>roll();
 addEventListener("pea-appearance",()=>{render();if(modeDialog.open)fillPreviewCards($("dice-mode-options"));if(dialog.open)fillPreviewCards($("dice-shape-options"));});new ResizeObserver(render).observe(canvas);
 document.addEventListener("visibilitychange",()=>{if(document.hidden){if(modeDialog.open)modeDialog.close();if(dialog.open)dialog.close();releasePreviewCards($("dice-mode-options"));releasePreviewCards($("dice-shape-options"));cancelPress();cancelRoll();canvas.width=canvas.height=1;}else render();syncSensor();syncTilt();});
 addEventListener("pagehide",()=>{if(modeDialog.open)modeDialog.close();if(dialog.open)dialog.close();releasePreviewCards($("dice-mode-options"));releasePreviewCards($("dice-shape-options"));foreground=false;cancelPress();cancelRoll();syncSensor();syncTilt();canvas.width=canvas.height=1;});
 addEventListener("pageshow",()=>{foreground=true;render();syncSensor();syncTilt();});
 if(native?.diceShakeAvailable&&!native.diceShakeAvailable()){sensorFailed=true;}
 applyMode();reset();save();syncSensor();syncTilt();document.fonts.ready.then(()=>{ballLayoutKey="";render();});
 ViewSettings.register(()=>({title:tr(name()),before:()=>{cancelPress();cancelRoll();},rows:()=>mode==="dice"?[ViewSettings.group("",[ViewSettings.host($("dice-count-row"))])]:[]}));
 addEventListener("mnml-view-settings",()=>{syncSensor();syncTilt();});
})();
