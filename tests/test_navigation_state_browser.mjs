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

for i in range(95):
 notes.action("save",{"id":str(uuid.uuid4()),"revision":0,"title":"Fixture %03d"%i,"blocks":[{"type":"text","runs":[{"text":"Synthetic navigation content","marks":[]}]}]})
rss.action("preferences",{"foreground":0,"background":0,"images":0})
rss.save_feed({"url":"https://example.invalid/feed","title":"Settings","category":"Folder"})
with rss.db() as c:c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) SELECT id,'example','Save','https://example.invalid/article','Close',1,1 FROM feeds")
with rss.db() as c:
 for i in range(150):
  c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) SELECT id,?,?,?,?,?,? FROM feeds",("fixture"+str(i),"Fixture %03d"%i,"https://example.invalid/"+str(i),"Synthetic article summary",100+i,100+i))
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
 await send("Emulation.setDeviceMetricsOverride",{width:360,height:640,deviceScaleFactor:1,mobile:true});
 await go("/planner/search/");
 await until("listInitialized&&!listRestoring","Notes list ready");
 await ev("document.querySelector('#search').value='Fixture';document.querySelector('#search').dispatchEvent(new Event('input'))");
 await sleep(350);await until("offset===40","Search results");
 await ev("document.querySelector('#note-sort').click()");
 await until("document.querySelectorAll('dialog[open] .app-choice-row').length===2","Sort choices");
 await ev("document.querySelectorAll('dialog[open] .app-choice-row')[1].click()");
 await until("document.querySelector('#sort').value==='oldest'","Oldest selected");
 await sleep(200);
 await ev("document.querySelector('#more').click()");
 await until("offset===80","Second page");
 const anchor=await ev("(()=>{const n=document.querySelectorAll('.note-row')[51];window.scrollTo(0,scrollY+n.getBoundingClientRect().top-105);return {id:n.dataset.id,y:n.getBoundingClientRect().top}})()");
 await ev("document.querySelectorAll('.note-row')[52].querySelector('a').click()");
 await until("location.pathname==='/planner/edit/'&&typeof ready!=='undefined'&&ready","Open note");
 await ev("peaBack()");
 await until("location.pathname==='/planner/search/'&&typeof listRestoring!=='undefined'&&!listRestoring&&offset>=80","Return to notes search");
 assert.equal(await ev("document.querySelector('#search').value"),"Fixture");
 assert.equal(await ev("document.querySelector('#sort').value"),"oldest");
 const restored=await ev("document.querySelector('[data-id="+JSON.stringify(anchor.id)+"]').getBoundingClientRect().top");
 assert.ok(Math.abs(restored-anchor.y)<4,"Note scroll restored "+restored+" / "+anchor.y);
 console.log("PASS: notes search, sort, 80-row window and anchored scroll restored");
 await go("/rss/category/?category=Folder");
 await until("listInitialized&&!loadingResults","RSS ready");
 await ev("document.querySelector('#more').click()");
 await until("offset>=80","RSS second page");
 const a=await ev("(()=>{const rows=document.querySelectorAll('#articles article'),n=rows[51];window.scrollTo(0,scrollY+n.getBoundingClientRect().top-110);return {id:n.dataset.id,y:n.getBoundingClientRect().top,next:rows[52].dataset.id,nextY:rows[52].getBoundingClientRect().top}})()");
 await ev("document.querySelectorAll('#articles article')[51].querySelector('.rss-article-title').click()");
 await until("location.pathname==='/rss/article/'&&typeof readingContext!=='undefined'&&!!readingContext&&detail?.read===1","Article read");
 await ev("peaBack()");
 await until("location.pathname==='/rss/category/'&&typeof listInitialized!=='undefined'&&listInitialized&&!restoringPosition&&!loadingResults&&offset>=79","Return to RSS");
 assert.equal(await ev("!!document.querySelector('#articles article[data-id="+JSON.stringify(a.id)+"]')"),false,"Read article disappears");
 const restoredNext=await ev("document.querySelector('#articles article[data-id="+JSON.stringify(a.next)+"]').getBoundingClientRect().top");
 assert.ok(Math.abs(restoredNext-a.y)<4||Math.abs(restoredNext-a.nextY)<4,"Surviving article anchor restored "+restoredNext+" / "+a.y+" / "+a.nextY);
 console.log("PASS: RSS unread article removal, adjacent anchor, restored pagination");
 assert.deepEqual(errors,[]);

}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
