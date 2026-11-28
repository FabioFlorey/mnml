"use strict";
const LocalBackup=(()=>{
 async function request(app,action,options={}){
  const response=await fetch("/api/"+app.toLowerCase()+"/"+action,{
   method:"POST",cache:"no-store",...options,
   headers:{["X-Local-"+app]:"1",...options.headers}
  });
  if(!response.ok){
   const result=await response.json().catch(()=>({}));
   throw Error(result.error||"Backup operation failed");
  }
  return response;
 }
 async function save(app){
  const response=await request(app,"backup_file");
  return AppUI.download(await response.blob(),app.toLowerCase()+"-backup.json");
 }
 async function restore(app,file){
  const response=await request(app,"restore_file",{
   headers:{"Content-Type":"application/json","X-Confirm-Restore":"1"},body:file
  });
  return response.json();
 }
 return {save,restore};
})();
