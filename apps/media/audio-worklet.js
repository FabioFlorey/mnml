"use strict";
// Local real-time audition. Export uses the FFmpeg processing path.
class LocalAudioPreview extends AudioWorkletProcessor {
 constructor(){
  super();
  this.mode="none";this.amount=0;this.regions=[];this.playing=false;this.position=0;this.duration=0;
  this.phase=0;this.index=0;this.clock=0;this.states=[];
  this.size=Math.ceil(sampleRate*.5)+4;
  this.port.onmessage=({data})=>{
   if(data.reset){this.states=[];this.index=0;this.phase=0;this.clock=0;}
   if(data.mode!==undefined){
    if(this.mode!==data.mode){this.states=[];this.index=0;this.phase=0;this.clock=0;}
    this.mode=data.mode;this.amount=data.amount;
   }
   if(Array.isArray(data.regions))this.regions=data.regions;
   if(typeof data.playing==="boolean")this.playing=data.playing;
   if(Number.isFinite(data.position))this.position=data.position;
   if(Number.isFinite(data.duration))this.duration=data.duration;
  };
 }
 state(channel){
  return this.states[channel]||(this.states[channel]={ring:new Float32Array(this.size),low:0,high:0,prior:0});
 }
 read(ring,delay){
  const at=(this.index-delay+this.size)%this.size,lo=Math.floor(at),f=at-lo;
  return ring[lo]*(1-f)+ring[(lo+1)%this.size]*f;
 }
 process(inputs,outputs){
  const input=inputs[0],output=outputs[0];if(!output?.length)return true;
  const mode=this.mode,a=this.amount,window=Math.max(16,Math.round(sampleRate*.065)),ratio=2**(a/12);
  const shift=(1-ratio)/window;
  const hp=1-Math.exp(-2*Math.PI*(100+3*a)/sampleRate);
  const lp=1-Math.exp(-2*Math.PI*Math.min(8000-50*a,sampleRate*.45)/sampleRate);
  let regionIndex=0;
  for(let i=0;i<output[0].length;i++){
   let region=null;
   if(mode==="censor"){while(regionIndex<this.regions.length&&this.position>=this.regions[regionIndex].end)regionIndex++;const r=this.regions[regionIndex];if(r&&this.position>=r.start)region=r;}
   for(let c=0;c<output.length;c++){
    const x=input[c]?.[i]??input[0]?.[i]??0,s=this.state(c);
    let y=x;s.ring[this.index]=x;
    if(mode==="censor"&&!this.playing){y=0;}
    else if(region){y=region.type==="beep"?.18*Math.sin(2*Math.PI*1000*this.position):0;}
    else if(mode==="pitch"&&a!==0){
     const p=this.phase,q=(p+.5)%1,w=.5-.5*Math.cos(2*Math.PI*p);
     y=w*this.read(s.ring,2+p*window)+(1-w)*this.read(s.ring,2+q*window);
    }else if(mode==="robot"){
     y=x*(1-a/200+(a/200)*Math.sin(2*Math.PI*35*this.clock/sampleRate));
    }else if(mode==="radio"&&a!==0){
     s.low+=hp*(x-s.low);s.high+=lp*(x-s.low-s.high);y=s.high;
    }else if(mode==="echo"&&a!==0){
     y=.72*x+.9*(a*.004*this.read(s.ring,Math.round(.18*sampleRate))+a*.002*this.read(s.ring,Math.round(.36*sampleRate)));
    }else if(mode==="gain"){
     y=x*10**(a/20);
    }else if(mode==="fade-in"&&a>0){
     y=x*Math.min(1,Math.max(0,this.position/a));
    }else if(mode==="fade-out"&&a>0){
     y=x*Math.min(1,Math.max(0,(this.duration-this.position)/a));
    }
    output[c][i]=Math.max(-1,Math.min(1,y));
   }
   if(mode==="pitch")this.phase=(this.phase+shift+1)%1;
   this.index=(this.index+1)%this.size;this.clock++;if(this.playing)this.position+=1/sampleRate;
  }
  return true;
 }
}
registerProcessor("local-audio-preview",LocalAudioPreview);
