"use strict";
// Metric marker pose and variable-projection single-dipole fit.
// Coordinates: cm, marker centre, x right/y down/z into the surface.
// B in microtesla. Moment uses a common scaled unit; only direction is shown.
const Dipole=(()=>{
 const finite=Number.isFinite,dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]),scale=(a,k)=>a.map(v=>v*k),norm=a=>Math.hypot(...a),unit=a=>scale(a,1/norm(a)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const pattern=Array.from({length:7},(_,y)=>Array.from({length:7},(_,x)=>x===0||y===0||x===6||y===6||x===2&&y===2||x===4&&y===3||x===3&&y===4?1:0));
 // The last two interior cells are deliberately asymmetric under rotation.
 pattern[4][3]=0;pattern[4][4]=1;
 function solve(a,b){
  const n=b.length,m=a.map((r,i)=>[...r,b[i]]);
  for(let j=0;j<n;j++){
   let k=j;for(let i=j+1;i<n;i++)if(Math.abs(m[i][j])>Math.abs(m[k][j]))k=i;
   [m[k],m[j]]=[m[j],m[k]];const q=m[j][j];if(!finite(q)||Math.abs(q)<1e-14)return null;
   for(let h=j;h<=n;h++)m[j][h]/=q;
   for(let i=0;i<n;i++)if(i!==j){const v=m[i][j];for(let h=j;h<=n;h++)m[i][h]-=v*m[j][h];}
  }
  return m.map(r=>r[n]);
 }
 function homography(corners){
  const a=[],b=[];
  for(const [i,[x,y]] of [[0,0],[1,0],[1,1],[0,1]].entries()){
   const [u,v]=corners[i];a.push([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]);b.push(u,v);
  }
  return solve(a,b);
 }
 function project(h,x,y){const w=h[6]*x+h[7]*y+1;return [(h[0]*x+h[1]*y+h[2])/w,(h[3]*x+h[4]*y+h[5])/w];}
 function markerSVG(mm=100){
  const cells=pattern.flatMap((r,y)=>r.map((v,x)=>v?'<rect x="'+(x+1)+'" y="'+(y+1)+'" width="1" height="1"/>':"")).join("");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+mm*9/7+'mm" height="'+mm*9/7+'mm" viewBox="0 0 9 9"><rect width="9" height="9" fill="white"/><g fill="black">'+cells+'</g></svg>';
 }
 function detect(gray,w,h){
  if(gray.length!==w*h||w<80||h<80)return null;
  const hist=new Array(256).fill(0);let total=0;for(const p of gray){hist[p]++;total+=p;}
  let cnt=0,sum=0,best=0,threshold=0;
  for(let i=0;i<256;i++){cnt+=hist[i];sum+=i*hist[i];if(!cnt||cnt===gray.length)continue;const d=sum/cnt-(total-sum)/(gray.length-cnt),v=cnt*(gray.length-cnt)*d*d;if(v>best){best=v;threshold=i;}}
  if(!best||threshold>230)return null;
  const seen=new Uint8Array(gray.length),queue=new Int32Array(gray.length),candidates=[];
  for(let i=w+1;i<gray.length-w-1;i++){
   if(seen[i]||gray[i]>threshold)continue;
   seen[i]=1;queue[0]=i;let tail=1,head=0,edge=false;
   const corners=[null,null,null,null],scores=[Infinity,-Infinity,-Infinity,Infinity];
   while(head<tail){
    const j=queue[head++],x=j%w,y=Math.floor(j/w),v=[x+y,x-y,x+y,x-y];
    if(x<=1||y<=1||x>=w-2||y>=h-2)edge=true;
    for(let k=0;k<4;k++)if((k===0||k===3?v[k]<scores[k]:v[k]>scores[k])){scores[k]=v[k];corners[k]=[x,y];}
    for(const k of [x>0?j-1:-1,x<w-1?j+1:-1,j-w,j+w])if(k>=0&&k<gray.length&&!seen[k]&&gray[k]<=threshold){seen[k]=1;queue[tail++]=k;}
   }
   if(edge||tail<200||tail>gray.length*.6||corners.some(v=>!v))continue;
   const sides=corners.map((p,j)=>norm(sub(p,corners[(j+1)%4])));
   if(Math.min(...sides)<35||Math.max(...sides)/Math.min(...sides)>2.0)continue;
   const area=Math.abs(corners.reduce((s,p,j)=>s+p[0]*corners[(j+1)%4][1]-p[1]*corners[(j+1)%4][0],0))/2;
   if(area<1200||tail/area<.34||tail/area>.85)continue;
   candidates.push({corners,area});
  }
  candidates.sort((a,b)=>b.area-a.area);
  for(const item of candidates.slice(0,8)){
   for(let r=0;r<4;r++){
    const corners=item.corners.slice(r).concat(item.corners.slice(0,r)),H=homography(corners);if(!H)continue;
    let wrong=0,black=0,white=0,nb=0,nw=0;
    for(let y=0;y<7;y++)for(let x=0;x<7;x++){
     const [u,v]=project(H,(x+.5)/7,(y+.5)/7),px=Math.round(u),py=Math.round(v);
     if(px<1||px>=w-1||py<1||py>=h-1){wrong+=49;continue;}
     let val=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)val+=gray[(py+dy)*w+px+dx]/9;
     if(pattern[y][x]){black+=val;nb++;}else{white+=val;nw++;}
     if((val<=threshold)!==!!pattern[y][x])wrong++;
    }
    if(wrong===0&&white/nw-black/nb>55)return corners;
   }
  }
  return null;
 }
 function pose(corners,K,cm,distortion){
  if(!corners||!K||K.length!==5||!K.every(finite)||K[0]<=0||K[1]<=0||!finite(cm)||cm<=0)return null;
  const [fx,fy,cx,cy,skew]=K;
  if(distortion&&(!Array.isArray(distortion)||distortion.length!==5||!distortion.every(finite)))return null;
  const normPoints=corners.map(([u,v])=>{
   const yd=(v-cy)/fy,xd=(u-cx-skew*yd)/fx;
   if(!distortion)return [xd,yd];
   const [k1,k2,k3,p1,p2]=distortion;let x=xd,y=yd;
   for(let i=0;i<12;i++){
    const r=x*x+y*y,f=1+r*(k1+r*(k2+r*k3));
    if(!finite(f)||f<.25)return [NaN,NaN];
    x=(xd-2*p1*x*y-p2*(r+2*x*x))/f;
    y=(yd-2*p2*x*y-p1*(r+2*y*y))/f;
   }
   return [x,y];
  });
  if(!normPoints.flat().every(finite))return null;
  const corrected=normPoints.map(([x,y])=>[fx*x+skew*y+cx,fy*y+cy]);
  const h=homography(normPoints);if(!h)return null;
  const a=[h[0],h[3],h[6]],b=[h[1],h[4],h[7]],s=(norm(a)+norm(b))/2;
  if(s<1e-6||Math.abs(norm(a)-norm(b))/s>.13||Math.abs(dot(unit(a),unit(b)))>.12)return null;
  const x=unit(a),y=unit(sub(b,scale(x,dot(x,b)))),z=cross(x,y);
  const t=scale([h[2],h[5],1],cm/s),center=t.map((v,i)=>v+cm*(x[i]+y[i])/2);
  const position=[-dot(x,center),-dot(y,center),-dot(z,center)];
  if(position[2]>-4||position[2]<-100||z[2]<.75)return null;
  // Actual four-corner reprojection residual after orthogonalization.
  let err=0;
  for(const [i,[u,v]] of [[0,0],[1,0],[1,1],[0,1]].entries()){
   const p=t.map((k,j)=>k+cm*(u*x[j]+v*y[j]));if(p[2]<=0)return null;
   err+=Math.hypot(fx*p[0]/p[2]+skew*p[1]/p[2]+cx-corrected[i][0],fy*p[1]/p[2]+cy-corrected[i][1]);
  }
  return err/4<=2.5?{position,axes:[x,y,z],error:err/4}:null;
 }
 function rotate(q,v){const a=q.slice(0,3),b=scale(cross(a,v),2),c=cross(a,b);return v.map((x,i)=>x+q[3]*b[i]+c[i]);}
 function field(p,source,m){const r=sub(p,source),d=norm(r);if(d<1)return null;return r.map((v,j)=>(3*v*dot(r,m)/(d*d)-m[j])/(d*d*d));}
 function tensor(p,s){const r=sub(p,s),d=norm(r);if(d<2)return null;return r.map((x,j)=>r.map((y,k)=>(3*x*y/(d*d)-(j===k?1:0))/(d*d*d)));}
 function fitAt(obs,s){
  const n=obs.length,D=[],mean=[0,0,0],avg=Array.from({length:3},()=>[0,0,0]);
  for(const o of obs){const d=tensor(o.p,s);if(!d)return null;D.push(d);for(let j=0;j<3;j++){mean[j]+=o.b[j]/n;for(let k=0;k<3;k++)avg[j][k]+=d[j][k]/n;}}
  const A=Array.from({length:3},()=>[0,0,0]),v=[0,0,0];
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){const row=sub(D[i][j],avg[j]),b=obs[i].b[j]-mean[j];for(let k=0;k<3;k++){v[k]+=row[k]*b;for(let l=0;l<3;l++)A[k][l]+=row[k]*row[l];}}
  // Scale normal equations to avoid absolute pivot sensitivity at depth.
  const mag=Math.max(...A.flat().map(Math.abs));if(mag<=0)return null;
  const m=solve(A.map(r=>scale(r,1/mag)),scale(v,1/mag));if(!m||!m.every(finite))return null;
  const bg=mean.map((v,j)=>v-dot(avg[j],m));let error=0;
  for(let i=0;i<n;i++)for(let j=0;j<3;j++)error+=(obs[i].b[j]-bg[j]-dot(D[i][j],m))**2;
  return {source:s.slice(),moment:m,background:bg,rms:Math.sqrt(error/(3*n))};
 }
 function fit(observations){
  const obs=observations.filter(o=>o.p?.length===3&&o.b?.length===3&&o.p.every(finite)&&o.b.every(finite)).slice(0,120);
  if(obs.length<24)return {reason:"Collect more positions"};
  const lo=[0,1,2].map(k=>Math.min(...obs.map(o=>o.p[k]))),hi=[0,1,2].map(k=>Math.max(...obs.map(o=>o.p[k])));
  if(hi[0]-lo[0]<7||hi[1]-lo[1]<7||hi[2]-lo[2]<3)return {reason:"Scan wider and at two heights"};
  // Reject scans made along a single line even if that line spans X/Y/Z.
  const centre=[0,1,2].map(k=>obs.reduce((s,o)=>s+o.p[k]/obs.length,0));
  const cov=Array.from({length:3},()=>[0,0,0]);for(const o of obs){const p=sub(o.p,centre);for(let i=0;i<3;i++)for(let j=0;j<3;j++)cov[i][j]+=p[i]*p[j]/obs.length;}
  const det=dot(cov[0],cross(cov[1],cov[2]));if(det<2)return {reason:"Scan wider and at two heights"};
  const mean=[0,1,2].map(k=>obs.reduce((s,o)=>s+o.b[k]/obs.length,0)),signal=Math.sqrt(obs.reduce((s,o)=>s+dot(sub(o.b,mean),sub(o.b,mean)),0)/(3*obs.length));
  if(signal<1.0)return {reason:"Magnetic variation too small"};
  const train=obs.filter((_,i)=>i%5!==0),test=obs.filter((_,i)=>i%5===0);
  const min=[lo[0]-5,lo[1]-5,-3],max=[hi[0]+5,hi[1]+5,35],seeds=[];
  const valid=s=>s.every((v,k)=>v>=min[k]&&v<=max[k]);
  for(let x=0;x<=6;x++)for(let y=0;y<=6;y++)for(let z=0;z<=6;z++){
   const s=[min[0]+(max[0]-min[0])*x/6,min[1]+(max[1]-min[1])*y/6,min[2]+(max[2]-min[2])*z/6],r=fitAt(train,s);if(r)seeds.push(r);
  }
  seeds.sort((a,b)=>a.rms-b.rms);
  const peaks=[];
  for(const seed of seeds.slice(0,8)){
   let r=seed;
   for(let step=3;step>=.09375;step/=2){
    for(let j=0;j<24;j++){
     let best=r;
     for(let k=0;k<3;k++)for(const d of [-step,step]){const s=r.source.slice();s[k]+=d;if(!valid(s))continue;const f=fitAt(train,s);if(f&&f.rms<best.rms)best=f;}
     if(best===r)break;r=best;
    }
   }
   peaks.push(r);
  }
  peaks.sort((a,b)=>a.rms-b.rms);const r=peaks[0];if(!r)return {reason:"No stable magnetic source"};
  const held=Math.sqrt(test.reduce((sum,o)=>{const f=field(o.p,r.source,r.moment);if(!f)return Infinity;const e=o.b.map((v,j)=>v-r.background[j]-f[j]);return sum+dot(e,e);},0)/(3*test.length));
  const alternative=peaks.find(v=>norm(sub(v.source,r.source))>4&&v.rms<r.rms+Math.max(.35,r.rms*.35));
  // Local identifiability probe: refit moment/background at +/- 3 cm.
  const neighbors=[];for(let k=0;k<3;k++)for(const d of [-3,3]){const s=r.source.slice();s[k]+=d;if(valid(s)){const f=fitAt(train,s);if(f)neighbors.push(f.rms);}}
  const weak=neighbors.some(v=>v<r.rms+Math.max(.3,r.rms*.3)),edge=r.source.some((v,i)=>Math.min(v-min[i],max[i]-v)<.3);
  if(held>Math.max(1.5,signal*.22)||r.rms>Math.max(1,signal*.16)||alternative||weak||edge)return {reason:"Source not resolved",rms:r.rms,validation:held};
  const full=fitAt(obs,r.source);if(!full||norm(full.moment)<1e-8)return {reason:"No stable magnetic source"};
  return {...full,validation:held,quality:held<signal*.10&&held<1.5?"Strong fit":"Moderate fit",orientation:unit(full.moment),count:obs.length};
 }
 return {pattern,markerSVG,homography,project,detect,pose,rotate,fit,fitAt,field};
})();
if(typeof module!=="undefined")module.exports=Dipole;
