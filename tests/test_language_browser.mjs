// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-appearance-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,server
from apps.notes import backend as notes
from apps.rss import backend as rss
root=pathlib.Path(sys.argv[1])
notes.DB=root/'notes.sqlite3';rss.DB=root/'rss.sqlite3'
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
 await ev("document.querySelector('[data-language=it]').click()");
 await until("typeof PeaLanguage!=='undefined'&&PeaLanguage.current()==='it'&&document.readyState==='complete'","Italian preference");
 assert.equal(await ev("document.documentElement.lang"),"it");
 assert.equal(await ev("document.querySelector('[data-language=it]').getAttribute('aria-pressed')"),"true");
 assert.equal(await ev("document.querySelector('h2').textContent"),"Lingua");
 const localizedPages=[
  ["/","document.querySelector('a[href=\"/monitor/\"] .app-name').textContent.trim()","Device"],
  ["/","document.querySelector('a[href=\"/media/\"] .app-name').textContent.trim()","Media Studio"],
  ["/monitor/","document.title","Device"],
  ["/media/","document.title","Media Studio"],
  ["/","document.querySelector('a[href=\"/instruments/\"] .app-name').textContent.trim()","Strumenti"],
  ["/monitor/","document.querySelector('a[href=\"#overview\"]').getAttribute('aria-label')","Panoramica"],
  ["/instruments/","document.querySelector('[data-tool=compass] strong').textContent","Bussola"],
  ["/codes/#generate","document.querySelector('#code-format-label').textContent","Codice QR"],
  ["/games/","document.title","Giochi"],
  ["/games/dice/","document.querySelector('#dice-mode-label').textContent","Moneta"],
  ["/games/tetris/","document.querySelector('#tetris-state').textContent","Pronto"],
  ["/media/#images","document.querySelector('#open-image').getAttribute('aria-label')","Apri file immagine"],
  ["/notes/","document.querySelector('header .brand').textContent","note_"],
  ["/rss/","document.querySelector('a[href=\"/rss/settings/\"]').getAttribute('aria-label')","Impostazioni"],
  ["/rss/settings/","document.querySelector('[data-scope=general]').textContent","Generale"],
  ["/nfc/","document.querySelector('a[href=\"#read\"]').getAttribute('aria-label')","Leggi"]
 ];
 for(const [path,expression,expected] of localizedPages){
  await go(path);
  assert.equal(await ev("document.documentElement.lang"),"it",path);
  assert.equal(await ev(expression),expected,path);
 }
 await go("/codes/#generate");
 assert.equal(await ev(`(async()=>{const $=id=>document.getElementById(id);$("code-text").value="Save";$("code-text").dispatchEvent(new Event("input"));await new Promise(r=>setTimeout(r,300));return CodeTools.decode($("code-preview")).text})()`),"Save","Code content never localized");
 await ev("document.querySelector('#code-format-open').click()");
 assert.equal(await ev("document.querySelector('[data-format=qrcode] span').textContent"),"Codice QR");
 await ev("peaBack()");
 await go("/rss/search/");
 await until("typeof ready!=='undefined'&&ready","RSS ready");
 const query=await ev(`api("query",{})`);
 assert.equal(query.items[0].title,"Save");assert.equal(query.items[0].summary,"Close");assert.equal(query.items[0].source,"Settings");
 await go("/rss/settings/");
 await until("typeof ready!=='undefined'&&ready","RSS settings ready");
 await ev("document.querySelector('#new-rule').click();document.querySelector('[data-choice=rule-scope]').click()");
 assert.equal(await ev("document.querySelector('#rule-choice-list').textContent.includes('Cartella')"),true);
 await ev("peaBack();peaBack()");
 await go("/media/#settings");
 assert.equal(await ev("document.querySelector('[data-setting=media-preview-quality] [data-value=balanced]').textContent"),"Bilanciata");
 await ev("document.querySelector('[data-setting=media-preview-quality] [data-value=fast]').click()");
 assert.equal(await ev("MediaPrefs.quality"),"fast");
 await go("/games/dice/");
 assert.equal(await ev(`(()=>{const E=PeaDice;return E.ballAnswers.every(a=>{const translated=tr(a);const lines=E.ballTextLayout(translated,(s,size)=>s.length*size*.62);return lines.map(x=>x.text).join(" ")===translated;})})()`),true,"Italian answers fit");
 await go("/settings/");
 await ev("document.querySelector('[data-language=en]').click()");
 await until("typeof PeaLanguage!=='undefined'&&PeaLanguage.current()==='en'&&document.readyState==='complete'","Restore English");
 assert.equal(await ev("document.querySelector('h2').textContent"),"Language");
 assert.equal(await ev("document.documentElement.lang"),"en");
 // Other screens must carry the same preference without extra app settings.
 for(const path of ["/notes/edit/","/notes/folders/","/notes/reminders/","/notes/search/","/notes/settings/","/rss/bookmarks/","/rss/history/","/rss/category/?category=Folder"]){await go(path);assert.equal(await ev("document.documentElement.lang"),"en");}
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log("PASS: language switching and persistence across all apps, generated labels, exact user data, code payloads, scope and quality IDs, Italian 8-ball answers");
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
