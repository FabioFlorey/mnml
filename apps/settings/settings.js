"use strict";
(()=>{
 const $=id=>document.getElementById(id),A=PeaAppearance;
 const status=$("appearance-status"),file=$("wallpaper-file"),pick=$("wallpaper-pick"),dialog=$("palette-dialog"),hex=$("palette-hex"),channels=["red","green","blue"];
 let epoch=0,draft=null,editing="background",pendingPreset=null,wallDraft=null,loading=false;
 const wallDialog=$("wallpaper-dialog");
 // Editor-inspired PEA palettes, not complete editor syntax themes.
 const presets=[
  {name:"Monokai",background:"#272822",accent:"#a6e22e"},
  {name:"Dracula",background:"#282a36",accent:"#bd93f9"},
  {name:"Nord",background:"#2e3440",accent:"#88c0d0"},
  {name:"Gruvbox Dark",background:"#282828",accent:"#fabd2f"},
  {name:"Solarized Dark",background:"#002b36",accent:"#2aa198"},
  {name:"Solarized Light",background:"#fdf6e3",accent:"#586e75"},
  {name:"Tokyo Night",background:"#1a1b26",accent:"#7aa2f7"},
  {name:"Catppuccin Mocha",background:"#1e1e2e",accent:"#cba6f7"}
 ];
 const presetDialog=$("preset-dialog"),presetList=$("preset-list");
 const matches=p=>draft&&draft.background.toLowerCase()===p.background&&draft.accent.toLowerCase()===p.accent;
 for(const p of presets){
  const button=document.createElement("button"),samples=document.createElement("span"),bg=document.createElement("span"),accent=document.createElement("span"),name=document.createElement("span");
  button.type="button";button.className="preset-choice";button.dataset.preset=p.name;
  button.style.backgroundColor=p.background;button.style.color=p.accent;
  name.textContent=p.name;samples.className="preset-samples";samples.setAttribute("aria-hidden","true");bg.style.backgroundColor=p.background;accent.style.backgroundColor=p.accent;samples.append(bg,accent);button.append(name,samples);
  button.onclick=()=>{pendingPreset=p;$("preset-title").textContent=p.name;$("preset-preview").style.backgroundColor=p.background;$("preset-preview").style.color=A.contrast(p.background,"#ffffff")>=A.contrast(p.background,"#000000")?"#ffffff":"#000000";$("preset-preview-accent").style.color=p.accent;presetDialog.showModal();};
  presetList.append(button);
 }
 $("preset-close").onclick=$("preset-cancel-bottom").onclick=()=>presetDialog.close();
 $("preset-apply").onclick=()=>{if(pendingPreset)run(()=>{A.savePalette(pendingPreset.background,pendingPreset.accent);presetDialog.close();});};
 function message(text){status.textContent=tr(text);AppUI.report(status,text);}
 const labels={launcher:"Launcher",settings:"Settings",monitor:"Device",instruments:"Instruments",points:"Points",rss:"RSS",notes:"Notes",media:"Media Studio",codes:"Codes",nfc:"NFC",games:"Games"};
 const appList=$("wallpaper-apps");
 for(const id of A.apps){const label=document.createElement("label"),name=document.createElement("span"),input=document.createElement("input");name.textContent=id==="monitor"||id==="media"?labels[id]:tr(labels[id]);input.type="checkbox";input.value=id;input.setAttribute("aria-label",labels[id]);label.append(name,input);appList.append(label);}
 const checks=[...appList.querySelectorAll("input")];
 const themeButtons=[...document.querySelectorAll("[data-theme-choice]")],colorButtons=[...document.querySelectorAll("[data-color-choice]")];
 function render(){
  const cfg=A.settings(),custom=!!cfg.custom;
  for(const b of themeButtons){b.hidden=b.dataset.themeChoice==="custom"&&!custom;b.setAttribute("aria-pressed",String(A.current()===b.dataset.themeChoice));}
  AppIcons.set($("custom-edit"),"pen",custom?"Edit custom theme":"Create custom theme",true);
  $("appearance-reset").hidden=!custom;
  const chosen=presets.find(p=>custom&&cfg.custom.background.toLowerCase()===p.background&&cfg.custom.accent.toLowerCase()===p.accent);
  $("custom-summary").textContent=tr(custom?(chosen?.name||"Manual palette"):"No custom theme");
  for(const b of presetList.children)b.setAttribute("aria-pressed",String(A.current()==="custom"&&chosen?.name===b.dataset.preset));
  $("wallpaper-saved").hidden=!cfg.wallpaper;AppIcons.set($("wallpaper-edit"),"file-import",cfg.wallpaper?"Edit wallpaper":"Add wallpaper",true);
  $("wallpaper-summary").textContent=cfg.wallpaper?cfg.opacity+"% · "+cfg.apps.length+" selected":"";
  const img=$("wallpaper-saved-image");if(cfg.wallpaper){if(img.getAttribute("src")!==cfg.wallpaper)img.src=cfg.wallpaper;}else img.removeAttribute("src");
 }
 function run(fn){try{fn();message("");}catch(e){message(e.message||"Unable to save appearance.");}}
 for(const b of themeButtons)b.onclick=()=>run(()=>A.select(b.dataset.themeChoice));
 function preview(){
  $("preset-current").textContent=presets.find(matches)?.name||"Manual";
  $("palette-preview").style.backgroundColor=draft.background;
  $("palette-preview").style.color=A.contrast(draft.background,"#ffffff")>=A.contrast(draft.background,"#000000")?"#ffffff":"#000000";
  $("palette-preview-accent").style.color=draft.accent;
  for(const key of ["background","accent"])$(key+"-swatch").style.backgroundColor=draft[key];
  const ratio=A.contrast(draft.background,draft.accent);
  $("palette-status").textContent=ratio<4.5?tr("Accent contrast must be at least 4.5:1."):"";
  $("palette-save").disabled=ratio<4.5||!hex.checkValidity();
 }
 function editColor(key){
  editing=key;hex.value=draft[key];
  const values=hex.value.slice(1).match(/../g).map(x=>parseInt(x,16));
  channels.forEach((name,i)=>{$("color-"+name).value=values[i];$("value-"+name).textContent=values[i];});
  for(const b of colorButtons)b.setAttribute("aria-pressed",String(b.dataset.colorChoice===key));
  preview();
 }
 function commitHex(){
  if(!/^#[a-fA-F0-9]{6}$/.test(hex.value)){$("palette-save").disabled=true;$("palette-status").textContent=tr("Enter a six-digit hex color.");return false;}
  draft[editing]=hex.value.toLowerCase();return true;
 }
 $("custom-edit").onclick=()=>{draft=A.palette(A.settings().custom?"custom":A.current());editColor("background");dialog.showModal();};
 $("palette-close").onclick=$("palette-cancel-bottom").onclick=()=>dialog.close();
 for(const b of colorButtons)b.onclick=()=>{if(commitHex())editColor(b.dataset.colorChoice);};
 hex.oninput=()=>{if(commitHex()){const pos=hex.selectionStart;editColor(editing);hex.setSelectionRange(pos,pos);}};
 for(const name of channels)$("color-"+name).oninput=()=>{draft[editing]="#"+channels.map(c=>Number($("color-"+c).value).toString(16).padStart(2,"0")).join("");editColor(editing);};
 $("palette-form").onsubmit=e=>{
  e.preventDefault();if(!commitHex())return;
  try{A.savePalette(draft.background,draft.accent);dialog.close();message("");}catch(error){$("palette-status").textContent=error.message;}
 };
 function wallPreview(){
  if(!wallDraft)return;
  const {wallpaper,opacity,apps}=wallDraft;
  $("wallpaper-preview").hidden=$("wallpaper-remove").hidden=$("wallpaper-options").hidden=!wallpaper;
  const img=$("wallpaper-image");if(wallpaper){if(img.getAttribute("src")!==wallpaper)img.src=wallpaper;}else img.removeAttribute("src");
  const p=A.palette(A.settings().custom?"custom":A.current());
  $("wallpaper-preview").style.backgroundColor=p.background;$("wallpaper-preview").style.color=p.accent;img.style.opacity=String(opacity/100);
  $("wallpaper-opacity").value=opacity;$("wallpaper-percent").textContent=opacity+"%";
  for(const c of checks)c.checked=apps.includes(c.value);
  const all=checks.every(c=>c.checked);$("wallpaper-all").textContent=tr(all?"Clear all":"Select all");$("wallpaper-all").setAttribute("aria-pressed",String(all));
  $("wallpaper-apply").disabled=loading;
 }
 function wallMessage(text){$("wallpaper-status").textContent=text;}
 $("wallpaper-edit").onclick=()=>{const cfg=A.settings();wallDraft={wallpaper:cfg.wallpaper,opacity:cfg.opacity,apps:[...cfg.apps]};wallMessage("");wallPreview();wallDialog.showModal();};
 $("wallpaper-cancel").onclick=$("wallpaper-cancel-bottom").onclick=()=>wallDialog.close();
 wallDialog.addEventListener("close",()=>{if(wallDialog.open)return;epoch++;loading=false;pick.disabled=false;wallDraft=null;file.value="";$("wallpaper-image").removeAttribute("src");});
 $("wallpaper-apply").onclick=()=>{if(!wallDraft||loading)return;try{A.saveWallpaper(wallDraft.wallpaper,wallDraft.opacity,wallDraft.apps);wallDialog.close();message("");}catch(e){wallMessage(e.message||"Unable to save wallpaper.");}};
 pick.onclick=()=>file.click();
 file.onchange=async()=>{
  const selected=file.files[0];file.value="";if(!selected||!wallDraft||!wallDialog.open)return;
  const token=++epoch;loading=true;pick.disabled=true;wallPreview();let bitmap,canvas;
  try{
   if(!selected.size||selected.size>32*1024*1024)throw Error("Choose an image up to 32 MiB.");
   wallMessage("Preparing image…");
   bitmap=await createImageBitmap(selected);
   if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>64000000)throw Error("Image exceeds 64 megapixels.");
   canvas=document.createElement("canvas");
   let image="";
   for(const size of [1600,1200,900,640]){
    const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const g=canvas.getContext("2d");g.fillStyle="#808080";g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(bitmap,0,0,canvas.width,canvas.height);
    image=canvas.toDataURL("image/jpeg",.76);if(image.length<=700000)break;
   }
   if(token!==epoch||!wallDialog.open)return;
   if(image.length>700000)throw Error("Image could not be reduced enough.");
   wallDraft.wallpaper=image;wallMessage("");
  }catch(e){if(token===epoch)wallMessage(e.message||"Unable to open image.");}
  finally{bitmap?.close();if(canvas)canvas.width=canvas.height=1;if(token===epoch){loading=false;pick.disabled=false;wallPreview();}}
 };
 $("wallpaper-remove").onclick=()=>{if(!wallDraft)return;epoch++;loading=false;pick.disabled=false;wallDraft.wallpaper="";wallMessage("");wallPreview();};
 function options(){if(!wallDraft)return;wallDraft.opacity=$("wallpaper-opacity").valueAsNumber;wallDraft.apps=checks.filter(c=>c.checked).map(c=>c.value);wallPreview();}
 $("wallpaper-opacity").oninput=$("wallpaper-opacity").onchange=options;
 appList.onchange=options;
 $("wallpaper-all").onclick=()=>{const all=checks.every(c=>c.checked);for(const c of checks)c.checked=!all;options();};
 $("appearance-reset").onclick=async()=>{if(await AppUI.ask("Remove custom colors and wallpaper?",null,{title:"Remove custom theme",confirmLabel:"Remove"})){epoch++;pick.disabled=false;run(()=>A.reset());}};
 window.addEventListener("pea-appearance",render);window.addEventListener("pagehide",()=>{epoch++;pick.disabled=false;});render();
})();

for(const button of document.querySelectorAll("[data-language]")){button.setAttribute("aria-pressed",String(button.dataset.language===PeaLanguage.current()));button.onclick=()=>PeaLanguage.select(button.dataset.language);}
