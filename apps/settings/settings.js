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
 const presetDialog=$("preset-dialog"),presetList=$("preset-list"),gallery=$("preset-gallery-dialog");
 const sectionInfo={language:["Language","Choose the language used throughout mnml."],themes:["Themes","Choose a base theme or edit your custom colors."],wallpaper:["Wallpaper","Choose an image, visibility and the apps that show it."]};
 let activeSection="themes",feedbackTimer=0;
 function section(key,updateURL=true){
  if(!Object.hasOwn(sectionInfo,key))key="themes";
  activeSection=key;$("settings-section-title").textContent=tr(sectionInfo[key][0]);
  for(const b of document.querySelectorAll(".settings-nav [data-section]"))b.setAttribute("aria-pressed",String(b.dataset.section===key));
  for(const panel of document.querySelectorAll("[data-settings-panel]")){panel.hidden=panel.dataset.settingsPanel!==key;panel.setAttribute("aria-labelledby","settings-section-title");}
  if(updateURL){const url=new URL(location.href);url.searchParams.set("section",key);history.replaceState(null,"",url);window.scrollTo(0,0);}
  if(key!=="wallpaper")$("wallpaper-saved-image").removeAttribute("src");
  else render();
 }
 function themeSample(p){
  const sample=document.createElement("span");sample.className="theme-sample";sample.setAttribute("aria-hidden","true");sample.style.backgroundColor=p.background;
  sample.style.color=p.foreground||(A.contrast(p.background,"#ffffff")>=A.contrast(p.background,"#000000")?"#ffffff":"#000000");
  const brand=document.createElement("span"),line=document.createElement("span"),accent=document.createElement("span");
  brand.className="theme-sample-brand";brand.textContent="mnml_";line.className="theme-sample-line";accent.className="theme-sample-accent";accent.style.color=p.accent;
  sample.append(brand,line,accent);return sample;
 }
 function fillThemeButton(b,p,label){const name=document.createElement("span");name.textContent=label;b.replaceChildren(themeSample(p),name);b.setAttribute("aria-label",label);}
 $("preset-chevron").append(AppIcons.svg("chevron-right"));
 $("preset-open").onclick=()=>gallery.showModal();$("preset-gallery-close").onclick=()=>gallery.close();
 AppUI.lightDismiss(gallery);

 const matches=p=>draft&&draft.background.toLowerCase()===p.background&&draft.accent.toLowerCase()===p.accent;
 for(const p of presets){
  const button=document.createElement("button");button.type="button";button.className="preset-choice";button.dataset.preset=p.name;
  fillThemeButton(button,p,p.name);
  button.onclick=()=>{pendingPreset=p;gallery.close();$("preset-title").textContent=p.name;$("preset-preview").style.backgroundColor=p.background;$("preset-preview").style.color=A.contrast(p.background,"#ffffff")>=A.contrast(p.background,"#000000")?"#ffffff":"#000000";$("preset-preview-accent").style.color=p.accent;presetDialog.showModal();};
  AppUI.explain(button,p.name,"Preview this base theme before applying it.");presetList.append(button);
 }
 $("preset-close").onclick=()=>{presetDialog.close();gallery.showModal();};
 presetDialog.addEventListener("cancel",e=>{e.preventDefault();$("preset-close").click();});
 $("preset-apply").onclick=()=>{if(pendingPreset)run(()=>{A.savePreset(pendingPreset.name,pendingPreset.background,pendingPreset.accent);presetDialog.close();pendingPreset=null;});};
 function message(text,saved=false){
  clearTimeout(feedbackTimer);status.textContent=tr(text);AppUI.report(status,saved?"":text);
  if(saved)feedbackTimer=setTimeout(()=>{status.textContent="";},1400);
 }
 const labels={launcher:"Launcher",settings:"Settings",monitor:"Device",instruments:"Tools",rss:"RSS",notes:"Notes",media:"Media Studio",codes:"Codes",nfc:"NFC",games:"Games"};
 const appList=$("wallpaper-apps");
 for(const id of A.apps){const label=document.createElement("label"),name=document.createElement("span"),input=document.createElement("input");name.textContent=id==="monitor"||id==="media"?labels[id]:tr(labels[id]);input.type="checkbox";input.value=id;input.setAttribute("aria-label",labels[id]);label.append(name,input);appList.append(label);}
 const checks=[...appList.querySelectorAll("input")];
 const themeButtons=[...document.querySelectorAll("[data-theme-choice]")],colorButtons=[...document.querySelectorAll("[data-color-choice]")];
 function render(){
  const cfg=A.settings(),custom=!!cfg.custom;
  for(const b of themeButtons){
   const key=b.dataset.themeChoice;b.hidden=key==="custom"&&!custom;b.setAttribute("aria-pressed",String(A.current()===key));
   if(!b.hidden)fillThemeButton(b,{...A.palette(key),foreground:{light:"#2d2224",dark:"#f5f5f5",monochrome:"#ffffff"}[key]},tr({light:"Light",dark:"Dark",monochrome:"Monochrome",custom:"Custom"}[key]));
  }
  AppIcons.set($("custom-edit"),"pen",custom?"Edit custom theme":"Create custom theme",!custom);
  $("appearance-reset").hidden=!custom&&!cfg.preset&&!cfg.wallpaper;
  const chosen=cfg.preset?.name;
  $("custom-summary").textContent=custom?"":tr("No custom theme");
  $("preset-selected").textContent=A.current()==="preset"&&chosen?chosen:"";
  for(const b of presetList.children)b.setAttribute("aria-pressed",String(A.current()==="preset"&&chosen===b.dataset.preset));
  $("wallpaper-saved").hidden=!cfg.wallpaper;AppIcons.set($("wallpaper-edit"),"file-import",cfg.wallpaper?"Edit wallpaper":"Add wallpaper",true);
  $("wallpaper-summary").textContent=cfg.wallpaper?cfg.opacity+"% · "+cfg.apps.length+" / "+A.apps.length+" "+tr("apps"):tr("No wallpaper");
  $("wallpaper-state").textContent=cfg.wallpaper?tr(A.current()!=="custom"?"Wallpaper is saved but inactive. Select Custom to show it.":cfg.apps.length?"Wallpaper is active in selected apps.":"No apps selected."):"";
  const img=$("wallpaper-saved-image"),p=A.palette("custom");
  $("wallpaper-saved").style.backgroundColor=p.background;
  $("wallpaper-saved").style.color=A.contrast(p.background,"#ffffff")>=A.contrast(p.background,"#000000")?"#ffffff":"#000000";
  $("wallpaper-saved-accent").style.color=p.accent;img.style.opacity=String(cfg.opacity/100);
  if(cfg.wallpaper&&activeSection==="wallpaper"){if(img.getAttribute("src")!==cfg.wallpaper)img.src=cfg.wallpaper;}else img.removeAttribute("src");
 }
 function run(fn){try{fn();message("Saved.",true);}catch(e){render();message(e.message||"Unable to save appearance.");}}
 for(const b of themeButtons)b.onclick=()=>{if(A.current()!==b.dataset.themeChoice)run(()=>A.select(b.dataset.themeChoice,true));};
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
 $("palette-close").onclick=()=>dialog.close();
 for(const b of colorButtons)b.onclick=()=>{if(commitHex())editColor(b.dataset.colorChoice);};
 hex.oninput=()=>{if(commitHex()){const pos=hex.selectionStart;editColor(editing);hex.setSelectionRange(pos,pos);}};
 for(const name of channels)$("color-"+name).oninput=()=>{draft[editing]="#"+channels.map(c=>Number($("color-"+c).value).toString(16).padStart(2,"0")).join("");editColor(editing);};
 $("palette-form").onsubmit=e=>{
  e.preventDefault();if(!commitHex())return;
  try{A.savePalette(draft.background,draft.accent);dialog.close();message("Saved.",true);}catch(error){$("palette-status").textContent=error.message;}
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
  $("wallpaper-count").textContent=apps.length+" / "+checks.length;
  const all=checks.every(c=>c.checked);$("wallpaper-all").textContent=tr(all?"Clear all":"Select all");$("wallpaper-all").setAttribute("aria-pressed",String(all));
  $("wallpaper-apply").disabled=loading;
 }
 function wallMessage(text){$("wallpaper-status").textContent=tr(text);}
 $("wallpaper-edit").onclick=()=>{const cfg=A.settings();wallDraft={wallpaper:cfg.wallpaper,opacity:cfg.opacity,apps:[...cfg.apps]};wallMessage("");wallPreview();wallDialog.showModal();};
 $("wallpaper-cancel").onclick=()=>wallDialog.close();
 wallDialog.addEventListener("close",()=>{if(wallDialog.open)return;epoch++;loading=false;pick.disabled=false;wallDraft=null;file.value="";$("wallpaper-image").removeAttribute("src");});
 $("wallpaper-apply").onclick=()=>{if(!wallDraft||loading)return;try{A.saveWallpaper(wallDraft.wallpaper,wallDraft.opacity,wallDraft.apps);wallDialog.close();message("Saved.",true);}catch(e){wallMessage(e.message||"Unable to save wallpaper.");}};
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
 $("appearance-reset").onclick=async()=>{if(await AppUI.ask("Reset to Dark and remove custom colors, saved base theme and wallpaper?",null,{title:"Reset appearance",confirmLabel:"Reset"})){epoch++;pick.disabled=false;run(()=>A.reset());}};
 for(const b of document.querySelectorAll(".settings-nav [data-section]")){
  const key=b.dataset.section;b.onclick=()=>section(key);AppUI.explain(b,...sectionInfo[key]);
 }
 const help={
  "preset-open":["More base themes","Compare the additional base themes before applying one."],
  "custom-edit":["Custom theme","Edit background and accent colors together, then apply."],
  "appearance-reset":["Reset appearance","Restore Dark and remove the saved custom colors, base theme and wallpaper."],
  "wallpaper-edit":["Wallpaper","Choose an image, visibility and the apps that show it."],
  "wallpaper-pick":["Choose image","Select a local image for the wallpaper."],
  "wallpaper-remove":["Remove wallpaper","Remove the image from this draft. Apply to save the change."],
  "wallpaper-all":["Show on","Select or clear every app in this draft."]
 };
 for(const [id,pair] of Object.entries(help))AppUI.explain($(id),...pair);
 for(const b of themeButtons)AppUI.explain(b,()=>b.getAttribute("aria-label")||tr("Theme"),"Apply this theme immediately. Your custom colors and wallpaper remain saved.");
 for(const b of colorButtons)AppUI.explain(b,()=>b.textContent.trim(),"Choose which color to edit in this draft.");
 for(const b of document.querySelectorAll("[data-language]")){
  b.setAttribute("aria-pressed",String(b.dataset.language===PeaLanguage.current()));
  b.onclick=()=>{try{PeaLanguage.select(b.dataset.language);}catch(e){message("Unable to save language.");}};
  AppUI.explain(b,b.textContent,"Choose the language used throughout mnml.");
 }
 dialog.addEventListener("close",()=>{if(!dialog.open){draft=null;hex.value="";}});
 section(new URLSearchParams(location.search).get("section"),false);
 for(const [id,title,body] of [["palette-save","Apply custom theme","Save the background and accent colors together."],["wallpaper-apply","Apply wallpaper","Save the image, visibility and selected apps together."],["preset-apply","Apply theme","Apply the previewed base theme."]])AppUI.explain($(id),title,body);

 window.addEventListener("pea-appearance",render);window.addEventListener("pea-appearance-error",()=>message("Unable to save appearance."));window.addEventListener("pagehide",()=>{epoch++;loading=false;pick.disabled=false;if(wallDialog.open)wallDialog.close();if(dialog.open)dialog.close();if(presetDialog.open)presetDialog.close();if(gallery.open)gallery.close();});render();
})();
