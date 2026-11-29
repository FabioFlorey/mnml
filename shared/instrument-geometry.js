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
 return {node,line,path,group,ring,rectangle,camera,gravity,clamp,dot,vialSlope,vialOffset};
})();
if(typeof module!=="undefined")module.exports=InstrumentGeometry;
