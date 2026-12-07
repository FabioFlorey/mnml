"use strict";
const MediaWaveform=(()=>{
 const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
 const format=MediaSources.formatTime;
 function peaks(buffer,count=480){
  const out=new Float32Array(count*2),channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  for(let i=0;i<count;i++){
   const start=Math.floor(i*buffer.length/count),end=Math.min(buffer.length,Math.max(start+1,Math.floor((i+1)*buffer.length/count)));
   const step=Math.max(1,Math.floor((end-start)/512));
   let lo=0,hi=0;
   for(const channel of channels)for(let k=start;k<end;k+=step){
    lo=Math.min(lo,channel[k]);hi=Math.max(hi,channel[k]);
   }
   out[i*2]=lo;out[i*2+1]=hi;
  }
  return out;
 }
 function create(player,callbacks){
  const $=id=>document.getElementById("audio-"+id);
  const track=$("wave-track"),canvas=$("wave-canvas"),handles=[$("wave-start"),$("wave-end")],notice=$("wave-status");
  let generation=0,source=null,values=null,drag=null,context=null,request=null,cache=new WeakMap(),regions=[],selected=-1;
  const duration=()=>callbacks.duration(),valid=()=>callbacks.ready()&&!callbacks.busy()&&duration()>0;
  function paint(){
   const g=canvas.getContext("2d"),w=canvas.width,h=canvas.height,style=getComputedStyle(track);
   g.clearRect(0,0,w,h);g.fillStyle=style.getPropertyValue("--site-muted").trim()||"#999";
   if(!values){g.fillRect(0,h/2,w,1);return;}
   const count=values.length/2,step=w/count;
   for(let i=0;i<count;i++){
    const top=h/2-values[i*2+1]*(h*.46),bottom=h/2-values[i*2]*(h*.46);
    g.fillRect(i*step,top,Math.max(1,step-1),Math.max(1,bottom-top));
   }
  }
  function bounds(){
   const d=duration(),f=callbacks.fields();
   if(!f)return [0,d];
   const a=MediaSources.parseTime(f.start.value),b=MediaSources.parseTime(f.end.value);
   return [clamp(Number.isFinite(a)?a:0,0,d),clamp(Number.isFinite(b)?b:d,0,d)];
  }
  function setRegions(items,index){
   regions=items.slice();selected=index;
   const layer=$("censor-regions"),d=duration()||1;layer.replaceChildren();
   regions.forEach((r,i)=>{const span=document.createElement("span");span.className="censor-region"+(i===selected?" selected":"");span.dataset.type=r.type;span.style.left=r.start/d*100+"%";span.style.width=(r.end-r.start)/d*100+"%";layer.append(span);});
  }
  function update(){
   const d=duration(),f=callbacks.fields(),[a,b]=bounds(),t=clamp(player.currentTime||0,0,d),percent=n=>(d?n/d*100:0)+"%";
   track.style.setProperty("--film-start",percent(a));track.style.setProperty("--film-end",percent(Math.max(a,b)));track.style.setProperty("--film-position",percent(t));
   for(const [i,handle] of handles.entries()){
    handle.hidden=!f;handle.disabled=!valid();handle.setAttribute("aria-valuemax",String(d));
    handle.setAttribute("aria-valuenow",String(i?b:a));handle.setAttribute("aria-valuetext",format(i?b:a));
   }
   track.dataset.mode=callbacks.mode();$("censor-regions").hidden=callbacks.mode()!=="censor";
   $("wave-selection").hidden=!f||callbacks.mode()==="censor";
   $("wave-time").textContent=format(t)+" / "+format(d);
   $("wave-length").textContent=f?"Selection: "+format(Math.max(0,b-a)):"";
   $("wave-length").hidden=!f||(a<.001&&Math.abs(b-d)<.001);
  }
  function scrub(t){
   if(!valid()||!Number.isFinite(t))return;
   callbacks.stop();player.currentTime=clamp(t,0,duration());update();
  }
  function mark(i,t){
   const f=callbacks.fields();if(!valid()||!f)return;
   const d=duration(),[a,b]=bounds(),gap=Math.min(.001,d);
   const v=i?clamp(t,Math.min(d,a+gap),d):clamp(t,0,Math.max(0,b-gap));
   const value=clamp(Math.round(v*1000)/1000,0,d);
   if(callbacks.mode()==="censor"){callbacks.censor().adjust(i,value);scrub(MediaSources.parseTime((i?f.end:f.start).value));}
   else{(i?f.end:f.start).value=MediaSources.formatTime(value);scrub(value);}
   update();
  }
  function timeAt(e){return AppUI.timeAt(track,e.clientX,duration());}
  track.addEventListener("pointerdown",e=>{
   if(!valid()||e.button!==0||drag)return;
   const which=handles.indexOf(e.target.closest(".film-handle"));drag={id:e.pointerId,which,offset:which<0?0:bounds()[which]-timeAt(e),x:e.clientX};
   track.setPointerCapture(e.pointerId);
   if(drag.which<0&&callbacks.mode()==="censor"){callbacks.stop();drag.from=timeAt(e);drag.x=e.clientX;drag.to=drag.from;}
   else if(drag.which<0)scrub(timeAt(e));
   e.preventDefault();
  });
  track.addEventListener("pointermove",e=>{
   if(drag?.id!==e.pointerId)return;
   if(drag.from!==undefined){
    drag.to=timeAt(e);const draft=$("censor-draft"),d=duration();
    draft.hidden=false;draft.style.left=Math.min(drag.from,drag.to)/d*100+"%";draft.style.width=Math.abs(drag.to-drag.from)/d*100+"%";
   }else if(drag.which<0)scrub(timeAt(e));else if(e.clientX!==drag.x)mark(drag.which,timeAt(e)+drag.offset);
  });
  for(const name of ["pointerup","pointercancel","lostpointercapture"])track.addEventListener(name,e=>{
   if(drag?.id!==e.pointerId)return;const gesture=drag;drag=null;$("censor-draft").hidden=true;
   if(name!=="pointerup"||gesture.from===undefined)return;
   const t=timeAt(e);
   if(Math.abs(e.clientX-gesture.x)>=4){const a=Math.min(gesture.from,t),b=Math.max(gesture.from,t);if(callbacks.censor().add(a,b))scrub(a);}
   else{callbacks.censor().choose(t);scrub(t);}
  });
  handles.forEach((handle,i)=>handle.addEventListener("keydown",e=>{
   const t=bounds()[i],step=e.shiftKey?1:.1;
   const target={ArrowLeft:t-step,ArrowDown:t-step,ArrowRight:t+step,ArrowUp:t+step,Home:0,End:duration()}[e.key];
   if(target!==undefined){e.preventDefault();mark(i,target);}
  }));
  track.addEventListener("keydown",e=>{if(e.target!==track)return;const t=player.currentTime,step=e.shiftKey?1:.1,target={ArrowLeft:t-step,ArrowDown:t-step,ArrowRight:t+step,ArrowUp:t+step,Home:0,End:duration()}[e.key];if(target!==undefined){e.preventDefault();scrub(target);}});
  for(const [mode,prefix] of [["trim",""],["censor","censor-"]]){
   for(const [i,key] of ["start","end"].entries()){
    $(prefix+key).addEventListener("input",e=>{
     if(callbacks.mode()!==mode)return;
     if(mode==="censor")return;
     const t=MediaSources.parseTime(e.target.value);if(Number.isFinite(t))scrub(t);update();
    });
    $(prefix+key+"-here").addEventListener("click",()=>mark(i,player.currentTime));
   }
  }
  function release(){
   if(request){request.abort();request=null;}
   if(context){const ctx=context;context=null;ctx.close().catch(()=>{});}
  }
  function clear(forget=true){
   if(forget)cache=new WeakMap();generation++;release();source=null;values=null;drag=null;notice.textContent="";paint();update();
  }
  async function populate(blob){
   if(document.hidden||track.closest("[hidden]")||!blob||source===blob)return;
   clear(false);source=blob;const token=generation;
   if(!MediaPrefs.waveform)return;
   if(cache.has(blob)){values=cache.get(blob);paint();return;}
   // Bound decoding memory; the timeline remains usable without peak analysis.
   if(blob.size>MediaPrefs.waveBytes||duration()>MediaPrefs.waveSeconds){notice.textContent="Waveform exceeds analysis limits in Settings. Timeline remains available.";return;}
   notice.textContent="Analyzing waveform locally…";
   try{
    const controller=new AbortController();request=controller;
    MediaSpool.retain(blob);
    try{
     const response=await fetch("/api/media/waveform",{method:"POST",body:blob,signal:controller.signal,headers:{"Content-Type":"application/octet-stream","X-Local-Media":"1"}});
     if(!response.ok)throw Error("Native waveform unavailable");
     const result=await response.json();
     if(!Array.isArray(result.bins)||result.bins.length!==960||!result.bins.every(x=>Number.isFinite(x)&&x>=-1&&x<=1))throw Error("Invalid waveform");
     if(token!==generation||controller.signal.aborted)return;
     values=new Float32Array(result.bins);
    }catch(error){
     if(token!==generation||controller.signal.aborted)return;
     // Keep the existing browser decoder for formats the local engine
     // cannot decode, and the offline PWA when the server is absent.
     const Ctx=window.AudioContext||window.webkitAudioContext;
     if(!Ctx)throw error;
     const ctx=new Ctx({sampleRate:8000});context=ctx;
     const bytes=await blob.arrayBuffer();if(token!==generation)return;
     const buffer=await ctx.decodeAudioData(bytes);if(token!==generation)return;
     values=peaks(buffer);
    }finally{MediaSpool.release(blob);}
    if(token!==generation)return;
    cache.set(blob,values);notice.textContent="";paint();
   }catch{if(token===generation)notice.textContent="Waveform unavailable for this format. Timeline remains available.";}
   finally{if(token===generation)release();}
  }
  new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  return {update,clear,populate,scrub,mark,setRegions};
 }
 return {create,peaks};
})();
