"use strict";
((root,factory)=>{const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.PeaDice=api;})(globalThis,()=>{
 const LAUNCH_GAIN=2.3,SPIN_GAIN=1.5;
 const TAU=2*Math.PI,types=[4,6,8,10,12,20];
 const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const unit=a=>mul(a,1/Math.hypot(...a));
 const qmul=(a,b)=>[a[0]*b[0]-dot(a.slice(1),b.slice(1)),...add(add(mul(b.slice(1),a[0]),mul(a.slice(1),b[0])),cross(a.slice(1),b.slice(1)))];
 function axis(a,t){const h=t/2;return [Math.cos(h),...mul(unit(a),Math.sin(h))];}
 function rotate(q,v){const u=q.slice(1),t=mul(cross(u,v),2);return add(v,add(mul(t,q[0]),cross(u,t)));}
 function slerp(a,b,t){
  let d=dot(a,b);if(d<0){b=mul(b,-1);d=-d;}d=Math.min(1,d);
  if(d>.9995)return unit(add(mul(a,1-t),mul(b,t)));
  const th=Math.acos(d),s=Math.sin(th);return add(mul(a,Math.sin((1-t)*th)/s),mul(b,Math.sin(t*th)/s));
 }
 // Absolute gravity reference in screen coordinates. Camera rotation is
 // around the horizontal tilt axis, not a yaw of the tray.
 function overheadCamera(roll=0,pitch=0){
  const gx=-Math.sin(roll*Math.PI/180),gy=-Math.sin(pitch*Math.PI/180);
  const magnitude=Math.hypot(gx,gy),ux=magnitude>1e-6?gx/magnitude:0,uy=magnitude>1e-6?gy/magnitude:0;
  const tilt=Math.asin(Math.min(.78,magnitude));
  const q=tilt>1e-6?axis([uy,0,-ux],tilt):[1,0,0,0];
  const pose=qmul(q,axis([1,0,0],-Math.PI/2));
  return {right:rotate(q,[1,0,0]),up:rotate(q,[0,0,-1]),eye:rotate(q,[0,1,0]),pose};
 }
 function align(n){const y=[0,1,0],d=dot(n,y);if(d>1-1e-8)return [1,0,0,0];if(d< -1+1e-8)return axis([1,0,0],Math.PI);return axis(cross(n,y),Math.acos(d));}
 const avg=vs=>mul(vs.reduce(add,[0,0,0]),1/vs.length);
 // Convex hull: discover coplanar supporting planes and wind each polygon
 // around its outward normal. Meshes are small and generated once.
 function hull(vertices){
  const found=new Map(),eps=1e-7;
  for(let i=0;i<vertices.length;i++)for(let j=i+1;j<vertices.length;j++)for(let k=j+1;k<vertices.length;k++){
   let n=cross(sub(vertices[j],vertices[i]),sub(vertices[k],vertices[i]));if(Math.hypot(...n)<eps)continue;n=unit(n);
   let dist=vertices.map(v=>dot(n,sub(v,vertices[i])));
   if(dist.some(v=>v>eps)&&dist.some(v=>v< -eps))continue;
   if(dist.some(v=>v>eps))n=mul(n,-1);
   const ids=dist.map((v,l)=>Math.abs(v)<eps?l:-1).filter(l=>l>=0),key=ids.join(",");
   if(found.has(key))continue;
   const center=avg(ids.map(l=>vertices[l])),u=unit(sub(vertices[ids[0]],center)),v=cross(n,u);
   ids.sort((a,b)=>Math.atan2(dot(sub(vertices[a],center),v),dot(sub(vertices[a],center),u))-Math.atan2(dot(sub(vertices[b],center),v),dot(sub(vertices[b],center),u)));
   found.set(key,{n,center,u,v,ids,vertices:ids.map(l=>vertices[l])});
  }
  return [...found.values()];
 }
 const phi=(1+Math.sqrt(5))/2;
 const signs=[-1,1],cube=[];for(const x of signs)for(const y of signs)for(const z of signs)cube.push([x,y,z]);
 const ico=[];for(const a of signs)for(const b of signs){ico.push([0,a,b*phi],[a,b*phi,0],[b*phi,0,a]);}
 const dodeca=cube.slice();for(const a of signs)for(const b of signs)dodeca.push([0,a*phi,b/phi],[a/phi,0,b*phi],[a*phi,b/phi,0]);
 const anti=[];for(let i=0;i<5;i++)for(let side=0;side<2;side++){const a=(i+side*.5)*TAU/5;anti.push([Math.cos(a),side?.35:-.35,Math.sin(a)]);}
 // Dual of a regular pentagonal antiprism: ten congruent kite faces.
 const trapezo=hull(anti).map(f=>mul(f.n,1/dot(f.n,f.center)));
 const raw={4:[[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]],6:cube,8:[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],10:trapezo,12:dodeca,20:ico};
 const meshes={};
 for(const sides of types){
  const radius=Math.max(...raw[sides].map(v=>Math.hypot(...v))),vertices=raw[sides].map(v=>mul(v,1/radius)),faces=hull(vertices);
  const tops={};
  if(sides===4){
   vertices.forEach((v,i)=>tops[i+1]=align(v));
   // Each triangular face shows the three vertex numbers, as on a top-read d4.
   faces.forEach(f=>f.value=vertices.findIndex((v,i)=>!f.ids.includes(i))+1);
  }else if(sides===6){
   for(const f of faces){
    const [x,y,z]=f.n;
    f.value=y>.9?1:y<-.9?6:z>.9?2:z<-.9?5:x>.9?3:4;
    tops[f.value]=align(f.n);
   }
  }else{
   // Opposing faces sum to sides+1 where the solid is centrally symmetric.
   const unused=new Set(faces);let value=1;
   while(unused.size){const f=unused.values().next().value;unused.delete(f);f.value=value;tops[value]=align(f.n);
    const opposite=[...unused].find(g=>dot(f.n,g.n)<-1+1e-7);
    if(opposite){opposite.value=sides+1-value;tops[opposite.value]=align(opposite.n);unused.delete(opposite);}value++;
   }
  }
  const edges=new Map();
  faces.forEach((f,i)=>f.ids.forEach((a,j)=>{const b=f.ids[(j+1)%f.ids.length],key=[Math.min(a,b),Math.max(a,b)].join(":");if(!edges.has(key))edges.set(key,{a,b,faces:[]});edges.get(key).faces.push(i);}));
  // Pip groups fit within the inscribed disk of each convex face.
  for(const f of faces){
   const inradius=Math.min(...f.vertices.map((a,i)=>Math.hypot(...cross(sub(f.center,a),unit(sub(f.vertices[(i+1)%f.vertices.length],a))))));
   const grid=(value,center,radius,tag)=>{
    const rows=Math.ceil(Math.sqrt(value)),cols=Math.ceil(value/rows),spacing=2*radius/Math.max(1,Math.hypot(rows-1,cols-1)+1);
    const points=[];
    for(let i=0;i<rows;i++){
     const n=Math.min(cols,value-i*cols);if(n<=0)break;
     for(let j=0;j<n;j++)points.push({p:add(center,add(mul(f.u,(j-(n-1)/2)*spacing),mul(f.v,(i-(Math.ceil(value/cols)-1)/2)*spacing))),radius:spacing*.26,value:tag});
    }
    return points;
   };
   if(sides===4)f.pips=f.ids.flatMap(id=>grid(id+1,add(mul(vertices[id],.55),mul(f.center,.45)),inradius*.32,id+1));
   else if(sides===6){
    const patterns={1:[[0,0]],2:[[-1,-1],[1,1]],3:[[-1,-1],[0,0],[1,1]],4:[[-1,-1],[1,-1],[-1,1],[1,1]],5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],6:[[-1,-1],[-1,0],[-1,1],[1,-1],[1,0],[1,1]]};
    const u=unit(sub(f.vertices[1],f.vertices[0])),v=cross(f.n,u);
    f.pips=patterns[f.value].map(([x,y])=>({p:add(f.center,add(mul(u,x*inradius*.53),mul(v,y*inradius*.53))),radius:inradius*.15,value:f.value}));
   }else f.pips=grid(f.value,f.center,inradius*.88,f.value);
  }
  meshes[sides]={vertices,faces,tops,edges:[...edges.values()]};
 }
 // Thin cylindrical coin with two readable caps and a segmented rim.
 {
  const segments=24,radius=1.35,half=.12,vertices=[];
  for(const y of [-half,half])for(let i=0;i<segments;i++){const a=i*TAU/segments;vertices.push([radius*Math.cos(a),y,radius*Math.sin(a)]);}
  const lower=Array.from({length:segments},(_,i)=>i),upper=lower.map(i=>i+segments).reverse();
  const ids=[upper,lower,...lower.map(i=>[i,i+segments,(i+1)%segments+segments,(i+1)%segments])];
  const faces=ids.map((ids,i)=>{
   const vs=ids.map(j=>vertices[j]),center=avg(vs),n=unit(cross(sub(vs[1],vs[0]),sub(vs[2],vs[0]))),u=unit(sub(vs[0],center)),v=cross(n,u);
   return {ids,vertices:vs,center,n,u,v,value:i===0?1:i===1?2:0,pips:[]};
  });
  const edges=new Map();
  faces.forEach((f,i)=>f.ids.forEach((a,j)=>{const b=f.ids[(j+1)%f.ids.length],key=[Math.min(a,b),Math.max(a,b)].join(":");if(!edges.has(key))edges.set(key,{a,b,faces:[]});edges.get(key).faces.push(i);}));
  meshes[2]={vertices,faces,edges:[...edges.values()],tops:{1:[1,0,0,0],2:axis([1,0,0],Math.PI)}};
 }
 const ballRadius=1.65;
 const ballAnswers=Object.freeze([
  "It is certain","It is decidedly so","Without a doubt","Yes definitely","You may rely on it",
  "As I see it, yes","Most likely","Outlook good","Yes","Signs point to yes",
  "Reply hazy, try again","Ask again later","Better not tell you now","Cannot predict now","Concentrate and ask again",
  "Don't count on it","My reply is no","My sources say no","Outlook not so good","Very doubtful"
 ]);
 const ballLines=[];
 function spherePoint(lat,lon){return [ballRadius*Math.cos(lat)*Math.cos(lon),ballRadius*Math.sin(lat),ballRadius*Math.cos(lat)*Math.sin(lon)];}
 for(let i=1;i<12;i++){
  const lat=-Math.PI/2+i*Math.PI/12;
  for(let j=0;j<48;j++)ballLines.push([spherePoint(lat,j*TAU/48),spherePoint(lat,(j+1)*TAU/48)]);
 }
 for(let i=0;i<16;i++)for(let j=0;j<24;j++)ballLines.push([spherePoint(-Math.PI/2+j*Math.PI/24,i*TAU/16),spherePoint(-Math.PI/2+(j+1)*Math.PI/24,i*TAU/16)]);
 // The reading window is a spherical patch, sampled along three great-circle
 // arcs by normalizing the straight sides of a triangle in its tangent plane.
 const windowCorners=[[0,.96,1],[.84,-.495,1],[-.84,-.495,1]];
 const ballSurface=(x,y)=>mul(unit([x,y,1]),ballRadius);
 const ballWindow=Object.freeze(windowCorners.flatMap((a,i)=>Array.from({length:24},(_,j)=>{
  const b=windowCorners[(i+1)%3],t=j/24;return ballSurface(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);
 })));
 function windowWidth(y){return Math.max(0,.84*(.96-y)/1.455);}
 // Fit complete words in rows of progressively increasing width; the
 // available area is defined in tangent-plane coordinates, not screen space.
 function ballTextLayout(text,measure){
  const words=text.trim().split(/\s+/).filter(Boolean);if(!words.length)return [];
  // Prefer large lettering, with the wider phrases near the broad base.
  // Search all complete-word partitions at each size instead of committing
  // to the first wrap that happens to fit.
  for(let size=.36;size>=.069;size-=.005){
   const lineHeight=size*1.16;let best=null,bestScore=-Infinity;
   for(let count=1;count<=Math.min(5,words.length);count++){
    const bottom=count===1?-.10:-.405+size*.5;
    const ys=Array.from({length:count},(_,i)=>bottom+(count-1-i)*lineHeight);
    if(ys[0]+size*.55>.87||bottom-size*.55<-.44)continue;
    function fit(row,start,lines,score,previous){
     if(row===count){if(start===words.length&&score>bestScore){best=lines;bestScore=score;}return;}
     const width=2*Math.max(0,windowWidth(ys[row]+size*.53)-.065);
     for(let end=start+1;end<=words.length-(count-row-1);end++){
      const line=words.slice(start,end).join(" "),used=measure(line,size);
      if(used>width)break;
      const ratio=used/Math.max(width,.001);
      // Filling the tapered rows gives a clear triangular text silhouette.
      const quality=ratio-.7*Math.max(0,previous-used)/Math.max(width,.001);
      fit(row+1,end,[...lines,{text:line,y:ys[row],size}],score+quality/count,used);
     }
    }
    fit(0,0,[],0,0);
   }
   if(best)return best;
  }
  if(words.length===1&&words[0].length>5)return ballTextLayout(words[0].match(/.{1,5}/g).join(" "),measure);
  return [];
 }
 // A fixed pixel's resolution order is independent of the animation frame.
 // Unresolved pixels flicker; resolved pixels stay locked to the glyph mask.
 function ballPixel(x,y,target,progress,frame){
  if(progress>=1)return !!target;
  const hash=(a,b,c)=>{let v=Math.imul(a+173,374761393)^Math.imul(b+97,668265263)^Math.imul(c+1,2246822519);v=Math.imul(v^(v>>>13),1274126177);return ((v^(v>>>16))>>>0)/4294967296;};
  const lock=hash(x,y,0);
  if(lock<progress)return !!target;
  return hash(x,y,frame+1)<.27;
 }
 function ballAnswer(randomUint){return ballAnswers[uniform(ballAnswers.length,randomUint)-1];}
 function settled(sides,value,yaw){return sides===0?axis([0,1,0],yaw):qmul(axis([0,1,0],yaw),meshes[sides].tops[value]);}
 // Continuous uniformly distributed screen-relative direction.
 function wheelNormalize(a){return ((a%TAU)+TAU)%TAU;}
 function spinnerDegrees(angle){return Math.round(wheelNormalize(angle)*180/Math.PI)%360;}
 function spinnerTarget(angle,randomUint,sign=1,force=2.6){
  const end=randomUint()/4294967296*TAU,dir=sign<0?-1:1;
  const turns=Math.max(3,Math.min(7,Math.round(2+force)));
  const distance=wheelNormalize(dir*(end-angle))+turns*TAU;
  return {angle:angle+dir*distance,duration:1800+turns*330};
 }
 // Bottle angle increases clockwise in the flat screen view.
 // Invert the tilted floor projection before computing angular impulse.
 function bottleFloor(camera,x,y){
  const [a,,b]=camera.right,[c,,d]=camera.up,det=b*c-a*d;
  return [(-d*x-b*y)/det,(c*x+a*y)/det];
 }
 function bottleImpulse(angle,camera,point,velocity){
  if(![angle,...point,...velocity].every(Number.isFinite))return 0;
  const [x,z]=bottleFloor(camera,point[0]-.215*camera.right[1],point[1]+.215*camera.up[1]);
  const [vx,vz]=bottleFloor(camera,...velocity);
  // Contact on the bottle's long axis and bounded cross-section.
  const cs=Math.cos(angle),sn=Math.sin(angle);
  const axial=Math.max(-.83,Math.min(.70,-x*sn+z*cs)),radial=Math.max(-.215,Math.min(.215,x*cs+z*sn));
  const rx=radial*cs-axial*sn,rz=radial*sn+axial*cs;
  return Math.max(-25,Math.min(25,2.8*(rx*vz-rz*vx)));
 }
 const bottleFriction=5.2,bottleMaxSpeed=25;
 function bottleStep(angle,velocity,seconds){
  const t=Math.min(Math.max(0,seconds),Math.abs(velocity)/bottleFriction),sign=Math.sign(velocity);
  return {angle:wheelNormalize(angle+velocity*t-sign*bottleFriction*t*t/2),velocity:sign*Math.max(0,Math.abs(velocity)-bottleFriction*t)||0};
 }
 function uniform(sides,random){const limit=4294967296-4294967296%sides;let n;do{n=random();}while(n>=limit);return n%sides+1;}
 function layout(count,w,h){
  let columns=1,best=0;for(let n=1;n<=count;n++){const rows=Math.ceil(count/n),size=Math.min(w/n,h/rows);if(size>best){best=size;columns=n;}}
  const rows=Math.ceil(count/columns),cw=w/columns,ch=h/rows,r=best*.36;
  const points=Array.from({length:count},(_,i)=>{const row=Math.floor(i/columns),cols=Math.min(columns,count-row*columns);return {x:(w-cols*cw)/2+(i%columns+.5)*cw,y:(row+.5)*ch};});
  return {r,points};
 }
 // The visual mesh is also the collision mesh. Physics owns positions and
 // orientations throughout a roll; the upward face determines the outcome.
 function height(sides,q){if(sides===0)return ballRadius;return -Math.min(...meshes[sides].vertices.map(v=>rotate(q,v)[1]));}
 // A toss in world space above the y=0 plane. The support height is
 // computed from the actual rotating mesh, so no frame intersects the plane.
 // Parabolic lift is presentation physics, not a collision-derived outcome.
 // The entire invisible playfield has one camera, independent of
 // whether a body is moving, resting, or revealing a result.
 function playfieldView(w,h,right,up,width,depth,top,scaleLimit){
  const points=[];
  for(const x of [-width/2,width/2])for(const z of [-depth/2,depth/2])for(const y of [0,top]){
   const v=[x,y,z];points.push([dot(v,right),-dot(v,up)]);
  }
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const scale=Math.min(scaleLimit,Math.max(1,w-24)/(maxX-minX),Math.max(1,h-24)/(maxY-minY));
  return {scale,x:w/2-(minX+maxX)*scale/2,y:h/2-(minY+maxY)*scale/2};
 }
 function coinFlight(plan,t){
  const f=Math.max(0,Math.min(1,t)),impact=.82,u=Math.min(1,f/impact),ease=1-(1-u)**2;
  const rebound=Math.max(0,(f-impact)/(1-impact));
  // Complete the flip at contact, then a short damped rim rock/rebound.
  const rock=rebound>0?.27*Math.sin(rebound*2*Math.PI)*(1-rebound):0;
  const angle=plan.from+(plan.target-plan.from)*ease+rock;
  const q=qmul(axis([1,0,0],angle),settled(2,1,-.28));
  const resting=height(2,q),ground=height(2,settled(2,plan.chosen,-.28));
  const y=rebound>0?resting+.22*Math.sin(Math.PI*rebound)*(1-rebound):Math.max(resting,plan.start[1]*(1-u)+ground*u+4*plan.lift*u*(1-u));
  return {angle,q,x:plan.start[0]+(plan.end[0]-plan.start[0])*ease,y,z:plan.start[2]+(plan.end[1]-plan.start[2])*ease};
 }
 function result(sides,q){
  if(sides===0)return null;
  const m=meshes[sides],candidates=sides===4?m.vertices.map((n,i)=>({n,value:i+1})):m.faces.filter(f=>f.value>0);
  const ranked=candidates.map(f=>({value:f.value,up:rotate(q,f.n)[1]})).sort((a,b)=>b.up-a.up);
  return ranked[0].up>.975&&ranked[0].up-ranked[1].up>.06?ranked[0].value:null;
 }
 function launchScale(g){return Number.isFinite(g)?Math.max(.7,Math.min(1.7,.7+(g-1.8)*.38)):1;}
 function createWorld(C,width,depth,items,random,force=2.6,direction=null){
  const power=launchScale(force),coinMode=items.length===1&&items[0].sides===2,ballMode=items.length===1&&items[0].sides===0;
  const world=new C.World({gravity:new C.Vec3(0,-24,0),allowSleep:false});
  world.solver.iterations=18;world.solver.tolerance=1e-5;
  world.defaultContactMaterial.friction=coinMode?.22:.30;world.defaultContactMaterial.restitution=coinMode?.17:.52;
  const objectMaterial=new C.Material("object"),floorMaterial=new C.Material("floor"),wallMaterial=new C.Material("wall");
  for(const [surface,friction,restitution] of [[floorMaterial,ballMode?.35:coinMode?.06:.38,ballMode?.45:coinMode?.17:.42],[wallMaterial,coinMode?0:.025,coinMode?.38:.70]]){
   world.addContactMaterial(new C.ContactMaterial(objectMaterial,surface,{friction,restitution,contactEquationStiffness:1e7}));
  }
  world.defaultContactMaterial.contactEquationStiffness=1e7;
  function plane(x,y,z,nx,ny,nz,material=wallMaterial){
   const b=new C.Body({mass:0,shape:new C.Plane(),material});
   b.position.set(x,y,z);b.quaternion.setFromVectors(new C.Vec3(0,0,1),new C.Vec3(nx,ny,nz));world.addBody(b);
  }
  plane(0,0,0,0,1,0,floorMaterial);plane(-width/2,0,0,1,0,0);plane(width/2,0,0,-1,0,0);
  plane(0,0,-depth/2,0,0,1);plane(0,0,depth/2,0,0,-1);
  const bodies=items.map(d=>{
   const m=meshes[d.sides],ball=d.sides===0,shape=ball?new C.Sphere(ballRadius):new C.ConvexPolyhedron({vertices:m.vertices.map(v=>new C.Vec3(...v)),faces:m.faces.map(f=>f.ids.slice())});
   const coin=d.sides===2;
   const b=new C.Body({mass:1,shape,material:objectMaterial,linearDamping:ball?.78:coin?.65:.24,angularDamping:ball?.83:coin?.78:.58,allowSleep:false,sleepSpeedLimit:.30,sleepTimeLimit:.45});
   // Uniform random unit quaternion, independent of the previous result.
   const u=random(),v=random()*TAU,w=random()*TAU;
   b.quaternion.set(Math.sqrt(1-u)*Math.sin(v),Math.sqrt(1-u)*Math.cos(v),Math.sqrt(u)*Math.sin(w),Math.sqrt(u)*Math.cos(w));
   b.position.set(d.x,ball?ballRadius+.025:coin?1.48:1.15,d.z);
   const angle=random()*TAU,speed=(4.5+random()*3)*power;
   b.velocity.set(Math.cos(angle)*speed*(coin?.07:1),(coin?4.6+random()*1.4:1.5+random()*1.5)*power,Math.sin(angle)*speed*(coin?.07:1));
   if(coin){
    const flip=random()*TAU,spin=(12+random()*8)*power;
    b.angularVelocity.set(Math.cos(flip)*spin,(random()-.5)*5*power,Math.sin(flip)*spin);
   }else b.angularVelocity.set((random()-.5)*24*power,(random()-.5)*24*power,(random()-.5)*24*power);
   if(direction&&[direction.x,direction.z,direction.lift].every(Number.isFinite)){
    // All bodies share the input direction. Individual spin and speed
    // variation remain, so they can collide naturally.
    const length=Math.hypot(direction.x,direction.z),horizontal=Math.min(1,length);
    const dx=length>1e-6?direction.x/length:0,dz=length>1e-6?direction.z/length:0;
    const lateral=speed*horizontal*(ball?.7:coin?.65:1)*LAUNCH_GAIN;
    b.velocity.set(dx*lateral,((coin?4.6:1.9)+Math.min(1,Math.abs(direction.lift))*2.0)*power*(coin?1.15:1.45),dz*lateral);
    const spin=(coin?16:12)*power*SPIN_GAIN;
    b.angularVelocity.set(dz*spin+(random()-.5)*3*power,(random()-.5)*5*power,-dx*spin+(random()-.5)*3*power);
    if(coin&&horizontal<.1){const a=random()*TAU;b.angularVelocity.x=Math.cos(a)*spin;b.angularVelocity.z=Math.sin(a)*spin;}
   }
   // Any launch with a visible pose must preserve it, including button input.
   if(Array.isArray(d.q)&&d.q.length===4&&d.q.every(Number.isFinite)){
    b.quaternion.set(d.q[1],d.q[2],d.q[3],d.q[0]);
    b.position.set(d.x,Number.isFinite(d.y)?d.y:height(d.sides,d.q),d.z);
   }
   world.addBody(b);return b;
  });
  return {world,bodies,width,depth};
 }
 // Continue the same rigid-body simulation during successive gestures.
 // Add bounded momentum rather than replacing positions or orientations.
 function energize(C,sim,items,random,force=2.6,direction=null){
  const power=launchScale(force);
  const a=random()*TAU,d=direction&&[direction.x,direction.z,direction.lift].every(Number.isFinite)?direction:{x:Math.cos(a),z:Math.sin(a),lift:.35};
  const len=Math.hypot(d.x,d.z),h=Math.min(1,len),dx=len>1e-6?d.x/len:0,dz=len>1e-6?d.z/len:0;
  for(let i=0;i<sim.bodies.length;i++){
   const b=sim.bodies[i],coin=items[i].sides===2,ball=items[i].sides===0;
   const lateral=(4.5+random()*3)*power*LAUNCH_GAIN*h*(ball?.7:coin?.65:1);
   const lift=((coin?4.6:1.9)+Math.min(1,Math.abs(d.lift))*2)*power*(coin?1.15:1.45);
   b.wakeUp();
   b.velocity.x+=dx*lateral*.72;b.velocity.z+=dz*lateral*.72;
   // Do not repeatedly boost an airborne body upwards: it would leave
   // the visible tray during a prolonged shake. Horizontal momentum and
   // spin still respond in mid-air.
   if(b.position.y<=height(items[i].sides,readBody(b).q)+.35){
    const ceilingSpeed=Math.sqrt(48*Math.max(0,3.35-b.position.y));
    if(ceilingSpeed>0)b.velocity.y=Math.max(b.velocity.y,Math.min(lift*.8,ceilingSpeed));
   }
   const spin=(coin?16:12)*power*SPIN_GAIN,flip=h>.1?Math.atan2(-dx,dz):random()*TAU;
   b.angularVelocity.x+=Math.cos(flip)*spin*.65;b.angularVelocity.z+=Math.sin(flip)*spin*.65;
   b.angularVelocity.y+=(random()-.5)*5*power;
   const speed=Math.hypot(b.velocity.x,b.velocity.z);
   if(speed>30){b.velocity.x*=30/speed;b.velocity.z*=30/speed;}
   b.velocity.y=Math.min(10,b.velocity.y);
   const omega=b.angularVelocity.length();if(omega>55)b.angularVelocity.scale(55/omega,b.angularVelocity);
  }
  sim.elapsed=0;sim.stable=0;sim.quiet=sim.bodies.map(()=>0);sim.nudges=sim.bodies.map(()=>0);
 }
 const noiseGlyphs="01#%*+<>:;!?/=-";
 function scrambleText(text,locked,random=Math.random){
  const n=Math.max(0,Math.min(text.length,locked));
  return [...text].map((c,i)=>c===" "||i<n?c:noiseGlyphs[Math.min(noiseGlyphs.length-1,Math.floor(random()*noiseGlyphs.length))]).join("");
 }
 function isResting(b,sides){
  if(sides===0)return b.velocity.lengthSquared()<.04&&b.angularVelocity.lengthSquared()<.12&&b.position.y<ballRadius+.08;
  return b.velocity.lengthSquared()<.04&&b.angularVelocity.lengthSquared()<.12&&result(sides,readBody(b).q)!==null&&(sides!==2||b.position.y<.16);
 }
 function nudge(C,body,width,depth,random){
  const angle=random()*TAU,inwardX=-body.position.x/(width/2),inwardZ=-body.position.z/(depth/2);
  body.wakeUp();
  body.applyImpulse(new C.Vec3(inwardX*5+Math.cos(angle)*1.1,3.8,inwardZ*5+Math.sin(angle)*1.1),new C.Vec3(Math.cos(angle)*.55,0,Math.sin(angle)*.55));
 }
 // Symmetric settling potential: both cap orientations are equally low.
 // Apply a torque only to a slow coin supported by the floor. No pose
 // assignment, predetermined outcome or extra throw.
 function settleCoin(C,b,width,depth,random){
  if(b.velocity.lengthSquared()>2.25||b.angularVelocity.lengthSquared()>9)return false;
  const q=readBody(b).q;
  if(b.position.y>height(2,q)+.08)return false;
  const n=rotate(q,[0,1,0]),vertical=n[1];
  if(Math.abs(vertical)>.9997&&b.position.y<.16)return false;
  const sign=Math.abs(vertical)>1e-5?Math.sign(vertical):random()<.5?-1:1;
  const axis=cross(n,[0,sign,0]);
  const torque=14+14*(1-Math.abs(vertical));
  b.torque.vadd(new C.Vec3(...mul(axis,torque)),b.torque);
  // A leaning coin may be wedged against a wall. A bounded inward force
  // releases the contact while gravity and torque finish the landing.
  const margin=1.65;
  const inward=(p,half)=>Math.abs(p)>half-margin?-Math.sign(p)*Math.min(1,(Math.abs(p)-(half-margin))/.12):0;
  b.force.x+=inward(b.position.x,width/2)*75;
  b.force.z+=inward(b.position.z,depth/2)*75;
  return true;
 }
 // Single world per throw. Advance exactly one fixed timestep and detect
 // quiet, non-flat bodies individually. Only those bodies get a small
 // physical nudge; settled dice are not reset, and contacts still apply.
 function advance(C,simulation,items,random,dt=1/120){
  for(let i=0;i<simulation.bodies.length;i++)if(items[i].sides===2)settleCoin(C,simulation.bodies[i],simulation.width,simulation.depth,random);
  simulation.world.step(dt);simulation.elapsed=(simulation.elapsed||0)+dt;
  const bodies=simulation.bodies;
  if(!simulation.quiet)simulation.quiet=bodies.map(()=>0);
  if(!simulation.nudges)simulation.nudges=bodies.map(()=>0);
  let all=true;
  for(let i=0;i<bodies.length;i++){
   const b=bodies[i],sides=items[i].sides,flat=isResting(b,sides);
   all=all&&flat;
   const quiet=b.velocity.lengthSquared()<.04&&b.angularVelocity.lengthSquared()<.12;
   simulation.quiet[i]=!flat&&quiet?simulation.quiet[i]+dt:0;
   if(sides!==0&&simulation.quiet[i]>.7&&simulation.nudges[i]<6&&simulation.elapsed<16){
    if(sides===2){
     const x=-b.position.x/(simulation.width/2),z=-b.position.z/(simulation.depth/2);
     b.applyImpulse(new C.Vec3(x*6,2.4,z*6));
    }else nudge(C,b,simulation.width,simulation.depth,random);
    simulation.quiet[i]=0;simulation.nudges[i]++;all=false;
   }
  }
  simulation.stable=all?(simulation.stable||0)+dt:0;
  if(simulation.elapsed>1&&simulation.stable>=.40)return "settled";
  return simulation.elapsed>=18?"unsettled":"moving";
 }
 function readBody(body){const q=body.quaternion;return {x:body.position.x,y:body.position.y,z:body.position.z,q:[q.w,q.x,q.y,q.z]};}
 return {overheadCamera,wheelNormalize,spinnerDegrees,spinnerTarget,bottleFloor,bottleImpulse,bottleStep,bottleFriction,bottleMaxSpeed,types,meshes,ballRadius,ballLines,ballWindow,ballSurface,windowWidth,ballTextLayout,ballPixel,ballAnswers,ballAnswer,scrambleText,energize,add,sub,mul,dot,cross,unit,qmul,axis,rotate,slerp,settled,uniform,layout,height,playfieldView,coinFlight,result,createWorld,readBody,isResting,launchScale,nudge,settleCoin,advance};
});
