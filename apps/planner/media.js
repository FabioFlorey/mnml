"use strict";
/** Classify note media locally and defer remote playback until requested. */
const NotesMedia=(()=>{
 const imageExt=/\.(?:png|jpe?g|webp|gif|avif|bmp|ico)(?:$)/i,videoExt=/\.(?:mp4|webm|ogv|ogg|m4v|mov)(?:$)/i;
 function classify(value,forceImage=false){
  let u;try{u=new URL(value);}catch{return null;}
  if(!["http:","https:"].includes(u.protocol)||u.username||u.password)return null;
  const h=u.hostname.toLowerCase(),p=u.pathname;let id="";
  if(h==="youtu.be")id=p.split("/")[1]||"";
  else if(["youtube.com","www.youtube.com","m.youtube.com","www.youtube-nocookie.com","youtube-nocookie.com"].includes(h)){
   id=p==="/watch"?u.searchParams.get("v")||"":p.match(/^\/(?:shorts|embed|live|v)\/([^/]+)/)?.[1]||"";
  }
  if(/^[A-Za-z0-9_-]{11}$/.test(id))return {kind:"youtube",url:u.href,id};
  const format=u.searchParams.get("format")||u.searchParams.get("fm")||"";
  if(forceImage||imageExt.test(p)||/^(?:png|jpe?g|webp|gif|avif)$/i.test(format)||h==="images.unsplash.com"||h==="i.ytimg.com")return {kind:"image",url:u.href};
  if(videoExt.test(p)||/^(?:mp4|webm|ogv|mov)$/i.test(format))return {kind:"video",url:u.href};
  return {kind:"link",url:u.href};
 }
 function link(url,label){
  const a=document.createElement("a");a.href=url;a.textContent=label||url;a.target="_blank";a.rel="noopener noreferrer";return a;
 }
 /** Mount players only after a gesture and expose local controls once media exists. */
 function render(parent,url,label,forceImage=false,onPlayer=null){
  const item=classify(url,forceImage);if(!item){parent.append(document.createTextNode(label||url));return;}
  if(item.kind==="link"){parent.append(link(item.url,label));return;}
  const box=document.createElement("span");box.className="note-media";
  if(item.kind==="image"){
   const a=link(item.url,"");a.textContent="";
   const img=document.createElement("img");img.alt=label||"Linked image";img.loading="lazy";img.referrerPolicy="no-referrer";
   img.addEventListener("error",()=>{a.replaceChildren(document.createTextNode(label||"Open image"));});
   const load=document.createElement("button");load.type="button";AppIcons.set(load,"image","Load linked image");
   const caption=document.createElement("span");caption.textContent=label||new URL(item.url).hostname;
   box.append(caption,load);
   load.onclick=()=>{a.append(img);box.replaceChildren(a);img.src=item.url;};
  }else{
   const title=document.createElement("span");title.className="note-media-title";title.textContent=label|| (item.kind==="youtube"?"YouTube video":"Video");box.append(title);
   const controls=document.createElement("span");controls.className="note-media-controls";
   const play=document.createElement("button");play.type="button";AppIcons.set(play,"play","Play video");const original=link(item.url,"OPEN ORIGINAL");AppIcons.set(original,"arrow-up-right-from-square","Open original",false);controls.append(play,original);box.append(controls);
   play.onclick=/** Keep external media idle until requested. */ ()=>{
    if(item.kind==="youtube"){
     const frame=document.createElement("iframe");frame.title=label||"YouTube video";frame.referrerPolicy="strict-origin-when-cross-origin";frame.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";frame.allowFullscreen=true;
     frame.src="https://www.youtube-nocookie.com/embed/"+item.id+"?autoplay=1";box.insertBefore(frame,controls);
    }else{
     const video=document.createElement("video");video.controls=true;video.playsInline=true;video.preload="none";video.src=item.url;box.insertBefore(video,controls);onPlayer?.(video);video.play().catch(()=>{});
    }
    play.remove();
   };
  }
  parent.append(box);
 }
 return {classify,render,renderLink:(parent,url,label)=>{
  const item=classify(url);if(!item){parent.append(document.createTextNode(label||url));return;}
  const a=link(item.url,"");a.className="note-bookmark";a.replaceChildren(AppIcons.svg("link"));
  const body=document.createElement("span"),title=document.createElement("span"),source=document.createElement("small");
  title.textContent=label||item.url;source.textContent=new URL(item.url).hostname;body.append(title,source);a.append(body);parent.append(a);
 }};
})();
