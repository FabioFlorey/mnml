// Delayed export completion against real synthetic video files and editor controls.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pea-media-borders-"));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn("python3",["-u","-c","import server; http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler); port=http.server_port; server.HOSTS={f'127.0.0.1:{port}'}; print(port,flush=True); http.serve_forever()"],{stdio:["ignore","pipe","ignore"]});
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
 await send("Runtime.enable");await send("Network.enable");
 // Generate synthetic finite-duration MP4s, never use personal media.
 const fixture=async(name,color,seconds)=>{
  const out=path.join(dir,name);
  const process=spawn("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-f","lavfi","-i","color=c="+color+":s=96x64:r=10:d="+seconds,"-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart","-threads","1",out],{stdio:"inherit"});
  await new Promise((resolve,reject)=>{process.on("error",reject);process.on("exit",code=>code===0?resolve():reject(Error("Fixture encoding failed "+code)));});
  return (await fs.readFile(out)).toString("base64");
 };
 const original=await fixture("original.mp4","blue",4),edited=await fixture("edited.mp4","red",2);
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});
 await send("Page.navigate",{url:origin+"/media/#video"});await sleep(600);
 const run=async function(original,edited){
  const $=id=>document.getElementById(id),sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m);};
  const until=async(fn,m)=>{for(let i=0;i<200;i++){if(fn())return;await sleep(25);}throw Error(m+" | "+$("video-status").textContent);};
  const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
  const originalBytes=bytes(original),editedBytes=bytes(edited),body=blob=>new Response(blob,{headers:{"Content-Type":blob.type}});
  const mp4=b=>new Blob([b],{type:"video/mp4"});
  const requests=[],exports=[];
  let resolveSave,delayTrim=false,trimStarted=false;
  const fetchOriginal=window.fetch;
  window.fetch=async(url,opt)=>{
   const u=new URL(url,location.href);if(u.pathname!=="/api/media/edit")return fetchOriginal(url,opt);
   const op=u.searchParams.get("op");
   if(op==="transcribe")return body(new Blob(["1\n00:00:00,500 --> 00:00:01,500\nFirst caption\n"],{type:"text/plain"}));
   if(op==="trim"){
    if(delayTrim){trimStarted=true;await new Promise((resolve,reject)=>{if(opt.signal.aborted)reject(new DOMException("Cancelled","AbortError"));else opt.signal.addEventListener("abort",()=>reject(new DOMException("Cancelled","AbortError")),{once:true});});}
    return body(mp4(editedBytes));
   }
   if(op==="subtitles"){
    const raw=await opt.body.arrayBuffer(),n=new DataView(raw).getUint32(0,false);
    requests.push({cues:JSON.parse(new TextDecoder().decode(raw.slice(4,4+n))),media:Array.from(new Uint8Array(raw.slice(4+n)))});
    return body(mp4(editedBytes));
   }
   throw Error("Unexpected request "+op);
  };
  AppUI.download=(blob,name)=>{exports.push({blob,name});return new Promise(r=>resolveSave=r);};
  const file=new File([originalBytes],"original.mp4",{type:"video/mp4"});
  check(await MediaImports.video(file,true),"Video import");
  delayTrim=true;$("video-end").value="0:02.000";$("video-trim-apply").click();
  await until(()=>trimStarted,"Delayed processing");
  check(peaBack(),"Back consumes active operation");
  await until(()=>$("video-status").textContent==="Cancelled."&&!$("video-trim-apply").disabled,"Processing cancelled");
  check($("video-preview").duration>3.9&&location.hash==="#video","Original media retained on cancellation");
  delayTrim=false;$("video-trim-reset").click();

  $("video-subtitles-tab").click();await until(()=>$("video-subtitles-tab").getAttribute("aria-pressed")==="true","Subtitle tool");
  $("video-sub-auto").click();await until(()=>$("video-sub-text").value==="First caption","Generated subtitle");
  check(MediaUnsaved.video(),"Caption is unsaved");
  $("video-save").click();await until(()=>exports.length===1,"First export");
  check($("video-save").disabled,"Only one export per editor");
  $("video-sub-text").value="New caption";$("video-sub-text").dispatchEvent(new Event("input"));
  resolveSave(true);await until(()=>!$("video-save").disabled,"First export complete");
  check(MediaUnsaved.video(),"Newer caption must stay unsaved");
  check(requests[0].cues[0].text==="First caption"&&requests[0].media.length===originalBytes.length&&requests[0].media.every((b,i)=>b===originalBytes[i]),"Exported exact original caption/media");
  $("video-save").click();await until(()=>exports.length===2,"Second export");check(requests[1].cues[0].text==="New caption","Latest caption exported");
  resolveSave(true);await until(()=>!$("video-save").disabled,"Second complete");check(!MediaUnsaved.video(),"Exact saved caption revision");
  // Start another export, edit the underlying clip while its picker is open.
  $("video-save").click();await until(()=>exports.length===3,"Third export");
  $("video-trim-tab").click();await until(()=>$("video-trim-tab").getAttribute("aria-pressed")==="true","Trim tool");
  $("video-end").value="0:02.000";$("video-trim-apply").click();
  await until(()=>$("video-preview").duration<2.1&&!$("video-trim-apply").disabled,"Trimmed revision");
  resolveSave(true);await until(()=>!$("video-save").disabled,"Third complete");
  check(MediaUnsaved.video(),"Newer media revision must stay unsaved");
  $("video-save").click();await until(()=>exports.length===4,"Fourth export");
  check(requests[3].media.length===editedBytes.length&&requests[3].media.every((b,i)=>b===editedBytes[i]),"New media bytes sent");
  resolveSave(false);await until(()=>!$("video-save").disabled,"Cancelled export");
  check(MediaUnsaved.video(),"Cancelled export cannot mark saved");
  $("video-save").click();await until(()=>exports.length===5,"Retry export");
  resolveSave(true);await until(()=>!$("video-save").disabled,"Retry complete");
  check(!MediaUnsaved.video(),"Successful retry marks correct revision saved");
  check(peaBack(),"Back closes exported editor");
  await until(()=>$("open-video").hidden===false,"Return to import");
  check(location.hash==="#video","Editor closed without leaving active tab");
  check(await MediaImports.video(file,true),"Reimport");
  $("video-end").value="0:02.000";
  check(peaBack(),"Back opens discard confirmation");
  await until(()=>document.querySelector(".app-question[open]"),"Discard prompt");
  document.querySelector(".app-question[open] [aria-label=Cancel]").click();
  await sleep(60);check(!$("video-preview").hidden&&$("video-end").value==="0:02.000","Cancel retains edits");
  check(peaBack(),"Back confirms close");
  await until(()=>document.querySelector(".app-question[open]"),"Discard prompt again");
  document.querySelector(".app-question[open] button[type=submit]").click();
  await until(()=>!$("open-video").hidden,"Discard returns to import");

  return "PASS: real video editor, delayed export, caption/media revision isolation, single export, cancelled export and retry";
 };
 console.log(await ev("("+run.toString()+")("+JSON.stringify(original)+","+JSON.stringify(edited)+")"));
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
}finally{
 ws?.close();browser?.kill();server.kill();await sleep(250);await fs.rm(dir,{recursive:true,force:true});
}
