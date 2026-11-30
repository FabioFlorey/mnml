"use strict";
const MediaSubtitles=(()=>{
 const MAX=200,MAX_BYTES=65536;
 const time=MediaSources.formatTime;
 function normalize(cues,duration){
  if(!Array.isArray(cues)||!cues.length||cues.length>MAX)throw Error("Generate 1–200 subtitle cues.");
  const clean=cues.map(c=>{
   const start=Number(c.start),end=Number(c.end),text=String(c.text).replace(/\r\n?/g,"\n").trim();
   if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>duration+.001||end-start<.05)throw Error("Invalid subtitle interval.");
   if(!text||text.length>500||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text))throw Error("Each subtitle must contain 1–500 valid characters.");
   return {start:Math.round(start*1000)/1000,end:Math.min(duration,Math.round(end*1000)/1000),text};
  }).sort((a,b)=>a.start-b.start);
  for(let i=1;i<clean.length;i++)if(clean[i].start<clean[i-1].end-.001)throw Error("Subtitle intervals cannot overlap.");
  if(new TextEncoder().encode(JSON.stringify(clean)).length>MAX_BYTES)throw Error("Subtitles exceed 64 KiB.");
  return clean;
 }
 function parseSRT(text,duration,generated=false){
  const blocks=text.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").trim().split(/\n[ \t]*\n/);
  const ts=s=>{const m=s.match(/^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{3})$/);if(!m)throw Error("Invalid SRT timestamp.");return +m[1]*3600+ +m[2]*60+ +m[3]+ +m[4]/1000;};
  const parsed=blocks.map(block=>{
   const lines=block.split("\n");
   if(/^\d+$/.test(lines[0].trim()))lines.shift();
   const match=lines.shift()?.trim().match(/^(\S+)\s+-->\s+(\S+)(?:\s.*)?$/);
   if(!match)throw Error("Invalid SRT cue.");
   return {start:ts(match[1]),end:ts(match[2]),text:lines.join("\n")};
  });
  if(generated){
   for(const cue of parsed){cue.start=Math.max(0,cue.start);cue.end=Math.min(duration,cue.end);}
   for(let i=1;i<parsed.length;i++)parsed[i-1].end=Math.min(parsed[i-1].end,parsed[i].start);
   return normalize(parsed.filter(c=>c.end-c.start>=.05&&c.text.trim()),duration);
  }
  return normalize(parsed,duration);
 }
 function create(player,callbacks){
  const $=id=>document.getElementById("video-sub-"+id),stage=player.parentElement,overlay=$("overlay"),list=$("list");
  const start=$("start"),end=$("end"),text=$("text"),error=$("status");
  let cues=[],selected=-1,active=false,locked=false,draftDirty=false,past=[],future=[];
  const report=t=>{error.textContent=t;};
  const duration=()=>callbacks.duration();
  const valid=()=>callbacks.ready()&&!locked;
  function geometry(){
   if(!active||!player.videoWidth||!player.videoHeight)return;
   const scale=Math.min(stage.clientWidth/player.videoWidth,stage.clientHeight/player.videoHeight);
   const w=player.videoWidth*scale,h=player.videoHeight*scale;
   overlay.style.width=w+"px";overlay.style.height=h+"px";
   overlay.style.left=(stage.clientWidth-w)/2+"px";overlay.style.top=(stage.clientHeight-h)/2+"px";
   overlay.style.fontSize=Math.max(9,Math.min(w,h)*.055)+"px";
   overlay.style.padding="0 "+w*.05+"px "+h*.075+"px";
  }
  function preview(){
   if(!active){overlay.hidden=true;return;}
   geometry();const t=player.currentTime||0;
   let current=cues.find(c=>t>=c.start&&t<c.end);
   if(draftDirty&&t>=MediaSources.parseTime(start.value)&&t<MediaSources.parseTime(end.value)&&text.value.trim())current={text:text.value};
   overlay.firstElementChild.textContent=current?.text||"";
   overlay.hidden=!current;
  }
  function fields(){
   const d=duration(),t=Math.min(Math.max(0,d-.05),player.currentTime||0);
   const c=cues[selected];
   start.value=MediaSources.formatTime(c?.start??t);
   end.value=MediaSources.formatTime(c?.end??Math.min(d,t+2));
   text.value=c?.text||"";draftDirty=false;report("");preview();
  }
  function render(){
   list.replaceChildren();
   cues.forEach((c,i)=>{
    const row=document.createElement("button");row.type="button";row.className="subtitle-cue";row.disabled=locked;row.setAttribute("aria-pressed",String(i===selected));
    const label=document.createElement("span");label.textContent=time(c.start)+" – "+time(c.end);
    const body=document.createElement("span");body.textContent=c.text;row.append(label,body);
    row.addEventListener("click",()=>{
     if(!valid())return;
     if(i===selected){if(!saveCue())return;}
     else{
      if(!saveCue())return;
      selected=cues.findIndex(x=>x.start===c.start&&x.end===c.end&&x.text===c.text);
      if(selected<0)return;
     }
     fields();callbacks.stop();player.currentTime=cues[selected].start;render();
    });
    list.append(row);
   });
   $("count").textContent=cues.length+" subtitle"+(cues.length===1?"":"s");
   $("edit").hidden=!cues.length;
   for(const field of [start,end,text,$("start-here"),$("end-here")])field.disabled=locked||selected<0;
   $("delete").disabled=locked||selected<0;
   callbacks.changed();preview();
  }
  function checkpoint(){past.push(cues.map(c=>({...c})));if(past.length>20)past.shift();future=[];}
  function saveCue(){
   if(!draftDirty)return true;
   if(selected<0||!cues[selected])return false;
   try{
    const candidate={start:MediaSources.parseTime(start.value),end:MediaSources.parseTime(end.value),text:text.value};
    const items=cues.slice();
    items[selected]=candidate;
    const normalized=normalize(items,duration());
    const key=normalize([candidate],duration())[0];
    checkpoint();cues=normalized;selected=cues.findIndex(c=>c.start===key.start&&c.end===key.end&&c.text===key.text);
    fields();render();return true;
   }catch(e){report(e.message);return false;}
  }
  $("delete").addEventListener("click",()=>{if(!valid()||selected<0)return;checkpoint();cues.splice(selected,1);selected=cues.length?Math.min(selected,cues.length-1):-1;fields();render();});
  for(const field of [start,end,text])field.addEventListener("input",()=>{if(!valid()||selected<0)return;draftDirty=true;callbacks.changed();preview();});
  for(const field of [start,end])field.addEventListener("change",()=>{if(valid()&&selected>=0&&Number.isFinite(MediaSources.parseTime(field.value))){const value=MediaSources.parseTime(field.value);field.value=MediaSources.formatTime(value);callbacks.stop();player.currentTime=Math.max(0,Math.min(duration(),value));}});
  for(const [id,field] of [["start-here",start],["end-here",end]])$(id).addEventListener("click",()=>{
   if(!valid()||selected<0)return;field.value=MediaSources.formatTime(player.currentTime);draftDirty=true;callbacks.changed();preview();
  });
  $("auto").addEventListener("click",async()=>{
   if(!valid())return;
   const before=callbacks.token();
   if((cues.length||draftDirty)&&!(await AppUI.ask("Replace current subtitles with automatic transcription?")))return;
   if(!valid()||before!==callbacks.token())return;
   const token=before;
   report("Transcribing speech locally…");
   try{
    const result=await callbacks.generate();
    if(token!==callbacks.token()||result===null)return;
    if(!result.trim()){report("No speech detected.");return;}
    const generated=parseSRT(result,duration(),true);
    if(!valid())return;
    checkpoint();cues=generated;selected=0;fields();render();
    callbacks.stop();player.currentTime=cues[0].start;
    report("");
   }catch(e){if(token===callbacks.token())report(e.message);}
  });
  function show(items){cues=items.map(c=>({...c,end:Math.min(duration(),c.end)})).filter(c=>c.end-c.start>=.05);selected=cues.length?0:-1;fields();render();}
  function restore(items){past=[];future=[];show(items);}
  function undo(){if(draftDirty){fields();render();return;}if(past.length){future.push(cues);show(past.pop());}}
  function redo(){if(!draftDirty&&future.length){past.push(cues);show(future.pop());}}
  function canUndo(){return draftDirty||past.length>0;}
  function canRedo(){return !draftDirty&&future.length>0;}
  function snapshot(){return saveCue()?cues.map(c=>({...c})):null;}
  function reset(){restore([]);}
  function setMode(value){active=value;if(active&&!draftDirty&&selected<0)fields();preview();}
  function setLocked(value){locked=value;render();}
  function payload(){
   if(!saveCue())return null;
   try{
    const data=new TextEncoder().encode(JSON.stringify(normalize(cues,duration()))),header=new Uint8Array(4);
    new DataView(header.buffer).setUint32(0,data.length,false);
    return new Blob([header,data]);
   }catch(e){report(e.message);return null;}
  }
  function pending(){return cues.length>0||draftDirty;}
  player.addEventListener("timeupdate",preview);player.addEventListener("seeked",preview);
  new ResizeObserver(geometry).observe(stage);
  return {reset,restore,snapshot,setMode,setLocked,payload,pending,preview,undo,redo,canUndo,canRedo};
 }
 return {create,normalize,parseSRT};
})();
