
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {auditFixture} from "./browser-fixture.mjs";
const output=process.argv[2]||await fs.mkdtemp(path.join(os.tmpdir(),"mnml-planner-entry-"));
const f=await auditFixture(`window.entrySignals=[];window.entryRequests=[];window.PeaNative={plannerListReady:url=>entrySignals.push({url,ready:document.body.dataset.notesReady,fonts:document.fonts.status,hidden:document.querySelector("#note-list").hasAttribute("data-initializing"),rows:document.querySelectorAll(".note-row").length})};if(location.pathname.startsWith("/planner/")){
 const request=fetch.bind(window);
 window.fetch=async (url,options)=>{
  const op=String(url).split("/").at(-1);
  if(["deleted_audio","delete_audio","state","list"].includes(op)){
   const event={op,start:performance.now()};entryRequests.push(event);
   await new Promise(r=>setTimeout(r,350));
   try{return await request(url,options);}finally{event.end=performance.now();}
  }
  return request(url,options);
 };
}`,output);
const shape=`(()=>{const bounds=s=>{const n=document.querySelector(s),r=n?.getBoundingClientRect();return n?{visible:r.height>0,top:r.top,height:r.height}:null};return {toolbar:bounds(".notes-toolbar"),sort:bounds(".notes-sort-strip"),listTop:bounds("#note-list").top,rows:document.querySelectorAll(".note-row").length,createParent:document.querySelector("#new-note").parentElement.className};})()`;
try{
 await f.go("/planner/");
 await f.until("document.querySelectorAll('.note-row').length===2","Fixture records");
 const folder=await f.ev("state.folders[0].id");
 for(const width of [320,393,900]){
  await f.send("Emulation.setDeviceMetricsOverride",{width,height:873,deviceScaleFactor:1,mobile:width<600});
  for(const [route,alternate,count] of [["/planner/",false,2],["/planner/?scope=pinned",false,1],["/planner/search/?q=fixture",true,2],["/planner/?folder="+folder,true,1]]){
   await f.go(route);
   const before=await f.ev(shape);
   assert.equal(before.rows,0,route+" tested before delayed data");
   assert.equal(await f.ev("document.querySelector('#note-list').hasAttribute('data-initializing')"),true);
   assert.deepEqual(await f.ev("entrySignals"),[]);
   assert.equal(before.toolbar.visible,!alternate,route+" global toolbar");
   assert.equal(before.sort.visible,alternate,route+" alternate toolbar");
   await f.until("document.querySelectorAll('.note-row').length==="+count,"Loaded "+route);
   await f.until("entrySignals.length===1","One ready frame "+route);
   const after=await f.ev(shape);
   assert.deepEqual(await f.ev("entrySignals[0]"),{url:f.origin+route,ready:"true",fonts:"loaded",hidden:false,rows:count});
   assert.deepEqual({...before,rows:count},after,route+" layout remains stable at "+width+"px");
   const reads=await f.ev("entryRequests");
   assert.deepEqual(reads.map(x=>x.op).sort(),["deleted_audio","list","state"],"No duplicate startup read");
   assert.ok(Math.max(...reads.map(x=>x.start))<Math.min(...reads.map(x=>x.end)),"Independent reads overlap");

  }
 }
 // Pending erasure must finish before fetching the visible collection.
 await f.go("/planner/");
 await f.until("entrySignals.length===1","Collection loaded");
 await f.ev("NotesLocal.remember({id:document.querySelector('.note-row').dataset.id,asset:crypto.randomUUID()},true)");
 await f.go("/planner/");
 await f.until("entrySignals.length===1","Pending erasure reconciled");
 let reads=await f.ev("entryRequests");
 assert.deepEqual(reads.map(x=>x.op),["deleted_audio","delete_audio","state","list"]);
 assert.ok(reads[2].start>=reads[1].end&&reads[3].start>=reads[1].end);
 assert.equal(await f.ev("NotesLocal.markers().then(m=>m.some(x=>x.pending))"),false);
 // A deletion on the server that this page has not seen invalidates the
 // speculative responses, even if they were fetched before its tombstone.
 const removed=await f.ev("document.querySelector('.note-row').dataset.id");
 await f.ev("AppUI.request('Planner','delete',{id:"+JSON.stringify(removed)+"})");
 await f.go("/planner/");
 await f.until("entrySignals.length===1","Remote erasure reconciled");
 reads=await f.ev("entryRequests");
 assert.equal(reads.filter(r=>r.op==="list").length,2,"Refetch after newly learned deletion");
 assert.equal(reads.filter(r=>r.op==="state").length,2,"Refresh counts after newly learned deletion");
 assert.equal(await f.ev("document.querySelectorAll('.note-row').length"),1);
 assert.equal(await f.ev("[...document.querySelectorAll('.note-row')].some(n=>n.dataset.id==="+JSON.stringify(removed)+")"),false);
 assert.deepEqual(f.errors,[]);
 console.log("PASS: 12 parallel-read entry transitions, stable geometry and deletion recovery ordering.");
}finally{await f.close();if(!process.argv[2])await fs.rm(output,{recursive:true,force:true});}
