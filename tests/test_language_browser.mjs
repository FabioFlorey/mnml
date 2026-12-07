// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-appearance-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,server
from apps.planner import backend as notes
from apps.rss import backend as rss
root=pathlib.Path(sys.argv[1])
notes.DB=root/'notes.sqlite3';rss.DB=root/'rss.sqlite3'
import uuid
notes.action("folder",{"operation":"add","name":"Folder"})
folder=notes.state()["folders"][0]["id"]
n=notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Pinned fixture","folder":folder,"blocks":[{"type":"text","runs":[{"text":"Save","marks":[]}]}]})
notes.action("pin",{"id":n["id"],"pinned":True})
notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Unfiled fixture","blocks":[{"type":"text","runs":[{"text":"Close","marks":[]}]}]})

rss.action("preferences",{"foreground":0,"background":0,"images":0})
rss.save_feed({"url":"https://example.invalid/feed","title":"Settings","category":"Folder"})
with rss.db() as c:c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) SELECT id,'example','Save','https://example.invalid/article','Close',1,1 FROM feeds")
for path,name in [("/nfc/","index.html"),("/nfc/nfc.js","nfc.js"),("/nfc/nfc.css","nfc.css")]:
 server.PUBLIC[path]=server.ROOT/"android"/"assets"/"nfc"/name
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(http.server_port,flush=True)
http.serve_forever()`,dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
let browser,ws;
try{
 const port=await Promise.race([new Promise((resolve,reject)=>{server.stdout.once("data",data=>resolve(Number(data.toString().trim())));server.once("error",reject);server.once("exit",()=>reject(Error("Test server exited")));}),sleep(8000).then(()=>{throw Error("Server startup timeout");})]);
 const origin="http://127.0.0.1:"+port;
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;
 for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Browser did not start");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map(),errors=[],outside=[];
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}else if(x.method==="Runtime.exceptionThrown")errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text);else if(x.method==="Network.requestWillBeSent"&&/^https?:/.test(x.params.request.url)&&!x.params.request.url.startsWith(origin+"/"))outside.push(x.params.request.url);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await send("Runtime.enable");await send("Network.enable");await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 const until=async(expression,message)=>{for(let i=0;i<150;i++){if(await ev(expression))return;await sleep(40);}throw Error(message);};
 const go=async path=>{await send("Page.navigate",{url:origin+path});await until("typeof PeaLanguage!=='undefined'&&document.readyState==='complete'","Load "+path);await sleep(100);};
 await go("/settings/");
 assert.equal(await ev("PeaLanguage.current()"),"en");
 await ev("document.querySelector('[data-section=language]').click();document.querySelector('[data-language=it]').click()");
 await until("typeof PeaLanguage!=='undefined'&&PeaLanguage.current()==='it'&&document.readyState==='complete'","Italian preference");
 assert.equal(await ev("document.documentElement.lang"),"it");
 assert.equal(await ev("document.querySelector('[data-language=it]').getAttribute('aria-pressed')"),"true");
 assert.equal(await ev("document.querySelector('h2').textContent"),"Lingua");
 const themeCalls=await ev(`(()=>{const calls=[];window.PeaNative={setTheme:(...args)=>calls.push(args)};PeaAppearance.savePalette("#243544","#ffe080");PeaAppearance.select("monochrome");PeaAppearance.reset();delete window.PeaNative;return calls})()`);
 assert.ok(themeCalls.some(args=>args[0]==="custom"&&args[1]==="#243544"&&args[2]===false&&args[3]==="#ffe080"&&args[4]==="it"),"Custom native dialog appearance payload");
 assert.ok(themeCalls.some(args=>args[0]==="monochrome"&&args[1]==="#000000"&&args[3]==="#ffffff"&&args[4]==="it"),"Monochrome native dialog appearance payload");
 assert.equal(await ev("tr('Mark all articles as read?')"),"Segnare tutti gli articoli come letti?");

 const navLayout=async(lang)=>{
  await send("Emulation.setDeviceMetricsOverride",{width:320,height:640,deviceScaleFactor:1,mobile:true});
  for(const [path,count] of [["/planner/",5],["/planner/folders/",5],["/planner/reminders/",5],["/planner/search/",5],["/planner/settings/",5],["/planner/calendar/",5],["/planner/tasks/",5],["/planner/projects/",5],["/rss/",5],["/rss/category/?category=Folder",5],["/rss/settings/",5],["/codes/",3],["/nfc/",4]]){
   await go(path);
   await ev("document.fonts.ready.then(()=>true)");
   assert.equal(await ev("document.documentElement.lang"),lang,path);
   if(path.startsWith("/planner/")){
    assert.equal(await ev("document.querySelectorAll('main>nav').length"),1,"Single section navigation "+path);
    assert.equal(await ev("document.querySelector('#note-scope')"),null,"No old Notes navigation row");
    assert.equal(await ev("document.querySelectorAll('#planner-settings').length"),1,"Common settings action "+path);
    const notesScope=["/planner/","/planner/folders/","/planner/search/"].includes(path);
    assert.equal(await ev("!!document.querySelector('#notes-view-menu')"),notesScope,"Notes-only menu "+path);
    assert.equal(await ev("document.querySelectorAll('.planner-section-nav [aria-current=page]').length"),path==="/planner/settings/"?0:1,"Single current section "+path);
    if(path==="/planner/settings/")assert.equal(await ev("document.querySelector('#planner-settings').getAttribute('aria-current')"),"page");
   }

   assert.equal(await ev(`(()=>{const links=[...document.querySelectorAll("main>.app-nav>:is(a,button)")];return links.length===${count}&&links.every(a=>{const r=a.getBoundingClientRect(),icon=a.querySelector(".fa-icon");return icon&&a.getAttribute("aria-label")&&a.classList.contains("icon-only")&&!a.querySelector(".nav-label")&&[...a.childNodes].every(n=>n===icon||n.nodeType===1&&n.hasAttribute("data-icon-count")||n.nodeType===3&&!n.textContent.trim())&&r.height>=44&&r.width>=44})&&document.documentElement.scrollWidth<=innerWidth+1})()`),true,"Icon-only accessible navigation "+lang+" "+path);
  }
  await go("/planner/?scope=pinned");
  await until("document.querySelectorAll('#note-list .note-row').length===1","Pinned fixture list");
  assert.equal(await ev("document.querySelector('#notes-view-menu [aria-current=page]').dataset.noteView"),"all");
  assert.equal(await ev("document.querySelector('#note-filters [aria-current=page]').dataset.noteFilter"),"pinned");
  assert.equal(await ev("(()=>{const links=[...document.querySelectorAll('#note-filters :is(a,button)')];return links.length===3&&links.every((a,i)=>a.classList.contains('icon-only')&&a.querySelector('.fa-'+['list','thumbtack','folder'][i])&&a.getAttribute('aria-label')&&!a.querySelector('[data-icon-count]')&&[...a.childNodes].every(n=>n.nodeType===1||!n.textContent.trim())&&a.getBoundingClientRect().height>=44&&a.getBoundingClientRect().width>=44)})()"),true,"Notes filter icons, no badges and accessible targets");

  assert.equal(await ev("(()=>{const a=[...document.querySelectorAll('.notes-toolbar a,.notes-toolbar button')];const r=a.map(x=>x.getBoundingClientRect());return a.length===5&&r.every(x=>x.height>=44&&x.width>=44&&Math.abs(x.top-r[0].top)<1)&&!!a[3].querySelector('.fa-file-circle-plus')&&!!a[4].querySelector('.fa-sort-notes')&&a.every(x=>x.classList.contains('icon-only'))})()"),true,"Five icons in one row");
  await ev("document.querySelector('#note-sort').click()");
  await until("!!document.querySelector('.app-choice-dialog[open]')","Sort dialog");
  assert.equal(await ev("document.querySelectorAll('.app-choice-dialog .app-choice-row').length"),3);
  assert.equal(await ev("document.querySelector('.app-choice-row[aria-pressed=true]').textContent"),await ev("document.querySelector('#sort').selectedOptions[0].textContent"));
  await ev("document.querySelectorAll('.app-choice-row')[1].click()");
  await until("document.querySelector('#sort').value==='oldest'&&!document.querySelector('.app-choice-dialog')","Sort applied");
  await ev("document.querySelector('#note-sort').click()");
  await until("!!document.querySelector('.app-choice-dialog[open]')","Sort reopened");
  await ev("peaBack()");
  await until("!document.querySelector('.app-choice-dialog')","Sort canceled");
  assert.equal(await ev("document.querySelector('#sort').value"),"oldest");
  assert.match(await ev("document.querySelector('#note-list').textContent"),/Pinned fixture/);
  assert.equal(await ev("document.querySelectorAll('#note-list .row-menu summary:not([hidden])').length"),0,"No row ellipsis");
  const rowPoint=await ev("(()=>{const r=document.querySelector('#note-list .note-row .note-meta').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  const prior=await ev("location.href");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[rowPoint]});
  await sleep(650);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await until("!!document.querySelector('#note-list .row-menu[open]')","Hold opens note options");
  assert.equal(await ev("location.href"),prior,"Hold does not open note");
  assert.equal(await ev("(()=>{const p=document.querySelector('#note-list .row-menu[open] .app-menu-panel'),r=p.getBoundingClientRect();return r.top>=0&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&[...p.querySelectorAll('button')].every(b=>{const x=b.getBoundingClientRect();return b.contains(document.elementFromPoint(x.x+x.width/2,x.y+x.height/2))})})()"),true,"Note actions are tappable");
  await ev("peaBack()");
  await until("!document.querySelector('#note-list .row-menu[open]')","Back closes note options");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[rowPoint]});
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await until("location.pathname==='/planner/edit/'","Note opens from metadata");
  await go("/planner/?scope=pinned");
  await until("document.querySelectorAll('#note-list .note-row').length===1","Returned to pinned");

  await ev("document.querySelector('[data-note-filter=folders]').click()");
  await until("location.pathname==='/planner/folders/'","Folders from toolbar");
  await go("/planner/?scope=unfiled");
  await until("new URLSearchParams(location.search).get('scope')==='unfiled'&&document.querySelector('#note-list')?.textContent.includes('Unfiled fixture')","Unfiled filter");
  assert.equal(await ev("document.querySelector('#note-list .note-row').textContent.includes('Pinned fixture')"),false);
  assert.equal(await ev("document.querySelector('#backup')"),null,"No backup action on list");
  await ev("document.querySelector('#notes-view-menu summary').click()");
  await ev("document.querySelector('#notes-view-menu [data-note-view=folders]').click()");
  await until("location.pathname==='/planner/folders/'&&!!document.querySelector('#folder-links a')","Folder link from Notes menu");
  await ev("document.querySelector('#folder-links a').click()");
  await until("new URLSearchParams(location.search).has('folder')&&!!document.querySelector('#note-list .note-row')","Folder view");
  assert.equal(await ev("document.querySelector('#note-filters [aria-current=page]').dataset.noteFilter"),"folders");
  assert.equal(await ev("document.querySelector('#notes-view-menu [aria-current=page]').dataset.noteView"),"folders");
  await go("/codes/");
  assert.equal(await ev("!!document.querySelector('.code-nav button[data-mode=\"scan\"] .fa-scan')&&!!document.querySelector('#source-camera.icon-only .fa-icon')"),true);
  await go("/nfc/");
  assert.equal(await ev("!!document.querySelector('#read-start .fa-nfc')&&!!document.querySelector('#read-save .fa-save')&&!!document.querySelector('#save-message .fa-save')&&!document.querySelector('.fa-folder-plus')"),true);
  console.log("PASS: 320 px icon-only primary navigation, list filters, folder scopes and icon semantics "+lang);
 };
 const checkAppNames=async(lang)=>{
  const rows=[["/device/","device","Device"],["/tools/","tools",lang==="it"?"Strumenti":"Tools"],["/rss/","rss","RSS"],["/planner/","planner","Planner"],["/media/","media","Media"],["/codes/","codes",lang==="it"?"Codici":"Codes"],["/games/","games",lang==="it"?"Giochi":"Games"],["/nfc/","nfc","NFC"],["/settings/","settings",lang==="it"?"Impostazioni":"Settings"]];
  await go("/");
  assert.equal(await ev("document.title"),"mnml");
  for(const [path,id,name] of rows){
   if(id!=="nfc"&&id!=="settings"){
    await go("/");
    assert.equal(await ev("document.querySelector('a[href="+JSON.stringify(path)+"] [data-app-name]').textContent"),name,path+" launcher");
   }
   await go(path);
   assert.equal(await ev("document.querySelector('header .brand').textContent"),name.toLocaleLowerCase(lang)+"_",path+" header");
   assert.equal(await ev("document.title.split(' · ')[0]"),name,path+" title");
   assert.equal(await ev("PeaLanguage.appName("+JSON.stringify(id)+")"),name,path+" catalog");
  }
  await go("/points/");assert.equal(await ev("document.querySelector('header .brand').textContent"),(lang==="it"?"strumenti":"tools")+"_");
  await go("/rss/search/");assert.equal(await ev("document.title"),"RSS · "+(lang==="it"?"Cerca":"Search"));
  await go("/games/chance/");assert.equal(await ev("document.title"),"Chance");
  await go("/tools/");assert.equal(await ev("document.querySelector('h1').textContent"),lang==="it"?"Strumenti":"Tools");
  await go("/notes/?scope=pinned");assert.equal(await ev("location.pathname+location.search"),"/planner/?scope=pinned");
  await go("/instruments/?view=compass");assert.equal(await ev("location.pathname"),"/tools/");assert.equal(await ev("document.querySelector(' #instrument-title'.trim()).textContent"),lang==="it"?"Navigazione":"Navigation");
  await go("/games/dice/");assert.equal(await ev("location.pathname"),"/games/chance/");
  await go("/media-studio/");assert.equal(await ev("location.pathname"),"/media/");assert.equal(await ev("document.title"),"Media");
  assert.equal(await ev("(async()=>{const r=await fetch('/api/notes/state',{headers:{'X-Local-Notes':'1'}});return r.status})()"),200);
  console.log("PASS: canonical app identities and legacy URLs "+lang);
 };
 await checkAppNames("it");
 await navLayout("it");
 const localizedPages=[
  ["/tools/","document.title","Strumenti"],
  ["/","document.querySelector('a[href=\"/device/\"] .app-name').textContent.trim()","Device"],
  ["/","document.querySelector('a[href=\"/media/\"] .app-name').textContent.trim()","Media"],
  ["/device/","document.title","Device"],
  ["/media/","document.title","Media"],
  ["/","document.querySelector('a[href=\"/tools/\"] .app-name').textContent.trim()","Strumenti"],
  ["/device/","document.querySelector('button[data-panel=\"overview\"]').getAttribute('aria-label')","Panoramica"],
  ["/tools/","document.querySelector('[data-tool=compass] strong').textContent","Navigazione"],
 ["/tools/","document.querySelector('[data-toolkit=acoustics] strong').textContent","Acustica"],
 ["/points/","document.querySelector('.point-navigation [aria-current=page]').textContent","Punti"],
 ["/points/","document.querySelector('#point-folder').textContent","Punti"],
  ["/codes/#generate","document.querySelector('#code-format-label').textContent","Codice QR"],
  ["/games/","document.title","Giochi"],
  ["/games/chance/","document.querySelector('#dice-mode-label').textContent","Moneta"],
  ["/games/tetris/","document.querySelector('#tetris-state').textContent","Pronto"],
  ["/media/#images","document.querySelector('#open-image').getAttribute('aria-label')","Apri file immagine"],
  ["/planner/","document.querySelector('header .brand').textContent","planner_"],
  ["/rss/","document.querySelector('button[data-route=\"/rss/settings/\"]').getAttribute('aria-label')","Impostazioni"],
  ["/rss/settings/","document.querySelector('[data-section=filters]').click();document.querySelector('[data-scope=general]').textContent","Generale"],
  ["/nfc/","document.querySelector('button[data-view=\"read\"]').getAttribute('aria-label')","Leggi"]
 ];
 for(const [path,expression,expected] of localizedPages){
  await go(path);
  assert.equal(await ev("document.documentElement.lang"),"it",path);
  assert.equal(await ev(expression),expected,path);
  assert.equal(await ev("document.querySelectorAll('button[title],a[title],summary[title],[data-fa][title],.icon-only[title],.icon-label[title]').length"),0,path+" has no action tooltips");
 }
 await go("/codes/#generate");
 assert.equal(await ev(`(async()=>{const $=id=>document.getElementById(id);$("code-text").value="Save";$("code-text").dispatchEvent(new Event("input"));await CodeTools.ensure("decode");for(let i=0;i<100&&$("code-save").disabled;i++)await new Promise(r=>setTimeout(r,30));return CodeTools.decode($("code-preview")).text})()`),"Save","Code content never localized");
 await ev("document.querySelector('#code-format-open').click()");
 assert.equal(await ev("document.querySelector('[data-format=qrcode] span').textContent"),"Codice QR");
 await ev("peaBack()");
 await go("/rss/search/");
 await until("typeof ready!=='undefined'&&ready","RSS ready");
 const query=await ev(`api("query",{})`);
 assert.equal(query.items[0].title,"Save");assert.equal(query.items[0].summary,"Close");assert.equal(query.items[0].source,"Settings");
 await go("/rss/settings/");
 await until("typeof ready!=='undefined'&&ready","RSS settings ready");
 await ev("document.querySelector('[data-section=filters]').click();document.querySelector('#new-rule').click()");
 const axName=async name=>assert.ok((await send("Accessibility.getFullAXTree")).nodes.some(n=>n.role?.value==="dialog"&&n.name?.value===name&&!n.ignored),name);
 await axName("Aggiungi regola");
 await ev("document.querySelector('[data-choice=rule-scope]').focus();document.querySelector('[data-choice=rule-scope]').click()");
 assert.equal(await ev("document.querySelector('.app-choice-dialog[data-choice-field] .app-choice-list').textContent.includes('Cartella')"),true);
 await ev("peaBack()");
 await until("!document.querySelector('.app-choice-dialog[data-choice-field]')","Shared Italian nested dialog closed");
 assert.equal(await ev("document.activeElement.dataset.choice==='rule-scope'&&document.querySelector('#rule-dialog').open"),true);
 await ev("document.querySelector('#rule-word').value='Italian fixture rule';document.querySelector('#rule-form').requestSubmit()");
 await until("!!document.querySelector('#rules .rss-rule-open')&&!document.querySelector('#rule-dialog').open","Rule saved");
 await ev("document.querySelector('#rules .rss-rule-open').click()");
 await axName("Modifica regola");
 await ev("peaBack()");
 await go("/media/#settings");
 assert.equal(await ev("document.querySelector('[data-setting=media-preview-quality] [data-value=balanced]').textContent"),"Bilanciata");
 await ev("document.querySelector('[data-setting=media-preview-quality] [data-value=fast]').click()");
 assert.equal(await ev("MediaPrefs.quality"),"fast");
 await go("/games/chance/");
 assert.equal(await ev(`(()=>{const E=PeaDice;return E.ballAnswers.every(a=>{const translated=tr(a);const lines=E.ballTextLayout(translated,(s,size)=>s.length*size*.62);return lines.map(x=>x.text).join(" ")===translated;})})()`),true,"Italian answers fit");
 await go("/settings/");
 await ev("document.querySelector('[data-section=language]').click();document.querySelector('[data-language=en]').click()");
 await until("typeof PeaLanguage!=='undefined'&&PeaLanguage.current()==='en'&&document.readyState==='complete'","Restore English");
 assert.equal(await ev("document.querySelector('h2').textContent"),"Language");
 assert.equal(await ev("document.documentElement.lang"),"en");
 await checkAppNames("en");
 await navLayout("en");
 // Real isolated database export and restore via the relocated settings actions.
 // Capture the downloadable blob instead of touching the OS file picker.
 await go("/planner/settings/");
 await until("!!document.querySelector('#backup').onclick","Notes settings initialized");
 assert.equal(await ev("document.querySelector('#manage-data h2').textContent"),"Backup and restore");
 // Settings success is conveyed by the committed value, not a transient
 // status row or notice. Repeat selections and cancelled choices are inert.
 await until("!!document.querySelector('#font-size').onchange","Settings preferences ready");
 await ev("window.prefWrites=0;window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='notes-font'||k.startsWith('notes-record-'))prefWrites++;return originalSetItem.call(this,k,v)}");
 const fontBefore=await ev("document.querySelector('#font-size').value");
 const fontNext=fontBefore==="large"?"normal":"large";
 const editorTop=await ev("document.querySelector('#notes-font-preview').getBoundingClientRect().top");
 await ev("document.querySelector('#font-size+.app-selection [data-choice="+fontNext+"]').click()");
 assert.equal(await ev("localStorage.getItem('notes-font')"),fontNext);
 assert.equal(await ev("document.querySelector('#font-size+.app-selection [aria-pressed=true]').dataset.choice"),fontNext);
 assert.equal(await ev("document.querySelector('#status').textContent"),"");
 assert.equal(await ev("document.querySelectorAll('.app-notice').length"),0);
 assert.equal(await ev("document.querySelector('#notes-font-preview').getBoundingClientRect().top"),editorTop);
 await ev("document.querySelector('#font-size+.app-selection [aria-pressed=true]').click();document.querySelector('#font-size').dispatchEvent(new Event('change'))");
 assert.equal(await ev("prefWrites"),1,"Same text size does not rewrite");
 const beforeSeconds=await ev("document.querySelector('#notes-record-seconds').valueAsNumber");
 await ev("document.querySelector('#notes-record-seconds+.app-bounded .app-bounded-value').click()");
 await until("!!document.querySelector('.app-choice-dialog[open]')","Recording duration chooser");
 await ev("document.querySelector('.app-choice-row[aria-pressed=true]').click()");
 await until("!document.querySelector('.app-choice-dialog')","Unchanged preset closes");
 assert.equal(await ev("prefWrites"),1,"Same duration does not rewrite");
 await ev("document.querySelector('#notes-record-seconds+.app-bounded .app-bounded-value').click()");
 await until("!!document.querySelector('.app-choice-dialog[open]')","Recording duration chooser reopened");
 await ev("peaBack()");
 await until("!document.querySelector('.app-choice-dialog')","Recording chooser canceled");
 assert.equal(await ev("prefWrites"),1);
 const nextSeconds=beforeSeconds===17?19:17;
 await ev("document.querySelector('#notes-record-seconds').value="+nextSeconds+";document.querySelector('#notes-record-seconds').dispatchEvent(new Event('change'))");
 assert.equal(await ev("localStorage.getItem('notes-record-seconds')"),String(nextSeconds));
 assert.equal(await ev("document.querySelector('#status').textContent"),"");
 assert.equal(await ev("prefWrites"),2);
 // A failed persistence attempt must still provide feedback and restore selection.
 await ev("Storage.prototype.setItem=function(k,v){if(k==='notes-font')throw Error('Storage unavailable');return originalSetItem.call(this,k,v)}");
 await ev("document.querySelector('#font-size+.app-selection [data-choice="+fontBefore+"]').click()");
 assert.equal(await ev("document.querySelector('#font-size').value"),fontNext);
 assert.equal(await ev("document.body.dataset.noteFont"),fontNext);
 assert.equal(await ev("document.querySelector('#status').textContent"),"Unable to save setting.");
 await ev("Storage.prototype.setItem=originalSetItem;status('')");
 await go("/planner/settings/");
 await until("!!document.querySelector('#font-size').onchange","Reopened preferences");
 assert.equal(await ev("document.querySelector('#font-size').value"),fontNext);
 assert.equal(await ev("document.querySelector('#notes-record-seconds').valueAsNumber"),nextSeconds);
 assert.equal(await ev("document.querySelector('#status').textContent"),"");
 console.log("PASS: Settings selections persist quietly; unchanged and cancelled values do not write; errors restore selection");

 await ev("window.backupBlob=null;AppUI.download=async(blob,name)=>{backupBlob=blob;window.backupName=name;return true};document.querySelector('#backup').click()");
 await until("!!window.backupBlob&&!document.querySelector('#backup').disabled","Notes backup generated");
 assert.equal(await ev("backupName"),"planner-backup.json");
 assert.equal(await ev("backupBlob.type"),"application/json");
 const restored=await ev(`(async()=>{const backup=JSON.parse(await backupBlob.text());return backup.tables.notes.length})()`);
 assert.equal(restored,2);
 // Legacy text drafts are not restored into Notes, and cannot block an
 // explicit backup restore now that recovery entry points have been removed.
 await ev(`(async()=>{await NotesLocal.put("drafts","test-draft",{key:"test-draft",savedAt:Date.now(),payload:{id:"synthetic",title:"Draft",blocks:[],assets:[]}});const t=new DataTransfer();t.items.add(new File([backupBlob],"planner-backup.json",{type:"application/json"}));const f=document.querySelector("#restore-file");f.files=t.files;f.dispatchEvent(new Event("change"))})()`);
 await until("!!document.querySelector('.app-question[open]')","Restore confirmation");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await until("document.querySelector('#data-status').textContent.includes('2 notes restored')&&!document.querySelector('#restore-backup').disabled","Restore completed in Settings");
 assert.equal(await ev("document.body.dataset.view"),"settings");
 assert.equal(await ev("(async()=>!!await NotesLocal.get('drafts','test-draft'))()"),true);
 console.log("PASS: actual Notes backup round trip; legacy draft retained without blocking restore");
 // Other screens must carry the same preference without extra app settings.
 for(const path of ["/planner/edit/","/planner/folders/","/planner/reminders/","/planner/search/","/planner/settings/","/rss/bookmarks/","/rss/history/","/rss/category/?category=Folder"]){await go(path);assert.equal(await ev("document.documentElement.lang"),"en");}
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log("PASS: language switching and persistence across all apps, generated labels, exact user data, code payloads, scope and quality IDs, Italian 8-ball answers");
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
