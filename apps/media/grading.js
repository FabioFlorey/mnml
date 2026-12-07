"use strict";
const MediaGrading=(()=>{
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const get=(values,key)=>Number(values[key]||0);
 const curve=(points,x)=>{
  if(!points)return x;
  const t=clamp(x/255,0,1)*(points.length-1),i=Math.min(points.length-2,Math.floor(t));
  return points[i]+(points[i+1]-points[i])*(t-i);
 };
 function grade(values){
  const b=get(values,"brightness")*.6,exp=Math.pow(2,get(values,"exposure")/100);
  const contrast=get(values,"contrast"),c=contrast>=0?1+contrast/55:1+contrast/125;
  const sat=1+get(values,"saturation")/100,vib=get(values,"vibrance")/100;
  const angle=get(values,"hue")*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const warm=get(values,"warmth")*.32,tint=get(values,"tint")*.23;
  const hi=get(values,"highlights")*.7,sh=get(values,"shadows")*.7,fade=get(values,"fade")*.003;
  const luts=["redCurve","greenCurve","blueCurve"].map(channel=>{
   const lut=new Float32Array(256);
   for(let i=0;i<256;i++){
    const v=i/255,t=clamp((i*exp+b-127.5)*c+127.5+hi*v*v+sh*(1-v)*(1-v),0,255);
    lut[i]=curve(values[channel],curve(values.curve,t));
   }
   return lut;
  });
  const bands=values.hsl||[],mono=values.monoMix||[.2126,.7152,.0722];
  const shadows=values.shadowGrade||[0,0,0],mids=values.midGrade||[0,0,0],lights=values.highlightGrade||[0,0,0];
  return (ri,gi,bi,out,index)=>{
   let r=luts[0][ri],g=luts[1][gi],b=luts[2][bi];
   if(angle!==0){
    const x=r,y=g,z=b;
    r=clamp((.213+.787*cos-.213*sin)*x+(.715-.715*cos-.715*sin)*y+(.072-.072*cos+.928*sin)*z,0,255);
    g=clamp((.213-.213*cos+.143*sin)*x+(.715+.285*cos+.140*sin)*y+(.072-.072*cos-.283*sin)*z,0,255);
    b=clamp((.213-.213*cos-.787*sin)*x+(.715-.715*cos+.715*sin)*y+(.072+.928*cos+.072*sin)*z,0,255);
   }
   if(bands.length){
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/510;
    if(d>0.01){
     let hue=(max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)*60;hue=(hue+360)%360;
     let s=d/Math.max(.001,255*(1-Math.abs(2*l-1))),dh=0,ds=0,dl=0;
     for(const [center,shift,saturation,lightness] of bands){
      const diff=Math.abs(((hue-center+540)%360)-180),weight=Math.max(0,1-diff/55);
      dh+=weight*shift;ds+=weight*saturation;dl+=weight*lightness;
     }
     hue=(hue+dh+360)%360;s=clamp(s*(1+ds/100),0,1);
     const lum=clamp(l+dl/100*s,0,1),chroma=(1-Math.abs(2*lum-1))*s;
     const x=chroma*(1-Math.abs((hue/60)%2-1)),m=lum-chroma/2;
     const sector=Math.floor(hue/60);
     r=([chroma,x,0,0,x,chroma][sector]+m)*255;
     g=([x,chroma,chroma,x,0,0][sector]+m)*255;
     b=([0,0,x,chroma,chroma,x][sector]+m)*255;
    }
   }
   const l=mono[0]*r+mono[1]*g+mono[2]*b;
   const chroma=(Math.max(r,g,b)-Math.min(r,g,b))/255;
   const s=sat*(1+vib*(1-clamp(chroma,0,1))*.8);
   r=l+(r-l)*s+warm+tint*.4;g=l+(g-l)*s-tint;b=l+(b-l)*s-warm+tint*.4;
   const t=clamp(l/255,0,1),a=(1-t)*(1-t),z=t*t,m=4*t*(1-t);
   r+=shadows[0]*a+mids[0]*m+lights[0]*z;
   g+=shadows[1]*a+mids[1]*m+lights[1]*z;
   b+=shadows[2]*a+mids[2]*m+lights[2]*z;
   out[index]=clamp(r*(1-fade)+127.5*fade,0,255);
   out[index+1]=clamp(g*(1-fade)+127.5*fade,0,255);
   out[index+2]=clamp(b*(1-fade)+127.5*fade,0,255);
  };
 }
 function buildLUT(values,size=33){
  const table=new Float32Array(size*size*size*3),fn=grade(values);
  for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){
   fn(Math.round(r*255/(size-1)),Math.round(g*255/(size-1)),Math.round(b*255/(size-1)),table,3*(r+size*(g+size*b)));
  }
  return {size,table,domainMin:[0,0,0],domainMax:[1,1,1]};
 }
 const built=new WeakMap();
 function presetLUT(p){
  if(!built.has(p))built.set(p,buildLUT(p[2]));
  return built.get(p);
 }
 function transform(values,strength=1,lut=null){
  // Use exact 1D curves for manual controls; 3D LUT interpolation for complex grades.
  const direct=!lut&&!values.hsl,fn=direct?grade(values):null;
  const cube=direct?null:lut||buildLUT(values);
  let sample=null;
  if(cube){
   const {size,table,domainMin,domainMax}=cube,scale=size-1,s2=size*size,dy=3*size,dz=3*s2;
   const indices=domainMin.map((min,channel)=>{
    const lo=new Uint16Array(256),frac=new Float32Array(256);
    for(let i=0;i<256;i++){
     const t=clamp((i/255-min)/(domainMax[channel]-min),0,1)*scale;
     lo[i]=Math.min(scale-1,Math.floor(t));frac[i]=t-lo[i];
    }
    return {lo,frac};
   });
   sample=(r,g,b,out)=>{
    const x=indices[0].frac[r],y=indices[1].frac[g],z=indices[2].frac[b];
    const index=3*(indices[0].lo[r]+size*indices[1].lo[g]+s2*indices[2].lo[b]);
    for(let k=0;k<3;k++){
     const a=index+k,c00=table[a]+(table[a+3]-table[a])*x,c10=table[a+dy]+(table[a+dy+3]-table[a+dy])*x;
     const c01=table[a+dz]+(table[a+dz+3]-table[a+dz])*x,c11=table[a+dz+dy]+(table[a+dz+dy+3]-table[a+dz+dy])*x;
     const low=c00+(c10-c00)*y,high=c01+(c11-c01)*y;
     out[k]=low+(high-low)*z;
    }
   };
  }
  const grain=get(values,"grain")*.45,vignette=get(values,"vignette")*.008,out=new Float32Array(3);
  return (data,w=data.length/4,h=1,y0=0)=>{
   for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue;
    const r=data[i],g=data[i+1],b=data[i+2];
    if(direct)fn(r,g,b,out,0);else sample(r,g,b,out);
    let dark=1,noise=0;
    if(vignette||grain){
     const px=(i/4)%w,py=y0+Math.floor(i/(4*w));
     if(vignette){
      const u=2*(px+.5)/w-1,v=2*(py+.5)/h-1,t=clamp((u*u+v*v-.2)/1.8,0,1);
      dark=1-vignette*t*t*(3-2*t);
     }
     if(grain){
      let hash=Math.imul(px+1,374761393)+Math.imul(py+1,668265263);
      hash=Math.imul(hash^(hash>>>13),1274126177);hash^=hash>>>16;
      const l=(.2126*r+.7152*g+.0722*b)/255;
      noise=((hash>>>0)/4294967295-.5)*grain*(.6+.8*(1-Math.abs(2*l-1)));
     }
    }
    for(let k=0;k<3;k++)data[i+k]+=(clamp(out[k]*dark+noise,0,255)-data[i+k])*strength;
   }
  };
 }
 function render(source,out,values,strength=1,lut=null,operator=null){
  const g=out.getContext("2d",{willReadFrequently:true});
  if(!g)throw Error("Canvas unavailable");
  g.clearRect(0,0,out.width,out.height);g.drawImage(source,0,0,out.width,out.height);
  if(!strength||(!lut&&!Object.values(values).some(Boolean)))return out;
  const apply=operator||transform(values,strength,lut);
  const rows=Math.max(1,Math.floor(262144/out.width));
  for(let y=0;y<out.height;y+=rows){
   const part=g.getImageData(0,y,out.width,Math.min(rows,out.height-y));
   apply(part.data,out.width,out.height,y);g.putImageData(part,0,y);
  }
  return out;
 }
 return {transform,render,presetLUT,buildLUT};
})();
