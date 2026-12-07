"use strict";
// Screen coordinates: +X right, +Y toward the top, +Z toward viewer.
const InstrumentGeometry=(()=>{
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const node=(tag,a={},text)=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(a))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;};
 const front="instrument-case",rear="instrument-rear",minor="instrument-line";
 const fmt=v=>Math.abs(v)<1e-8?0:+v.toFixed(5);
 function camera(g=null){
  const valid=Array.isArray(g)&&g.length>=3&&g.every(Number.isFinite)&&Math.hypot(...g)>1e-6;
  const len=valid?Math.hypot(...g):1,x=valid?g[0]/len:0,y=valid?g[1]/len:.5723635;
  const mag=Math.hypot(x,y),u=mag>1e-5?[x/mag,y/mag]:[0,0],s=mag<.008?0:Math.min(.78,mag),c=Math.sqrt(1-s*s),a=1-c;
  const right=[1-a*u[0]**2,-a*u[0]*u[1],s*u[0]],up=[-a*u[0]*u[1],1-a*u[1]**2,s*u[1]],eye=[-s*u[0],-s*u[1],c];
  const project=(v,cx=0,cy=0,scale=1)=>[cx+scale*dot(v,right),cy-scale*dot(v,up)];
  return {right,up,eye,project,matrix:[right[0],-up[0],-right[1],up[1]].map(fmt),flat:s===0,face:valid&&g[2]<0?"down":"up"};
 }
 function line(a,b,cls=front){return node("line",{x1:fmt(a[0]),y1:fmt(a[1]),x2:fmt(b[0]),y2:fmt(b[1]),class:cls});}
 function path(points,cls=front,closed=false){return node("path",{d:points.map((p,i)=>(i?"L":"M")+fmt(p[0])+" "+fmt(p[1])).join(" ")+(closed?" Z":""),class:cls});}
 function group(cam,cx,cy,z=0){const p=cam.project([0,0,z],cx,cy);return node("g",{transform:"matrix("+[...cam.matrix,...p.map(fmt)].join(" ")+")"});}
 function ring(cam,cx,cy,r,depth=16,inner=r-7,ticks=36){
  const nodes=[],p=(a,z)=>cam.project([r*Math.sin(a),r*Math.cos(a),z],cx,cy),segments=96;
  for(const visible of [false,true]){
   let d="";
   for(let i=0;i<segments;i++){
    const a=2*Math.PI*i/segments,b=2*Math.PI*(i+1)/segments,mid=(a+b)/2;
    if((dot([Math.sin(mid),Math.cos(mid),0],cam.eye)>0)!==visible)continue;
    const A=p(a,-depth),B=p(b,-depth);d+="M"+A.map(fmt).join(" ")+"L"+B.map(fmt).join(" ");
   }
   const rim=node("path",{d,class:visible?front:rear});if(cam.flat)rim.setAttribute("visibility","hidden");nodes.push(rim);
   for(let i=0;i<24;i++){
    const a=2*Math.PI*i/24;if((dot([Math.sin(a),Math.cos(a),0],cam.eye)>0)!==visible)continue;
    const rib=line(p(a,-depth),p(a,0),visible?front:rear);if(cam.flat)rib.setAttribute("visibility","hidden");nodes.push(rib);
   }
  }
  const face=group(cam,cx,cy);
  face.append(node("circle",{cx:0,cy:0,r,class:front}),node("circle",{cx:0,cy:0,r:inner,class:minor}));
  for(let i=0;i<ticks;i++){const a=i*2*Math.PI/ticks,lo=inner-(i%3===0?8:4);face.append(line([lo*Math.sin(a),-lo*Math.cos(a)],[inner*Math.sin(a),-inner*Math.cos(a)],minor));}
  nodes.push(face);return nodes;
 }
 function rectangle(cam,cx,cy,w,h,depth=12){
  const pts=[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]],p=(v,z)=>cam.project([...v,z],cx,cy),nodes=[];
  for(const visible of [false,true])for(let i=0;i<4;i++){
   const a=pts[i],b=pts[(i+1)%4],n=[a[0]+b[0],a[1]+b[1],0];if((dot(n,cam.eye)>0)!==visible)continue;
   const cls=visible?front:rear,edge=line(p(a,-depth),p(b,-depth),cls),rib=line(p(a,-depth),p(a,0),cls);
   if(cam.flat){edge.setAttribute("visibility","hidden");rib.setAttribute("visibility","hidden");}nodes.push(edge,rib);
  }
  const face=group(cam,cx,cy);face.append(node("rect",{x:-w/2,y:-h/2,width:w,height:h,rx:Math.min(12,h/6),class:front}));nodes.push(face);return nodes;
 }
 // Shared horizontal accuracy instrument: the ring is a real case;
 // only the measured uncertainty circle is accented. No fabricated fix.
 function accuracyScale(accuracy,previous=25){
  // Expand only, so better accuracy is never depicted as a larger
  // circle just because a dynamic axis contracted.
  if(!Number.isFinite(accuracy)||accuracy<=previous)return previous;
  const decade=10**Math.floor(Math.log10(accuracy));
  return Math.max(previous,([1,2,5,10].find(n=>n*decade>=accuracy)||10)*decade);
 }
 function accuracyRing(cam,cx,cy,r,accuracy,label,limit=25){
  const valid=Number.isFinite(accuracy)&&accuracy>0;
  const scale=accuracyScale(accuracy,limit);
  const nodes=ring(cam,cx,cy,r,Math.min(11,r*.12),r*.92,0),face=nodes.at(-1),rad=r*.77;
  for(const q of [.25,.5,.75,1])face.append(node("circle",{cx:0,cy:0,r:rad*q,class:minor}));
  face.append(line([-rad,0],[rad,0],minor),line([0,-rad],[0,rad],minor));
  if(valid)face.append(node("circle",{cx:0,cy:0,r:rad*accuracy/scale,class:"instrument-accent"}),node("circle",{cx:0,cy:0,r:2,class:"instrument-accent"}));
  face.append(node("text",{x:0,y:r*.87,"text-anchor":"middle",class:"instrument-text"},label(scale)));
  return nodes;
 }
 // The uncertainty is a horizontal radius, not a physical tilted disk.
 function accuracyField(cx,cy,r,accuracy,label,limit=10){
  const valid=Number.isFinite(accuracy)&&accuracy>0,scale=accuracyScale(accuracy,limit);
  const face=node("g",{transform:"translate("+cx+" "+cy+")"}),rad=r;
  for(const q of [.25,.5,.75,1])face.append(node("circle",{cx:0,cy:0,r:rad*q,class:q===1?front:minor}));
  for(const a of [0,Math.PI/2,Math.PI,3*Math.PI/2])face.append(line([rad*Math.sin(a),rad*Math.cos(a)],[(rad+5)*Math.sin(a),(rad+5)*Math.cos(a)],front));
  face.append(line([-rad,0],[rad,0],minor),line([0,-rad],[0,rad],minor));
  if(valid)face.append(node("circle",{cx:0,cy:0,r:rad*accuracy/scale,class:"instrument-accent precision-radius"}),node("circle",{cx:0,cy:0,r:2.5,class:"instrument-accent precision-center"}));
  face.append(node("text",{x:0,y:rad+18,"text-anchor":"middle",class:"instrument-text"},label(scale)));
  return [face];
 }
 // Fixed orthographic elevation diagram. The horizontal planes are
 // symbolic surfaces; only their signed vertical separation is scaled.
 function elevationLayout(value,previous=5){
  const valid=Number.isFinite(value),magnitude=valid?Math.abs(value):0;
  let range=previous;
  if(magnitude>range){
   const decade=10**Math.floor(Math.log10(magnitude));
   range=Math.max(range,([1,2,5,10].find(n=>n*decade>=magnitude)||10)*decade);
  }
  const center=140,span=94,scale=span/range,y=v=>center-v*scale;
  const plane=v=>[[40,y(v)],[139,y(v)-31],[238,y(v)],[139,y(v)+31]];
  return {range,scale,y,reference:plane(0),current:valid?plane(value):null};
 }
 function stationaryFix(d,maxAccuracy=10){
  const p=d?.precision;
  if(!p||d.state==="Stale fix"||!Number.isFinite(d.ageMs)||d.ageMs<0||d.ageMs>3000)return null;
  if(!Number.isFinite(p.latitude)||Math.abs(p.latitude)>90||!Number.isFinite(p.longitude)||Math.abs(p.longitude)>180||!Number.isFinite(p.accuracy)||p.accuracy<=0||p.accuracy>maxAccuracy||!Number.isInteger(p.samples)||p.samples<12||!Number.isFinite(p.seconds)||p.seconds<15||p.seconds>60)return null;
  return {...d,...p};
 }
 function gravity(list,rotation=0){
  if(!Array.isArray(list))return null;
  const get=k=>list.find(s=>s.type==="android.sensor."+k&&s.state==="Reading"&&Number.isFinite(s.ageMs)&&s.ageMs<5000&&s.values?.length>=3&&s.values.slice(0,3).every(Number.isFinite));
  let g=get("gravity")?.values.slice(0,3);
  if(!g){
   const q=get("rotation_vector")||get("geomagnetic_rotation_vector")||get("game_rotation_vector");
   if(q){let [x,y,z,w]=q.values;w=Number.isFinite(w)?w:Math.sqrt(Math.max(0,1-x*x-y*y-z*z));const l=Math.hypot(x,y,z,w);if(l>1e-6){x/=l;y/=l;z/=l;w/=l;g=[2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)];}}
  }
  if(!g){const a=get("accelerometer")?.values.slice(0,3);if(a&&Math.abs(Math.hypot(...a)-9.80665)<1.5)g=a;}
  if(!g||Math.hypot(...g)<1e-6)return null;
  const [x,y,z]=g;return [[x,y,z],[y,-x,z],[-x,-y,z],[-y,x,z]][rotation]||g;
 }
 // Signed slope of a physical vial in the screen plane. Angles are
 // measured counter-clockwise from screen-right, positive toward screen-top.
 function vialSlope(x,y,angle){
  return Math.asin(clamp(x*Math.cos(angle)+y*Math.sin(angle),-1,1))*180/Math.PI;
 }
 function vialOffset(slope,travel,range=10){return clamp(slope/range,-1,1)*travel;}
 // Only expand when needed; never clip an actual differential slope.
 function compareRange(delta){
  const n=Math.abs(delta);
  return [5,15,30,60,90,180].find(limit=>n<=limit)||180;
 }
 function angularArc(v){
  if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))return null;
  const speed=Math.hypot(...v)*180/Math.PI;
  if(speed<1e-6)return {speed:0,limit:360,axis:null,points:[]};
  const axis=v.map(x=>x/Math.hypot(...v));
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const seed=Math.abs(axis[2])<.9?[0,0,1]:[0,1,0];
  const u=cross(seed,axis);const n=Math.hypot(...u);for(let i=0;i<3;i++)u[i]/=n;
  const w=cross(axis,u),limit=Math.max(360,Math.ceil(speed/360)*360),sweep=2*Math.PI*speed/limit;
  const start=-Math.PI/2,at=a=>u.map((x,i)=>x*Math.cos(a)+w[i]*Math.sin(a));
  const count=Math.max(2,Math.ceil(sweep*24/Math.PI));
  const points=Array.from({length:count+1},(_,i)=>at(start+sweep*i/count));
  return {speed,limit,axis,points};
 }
 function vibrationScale(samples,peak){
  let maximum=Number.isFinite(peak)?Math.max(0,peak):0;
  for(const p of samples)if(Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))maximum=Math.max(maximum,...p.map(Math.abs));
  maximum=Math.max(.5,maximum);
  const power=10**Math.floor(Math.log10(maximum)),n=maximum/power;
  return power*(n<=1?1:n<=2?2:n<=5?5:10);
 }
 // Orthonormal camera in world coordinates with +Z up, for objects
 // whose pose is measured relative to gravity/world rather than the phone.
 function worldCamera(direction=[-.45,-.75,.52]){
  const unit=v=>{const n=Math.hypot(...v);return v.map(x=>x/n);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const eye=unit(direction),right=unit(cross([0,0,1],eye)),up=cross(eye,right);
  return {eye,right,up,project:(v,cx=0,cy=0,scale=1)=>[cx+scale*dot(v,right),cy-scale*dot(v,up)]};
 }
 function fieldScale(v,minimum=100){
  const n=Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)?Math.hypot(...v):0;
  const max=Math.max(minimum,n),power=10**Math.floor(Math.log10(max)),ratio=max/power;
  return power*(ratio<=1?1:ratio<=2?2:ratio<=5?5:10);
 }
 // Unit quaternion in Android's device-to-world convention (x,y,z,w).
 function rotate(q,v){
  const [x,y,z,w]=q,[a,b,c]=v,t=[2*(y*c-z*b),2*(z*a-x*c),2*(x*b-y*a)];
  return [a+w*t[0]+y*t[2]-z*t[1],b+w*t[1]+z*t[0]-x*t[2],c+w*t[2]+x*t[1]-y*t[0]];
 }
 function multiplyQuaternion(a,b){
  const [x,y,z,w]=a,[u,v,t,s]=b;
  const r=[w*u+x*s+y*t-z*v,w*v-x*t+y*s+z*u,w*t+x*v-y*u+z*s,w*s-x*u-y*v-z*t],n=Math.hypot(...r);
  return n>1e-8?r.map(x=>x/n):null;
 }
 // Both frames have +Z up. Align yaw once, using the device axis whose
 // horizontal projection is largest; never follow later magnetic yaw.
 function magneticYawAnchor(absolute,game){
  const basis=[[1,0,0],[0,1,0],[0,0,1]].map(v=>[rotate(absolute,v),rotate(game,v)]);
  const score=([a,g])=>Math.min(Math.hypot(a[0],a[1]),Math.hypot(g[0],g[1]));
  basis.sort((a,b)=>score(b)-score(a));const [a,g]=basis[0];
  if(score(basis[0])<.25)return null;
  const yaw=Math.atan2(a[1],a[0])-Math.atan2(g[1],g[0]);
  return [0,0,Math.sin(yaw/2),Math.cos(yaw/2)];
 }
 // Heading-following, gravity-level camera. Only yaw is removed from
 // the entire scene. The phone retains its actual pitch and roll.
 function handheldFrame(q,rotation=0,previous=null){
  const right=rotate(q,[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]][rotation]||[1,0,0]);
  const top=rotate(q,[[0,1,0],[-1,0,0],[0,-1,0],[1,0,0]][rotation]||[0,1,0]);
  let heading=Math.hypot(right[0],right[1])>=.18?Math.atan2(right[1],right[0]):Number.isFinite(previous)?previous:Math.atan2(top[1],top[0])-Math.PI/2;
  const yaw=[0,0,-Math.sin(heading/2),Math.cos(heading/2)];
  return {heading,yaw,phone:multiplyQuaternion(yaw,q)};
 }
 // Read the magnetometer in the plane of the actual display. Azimuth
 // encodes direction, radius encodes the complete |B|, and signed depth
 // distinguishes through-screen from behind-screen. At the axial pole
 // the azimuth is undefined: use a sized circle with a dot or cross.
 function fieldDisplay(v,limit,radius){
  if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite)||!(limit>0)||!(radius>0))return null;
  const magnitude=Math.hypot(...v);if(magnitude<1e-8)return null;
  const planar=Math.hypot(v[0],v[1]),length=radius*Math.min(1,magnitude/limit);
  const axial=planar/magnitude<.01;
  return {magnitude,length,axial,offset:axial?[0,0]:[length*v[0]/planar,-length*v[1]/planar],behind:v[2]<0,inclination:Math.atan2(v[2],planar)*180/Math.PI};
 }
 // Equal metric scale in a fixed device-coordinate frame. The camera is
 // orthographic; no orientation or magnitude is inferred from screen tilt.
 function vectorFrame(v,previous=1,minimum=1){
  const valid=Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  const magnitude=valid?Math.hypot(...v):null;
  const scale=fieldScale(valid?v:null,Math.max(minimum,previous));
  const view=camera([-.40,.40,Math.sqrt(.68)]);
  return {valid,magnitude,scale,camera:view,point:valid?v.map(x=>x/scale):null};
 }
 // Convert sensor coordinates through the stream aspect crop, buffer crop,
 // and the same clockwise rotation used for the thumbnail.
 function faceImageTransform(frame,image){
  const valid=a=>Array.isArray(a)&&a.length===4&&a.every(Number.isFinite)&&a[2]>a[0]&&a[3]>a[1];
  if(!valid(frame)||!image||!valid(image.crop))return null;
  const {bufferWidth:bw,bufferHeight:bh,crop,rotation,width,height}=image;
  if(![bw,bh,width,height].every(x=>Number.isFinite(x)&&x>0)||![0,90,180,270].includes(rotation)||crop[0]<0||crop[1]<0||crop[2]>bw||crop[3]>bh)return null;
  let [l,t,r,b]=frame;const aspect=bw/bh,sw=r-l,sh=b-t;
  if(sw/sh>aspect){const d=(sw-sh*aspect)/2;l+=d;r-=d;}else{const d=(sh-sw/aspect)/2;t+=d;b-=d;}
  return {width,height,point:(x,y)=>{
   const u=((x-l)/(r-l)*bw-crop[0])/(crop[2]-crop[0]);
   const v=((y-t)/(b-t)*bh-crop[1])/(crop[3]-crop[1]);
   const q=rotation===90?[1-v,u]:rotation===180?[1-u,1-v]:rotation===270?[v,1-u]:[u,v];
   return [q[0]*width,q[1]*height];
  }};
 }
 return {faceImageTransform,vectorFrame,node,line,path,group,ring,rectangle,accuracyScale,accuracyRing,accuracyField,elevationLayout,stationaryFix,camera,worldCamera,gravity,clamp,dot,vialSlope,vialOffset,compareRange,angularArc,vibrationScale,fieldScale,rotate,multiplyQuaternion,magneticYawAnchor,handheldFrame,fieldDisplay};
})();
if(typeof module!=="undefined")module.exports=InstrumentGeometry;
