"use strict";
// Immutable, origin-private temporary files for audio/video revisions.
// The current editor owns one reference to each revision. Exports and
// operations pin their inputs independently. Never modify a live file.
const MediaSpool=(()=>{
 const records=new WeakMap(),MAX=128*1024*1024;
 let startup=null,session=null,unlock=null,closed=false;
 const prefix="mnml-media-";
 async function directory(){
  if(!startup)startup=(async()=>{
   if(!navigator.storage?.getDirectory||!navigator.locks?.request||!globalThis.FileSystemFileHandle?.prototype.createWritable)return null;
   try{
    const root=await navigator.storage.getDirectory(),name=prefix+crypto.randomUUID();
    let acquired;
    const locked=new Promise(resolve=>acquired=resolve);
    navigator.locks.request(name,async()=>{acquired();await new Promise(resolve=>unlock=resolve);}).catch(()=>acquired(false));
    if(await locked===false)return null;
    if(closed){unlock?.();return null;}
    const dir=await root.getDirectoryHandle(name,{create:true});
    session={root,name,dir};
    // Delete abandoned directories only while holding their exclusive
    // lock; a separate open editor must never lose its files.
    for await(const [key,handle] of root.entries()){
     if(handle.kind!=="directory"||key===name||!/^mnml-media-[0-9a-f-]{36}$/.test(key))continue;
     navigator.locks.request(key,{ifAvailable:true},async lock=>{
      if(lock)await root.removeEntry(key,{recursive:true}).catch(()=>{});
     }).catch(()=>{});
    }
    return session;
   }catch{unlock?.();return null;}
  })();
  return startup;
 }
 function retain(blob){const r=records.get(blob);if(r)r.refs++;return blob;}
 function release(blob){
  const r=records.get(blob);if(!r)return;
  if(--r.refs>0)return;
  records.delete(blob);r.dir.removeEntry(r.name).catch(()=>{});
 }
 function isDisk(blob){return records.has(blob);}
 async function write(source,name,type,limit,signal,expected){
  signal?.throwIfAborted();
  const storage=await directory();
  signal?.throwIfAborted();
  if(!storage)return null;
  if(closed)throw new DOMException("Editor closed","AbortError");
  const key=crypto.randomUUID(),handle=await storage.dir.getFileHandle(key,{create:true});
  let writer,reader,done=false,abort;
  try{
   writer=await handle.createWritable();
   signal?.throwIfAborted();reader=source.getReader();
   abort=()=>reader.cancel().catch(()=>{});
   signal?.addEventListener("abort",abort,{once:true});
   let size=0;
   while(true){
    signal?.throwIfAborted();
    if(closed)throw new DOMException("Editor closed","AbortError");
    const {value,done:end}=await reader.read();
    signal?.throwIfAborted();
    if(end)break;
    size+=value.byteLength;
    if(size>limit)throw Error("Media exceeds processing size limit.");
    await writer.write(value);
   }
   if(!size||expected!==null&&size!==expected)throw Error("Incomplete media file.");
   await writer.close();writer=null;
   signal?.throwIfAborted();if(closed)throw new DOMException("Editor closed","AbortError");
   const disk=await handle.getFile();
   if(disk.size!==size)throw Error("Incomplete temporary media file.");
   const file=new File([disk],name,{type});
   records.set(file,{dir:storage.dir,name:key,refs:1});done=true;return file;
  }finally{
   if(abort)signal?.removeEventListener("abort",abort);
   if(reader){if(!done)await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(writer)await writer.abort().catch(()=>{});
   if(!done)await storage.dir.removeEntry(key).catch(()=>{});
  }
 }
 async function copy(file,limit=MAX,signal){
  if(!file?.size||file.size>limit)throw Error("Media exceeds processing size limit.");
  if(isDisk(file))return retain(file);
  const disk=await write(file.stream(),file.name||"media",file.type,limit,signal,file.size);
  if(disk)return disk;
  // Older WebViews: preserve previous picker ownership behavior.
  signal?.throwIfAborted();const bytes=await file.arrayBuffer();signal?.throwIfAborted();
  if(bytes.byteLength!==file.size)throw Error("Incomplete media file.");
  return new File([bytes],file.name||"media",{type:file.type});
 }
 async function response(res,name="media",limit=MAX,signal){
  const type=(res.headers.get("Content-Type")||"application/octet-stream").split(";")[0].trim();
  const declared=res.headers.get("Content-Length"),expected=declared===null?null:Number(declared);
  if(expected!==null&&(!Number.isSafeInteger(expected)||expected<1||expected>limit))throw Error("Media exceeds processing size limit.");
  if(res.body){
   const disk=await write(res.body,name,type,limit,signal,expected);
   if(disk)return disk;
  }
  signal?.throwIfAborted();const blob=await res.blob();signal?.throwIfAborted();
  if(!blob.size||blob.size>limit||expected!==null&&blob.size!==expected)throw Error("Incomplete or oversized media file.");
  return new File([blob],name,{type});
 }
 // Best-effort immediate cleanup; the next session reclaims abandoned
 // directories under the lock after a renderer/process termination.
 window.addEventListener("pagehide",()=>{
  closed=true;
  if(session)session.root.removeEntry(session.name,{recursive:true}).catch(()=>{}).finally(()=>unlock?.());
  else unlock?.();
 },{once:true});
 return {copy,response,retain,release,isDisk};
})();
