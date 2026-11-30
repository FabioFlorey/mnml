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
rss.discover=lambda d: {"feeds":[{"url":"https://example.org/new.xml","title":"New fixture"},{"url":"https://example.org/other.xml","title":"Other fixture"}]}
rss.refresh=lambda d: {"new":0}
def extract_fixture(d):
 with rss.db() as c:
  c.execute("INSERT OR REPLACE INTO reader_extracted(item_id,content) VALUES(?,?)",(int(d["id"]),"Extracted synthetic article text."))
  return rss.features.article(c,d)
rss.extract_article=extract_fixture
original_action=rss.action
def fixture_action(name,d):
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
 assert.equal(await ev("!!document.querySelector('[aria-label=\"Open Tech / Science\"]')"),false);
 await tap('[aria-label="Open Tech"]');
 await until("!!document.querySelector('[aria-label=\"Open Tech / Science\"]')","Only immediate subfolders");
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
 await ev("document.querySelector('#feed-url').value='https://example.org/website';document.querySelector('#feed-name').value='   ';document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#discovery-choice').hidden&&!document.querySelector('#save-feed').disabled","Choose discovered feed");
 await ev("document.querySelector('#discovered-feeds').value='1';document.querySelector('#feed-form').requestSubmit()");
 await until("!document.querySelector('#feed-dialog').open&&!document.querySelector('#save-feed').disabled","Feed saved");
 let library=(await(await fetch(origin+"/api/rss/state",{headers:{"X-Local-RSS":"1"}})).json());
 let added=library.feeds.find(f=>f.title==="Other fixture");
 assert.equal(added.category,"Technology");assert.equal(added.subcategory,"Software Development");assert.equal(added.url,"https://example.org/other.xml");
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
 for(const [width,height] of [[320,480],[393,873],[873,393],[1280,900]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(70);
  assert.equal(await ev("(()=>{const buttons=[...document.querySelectorAll('#data-toolbar button')];return buttons.length===2&&buttons.every(b=>b.getBoundingClientRect().top===buttons[0].getBoundingClientRect().top&&b.getBoundingClientRect().height>=44&&b.textContent.trim().length>0)})()"),true,"Labeled backup controls "+width);
 }
 assert.equal(await ev("document.querySelector('#manage-data h2').textContent"),"Backup and restore");
 assert.equal(await ev("document.querySelector('#data-actions')"),null);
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
  await until("document.querySelector('#rule-choice-dialog').open","Custom menu "+id);
  await ev("Array.from(document.querySelectorAll('#rule-choice-list button')).find(b=>b.textContent.trim()==="+JSON.stringify(label)+").click()");
  await until("!document.querySelector('#rule-choice-dialog').open","Menu closed");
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
 await until("document.querySelector('#rule-choice-dialog').open","Nested menu");
 await ev("peaBack()");await until("!document.querySelector('#rule-choice-dialog').open","Back closes menu");
 assert.equal(await ev("document.querySelector('#rule-dialog').open"),true);
 await ev("peaBack()");
 console.log("PASS: three rule scopes, in-app choice menus, scope editing, shortcut and nested Back");

 }

 const result=await(await fetch(origin+"/api/rss/query",{method:"POST",headers:{"X-Local-RSS":"1","Content-Type":"application/json","Origin":origin},body:JSON.stringify({bookmarked:true})})).json();
 await send("Page.navigate",{url:origin+"/rss/article/?id="+result.items[0].id});
 await until("document.querySelectorAll('.rss-translation-actions a').length===3","Translation links");
 for(const [language,label] of [["en","ENG"],["it","ITA"]]){
  const href=await ev(`[...document.querySelectorAll('.rss-translation-actions a')].find(a=>a.textContent===${JSON.stringify(label)}).href`);
  const url=new URL(href);
  assert.equal(url.origin,"https://translate.google.com");
  assert.equal(url.pathname,"/translate");assert.equal(url.searchParams.get("sl"),"auto");
  assert.equal(url.searchParams.get("tl"),language);assert.equal(url.searchParams.get("u"),result.items[0].url);
 }
 assert.equal(await ev("[...document.querySelectorAll('.rss-translation-actions a')].map(a=>a.textContent).join(',')"),"ORIGINAL,ENG,ITA");
 assert.equal(await ev("document.querySelector('.rss-original').href"),result.items[0].url);
 assert.equal(await ev("document.querySelectorAll('.rss-original').length"),1);
 assert.equal(await ev("!!(document.querySelector('.rss-translation-actions').compareDocumentPosition(document.querySelector('.rss-detail-content'))&Node.DOCUMENT_POSITION_FOLLOWING)"),true);
 // The opened fixture is read, but remains bookmarked. Shake hides it in
 // reader only; repeated callbacks cannot toggle it back or mark posts.
 await send("Page.navigate",{url:origin+"/rss/category/?category=Technology&subcategory=Software+Development"});
 await until("typeof peaRssShake==='function'&&rssShakeCalls.length&&document.querySelector('#category-title').textContent.includes('Technology')","Reader shake registered");
 await ev("if(document.querySelector('#unread').getAttribute('aria-pressed')==='true')document.querySelector('#unread').click()");
 await until("!!document.querySelector('#articles article.read')&&document.querySelector('#unread').getAttribute('aria-label')==='All posts'&&document.querySelector('#unread').textContent.trim()===''","All posts includes read article");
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
 await until("document.querySelectorAll('#articles article').length>=40","First page");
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
   const selector="#articles article:nth-child(8) .rss-article-title";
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
 await ev("document.querySelector('#pref-auto_extract').click()");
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
 for(const route of ["/rss/","/rss/category/?category=Technology&subcategory=Software+Development","/rss/search/","/rss/bookmarks/","/rss/history/","/rss/settings/" ,"/rss/article/?id="+result.items[0].id]){
  await send("Page.navigate",{url:origin+route});
  await until("typeof PeaAppearance==='object'&&!!document.querySelector('.rss-views svg')","RSS route ready "+route);
  for(const [width,height] of [[320,480],[873,393],[1280,900]]){
   await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
   await sleep(70);
   assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,route+" "+width);
  }
  if(route.startsWith("/rss/category/")){
   assert.equal(await ev("document.querySelector('#folder-up').getAttribute('href')"),"/rss/category/?category=Technology");
   assert.equal(await ev("document.querySelector('#category-links').children.length"),0);
  }
 }
 console.log("PASS: all eight RSS screens at phone portrait, landscape and desktop widths");
}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
