"use strict";
/** Coordinate playfield input, rendering and foreground state. */
(()=>{
 const $=id=>document.getElementById(id),{Game,W,matrix}=TetrisEngine;
 const board=$("tetris-board"),next=$("tetris-next"),held=$("tetris-hold"),overlay=$("tetris-overlay"),start=$("tetris-start"),pause=$("tetris-pause"),restart=$("tetris-restart");
 const options=TetrisProjections.options,selectionKey="pea-tetris-projection-v1";
 let selected="classic";
 try{const saved=localStorage.getItem(selectionKey),legacy=JSON.parse(localStorage.getItem("pea-projections-settings-v1")||"{}");if(options.some(o=>o.key===saved))selected=saved;else if(location.pathname==="/games/projections/")selected=TetrisProjections.options.some(o=>o.key===legacy.projection)?legacy.projection:"equirectangular";}catch{}
 const game=new Game();
 const projection=TetrisProjections.renderer(board),defaults={speed:1,sensitivity:1,ghost:true,grid:true,tilt:true};
 const prefsKey="pea-tetris-unified-settings-v1",bestKey="pea-tetris-unified-best-v1";
 function readPrefs(){const cfg={...defaults};try{const p=JSON.parse(localStorage.getItem(prefsKey)||localStorage.getItem("pea-tetris-settings-v1")||localStorage.getItem("pea-projections-settings-v1")||"{}");for(const key of ["ghost","grid","tilt"])if(typeof p[key]==="boolean")cfg[key]=p[key];if([.5,1,1.5].includes(p.speed))cfg.speed=p.speed;if([.75,1,1.35].includes(p.sensitivity))cfg.sensitivity=p.sensitivity;}catch{}return cfg;}
 function readBest(){try{return Math.max(0,...[bestKey,"pea-projections-best-v1","pea-tetris-best-v1"].map(k=>Number(localStorage.getItem(k))).filter(n=>Number.isSafeInteger(n)&&n>=0));}catch{return 0;}}
 let prefs=readPrefs(),mode="ready",last=0,frame=0,best=readBest();
 if(location.pathname==="/games/projections/")history.replaceState(null,"","/games/tetris/");
 let bg,accent,border,muted,fg,gesture=null;
 const settings=$("game-settings-dialog"),wrap=board.parentElement;
 let tiltAvailable=false,tiltActive=false,tiltToken=0,tiltRoll=0,tiltPitch=0;
 try{tiltAvailable=!!window.PeaNative?.tetrisTiltAvailable?.();}catch{}
 $("game-tilt-row").hidden=!tiltAvailable;
 const is3D=()=>["cylinder3d","hemisphere3d","flower3d"].includes(selected);
 function syncTilt(){
  const wanted=tiltAvailable&&prefs.tilt&&is3D()&&mode==="running"&&!document.hidden;
  if(wanted===tiltActive)return;
  tiltActive=wanted;tiltRoll=tiltPitch=0;tiltToken++;
  try{window.PeaNative?.setTetrisTilt?.(wanted,tiltToken);}catch{tiltActive=false;}
 }
 window.peaTetrisTilt=(token,roll,pitch)=>{
  if(!tiltActive||token!==tiltToken||mode!=="running"||!is3D()||document.hidden||!Number.isFinite(roll)||!Number.isFinite(pitch))return;
  const r=Math.max(-1.1,Math.min(1.1,roll/30)),p=Math.max(-24,Math.min(24,pitch*.65));
  if(Math.abs(r-tiltRoll)<.012&&Math.abs(p-tiltPitch)<.25)return;
  tiltRoll=r;tiltPitch=p;dirty=true;
 };
 window.peaTetrisTiltUnavailable=token=>{if(token===tiltToken){tiltActive=false;tiltAvailable=false;tiltRoll=tiltPitch=0;$("game-tilt-row").hidden=true;draw();}};
 window.peaTetrisBackground=()=>{if(mode==="running")state("paused");else syncTilt();};
 // CSS sizes the canvas from its intrinsic dimensions on modern engines.
 const cssBoardSizing = CSS.supports(
   "(container-type: size) and (width: calc(1cqh * attr(width type(<number>), 1)))");
 function fitFallback() {
  if (cssBoardSizing) return;
  const width = wrap.clientWidth;
  const height = wrap.clientHeight;
  if (!width || !height) return;
  const scale = Math.min(width / board.width, height / board.height);
  board.style.width = Math.max(1, board.width * scale) + "px";
  board.style.height = Math.max(1, board.height * scale) + "px";
 }
 if (!cssBoardSizing) new ResizeObserver(fitFallback).observe(wrap);
 // Resize callbacks also repaint paused boards without a per-frame layout read.
 new ResizeObserver(/** Keep curved grid widths in CSS pixels through viewport changes. */ entries=>{
  const width=entries[0].contentRect.width;
  if(width>0){projection.resize(width);if(selected.endsWith("3d"))draw();}
 }).observe(board);
 /** Synchronize the backing scale before the first frame of a new projection, even before observer delivery. */
 function configureBoard(){
  projection.select(selected);
  const index=options.findIndex(o=>o.key===selected);$("projection-label").textContent=tr(options[index].label);$("projection-count").textContent=(index+1)+" / "+options.length;
  fitFallback();projection.resize(board.getBoundingClientRect().width);draw();
 }
 function applyPrefs(){game.speed=prefs.speed;syncTilt();fitFallback();draw();}
 function choose(key){
  if(key===selected||!options.some(o=>o.key===key))return;
  gesture=null;if(mode==="running")state("paused");
  selected=key;configureBoard();
  try{localStorage.setItem(selectionKey,selected);}catch{}
 }
 function cycle(dir){const i=options.findIndex(o=>o.key===selected);choose(options[(i+dir+options.length)%options.length].key);}
 $("projection-prev").onclick=()=>cycle(-1);$("projection-next").onclick=()=>cycle(1);
 const carousel=$("projection-carousel"),gallery=$("projection-gallery"),picker=$("projection-dialog");
 let swipe=null,skipClick=false;
 carousel.addEventListener("pointerdown",e=>{if(e.isPrimary&&e.button===0){swipe={id:e.pointerId,x:e.clientX,y:e.clientY};skipClick=false;}});
 carousel.addEventListener("pointerup",e=>{if(swipe?.id!==e.pointerId)return;const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;swipe=null;if(Math.abs(dx)>=35&&Math.abs(dx)>Math.abs(dy)*1.5){skipClick=true;cycle(dx<0?1:-1);}});
 carousel.addEventListener("pointercancel",()=>{swipe=null;});
 carousel.addEventListener("click",e=>{if(skipClick){e.preventDefault();e.stopImmediatePropagation();skipClick=false;}},true);
 function populateGallery(){
  gallery.replaceChildren();
  const palette={bg,accent,border,muted,fg};
  for(const opt of options){
   const b=document.createElement("button"),c=document.createElement("canvas"),label=document.createElement("span");b.type="button";b.className="projection-card";b.dataset.projection=opt.key;b.setAttribute("aria-pressed",String(opt.key===selected));label.textContent=tr(opt.label);c.setAttribute("aria-hidden","true");
   const r=TetrisProjections.renderer(c);r.select(opt.key);r.draw([{x:4,y:5},{x:3,y:6},{x:4,y:6},{x:5,y:6},{x:0,y:39},{x:1,y:39},{x:2,y:39},{x:2,y:38}],palette,true);
   b.append(c,label);b.onclick=()=>{picker.close();choose(opt.key);};gallery.append(b);
  }
 }
 $("projection-open").onclick=()=>{if(mode==="running")state("paused");populateGallery();picker.showModal();};
 $("projection-close").onclick=()=>picker.close();
 $("game-settings").onclick=()=>{if(mode==="running")state("paused");for(const k of ["speed","sensitivity"])$("game-"+k).value=String(prefs[k]);for(const k of ["ghost","grid","tilt"])$("game-"+k).checked=prefs[k];$("game-settings-status").textContent="";settings.showModal();};
 $("game-settings-cancel").onclick=()=>settings.close();
 $("game-settings-form").onsubmit=e=>{e.preventDefault();const p={...prefs,speed:Number($("game-speed").value),sensitivity:Number($("game-sensitivity").value)};for(const k of ["ghost","grid","tilt"])p[k]=$("game-"+k).checked;try{localStorage.setItem(prefsKey,JSON.stringify(p));prefs=p;applyPrefs();settings.close();}catch{$("game-settings-status").textContent="Unable to save settings.";}};
 function theme(){const s=getComputedStyle(document.documentElement);fg=s.getPropertyValue("--site-fg").trim();bg=s.getPropertyValue("--site-bg").trim();accent=s.getPropertyValue("--site-accent").trim();border=s.getPropertyValue("--site-border").trim();muted=s.getPropertyValue("--site-muted").trim();draw();}
 function block(g,x,y,size,type,ghost=false){
  if(y<0)return;
  if(ghost){g.strokeStyle=muted;g.lineWidth=1.5;g.strokeRect(x*size+3,y*size+3,size-6,size-6);}
  else{g.fillStyle=accent;g.fillRect(x*size+1,y*size+1,size-2,size-2);}
 }
 const previews=new WeakMap();
 function mini(canvas,type){const key=JSON.stringify([type,bg,accent]);if(previews.get(canvas)===key)return;previews.set(canvas,key);const g=canvas.getContext("2d");g.fillStyle=bg;g.fillRect(0,0,96,96);if(!type)return;const m=matrix(type),cells=[];m.forEach((r,y)=>r.forEach((v,x)=>{if(v)cells.push([x,y]);}));const xs=cells.map(a=>a[0]),ys=cells.map(a=>a[1]),left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left+1,height=Math.max(...ys)-top+1;g.save();g.translate((96-width*20)/2,(96-height*20)/2);cells.forEach(([x,y])=>block(g,x-left,y-top,20,type));g.restore();}
 let dirty=false,cellCache=null;
 function boardCells(){
  const active=mode!=="ready"&&!game.over;
  if(cellCache&&cellCache.board===game.board&&cellCache.piece===game.piece&&cellCache.active===active&&cellCache.ghost===prefs.ghost)return cellCache;
  const cells=[];game.board.forEach((row,y)=>row.forEach((c,x)=>{if(c)cells.push({x,y});}));
  function add(p,ghost){p.m.forEach((row,y)=>row.forEach((c,x)=>{if(c)cells.push({x:game.col(p.x+x),y:p.y+y,ghost});}));}
  if(active){if(prefs.ghost)add(game.ghost(),true);add(game.piece,false);}
  const xs=game.piece.m.flatMap(row=>row.map((v,x)=>v?x:null).filter(x=>x!==null));
  const center=mode==="ready"?5:game.piece.x+(Math.min(...xs)+Math.max(...xs)+1)/2;
  return cellCache={board:game.board,piece:game.piece,active,ghost:prefs.ghost,cells,center};
 }
 function draw(){
  if(!bg)return;
  dirty=false;
  const {cells,center}=boardCells();
  projection.draw(cells,{bg,accent,border,muted,fg},prefs.grid,center+tiltRoll,tiltPitch);
  mini(next,mode==="ready"?null:game.queue[0]);mini(held,game.held);
  if(game.score>best){best=game.score;try{localStorage.setItem(bestKey,String(best));}catch{}}
  for(const [id,value] of [["score",game.score],["best",best],["lines",game.lines],["level",game.level]]){const el=$("tetris-"+id),text=String(value);if(el.textContent!==text)el.textContent=text;}
 }
 function state(value){mode=value;syncTilt();overlay.dataset.state=value;gesture=null;cancelAnimationFrame(frame);frame=0;last=0;overlay.hidden=mode==="running";pause.disabled=mode!=="running";restart.disabled=mode==="ready";$("tetris-state").textContent=tr(mode==="over"?"Game over":mode==="paused"?"Paused":"Ready");AppIcons.set(start,"play",mode==="paused"?"Resume":mode==="over"?"Play again":"Start game");draw();if(mode==="running")frame=requestAnimationFrame(loop);}
 function loop(now){if(mode!=="running")return;const previous=game.piece;if(last)game.tick(now-last);last=now;if(game.over){state("over");return;}if(dirty||previous!==game.piece)draw();frame=requestAnimationFrame(loop);}
 function newGame(){game.reset();state("running");}
 function action(name){if(mode!=="running")return;switch(name){case"left":game.move(-1);break;case"right":game.move(1);break;case"rotate":game.rotate();break;case"hold":game.hold();break;case"down":game.down(true);break;case"drop":game.drop();break;}if(game.over)state("over");else dirty=true;}
 start.onclick=/** Focus the board for keyboard starts without scrolling the layout. */ e=>{
  if(mode==="paused")state("running");else newGame();
  if(e.detail===0)board.focus({preventScroll:true});
 };
 const playKeys=new Map([["ArrowLeft","left"],["ArrowRight","right"],["ArrowUp","rotate"],["ArrowDown","down"],[" ","drop"],["c","hold"],["C","hold"]]);
 board.addEventListener("keydown",/** Dispatch unmodified play keys only while the board owns focus. */ e=>{
  const command=playKeys.get(e.key);
  if(!command||mode!=="running"||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
  e.preventDefault();
  if(!e.repeat||command==="left"||command==="right"||command==="down")action(command);
 });
 pause.onclick=()=>{if(mode==="running")state("paused");};
 restart.onclick=async()=>{if(mode==="running")state("paused");if(mode==="over"||await AppUI.ask("Start a new game?",null,{title:"Restart",confirmLabel:"Restart"}))newGame();};
 // Gesture-first play: tap to rotate, horizontal drag by cells, down drag
 // for soft drop, fast downward swipe for hard drop, upward swipe for hold.
 board.addEventListener("pointerdown",e=>{
  if(mode!=="running"||!e.isPrimary||e.button!==0)return;
  e.preventDefault();board.setPointerCapture(e.pointerId);
  const cell=Math.max(12,board.getBoundingClientRect().width/W)*prefs.sensitivity;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,cell,t:performance.now(),axis:null,serial:game.serial};
 });
 function moveGesture(e){
  const g=gesture;if(!g||g.id!==e.pointerId||mode!=="running")return;
  if(g.serial!==game.serial){gesture=null;return;}
  const dx=e.clientX-g.x,dy=e.clientY-g.y,threshold=Math.max(7,g.cell*.35);
  if(!g.axis&&Math.max(Math.abs(dx),Math.abs(dy))>=threshold)g.axis=Math.abs(dx)>=Math.abs(dy)?"x":"y";
  if(g.axis==="x"){
   const steps=Math.trunc((e.clientX-g.lastX)/g.cell);
   for(let i=0;i<Math.min(W,Math.abs(steps));i++)action(steps<0?"left":"right");
   g.lastX+=steps*g.cell;
  }else if(g.axis==="y"&&dy>0){
   const steps=Math.max(0,Math.floor((e.clientY-g.lastY)/g.cell));
   for(let i=0;i<Math.min(game.height,steps);i++)action("down");
   g.lastY+=steps*g.cell;
  }
 }
 board.addEventListener("pointermove",moveGesture);
 board.addEventListener("pointerup",e=>{
  const g=gesture;if(!g||g.id!==e.pointerId)return;moveGesture(e);gesture=null;
  if(mode!=="running"||g.serial!==game.serial)return;
  const dy=e.clientY-g.y,elapsed=performance.now()-g.t;
  if(!g.axis&&elapsed<350)action("rotate");
  else if(g.axis==="y"&&dy<=-Math.max(28,g.cell*1.5))action("hold");
  else if(g.axis==="y"&&dy>=Math.max(32,g.cell*1.5)&&elapsed<=300)action("drop");
 });
 for(const event of ["pointercancel","lostpointercapture"])board.addEventListener(event,()=>{gesture=null;});
 board.addEventListener("contextmenu",e=>e.preventDefault());
 window.peaAppBack=()=>{if(mode==="running"){state("paused");return true;}return false;};
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&mode==="running")state("paused");});
 window.addEventListener("blur",()=>{if(mode==="running")state("paused");});
 window.addEventListener("pagehide",()=>{if(mode==="running")state("paused");gesture=null;cancelAnimationFrame(frame);frame=0;});
 window.addEventListener("pea-appearance",theme);theme();configureBoard();applyPrefs();state("ready");
})();
