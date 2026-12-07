"use strict";
const MediaAudioPreview=(()=>{
 function create(player,report){
  let context=null,node=null,source=null,initializing=null,mode="none",amount=0,regions=[];
  function send(reset=false){
   node?.port.postMessage({mode:mode==="speed"?"none":mode,amount,regions,playing:!player.paused&&!player.seeking,position:player.currentTime||0,duration:Number.isFinite(player.duration)?player.duration:0,reset});
  }
  function set(effect,value){
   mode=effect;amount=value;
   player.preservesPitch=true;player.playbackRate=effect==="speed"?value:1;
   send();
  }
  function setCensor(items){regions=items.map(r=>({...r}));set("censor",0);}
  async function prepare(force=false){
   if(context&&node){
    try{await context.resume();send(true);return true;}catch{return false;}
   }
   if(!force&&(mode==="none"||mode==="speed"))return true;
   if(initializing)return initializing;
   initializing=(async()=>{
    try{
     const Ctx=window.AudioContext||window.webkitAudioContext;
     if(!Ctx)throw Error("Web Audio unavailable");
     context=new Ctx();
     const resume=context.resume();
     await context.audioWorklet.addModule("/media/audio-worklet.js");await resume;
     node=new AudioWorkletNode(context,"local-audio-preview");
     source=context.createMediaElementSource(player);
     node.connect(context.destination);source.connect(node);
     send(true);return true;
    }catch{
     if(!source){node=null;if(context)await context.close().catch(()=>{});context=null;}
     report("Live effects unavailable in this browser. Apply to hear the result.");
     return false;
    }
   })();
   try{return await initializing;}finally{initializing=null;}
  }
  function reset(){regions=[];set("none",0);send(true);}
  player.addEventListener("play",()=>send(true));
  player.addEventListener("seeking",()=>send(true));
  player.addEventListener("seeked",()=>send(true));
  player.addEventListener("pause",()=>{if(player.paused){send();if(context?.state==="running"&&!initializing)context.suspend().catch(()=>{});}});
  player.addEventListener("ended",()=>{if(context?.state==="running")context.suspend().catch(()=>{});});
  player.addEventListener("timeupdate",()=>{if(mode==="fade-in"||mode==="fade-out"||mode==="censor")send();});
  return {set,setCensor,prepare,reset};
 }
 return {create};
})();
