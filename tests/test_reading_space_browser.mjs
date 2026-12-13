import assert from "node:assert/strict";
import os from "node:os";
import {auditFixture} from "./browser-fixture.mjs";

const f=await auditFixture("window.PeaNative={nfcAvailable:()=>true,readNfc:()=>{},stopNfc:()=>{}}",os.tmpdir());
const {send,ev,go,until}=f;
const rect=s=>ev(`document.querySelector(${JSON.stringify(s)}).getBoundingClientRect().toJSON()`);
const click=s=>ev(`document.querySelector(${JSON.stringify(s)}).click()`);
try{
 await send("Emulation.setFocusEmulationEnabled",{enabled:true});
 await go("/planner/");
 await until("!!document.querySelector('.note-row')","Notes loaded");
 await ev("localStorage.setItem('rss-unread','false')");
 const folder=await ev("state.folders[0].id");
 for(const lines of [["Buy milk"],["Travel","Book tickets"]]){
  const blocks=lines.map(text=>({type:"text",runs:[{text,marks:[]}]}));
  await ev(`api("save",{id:crypto.randomUUID(),revision:0,title:"",folder:${JSON.stringify(folder)},blocks:${JSON.stringify(blocks)}})`);
 }
 for(const lang of ["en","it"]){
  if(lang==="it"){await ev("PeaLanguage.select('it')");await until("typeof PeaLanguage!=='undefined'&&PeaLanguage.current()==='it'&&document.readyState==='complete'","Italian reload");}
  await go("/planner/?folder="+encodeURIComponent(folder));
  await until("document.querySelectorAll('.note-row').length===3","Scoped notes");
  const rows=await ev(`Object.fromEntries([...document.querySelectorAll('.note-row')].map(r=>[r.querySelector('a').innerText,[r.querySelector('p')?.innerText||'',r.querySelector('.note-meta').children.length,r.getBoundingClientRect().height]]))`);
  assert.deepEqual(rows["Buy milk"].slice(0,2),["",1]);
  assert.deepEqual(rows.Travel.slice(0,2),["Book tickets",1]);
  console.log(lang,"one-line note",rows["Buy milk"][2]);
  await go("/planner/");
  await until("!!document.querySelector('.note-meta .planner-meta-folder')","Mixed list retains folder");
  await go("/device/");
  await click('button[data-panel="storage-section"]');
  await until("document.querySelector('#storage-capacity').textContent.startsWith(tr('Total'))","Labeled capacity");
  assert.equal(await ev("document.querySelector('#storage-capacity').textContent.includes(document.querySelector('#disk-used-text').textContent)"),false);
  for(const [width,height] of [[740,360],[873,393],[320,640]]){
   await send("Emulation.setDeviceMetricsOverride",{width,height,mobile:true,deviceScaleFactor:1});
   await go("/rss/category/?category=Folder");
   await until("!!document.querySelector('#articles article')","RSS folder");
   const listTop=(await rect("#articles")).top;
   if(width>height)assert.ok(listTop<=165,width+"×"+height+" list top "+listTop+" px exceeds 165 px");
   await go("/rss/article/?id=1");
   await until("!!document.querySelector('h1.rss-detail-title')","Reader headline");
   await ev("detail.title='City to extend weekend train service on three regional lines starting in January'; renderArticle();document.fonts.ready.then(()=>true)");
   const bodyTop=(await rect(".rss-detail-content p")).top;
   assert.ok(height-bodyTop>=130,width+"×"+height+" body space "+(height-bodyTop)+" px below 130 px");
   await click("#reader-actions summary");
   const menu=await rect("#reader-actions .app-menu-panel");
   assert.ok(menu.left>=0&&menu.right<=width&&menu.bottom<=height,JSON.stringify(menu));
   assert.equal(await ev("document.querySelectorAll('#reader-actions details[open] .rss-translation-actions a').length"),3);
   await ev("peaBack()");
   assert.equal(await ev("document.querySelector('#reader-actions details').open"),false);
   await go("/nfc/");
   await ev('peaNfcEvent("result",JSON.stringify({uid:"01",kind:"NFC-A",info:"Fixture"}))');
   assert.equal(await ev("document.querySelector('#read').innerText.split('NFC-A').length"),2);
   assert.equal(await ev("document.querySelector('#scan-help').hidden"),true);
   const result=await rect("#read-actions");
   assert.ok(result.bottom<height&&result.top<(await rect("#continuous")).top);
   await ev('peaNfcEvent("scan",JSON.stringify({uid:"02",kind:"NFC-B",info:"Fixture 2"})); document.querySelector(".nfc-read-content").scrollTop=9999');
   const stop=await rect("#read-stop");
   assert.ok(stop.height>=44&&stop.top>=0&&stop.bottom<=height);
   await ev('peaNfcEvent("error","Error")');
   assert.equal(await ev("document.querySelector('#scan-help').hidden"),false);
   const space=[];
   for(const mode of ["write","emulate"]){
    await click("button[data-view="+mode+"]");
    await until(`document.querySelector('[data-view=${mode}]').getAttribute('aria-current')==='page'`,mode);
    const field=await rect("#ndef-text"),clip=await rect(".nfc-compose-content");
    const visible=Math.min(field.bottom,clip.bottom)-Math.max(field.top,clip.top);
    assert.ok(visible>=100,mode+" "+visible);
    space.push(visible);
   }
   if(width>height){
    await ev("document.querySelector('#ndef-text').focus()");
    await send("Emulation.setDeviceMetricsOverride",{width,height:170,mobile:true,deviceScaleFactor:1});
    const field=await rect("#ndef-text"),clip=await rect(".nfc-compose-content");
    assert.ok(Math.min(field.bottom,clip.bottom)-Math.max(field.top,clip.top)>=80,"Keyboard leaves room to type");
    await send("Emulation.setDeviceMetricsOverride",{width,height,mobile:true,deviceScaleFactor:1});
    assert.ok((await rect(".nfc-nav")).height>=44,"Navigation returns after keyboard dismissal");
   }
   console.log(lang,width,height,{listTop,bodyTop,resultTop:result.top,space});
  }
 }
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.outside,[]);
}finally{await f.close();}
