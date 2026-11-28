"use strict";
// Local recovery storage survives reloads and service interruptions.
const NotesLocal=(()=>{
 let promise;
 function open(){
  if(!promise)promise=new Promise((resolve,reject)=>{
   const request=indexedDB.open("local-notes-recovery",1);
   request.onupgradeneeded=()=>{const db=request.result;for(const name of ["drafts","cache"])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:"key"});};
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  return promise;
 }
 async function run(store,mode,fn){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(store,mode),req=fn(tx.objectStore(store));
   tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error("Local storage interrupted"));
  });
 }
 const markerKey=id=>"audio-deleted:"+id;
 const markerRange=()=>IDBKeyRange.bound("audio-deleted:","audio-deleted:\uffff");
 const noteMarker=id=>"note-deleted:"+id;
 const noteRange=()=>IDBKeyRange.bound("note-deleted:","note-deleted:\uffff");
 function clean(value,ids){
  if(!value)return value;
  if(value.payload){const payload=clean(value.payload,ids);return payload===value.payload?value:{...value,payload};}
  if(!Array.isArray(value.blocks))return value;
  const blocks=value.blocks.filter(b=>b.type!=="audio"||!ids.has(b.asset));
  const assets=(value.assets||[]).filter(a=>!ids.has(a.id));
  return blocks.length===value.blocks.length&&assets.length===(value.assets||[]).length?value:{...value,blocks,assets};
 }
 async function transaction(fn){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(["cache","drafts"],"readwrite");
   fn(tx,tx.objectStore("cache"),tx.objectStore("drafts"));
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error("Local storage interrupted"));
  });
 }
 async function put(store,key,value){
  await transaction((tx,cache,drafts)=>{
   const audio=cache.getAll(markerRange()),notes=cache.getAll(noteRange());
   notes.onsuccess=()=>{
    const deleted=new Set(notes.result.map(x=>x.value.id)),id=value?.payload?.id||value?.id;
    if(deleted.has(id)||value?.notes?.some(n=>deleted.has(n.id)))return;
    const ids=new Set(audio.result.map(x=>x.value.asset));
    (store==="cache"?cache:drafts).put({key,value:clean(value,ids)});
   };
  });
 }
 async function remember(item,pending=false,ack=null){
  await transaction((tx,cache,drafts)=>{
   const key=markerKey(item.asset),req=cache.get(key);
   req.onsuccess=()=>{
    const old=req.result?.value;
    cache.put({key,value:{id:item.id,asset:item.asset,pending:ack?false:pending||!!old?.pending}});
   };
   for(const store of [cache,drafts]){
    const req=store.openCursor();
    req.onsuccess=()=>{
     const cur=req.result;if(!cur)return;
     const value=cur.value.value;
     if(store===cache&&typeof cur.key==="string"&&cur.key.startsWith("list:")&&value?.notes?.some(n=>n.id===item.id))cur.delete();
     else{
      let next=clean(value,new Set([item.asset]));
      // Only rebase a draft when the server changed precisely its base revision.
      if(ack&&ack.revision!==ack.previous){
       const payload=next?.payload||next;
       if(payload?.id===item.id&&payload.revision===ack.previous){
        const updated={...payload,revision:ack.revision};
        next=next.payload?{...next,payload:updated}:updated;
       }
      }
      if(next!==value)cur.update({...cur.value,value:next});
     }
     cur.continue();
    };
   }
  });
 }
 // The recording spool is separate from cached notes because its Blobs
 // may be much larger than the text/editor state. Delete it on note removal.
 function recordingStore(){
  return new Promise((resolve,reject)=>{
   const r=indexedDB.open("pea-recording-spool",1);
   r.onupgradeneeded=()=>{r.result.createObjectStore("recordings",{keyPath:"id"});r.result.createObjectStore("chunks");};
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
 }
 async function recordingEntries(){
  const db=await recordingStore();
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction("recordings","readonly"),r=tx.objectStore("recordings").getAll();
   tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
 }
 async function forgetRecordingNotes(ids){
  const wanted=new Set(ids),db=await recordingStore();
  try{await new Promise((resolve,reject)=>{
   const tx=db.transaction(["recordings","chunks"],"readwrite"),records=tx.objectStore("recordings"),chunks=tx.objectStore("chunks"),r=records.openCursor();
   r.onsuccess=()=>{const cur=r.result;if(!cur)return;if(wanted.has(cur.value.note)){
    chunks.delete(IDBKeyRange.bound([cur.key,0],[cur.key,Number.MAX_SAFE_INTEGER]));cur.delete();
   }cur.continue();};
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
 }
 return {
  put,clean,remember,recordingEntries,
  markers:async()=>(await run("cache","readonly",s=>s.getAll(markerRange()))).map(x=>x.value),
  noteMarkers:async()=>(await run("cache","readonly",s=>s.getAll(noteRange()))).map(x=>x.value.id),
  allowRestoredNotes:ids=>transaction((tx,cache)=>{for(const id of ids)cache.delete(noteMarker(id));}),
  get:async(store,key)=>(await run(store,"readonly",s=>s.get(key)))?.value,
  all:async store=>(await run(store,"readonly",s=>s.getAll())).map(x=>x.value),
  remove:(store,key)=>run(store,"readwrite",s=>s.delete(key)),
  clear:store=>store!=="cache"?run(store,"readwrite",s=>s.clear()):transaction((tx,cache)=>{
   const req=cache.openCursor();req.onsuccess=()=>{const cur=req.result;if(!cur)return;if(!String(cur.key).startsWith("audio-deleted:")&&!String(cur.key).startsWith("note-deleted:"))cur.delete();cur.continue();};
  }),
  forgetNotes:async ids=>{await transaction((tx,cache,drafts)=>{
   const removed=new Set(ids);
   for(const id of removed){cache.put({key:noteMarker(id),value:{id}});cache.delete("note:"+id);}
   for(const store of [cache,drafts]){
    const keys=store===cache?IDBKeyRange.bound("list:","list:\uffff"):null;
    const req=store.openCursor(keys);
    req.onsuccess=()=>{const cur=req.result;if(!cur)return;
     const value=cur.value.value;
     if(store===cache?value?.notes?.some(n=>removed.has(n.id)):removed.has(value?.payload?.id))cur.delete();
     cur.continue();
    };
   }
  });await forgetRecordingNotes(ids);}
 };
})();
