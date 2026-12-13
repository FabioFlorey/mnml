// Synthetic local requests and a private Chromium profile exercise the audit regressions.
import assert from "node:assert/strict";
import os from "node:os";
import {auditFixture} from "./browser-fixture.mjs";

const f=await auditFixture(`
 window.PeaNative={};
 if(sessionStorage.failOpen){
  const open=indexedDB.open.bind(indexedDB);
  indexedDB.open=(...args)=>{
   if(args[0]==="local-notes-recovery"){
    delete sessionStorage.failOpen;
    indexedDB.open=open;
    throw Error("Transient recovery error");
   }
   return open(...args);
  };
 }
 const realFetch=window.fetch.bind(window);
 window.fetch=async (url,options)=>{
  const op=String(url).split("/").pop();
  if(op===sessionStorage.failure)
   return new Response(JSON.stringify({error:"Fixture unavailable"}),{status:503});
  if(op==="save"&&window.delayCopy){
   window.copies=(window.copies||0)+1;
   await new Promise(resolve=>window.releaseCopy=resolve);
  }
  return realFetch(url,options);
 };
`,os.tmpdir());
const {go,ev,until,origin,send}=f;
try{
 const asset=await fetch(origin+"/shared/base.css");
 const tag=asset.headers.get("etag");
 assert.ok(tag);
 await asset.arrayBuffer();
 const cached=await fetch(origin+"/shared/base.css",{headers:{"If-None-Match":tag}});
 assert.equal(cached.status,304);
 assert.equal(await cached.text(),"");

 await go("/planner/");
 await until("listInitialized","Load the synthetic library");
 const route=await ev("document.querySelector('.note-row a').getAttribute('href')");
 await ev("sessionStorage.failOpen='once'");
 await go(route);
 await until("!document.querySelector('#retry-editor').hidden","Transient database failure");
 assert.deepEqual(await ev("NotesLocal.markers()"),[],"Next read reopens recovery storage");
 await ev("sessionStorage.failure='deleted_audio'");
 await go(route);
 await until("!document.querySelector('#retry-editor').hidden","Visible startup failure");
 assert.ok(await ev("!ready&&$('title').disabled&&$('editor').inert"));
 await ev("delete sessionStorage.failure");
 await go(route);
 await until("ready","Recovery reopens the saved note");
 await ev("$('title').value='Revised';$('title').dispatchEvent(new Event('input'));$('save-note').click()");
 await until("!dirty&&!saving&&note.title==='Revised'","Commit revised title");
 await ev("sessionStorage.failure='list'");
 await go("/planner/");
 await until("listInitialized","Serve the reconciled cache");
 assert.ok(await ev("$('status').textContent.includes('Cached results')&&$('note-list').textContent.includes('Revised')"));
 await go("/planner/search/?q=missing");
 await until("document.body.dataset.notesReady==='true'","Display list error");
 assert.ok(await ev("$('status').textContent.includes('Fixture unavailable')&&!$('note-list').textContent.includes('No notes.')"));
 await ev("delete sessionStorage.failure");
 await go(route);
 await until("ready","Open the shared revision");
 await ev("api('save',{...snapshot(),title:'Other'}).then(()=>true)");
 await ev("$('title').value='Mine';$('title').dispatchEvent(new Event('input'));$('save-note').click()");
 await until("conflict&&!!document.querySelector('.app-question[open]')","Detect revision conflict");
 await ev("document.querySelector('.app-question').close();$('page-actions').click();window.delayCopy=true;$('copy-draft').click();$('copy-draft').click()");
 await until("!!window.releaseCopy","Delay conflict copy");
 await ev("$('page-menu').close();$('title').value='Later';$('title').dispatchEvent(new Event('input'));releaseCopy()");
 await until("!copying&&!conflict","Rebase newer edits");
 assert.deepEqual(await ev("[copies,dirty,$('title').value,note.title]"),[1,true,"Later","Mine (copy)"]);
 await ev("window.delayCopy=false;$('save-note').click()");
 await until("!saving&&!dirty&&note.title==='Later'","Save newer edits on the copy");
 assert.equal(await ev("api('get',{id:"+JSON.stringify(route.split('id=')[1])+"}).then(x=>x.title)"),"Other");

 // Insert a local photoset using the same multiple-file event as the system picker.
 await go("/planner/edit/");
 await until("ready","New note accepts photo groups");
 await ev(`(async()=>{
  NoteBlocks.captureInsertion().insert([{type:"h1",runs:[{text:"Arrival",marks:[]}]}]);
  $("add-block").click();
  document.querySelector("[data-block-choice=image]").click();
  document.querySelector('.block-menu [aria-label="Photo group"]').click();
  $("image-file").click=()=>{};
  document.querySelector('.block-menu [data-layout="photoset"]').click();
  const files=new DataTransfer();
  for(const [w,h] of [[120,60],[60,120]]){
   const c=document.createElement("canvas");c.width=w;c.height=h;
   const blob=await new Promise(resolve=>c.toBlob(resolve));
   files.items.add(new File([blob],"fixture.png",{type:blob.type}));
  }
  $("image-file").files=files.files;$("image-file").dispatchEvent(new Event("change"));
 })()`);
 await until("document.querySelectorAll('.note-photos img').length===2","Grouped files");
 await ev("$('save-note').click()");
 await until("!dirty&&!saving&&note.revision>0","Commit the photoset");
 const story=await ev("location.pathname+location.search");
 await go(story);
 await until("ready&&document.querySelectorAll('.note-photos img').length===2&&[...document.querySelectorAll('.note-photos img')].every(i=>i.naturalWidth)","Restore grouped assets");
 const heights=await ev("[...document.querySelectorAll('.note-photos img')].map(img=>img.getBoundingClientRect().height)");
 assert.ok(heights[0]>10&&Math.abs(heights[0]-heights[1])<1,"Natural proportions share a row height");
 await ev("document.querySelector('.note-contents summary').click()");
 await until("document.querySelectorAll('.note-markers button').length===2","Photo markers under heading");
 assert.equal(await ev("document.querySelector('.note-chapter').textContent"),"Arrival");
 await ev("document.querySelector('.note-markers button').click()");
 assert.equal(await ev("document.querySelector('.note-contents').open"),false);
 assert.equal(await ev("dirty"),false,"Outline navigation never edits the document");

 await go("/points/");
 await until("!!document.querySelector('.point-row')","Point library");
 assert.equal(await ev("AppUI.request('Planner','points_list',{folder:''}).then(r=>r.points.some(p=>'latitude' in p))"),false);
 await ev("document.querySelector('.point-row button:nth-of-type(2)').click()");
 assert.equal(await ev("document.querySelector('dialog[open] input').getAttribute('aria-label')"),"Folder name");

 await go("/media/");
 assert.deepEqual(await ev(`(async()=>{
  const canvas=document.createElement("canvas");
  canvas.width=16385;canvas.height=2;
  const blob=await new Promise(resolve=>canvas.toBlob(resolve));
  let decodes=0;
  const decode=HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode=async()=>{decodes++};
  try{return [await MediaImports.image(new File([blob],"wide.png",{type:blob.type})),decodes]}
  finally{HTMLImageElement.prototype.decode=decode}
 })()`),[false,0],"Reject oversized rasters before decode");
 await ev(`(async()=>{
  const canvas=document.createElement("canvas");
  canvas.width=450;canvas.height=255;
  const blob=await new Promise(resolve=>canvas.toBlob(resolve));
  return MediaImports.image(new File([blob],"sample.png",{type:blob.type}));
 })()`);
 await ev("document.querySelector('#crop-preview').focus()");
 await send("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"ArrowLeft",code:"ArrowLeft",modifiers:2,windowsVirtualKeyCode:37});
 assert.equal(await ev("document.querySelector('#image-status').textContent"),"449 × 255 px");
 assert.equal(await ev("window.dispatchEvent(new Event('beforeunload',{cancelable:true}))"),false);
 assert.deepEqual(f.errors,[]);
 console.log("PASS: cache validators, failed loads, committed rows, conflict copies, folder queries and keyboard crop");
}finally{await f.close();}
