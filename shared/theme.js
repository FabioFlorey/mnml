"use strict";
const PeaAppearance=(()=>{
 const root=document.documentElement;let button=null,initialized=false;
 // Restore small in-memory navigation metadata before deferred app scripts.
 // No editor contents, media files or volatile communication state.
 try{
  const raw=window.PeaNative?.launcherSession?.();
  if(raw&&raw.length<=524288){
   const data=JSON.parse(raw);
   for(const key of ["mnml-view-position-v1","rss-reading-context","notes-reading-order","notes-return"])
    if(typeof data[key]==="string")sessionStorage.setItem(key,data[key]);
   window.PeaNative?.launcherSessionRestored?.();
  }
 }catch{}

 const base=["light","dark","monochrome"],icons={light:"sun",dark:"moon",monochrome:"monochrome",custom:"gear",preset:"gear"};
 const KEY="pea-appearance-v1",THEME="phone-monitor-theme",MAX_IMAGE=700000;
 // BEGIN GENERATED THEME DATA
 const apps=["launcher","settings","planner","rss","media","codes","nfc","tools","device","games"];
 const defaults={"light":{"background":"#f5f5f5","accent":"#0a67c3"},"dark":{"background":"#111111","accent":"#ff5ca8"},"monochrome":{"background":"#000000","accent":"#ffffff"}};
 // END GENERATED THEME DATA
 const hex=s=>typeof s==="string"&&/^#[a-f0-9]{6}$/i.test(s);
 const validImage=s=>typeof s==="string"&&s.length<=MAX_IMAGE&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s);
 const rgb=s=>s.slice(1).match(/../g).map(x=>parseInt(x,16));
 const mix=(a,b,t)=>"#"+rgb(a).map((v,i)=>Math.round(v+(rgb(b)[i]-v)*t).toString(16).padStart(2,"0")).join("");
 function luminance(s){return rgb(s).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);}
 function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
 const valid=p=>hex(p?.background)&&hex(p?.accent)&&contrast(p.background,p.accent)>=4.5;
 const copy=p=>({background:p.background,accent:p.accent});
 function normalize(raw,previous){
  const out={version:3,custom:null,wallpaper:"",opacity:15,apps:[...apps]};
  if(valid(raw?.custom))out.custom=copy(raw.custom);
  if(valid(raw?.preset)&&typeof raw.preset.name==="string"&&raw.preset.name.length<=40)out.preset={...copy(raw.preset),name:raw.preset.name};
  const old=raw?.version>=2?raw.legacyPalettes:raw?.palettes;
  const legacy={};
  for(const name of ["light","dark"])if(valid(old?.[name]))legacy[name]=copy(old[name]);
  if(Object.keys(legacy).length)out.legacyPalettes=legacy;
  if(!(raw?.version>=2)&&!out.custom){const p=legacy[previous]||legacy.dark||legacy.light;if(p)out.custom=copy(p);}
  if(validImage(raw?.wallpaper))out.wallpaper=raw.wallpaper;
  if(Number.isInteger(raw?.opacity)&&raw.opacity>=5&&raw.opacity<=30)out.opacity=raw.opacity;
  if(Array.isArray(raw?.apps)){
   const aliases={monitor:"device",instruments:"tools",notes:"planner","media-studio":"media",points:"tools"};
   const selected=new Set(raw.apps.map(id=>aliases[id]||id));
   if(raw.version===2&&raw.apps.includes("monitor"))selected.add("tools");
   out.apps=apps.filter(id=>selected.has(id));
  }
  else if(raw?.scope==="launcher")out.apps=["launcher","settings"];
  if(out.wallpaper&&!out.custom)out.custom=copy(defaults[previous]||defaults.dark);
  return out;
 }
 function storedTheme(){try{return localStorage.getItem(THEME)||"dark";}catch{return "dark";}}
 function load(previous){
  try{
   const raw=JSON.parse(localStorage.getItem(KEY)||"{}"),out=normalize(raw,previous);
   if(raw.version!==3&&out.custom)try{localStorage.setItem(KEY,JSON.stringify(out));}catch{}
   return out;
  }catch{return normalize(null,previous);}
 }
 let active=storedTheme(),data=load(active);
 // A native launcher theme choice is applied before the first web paint.
 try{
  const pending=window.PeaNative?.launcherTheme?.();
  if(pending&&([...base,...(data.custom?["custom"]:[]),...(data.preset?["preset"]:[])].includes(pending))){active=pending;localStorage.setItem(THEME,active);}
 }catch{}
 const themes=()=>[...base,...(data.custom?["custom"]:[])];
 const selectable=t=>themes().includes(t)||t==="preset"&&!!data.preset;
 function palette(name=active){return {...(name==="custom"?data.custom||defaults.dark:name==="preset"?data.preset||defaults.dark:defaults[name]||defaults.dark)};}
 function apply(){
  if(!selectable(active))active="dark";
  root.dataset.theme=active==="preset"?"custom":active;
  const scoped=location.pathname==="/planner/"&&(new URLSearchParams(location.search).has("folder")||new URLSearchParams(location.search).has("tag"));
  root.toggleAttribute("data-planner-scoped",scoped);
  const app=location.pathname.split("/")[1]||"launcher",p=palette(),custom=active==="custom",enabled=custom&&!!data.wallpaper&&data.apps.includes(app==="points"?"tools":app);
  root.style.backgroundColor=p.background;
  const vars=["--site-bg","--site-fg","--site-muted","--site-border","--site-accent","color-scheme","--pea-wallpaper","--pea-wallpaper-opacity"];
  for(const name of vars)root.style.removeProperty(name);
  if(custom||active==="preset"){
   const fg=contrast(p.background,"#ffffff")>=contrast(p.background,"#000000")?"#ffffff":"#000000";
   let muted=mix(p.background,fg,.65);
   for(let i=0;i<24&&contrast(p.background,muted)<4.5;i++)muted=mix(muted,fg,.2);
   if(contrast(p.background,muted)<4.5)muted=fg;
   for(const [name,value] of Object.entries({"--site-bg":p.background,"--site-fg":fg,"--site-muted":muted,"--site-border":mix(p.background,fg,.22),"--site-accent":p.accent,"color-scheme":fg==="#000000"?"light":"dark"}))root.style.setProperty(name,value);
  }
  // Keep the content surfaces opaque and the wallpaper behind them. Limit its
  // opacity for legibility; monochrome remains unconditionally pure black.
  root.toggleAttribute("data-wallpaper",enabled);
  if(enabled){
   root.style.setProperty("--pea-wallpaper",'url("'+data.wallpaper+'")');
   root.style.setProperty("--pea-wallpaper-opacity",String(data.opacity/100));
  }
  // The head script paints the stored palette before any body content.
  // The deferred UI phase updates the theme button after icons/language.
  const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=p.background;
  if(!initialized)return;
  const cycle=themes(),next=cycle[(cycle.indexOf(active)+1)%cycle.length];
  if(button)AppIcons.set(button,icons[next],"Switch to "+next+" theme");
  const language=document.documentElement.lang==="it"?"it":"en";
  if(location.pathname==="/"||location.pathname==="/settings/")window.PeaNative?.setLauncherAppearance?.(JSON.stringify(data),active,language);
  window.PeaNative?.setTheme?.(active,p.background,luminance(p.background)>.179,p.accent,language);
  window.dispatchEvent(new CustomEvent("pea-appearance"));
 }
 function select(t,strict=false){
  const next=selectable(t)?t:"dark";
  try{localStorage.setItem(THEME,next);}catch(e){if(strict)throw Error("Unable to save appearance.");window.dispatchEvent(new CustomEvent("pea-appearance-error"));return false;}
  active=next;apply();return true;
 }
 // Commit both keys before updating the active palette. On a synchronous
 // storage failure restore the previous theme selection; retain the old
 // config and its custom colors/wallpaper in memory.
 function commit(next,nextTheme,remove=false){
  const previous=localStorage.getItem(THEME);
  try{localStorage.setItem(THEME,nextTheme);}catch(e){throw Error("Unable to save appearance.");}
  try{if(remove)localStorage.removeItem(KEY);else localStorage.setItem(KEY,JSON.stringify(next));}
  catch(e){try{if(previous===null)localStorage.removeItem(THEME);else localStorage.setItem(THEME,previous);}catch{}throw Error("Unable to save appearance.");}
  data=next;active=nextTheme;apply();
 }
 function update(patch,activate=false){
  const next=normalize({...data,...patch},active);
  commit(next,activate?"custom":active);
 }
 function savePalette(background,accent){
  if(!hex(background)||!hex(accent))throw Error("Choose valid colors.");
  if(contrast(background,accent)<4.5)throw Error("Choose an accent with at least 4.5:1 contrast against the background.");
  update({custom:{background,accent}},true);
 }
 function savePreset(name,background,accent){if(typeof name!=="string"||!name||name.length>40||!valid({background,accent}))throw Error("Invalid theme.");const next=normalize({...data,preset:{name,background,accent}},active);commit(next,"preset");}
 function reset(){commit(normalize(null,"dark"),"dark",true);}
 function saveWallpaper(image,opacity,selection){if(image!==""&&!validImage(image))throw Error("Invalid wallpaper.");if(!Number.isInteger(opacity)||opacity<5||opacity>30||!Array.isArray(selection))throw Error("Invalid wallpaper options.");update({wallpaper:image,opacity,apps:selection,custom:data.custom||(image?palette():null)},!!image);}
 apply();
 function init(){
  if(initialized)return;
  initialized=true;button=document.getElementById("theme");
  apply();
  button?.addEventListener("click",()=>{const cycle=themes();select(cycle[(cycle.indexOf(active)+1)%cycle.length]);});
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();

 window.addEventListener("storage",e=>{if(e.key===KEY||e.key===THEME||e.key===null){active=storedTheme();data=load(active);apply();}});
 if(!window.PeaNative&&"serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});
 return {themes,apps:[...apps],select,palette,savePalette,savePreset,reset,saveWallpaper,contrast,settings:()=>JSON.parse(JSON.stringify(data)),current:()=>active};
})();
