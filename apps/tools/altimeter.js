"use strict";
// Foreground-only barometric elevation estimator. Units: metres and ms.
// Pressure alone cannot distinguish weather/drafts from genuine elevation.
// The stability threshold is a noise-control parameter, NOT an error bound.
const BarometricElevation=(()=>{
 const finite=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const median=values=>{const a=[...values].sort((a,b)=>a-b),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
 class Estimator{
  constructor(){this.reference=null;this.value=null;this.interrupt();}
  interrupt(){
   this.window=[];this.residuals=[];this.history=[];this.last=null;this.filtered=null;
   this.pending=null;this.tracking=false;this.ready=false;this.noise=.06;this.stableSince=null;this.result=null;
  }
  threshold(){return clamp(3*this.noise,.22,.85);}
  output(){return this.result;}
  zero(){
   if(!this.ready||!finite(this.filtered))return false;
   this.reference=this.filtered;this.value=0;this.pending=null;this.tracking=false;this.stableSince=null;this.history=[];
   this.result={...this.result,change:0,speed:null,tracking:false,rawChange:this.last.raw-this.reference};return true;
  }
  speed(t){
   const h=this.history;
   if(h.length<3||h.at(-1).t-h[0].t<2000||t-h.at(-1).t>500)return null;
   const times=h.map(p=>(p.t-h[0].t)/1000),mt=times.reduce((a,b)=>a+b,0)/h.length,mh=h.reduce((a,b)=>a+b.h,0)/h.length;
   let cov=0,variance=0;
   for(let i=0;i<h.length;i++){const x=times[i]-mt;cov+=x*(h[i].h-mh);variance+=x*x;}
   return variance>0?cov/variance:null;
  }
  read(raw,t,key){
   if(!finite(raw)||!finite(t)||key==null){this.interrupt();return null;}
   if(this.last&&(key===this.last.key||t<=this.last.t))return this.result;
   if(this.last&&t-this.last.t>2000)this.interrupt();
   const dt=this.last?Math.min(.5,(t-this.last.t)/1000):.1;
   this.last={raw,t,key};this.window.push({h:raw,t});
   if(!this.ready){
    // Establish a real reference from several distinct samples, not a single noisy event.
    this.window=this.window.filter(p=>t-p.t<=2000).slice(-12);
    if(this.window.length<4||t-this.window[0].t<250)return null;
    this.filtered=median(this.window.map(p=>p.h));
    if(this.reference===null)this.reference=this.filtered;
    const change=this.filtered-this.reference;
    if(this.value===null||Math.abs(change-this.value)>this.threshold())this.value=Math.round(change*10)/10;
    this.ready=true;this.window=this.window.slice(-3);
   }else{
    this.window=this.window.slice(-3);
    const [a,b,c]=this.window;
    // Remove a locally linear trend before estimating short-term noise.
    // The rolling median of residuals does not inflate on isolated spikes
    // or on a sustained, approximately linear climb.
    if(a&&b&&c&&c.t-a.t>0){
     const u=(b.t-a.t)/(c.t-a.t),predicted=a.h+(c.h-a.h)*u;
     this.residuals.push(Math.abs(b.h-predicted));this.residuals=this.residuals.slice(-31);
     if(this.residuals.length>=7)this.noise=clamp(median(this.residuals)*1.21,.04,.30);
    }
    const candidate=median(this.window.map(p=>p.h)),delta=candidate-this.reference-this.value,band=this.threshold();
    if(!this.tracking){
     if(Math.abs(delta)>band){
      const sign=Math.sign(delta);
      if(this.pending?.sign!==sign)this.pending={sign,since:t,count:1};
      else this.pending.count++;
      if(this.pending.count>=3&&t-this.pending.since>=180){this.tracking=true;this.pending=null;this.stableSince=null;}
     }else this.pending=null;
    }
    const tau=this.tracking ? .22 : .65;
    this.filtered+=(candidate-this.filtered)*(1-Math.exp(-dt/tau));
    if(this.tracking){
     // During motion follow the filtered reading at the displayed tenth
     // metre resolution. At rest require a sustained change before release.
     const change=this.filtered-this.reference;
     if(Math.abs(change-this.value)>=.075)this.value=Math.round(change*10)/10;
     this.history.push({t,h:this.filtered});
     const recent=this.history.filter(p=>t-p.t<=950);
     const trend=recent.length>=6?(median(recent.slice(-3).map(p=>p.h))-median(recent.slice(0,3).map(p=>p.h)))/((recent.at(-2).t-recent[1].t)/1000):Infinity;
     if(recent.length>=6&&t-recent[0].t>=700&&Math.abs(trend)<.12&&Math.max(...recent.map(p=>p.h))-Math.min(...recent.map(p=>p.h))<=band*.8){
      if(this.stableSince===null)this.stableSince=t;
      if(t-this.stableSince>=350){
       const settled=median(recent.map(p=>p.h))-this.reference;
       this.value=Math.round(settled*10)/10;
       this.tracking=false;this.pending=null;this.stableSince=null;
      }
     }else this.stableSince=null;
    }
   }
   if(this.history.at(-1)?.t!==t)this.history.push({t,h:this.filtered});
   this.history=this.history.filter(p=>t-p.t<=4000).slice(-96);
   // -0 would imply a sign unsupported by the display resolution.
   if(Object.is(this.value,-0))this.value=0;
   this.result={change:this.value,rawChange:raw-this.reference,filteredAltitude:this.filtered,noise:this.noise,threshold:this.threshold(),tracking:this.tracking,speed:this.speed(t)};
   return this.result;
  }
 }
 return Estimator;
})();
if(typeof module!=="undefined")module.exports=BarometricElevation;
