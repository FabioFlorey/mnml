"use strict";
// One IndexedDB schema and transaction owner for encoded recording chunks.
const NotesRecordingStore=(()=>{
 let pending=null;
 function open(){
  if(!pending)pending=new Promise((resolve,reject)=>{
   const request=indexedDB.open("pea-recording-spool",1);
   request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains("recordings"))db.createObjectStore("recordings",{keyPath:"id"});if(!db.objectStoreNames.contains("chunks"))db.createObjectStore("chunks");};
   request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();pending=null;};resolve(db);};
   request.onerror=()=>{pending=null;reject(request.error);};
  });
  return pending;
 }
 async function transaction(stores,mode,fn){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,mode);
   tx.onabort=()=>reject(tx.error||Error("Recording storage unavailable"));
   try{const req=fn(tx);tx.oncomplete=()=>resolve(req?.result);}
   catch(error){tx.abort();reject(error);}
  });
 }
 const range=id=>IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]);
 function remove(tx,id){tx.objectStore("chunks").delete(range(id));tx.objectStore("recordings").delete(id);}
 return {
  transaction,
  entries:()=>transaction("recordings","readonly",tx=>tx.objectStore("recordings").getAll()),
  forget:id=>transaction(["recordings","chunks"],"readwrite",tx=>remove(tx,id)),
  read:async id=>new Blob(await transaction("chunks","readonly",tx=>tx.objectStore("chunks").getAll(range(id))),{type:"audio/webm"}),
  forgetNotes:ids=>transaction(["recordings","chunks"],"readwrite",tx=>{
   const wanted=new Set(ids),request=tx.objectStore("recordings").openCursor();
   request.onsuccess=()=>{const cursor=request.result;if(!cursor)return;if(wanted.has(cursor.value.note))remove(tx,cursor.key);cursor.continue();};
  })
 };
})();
