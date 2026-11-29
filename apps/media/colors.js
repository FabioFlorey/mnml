"use strict";
const MediaPrefs=(()=>{
 const defaults={quality:"balanced",fit:"cover",importLimit:128,audioLimit:600,videoLimit:120,audioSize:16,videoSize:32,waveSeconds:600,waveSize:32,waveform:true},key="pea-media-preferences";
 const $=id=>document.getElementById(id);
 const fields={quality:$("media-preview-quality"),fit:$("media-video-fit"),importLimit:$("media-import-limit"),audioLimit:$("media-audio-limit"),videoLimit:$("media-video-limit"),audioSize:$("media-audio-size"),videoSize:$("media-video-size"),waveSeconds:$("media-wave-seconds"),waveSize:$("media-wave-size"),waveform:$("media-waveform")};
 const allowed={quality:["fast","balanced","detail"],fit:["cover","contain"],waveform:[true,false]};
 const ranges={importLimit:[1,128],audioLimit:[1,86400],videoLimit:[1,86400],audioSize:[1,16],videoSize:[1,32],waveSeconds:[1,600],waveSize:[1,32]};
 const valid=(name,value)=>ranges[name]?Number.isInteger(value)&&value>=ranges[name][0]&&value<=ranges[name][1]:allowed[name].includes(value);
 const status=$("media-settings-status");
 let prefs={...defaults};
 try{const saved=JSON.parse(localStorage.getItem(key)||"{}");for(const name of Object.keys(defaults))if(valid(name,saved[name]))prefs[name]=saved[name];}catch{}
 for(const [name,field] of Object.entries(fields)){
  if(name==="waveform")field.checked=prefs[name];else field.value=String(prefs[name]);
  field.addEventListener("change",()=>{
   const value=name==="waveform"?field.checked:typeof defaults[name]==="number"?Number(field.value):field.value;
   if(!valid(name,value)){
    field.value=String(prefs[name]);
    const [min,max]=ranges[name]||[];
    status.textContent=ranges[name]?"Enter a whole number between "+min+" and "+max+".":"Invalid setting.";
    status.hidden=false;AppUI.report(status,status.textContent);return;
   }
   status.hidden=true;status.textContent="";AppUI.report(status,"");
   prefs[name]=value;try{localStorage.setItem(key,JSON.stringify(prefs));}catch{}
   window.dispatchEvent(new CustomEvent("media-preferences",{detail:name}));
  });
 }
 for(const group of document.querySelectorAll("[data-setting]")){
  const field=$(group.dataset.setting);
  group.setAttribute("aria-label",group.dataset.setting==="media-preview-quality"?"Preview quality":"Video framing");
  const sync=()=>{for(const button of group.children)button.setAttribute("aria-pressed",String(button.dataset.value===field.value));};
  for(const option of field.options){
   const button=document.createElement("button");button.type="button";button.dataset.value=option.value;button.textContent=option.textContent;
   button.onclick=()=>{field.value=option.value;field.dispatchEvent(new Event("change",{bubbles:true}));};group.append(button);
  }
  field.addEventListener("change",sync);sync();
 }
 const budgets={fast:[512,196608,480,115200,100],balanced:[768,393216,640,230400,70],detail:[1280,786432,960,518400,50]};
 return {get quality(){return prefs.quality;},get fit(){return prefs.fit;},get budget(){return budgets[prefs.quality];},get importBytes(){return prefs.importLimit*1024*1024;},get importMiB(){return prefs.importLimit;},get audioSeconds(){return prefs.audioLimit;},get videoSeconds(){return prefs.videoLimit;},get audioBytes(){return prefs.audioSize*1024*1024;},get videoBytes(){return prefs.videoSize*1024*1024;},get waveBytes(){return prefs.waveSize*1024*1024;},get waveSeconds(){return prefs.waveSeconds;},get waveform(){return prefs.waveform;}};
})();
const MediaToolIcons=(()=>{
 const shapes={
 brightness:"M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10",
 contrast:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 3v18M12 7l5 5-5 5",
 saturation:"M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13zM8 16c0 2 2 3 3 3",
 exposure:"M3 3h18v18H3zM6 9h6M9 6v6M13 16h5",
 warmth:"M9 4a3 3 0 0 1 6 0v10a5 5 0 1 1-6 0zM12 8v9",
 tint:"M12 3l9 9-9 9-9-9zM3 12h18",
 highlights:"M12 2v3M3 7l3 2M21 7l-3 2M5 16h14M8 20h8M8 13a4 4 0 0 1 8 0",
 shadows:"M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z",
 hue:"M12 3a9 9 0 0 1 8 5M21 12a9 9 0 0 1-5 8M12 21a9 9 0 0 1-8-5M3 12a9 9 0 0 1 5-8M16 5l4 3 1-5M19 16l-3 4 5 1M8 19l-4-3-1 5M5 8l3-4-5-1",
 fade:"M3 5h18v14H3zM6 8h3m-3 4h6m-6 4h9",
 vibrance:"M12 2l2 7 7 3-7 2-2 8-2-8-7-2 7-3z",
 grain:"M4 4h16v16H4zM8 8h.1M15 7h.1M11 12h.1M17 14h.1M7 17h.1M13 18h.1",
 vignette:"M3 3h18v18H3zM12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12",
 pitch:"M3 15v4M7 11v8M11 7v12M15 3v16M19 8v11",
 speed:"M3 18a9 9 0 1 1 18 0M12 14l5-6M6 18h12",
 robot:"M4 8h16v12H4zM12 8V3M9 3h6M8 12h.1M16 12h.1M8 16h8",
 radio:"M3 8h18v12H3zM5 8l13-5M7 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4M13 12h5m-5 4h5",
 echo:"M3 12h3M9 7v10M13 9v6M17 10v4M21 11v2",
 gain:"M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14",
 "fade-in":"M3 20h18M3 18L21 5v13",
 "fade-out":"M3 20h18M3 5l18 13H3z",
 reverse:"M21 6H5m0 0 5-4M5 6l5 4M3 18h16m0 0-5-4m5 4-5 4",
 star:"M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"
 };
 function set(button,key,label,filled=false){
  const ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),p=document.createElementNS(ns,"path");
  s.setAttribute("class","fa-icon");s.setAttribute("viewBox","0 0 24 24");s.setAttribute("aria-hidden","true");s.setAttribute("focusable","false");
  s.setAttribute("fill",filled?"currentColor":"none");s.setAttribute("stroke","currentColor");s.setAttribute("stroke-width","1.8");s.setAttribute("stroke-linecap","round");s.setAttribute("stroke-linejoin","round");p.setAttribute("d",shapes[key]);s.append(p);
  button.replaceChildren(s);button.classList.add("icon-only");button.title=tr(label);button.setAttribute("aria-label",tr(label));
 }
 return {set};
})();
const MediaColors=(()=>{
 const controls=[
  ["brightness","Brightness",-100,100],["contrast","Contrast",-100,100],
  ["saturation","Saturation",-100,100],["exposure","Exposure",-200,200],
  ["warmth","Warmth",-100,100],["tint","Tint",-100,100],
  ["highlights","Highlights",-100,100],["shadows","Shadows",-100,100],
  ["hue","Hue",-180,180],["fade","Fade",0,100],["vibrance","Vibrance",-100,100],
  ["grain","Grain",0,100],["vignette","Vignette",-100,100]
 ];
 const presets=MediaPresets,categories=["All","Favorites","Film","Portrait","Landscape","Street","Cinematic","Monochrome"];
 const {render,presetLUT,buildLUT}=MediaGrading;
 const get=(values,key)=>Number(values[key]||0);
 const width=im=>im.videoWidth||im.naturalWidth||im.width,height=im=>im.videoHeight||im.naturalHeight||im.height;
 function create(source,redraw,commit,prefix=""){
  const $=id=>document.getElementById(prefix+id);
  const strip=$("adjust-list"),filterStrip=$("filter-list"),categoryStrip=$("filter-categories"),slider=$("adjust-value"),intensity=$("filter-strength");
  const original=presets[0],favorite=$("filter-favorite");
  let mode="crop",selected=controls[0],values={},preset=original,category="All",thumbSource=null;
  // Reuse a single downsampled source and output rather than allocating a canvas per tap.
  const base=document.createElement("canvas"),cache=document.createElement("canvas");
  base.width=base.height=cache.width=cache.height=1;
  let cacheSource=null,dirty=true,frame=0,gradeOperator=null;
  let favorites=new Set(),locked=false;
  function readFavorites(){
   try{const saved=JSON.parse(localStorage.getItem("pea-filter-favorites")||"[]");if(Array.isArray(saved))favorites=new Set(saved.filter(id=>presets.some(p=>p[0]===id&&p!==original)));}catch{}
  }
  readFavorites();
  const adjustButtons=[],filterButtons=[],categoryButtons=[];
  function button(label,attr,value){
   const b=document.createElement("button");b.type="button";b.title=tr(label);b.setAttribute("aria-label",tr(label));b.dataset[attr]=value;return b;
  }
  for(const entry of controls){
   const [key,label]=entry,b=button(label,"adjust",key);
   MediaToolIcons.set(b,key,label);strip.append(b);adjustButtons.push(b);
   b.addEventListener("click",()=>{selected=entry;sync();});
  }
  for(const group of categories){
   const b=button(group,"category",group);b.textContent=tr(group);categoryStrip.append(b);categoryButtons.push(b);
   b.addEventListener("click",()=>{readFavorites();category=group;filterStrip.scrollLeft=0;sync();thumbnails();});
  }
  function addPreset(p){
   const [key,label]=p,b=button(label,"preset",key),thumb=document.createElement("canvas"),caption=document.createElement("span");
   b.title=label+" — "+p[4];thumb.width=thumb.height=80;thumb.setAttribute("aria-hidden","true");caption.textContent=label;b.append(thumb,caption);filterStrip.append(b);
   const item={button:b,thumb,p,rendered:false};filterButtons.push(item);
   b.addEventListener("click",()=>{
    if(preset!==p||Number(intensity.value)===0)intensity.value="100";
    preset=p;sync();changed();
   });
  }
  presets.forEach(addPreset);
  function pending(){
   return mode==="adjust"?Object.values(values).some(v=>v!==0):mode==="filters"&&preset!==original&&Number(intensity.value)>0;
  }
  function invalidate(){
   if(frame)cancelAnimationFrame(frame);frame=0;cacheSource=null;dirty=true;gradeOperator=null;
   base.width=base.height=cache.width=cache.height=1;
  }
  function changed(){
   dirty=true;gradeOperator=null;
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;redraw();});
  }
  function sync(){
   const [key,label,min,max]=selected,v=get(values,key);
   $("adjust-label").textContent=tr(label);slider.min=String(min);slider.max=String(max);slider.value=String(v);
   slider.setAttribute("aria-label",tr(label));$("adjust-number").textContent=key==="exposure"?(v/100).toFixed(2)+" EV":key==="hue"?v+"°":String(v);
   for(const b of adjustButtons)b.setAttribute("aria-pressed",String(b.dataset.adjust===key));
   for(const b of categoryButtons)b.setAttribute("aria-pressed",String(b.dataset.category===category));
   for(const item of filterButtons){
    item.button.setAttribute("aria-pressed",String(item.p===preset));
    item.button.hidden=item.p!==original&&category!=="All"&&!(category==="Favorites"?favorites.has(item.p[0]):item.p[3]===category);
   }
   intensity.disabled=locked||preset===original;$("filter-number").textContent=intensity.value+"%";
   favorite.disabled=locked||preset===original;
   const saved=favorites.has(preset[0]);
   if(favorite.getAttribute("aria-pressed")!==String(saved)||!favorite.firstElementChild)MediaToolIcons.set(favorite,"star",saved?"Remove favorite":"Add favorite",saved);
   favorite.setAttribute("aria-pressed",String(saved));
   favorite.setAttribute("aria-label",saved?"Remove favorite":"Add favorite");
   favorite.title=tr(saved?"Remove favorite":"Add favorite");
   $("filter-description").textContent=tr(preset[4]);
   $("filter-empty").hidden=category!=="Favorites"||favorites.size>0;
  }
  function thumbnails(){
   const im=source();if(document.hidden||filterStrip.closest("[hidden]")||!im||!filterStrip.clientWidth)return;
   if(thumbSource!==im){thumbSource=im;for(const item of filterButtons)item.rendered=false;}
   const visible=filterButtons.filter(item=>!item.button.hidden&&!item.rendered&&item.button.offsetLeft+item.button.offsetWidth>=filterStrip.scrollLeft-100&&item.button.offsetLeft<=filterStrip.scrollLeft+filterStrip.clientWidth+100);if(!visible.length)return;
   const small=document.createElement("canvas"),ratio=Math.min(1,120/Math.max(width(im),height(im)));
   small.width=Math.max(1,Math.round(width(im)*ratio));small.height=Math.max(1,Math.round(height(im)*ratio));
   small.getContext("2d").drawImage(im,0,0,small.width,small.height);
   const graded=document.createElement("canvas");graded.width=small.width;graded.height=small.height;
   const side=Math.min(small.width,small.height);
   for(const item of visible){
    const {thumb,p}=item;if(thumb.width!==80||thumb.height!==80)thumb.width=thumb.height=80;const g=thumb.getContext("2d");
    const result=p===original?small:render(small,graded,p[2],1,presetLUT(p));
    g.clearRect(0,0,80,80);g.drawImage(result,(small.width-side)/2,(small.height-side)/2,side,side,0,0,80,80);item.rendered=true;
   }
   small.width=small.height=graded.width=graded.height=1;
  }
  function releasePreviews(){
   invalidate();thumbSource=null;
   if(thumbFrame)cancelAnimationFrame(thumbFrame);thumbFrame=0;
   for(const item of filterButtons){item.rendered=false;item.thumb.width=item.thumb.height=1;}
  }
  function reset(){
   values={};preset=original;intensity.value="100";releasePreviews();sync();
  }
  function setMode(next){if(mode!==next)releasePreviews();mode=next;gradeOperator=null;readFavorites();sync();if(mode==="filters")thumbnails();}
  function setLocked(value){locked=value;sync();}
  function apply(out,im=source()){
   return mode==="filters"?render(im,out,preset[2],Number(intensity.value)/100,preset===original?null:presetLUT(preset)):render(im,out,values);
  }
  function preview(im){
   if(!pending())return im;
   if(cacheSource!==im){
    // Interactive previews use a bounded pixel budget. Apply/Save still render every original pixel.
    const [side,pixels]=MediaPrefs.budget,scale=Math.min(1,side/Math.max(width(im),height(im)),Math.sqrt(pixels/(width(im)*height(im))));
    base.width=cache.width=Math.max(1,Math.round(width(im)*scale));
    base.height=cache.height=Math.max(1,Math.round(height(im)*scale));
    base.getContext("2d").drawImage(im,0,0,base.width,base.height);
    cacheSource=im;dirty=true;
   }
   if(dirty){apply(cache,base);dirty=false;}
   return cache;
  }
  function videoFrame(out,im=source()){
   if(!im)return false;
   const [, ,side,pixels]=MediaPrefs.budget,scale=Math.min(1,side/Math.max(width(im),height(im)),Math.sqrt(pixels/(width(im)*height(im))));
   const w=Math.max(1,Math.round(width(im)*scale)),h=Math.max(1,Math.round(height(im)*scale));
   if(out.width!==w||out.height!==h){out.width=w;out.height=h;}
   const v=mode==="filters"?preset[2]:values,strength=mode==="filters"?Number(intensity.value)/100:1,lut=mode==="filters"&&preset!==original?presetLUT(preset):null;
   if(!gradeOperator)gradeOperator=MediaGrading.transform(v,strength,lut);
   render(im,out,v,strength,lut,gradeOperator);return true;
  }
  function videoGrade(){
   const v=mode==="filters"?preset[2]:values,strength=mode==="filters"?Number(intensity.value)/100:1;
   const {table,size}=mode==="filters"?presetLUT(preset):buildLUT(v),mapping=new Uint8ClampedArray(table.length);
   for(let i=0;i<table.length;i++){
    const index=Math.floor(i/3),channel=i%3,axis=channel===0?index%size:channel===1?Math.floor(index/size)%size:Math.floor(index/(size*size));
    const base=axis*255/(size-1);mapping[i]=base+(table[i]-base)*strength;
   }
   return {mapping,grain:get(v,"grain")*strength,vignette:get(v,"vignette")*strength};
  }
  slider.addEventListener("input",()=>{values[selected[0]]=Number(slider.value);sync();changed();});
  intensity.addEventListener("input",()=>{sync();changed();});
  favorite.addEventListener("click",()=>{
   if(favorite.disabled)return;
   readFavorites();
   if(favorites.has(preset[0]))favorites.delete(preset[0]);else favorites.add(preset[0]);
   try{localStorage.setItem("pea-filter-favorites",JSON.stringify([...favorites]));}catch{}
   sync();thumbnails();
  });
  let thumbFrame=0;
  function scheduleThumbs(){if(mode==="filters"&&!thumbFrame)thumbFrame=requestAnimationFrame(()=>{thumbFrame=0;thumbnails();});}
  filterStrip.addEventListener("scroll",scheduleThumbs,{passive:true});
  new ResizeObserver(scheduleThumbs).observe(filterStrip);
  window.addEventListener("media-preferences",e=>{if(e.detail==="quality"){invalidate();redraw();}});
  $("adjust-apply").addEventListener("click",commit);$("filter-apply").addEventListener("click",commit);
  sync();
  return {pending,preview,apply,reset,setMode,thumbnails,setLocked,videoFrame,videoGrade,releasePreviews};
 }
 return {create,presets};
})();
