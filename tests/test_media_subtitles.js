"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const root=path.join(__dirname,"../apps/media"),html=fs.readFileSync(path.join(root,"index.html"),"utf8");
class Element {
 constructor(){this.listeners={};this.children=[];this.style={};this.value="";this.textContent="";this.hidden=false;this.disabled=false;}
 addEventListener(name,fn){this.listeners[name]=fn;}
 setAttribute(){}
 replaceChildren(){this.children=[];}
 append(...nodes){this.children.push(...nodes);}
 get valueAsNumber(){return Number(this.value);}
}
const ids=new Map([...html.matchAll(/id="(video-sub-[^"]+)"/g)].map(m=>[m[1],new Element()]));
const $=name=>ids.get("video-sub-"+name);
assert.ok(! $("new")&&! $("import")&&! $("file"));
$("overlay").firstElementChild=new Element();
const player=new Element();player.currentTime=0;player.videoWidth=320;player.videoHeight=240;player.parentElement={clientWidth:320,clientHeight:240};
const ctx=vm.createContext({document:{getElementById:id=>ids.get(id),createElement:()=>new Element(),addEventListener(){},querySelectorAll:()=>[],body:new Element()},window:{addEventListener(){}},MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}},TextEncoder,Blob,tr:x=>x,confirm:()=>true});
vm.runInContext(fs.readFileSync(path.join(root,"../../shared/ui.js"),"utf8")+"\nglobalThis.MediaSources=AppUI;",ctx);
vm.runInContext(fs.readFileSync(path.join(root,"subtitles.js"),"utf8")+"\nglobalThis.subtitles=MediaSubtitles;",ctx);
(async()=>{
 const editor=ctx.subtitles.create(player,{duration:()=>5,ready:()=>true,token:()=>1,stop(){},changed(){},apply(){},generate:async()=>"1\n00:00:00,500 --> 00:00:02,000\nGenerated text\n\n2\n00:00:02,000 --> 00:00:04,000\nSecond caption\n"});
 editor.reset();editor.setMode(true);editor.setLocked(false);
 assert.ok($("edit").hidden&&$("text").disabled&&!$("apply"));
 $("text").value="Manual text";$("text").listeners.input();assert.equal(editor.pending(),false);
 await $("auto").listeners.click();
 assert.ok(!$("edit").hidden&&!$("text").disabled);
 assert.equal($("list").children.length,2);
 $("text").value="Corrected text";$("text").listeners.input();$("list").children[1].listeners.click();
 const blob=editor.payload(),bytes=await blob.arrayBuffer();
 const data=JSON.parse(new TextDecoder().decode(bytes.slice(4)));
 assert.equal(data.length,2);assert.equal(data[0].text,"Corrected text");
 const retained=editor.snapshot();editor.setMode(false);editor.setMode(true);assert.equal(editor.snapshot()[0].text,"Corrected text");
 assert.ok(editor.canUndo());editor.undo();assert.equal(editor.snapshot()[0].text,"Generated text");editor.redo();assert.equal(editor.snapshot()[0].text,"Corrected text");
 editor.restore(retained);assert.equal($("start").value,"0:00.500");$("list").children[1].listeners.click();
 $("delete").listeners.click();assert.equal($("list").children.length,1);assert.ok(!$("text").disabled);
 $("delete").listeners.click();assert.ok($("edit").hidden&&!editor.pending());
 console.log("PASS: automatic-only subtitle creation, editing generated captions, deleting and reset");
})().catch(e=>{console.error(e);process.exitCode=1;});
