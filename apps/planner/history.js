"use strict";
// Compact reversible patches over the canonical block JSON. Store only the
// changed UTF-16 code units (not sliced strings retaining a large parent).
/** Maintain compact reversible note edits and serialized draft writes. */
const NotesHistory=(()=>{
 const pack=s=>{const a=new Uint16Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a;};
 const unpack=a=>{let s="";for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return s;};
 function patch(a,b){
  let start=0,end=0;
  while(start<a.length&&start<b.length&&a.charCodeAt(start)===b.charCodeAt(start))start++;
  while(end<a.length-start&&end<b.length-start&&a.charCodeAt(a.length-1-end)===b.charCodeAt(b.length-1-end))end++;
  return {start,old:pack(a.slice(start,a.length-end)),next:pack(b.slice(start,b.length-end))};
 }
 const size=p=>p.old.byteLength+p.next.byteLength+96;
 function apply(s,p,reverse){
  const from=reverse?p.next:p.old,to=reverse?p.old:p.next;
  return s.slice(0,p.start)+unpack(to)+s.slice(p.start+from.length);
 }
 /** Create the bounded history for one note. */
 function create({budget=4*1024*1024,limit=100,groupMs=650}={}){
  let current="[]",undo=[],redo=[],bytes=0,last=null;
  function reset(value){current=JSON.stringify(value);undo=[];redo=[];bytes=0;last=null;}
  /** Coalesce ordinary typing by time, and one uniquely keyed dictation until another edit. */
  function record(value,key=null,now=Date.now()){
   const next=JSON.stringify(value);if(next===current)return false;
   for(const p of redo)bytes-=size(p);redo=[];
   let base=current;
   if(key&&last?.key===key&&now>=last.time&&(now-last.time<=groupMs||typeof key==="string"&&key.startsWith("dictation:"))&&undo.length){
    const p=undo.pop();bytes-=size(p);base=apply(current,p,true);
   }
   const p=patch(base,next);current=next;
   if(p.old.length||p.next.length){
    // Do not retain an oversized edit or leave earlier patches referring
    // to the wrong document. The saved revision remains recoverable.
    if(size(p)>budget){undo=[];bytes=0;last=null;return true;}
    undo.push(p);bytes+=size(p);
    while(undo.length>limit||bytes>budget)bytes-=size(undo.shift());
   }
   last=key&&(p.old.length||p.next.length)&&undo.length?{key,time:now}:null;return true;
  }
  function step(reverse){
   const from=reverse?undo:redo,to=reverse?redo:undo;
   if(!from.length)return null;
   const p=from.pop();current=apply(current,p,reverse);to.push(p);last=null;
   return JSON.parse(current);
  }
  return {reset,record,undo:()=>step(true),redo:()=>step(false),breakGroup:()=>{last=null;},stats:()=>({undo:undo.length,redo:redo.length,bytes})};
 }
 // At most one IndexedDB write plus a pending flag. Snapshot the latest
 // state when a write starts, never keep an unbounded queue of old copies.
 function writer(snapshot,write,onState){
  let requested=false,running=null;
  function request(){
   requested=true;onState(false);
   if(running)return running;
   running=Promise.resolve().then(async()=>{
    try{
     while(requested){
      requested=false;const item=snapshot();if(!item)continue;
      await write(item);
      if(!requested)onState(true);
     }
    }catch(error){onState(false,error);throw error;}
    finally{running=null;}
   });
   return running;
  }
  return {request,flush:()=>running||Promise.resolve()};
 }
 return {create,writer};
})();
if(typeof module!=="undefined")module.exports=NotesHistory;
