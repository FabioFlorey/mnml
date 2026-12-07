"use strict";
// Illustrative, volume-preserving liquid in a real projected cylinder.
// The battery percentage remains the sole source of charge information.
const BatteryLiquid=(()=>{
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,k)=>a.map(v=>v*k),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),unit=(v,f=[0,1,0])=>Math.hypot(...v)>1e-6?mul(v,1/Math.hypot(...v)):f.slice(),valid=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&Math.hypot(...v)>1e-6;
 // The long axis is screen X. Radial coordinates are Y/Z.
 const half=96,radius=41,inner=[half,radius,radius],volume=2*half*Math.PI*radius**2;
 const segments=96,TAU=2*Math.PI;
 function cylinder(left,right,r){
  const pts=Array.from({length:2*segments},(_,i)=>{const a=TAU*(i%segments)/segments;return [i<segments?left:right,r*Math.cos(a),r*Math.sin(a)];});
  const faces=[Array.from({length:segments},(_,i)=>segments-1-i),Array.from({length:segments},(_,i)=>segments+i)],edges=[];
  for(let i=0;i<segments;i++){const j=(i+1)%segments;faces.push([i,j,j+segments,i+segments]);edges.push([i,j],[i+segments,j+segments],[i,i+segments]);}
  return {pts,faces,edges,left,right,r};
 }
 const tank=cylinder(-half,half,radius),shell=cylinder(-100,100,45),terminal=cylinder(100,114,19);
 // Circular-segment CDF and its integral. For an arbitrarily oriented
 // plane, integrate that CDF along the cylindrical axis analytically.
 function disk(u){if(u<=-1)return 0;if(u>=1)return 1;return (Math.acos(-u)+u*Math.sqrt(Math.max(0,1-u*u)))/Math.PI;}
 function primitive(u){if(u<=-1)return 0;if(u>=1)return u;const q=Math.sqrt(Math.max(0,1-u*u));return (u*Math.acos(-u)+q-q**3/3)/Math.PI;}
 function fraction(normal,level){
  const a=Math.abs(normal[0])*half,b=Math.hypot(normal[1],normal[2])*radius;
  if(level<=-a-b)return 0;if(level>=a+b)return 1;
  if(b<1e-8)return clamp((level+a)/(2*a),0,1);
  if(a<1e-5*b)return disk(level/b);
  // Integrate only the partially filled range. Add the completely full
  // interval separately to avoid cancellation for nearly axial planes.
  const lo=(level-a)/b,hi=(level+a)/b;
  const partial=primitive(clamp(hi,-1,1))-primitive(clamp(lo,-1,1));
  return clamp((b*partial+Math.max(0,level+a-b)-Math.max(0,level-a-b))/(2*a),0,1);
 }
 function plane(normal,fill){
  let hi=Math.abs(normal[0])*half+Math.hypot(normal[1],normal[2])*radius,lo=-hi;
  if(fill<=0)return lo;if(fill>=1)return hi;
  for(let i=0;i<32;i++){const m=(lo+hi)/2;if(fraction(normal,m)<fill)lo=m;else hi=m;}
  return (lo+hi)/2;
 }
 function contains(p,r=0){return Math.abs(p[0])+r<=half+1e-7&&Math.hypot(p[1],p[2])+r<=radius+1e-7;}
 function hull(points){
  const p=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const chain=seq=>{const out=[];for(const q of seq){while(out.length>=2&&turn(out.at(-2),out.at(-1),q)<=1e-8)out.pop();out.push(q);}return out;};
  const lower=chain(p),upper=chain(p.slice().reverse());return lower.slice(0,-1).concat(upper.slice(0,-1));
 }
 function clipped(normal,level){
  const distance=p=>dot(p,normal)-level;
  const faces=[];
  for(const f of tank.faces){
   const pts=f.map(i=>tank.pts[i]),out=[];
   for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],da=distance(a),db=distance(b);
    if(da<=1e-7)out.push(a);if((da< -1e-7&&db>1e-7)||(da>1e-7&&db< -1e-7))out.push(add(a,mul(sub(b,a),da/(da-db))));
   }if(out.length>=3)faces.push(out);
  }
  const cap=[],push=p=>{if(!cap.some(q=>Math.hypot(...sub(p,q))<1e-5))cap.push(p);};
  for(const [i,j] of tank.edges){const a=tank.pts[i],b=tank.pts[j],da=distance(a),db=distance(b);if(Math.abs(da)<1e-7)push(a);if(Math.abs(db)<1e-7)push(b);if(da*db<0)push(add(a,mul(sub(b,a),da/(da-db))));}
  if(cap.length>=3){const center=mul(cap.reduce(add,[0,0,0]),1/cap.length),u=unit(cross(normal,Math.abs(normal[0])<.9?[1,0,0]:[0,1,0])),v=cross(normal,u);
   cap.sort((a,b)=>Math.atan2(dot(sub(a,center),v),dot(sub(a,center),u))-Math.atan2(dot(sub(b,center),v),dot(sub(b,center),u)));
  }
  return {faces,cap};
 }
 // Approved water-focused preview: propagated waves with a smooth
 // interpolated free surface, separate from the simple structural shell.
 const SLICES=112,ARC=72,CHORD=24,WAVE_N=49,DX=2*half/(WAVE_N-1);
 const zeros=()=>Array(WAVE_N).fill(0),maxWave=s=>Math.max(...s.wave.map(Math.abs));
 function meniscus(h){return 3.1*Math.max(0,1-(h/radius)**2);}
 function heightAt(s,x){
  const i=clamp((x+half)/DX,0,WAVE_N-1),k=Math.min(WAVE_N-2,Math.floor(i)),t=i-k;
  const a=s.wave[Math.max(0,k-1)],b=s.wave[k],c=s.wave[k+1],d=s.wave[Math.min(WAVE_N-1,k+2)];
  const wave=.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);
  return clamp(wave,-12,12)+2.2*Math.exp(-(half-Math.abs(x))/7);
 }
 function section(h){
  h=clamp(h,-radius,radius);
  const w=Math.sqrt(Math.max(0,radius*radius-h*h)),m=meniscus(h);
  return {h,w,m,area:clamp(disk(h/radius)-4*w*m/(3*Math.PI*radius*radius),0,1)};
 }
 function span(s,level){
  const [nx,ny,nz]=s.normal,b=Math.hypot(ny,nz);
  if(b<1e-5)return null;
  const padding=maxWave(s)+5;
  const reach=b*(radius+padding);
  let lo=-half,hi=half;
  if(Math.abs(nx)>1e-8){
   const a=(level-reach)/nx,c=(level+reach)/nx;
   lo=clamp(Math.min(a,c),-half,half);hi=clamp(Math.max(a,c),-half,half);
  }
  const get=x=>section((level-nx*x)/b+heightAt(s,x));
  return {lo,hi,get,nx,b,ny,nz};
 }
 function curvedFraction(s,level){
  const a=span(s,level);if(!a)return fraction(s.normal,level);
  const {lo,hi,get,nx}=a;
  // Simpson integration is restricted to the transition region; the
  // fully submerged end is included exactly, even near vertical poses.
  const full=nx>0?lo+half:nx<0?half-hi:0;
  let sum=get(lo).area+get(hi).area;
  for(let i=1;i<SLICES;i++)sum+=(i%2?4:2)*get(lo+(hi-lo)*i/SLICES).area;
  return clamp((full+sum*(hi-lo)/(3*SLICES))/(2*half),0,1);
 }
 function liquidFraction(s){return clamp((s.fill??0)-s.drops.reduce((sum,d)=>sum+4*Math.PI*d.r**3/3*d.mass,0)/volume,0,1);}
 function curvedLevel(s){
  const fill=liquidFraction(s),b=Math.hypot(s.normal[1],s.normal[2]),extent=Math.abs(s.normal[0])*half+b*(radius+maxWave(s)+5);
  if(fill<=0)return -extent;if(fill>=1)return extent;
  let lo=-extent,hi=extent;
  for(let i=0;i<27;i++){const m=(lo+hi)/2;if(curvedFraction(s,m)<fill)lo=m;else hi=m;}
  return (lo+hi)/2;
 }
 function fluidGeometry(s,level){
  const a=span(s,level);if(!a)return null;
  const {lo,hi,get,ny,nz,b}=a;
  const xs=[-half,...Array.from({length:SLICES+1},(_,i)=>lo+(hi-lo)*i/SLICES),half].filter((x,i,arr)=>!i||x-arr[i-1]>1e-7);
  const point=(x,y,z)=>[x,(ny*y-nz*z)/b,(nz*y+ny*z)/b];
  const rings=xs.map(x=>{
   const {h,w,m}=get(x),theta=Math.acos(h/radius),arc=[],top=[];
   for(let j=0;j<=ARC;j++){const t=theta+(TAU-2*theta)*j/ARC;arc.push(point(x,radius*Math.cos(t),radius*Math.sin(t)));}
   for(let j=0;j<=CHORD;j++){const t=2*j/CHORD-1;top.push(point(x,h-m*(1-t*t),w*t));}
   return {x,arc,top,full:h>=radius-1e-7,empty:h<=-radius+1e-7};
  });
  const body=[],surface=[],wall=[],near=[],far=[];
  const ring=r=>[...r.arc,...r.top.slice(1,-1)];
  if(!rings[0].empty)body.push(ring(rings[0]).reverse());
  if(!rings.at(-1).empty)body.push(ring(rings.at(-1)));
  for(let i=1;i<rings.length;i++){
   const a=rings[i-1],c=rings[i];if(a.empty&&c.empty)continue;
   for(let j=0;j<ARC;j++)body.push([a.arc[j],a.arc[j+1],c.arc[j+1],c.arc[j]]);
   if(!a.full||!c.full)for(let j=0;j<CHORD;j++)surface.push([a.top[j],a.top[j+1],c.top[j+1],c.top[j]]);
  }
  // Contact curves exist only where the liquid meets air, not in a
  // completely filled or empty cross section.
  let run=[];
  for(const r of rings){if(!r.full&&!r.empty)run.push(r);else if(run.length){wall.push(run);run=[];}}
  if(run.length)wall.push(run);
  for(const r of wall){near.push(r.map(q=>q.top[0]));far.push(r.map(q=>q.top.at(-1)));}
  return {body,surface,rings,near,far,ends:[rings[0],rings.at(-1)].filter(r=>!r.full&&!r.empty)};
 }
 function freeDistance(s,p,level){
  const [nx,ny,nz]=s.normal,b=Math.hypot(ny,nz);
  if(b<1e-5)return dot(s.normal,p)-level;
  const q=section((level-nx*p[0])/b+heightAt(s,p[0])),v=(-nz*p[1]+ny*p[2])/b;
  const lift=q.w>1e-6?q.m*Math.max(0,1-(v/q.w)**2):0;
  return dot(s.normal,p)-level-b*(heightAt(s,p[0])-lift);
 }
 function surfaceNormal(s,p,level){
  const e=.2;
  return unit(p.map((_,j)=>{const a=p.slice(),b=p.slice();a[j]+=e;b[j]-=e;return (freeDistance(s,a,level)-freeDistance(s,b,level))/(2*e);}),s.normal);
 }
 function surfacePoint(s,p,level){
  let q=p.slice();for(let k=0;k<5;k++)q=sub(q,mul(surfaceNormal(s,q,level),freeDistance(s,q,level)));return q;
 }
 function dropRadius(d){return d.r*Math.cbrt(Math.max(0,d.mass));}
 function wallProject(p,r){const q=p.slice();q[0]=clamp(q[0],-half+r,half-r);const w=Math.hypot(q[1],q[2]);if(w>radius-r){q[1]*=(radius-r)/w;q[2]*=(radius-r)/w;}return q;}
 function wetWall(d){
  const r=dropRadius(d),q=wallProject(d.p,r),delta=sub(d.p,q),length=Math.hypot(...delta);
  if(length<1e-7)return;
  d.p=q;const n=mul(delta,1/length),out=Math.max(0,dot(d.v,n));
  d.v=mul(sub(d.v,mul(n,out)),.73);d.wall=n;d.squeeze=Math.min(.48,.16+out/230);d.wet=.18;
 }
 // Local disturbances propagate along the fluid and reflect at the walls.
 function excite(s,amount,sign=1,where=null,width=.085){
  const center=where===null?sign*.78:clamp(where/half,-1,1);
  const shape=s.wave.map((_,i)=>Math.exp(-((2*i/(WAVE_N-1)-1-center)**2)/width));
  const mean=shape.reduce((a,b)=>a+b,0)/WAVE_N;
  for(let i=0;i<WAVE_N;i++)s.waveVelocity[i]=clamp(s.waveVelocity[i]+amount*1.65*(shape[i]-mean),-110,110);
 }
 function advanceWave(s,h){
  const wave=s.wave,v=s.waveVelocity;
  const speed=132*(.55+.45*Math.sqrt(Math.max(.02,s.fill??0))),scale=speed*speed/(DX*DX);
  for(let i=0;i<WAVE_N;i++){
   const left=wave[i===0?1:i-1],right=wave[i===WAVE_N-1?WAVE_N-2:i+1];
   v[i]+=(scale*(left+right-2*wave[i])-3.8*v[i]-9*wave[i])*h;
  }
  for(let i=0;i<WAVE_N;i++)wave[i]=clamp(wave[i]+v[i]*h,-12,12);
  const mean=wave.reduce((a,b)=>a+b,0)/WAVE_N,meanV=v.reduce((a,b)=>a+b,0)/WAVE_N;
  for(let i=0;i<WAVE_N;i++){wave[i]-=mean;v[i]-=meanV;}
 }
 // Charging fizz is an illustrative effect, not a gas measurement.
 // Current values are Android battery current in microamps (positive in).
 // Explicit charging status is required; plugging in alone is not enough.
 function chargeRate(fill,battery){
  if(!Number.isFinite(fill)||fill<=0||fill>=1||battery?.status!=="CHARGING")return 0;
  // CHARGING is authoritative. A momentary zero or negative current
  // can occur under load; use positive average current when needed,
  // otherwise retain a visible illustrative baseline.
  const current=[battery.current,battery.current_average].find(v=>Number.isFinite(v)&&v>0);
  const rate=clamp(10+(current??0)/105000,10,32);
  return rate*clamp((1-fill)/.045,0,1);
 }
 const MAX_BUBBLES=64,MAX_RIPPLES=24;
 // Keep the splash RNG independent: charging must not change the
 // approved water droplet emission sequence.
 function fizzRandom(s){let x=s.fizzSeed|0;x^=x<<13;x^=x>>>17;x^=x<<5;s.fizzSeed=x>>>0;return s.fizzSeed/4294967296;}
 function chargingSample(previous,battery,now){
  const plugged=typeof battery?.plugged==="string"&&battery.plugged.startsWith("PLUGGED_");
  if(battery?.status==="CHARGING"&&battery.plugged!=="UNPLUGGED")return {battery,lastCharging:now,graceUntil:0};
  if(battery?.status==="NOT_CHARGING"&&plugged&&previous?.lastCharging!=null&&now-previous.lastCharging<4500){
   return {battery:{...battery,status:"CHARGING"},lastCharging:previous.lastCharging,graceUntil:previous.lastCharging+4500};
  }
  return {battery:null,lastCharging:null,graceUntil:0};
 }
 function setCharging(s,battery){
  const next=chargeRate(s.fill,battery);
  if(next>0&&s.chargeRate<=0){s.bubbleDelay=0;s.startFizz=true;}
  if(next<=0){s.terminalWet=false;s.startFizz=false;}
  s.chargeRate=next;
  if(!(s.fill>0&&s.fill<1)){s.bubbles=[];s.ripples=[];s.terminalWet=false;}
  return next;
 }
 function bubbleSources(s,level){
  // The positive button is at +X; the underlying metal end plate
  // occupies the whole inner end cap. The actual wetted area varies
  // with gravity. Prefer its central disk, but include submerged
  // surrounding metal so flat and low-charge poses can still fizz.
  const out=[];
  for(const radial of [0,5,10,15,17,23,29,35]){
   const count=radial===0?1:radial<=17?12:18;
   for(let i=0;i<count;i++){
    const a=TAU*(i+(radial%3)*.17)/count,p=[half-3.1,radial*Math.cos(a),radial*Math.sin(a)];
    if(freeDistance(s,p,level)<-3.4)out.push(p);
   }
  }
  return out;
 }
 function spawnBubble(s,sources,level){
  if(!sources.length||s.bubbles.length>=MAX_BUBBLES)return;
  // Jitter a valid nucleation site inside the metal disk. Bubbles are
  // born attached to the metal and detach into the surrounding liquid.
  const center=sources.filter(p=>Math.hypot(p[1],p[2])<=17),pool=center.length&&fizzRandom(s)<.70?center:sources;
  const base=pool[Math.floor(fizzRandom(s)*pool.length)],r=1.05+1.35*Math.pow(fizzRandom(s),1.25);
  let p=[half-r,base[1]+(fizzRandom(s)-.5)*2.5,base[2]+(fizzRandom(s)-.5)*2.5];
  const radial=Math.hypot(p[1],p[2]),lim=radius-r;if(radial>lim){p[1]*=lim/radial;p[2]*=lim/radial;}
  if(freeDistance(s,p,level)>-r*1.35||!contains(p,r))return;
  if(s.bubbles.some(b=>Math.hypot(...sub(b.p,p))<(b.drawRadius??b.r)+r+.35))return;
  s.bubbles.push({p,v:[0,0,0],origin:p.slice(),r,age:0,attach:.045+.09*fizzRandom(s),phase:TAU*fizzRandom(s),rise:16+11*r+9*fizzRandom(s),jet:82+2.2*s.chargeRate+20*fizzRandom(s)});
  s.bubblesBorn++;
 }
 function fizzLevel(s){
  const key=[s.fill,...s.normal,...s.wave,liquidFraction(s)].join("|");
  if(s.fizzLevelKey!==key){s.fizzLevelKey=key;s.fizzLevelValue=surface(s);}
  return s.fizzLevelValue;
 }
 function stepFizz(s,dt){
  if(!(s.fill>0&&s.fill<1)){s.bubbles=[];s.ripples=[];s.terminalWet=false;return false;}
  if(!s.chargeRate&&!s.bubbles.length&&!s.ripples.length)return false;
  const level=fizzLevel(s),sources=s.chargeRate>0?bubbleSources(s,level):[];
  // Wet contact is independent of charger state. A newly immersed
  // electrode must nucleate immediately, including after a long dry
  // idle, with no change to charging telemetry.
  const wet=sources.length>0;
  if(wet&&!s.terminalWet){s.startFizz=true;s.bubbleDelay=0;}
  s.terminalWet=wet;
  if(wet){
   if(s.startFizz){
    const before=s.bubblesBorn;
    for(let i=0;i<8&&s.bubblesBorn-before<5;i++)spawnBubble(s,sources,level);
    // Retry on the next step if only a shallow sliver is wet and no
    // valid gas sphere fits yet.
    s.startFizz=s.bubblesBorn===before&&s.bubbles.length<MAX_BUBBLES;
   }
   s.bubbleDelay-=dt;
   // Retain fractional emission timing at 30 FPS, including short bursts.
   for(let i=0;s.bubbleDelay<=0&&i<4;i++){
    spawnBubble(s,sources,level);
    s.bubbleDelay+=(.48+1.04*fizzRandom(s))/s.chargeRate;
   }
   s.bubbleDelay=Math.max(0,s.bubbleDelay);
  }else{s.bubbleDelay=0;s.startFizz=false;}
  const n=s.target,tangent=unit(cross(n,Math.abs(n[0])<.9?[1,0,0]:[0,1,0])),side=cross(n,tangent);
  const remaining=[];
  for(const b of s.bubbles){
   b.age+=dt;
   const attached=b.age<b.attach;
   const r=b.r*(attached?(.35+.65*b.age/b.attach):1+Math.min(.22,(b.age-b.attach)*.12));
   if(attached){
    b.p=[half-r,b.origin[1],b.origin[2]];
   }else{
    const wobble=b.age*11+b.phase,flow=add(mul(tangent,4.2*Math.sin(wobble)),mul(side,3.0*Math.cos(wobble*.83)));
    const desired=add(add(mul(n,b.rise),flow),[-b.jet*Math.exp(-(b.age-b.attach)*2.65),0,0]);
    b.v=add(b.v,mul(sub(desired,b.v),1-Math.exp(-dt*12)));
    const q=add(b.p,mul(b.v,dt)),p=wallProject(q,r);
    // Inelastic contact: rise along a wall, never bounce through it.
    if(dt>0)b.v=mul(sub(p,b.p),1/dt);
    b.p=p;
   }
   b.drawRadius=r;
   if(freeDistance(s,b.p,level)>=-r*.85){
    if(s.ripples.length<MAX_RIPPLES){
     const point=wallProject(surfacePoint(s,b.p,level),0);
     s.ripples.push({p:point,age:0,r:b.r});
    }
    // Gas reaching the interface transfers a localized upward impulse.
    // The volume solver still preserves total water, including droplets.
    const impact=clamp(2.4+b.r*2.0+Math.max(0,dot(b.v,s.normal))*.045,3,10);
    excite(s,impact,1,b.p[0],.012);
    s.bubblesBurst++;
   }else if(b.age<8)remaining.push(b);
  }
  s.bubbles=remaining;
  for(const r of s.ripples)r.age+=dt;
  s.ripples=s.ripples.filter(r=>r.age<.60);
  return (s.chargeRate>0&&sources.length>0)||s.bubbles.length>0||s.ripples.length>0;
 }
 function create(){return {fill:null,target:[0,1,0],normal:[0,1,0],velocity:[0,0,0],pose:[0,0,0],poseTarget:[0,0,0],reference:null,drops:[],cooldown:0,wave:zeros(),waveVelocity:zeros(),splashHistory:[],clock:0,seed:0x93f1a37b,chargeRate:0,startFizz:false,terminalWet:false,bubbles:[],ripples:[],bubbleDelay:.08,fizzSeed:0x8db952c7,bubblesBorn:0,bubblesBurst:0,fizzLevelKey:null,fizzLevelValue:0};}
 function surface(s){return curvedLevel(s);}
 function random(s){let x=s.seed|0;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed/4294967296;}
 function pick(s,items){const sum=items.reduce((a,b)=>a+b.weight,0);let r=random(s)*sum;for(const c of items){r-=c.weight;if(r<=0)return c;}return items.at(-1);}
 function splash(s,strength,direction=[1,0,0]){
  if(s.fill===null||s.fill<.025||s.fill>.975||s.cooldown>0||s.drops.length>=9)return;
  const level=surface(s),g=span(s,level),candidates=[],dir=unit(direction);
  s.splashHistory=s.splashHistory.filter(q=>s.clock-q.time<18).slice(-48);
  function candidate(p,n,upward,crest){
   const head=add(p,mul(n,6));if(!contains(head,2.4))return;
   const tendency=-dot(p,dir)/half;
   const local=Math.max(0,upward)/80+Math.max(0,crest)/12;
   const memory=s.splashHistory.reduce((v,q)=>v+2.7*Math.exp(-((Math.hypot(...sub(p,q.p))/20)**2))*(.35+.65*Math.exp(-(s.clock-q.time)/9)),0);
   const occupied=s.drops.reduce((v,d)=>v+3*Math.exp(-((Math.hypot(...sub(p,d.contact))/13)**2)),0);
   const weight=Math.exp(clamp(1.05*tendency+1.6*local-memory-occupied,-12,5));
   candidates.push({p,n,weight,upward});
  }
  if(g){const {lo,hi,get,ny,nz,b}=g;
   for(let i=0;i<38;i++){
    const x=lo+(hi-lo)*(i+.12+.76*random(s))/38,{h,w,m}=get(x);
    if(w<4||h>=radius-2||h<=-radius+2)continue;
    const k=clamp(Math.round((x+half)/DX),0,WAVE_N-1);
    for(let j=0;j<7;j++){
     const t=-.90+1.8*(j+.12+.76*random(s))/7;
     const y=h-m*(1-t*t),z=w*t,p=[x,(ny*y-nz*z)/b,(nz*y+ny*z)/b];
     candidate(p,surfaceNormal(s,p,level),s.waveVelocity[k],s.wave[k]);
    }
   }
  }else{
   const cap=clipped(s.normal,plane(s.normal,liquidFraction(s))).cap;
   if(cap.length>=3){const c=mul(cap.reduce(add,[0,0,0]),1/cap.length);for(let i=0;i<80;i++){const j=Math.floor(random(s)*cap.length),p=add(c,mul(sub(cap[j],c),Math.sqrt(random(s))*.82));candidate(p,s.normal,0,0);}}
  }
  const count=Math.min(9-s.drops.length,strength>1.8?4:strength>1?3:2),chosen=[];
  for(let i=0;i<count;i++){
   const pool=candidates.filter(c=>chosen.every(a=>Math.hypot(...sub(a.p,c.p))>15));
   if(!pool.length)break;const c=pick(s,pool);chosen.push(c);
  }
  for(let i=0;i<chosen.length;i++){
   const {p,n,upward}=chosen[i],r=(i===0?2.45:i===1?1.8:1.28)*(0.86+random(s)*.27);
   const tangent=unit(sub(mul(dir,-1),mul(n,dot(mul(dir,-1),n))),[0,0,1]);
   const side=unit(cross(n,tangent),[0,0,1]),jitter=unit(add(tangent,mul(side,(random(s)-.5)*.8)),tangent);
   const launch=clamp(39+strength*22+Math.max(0,upward)*.16+random(s)*12,35,113)*(1-i*.10);
   const pos=wallProject(add(p,mul(n,-r*.45)),r);
   s.drops.push({p:pos,v:add(mul(n,launch),mul(jitter,10+random(s)*18)),r,mass:1,age:0,phase:'jet',pinch:.065+random(s)*.055,contact:p.slice(),origin:p.slice(),squeeze:0,wet:0,wall:null,axis:n.slice(),strain:.78,phaseAngle:random(s)*Math.PI*2});
   s.splashHistory.push({p:p.slice(),time:s.clock});
  }
  if(chosen.length)s.cooldown=.18+.06*random(s);
 }
 function input(s,g){
  if(!valid(g))return false;
  g=unit(g);
  if(!s.reference){s.reference=g;s.target=g;s.normal=g.slice();return true;}
  const delta=sub(g,s.reference),d=Math.hypot(...delta);
  if(d<.006)return false;
  s.reference=g;s.target=g;
  s.poseTarget=mul([clamp(delta[0]*1.3,-.25,.25),clamp(delta[1]*1.3,-.25,.25),0],1);
  excite(s,Math.min(55,d*95),delta[0]<0?-1:1);
  if(d>.20)splash(s,d*3.5,delta);
  return true;
 }
 function shake(s,strength,direction){
  if(!Number.isFinite(strength)||strength<=0||!valid(direction))return false;
  const d=unit(direction);s.velocity=add(s.velocity,mul(d,-Math.min(4,strength*1.6)));
  s.poseTarget=[clamp(d[0]*.2,-.25,.25),clamp(d[1]*.2,-.25,.25),0];
  excite(s,Math.min(75,strength*34),d[0]<0?-1:1);splash(s,strength,d);return true;
 }
 function step(s,dt){
  dt=clamp(dt,0,.1);s.clock+=dt;
  // A damped spring on the surface normal models lag and small slosh.
  // Substeps keep it stable on slower displays.
  const steps=Math.max(1,Math.ceil(dt/.006)),h=dt/steps;
  for(let i=0;i<steps;i++){
   s.velocity=add(s.velocity,mul(sub(mul(sub(s.target,s.normal),55),mul(s.velocity,7.8)),h));
   s.normal=unit(add(s.normal,mul(s.velocity,h)),s.target);
   advanceWave(s,h);
   s.velocity=sub(s.velocity,mul(s.normal,dot(s.velocity,s.normal)));
   // A precise antipodal change must not strand the spring at the old pole.
   if(dot(s.normal,s.target)<-.9999&&Math.hypot(...s.velocity)<.01)s.normal=unit(add(s.normal,[.08,0,.03]),s.target);
  }
  s.poseTarget=mul(s.poseTarget,Math.exp(-dt/0.14));s.pose=add(s.pose,mul(sub(s.poseTarget,s.pose),1-Math.exp(-dt/.07)));
  s.cooldown=Math.max(0,s.cooldown-dt);
  if(s.drops.length){
   const level=surface(s);
   for(let k=0;k<steps&&s.drops.length;k++){
    for(const d of s.drops){
     d.age+=h;d.wet=Math.max(0,d.wet-h);d.squeeze*=Math.exp(-h*12);
     const r=dropRadius(d);
     if(d.phase==='merge'){
      d.mass=Math.max(0,d.mass-h/d.mergeTime);d.contact=wallProject(surfacePoint(s,d.contact,level),0);
      d.p=wallProject(add(d.contact,mul(d.axis,dropRadius(d)*.15)),dropRadius(d));continue;
     }
     d.v=mul(sub(d.v,mul(s.target,475*h)),Math.exp(-h*(d.wet>0?2.3:.34)));
     d.p=add(d.p,mul(d.v,h));wetWall(d);
     const dist=freeDistance(s,d.p,level),n=surfaceNormal(s,d.p,level),vn=dot(d.v,n);
     d.strain*=Math.exp(-h*9);d.phaseAngle+=h*(23+12/Math.max(.7,r));
     if(d.wet>0&&d.wall)d.axis=unit(add(mul(d.axis,.65),mul(d.wall,.35)),n);
     else if(Math.hypot(...d.v)>3)d.axis=unit(add(mul(d.axis,.82),mul(unit(d.v),.18)),n);
     if(d.phase==='jet'){
      d.contact=wallProject(surfacePoint(s,d.p,level),0);
      if(d.age>=d.pinch&&dist>r*.7)d.phase='air';
      else if(d.age>.17&&vn<0)d.phase='air';
     }
     if((d.phase==='air'&&dist<=r*.78&&(vn<5||d.age>.2))||d.age>1.65){
      d.phase='merge';d.contact=wallProject(surfacePoint(s,d.p,level),0);d.axis=n;d.mergeTime=.11+r*.022;
      excite(s,Math.min(14,Math.max(1,-vn)*r*.075),d.p[0]<0?-1:1,d.p[0]);
     }
    }
    s.drops=s.drops.filter(d=>d.mass>1e-4);
   }
  }
  const moving=Math.hypot(...sub(s.normal,s.target))>.003||Math.hypot(...s.velocity)>.012||Math.hypot(...s.pose)>.002||Math.hypot(...s.poseTarget)>.002||s.drops.length>0||Math.hypot(...s.wave)>.035||Math.hypot(...s.waveVelocity)>.12;
  if(!moving){s.normal=s.target.slice();s.velocity=[0,0,0];s.pose=s.poseTarget=[0,0,0];s.cooldown=0;s.wave=zeros();s.waveVelocity=zeros();}
  const fizz=stepFizz(s,dt);
  return moving||fizz||Math.hypot(...s.waveVelocity)>.12;
 }
 function mount(svg){
  const G=InstrumentGeometry,node=G.node,s=create();
  // At every charge level, the casing has a small inertial 3D pose
  // response. Gravity stays in screen coordinates and is transformed
  // into the *moving* cylinder's basis; the same camera projects the
  // water, casing, droplets and gas. No autonomous casing animation.
  const neutralCamera=G.camera([-.36,-.16,1]);
  let cameraPose=neutralCamera,screenGravity=[0,1,0];
  const cameraFor=pose=>G.camera([-.36+pose[0],-.16+pose[1],1]);
  function screenToLocal(v,cam=cameraPose){return valid(v)?add(add(mul(cam.right,v[0]),mul(cam.up,v[1])),mul(cam.eye,v[2])):v;}
  function localToScreen(v){return [dot(v,cameraPose.right),dot(v,cameraPose.up),dot(v,cameraPose.eye)];}
  function followGravity(){cameraPose=cameraFor(s.pose);s.target=screenToLocal(screenGravity);}
  let active=false,token=0,frame=0,last=0,stale=0,fill=null,native=false,charging=null,chargeExpiry=0,chargeSample=null,meshAt=-Infinity,renderKey="",bubbleLayer=null,rippleLayer=null;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const project=p=>cameraPose.project(p,140,80);
  function paintFizz(){
   const bubbles=[],ripples=[];
   for(const b of s.bubbles){
    const p=project(b.p),r=b.drawRadius??b.r,stretch=1+.09*Math.sin(b.age*14+b.phase);
    bubbles.push(node("ellipse",{cx:p[0],cy:p[1],rx:r*stretch,ry:r/stretch,class:"battery-bubble",fill:"url(#battery-bubble-material)"}));
   }
   const level=s.ripples.length?fizzLevel(s):0;
   for(const r of s.ripples){
    const center=wallProject(surfacePoint(s,r.p,level),0),n=surfaceNormal(s,center,level);
    const u=unit(cross(n,Math.abs(n[0])<.9?[1,0,0]:[0,1,0])),v=cross(n,u),size=r.r*(.9+7*r.age),points=[];
    for(let i=0;i<=24;i++){const a=TAU*i/24;points.push(project(add(center,add(mul(u,size*Math.cos(a)),mul(v,size*Math.sin(a))))));}
    const path=G.path(points,"battery-bubble-ripple",true);path.setAttribute("opacity",String(.78*(1-r.age/.60)));ripples.push(path);
   }
   bubbleLayer?.replaceChildren(...bubbles);rippleLayer?.replaceChildren(...ripples);
   svg.dataset.wave=maxWave(s).toFixed(5);svg.dataset.bubbles=String(s.bubbles.length);svg.dataset.bubbleRate=s.chargeRate.toFixed(3);
   svg.dataset.terminalWet=String(s.terminalWet);svg.dataset.bubbleBirths=String(s.bubblesBorn);svg.dataset.bubbleBursts=String(s.bubblesBurst);
  }
  function render(allowThrottle=false){
   const key=[s.fill,...s.pose,...s.normal,...s.wave,s.drops.length?s.clock:0].join("|");
   if(key===renderKey&&!s.drops.length){paintFizz();return;}
   const now=performance.now(),fizzOnly=!s.drops.length&&Math.hypot(...s.pose)<.001&&Math.hypot(...s.poseTarget)<.001&&Math.hypot(...sub(s.normal,s.target))<.003&&Math.hypot(...s.velocity)<.012&&maxWave(s)<2.5;
   if(allowThrottle&&fizzOnly&&(s.chargeRate>0||s.bubbles.length||s.ripples.length)&&now-meshAt<66){paintFizz();return;}
   meshAt=now;renderKey=key;bubbleLayer=rippleLayer=null;
   const cam=cameraPose,rear=[],front=[],liquid=[];
   function wire(model){
    const paths=[[],[]],radial=Math.hypot(cam.eye[1],cam.eye[2]);
    for(const x of [model.left,model.right]){
     const capVisible=(x===model.left?-1:1)*cam.eye[0]>0;
     let previous=-1;
     for(let i=0;i<segments;i++){
      const a=TAU*i/segments,b=TAU*(i+1)/segments,m=(a+b)/2;
      const visible=+(capVisible||Math.cos(m)*cam.eye[1]+Math.sin(m)*cam.eye[2]>0);
      const A=project([x,model.r*Math.cos(a),model.r*Math.sin(a)]),B=project([x,model.r*Math.cos(b),model.r*Math.sin(b)]);
      if(previous!==visible)paths[visible].push("M"+A.join(" "));
      paths[visible].push("L"+B.join(" "));previous=visible;
     }
    }
    // Only the two actual tangent generators, no tessellation grid.
    if(radial>1e-6){
     const y=-cam.eye[2]/radial*model.r,z=cam.eye[1]/radial*model.r;
     for(const sign of [-1,1])front.push(G.line(project([model.left,y*sign,z*sign]),project([model.right,y*sign,z*sign]),"battery-wire"));
    }
    if(paths[0].length)rear.push(node("path",{d:paths[0].join(" "),class:"battery-rear"}));
    if(paths[1].length)front.push(node("path",{d:paths[1].join(" "),class:"battery-wire"}));
   }
   wire(shell);wire(terminal);
   if(s.fill!==null&&s.fill>0){
    const full=s.fill===1,level=full?0:surface(s),geometry=full?null:fluidGeometry(s,level),planar=full||geometry?null:clipped(s.normal,level);
    const defs=node("defs"),clip=node("clipPath",{id:"battery-fluid-clip"});
    const tankOutline=hull(tank.pts.map(project));clip.append(G.path(tankOutline,"",true));defs.append(clip);
    const xs=tankOutline.map(p=>p[0]),ys=tankOutline.map(p=>p[1]),bounds={x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
    // Material lighting is confined to the liquid: the cylinder itself
    // remains an unshaded transparent technical wireframe.
    function gradient(id,stops,x1,y1,x2,y2){
     const n=node("linearGradient",{id,x1,y1,x2,y2,gradientUnits:"userSpaceOnUse"});
     for(const [offset,color,opacity] of stops)n.append(node("stop",{offset,"stop-color":color,"stop-opacity":opacity}));
     defs.append(n);
    }
    const axis=project(mul(s.normal,radius)),cx=140,cy=80;
    const dx=axis[0]-cx,dy=axis[1]-cy,len=Math.hypot(dx,dy);
    // When looking almost directly down onto the liquid surface, the
    // gravity projection is ill-conditioned as a material light axis.
    // Blend toward a broad, screen-top light instead of concentrating
    // the color stops into a stripe across the transparent volume.
    const facing=Math.abs(dot(s.normal,cam.eye)),headOn=clamp((facing-.68)/.29,0,1);
    const u=unit([dx/radius*(1-headOn),dy/radius*(1-headOn)-headOn,0],[0,-1,0]);
    const ux=u[0],uy=u[1],extent=(Math.max(42,Math.abs(s.normal[0])*half+Math.hypot(s.normal[1],s.normal[2])*radius)*Math.max(.5,len/radius))*(1-headOn)+58*headOn;
    gradient("battery-fluid-body",[[0,"var(--site-accent)",.18+.08*headOn],[.34,"var(--site-accent)",.32],[.76,"var(--site-accent)",.48-.08*headOn],[1,"var(--site-accent)",.35]],cx-ux*extent,cy-uy*extent,cx+ux*extent,cy+uy*extent);
    gradient("battery-fluid-surface",[[0,"var(--site-accent)",.20-.06*headOn],[.52,"var(--site-accent)",.36-.10*headOn],[1,"var(--site-fg)",.18-.08*headOn]],cx+ux*extent,cy+uy*extent,cx-ux*extent,cy-uy*extent);
    const bead=node("radialGradient",{id:"battery-fluid-bead",cx:".37",cy:".28",r:".82"});
    for(const [offset,color,opacity] of [[0,"var(--site-fg)",.32],[.22,"var(--site-accent)",.39],[.65,"var(--site-accent)",.30],[.91,"var(--site-accent)",.48],[1,"var(--site-fg)",.14]])bead.append(node("stop",{offset,"stop-color":color,"stop-opacity":opacity}));
    defs.append(bead);
    const gas=node("radialGradient",{id:"battery-bubble-material",cx:".35",cy:".25",r:".75"});
    for(const [offset,color,opacity] of [[0,"var(--site-fg)",.52],[.24,"var(--site-bg)",.30],[.66,"var(--site-bg)",.50],[.87,"var(--site-accent)",.36],[1,"var(--site-fg)",.58]])gas.append(node("stop",{offset,"stop-color":color,"stop-opacity":opacity}));
    defs.append(gas);
    const group=node("g",{"clip-path":"url(#battery-fluid-clip)"});
    // Project the curved mesh as a union of polygons with consistent
    // winding, filled exactly once. No convex hull across the waves,
    // polygon outlines, or translucent tessellation bands.
    const cache=new Map(),xy=p=>{let q=cache.get(p);if(!q){q=project(p);cache.set(p,q);}return q;};
    const fmt=v=>Math.round(v*100)/100;
    function union(faces,frontOnly=false){
     // Cancel shared projected edges before emitting the path. This
     // retains the exact nonzero-winding region of the mesh but avoids
     // handing thousands of internal quad outlines to the SVG rasterizer.
     const edges=new Map(),key=p=>fmt(p[0])+" "+fmt(p[1]);
     function edge(a,b){
      if(a===b)return;
      const forward=a+"|"+b,reverse=b+"|"+a,n=edges.get(reverse)||0;
      if(n){if(n===1)edges.delete(reverse);else edges.set(reverse,n-1);}
      else edges.set(forward,(edges.get(forward)||0)+1);
     }
     for(const face of faces){
      const ps=face.map(xy);let area=0;for(let i=0;i<ps.length;i++){const a=ps[i],b=ps[(i+1)%ps.length];area+=a[0]*b[1]-a[1]*b[0];}
      if(Math.abs(area)<1e-5||frontOnly&&area>0)continue;
      if(area<0)ps.reverse();
      const names=ps.map(key);
      for(let i=0;i<names.length;i++)edge(names[i],names[(i+1)%names.length]);
     }
     const next=new Map();
     for(const [k,count] of edges){const [a,b]=k.split("|");if(!next.has(a))next.set(a,[]);for(let i=0;i<count;i++)next.get(a).push(b);}
     const chunks=[];
     while(next.size){
      const start=next.keys().next().value;let at=start,path="M"+start;
      do{
       const list=next.get(at);if(!list?.length)break;
       const to=list.pop();if(!list.length)next.delete(at);
       at=to;path+="L"+at;
      }while(at!==start);
      chunks.push(path+"Z");
     }
     return chunks.join("");
    }
    const faces=full?[]:geometry?[...geometry.body,...geometry.surface]:[...planar.faces,planar.cap];
    const surfaceFaces=full?[]:geometry?geometry.surface:[planar.cap];
    const volumePath=full?"M"+hull(tank.pts.map(project)).map(p=>fmt(p[0])+" "+fmt(p[1])).join("L")+"Z":union(faces,true),surfacePath=union(surfaceFaces);
    const fluidMask=node('mask',{id:'battery-body-mask',maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse',...bounds,'mask-type':'alpha'});
    if(volumePath)fluidMask.append(node('path',{d:volumePath,fill:'#fff','fill-rule':'nonzero'}));
    defs.append(fluidMask);
    if(volumePath)group.append(node('rect',{...bounds,fill:'url(#battery-fluid-body)',mask:'url(#battery-body-mask)',class:'battery-liquid'}));
    if(s.fill<1&&surfacePath){
     const surfaceClip=node("clipPath",{id:"battery-ripple-clip"});
     surfaceClip.append(node("path",{d:surfacePath,"fill-rule":"nonzero","clip-rule":"nonzero"}));defs.append(surfaceClip);
     group.append(node("path",{d:surfacePath,class:"battery-surface",fill:"url(#battery-fluid-surface)","fill-rule":"nonzero"}));

     if(geometry){
      // Front/rear contact lines really trace the liquid-cylinder
      // intersection. The curved end meniscus is part of the same mesh.
      for(const curves of [geometry.near,geometry.far])for(const line of curves){
       if(line.length<2)continue;
       const mid=line[Math.floor(line.length/2)],visible=dot([0,mid[1],mid[2]],cam.eye)>0;
       group.append(G.path(line.map(xy),visible?"battery-meniscus":"battery-meniscus-rear"));
      }
      for(const end of geometry.ends)group.append(G.path(end.top.map(xy),(end.x<0?-1:1)*cam.eye[0]>0?"battery-meniscus":"battery-meniscus-rear"));
     }else if(planar.cap.length>=3)group.append(G.path(planar.cap.map(xy),"battery-meniscus",true));
    }
    // A connected neck grows from the free surface and pinches off.
    // Paint the liquid and attached jets once using the same body mask.
    const splashPaths=[],beads=[],glints=[];
    const P=(x,y)=>fmt(x)+" "+fmt(y);
    for(const d of s.drops){
     const r=dropRadius(d);if(r<.15)continue;
     const p=project(d.p),ax=project(add(d.p,d.axis)),dx=ax[0]-p[0],dy=ax[1]-p[1],len=Math.hypot(dx,dy),u=len>.001?[dx/len,dy/len]:[0,-1],v=[-u[1],u[0]];
     const speed=Math.hypot(...d.v),stretch=d.phase==='jet'?1.25+d.strain*.55:d.phase==='merge'?.68:clamp(1+.12*Math.min(1,speed/140)+.24*d.strain*Math.cos(d.phaseAngle)-d.squeeze,.55,1.35);
     const l=r*stretch,w=r/Math.sqrt(Math.max(.45,stretch));
     const q=(a,b)=>P(p[0]+u[0]*a+v[0]*b,p[1]+u[1]*a+v[1]*b);
     const tail=d.phase==='jet'?1.18:d.phase==='merge'?.90:1.00+.06*d.strain;
     const contour='M'+q(l,0)+'C'+q(l,.57*w)+' '+q(.48*l,w)+' '+q(0,w)+'C'+q(-.62*l,.94*w)+' '+q(-tail*l,.42*w)+' '+q(-tail*l,0)+'C'+q(-tail*l,-.42*w)+' '+q(-.62*l,-.94*w)+' '+q(0,-w)+'C'+q(.48*l,-w)+' '+q(l,-.57*w)+' '+q(l,0)+'Z';
     if(d.phase==='air'){beads.push(node('path',{d:contour,class:'battery-droplet',fill:'url(#battery-fluid-bead)'}));}
     else{
      const foot=project(d.contact),vx=p[0]-foot[0],vy=p[1]-foot[1],dist=Math.hypot(vx,vy),n=dist>.01?[-vy/dist,vx/dist]:v;
      const neck=r*(d.phase==='jet'?clamp(.72*(1-d.age/d.pinch)+.10,.10,.82):.75),root=r*(d.phase==='merge'?1.45:1.12);
      const F=(t,a)=>P(foot[0]+vx*t+n[0]*a,foot[1]+vy*t+n[1]*a);
      const ligament='M'+F(-.07,root)+'C'+F(.22,root*.78)+' '+F(.48,neck)+' '+F(.72,neck)+'L'+F(1,neck*.85)+'L'+F(1,-neck*.85)+'C'+F(.48,-neck)+' '+F(.22,-root*.78)+' '+F(-.07,-root)+'Z';
      splashPaths.push(ligament,contour);
     }
     if(r>1.55&&d.phase==='air')glints.push(node('path',{d:'M'+q(.55*l,-.52*w)+'Q'+q(.1*l,-.90*w)+' '+q(-.35*l,-.73*w),class:'battery-droplet-glint'}));
    }
    for(const path of splashPaths)fluidMask.append(node('path',{d:path,fill:'#fff','fill-rule':'nonzero',class:'battery-ligament'}));
    bubbleLayer=node("g",{id:"battery-bubbles",mask:"url(#battery-body-mask)"});
    rippleLayer=node("g",{id:"battery-bubble-ripples","clip-path":"url(#battery-ripple-clip)"});
    group.append(bubbleLayer,rippleLayer,...beads,...glints);
    liquid.push(defs,group);
   }
   if(s.fill===null)liquid.push(node("text",{x:140,y:80,"text-anchor":"middle",class:"device-graphic-label"},"—"));
   svg.replaceChildren(...rear,...liquid,...front);paintFizz();
   svg.dataset.fill=s.fill===null?"unknown":String(s.fill);
   svg.dataset.wave=maxWave(s).toFixed(5);svg.dataset.gravityError=Math.hypot(...sub(s.normal,s.target)).toFixed(6);
   svg.dataset.droplets=String(s.drops.length);svg.dataset.jets=String(s.drops.filter(d=>d.phase==='jet').length);svg.dataset.airborne=String(s.drops.filter(d=>d.phase==='air').length);svg.dataset.merging=String(s.drops.filter(d=>d.phase==='merge').length);
   svg.dataset.pose=s.pose.map(v=>v.toFixed(5)).join(",");
   svg.dataset.normal=localToScreen(s.normal).map(v=>(Math.abs(v)<.000005?0:v).toFixed(5)).join(",");
  }
  function stopFrame(){if(frame)cancelAnimationFrame(frame);frame=0;last=0;}
  function animate(now){frame=0;if(!active||reduced.matches)return;if(last&&now-last<28){frame=requestAnimationFrame(animate);return;}const dt=last?Math.min(.1,(now-last)/1000):1/60;last=now;
   if(s.chargeRate>0&&(performance.now()>chargeExpiry||chargeSample?.graceUntil>0&&performance.now()>=chargeSample.graceUntil)){charging=null;chargeSample=null;setCharging(s,null);}
   followGravity();
   const moving=step(s,dt);
   followGravity();
   // Returning the shell to its neutral pose changes the local
   // hydrostatic target. Keep integrating until that target settles too.
   const more=moving||Math.hypot(...sub(s.normal,s.target))>.003;
   if(!more)s.normal=s.target.slice();
   render(more);if(more)frame=requestAnimationFrame(animate);else last=0;
  }
  function wake(){if(active&&!reduced.matches&&!frame){last=0;frame=requestAnimationFrame(animate);}}
  function reset(){cameraPose=neutralCamera;screenGravity=[0,1,0];Object.assign(s,create(),{fill,normal:cameraPose.up.slice(),target:cameraPose.up.slice(),reference:null});if(active&&performance.now()<chargeExpiry&&(!chargeSample?.graceUntil||performance.now()<chargeSample.graceUntil))setCharging(s,charging);renderKey="";stopFrame();render();}
  function armWatchdog(){
   clearTimeout(stale);
   if(native&&active)stale=setTimeout(()=>{
    if(!active||!native)return;
    // Invalidate queued callbacks from the old session, retry at a
    // bounded cadence, and preserve the last real orientation.
    token++;window.PeaNative?.setBatteryMotion?.(true,token);armWatchdog();
   },2000);
  }
  function sample(g){
   if(!active||reduced.matches||!valid(g))return;
   if(native)armWatchdog();
   const measured=unit(g),first=!s.reference,previous=screenGravity;
   // Compare inputs in one fixed basis, not the changing projection.
   if(input(s,screenToLocal(measured,neutralCamera))){
    screenGravity=measured;
    if(!first){
     const delta=sub(measured,previous);
     // Depth-only movement also produces a visible tilt.
     s.poseTarget=[clamp(delta[0]*1.3+delta[2]*.28,-.25,.25),clamp(delta[1]*1.3+delta[2]*.36,-.25,.25),0];
    }
    followGravity();
    if(first)s.normal=s.target.slice();
    if(Math.hypot(...sub(s.normal,s.target))<.003&&!s.drops.length&&Math.hypot(...s.waveVelocity)<.12)render();
    wake();
   }
  }
  function orientation(e){if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return;const b=e.beta*Math.PI/180,g=e.gamma*Math.PI/180,a=(screen.orientation?.angle||0)*Math.PI/180,x=-Math.sin(g)*Math.cos(b),y=Math.sin(b),z=Math.cos(g)*Math.cos(b);sample([x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),z]);}
  function motion(e){const a=e.acceleration;if(!a||![a.x,a.y,a.z].every(Number.isFinite))return;const n=Math.hypot(a.x,a.y,a.z);if(n>12&&active&&s.cooldown<=0){const t=(screen.orientation?.angle||0)*Math.PI/180;shake(s,n/9.81,screenToLocal([a.x*Math.cos(t)-a.y*Math.sin(t),a.x*Math.sin(t)+a.y*Math.cos(t),a.z]));wake();}}
  function sync(){
   const wanted=sensorForeground&&!document.hidden&&panel==="battery-section"&&fill!==null&&!reduced.matches&&!document.querySelector("dialog[open]");
   if(wanted===active)return;active=wanted;token++;clearTimeout(stale);
   if(native){window.PeaNative?.setBatteryMotion?.(false,token);native=false;}
   window.removeEventListener("deviceorientation",orientation);window.removeEventListener("devicemotion",motion);reset();
   if(wanted){if(window.PeaNative?.setBatteryMotion){native=true;window.PeaNative.setBatteryMotion(true,token);armWatchdog();}else{window.addEventListener("deviceorientation",orientation);window.addEventListener("devicemotion",motion);}if(s.chargeRate>0)wake();}
  }
  window.peaBatteryPose=(t,x,y,z)=>{if(active&&t===token)sample([x,y,z]);};
  window.peaBatteryShake=(t,strength,x,y,z)=>{if(active&&t===token&&shake(s,strength,screenToLocal([x,y,z])))wake();};
  new MutationObserver(sync).observe(document.body,{subtree:true,attributes:true,attributeFilter:["open"]});
  reduced.addEventListener("change",sync);document.addEventListener("visibilitychange",sync);
  window.addEventListener("pagehide",()=>{active=false;token++;clearTimeout(stale);reset();if(native)window.PeaNative?.setBatteryMotion?.(false,token);native=false;window.removeEventListener("deviceorientation",orientation);window.removeEventListener("devicemotion",motion);});
  window.addEventListener("pageshow",sync);
  reset();
  return {
   set(p,battery){
    const next=Number.isFinite(p)&&p>=0&&p<=100?p/100:null,changed=next!==fill;
    const now=performance.now();
    chargeSample=chargingSample(chargeSample,battery,now);charging=chargeSample.battery;chargeExpiry=now+32000;
    if(changed){fill=s.fill=next;
     // A normal one-percent update must not erase a moving liquid or
     // gas population. The next step resolves the new water level.
     if(!(next>0&&next<1)){s.drops=[];s.bubbles=[];s.ripples=[];}
    }
    const old=s.chargeRate;setCharging(s,active?charging:null);
    if(changed||old!==s.chargeRate)render();
    sync();
    if(active&&s.chargeRate>0)wake();
   },
   clearCharging(){charging=null;chargeSample=null;chargeExpiry=0;setCharging(s,null);paintFizz();if(s.bubbles.length||s.ripples.length)wake();},
   sync,
   resume(){sync();if(active&&native){token++;window.PeaNative?.setBatteryMotion?.(true,token);armWatchdog();}}
  };
 }
 return {cylinder,inner,volume,contains,fraction,plane,clipped,create,surface,curvedFraction,liquidFraction,fluidGeometry,freeDistance,chargeRate,chargingSample,setCharging,bubbleSources,stepFizz,input,shake,step,mount};
})();
if(typeof module!=="undefined")module.exports=BatteryLiquid;
