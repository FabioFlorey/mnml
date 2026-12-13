"use strict";
// Local recovery storage survives reloads and service interruptions.
/** Own recovery transactions, including durable deletion markers and bounded list previews. */
const NotesLocal=(()=>{
 let promise;
 // Capture once, since a pending write may finish after Android revoked the grant.
 let privateDocument=Boolean(window.PeaNative?.plannerUnlocked?.());
 /** Share an open attempt only until failure, version change or unexpected closure. */
 function open(){
  if(promise)return promise;
  const opening=new Promise(/** Initialize the existing schema without erasing recovery data. */ (resolve,reject)=>{
   const request=indexedDB.open("local-notes-recovery",1);
   request.onupgradeneeded=()=>{const db=request.result;for(const name of ["drafts","cache"])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:"key"});};
   request.onsuccess=/** Release this connection on upgrade and allow the next operation to reopen. */ ()=>{
    const db=request.result;
    /** Ignore late closes from an already replaced connection. */
    const release=()=>{if(promise===opening)promise=null;};
    db.onclose=release;
    db.onversionchange=/** Avoid blocking upgrades in another tab. */ ()=>{release();db.close();};
    resolve(db);
   };
   request.onerror=()=>reject(request.error);
  });
  promise=opening;
  opening.catch(/** Clear both synchronous and asynchronous open failures. */ ()=>{if(promise===opening)promise=null;});
  return opening;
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
 const pageAge=7*86400000,pageBudget=2*1024*1024;
 /** Restrict every eviction pass to disposable list data. */
 function pages(){return IDBKeyRange.bound("list:","list:\uffff");}
 /** Measure UTF-8 bytes for the query key and JSON result, excluding IDB implementation overhead. */
 function pageEntry(key,value,at=Date.now()){
  return {key,value,at,bytes:new TextEncoder().encode(key+JSON.stringify(value)).length};
 }
 /** Keep newest pages within a seven-day, two-MiB budget and drop legacy unbounded entries. */
 function trimPages(cache){
  const read=cache.getAll(pages());
  read.onsuccess=/** Apply oldest-first eviction in the same write transaction. */ ()=>{
   let used=0;
   const cutoff=Date.now()-pageAge;
   for(const entry of read.result.sort(/** Prefer more recent results. */ (a,b)=>b.at-a.at)){
    if(!entry.bytes||!(entry.at>=cutoff)||used+entry.bytes>pageBudget)cache.delete(entry.key);
    else used+=entry.bytes;
   }
  };
 }
 /** Return a live cached page only, cleaning expired search keys even during offline use. */
 async function readPage(key){
  const entry=await run("cache","readwrite",/** Prune before returning a fallback result. */ cache=>{
   trimPages(cache);
   return cache.get(key);
  });
  return entry?.at>=Date.now()-pageAge?entry.value:null;
 }
 /** Compare library rows using the same pinned priority, edit time and ID tie break as SQLite. */
 function compareRows(a,b,oldest){
  return b.pinned-a.pinned||(oldest?a.updated-b.updated:b.updated-a.updated)||(a.id<b.id?-1:a.id>b.id?1:0);
 }
 /** Rebuild contiguous cached pages after a committed edit. Search depends on server FTS.
  * Incomplete result windows are retained only when the new ordering is knowable.
  */
 function reconcilePages(cache,row){
  const request=cache.getAll(pages());
  request.onsuccess=/** Group page windows by their non-pagination filters. */ ()=>{
   const groups=new Map();
   for(const entry of request.result){
    cache.delete(entry.key);
    let query;
    try{query=JSON.parse(entry.key.slice(5));}catch{continue;}
    if(query.q||query.tag||!entry.at||!Array.isArray(entry.value?.notes))continue;
    const key=JSON.stringify({...query,offset:0});
    if(!groups.has(key))groups.set(key,new Map());
    groups.get(key).set(query.offset,entry);
   }
   for(const [key,group] of groups){
    const query=JSON.parse(key),first=group.get(0);
    if(!first||query.limit!==40)continue;
    const rows=[],entries=[];
    for(let i=0;group.has(i);i+=query.limit){
     const entry=group.get(i);
     entries.push(entry);rows.push(...entry.value.notes);
     if(entry.value.notes.length<query.limit)break;
    }
    const index=rows.findIndex(/** Locate the previous revision. */ item=>item.id===row.id);
    const matches=!row.reminderOnly&&(!query.pinned||row.pinned)&&
     (query.folder===undefined||query.folder===(row.folder||""));
    const partial=rows.length<first.value.total;
    if(partial&&(index<0&&row.revision!==1||index>=0&&(!matches||query.sort==="oldest")))continue;
    if(index>=0)rows.splice(index,1);
    if(matches){
     const {reminderOnly,...summary}=row;
     rows.push(summary);
     rows.sort(/** Apply the current sort within the cached window. */ (a,b)=>compareRows(a,b,query.sort==="oldest"));
    }
    const total=first.value.total+Number(!!matches)-Number(index>=0);
    for(let i=0;i<entries.length;i++){
     const entry=entries[i],start=i*query.limit;
     if(start&&start>=total)break;
     cache.put(pageEntry(entry.key,{total,notes:rows.slice(start,start+query.limit)},entry.at));
    }
   }
   trimPages(cache);
  };
 }
 /** Commit a safe value after checking both marker ranges. A supplied summary reconciles lists atomically. */
 async function put(store,key,value,summary=null){
  if(value?.private_note||window.PeaNative?.plannerUnlocked?.())privateDocument=true;
  if(privateDocument&&store==="cache"&&/^(state$|list:|note:|position:)/.test(key))return;
  await transaction(/** Serialize with permanent deletion and draft scrubbing. */ (tx,cache,drafts)=>{
   const audio=cache.getAll(markerRange()),notes=cache.getAll(noteRange());
   notes.onsuccess=/** Never restore a note or audio asset covered by a marker. */ ()=>{
    const deleted=new Set(notes.result.map(x=>x.value.id)),id=value?.payload?.id||value?.id;
    if(deleted.has(id)||value?.notes?.some(n=>deleted.has(n.id)))return;
    const ids=new Set(audio.result.map(x=>x.value.asset));
    if(store==="cache"&&key.startsWith("list:")){
     cache.put(pageEntry(key,value));trimPages(cache);
    }else{
     (store==="cache"?cache:drafts).put({key,value:clean(value,ids)});
     if(summary)reconcilePages(cache,summary);
    }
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
 // The recording store keeps large encoded chunks separate from committed note caches.
 const recordingEntries=()=>NotesRecordingStore.entries();
 const forgetRecordingNotes=ids=>NotesRecordingStore.forgetNotes(ids);

 return {
  put,readPage,clean,remember,recordingEntries,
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
