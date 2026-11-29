"use strict";
// Mechanical Heart v1. All time arithmetic uses relative hardware timestamps.
// Single reference fiducial; no inferred beats, valve labels or ECG metrics.
const HeartEngine=(()=>{
 const config=Object.freeze({version:"heart-0.1.1",settling:3,minSeconds:15,minHz:50,maxHz:400,maxGap:.05,bands:[[7,30],[10,40]],minBpm:30,maxBpm:180,quality:.65,strong:.80,match:.10});
 const finite=Number.isFinite,clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
 function median(a){if(!a.length)return NaN;const b=Array.from(a).sort((a,b)=>a-b),i=b.length>>1;return b.length%2?b[i]:(b[i-1]+b[i])/2;}
 const mad=(a,m=median(a))=>1.4826*median(a.map(x=>Math.abs(x-m)));
 // Native rows are packed into a single typed buffer at capture time.
 // Accept nested arrays for reference fixtures; production transfers buffers.
 function stats(input){
  const packed=input instanceof Float64Array;
  const rows=packed?input:new Float64Array(input.length*6);
  if(!packed)for(let i=0;i<input.length;i++){const r=input[i];if(!Array.isArray(r)||r.length<6){rows[i*6]=NaN;continue;}for(let k=0;k<6;k++)rows[i*6+k]=k===5?Number(!!r[k]):typeof r[k]==="number"?r[k]:NaN;}
  const count=Math.floor(rows.length/6),indices=new Uint32Array(count),dt=new Float64Array(Math.max(0,count-1));let bad=0,clipped=0,last=-1,n=0;
  for(let i=0;i<count;i++){
   const j=i*6,t=rows[j];
   if(!Number.isSafeInteger(t)||t<0||t<=last||!finite(rows[j+1])||!finite(rows[j+2])||!finite(rows[j+3])){bad++;continue;}
   if(n)dt[n-1]=(t-last)/1e9;last=t;if(rows[j+5])clipped++;indices[n++]=j;
  }
  const intervals=dt.subarray(0,Math.max(0,n-1)),step=median(intervals),hz=1/step,jitter=mad(intervals,step)/step;
  const missing=intervals.reduce((s,d)=>s+Math.max(0,Math.round(d/step)-1),0);
  return {rows,indices:indices.subarray(0,n),hz,jitter,missing:missing/(missing+n),clipping:clipped/n,anomalies:bad};
 }
 // Analog order-2 Butterworth prototype -> bandpass poles -> bilinear.
 // Each conjugate pole pair forms one SOS, normalized at the warped centre.
 function sos(fs,low,high){
  if(!(low>0&&high>low&&high<fs*.45))throw Error("Unsupported band");
  const w1=2*fs*Math.tan(Math.PI*low/fs),w2=2*fs*Math.tan(Math.PI*high/fs),B=w2-w1,W=w1*w2,c=2*fs;
  const pr=-Math.SQRT1_2*B,pi=Math.SQRT1_2*B,dr=pr*pr-pi*pi-4*W,di=2*pr*pi,m=Math.hypot(dr,di),sr=Math.sqrt(Math.max(0,(m+dr)/2)),si=Math.sign(di)*Math.sqrt(Math.max(0,(m-dr)/2));
  const sections=[1,-1].map(sign=>{
   const re=(pr+sign*sr)/2,im=(pi+sign*si)/2,den=(c-re)**2+im*im;
   const zr=(c*c-re*re-im*im)/den,zi=2*c*im/den;
   return [1,0,-1,-2*zr,zr*zr+zi*zi];
  });
  const w=2*Math.atan(Math.sqrt(W)/c);let gain=1;
  for(const [b0,b1,b2,a1,a2] of sections)gain*=Math.hypot(1+a1*Math.cos(w)+a2*Math.cos(2*w),-a1*Math.sin(w)-a2*Math.sin(2*w))/Math.hypot(b0+b1*Math.cos(w)+b2*Math.cos(2*w),-b1*Math.sin(w)-b2*Math.sin(2*w));
  sections[0][0]*=gain;sections[0][2]*=gain;return sections;
 }
 function filter(x,sections){
  let a=Float64Array.from(x);
  for(const [b0,b1,b2,a1,a2] of sections){
   let z1=-b0*a[0],z2=b2*a[0]; // bandpass steady-state output is zero
   for(let i=0;i<a.length;i++){const v=a[i],y=b0*v+z1;z1=b1*v-a1*y+z2;z2=b2*v-a2*y;a[i]=y;}
  }
  return a;
 }
 function zeroPhase(x,fs,low,high){
  const pad=Math.min(x.length-1,Math.ceil(fs*.6)),a=new Float64Array(x.length+2*pad);
  for(let i=0;i<pad;i++){a[i]=2*x[0]-x[pad-i];a[pad+x.length+i]=2*x.at(-1)-x[x.length-2-i];}
  a.set(x,pad);const sections=sos(fs,low,high);
  return filter(filter(a,sections).reverse(),sections).reverse().slice(pad,pad+x.length);
 }
 function smooth(x,radius){
  const s=new Float64Array(x.length+1),y=new Float64Array(x.length);
  for(let i=0;i<x.length;i++)s[i+1]=s[i]+x[i];
  for(let i=0;i<x.length;i++){const a=Math.max(0,i-radius),b=Math.min(x.length,i+radius+1);y[i]=(s[b]-s[a])/(b-a);}
  return y;
 }
 function runs(mask,min=1){
  const out=[];let a=-1;for(let i=0;i<=mask.length;i++){if(mask[i]&&a<0)a=i;if(!mask[i]&&a>=0){if(i-a>=min)out.push([a,i]);a=-1;}}return out;
 }
 function resample(s,duration,resolution=0){
  if(!finite(s.hz)||s.hz<config.minHz||s.hz>config.maxHz||s.missing>.20||s.clipping>.1)return null;
  // Ceil actual median rate; no intentional bandwidth-losing decimation.
  const fs=Math.min(config.maxHz,Math.ceil(s.hz)),N=Math.floor(duration*fs),start=config.settling,axes=[0,1,2].map(()=>new Float64Array(N)),valid=new Uint8Array(N);
  const a=s.rows,ix=s.indices;let j=0;
  for(let i=0;i<N;i++){
   const ns=Math.round((start+i/fs)*1e9);
   while(j+1<ix.length&&a[ix[j+1]]<ns)j++;
   if(j+1>=ix.length)break;
   const p=ix[j],q=ix[j+1],gap=(a[q]-a[p])/1e9;
   if(ns<a[p]||gap>config.maxGap||a[p+5]||a[q+5])continue;
   const f=(ns-a[p])/(a[q]-a[p]);for(let k=0;k<3;k++)axes[k][i]=a[p+k+1]+f*(a[q+k+1]-a[p+k+1]);valid[i]=1;
  }
  return {fs,axes,valid,resolution,s};
 }
 function motion(g,family){
  if(!g)return [];
  const {fs,axes,valid}=g,energy=new Float64Array(valid.length),blocks=[];
  for(const [a,b] of runs(valid,Math.ceil(fs*2))){
   const n=b-a,slow=axes.map(x=>zeroPhase(x.slice(a,b),fs,.7,5));
   for(let i=0;i<n;i++)energy[a+i]=slow.reduce((s,x)=>s+x[i]**2,0);
   const W=Math.round(fs*.5);
   for(let i=a;i+W<=b;i+=W){let sum=0;for(let k=i;k<i+W;k++)sum+=energy[k];blocks.push({a:i,b:i+W,v:Math.sqrt(sum/W)});}
  }
  const values=blocks.map(b=>b.v),m=median(values),spread=mad(values,m),floor=family==="SCG"?.035:.005;
  const absolute=family==="SCG"?.8:.25,threshold=Math.min(absolute,m+6*Math.max(spread,floor));
  return blocks.filter(b=>b.v>threshold).map(b=>[Math.max(0,b.a/fs-.6),b.b/fs+.6]);
 }
 function applyMotion(g,intervals){
  if(!g)return;
  for(const [a,b] of intervals)g.valid.fill(0,Math.max(0,Math.floor(a*g.fs)),Math.min(g.valid.length,Math.ceil(b*g.fs)));
 }
 function correlation(x,y){
  let p=0,a=0,b=0;for(let i=0;i<x.length;i++){p+=x[i]*y[i];a+=x[i]*x[i];b+=y[i]*y[i];}return a*b>1e-14?p/Math.sqrt(a*b):0;
 }
 function template(x,p,pre,L){const a=p-pre;if(a<0||a+L>x.length)return null;const t=x.slice(a,a+L),m=mean(t);let e=0;for(let i=0;i<L;i++){t[i]-=m;e+=t[i]**2;}if(e<1e-10)return null;const norm=Math.sqrt(e);return t.map(v=>v/norm);}
 function ncc(x,t){
  const n=x.length-t.length+1,out=new Float64Array(Math.max(0,n)),s=new Float64Array(x.length+1),ss=new Float64Array(x.length+1),L=t.length;
  for(let i=0;i<x.length;i++){s[i+1]=s[i]+x[i];ss[i+1]=ss[i]+x[i]*x[i];}
  for(let k=0;k<n;k++){const e=ss[k+L]-ss[k]-(s[k+L]-s[k])**2/L;if(e<1e-10)continue;let d=0;for(let i=0;i<L;i++)d+=x[k+i]*t[i];out[k]=clamp(d/Math.sqrt(e),-1,1);}return out;
 }
 // Local prominence measured independently from peak height, bounded to
 // the expected complex neighbourhood; refractory selection by evidence.
 function peaks(x,minHeight,prominence,radius,separation){
  const found=[];for(let i=1;i<x.length-1;i++){
   if(x[i]<minHeight||x[i]<=x[i-1]||x[i]<x[i+1])continue;
   let l=x[i],r=x[i];
   for(let j=i-1;j>=Math.max(0,i-radius);j--){if(x[j]>x[i])break;l=Math.min(l,x[j]);}
   for(let j=i+1;j<=Math.min(x.length-1,i+radius);j++){if(x[j]>x[i])break;r=Math.min(r,x[j]);}
   if(x[i]-Math.max(l,r)>=prominence)found.push(i);
  }
  const kept=[];found.sort((a,b)=>x[b]-x[a]);for(const p of found)if(!kept.some(q=>Math.abs(q-p)<separation))kept.push(p);return kept.sort((a,b)=>a-b);
 }
 function envelope(x,fs,power){
  const z=x.map(v=>Math.min(12,Math.abs(v))**power);
  // Two centred boxcars approximate a ~3 Hz smoothing low-pass.
  return smooth(smooth(z,Math.max(1,Math.round(fs*.065))),Math.max(1,Math.round(fs*.065)));
 }
 function evidence(segments,fs){
  // Envelope already low-pass smoothed; sample at ~25 Hz for ACF/Welch.
  const stride=Math.max(1,Math.round(fs/25)),rate=fs/stride,seq=segments.map(s=>{
   const a=[];for(let i=0;i<s.env.length;i+=stride)a.push(s.env[i]);const m=mean(a);return a.map(v=>v-m);
  }),acf=new Float64Array(Math.ceil(rate*2.04)+2);
  for(let k=Math.floor(rate*.32)-1;k<acf.length;k++){
   let c=0,p=0,q=0;for(const x of seq)for(let i=0;i+k<x.length;i++){c+=x[i]*x[i+k];p+=x[i]**2;q+=x[i+k]**2;}acf[k]=p*q>1e-12?c/Math.sqrt(p*q):0;
  }
  const L=Math.round(rate*10),psd=[];
  for(let j=5;j<=30;j++){
   const f=j/10;let power=0,count=0;
   for(const a of seq)for(let at=0;at+L<=a.length;at+=Math.floor(L/2)){
    let re=0,im=0;for(let i=0;i<L;i++){const v=a[at+i]*(.5-.5*Math.cos(2*Math.PI*i/(L-1))),w=2*Math.PI*f*i/rate;re+=v*Math.cos(w);im+=v*Math.sin(w);}power+=re*re+im*im;count++;
   }
   psd.push({f,p:count?power/count:0});
  }
  const max=Math.max(...psd.map(v=>v.p)),candidates=[];
  const add=period=>{if(period>=.32&&period<=2.04&&!candidates.some(v=>Math.abs(v.period-period)<.035*period)){
   const k=period*rate,i=Math.floor(k),r=acf[i]+(acf[i+1]-acf[i])*(k-i);
   if(r>.43){const sp=psd.reduce((a,b)=>Math.abs(a.f-1/period)<Math.abs(b.f-1/period)?a:b);candidates.push({period,acf:r,psd:max>0?sp.p/max:0});}
  }};
  for(let k=Math.floor(rate*.32);k<=Math.ceil(rate*2.04);k++)if(acf[k]>=acf[k-1]&&acf[k]>=acf[k+1]){const den=acf[k-1]-2*acf[k]+acf[k+1],offset=den< -1e-9?clamp(.5*(acf[k-1]-acf[k+1])/den,-.5,.5):0;add((k+offset)/rate);}
  for(const v of psd.slice().sort((a,b)=>b.p-a.p).slice(0,3))if(v.p>0){add(1/v.f);add(2/v.f);add(.5/v.f);}
  return candidates.sort((a,b)=>b.acf-a.acf).slice(0,6);
 }
 function detect(segments,fs,h){
  const period=h.period,L=Math.round(clamp(.8*period,.25,.7)*fs),pre=Math.round(L*2/7),pool=[];
  // Search every usable ten-second window, not just the first one.
  for(const s of segments){
   const window=Math.round(Math.max(10,6*period)*fs);for(let at=0;at+window<=s.x.length;at+=Math.round(5*fs)){
    const env=s.env4.slice(at,at+window),max=Math.max(...env);if(max<=0)continue;
    const p=peaks(env,max*.12,max*.07,Math.round(period*fs*.45),Math.round(period*fs*.58));
    if(p.length<5)continue;
    const ts=p.map(i=>template(s.x,at+i,pre,L)).filter(Boolean);
    let best=null;for(let i=0;i<ts.length;i++){
     const cc=ts.filter((_,j)=>i!==j).map(t=>correlation(ts[i],t)),m=mean(cc),med=median(cc);
     if(m<.4||med<.4)continue;const q=m/Math.max(.08,Math.sqrt(mean(cc.map(v=>(v-m)**2))));
     if(!best||q>best.q)best={t:ts[i],q,med};
    }
    if(best)pool.push(best);
   }
  }
  if(!pool.length)return null;
  const t=pool.sort((a,b)=>b.q-a.q)[0].t,beats=[],intervals=[],intervalRecords=[],similarities=[];let usable=0;
  for(const s of segments){
   const rho=ncc(s.x,t),all=peaks(rho,.5,.28,Math.round(fs*period*.45),Math.round(fs*.30));
   // NCC is amplitude invariant: weak secondary complexes can correlate
   // just as well as a beat. Prefer high-energy matches within a candidate
   // period, then evaluate the rate hypotheses against each other.
   const p=[],score=i=>rho[i]*Math.pow(Math.max(0,s.env[Math.min(s.env.length-1,i+pre)]),.25);
   all.sort((a,b)=>score(b)-score(a));for(const i of all)if(!p.some(j=>Math.abs(i-j)<period*fs*.65))p.push(i);p.sort((a,b)=>a-b);
   let last=null;
   for(const i of p){
    const den=rho[i-1]-2*rho[i]+rho[i+1],delta=den< -1e-9?clamp(.5*(rho[i-1]-rho[i+1])/den,-.5,.5):0,time=s.start+(i+pre+delta)/fs;
    const beat={time,ncc:rho[i],segment:s.id};beats.push(beat);similarities.push(rho[i]);
    if(last){const dt=time-last.time;
     // A gap or a suspected missed/duplicate beat is not an interval.
     const eligible=dt>=.32&&dt<=2.04&&dt>=period*.65&&dt<=period*1.40;
     intervalRecords.push({start:last.time,end:time,seconds:dt,status:eligible?"accepted":"uncertain"});
     if(eligible){intervals.push(dt);usable+=dt;}
    }
    last=beat;
   }
  }
  if(usable<config.minSeconds||intervals.length<7)return null;
  const bpm=60*intervals.length/usable,expected=60/period;
  if(Math.abs(bpm-expected)>Math.max(3,expected*.05)||Math.round(bpm)<config.minBpm||Math.round(bpm)>config.maxBpm)return null;
  const coverage=usable/segments.reduce((n,s)=>n+s.x.length/fs,0),morph=median(similarities);
  // Exclude repeated short narrow-band oscillations lacking complexes.
  if(morph<.55||coverage<.65)return null;
  return {period,bpm,beats,intervals,intervalRecords,usable,morph,coverage,acf:h.acf,spectral:h.psd,score:.38*morph+.25*coverage+.25*h.acf+.12*h.psd};
 }
 function candidate(g,axis,band,duration){
  const fs=g.fs,hi=Math.min(band[1],fs*.40);if(hi<=band[0]+5)return null;
  const segments=[];
  for(const [a,b] of runs(g.valid,Math.ceil(fs*5))){
   const raw=zeroPhase(g.axes[axis].slice(a,b),fs,band[0],hi),edge=Math.round(fs*.4),x=raw.slice(edge,raw.length-edge);
   if(x.length<fs*4)continue;
   const m=median(x),scale=mad(Array.from(x),m),floor=Math.max(g.resolution*.35,1e-7);
   if(!finite(scale)||scale<floor)continue;
   const z=x.map(v=>clamp((v-m)/scale,-20,20)),env=envelope(z,fs,2),env4=envelope(z,fs,4);
   const envMedian=median(env),envMax=Math.max(...env);
   if(envMax<1.6*envMedian||envMedian<=0)continue;
   segments.push({id:segments.length,start:config.settling+(a+edge)/fs,x:z,physical:x,env,env4});
  }
  if(segments.reduce((v,s)=>v+s.x.length/fs,0)<config.minSeconds)return null;
  const hypotheses=evidence(segments,fs),results=[];
  for(const h of hypotheses){const r=detect(segments,fs,h);if(r)results.push(r);}
  results.sort((a,b)=>b.score-a.score);const best=results[0];if(!best)return null;
  // Close competing rate hypotheses are explicitly ambiguous.
  if(hypotheses.some(h=>Math.abs(h.period*2-best.period)<.06*best.period&&h.acf>best.acf-.025&&!results.some(r=>Math.abs(r.period-h.period)<.05*h.period)))return null;
  if(results.some(r=>{
   if(Math.abs(r.bpm-best.bpm)<=Math.max(3,.05*best.bpm))return false;
   // A slower hypothesis that skips alternate otherwise matching cycles
   // is not independent evidence. Require periodic evidence for it.
   if(best.bpm/r.bpm>1.92&&best.bpm/r.bpm<2.08&&best.acf>=r.acf-.025&&r.spectral<best.spectral*.35)return false;
   return r.score>best.score-.045;
  }))return null;
  const integrity=clamp((1-g.s.missing)*(1-g.s.clipping)*Math.exp(-g.s.jitter/.7),0,1);
  const goodTime=g.valid.reduce((s,v)=>s+v,0)/fs/duration;
  const quality=.20*integrity+.20*goodTime+.15*clamp(best.acf,0,1)+.30*best.morph+.10*best.spectral+.05*clamp(best.usable/duration,0,1);
  if(quality<config.quality)return null;
  return {...best,quality,axis,band:[band[0],hi],segments:segments.map(({start,physical})=>({start,physical})),fs};
 }
 function family(g,name,duration){
  if(!g)return null;const scores=[];let best=null;
  for(let axis=0;axis<3;axis++)for(const band of config.bands){
   const r=candidate(g,axis,band,duration);if(!r)continue;
   scores.push({quality:r.quality,bpm:r.bpm});
   if(!best||r.quality>best.quality||r.quality===best.quality&&r.score>best.score)best={...r,family:name};
  }
  if(!best||scores.some(r=>r.quality>best.quality-.045&&Math.abs(r.bpm-best.bpm)>Math.max(3,best.bpm*.05)))return null;
  return best;
 }
 function agreement(a,b){
  const overlap=t=>a.segments.some(s=>t>=s.start&&t<=s.start+s.physical.length/a.fs)&&b.segments.some(s=>t>=s.start&&t<=s.start+s.physical.length/b.fs);
  const aa=a.beats.filter(v=>overlap(v.time)),bb=b.beats.filter(v=>overlap(v.time));
  let best={count:0,offset:0,agreement:0};
  for(let shift=-.22;shift<=.221;shift+=.01){
   let i=0,j=0,count=0;const offsets=[];
   while(i<aa.length&&j<bb.length){const d=bb[j].time-aa[i].time-shift;if(Math.abs(d)<=config.match){count++;offsets.push(bb[j].time-aa[i].time);i++;j++;}else if(d<0)j++;else i++;}
   if(count>best.count)best={count,offset:median(offsets),agreement:2*count/(aa.length+bb.length)};
  }
  return best;
 }
 function analyze(recording){
  const duration=recording.duration;if(![30,60,120].includes(duration))return {reason:"Insufficient signal"};
  const a=stats(recording.accelerometer||[]),g=stats(recording.gyroscope||[]),acc=resample(a,duration,recording.accResolution),gyro=resample(g,duration,recording.gyroResolution);
  const diagnostics={accelerometer:{hz:a.hz,jitter:a.jitter,missing:a.missing,clipping:a.clipping,anomalies:a.anomalies},gyroscope:{hz:g.hz,jitter:g.jitter,missing:g.missing,clipping:g.clipping,anomalies:g.anomalies}};
  const intervals=motion(acc,"SCG").concat(motion(gyro,"GCG"));applyMotion(acc,intervals);applyMotion(gyro,intervals);
  const scg=family(acc,"SCG",duration),gcg=family(gyro,"GCG",duration),out={version:config.version,duration,diagnostics,motion:intervals.map(([a,b])=>[a+config.settling,Math.min(duration+config.settling,b+config.settling)])};
  if(!scg&&!gcg)return {...out,reason:"Insufficient cardiac signal"};
  let reference=!gcg||scg&&scg.quality>=gcg.quality?scg:gcg,match=null;
  if(scg&&gcg){match=agreement(scg,gcg);if(Math.abs(scg.bpm-gcg.bpm)>Math.max(3,.05*reference.bpm)||match.agreement<.7)return {...out,reason:"Cardiac signals disagree"};}
  else if(reference.quality<config.strong)return {...out,reason:"Insufficient cardiac signal"};
  const traces=[scg,gcg].filter(Boolean).map(r=>({family:r.family,axis:["X","Y","Z"][r.axis],band:r.band,quality:r.quality,bpm:r.bpm,beats:r.beats.map(b=>b.time),segments:r.segments.map(s=>{
   const step=Math.max(1,Math.ceil(duration*r.fs/500)),bins=[];
   for(let i=0;i<s.physical.length;i+=step){let lo=Infinity,hi=-Infinity;for(let j=i;j<Math.min(i+step,s.physical.length);j++){lo=Math.min(lo,s.physical[j]);hi=Math.max(hi,s.physical[j]);}bins.push([s.start+i/r.fs,lo,hi]);}
   return {start:s.start,end:s.start+s.physical.length/r.fs,bins};
  })}));
  // Return a mean rate from observed, eligible adjacent intervals only.
  return {...out,bpm:reference.bpm,usable:reference.usable,quality:reference.quality,reference:reference.family+" "+["X","Y","Z"][reference.axis],agreement:match?.agreement??null,offset:match?.offset??null,beats:reference.beats,traces,intervals:reference.intervalRecords,intervalCount:reference.intervals.length};
 }
 return {config,stats,sos,zeroPhase,resample,ncc,analyze};
})();
if(typeof module!=="undefined")module.exports=HeartEngine;
