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
 // Create tiny deterministic media fixtures. No live feed, network
 // publisher, microphone, or user content is involved.
 const generate=async(args)=>new Promise((resolve,reject)=>{const p=spawn("ffmpeg",["-hide_banner","-loglevel","error","-y",...args],{stdio:"ignore"});p.on("exit",code=>code===0?resolve():reject(Error("ffmpeg "+code)));p.on("error",reject);});
 await generate(["-f","lavfi","-i","testsrc2=size=160x90:rate=15","-t","5","-c:v","libvpx","-an",dir+"/clip.webm"]);
 await generate(["-f","lavfi","-i","sine=frequency=440:sample_rate=48000","-t","5","-c:a","libopus",dir+"/sound.ogg"]);
 server=spawn(process.env.PEA_TEST_PYTHON||"python3",["-u","-c",`import pathlib,sys,re,io,server
from PIL import Image
from apps.rss import backend as rss
d=pathlib.Path(sys.argv[1])
rss.DB=d/'rss.sqlite3'
rss.action("preferences",{"foreground":0,"background":0,"images":1})
fid=rss.save_feed({"url":"https://example.org/feed","title":"Fixture feed","category":"Media"})
raw=b"""<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Fixture</title><item><title>Mixed media</title><guid>mix</guid><link>https://example.org/article</link><description><![CDATA[<p>First paragraph.</p><img src="/one.png" alt="One"><p>Second paragraph.</p><img src="/two.png" alt="Two"><video src="/clip.webm"></video><script>window.injected=true</script>]]></description><enclosure url="https://example.org/sound.ogg" type="audio/ogg"/><enclosure url="https://example.org/live.m3u8" type="application/vnd.apple.mpegurl"/><media:content url="https://example.org/manifest.mpd" type="application/dash+xml"/></item></channel></rss>"""
def fetch(url,**kw):
 if url.endswith("/feed"):return raw,url,{"url":url,"etag":None,"modified":None}
 if url.endswith(".png") or url.endswith(".ico"):
  buf=io.BytesIO();Image.new("RGB",(120,80),"red" if "one" in url else "blue").save(buf,"PNG");return buf.getvalue(),url
 name=url.rsplit("/",1)[-1]
 if name not in ("clip.webm","sound.ogg"):raise ValueError("Unexpected external request")
 data=(d/name).read_bytes()
 m=re.fullmatch(r"bytes=(\\d+)-(\\d+)",kw["byte_range"])
 start=int(m[1]);end=min(int(m[2]),len(data)-1)
 return data[start:end+1],url,{"status":206,"content_type":"video/webm" if name.endswith("webm") else "audio/ogg","content_range":f"bytes {start}-{end}/{len(data)}"}
rss.fetch=fetch
rss.refresh(fid)
video_feed=rss.save_feed({"url":"https://example.org/videos","title":"Videos","category":"Youtube"})["id"]
with rss.db() as c:
 c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added,image) VALUES(?,?,?,?,?,?,?,?)",(video_feed,"youtube","A moderately long YouTube video title fits here","https://www.youtube.com/watch?v=abcdefghijk","Video description",1,1,"https://example.org/one.png"))
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
print(http.server_port,flush=True)
http.serve_forever()`,dir],{stdio:["ignore","pipe","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}});
 const port=await new Promise((resolve,reject)=>{server.stdout.once("data",d=>resolve(Number(d.toString().trim())));server.once("exit",()=>reject(Error("server exited")));});
 const origin="http://127.0.0.1:"+port;
 browser=spawn(process.env.CHROMIUM||"chromium",["--headless","--disable-gpu","--autoplay-policy=no-user-gesture-required","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir+"/profile","about:blank"],{stdio:"ignore"});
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
 await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.streamCalls=[];window.youtubeCalls=[];window.PeaNative={rssPlayStream:(id,key,license,token)=>streamCalls.push({id,key,license,token}),rssPlayYoutube:(id,videoId)=>youtubeCalls.push({id,videoId})};"});
 await send("Network.enable");
 const requests=[],exceptions=[];
 const previous=ws.onmessage;
 ws.onmessage=e=>{previous(e);const x=JSON.parse(e.data);if(x.method==="Network.requestWillBeSent")requests.push(x.params.request.url);if(x.method==="Runtime.exceptionThrown")exceptions.push(x.params.exceptionDetails.text);};
 await send("Emulation.setDeviceMetricsOverride",{width:360,height:740,deviceScaleFactor:1,mobile:true});
 const query=await (await fetch(origin+"/api/rss/query",{method:"POST",headers:{"X-Local-RSS":"1","Content-Type":"application/json","Origin":origin},body:"{}"})).json();
 const id=query.items.find(i=>i.title==="Mixed media").id;
 const article=await (await fetch(origin+"/api/rss/article",{method:"POST",headers:{"X-Local-RSS":"1","Content-Type":"application/json","Origin":origin},body:JSON.stringify({id})})).json();
 const video=article.blocks.find(b=>b.kind==="video"),audio=article.blocks.find(b=>b.kind==="audio");
 const route=b=>origin+"/api/rss/media/"+id+"/"+b.key;
 const range=await fetch(route(video),{headers:{Range:"bytes=0-63"}});
 assert.equal(range.status,206);assert.ok(range.headers.get("content-range").startsWith("bytes 0-63/"));assert.equal((await range.arrayBuffer()).byteLength,64);
 assert.equal((await fetch(route(video),{headers:{"Sec-Fetch-Site":"cross-site"}})).status,403);
 assert.equal((await fetch(origin+"/api/rss/media/"+id+"/"+"0".repeat(32))).status,404);
 await send("Page.navigate",{url:origin+"/rss/article/?id="+id});
 await until("document.querySelectorAll('.rss-inline-image').length===2&&document.querySelectorAll('.rss-player').length===4","Media article loaded");
 await until("[...document.querySelectorAll('.rss-inline-image img')].every(i=>i.complete&&i.naturalWidth>0)","Both images decoded");
 assert.deepEqual(await ev("[...document.querySelector('.rss-detail-content').children].map(n=>n.tagName)"),["P","FIGURE","P","FIGURE","FIGURE","FIGURE","FIGURE","FIGURE"]);
 assert.equal(await ev("!!window.injected"),false);
 assert.equal(await ev("document.querySelectorAll('audio[src],video[src],iframe').length"),0);
 assert.ok(!requests.includes(route(video))&&!requests.includes(route(audio)),"No audio/video requests before Play");
 // Media controls retain their purpose help across play/pause state changes.
 await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
 const hold=async(selector,title)=>{
  const point=await ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});n.scrollIntoView({block:"center"});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});await sleep(650);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await until("document.querySelector('#rss-icon-help').open","Media help "+title);
  assert.equal(await ev("document.querySelector('#rss-help-title').textContent"),title);
  await ev("peaBack()");await until("!document.querySelector('#rss-icon-help').open","Close media help");
 };
 await hold(".rss-player-video [aria-label=Play]","Play / Pause");
 await hold(".rss-player-video [aria-label=Stop]","Stop");
 await hold(".rss-stream [aria-label=Widevine]","Widevine");
 assert.equal(await ev("document.querySelectorAll('audio[src],video[src]').length"),0);
 assert.equal(await ev("streamCalls.length"),0);
 await ev("document.querySelector('.rss-player-video [aria-label=Play]').click()");
 await until("document.querySelector('video').currentTime>.15&&!document.querySelector('video').paused","Video plays through local endpoint");
 assert.ok(await ev("document.querySelector('video').videoWidth")>0);
 await hold(".rss-player-video [aria-label=Pause]","Play / Pause");
 assert.equal(await ev("document.querySelector('video').paused"),false);

 await ev("window.playerBefore=document.querySelector('video');renderArticle()");
 assert.equal(await ev("window.playerBefore===document.querySelector('video')"),true,"Reader rerender preserves media element");
 await ev("document.querySelector('.rss-player-video input').value=2;document.querySelector('.rss-player-video input').dispatchEvent(new Event('input'))");
 await until("document.querySelector('video').currentTime>=2","Seek video");
 await ev("document.querySelector('.rss-player-audio [aria-label=Play]').click()");
 await until("document.querySelector('audio').currentTime>.1&&!document.querySelector('audio').paused","Audio plays");
 assert.equal(await ev("document.querySelector('video').paused"),true,"Single active player");
 await ev("document.querySelector('.rss-player-audio [aria-label=Stop]').click()");
 assert.equal(await ev("document.querySelector('audio').hasAttribute('src')"),false);
 assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth+1"));
 assert.deepEqual(exceptions,[]);
 assert.ok(requests.every(u=>u.startsWith(origin)||u.startsWith("data:")),"No direct external requests");
 const hls=article.blocks.find(b=>b.kind==="hls"),dash=article.blocks.find(b=>b.kind==="dash");
 assert.equal(await ev("document.querySelectorAll('.rss-stream').length"),2);
 assert.equal(await ev("streamCalls.length"),0);
 await ev("document.querySelector('.rss-stream [aria-label=Play]').click()");
 await until("streamCalls.length===1","Explicit adaptive playback");
 assert.equal(await ev("streamCalls[0].key"),hls.key);
 assert.equal(await ev("streamCalls[0].license"),"");
 await ev("peaRssStreamResult(streamCalls[0].token,'')");
 await ev("document.querySelectorAll('.rss-stream [aria-label=Widevine]')[1].click()");
 await until("!!document.querySelector('.app-question[open]')","Widevine license dialog");
 await ev("document.querySelector('.app-question [aria-label=Cancel]').click()");
 await sleep(60);assert.equal(await ev("streamCalls.length"),1);
 await ev("document.querySelectorAll('.rss-stream [aria-label=Widevine]')[1].click()");
 await until("!!document.querySelector('.app-question[open]')","Widevine license dialog again");
 await ev("document.querySelector('.app-question input').value='https://example.org/license';document.querySelector('.app-question button[type=submit]').click()");
 await until("streamCalls.length===2","Authorized license URL provided");
 assert.equal(await ev("streamCalls[1].key"),dash.key);
 assert.equal(await ev("streamCalls[1].license"),"https://example.org/license");
 await ev("peaRssStreamResult(streamCalls[1].token,'')");
 assert.ok(requests.every(u=>u.startsWith(origin)||u.startsWith("data:")));
 console.log("PASS: native HLS/DASH routing, explicit Widevine configuration, cancellation, no automatic requests");
 console.log("PASS: real image/video/audio decode, safe local byte ranges, no autoplay, seek, player exclusivity, rerender, stop, 360px layout");
 await fetch(origin+"/api/rss/preferences",{method:"POST",headers:{"X-Local-RSS":"1","Content-Type":"application/json","Origin":origin},body:'{"images":0}'});
 await send("Page.reload");
 await until("typeof ready!=='undefined'&&ready&&document.querySelectorAll('.rss-player').length===4","Images disabled");
 assert.equal(await ev("document.querySelectorAll('.rss-inline-image,.rss-detail-image').length"),0);
 console.log("PASS: image preference retained");
 await send("Page.navigate",{url:origin+"/rss/category/?category=Youtube"});
 await until("typeof loadingResults!=='undefined'&&!loadingResults&&document.querySelectorAll('#articles article').length===1","Standalone video folder");
 assert.equal(await ev("document.querySelectorAll('.rss-video-label').length"),0);
 for(const width of [320,360,600]){
  await send("Emulation.setDeviceMetricsOverride",{width,height:740,deviceScaleFactor:1,mobile:width<600});
  await sleep(100);
  assert.equal(await ev("(()=>{const n=document.querySelector('.rss-article-title'),s=getComputedStyle(n);return s.whiteSpace==='nowrap'&&n.getBoundingClientRect().height<=parseFloat(s.lineHeight)+1&&n.style.getPropertyValue('--rss-title-fit')!==''})()"),true);
 }
 await ev("document.querySelector('.rss-article-title').click()");
 await until("typeof ready!=='undefined'&&ready&&!!document.querySelector('#article-detail.rss-video-mode .rss-youtube-start')","Video mode");
 assert.equal(await ev("document.querySelector('.rss-detail-content').firstElementChild.classList.contains('rss-youtube-player')"),true);
 assert.equal(await ev("document.querySelectorAll('iframe,.rss-video-label,.rss-detail-image').length"),0);
 assert.equal(await ev("youtubeCalls.length"),0);
 assert.equal(await ev("getComputedStyle(document.querySelector('.rss-detail-title')).whiteSpace"),"nowrap");
 await ev("document.querySelector('.rss-youtube-start').click()");
 assert.deepEqual(await ev("youtubeCalls"),[{id:query.items.find(i=>i.title==="A moderately long YouTube video title fits here").id,videoId:"abcdefghijk"}]);
 assert.equal(await ev("document.querySelectorAll('iframe').length"),0,"No external iframe in app WebView");
 assert.ok(requests.every(u=>u.startsWith(origin)||u.startsWith("data:")),"Native playback delegated without external requests");
 // Exercise the standalone browser path without contacting a publisher.
 await send("Network.setBlockedURLs",{urls:["https://www.youtube-nocookie.com/*"]});
 await ev("delete PeaNative.rssPlayYoutube;document.querySelector('.rss-youtube-start').click()");
 assert.equal(await ev("document.querySelector('.rss-youtube-frame').src"),"https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1");
 assert.equal(await ev("document.querySelector('.rss-youtube-frame').getAttribute('sandbox')"),"allow-scripts allow-same-origin allow-presentation");
 await ev("stopRssYoutubeFrames(articleBody)");
 assert.equal(await ev("document.querySelectorAll('iframe').length===0&&!document.querySelector('.rss-youtube-start').hidden"),true);
 console.log("PASS: exact folder video card, one-line titles, player-first detail, no pre-Play provider request, native delegation and bounded browser embed lifecycle");

}finally{
 ws?.close();for(const p of [browser,server])if(p){p.kill();await new Promise(r=>{if(p.exitCode!==null||p.signalCode!==null)r();else p.once("exit",r);});}
 await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
