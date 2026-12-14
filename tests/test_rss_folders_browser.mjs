// RSS folder actions against an isolated loopback database.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-rss-folders-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws,server;
try{
 server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,server
from apps.rss import backend as rss
rss.DB=pathlib.Path(sys.argv[1])/'rss.sqlite3'
rss.action("preferences",{"foreground":0,"background":0,"images":0})
rss.save_feed({"url":"https://example.org/feed","title":"Fixture feed","category":"Tech","subcategory":"Science"})
rss.action("category",{"operation":"add","category":"Empty"})
with rss.db() as c:
 c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) SELECT id,'fixture','Fixture article','https://example.org/article','Fixture summary',1,1 FROM feeds")
 c.execute("INSERT INTO reader_bookmarks SELECT id,1 FROM items")
# Deterministic discovery/refresh fixtures, no external feed requests.
def discover_fixture(d):
 if d["url"]=="https://example.org/generated":
  mode=d.get("generated","static")
  return {"feeds":[{"url":d["url"],"title":"Generated fixture","source_kind":mode,"source_rule":"html>body>main>article","preview":[{"title":("Rendered" if mode=="javascript" else "Static")+" article one"},{"title":"Article two"}],"count":2}]}
 return {"feeds":[{"url":"https://example.org/new.xml","title":"New fixture"},{"url":"https://example.org/other.xml","title":"Other fixture"}]}
rss.discover=discover_fixture
rss.refresh=lambda d: {"new":0}
def extract_fixture(d):
 with rss.db() as c:
  c.execute("INSERT OR REPLACE INTO reader_extracted(item_id,content) VALUES(?,?)",(int(d["id"]),"Extracted synthetic article text."))
  return rss.features.article(c,d)
rss.extract_article=extract_fixture
original_action=rss.action
def fixture_action(name,d):
 if name=="test_toolbar":
  for url,title,category in [("https://example.org/toolbar-z","Zebra source","Toolbar fixture"),("https://example.org/toolbar-a","Alpha source","Toolbar fixture"),("https://example.org/toolbar-out","Outside source","Outside fixture")]:
   rss.save_feed({"url":url,"title":title,"category":category,"subcategory":""})
  original_action("category",{"operation":"add","category":"Toolbar empty"})
  with rss.db() as c:
   for feed,guid,title,stamp,read in [("toolbar-z","z1","Search token oldest",10,0),("toolbar-z","z2","Other newest",40,0),("toolbar-a","a1","Search token middle",20,0),("toolbar-a","a2","Search token read",30,1),("toolbar-out","o1","Search token outside",50,0)]:
    c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added,read) SELECT id,?,?,?,?,?,?,? FROM feeds WHERE url=?",(guid,title,"https://example.org/toolbar-item/"+guid,"Toolbar sample",stamp,stamp,read,"https://example.org/"+feed))
  return {"ok":True}
 if name=="test_large":
  with rss.db() as c:
   fid=c.execute("SELECT id FROM feeds WHERE url='https://example.org/new.xml'").fetchone()[0]
   for i in range(160):
    c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) VALUES(?,?,?,?,?,?,?)",(fid,"old"+str(i),"Older "+str(i),"https://example.org/old/"+str(i),"x"*4000,10,10))
  return {"ok":True}
 if name=="test_populate":
  with rss.db() as c:
   fid=c.execute("SELECT id FROM feeds WHERE url='https://example.org/new.xml'").fetchone()[0]
   for i in range(1,86):
    c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added,read) VALUES(?,?,?,?,?,?,?,?)",(fid,str(i),"Page article "+str(i),"https://example.org/page/"+str(i),"Fixture paragraph for swipe navigation.",100+i,100+i,int(i==84)))
  return {"ok":True}
 return original_action(name,d)
rss.action=fixture_action
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(http.server_port,flush=True)
http.serve_forever()`,dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
 const port=await new Promise((resolve,reject)=>{server.stdout.once("data",d=>resolve(Number(d.toString().trim())));server.once("exit",()=>reject(Error("server exited")));});
 const origin="http://127.0.0.1:"+port;
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
 let debug;for(let i=0;i<100;i++){try{debug=(await fs.readFile(dir+"/profile/DevToolsActivePort","utf8")).split("\n")[0];break;}catch{await sleep(100);}}
 assert.ok(debug,"Chromium startup");
 const pages=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
 ws=new WebSocket(pages.find(x=>x.type==="page").webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},15000);pending.set(id,x=>{clearTimeout(timer);if(x.error)reject(Error(x.error.message));else resolve(x.result);});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const until=async(expression,message)=>{for(let i=0;i<200;i++){if(await ev(expression))return;await sleep(40);}throw Error(message+"; "+await ev("document.querySelector('.audio-status')?.textContent||document.querySelector('#feed-status')?.textContent||document.querySelector('#rss-status')?.textContent"));};
 await send("Page.enable");await send("Runtime.enable");
 await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.rssShakeCalls=[];window.PeaNative={setRssShake:(on,token)=>rssShakeCalls.push({on,token})};"});
 // Delay the initial article-neighbor response only during the hold probe.
 // Header actions must remain mounted throughout a real touch hold.
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`if(location.pathname==="/rss/article/"&&sessionStorage.getItem("rss-hold-race-probe")==="1"){
  const nativeFetch=window.fetch;
  window.fetch=async function(url,init){
   const response=await nativeFetch.call(this,url,init);
   if(String(url).endsWith("/api/rss/query")&&JSON.parse(init?.body||"{}").anchor){
    window.rssNeighborPending=true;
    await new Promise(resolve=>setTimeout(resolve,300));
    window.rssNeighborPending=false;window.rssNeighborSettled=true;
   }
   return response;
  };
 }`});
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});
 await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
 await send("Page.navigate",{url:origin+"/rss/"});
 await until("document.querySelectorAll('.rss-folder-name').length===2","Folder list");
 const tap=async (selector,hold=0)=>{
  const pt=await ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});n.scrollIntoView({block:"center"});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
  if(hold)await sleep(hold);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 };
 const menuURL=await ev("location.href");
 const helpSelectors=[["#nav-reader","Categories"],[".rss-views button[data-route='/rss/search/']","Search"],[".rss-views button[data-route='/rss/bookmarks/']","Bookmarks"],[".rss-views button[data-route='/rss/history/']","History"],[".rss-views button[data-route='/rss/settings/']","Settings"],["#unread","All posts / Unread only"],["#refresh-feeds","Refresh feeds"],["#mark-all","Mark all read"],["#new-folder","New folder"],["#add","Add feed"]];
 for(const [selector,title] of helpSelectors){
  await tap(selector,650);
  await until("document.querySelector('#rss-icon-help').open","Icon hold "+title);
  assert.equal(await ev("document.querySelector('#rss-help-title').textContent"),title);
  assert.ok((await ev("document.querySelector('#rss-help-body').textContent")).length>10);
  assert.equal(await ev("location.href"),menuURL);
  assert.equal(await ev("document.querySelectorAll('dialog[open]').length"),1);
  assert.equal(await ev("document.querySelector('#unread').getAttribute('aria-pressed')"),"true");
  // A new physical backdrop tap closes without activating the underlying icon.
  const backdrop=await ev("(()=>{const r=document.querySelector('#rss-icon-help').getBoundingClientRect();return {x:Math.max(1,r.left-3),y:r.top+r.height/2}})()");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[backdrop]});
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await until("!document.querySelector('#rss-icon-help').open","Backdrop closes help "+title);
  assert.equal(await ev("location.href"),menuURL);
 }
 await tap("#unread");await until("document.querySelector('#unread').getAttribute('aria-pressed')==='false'&&!!document.querySelector('.rss-category-actions > button#unread:first-child .fa-filter-outline')","Filter switched");
 await tap("#unread",650);await until("document.querySelector('#rss-icon-help').open","Help in All posts");
 assert.equal(await ev("document.querySelector('#rss-help-title').textContent"),"All posts / Unread only");
 assert.match(await ev("document.querySelector('#rss-help-body').textContent"),/filled funnel shows unread articles only.*outlined funnel shows all articles/);
 assert.equal(await ev("document.querySelector('#unread').getAttribute('aria-pressed')"),"false");
 await tap("#rss-help-close");await until("!document.querySelector('#rss-icon-help').open","Close by X");
 await tap("#unread");await until("document.querySelector('#unread').getAttribute('aria-pressed')==='true'&&!!document.querySelector('#unread .fa-filter')","Restore filter");
 // Dragging off the icon cancels the hold; the shared dialog can also
 // be opened with a context-menu key without activating the command.
 const pt=await ev("(()=>{const r=document.querySelector('#nav-reader').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
 await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:pt.x,y:pt.y+40}]});await sleep(650);
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 assert.equal(await ev("document.querySelector('#rss-icon-help').open"),false);
 await ev("document.querySelector('#nav-reader').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}))");
 await until("document.querySelector('#rss-icon-help').open","Keyboard explanation");
 await ev("peaBack()");
 // A disabled action remains non-activating but can explain itself.
 await ev("document.querySelector('#mark-all').disabled=true");
 await until("(()=>{const b=document.querySelector('#mark-all'),p=b.parentElement;return p.tabIndex===0&&p.getAttribute('role')==='button'&&getComputedStyle(b).pointerEvents==='none'})()","Disabled help target");
 await tap(".rss-disabled-help:has(>#mark-all:disabled)",650);
 await until("document.querySelector('#rss-icon-help').open","Disabled action explanation");
 assert.equal(await ev("document.querySelector('#rss-help-title').textContent"),"Mark all read");
 await ev("peaBack()");await ev("document.querySelector('#mark-all').disabled=false");
 // Short navigation tap still opens the requested view.
 await tap(".rss-views button[data-route='/rss/search/']");
 await until("location.pathname==='/rss/search/'&&!!document.querySelector('#rss-icon-help')","Short tap navigates");
 assert.equal(await ev("document.querySelector('#rss-icon-help').open"),false);
 await tap("#nav-reader");await until("location.pathname==='/rss/'&&document.querySelectorAll('.rss-folder-name').length===2","Return to Categories");
 console.log("PASS: ten top icon explanations, non-activation, scroll cancellation, keyboard and disabled action help");
 assert.equal(await ev("!!document.querySelector('[aria-label=\"Open Tech / Science\"]')"),false);
 await tap('[aria-label="Open Tech"]');
 await until("!!document.querySelector('[aria-label=\"Open Tech / Science\"]')","Only immediate subfolders");
 await until("document.querySelector('#rss-count-value')?.textContent==='0'&&!loadingResults","Parent folder excludes its child articles");
 assert.equal(await ev("document.querySelectorAll('#articles article').length"),0);
 assert.equal(await ev("document.querySelector('#refresh-feeds').disabled&&document.querySelector('#mark-all').disabled"),true);
 assert.equal(await ev("articleFilter().subcategory"),"");

 assert.equal(await ev("document.querySelectorAll('.rss-folder-menu summary:not([hidden])').length"),0,"No duplicate visible folder triggers");
 await tap('[aria-label="Open Tech / Science"]',650);
 await until("!!document.querySelector('.rss-folder-menu[open]')","Gesture-only folder menu");
 assert.equal(await ev("document.querySelector('.rss-folder-menu[open] [aria-label=Subscriptions]').textContent.trim()"),"Subscriptions");
 await ev("peaBack()");await until("!document.querySelector('.rss-folder-menu[open]')","Back closes visible menu");
 await tap('[aria-label="Open Tech / Science"]',650);
 await until("!!document.querySelector('.rss-folder-menu[open]')","Hold opens folder options");
 assert.equal(await ev("document.querySelector('.rss-folder-menu[open] summary').getAttribute('aria-label')"),"Folder actions: Tech / Science");
 await ev("document.querySelector('.rss-folder-menu[open] [aria-label=\"Delete folder\"]').click()");
 await until("!!document.querySelector('.app-question[open]')","Delete confirmation");
 assert.match(await ev("document.querySelector('.app-question-message').textContent"),/will move to Tech/);
 await ev("document.querySelector('.app-question [aria-label=Cancel]').click()");
 await until("!document.querySelector('.app-question')","Cancel");
 assert.equal(await ev("document.querySelectorAll('.rss-folder-name').length"),1);
 await tap('[aria-label="Open Tech / Science"]',650);
 await until("!!document.querySelector('.rss-folder-menu[open]')","Reopen");
 await ev("document.querySelector('.rss-folder-menu[open] [aria-label=\"Delete folder\"]').click()");
 await until("!!document.querySelector('.app-question[open]')","Confirm removal");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await until("!document.querySelector('[aria-label=\"Open Tech / Science\"]')","Subfolder removed");
 assert.equal(await ev("document.querySelector('#category-title').textContent"),"Tech");
 await tap("#category-title",650);
 await until("!!document.querySelector('.rss-folder-menu[open]')","Current folder options");
 await ev("document.querySelector('.rss-folder-menu[open] [aria-label=\"Rename folder\"]').click()");
 await until("!!document.querySelector('.app-question input')","Rename");
 await ev("document.querySelector('.app-question input').value='Research & News';document.querySelector('.app-question button[type=submit]').click()");
 await until("document.querySelector('#category-title')?.textContent==='Research & News'","Rename current route");
 await tap("#category-title",650);
 await until("!!document.querySelector('.rss-folder-menu[open]')","Renamed folder options");
 await ev("document.querySelector('.rss-folder-menu[open] [aria-label=\"Delete folder\"]').click()");
 await until("!!document.querySelector('.app-question[open]')","Delete parent");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await until("location.pathname==='/rss/'&&!!document.querySelector('[aria-label=\"Open Uncategorized\"]')","Parent removed and fallback created");
 const state=await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json();
 assert.equal(state.feeds.length,1);assert.equal(state.feeds[0].category,"Uncategorized");assert.equal(state.total,1);assert.equal(state.bookmarks,1);
 for(const [width,height] of [[320,480],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
  await sleep(120);
  // Touch was exercised above; desktop keyboard context menu remains available.
  await ev("document.querySelector('[aria-label=\"Open Uncategorized\"]').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true}))");
  await until("!!document.querySelector('.rss-folder-menu[open]')","Responsive options");
  assert.equal(await ev("document.querySelector('.rss-folder-menu[open] [aria-label=\"Delete folder\"]').disabled"),true);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
  await ev("peaBack()");
  await until("!document.querySelector('.rss-folder-menu[open]')","Back closes");
 }
 await send("Page.navigate",{url:origin+"/rss/manage/"});
 await until("location.pathname==='/rss/'&&!!document.querySelector('[aria-label=\"Open Uncategorized\"]')","Legacy Manage redirects to reader");
 assert.equal(await ev("document.querySelectorAll('#category-form,#feed-category,#feed-subcategory,#feed-manager,a[href=\"/rss/manage/\"]').length"),0);
 assert.equal(await ev("document.querySelector('#add').textContent.trim()"),"");
 await ev("document.querySelector('#new-folder').click()");
 await until("!!document.querySelector('.app-question input')","Create parent folder");
 await ev("document.querySelector('.app-question input').value='Technology';document.querySelector('.app-question button[type=submit]').click()");
 await until("new URLSearchParams(location.search).get('category')==='Technology'&&document.querySelector('#category-title')?.textContent==='Technology'","Enter new parent");
 await ev("document.querySelector('#new-folder').click()");
 await until("!!document.querySelector('.app-question input')","Create nested folder");
 await ev("document.querySelector('.app-question input').value='Software Development';document.querySelector('.app-question button[type=submit]').click()");
 await until("new URLSearchParams(location.search).get('subcategory')==='Software Development'&&document.querySelector('#new-folder')?.hidden","Enter new child");
 await ev("document.querySelector('#add').click()");
 assert.equal(await ev("document.querySelector('#feed-location').textContent"),"Technology / Software Development");
 assert.equal(await ev("document.querySelector('#feed-name-row').hidden"),false);
 assert.equal(await ev("document.querySelector('#feed-name').placeholder"),"Automatic");
 assert.equal(await ev("document.querySelector('#feed-url').value"),"https://");
 await ev("document.querySelector('#feed-url').value='https://example.org/website';document.querySelector('#feed-name').value='   ';document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#discovery-choice').hidden&&!document.querySelector('#save-feed').disabled","Choose discovered feed");
 await ev("document.querySelector('#discovered-feeds').value='1';document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#feed-dialog').open&&!document.querySelector('#save-feed').disabled","Feed saved");
 let library=(await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json());
 let added=library.feeds.find(f=>f.title==="Other fixture");
 assert.equal(added.category,"Technology");assert.equal(added.subcategory,"Software Development");assert.equal(added.url,"https://example.org/other.xml");
 // Generated sources require confirmation and permit an explicit JS retry.
 await ev("document.querySelector('#add').click()");
 await ev("document.querySelector('#feed-url').value='https://example.org/generated';document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#generated-preview').hidden&&!document.querySelector('#save-feed').disabled","Generated article preview");
 assert.equal(await ev("document.querySelector('#generated-articles').children.length"),2);
 assert.equal(await ev("document.querySelector('#feed-dialog').open"),true);
 await ev("document.querySelector('#render-source').click()");
 await until("document.querySelector('#generated-articles').textContent.includes('Rendered article one')&&!document.querySelector('#save-feed').disabled","JavaScript preview");
 await ev("document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#feed-dialog').open&&!document.querySelector('#save-feed').disabled","Generated source saved");
 library=(await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json());
 const generatedFixture=library.feeds.find(f=>f.title==="Generated fixture");
 assert.equal(generatedFixture.source_kind,"javascript");assert.equal(generatedFixture.source_rule,"html>body>main>article");
 await fetch(origin+"/api/rss/delete",{method:"POST",headers:{"X-Local-RSS":"1","Content-Type":"application/json"},body:JSON.stringify({id:generatedFixture.id})});
 await ev("window.fixtureReloading=true;location.reload()");
 await until("!window.fixtureReloading&&typeof ready!=='undefined'&&ready&&!!document.querySelector('#category-menu .rss-folder-menu')&&!document.querySelector('#add').disabled","Reload after generated fixture");

 const subscriptions=async selector=>{
  await ev(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true}))`);
  await until("!!document.querySelector('.rss-folder-menu[open]')","Folder options");
  await ev("document.querySelector('.rss-folder-menu[open] [aria-label=Subscriptions]').click()");
  await until("!!document.querySelector('.rss-subscriptions-dialog[open]')","Subscriptions in place");
 };
 await subscriptions("#category-title");
 await ev("document.querySelector('[aria-label=\"Edit Other fixture\"]').click()");
 assert.equal(await ev("document.querySelector('#feed-name-row').hidden"),false);
 await ev("document.querySelector('#feed-destination').value=JSON.stringify(['Technology','']);document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#feed-dialog').open&&!document.querySelector('[aria-label=\"Edit Other fixture\"]')","Move existing feed to parent");
 assert.equal(await ev("new URLSearchParams(location.search).get('subcategory')"),"Software Development");
 assert.equal(await ev("!!document.querySelector('.rss-subscriptions-dialog[open]')"),true);
 await ev("peaBack()");await until("!document.querySelector('.rss-subscriptions-dialog')","Close subscriptions");
 await ev("peaBack()");await until("document.querySelector('#category-title')?.textContent==='Technology'","Back to parent");
 await ev("peaBack()");await until("location.pathname==='/rss/'&&!!document.querySelector('[aria-label=\"Open Uncategorized\"]')","Back to root");
 await subscriptions('[aria-label="Open Uncategorized"]');
 assert.equal(await ev("document.querySelectorAll('.rss-feed-more').length"),0,"No duplicate feed context buttons");
 await ev("document.querySelector('[aria-label=\"Edit Fixture feed\"]').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true}))");
 await until("!!document.querySelector('dialog[aria-label=\"Feed options\"][open]')","Hold feed options");
 await ev("document.querySelector('dialog[aria-label=\"Feed options\"] [aria-label=\"Edit or move feed\"]').click()");
 await until("document.querySelector('#feed-dialog').open","Original feed editor");
 await ev("document.querySelector('#feed-destination').value=JSON.stringify(['Technology','Software Development']);document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#feed-dialog').open&&!document.querySelector('[aria-label=\"Edit Fixture feed\"]')","Move original feed without data loss");
 library=(await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json());
 assert.equal(library.feeds.find(f=>f.title==="Fixture feed").id,state.feeds[0].id);
 assert.equal(library.total,1);assert.equal(library.bookmarks,1);
 await ev("peaBack()");
 await send("Page.navigate",{url:origin+"/rss/settings/"});
 await until("document.querySelector('#pref-foreground')?.value==='0'&&!!document.querySelector('#new-rule')","Rules and data in Settings");
 assert.equal(await ev("document.querySelector('#pref-auto_extract').checked"),false);
 assert.equal(await ev("!!document.querySelector('#backup')&&!!document.querySelector('#import')"),true);
 await ev("document.querySelector('[data-section=data]').click()");
 for(const [width,height] of [[320,480],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(70);
  assert.equal(await ev("(()=>{const buttons=[...document.querySelectorAll('#data-toolbar button')];return buttons.length===2&&buttons.every(b=>b.getBoundingClientRect().top===buttons[0].getBoundingClientRect().top&&b.getBoundingClientRect().height>=44&&b.textContent.trim().length>0)})()"),true,"Labeled backup controls "+width);
 }
 assert.equal(await ev("document.querySelector('#manage-data h2').textContent"),"Backup and restore");
 assert.equal(await ev("document.querySelector('#data-actions')"),null);
 // Settings sections and actual controls: no visible numeric inputs or
 // native dropdowns; exact custom values remain round-trippable.
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 for(const section of ["refresh","reading","storage","filters","data"]){
  await ev("document.querySelector('[data-section="+section+"]')?.click()");
  assert.equal(await ev("[...document.querySelectorAll('[data-settings-panel]:not([hidden])')].map(n=>n.dataset.settingsPanel).join()"),section);
  assert.equal(await ev("document.querySelector('.rss-settings-nav [aria-pressed=true]').dataset.section"),section);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
 }
 await ev("document.querySelector('[data-section=refresh]').click()");
 assert.equal(await ev("document.querySelector('[data-pick=foreground] .rss-pref-amount').textContent"),"Off");
 await tap("[data-pref=foreground] [data-step='1']");
 await until("data.preferences.foreground===1&&!pendingPreferences.size","Step immediately saved");
 await tap("[data-pick=foreground]");
 await until("!!document.querySelector('.app-choice-dialog[open]')","Interval presets");
 await ev("[...document.querySelectorAll('.app-choice-dialog button')].find(b=>b.textContent==='Custom').click()");
 await until("!!document.querySelector('.app-question[open] input')","Custom interval");
 await ev("document.querySelector('.app-question input').value='17';document.querySelector('.app-question button[type=submit]').click()");
 await until("data.preferences.foreground===17&&!pendingPreferences.size","Custom saved");
 assert.equal(await ev("document.querySelector('[data-pick=foreground] .rss-pref-amount').textContent"),"17");
 // Existing custom value appears in the choice list; reset to fixture value.
 await tap("[data-pick=foreground]");
 await until("!!document.querySelector('.app-choice-dialog[open]')","Custom retained");
 assert.ok(await ev("[...document.querySelectorAll('.app-choice-dialog button')].some(b=>b.textContent==='17 min'&&b.getAttribute('aria-pressed')==='true')"));
 await ev("[...document.querySelectorAll('.app-choice-dialog button')].find(b=>b.textContent==='Off').click()");
 await until("data.preferences.foreground===0&&!pendingPreferences.size","Restore interval");
 // Coalescence/ordering across different keys: two independent toggle updates.
 await ev("document.querySelector('[data-section=reading]').click();document.querySelector('#rss-layout-options button:nth-child(2)').click()");
 await until("data.preferences.layout===1&&!pendingPreferences.size","Preview chosen");
 assert.equal(await ev("document.querySelector('#rss-layout-options button:nth-child(2)').getAttribute('aria-pressed')"),"true");
 await tap("label:has(#pref-dedup)");
 await until("data.preferences.dedup===0&&!pendingPreferences.size","Full row toggle");
 await tap("label:has(#pref-dedup)",650);
 await until("document.querySelector('#rss-icon-help').open","Toggle explanation");
 assert.equal(await ev("data.preferences.dedup"),0);
 await ev("peaBack()");await until("!document.querySelector('#rss-icon-help').open","Close toggle help");
 await ev("document.querySelector('#pref-dedup').click();document.querySelector('#rss-layout-options button:nth-child(1)').click()");
 await until("data.preferences.dedup===1&&data.preferences.layout===0&&!pendingPreferences.size","Concurrent preference saves");
 await ev("document.querySelector('[data-section=storage]').click()");
 const retained=await ev("data.preferences.retention");
 await tap("[data-pref=retention] [data-step='-1']");
 await until("!!document.querySelector('.app-question[open]')","Retention confirmation");
 await ev("peaBack()");await until("!document.querySelector('.app-question[open]')","Cancel retention");
 assert.equal(await ev("data.preferences.retention"),retained);
 await tap("[data-pref=retention] [data-step='-1']");
 await until("!!document.querySelector('.app-question[open]')","Confirm retention");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await until("data.preferences.retention<"+retained+"&&!pendingPreferences.size","Retention saved");
 await ev("setPreference('retention',"+retained+")");
 await until("data.preferences.retention==="+retained+"&&!pendingPreferences.size","Restore retention");
 await ev("document.querySelector('[data-section=filters]').click()");
 console.log("PASS: sectioned Settings, interval presets/custom, layout preview, row switches, retention confirmation, immediate persistence");
 // Keyword workflow runs on every host, even without the optional regex package.
 await ev("document.querySelector('#new-rule').click()");
 await until("document.querySelector('#rule-dialog').open","Keyword editor");
 const accessibleRuleName=async expected=>{
  const tree=await send("Accessibility.getFullAXTree");
  assert.ok(tree.nodes.some(n=>n.role?.value==="dialog"&&n.name?.value===expected&&!n.ignored),"Computed dialog name: "+expected);
 };
 await accessibleRuleName("Add rule");
 // Nested menu uses the shared revision-checked field chooser. Cancellation
 // leaves the parent dialog and focus intact even on a host without regex.
 await ev("document.querySelector('[data-choice=rule-mode]').focus();document.querySelector('[data-choice=rule-mode]').click()");
 await until("!!document.querySelector('.app-choice-dialog[data-choice-field=rule-mode][open]')","Shared rule choice");
 await ev("peaBack()");
 await until("!document.querySelector('.app-choice-dialog[data-choice-field=rule-mode]')","Nested choice removed");
 assert.equal(await ev("document.querySelector('#rule-dialog').open&&document.activeElement.dataset.choice==='rule-mode'&&document.querySelector('#rule-mode').value==='hide'"),true);
 // Empty target list uses the shared accessible empty-state content.
 await ev("document.querySelector('#rule-scope').value='folder';document.querySelector('#rule-scope').dispatchEvent(new Event('change'));document.querySelector('#rule-target').replaceChildren();document.querySelector('[data-choice=rule-target]').click()");
 await until("!!document.querySelector('.app-choice-dialog[data-choice-field=rule-target][open]')","Empty target choice");
 assert.equal(await ev("document.querySelector('.app-choice-dialog[data-choice-field=rule-target] .app-choice-empty').textContent"),"No folders available.");
 await ev("peaBack()");
 await until("!document.querySelector('.app-choice-dialog[data-choice-field=rule-target]')","Close empty choice");
 await ev("document.querySelector('#rule-scope').value='general';document.querySelector('#rule-scope').dispatchEvent(new Event('change'))");
 assert.equal(await ev("(()=>{const d=document.querySelector('#rule-dialog');return document.getElementById(d.getAttribute('aria-labelledby'))?.textContent||d.getAttribute('aria-label')})()"),"Add rule","Accessible dialog title follows visible heading");
 await ev("document.querySelector('#rule-word').value='Settings keyword fixture';document.querySelector('#rule-form').requestSubmit()");
 await until("!document.querySelector('#rule-dialog').open&&document.querySelector('#rules .rss-rule-open strong')?.textContent==='Settings keyword fixture'","Keyword rule saved");
 await tap("#rules .rss-rule-open",650);
 await until("!!document.querySelector('#rules .rss-rule-menu[open]')","Contextual rule actions");
 assert.equal(await ev("document.querySelector('#rule-dialog').open"),false);
 await ev("document.querySelector('#rules .rss-rule-menu [aria-label=\"Edit rule\"]').click()");
 await until("document.querySelector('#rule-dialog').open","Context edit");
 await accessibleRuleName("Edit rule");
 assert.equal(await ev("(()=>{const d=document.querySelector('#rule-dialog');return document.getElementById(d.getAttribute('aria-labelledby'))?.textContent||d.getAttribute('aria-label')})()"),"Edit rule","Accessible dialog title follows visible heading");
 await ev("document.querySelector('#rule-word').value='Edited settings fixture';document.querySelector('#rule-form').requestSubmit()");
 await until("!document.querySelector('#rule-dialog').open&&document.querySelector('#rules .rss-rule-open strong')?.textContent==='Edited settings fixture'","Rule edited");
 await tap("#rules .rss-rule-open",650);
 await until("!!document.querySelector('#rules .rss-rule-menu[open]')","Context delete");
 await ev("document.querySelector('#rules .rss-rule-menu [aria-label=Delete]').click()");
 await until("!!document.querySelector('.app-question[open]')","Delete requires confirmation");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await until("document.querySelector('#rules').textContent.trim()===''","Rule deleted");
 assert.equal(await ev("document.querySelector('#rss-rule-count').textContent"),"0 rules");
 console.log("PASS: keyword rule create, hold, edit, confirm delete, count");


 console.log("PASS: unified hierarchy, root only immediate folders, legacy redirect, direct additions, discovered title, subscription edit/move in place and preserved data");
 if(process.env.PEA_TEST_PYTHON){
 // Use the real rules API and simulate Android permission without touching a device database.
 await ev("window.notificationRequests=0;window.PeaNative={rssNotificationsReady:()=>false,requestRssNotifications:()=>notificationRequests++}");
 assert.equal(await ev("document.querySelector('#rule-dialog').open"),false);
 await ev("document.querySelector('#new-rule').click()");
 assert.equal(await ev("document.querySelector('#rule-dialog').open"),true);
 await ev("document.querySelector('#rule-kind').value='regex';document.querySelector('#rule-kind').dispatchEvent(new Event('change'));document.querySelector('#rule-field').value='title';document.querySelector('#rule-mode').value='notify';document.querySelector('#rule-mode').dispatchEvent(new Event('change'))");
 assert.equal(await ev("document.querySelector('#rule-example').hidden"),false);
 assert.equal(await ev("document.querySelector('#rss-alert-controls').hidden"),false);
 assert.equal(await ev("document.querySelector('#rss-notification-enable').hidden"),false);
 await ev("document.querySelector('#rss-notification-enable').click()");
 assert.equal(await ev("notificationRequests"),1);
 await ev("document.querySelector('#rule-word').value='Fixture';document.querySelector('#rule-form').requestSubmit()");
 await until("document.querySelector('#rules .rss-rule-open strong')?.textContent==='Fixture'&&document.querySelector('#rules small')?.textContent==='Regex · Title · notify'","Regex notify rule saved");
 let rules=(await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json()).rules;
 assert.equal(rules[0].kind,"regex");assert.equal(rules[0].mode,"notify");assert.equal(rules[0].field,"title");
 await ev("document.querySelector('#new-rule').click()");
 await ev("document.querySelector('#rule-kind').value='regex';document.querySelector('#rule-word').value='(';document.querySelector('#rule-form').requestSubmit()");
 await until("document.querySelector('#rule-status').textContent.includes('Invalid regular expression')","Invalid regex message");
 rules=(await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json()).rules;
 assert.equal(rules.length,1);
 await ev("document.querySelector('#close-rule').click()");
 await tap("#rules .rss-rule-open",650);
 await until("!!document.querySelector('#rules .rss-rule-menu[open]')","Rule contextual hold");
 assert.equal(await ev("document.querySelector('#rule-dialog').open"),false);
 await ev("document.querySelector('#rules button[aria-label=Delete]').click()");
 await until("!!document.querySelector('.app-question[open]')","Delete confirmation");
 await ev("document.querySelector('.app-question button[type=submit]').click()");
 await until("document.querySelector('#rules').textContent.trim()===''","Rule removal");
 await ev("document.querySelector('#new-rule').click()");
 await ev("document.querySelector('#hide-shorts').click()");
 assert.equal(await ev("document.querySelector('#rule-field').value"),"link");
 assert.equal(await ev("document.querySelector('#rule-mode').value"),"hide");
 assert.ok((await ev("document.querySelector('#rule-word').value")).includes("/shorts/"));
 await ev("document.querySelector('#rule-form').requestSubmit()");
 await until("document.querySelector('#rules').textContent.includes('Regex · Link · hide')","Shorts rule saved");
 console.log("PASS: regex rule form, fields, Shorts preset, notify action, permission control, invalid pattern and deletion");
 const choose=async(id,label)=>{
  await ev("document.querySelector('[data-choice="+id+"]').click()");
  await until("document.querySelector('.app-choice-dialog[data-choice-field]')?.open","Custom menu "+id);
  await ev("Array.from(document.querySelectorAll('.app-choice-dialog[data-choice-field] .app-choice-list button')).find(b=>b.textContent.trim()==="+JSON.stringify(label)+").click()");
  await until("!document.querySelector('.app-choice-dialog[data-choice-field]')?.open","Menu closed");
 };
 const state=async()=>await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json();
 await ev("document.querySelector('#rule-scopes [data-scope=folder]').click();document.querySelector('#new-rule').click()");
 assert.equal(await ev("document.querySelector('#rule-scope').value"),"folder");
 assert.equal(await ev("document.querySelectorAll('#rule-form select:not([hidden])').length"),0);
 const folder=(await state()).categories.find(c=>c.subcategory);
 assert.ok(folder);
 const path=[folder.category,folder.subcategory].filter(Boolean).join(" / ");
 await choose("rule-target",path);
 await choose("rule-field","Title");await choose("rule-mode","Highlight");
 await ev("document.querySelector('#rule-word').value='Folder fixture';document.querySelector('#rule-form').requestSubmit()");
 await until("!document.querySelector('#rule-dialog').open&&document.querySelector('#rules').textContent.includes('Folder fixture')","Folder rule saved");
 let saved=(await state()).rules.find(r=>r.keyword==="Folder fixture");
 assert.equal(saved.scope,"folder");assert.equal(saved.folder_id,folder.id);assert.equal(saved.feed_id,null);
 const feed=(await state()).feeds[0],feedPath=[feed.category,feed.subcategory].filter(Boolean).join(" / ");
 await ev("document.querySelector('#rule-scopes [data-scope=feed]').click();document.querySelector('#new-rule').click()");
 await choose("rule-target",feed.title+" · "+feedPath);
 await choose("rule-kind","Keyword or phrase");await choose("rule-mode","Hide");
 await ev("document.querySelector('#rule-word').value='Feed fixture';document.querySelector('#rule-form').requestSubmit()");
 await until("!document.querySelector('#rule-dialog').open&&document.querySelector('#rules').textContent.includes('Feed fixture')","Feed rule saved");
 saved=(await state()).rules.find(r=>r.keyword==="Feed fixture");assert.equal(saved.scope,"feed");assert.equal(saved.feed_id,feed.id);
 await ev("document.querySelector('#rules .rss-rule-open').click()");
 await choose("rule-scope","General");
 assert.equal(await ev("document.querySelector('#rule-target-row').hidden"),true);
 await ev("document.querySelector('#rule-form').requestSubmit()");
 await until("!document.querySelector('#rule-dialog').open&&document.querySelector('#rules').textContent.includes('Feed fixture')","Scope edited");
 saved=(await state()).rules.find(r=>r.keyword==="Feed fixture");assert.equal(saved.scope,"general");assert.equal(saved.feed_id,null);
 await send("Page.navigate",{url:origin+"/rss/settings/?rule_scope=feed&rule_target="+feed.id+"#manage-rules"});
 await until("typeof ready!=='undefined'&&ready&&document.querySelector('#rule-scopes [data-scope=feed]').getAttribute('aria-pressed')==='true'","Scoped shortcut");
 await ev("document.querySelector('#new-rule').click()");
 assert.equal(await ev("document.querySelector('#rule-target').value"),String(feed.id));
 await ev("document.querySelector('[data-choice=rule-mode]').click()");
 await until("document.querySelector('.app-choice-dialog[data-choice-field]')?.open","Nested menu");
 await ev("peaBack()");await until("!document.querySelector('.app-choice-dialog[data-choice-field]')?.open","Back closes menu");
 assert.equal(await ev("document.querySelector('#rule-dialog').open"),true);
 await ev("peaBack()");
 console.log("PASS: three rule scopes, in-app choice menus, scope editing, shortcut and nested Back");

 }

 const result=await(await fetch(origin+"/api/rss/query",{method:"POST",headers:{"X-Local-RSS":"1","Content-Type":"application/json","Origin":origin},body:JSON.stringify({bookmarked:true})})).json();
 await send("Page.navigate",{url:origin+"/rss/article/?id="+result.items[0].id});
 await until("document.querySelectorAll('.rss-translation-actions a').length===3","Translation links");
 for(const [language,label] of [["en","Translate to English"],["it","Translate to Italian"]]){
  const href=await ev(`[...document.querySelectorAll('.rss-translation-actions a')].find(a=>a.textContent===${JSON.stringify(label)}).href`);
  const url=new URL(href);
  assert.equal(url.origin,"https://translate.google.com");
  assert.equal(url.pathname,"/translate");assert.equal(url.searchParams.get("sl"),"auto");
  assert.equal(url.searchParams.get("tl"),language);assert.equal(url.searchParams.get("u"),result.items[0].url);
 }
 assert.equal(await ev("[...document.querySelectorAll('.rss-translation-actions a')].map(a=>a.textContent).join(',')"),"Open original article,Translate to English,Translate to Italian");
 assert.equal(await ev("document.querySelector('.rss-original').href"),result.items[0].url);
 assert.equal(await ev("document.querySelectorAll('.rss-original').length"),1);
 assert.equal(await ev("!!(document.querySelector('.rss-translation-actions').compareDocumentPosition(document.querySelector('.rss-detail-content'))&Node.DOCUMENT_POSITION_FOLLOWING)"),true);
 // The opened fixture is read, but remains bookmarked. Shake hides it in
 // reader only; repeated callbacks cannot toggle it back or mark posts.
 await send("Page.navigate",{url:origin+"/rss/category/?category=Technology&subcategory=Software+Development"});
 await until("typeof peaRssShake==='function'&&rssShakeCalls.length&&document.querySelector('#category-title').textContent.includes('Technology')","Reader shake registered");
 await ev("if(document.querySelector('#unread').getAttribute('aria-pressed')==='true')document.querySelector('#unread').click()");
 await until("!!document.querySelector('#articles article.read')&&document.querySelector('#unread').getAttribute('aria-pressed')==='false'","All posts includes read article");
 await ev("peaRssShake(rssShakeCalls.at(-1).token-1,4)");
 assert.equal(await ev("document.querySelector('#unread').getAttribute('aria-pressed')"),"false");
 await ev("peaRssShake(rssShakeCalls.at(-1).token,4)");
 await until("document.querySelector('#unread').getAttribute('aria-pressed')==='true'&&document.querySelector('#articles').textContent.includes('No unread articles')","Shake hides read");
 await ev("peaRssShake(rssShakeCalls.at(-1).token,4)");
 assert.equal(await ev("document.querySelector('#unread').getAttribute('aria-pressed')"),"true");
 await ev("peaRssBackground()");
 assert.equal(await ev("rssShakeCalls.at(-1).on"),false);
 await ev("peaRssForeground()");
 assert.equal(await ev("rssShakeCalls.at(-1).on"),true);
 await ev("document.querySelector('#unread').click()");
 await until("!!document.querySelector('#articles article.read')","Show read again");
 const finalState=await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json();
 assert.equal(finalState.total,1);assert.equal(finalState.bookmarks,1);
 console.log("PASS: header links, persistent explicit unread filter, shake idempotence, lifecycle and preserved bookmarks");
 // Reading folder plus reuses the same dialog, without leaving the reader.
 assert.equal(await ev("document.querySelector('#add').textContent.trim()"),"");
 assert.equal(await ev("document.querySelector('#add').getAttribute('aria-label')"),"Add feed");
 const readerUrl=await ev("location.href");
 await ev("document.querySelector('#add').click()");
 assert.equal(await ev("document.querySelector('#feed-dialog').open"),true);
 assert.equal(await ev("document.querySelector('#feed-location').textContent"),"Technology / Software Development");
 assert.equal(await ev("document.querySelector('#feed-destination-row').hidden"),true);
 assert.equal(await ev("document.querySelector('#feed-url').value"),"https://");
 await ev("document.querySelector('#feed-url').value='https://example.org/new-website';document.querySelector('#feed-name').value='  Custom feed title  ';document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#discovery-choice').hidden&&!document.querySelector('#save-feed').disabled","Reader discovery");
 await ev("document.querySelector('#discovered-feeds').value='0';document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#feed-dialog').open&&!document.querySelector('#save-feed').disabled","Reader feed saved");
 const readerState=await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json();
 const readerFeed=readerState.feeds.find(f=>f.url==="https://example.org/new.xml");
 assert.equal(readerFeed.title,"Custom feed title");
 assert.equal(readerFeed.category,"Technology");assert.equal(readerFeed.subcategory,"Software Development");
 assert.equal(await ev("location.href"),readerUrl);
 assert.equal(readerState.bookmarks,1);
 console.log("PASS: optional custom name and automatic fallback, inherited folder, saved without navigation; one-line data toolbar");
 const post=async(name,body)=>{const r=await fetch(origin+"/api/rss/"+name,{method:"POST",headers:{"X-Local-RSS":"1","Content-Type":"application/json","Origin":origin},body:JSON.stringify(body)});assert.equal(r.status,200,name);return r.json();};
 await post("test_populate",{});
 await send("Page.navigate",{url:readerUrl});
 await until("document.querySelectorAll('#articles article').length>=40&&!restoringPosition&&!loadingResults","First page");
 await ev("document.querySelector('#more').scrollIntoView()");
 await until("document.querySelectorAll('#articles article').length>=80","Automatic second page");
 await ev("document.querySelector('#more').scrollIntoView()");
 await until("document.querySelector('#more').hidden&&document.querySelectorAll('#articles article').length>=85","Automatic final page");
 assert.equal(await ev("new Set([...document.querySelectorAll('#articles article')].map(a=>a.dataset.id)).size===document.querySelectorAll('#articles article').length"),true);
 // Compare resolved theme colors rather than hard-coding an accent.
 await ev(`window.titleColors=()=>{
  const accent=document.createElement("span"),muted=document.createElement("span");
  accent.style.color="var(--site-accent)";muted.style.color="var(--site-muted)";
  document.body.append(accent,muted);
  const unread=document.querySelector(".rss-item:not(.read) .rss-article-title"),read=document.querySelector(".rss-item.read .rss-article-title");
  const result={unread:getComputedStyle(unread).color===getComputedStyle(accent).color,read:getComputedStyle(read).color===getComputedStyle(muted).color};
  accent.remove();muted.remove();return result;
 }`);
 assert.deepEqual(await ev("titleColors()"),{unread:true,read:true});
 // The article menu is now a gesture-only context menu. Test actual
 // touch holds and hit-testing, including the bottom edge.
 assert.equal(await ev("document.querySelectorAll('.rss-item .app-action-menu summary:not([hidden])').length"),0,"No redundant ellipsis");
 for(const [width,height] of [[393,873],[320,640],[873,393]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});
  for(const nearBottom of [false,true]){
   const selector="#articles article:nth-child("+(nearBottom?12:8)+") .rss-article-title";
   await ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});const r=n.getBoundingClientRect();window.scrollBy(0,r.top+r.height/2-(${nearBottom}?innerHeight-16:innerHeight*.38));})()`);
   await sleep(120);
   const pt=await ev(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   const url=await ev("location.href");
   await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[pt]});
   await sleep(650);
   await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await until("!!document.querySelector('.rss-item .app-action-menu[open]')","Article hold menu open");
   assert.equal(await ev("location.href"),url,"Hold does not open article");
   await sleep(60);
   const geometry=await ev(`(()=>{
    const m=document.querySelector(".rss-item .app-action-menu[open]"),p=m.querySelector(".app-menu-panel"),r=p.getBoundingClientRect(),a=m.articlePress;
    const buttons=[...p.querySelectorAll("button")].filter(b=>!b.disabled);
    const hits=buttons.filter(b=>{const x=b.getBoundingClientRect();return x.top>=r.top&&x.bottom<=r.bottom;}).map(b=>{const x=b.getBoundingClientRect();return b.contains(document.elementFromPoint(x.x+x.width/2,x.y+x.height/2));});
    return {fits:r.left>=0&&r.right<=innerWidth+.5&&r.top>=0&&r.bottom<=innerHeight+.5,up:r.bottom<=a.y+.5,hits,anchorY:a.y,panelTop:r.top,panelBottom:r.bottom,viewportHeight:innerHeight};
   })()`);
   assert.ok(geometry.fits,"Menu fits viewport: "+JSON.stringify(geometry));
   assert.ok(geometry.hits.length>0&&geometry.hits.every(Boolean),"Menu is above adjacent entries: "+JSON.stringify(geometry));
   if(nearBottom){assert.ok(geometry.anchorY>=geometry.viewportHeight-30,"Hold near bottom: "+JSON.stringify(geometry));assert.ok(geometry.up,"Menu opens upward: "+JSON.stringify(geometry));}
   await ev("peaBack()");
   assert.equal(await ev("!!document.querySelector('.rss-item .app-action-menu[open]')"),false);
  }
 }
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true});
 await ev("window.scrollTo(0,0)");
 await sleep(80);
 console.log("PASS: gesture-only article context menu visible and clickable, no navigation after hold, upward at bottom; Back closes");

 await ev("document.querySelector('#articles article .rss-article-title').click()");
 await until("document.querySelector('.rss-detail-title')?.textContent==='Page article 85'&&!!document.querySelector('[aria-label=\"Next article\"]')","Unread neighbor ready");
 assert.equal(await ev("document.querySelector('.rss-detail-content').textContent"),"Fixture paragraph for swipe navigation.");
 await ev("window.scrollTo(0,0)");
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 const swipePoint=await ev("(()=>{const r=document.querySelector('.rss-detail-content').getBoundingClientRect();return {x:300,y:Math.max(100,Math.min(innerHeight-40,r.top+12))}})()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[swipePoint]});
 await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:70,y:swipePoint.y}]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until("document.querySelector('.rss-detail-title')?.textContent==='Page article 83'","Swipe skips read article 84");
 await ev("peaBack()");await until("location.href==="+JSON.stringify(readerUrl)+"&&!!document.querySelector('#category-title')","Swipe back to original folder");
 await send("Page.navigate",{url:origin+"/rss/settings/"});
 await until("document.querySelector('#pref-foreground')?.value==='0'","Settings ready");
 await ev("document.querySelector('[data-section=reading]').click();document.querySelector('#pref-auto_extract').click()");
 await until("data.preferences.auto_extract===1","Opt-in saved");
 await send("Page.navigate",{url:origin+"/rss/article/?id="+result.items[0].id});
 await until("document.querySelector('.rss-detail-content')?.textContent==='Extracted synthetic article text.'","Full article fetched automatically");
 console.log("PASS: automatic pagination, swipe skipping read items, back to folder, opt-in extraction");
 await post("test_large",{});
 await send("Page.navigate",{url:readerUrl});
 await until("document.querySelectorAll('#articles article').length>=40","Large list starts");
 for(let i=0;i<2;i++){await ev("document.querySelector('#more').scrollIntoView()");await until("document.querySelectorAll('#articles article').length>="+(80+40*i),"Load bounded batch");}
 await ev("document.querySelector('#more').scrollIntoView()");await sleep(600);
 assert.equal(await ev("document.querySelectorAll('#articles article').length"),120);
 assert.equal(await ev("document.querySelector('#more').getAttribute('aria-label')"),"Next batch of articles");
 const first=await ev("document.querySelector('#articles article').dataset.id");
 await ev("document.querySelector('#more').click()");
 await until("listStart===120&&document.querySelectorAll('#articles article').length>=40","Next batch");
 assert.notEqual(await ev("document.querySelector('#articles article').dataset.id"),first);
 assert.equal(await ev("document.querySelector('#previous-articles').hidden"),false);
 assert.ok(await ev("[...document.querySelectorAll('#articles article')].every(a=>JSON.parse(a.dataset.signature).summary.length<=181)"));
 await ev("document.querySelector('#previous-articles').click()");
 await until("listStart===0&&document.querySelector('#articles article').dataset.id==="+JSON.stringify(first),"Previous batch");
 console.log("PASS: 120-card RSS memory ceiling, compact summaries and both directions");
 await post("test_toolbar",{});
 await ev("localStorage.setItem('rss-unread','true')");
 const toolbarURL=origin+"/rss/category/?category=Toolbar+fixture";
 const readyCount=async n=>until("document.querySelector('#rss-count-value')?.textContent==="+JSON.stringify(String(n))+"&&!loadingResults","Article count "+n);
 const titles=()=>ev("[...document.querySelectorAll('#articles .rss-article-title')].map(a=>a.textContent)");
 const order=async expected=>until("JSON.stringify([...document.querySelectorAll('#articles .rss-article-title')].map(a=>a.textContent))==="+JSON.stringify(JSON.stringify(expected))+"&&!loadingResults","Sort order "+expected.join(", "));
 await send("Page.navigate",{url:origin+"/rss/category/?category=Toolbar+empty"});await readyCount(0);
 assert.equal(await ev("document.querySelector('#rss-count-label').textContent"),"articles");
 assert.equal(await ev("document.querySelector('#rss-status').textContent"),"");
 assert.equal(await ev("getComputedStyle(document.querySelector('.rss-status-line')).display"),"none");
 assert.equal(await ev("document.querySelector('.rss-list-toolbar').lastElementChild.id"),"rss-count");
 await send("Page.navigate",{url:toolbarURL});await readyCount(3);
 await ev("document.querySelector('#sort-newest').click()");
 await order(["Other newest","Search token middle","Search token oldest"]);
 await ev("document.querySelector('#sort-oldest').click()");
 await order(["Search token oldest","Search token middle","Other newest"]);
 assert.equal(await ev("document.querySelector('#sort-oldest').getAttribute('aria-pressed')"),"true");
 await tap("#sort-source",650);
 await until("document.querySelector('#rss-icon-help').open","Source explanation");
 assert.equal(await ev("sort"),"oldest");await ev("peaBack()");
 await tap("#sort-source");await order(["Search token middle","Other newest","Search token oldest"]);
 await tap("#folder-search-toggle",650);
 await until("document.querySelector('#rss-icon-help').open","Folder search explanation");
 assert.equal(await ev("document.querySelector('#folder-search-row').hidden"),true);await ev("peaBack()");
 await tap("#folder-search-toggle");
 assert.equal(await ev("document.querySelector('#folder-search-row').hidden"),false);
 await ev("document.querySelector('#folder-search-query').value='Search token';document.querySelector('#folder-search-query').dispatchEvent(new Event('input',{bubbles:true}))");
 await readyCount(2);await order(["Search token middle","Search token oldest"]);
 assert.ok(!(await titles()).includes("Search token outside"));
 await tap("#unread");await readyCount(3);assert.ok(await ev("document.querySelector('#unread').getAttribute('aria-pressed')==='false'"));await order(["Search token read","Search token middle","Search token oldest"]);
 await tap("#unread");await readyCount(2);
 await ev("document.querySelector('#folder-search-query').blur()");
 await tap("#articles .rss-article-title");
 await until("location.pathname==='/rss/article/'&&document.querySelector('.rss-detail-content')","Open filtered article");
 assert.equal(await ev("readingContext.filter.q"),"Search token");
 await ev("peaBack()");await until("location.href==="+JSON.stringify(toolbarURL)+"&&document.querySelector('#folder-search-query')?.value==='Search token'","Restore scoped search on Back");
 // Opening the article marks it read, so only one matching unread remains.
 await readyCount(1);assert.equal(await ev("document.querySelector('#rss-count-label').textContent"),"article");await order(["Search token oldest"]);
 await tap("#folder-search-toggle");await readyCount(2);
 assert.equal(await ev("document.querySelector('#folder-search-row').hidden"),true);
 assert.equal(await ev("document.querySelector('#folder-search-query').value"),"");
 await ev("document.querySelector('#sort-newest').click()");await order(["Other newest","Search token oldest"]);
 console.log("PASS: empty folder count in toolbar, all three sort orders, help, scoped search, unread filtering and restored query");
 // Every secondary command must explain its purpose without activating it.
 async function checkHelp(selector,title){
  const before=await ev("location.href");
  await tap(selector,650);
  await until("document.querySelector('#rss-icon-help').open","Secondary help "+title);
  assert.equal(await ev("document.querySelector('#rss-help-title').textContent"),title);
  const backdrop=await ev("(()=>{const r=document.querySelector('#rss-icon-help').getBoundingClientRect();return {x:Math.max(1,r.left-3),y:r.top+r.height/2}})()");
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[backdrop]});
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await until("!document.querySelector('#rss-icon-help').open","Dismiss secondary help "+title);
  assert.equal(await ev("location.href"),before);
 }
 await checkHelp("#folder-up","Parent folder");
 assert.equal(await ev("document.querySelector('#folder-up').tagName"),"BUTTON");
 await ev("document.querySelector('#folder-up').click()");
 await until("location.pathname==='/rss/'&&typeof ready!=='undefined'&&ready","Parent navigation");
 assert.ok(await ev("[...document.querySelectorAll('.rss-row-count small')].every(n=>n.textContent==='unread')"));
 await ev("status('Refreshing…')");
 assert.ok(await ev("document.querySelector('.rss-status-line').getBoundingClientRect().top>=document.querySelector('.rss-category-actions').getBoundingClientRect().bottom"));
 await ev("status('')");
 await send("Page.navigate",{url:origin+"/rss/settings/"});
 await until("typeof ready!=='undefined'&&ready&&!!document.querySelector('#backup')","Settings secondary controls");
 await ev("document.querySelector('[data-section=filters]').click()");
 await checkHelp("#new-rule","Add rule");
 await ev("document.querySelector('[data-section=data]').click()");
 for(const [selector,title] of [["#backup","Export backup"],["#restore","Restore backup"],["#export","Export OPML"],["#import","Import OPML"]])await checkHelp(selector,title);
 await ev("document.querySelector('[data-section=filters]').click();document.querySelector('#new-rule').click()");
 await until("document.querySelector('#rule-dialog').open","Rule editor");
 await tap("#rule-form button[type=submit]",650);
 await until("document.querySelector('#rss-icon-help').open","Save rule help within editor");
 assert.equal(await ev("document.querySelector('#rss-help-title').textContent"),"Save rule");
 await ev("peaBack()");
 await until("!document.querySelector('#rss-icon-help').open&&document.querySelector('#rule-dialog').open","Help Back retains rule editor");
 await ev("peaBack()");
 await until("!document.querySelector('#rule-dialog').open","Close editor");
 for(const route of ["/rss/search/?q=article","/rss/bookmarks/","/rss/history/"]){
  const expected=route.split("?")[0];
  await send("Page.navigate",{url:origin+route});
  await until("typeof ready!=='undefined'&&ready&&!loadingResults&&!!document.querySelector('.rss-article-title')","Originating list "+route);
  await ev("sessionStorage.setItem('rss-hold-race-probe','1');document.querySelector('.rss-article-title').click()");
  await until("location.pathname==='/rss/article/'&&typeof ready!=='undefined'&&ready&&!!document.querySelector('h1.rss-detail-title')&&document.querySelector('#reader-actions .rss-views [aria-current=page]')?.dataset.route==="+JSON.stringify(expected),"Article from "+route);
  assert.equal(await ev("document.querySelector('.rss-views [aria-current=page]').dataset.route"),expected);
  assert.equal(await ev("document.querySelectorAll('main h1').length"),1);
  assert.equal(await ev("document.querySelector('.rss-detail-title').tagName"),"H1");
  const saved=await ev("detail.bookmarked"),read=await ev("detail.read");
  if(expected!=="/rss/history/")await until("window.rssNeighborPending===true||window.rssNeighborSettled===true","Neighbor query started");
  await ev("window.rssActionBefore=document.querySelector('.rss-article-actions button')");
  await checkHelp(".rss-article-actions [aria-label='"+(saved?"Remove bookmark":"Bookmark article")+"']","Bookmark article / Remove bookmark");
  if(expected!=="/rss/history/")await until("window.rssNeighborSettled===true","Neighbor query settled");
  assert.equal(await ev("window.rssActionBefore===document.querySelector('.rss-article-actions button')"),true,"Neighbor refresh preserves the held action");
  await ev("sessionStorage.removeItem('rss-hold-race-probe')");
  await checkHelp(".rss-article-actions [aria-label='Mark unread']","Mark read / Mark unread");
  await ev("document.querySelector('#reader-actions summary').click()");
  await checkHelp(".rss-article-actions [aria-label='Copy article link']","Copy article link");
  await ev("document.querySelector('#reader-actions details').open=false");
  assert.equal(await ev("detail.bookmarked"),saved);
  assert.equal(await ev("detail.read"),read);
  assert.equal(await ev("document.querySelectorAll('.rss-detail-nav a').length"),0);
  await ev("peaBack()");
  await until("location.pathname==="+JSON.stringify(expected)+"&&typeof ready!=='undefined'&&ready","Back retains originating list");
 }
 console.log("PASS: secondary help, nested dialog dismissal, labeled folder count, status placement and article origin selection");

 for(const route of ["/rss/","/rss/category/?category=Technology&subcategory=Software+Development","/rss/search/","/rss/bookmarks/","/rss/history/","/rss/settings/" ,"/rss/article/?id="+result.items[0].id]){
  await send("Page.navigate",{url:origin+route});
  await until("typeof PeaAppearance==='object'&&!!document.querySelector('.rss-views svg')","RSS route ready "+route);
  const expectedTitle=route.startsWith("/rss/category/")?"Technology / Software Development":route.startsWith("/rss/article/")?result.items[0].title:({"/rss/":"Categories","/rss/search/":"Search","/rss/bookmarks/":"Bookmarks","/rss/history/":"History","/rss/settings/":"Settings"})[route];
  await until("document.querySelector('.rss-view-heading h1,h1.rss-detail-title')?.textContent==="+JSON.stringify(expectedTitle),"Visible section title "+route);
  await until("!!document.querySelector('.rss-views button[aria-current=page]')","Selected menu item "+route);
  for(const [width,height] of [[320,480],[873,393],[1280,900]]){
   await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
   await sleep(70);
   assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,route+" "+width);
   if(!route.startsWith("/rss/article/")&&!route.startsWith("/rss/settings/")){
    const layout=await ev(`(()=>{const rows=[...document.querySelectorAll('.rss-views,.rss-category-actions,.rss-list-toolbar')],rects=rows.map(n=>n.getBoundingClientRect());return {heights:rects.map(r=>r.height),gaps:rects.slice(1).map((r,i)=>r.top-rects[i].bottom),borders:rows.map(n=>{const s=getComputedStyle(n);return parseFloat(s.borderTopWidth)+parseFloat(s.borderBottomWidth)}),minTarget:Math.min(...rows.flatMap(n=>[...n.querySelectorAll('button:not([hidden])')].filter(b=>b.getClientRects().length).map(b=>Math.min(b.getBoundingClientRect().width,b.getBoundingClientRect().height))))}})()`);
    assert.ok(layout.heights.every(h=>h>=44&&h<=46),JSON.stringify(layout));
    if(route.startsWith("/rss/category/")&&height<520&&width>=600){
     assert.ok(Math.abs(layout.gaps[0])<1&&layout.gaps.slice(1).every(/** Require the remaining controls to share row two. */ g=>Math.abs(g+44)<1),JSON.stringify(layout));
     assert.ok(await ev("(()=>{const [actions,sort]=[...document.querySelectorAll('.rss-category-actions,.rss-list-toolbar')].map(n=>n.getBoundingClientRect());return Math.abs(actions.width-sort.width)<1&&actions.right<=sort.left+1})()"),"Landscape controls do not overlap");
    }else assert.ok(layout.gaps.every(g=>Math.abs(g)<1),JSON.stringify(layout));
    assert.ok(layout.borders.every(b=>b===0),JSON.stringify(layout));
    assert.ok(layout.minTarget>=43.5,JSON.stringify(layout));
    if(route==="/rss/"||route.startsWith("/rss/category/")){
     assert.ok(await ev("(()=>{const row=document.querySelector('.rss-category-actions').getBoundingClientRect(),filter=document.querySelector('#unread').getBoundingClientRect(),add=document.querySelector('#add').getBoundingClientRect();return Math.abs(filter.left-row.left)<1&&Math.abs(filter.width-row.width/5)<1&&Math.abs(add.right-row.right)<1&&filter.top===add.top})()"),"Filter and Add feed occupy the first and fifth slots");
    }
    assert.equal(await ev(`(()=>{const nav=document.querySelector('.rss-views'),r=nav.getBoundingClientRect(),width=r.width/5;return [...document.querySelectorAll('.rss-list-toolbar button,.rss-list-toolbar #rss-count')].every(n=>{const b=n.getBoundingClientRect(),center=(b.left+b.right)/2;return Math.abs((center-r.left)/width-.5-Math.round((center-r.left)/width-.5))<.025&&(n.id!=='rss-count'||Math.abs(center-(r.left+4.5*width))<1)})})()`),true,"Shared column alignment "+route+" "+width);
   }
   if(route.startsWith("/rss/article/")){
    assert.equal(await ev("document.querySelector('h1.rss-detail-title').getBoundingClientRect().height>0&&!document.querySelector('#reader-actions details').open"),true);
    continue;
   }
   assert.equal(await ev(`(()=>{const h=document.querySelector('.rss-view-heading h1'),n=document.querySelector('.rss-views'),r=h.getBoundingClientRect();return r.width>0&&r.height>0&&(r.bottom<=n.getBoundingClientRect().top+1||r.right<=n.getBoundingClientRect().left+1)&&getComputedStyle(h).visibility==='visible'&&document.querySelectorAll('.rss-view-heading h1').length===1&&n.querySelectorAll('button[data-route]').length===5&&n.querySelectorAll('a[href]').length===0})()`),true,"Heading above icons "+route+" "+width);
  }
  if(["category","search","bookmarks","history"].includes(await ev("document.body.dataset.rssView"))){
   assert.equal(await ev("!document.querySelector('#sort')&&document.querySelectorAll('.rss-list-toolbar [data-sort][aria-pressed=true]').length===1"),true);
  }
  if(route.startsWith("/rss/category/")){
   assert.equal(await ev("document.querySelector('#folder-up').dataset.route"),"/rss/category/?category=Technology");
   assert.equal(await ev("document.querySelector('#category-links').children.length"),0);
  }
 }
 await ev("localStorage.setItem('mnml-language','it')");
 for(const [route,title] of [["/rss/","Categorie"],["/rss/search/","Cerca"],["/rss/bookmarks/","Preferiti"],["/rss/history/","Cronologia"],["/rss/settings/","Impostazioni"]]){
  await send("Page.navigate",{url:origin+route});
  await until("document.documentElement?.lang==='it'&&document.querySelector('.rss-view-heading h1')?.textContent==="+JSON.stringify(title),"Translated section title "+route);
 }
 await ev("document.querySelector('.rss-views button[data-route=\"/rss/search/\"]').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}))");
 await until("document.querySelector('#rss-icon-help').open","Italian icon help");
 assert.equal(await ev("document.querySelector('#rss-help-title').textContent"),"Cerca");
 assert.equal(await ev("document.querySelector('#rss-help-body').textContent"),"Cerca articoli per titolo, fonte o contenuto.");
 await ev("peaBack()");
 console.log("PASS: visible RSS view titles above five icons, all routes at phone portrait, landscape and desktop widths, Italian titles");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
