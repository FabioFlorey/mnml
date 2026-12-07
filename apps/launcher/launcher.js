"use strict";
(()=>{
 const install=document.getElementById("install"),button=document.getElementById("install-button"),help=document.getElementById("install-help");
 const modes=["standalone","fullscreen","minimal-ui"].map(mode=>matchMedia("(display-mode: "+mode+")"));
 const instructions="Use the browser menu → Install app or Add to Home screen. If installed, open Apps from your home screen.";
 let pending=null,installedHere=false,accepted=false,showHelp=false;
 function render(){
  const standalone=modes.some(m=>m.matches)||navigator.standalone===true;
  install.hidden=standalone;
  if(standalone)return;
  button.hidden=installedHere||accepted;
  help.hidden=!(installedHere||accepted||showHelp&&!pending);
  help.textContent=installedHere?"Installed. Open Apps from your home screen.":accepted?"Open Apps from your home screen once installation finishes.":pending?"":instructions;
 }
 window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();pending=e;installedHere=false;accepted=false;showHelp=false;render();});
 window.addEventListener("appinstalled",()=>{pending=null;installedHere=true;render();});
 for(const mode of modes)mode.addEventListener("change",render);
 button.onclick=async()=>{
  if(!pending){showHelp=true;render();return;}
  const request=pending;pending=null;button.disabled=true;
  try{
   await request.prompt();
   const choice=await request.userChoice;
   if(choice?.outcome==="accepted")accepted=true;
  }catch{showHelp=true;}
  finally{button.disabled=false;render();}
 };
 render();
})();
