"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const video=$("scan-video"),capture=document.createElement("canvas"),preview=$("code-preview");
 const ctx=capture.getContext("2d",{willReadFrequently:true});
 const scanStatus=$("scan-status"),codeStatus=$("code-status"),file=$("scan-file");
 let stream=null,timer=0,epoch=0,active=false,result=null,renderTimer=0,renderEpoch=0,fileEpoch=0;
 function status(el,message){el.textContent=tr(message);}
 function stop(){
  epoch++;active=false;clearTimeout(timer);timer=0;
  if(stream)for(const track of stream.getTracks())track.stop();
  stream=null;video.pause();video.srcObject=null;video.hidden=true;
  $("scan-actions").hidden=false;$("scan-stage").hidden=!!result;$("scan-controls").hidden=true;
  capture.width=capture.height=1;
 }
 function clearResult(){$("scan-stage").hidden=false;$("scan-retail-row").hidden=true;result=null;$("scan-text").value="";$("scan-format").textContent="";$("scan-result").hidden=true;}
 function showResult(value){
  stop();result=value;$("scan-stage").hidden=true;
  $("scan-retail-row").hidden=!value.alternate;$("scan-retail").value=value.format;
  $("scan-text").value=value.text;$("scan-format").textContent=tr(value.label);
  $("scan-result").hidden=false;$("scan-card").disabled=!value.format;status(scanStatus,"");
 }
 function draw(input,w,h,max){
  const scale=Math.min(1,max/Math.max(w,h));
  const cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));if(capture.width!==cw||capture.height!==ch){capture.width=cw;capture.height=ch;}
  ctx.drawImage(input,0,0,capture.width,capture.height);
 }
 function rotated(harder=true){
  const temp=document.createElement("canvas");temp.width=capture.height;temp.height=capture.width;
  const g=temp.getContext("2d");g.translate(temp.width,0);g.rotate(Math.PI/2);g.drawImage(capture,0,0);
  try{return CodeTools.decode(temp,harder);}finally{temp.width=temp.height=1;}
 }
 async function startCamera(){
  clearResult();stop();const token=epoch;active=true;$("scan-actions").hidden=true;$("scan-controls").hidden=false;
  status(scanStatus,"Opening camera…");
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error("Camera unavailable.");
   const candidate=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}},audio:false});
   if(token!==epoch||document.hidden){candidate.getTracks().forEach(t=>t.stop());return;}
   stream=candidate;video.srcObject=stream;video.hidden=false;await video.play();
   if(token!==epoch)return;
   for(const track of stream.getTracks())track.addEventListener("ended",()=>{if(token===epoch){stop();status(scanStatus,"Camera disconnected.");}},{once:true});
   status(scanStatus,"Point the camera at a code.");
   let frames=0;
   const frame=()=>{
    if(token!==epoch)return;
    try{
     if(video.readyState>=2&&video.videoWidth){
      draw(video,video.videoWidth,video.videoHeight,1280);
      const value=CodeTools.decode(capture,false)||(++frames%3===0?rotated(false):null);
      if(value){showResult(value);return;}
     }
    }catch{stop();status(scanStatus,"Unable to scan camera. Try an image.");return;}
    timer=setTimeout(frame,250);
   };
   frame();
  }catch(error){if(token===epoch){stop();status(scanStatus,error.name==="NotAllowedError"?"Camera permission denied. Import an image instead.":"Camera unavailable. Import an image instead.");}}
 }
 async function importImage(image){
  if(!image)return;
  clearResult();stop();const token=epoch;active=true;$("scan-controls").hidden=false;$("scan-actions").hidden=true;
  status(scanStatus,"Reading image…");let bitmap;
  try{
   if(image.size>128*1024*1024)throw Error("Image exceeds 128 MiB.");
   bitmap=await createImageBitmap(image);
   if(token!==epoch)return;
   if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>64000000)throw Error("Image exceeds 64 megapixels.");
   for(const size of [2048,4096]){
    draw(bitmap,bitmap.width,bitmap.height,size);
    const value=CodeTools.decode(capture)||rotated();
    if(value){showResult(value);return;}
    if(Math.max(bitmap.width,bitmap.height)<=size)break;
    await new Promise(resolve=>setTimeout(resolve,0));if(token!==epoch)return;
   }
   status(scanStatus,"No readable code found.");
  }catch(error){if(token===epoch)status(scanStatus,error instanceof Error?error.message:"Unable to read image.");}
  finally{bitmap?.close();if(token===epoch)stop();}
 }
 function releasePreview(){
  CodeTools.closeFull();renderEpoch++;clearTimeout(renderTimer);preview.hidden=true;preview.width=preview.height=1;
  $("generate-stage").hidden=$("code-actions").hidden=true;$("code-save").disabled=$("code-card").disabled=true;
 }
 function render(){
  releasePreview();const token=renderEpoch;
  CodeTools.syncFormat("code-format");
  const format=$("code-format").value,text=$("code-text").value,ecc=$("code-ecc").value;
  $("code-options").hidden=format!=="qrcode";$("code-clear").disabled=!text;status(codeStatus,"");
  if(!text||$("generate").hidden||document.hidden)return;
  renderTimer=setTimeout(()=>{
   if(token!==renderEpoch)return;
   try{
    CodeTools.generate(preview,format,text,ecc);
    if(!preview.width||!preview.height||preview.width*preview.height>16000000)throw Error("Generated code is too large.");
    preview.hidden=false;$("generate-stage").hidden=$("code-actions").hidden=false;$("code-save").disabled=$("code-card").disabled=false;
   }catch(error){preview.width=preview.height=1;status(codeStatus,String(error?.message||error).replace(/^bwipp:/,""));}
  },150);
 }
 function view(){
  CodeTools.closeFull();const mode=["generate","cards"].includes(location.hash.slice(1))?location.hash.slice(1):"scan";
  for(const id of ["scan","generate","cards"]){
   $(id).hidden=id!==mode;
   const link=document.querySelector('.code-nav a[href="#'+id+'"]');
   if(id===mode)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
  }
  if(mode!=="scan"){stop();status(scanStatus,"");}
  if(mode!=="generate")releasePreview();
  if(mode==="generate")render();
  if(mode==="cards")CodeCards.refresh();
 }
 $("scan-retail").onchange=()=>{
  if(!result?.alternate)return;
  if($("scan-retail").value===result.format)return;
  const {alternate,...current}=result;
  result={...alternate,alternate:current};
  $("scan-text").value=result.text;$("scan-format").textContent=tr(result.label);
 };
 window.peaAppBack=()=>{if(active){stop();status(scanStatus,"");return true;}if(location.hash==="#cards"&&CodeCards.back())return true;if(location.hash&&location.hash!=="#scan"){location.replace("#scan");return true;}if(result){clearResult();return true;}return false;};
 $("scan-card").onclick=()=>{if(result?.format)CodeCards.edit({format:result.format,text:result.text});};
 $("code-card").onclick=()=>{if(!$("code-card").disabled)CodeCards.edit({format:$("code-format").value,text:$("code-text").value,ecc:$("code-ecc").value});};
 $("source-camera").onclick=startCamera;
 $("source-file").onclick=()=>file.click();
 $("code-options").onclick=()=>$("code-options-dialog").showModal();
 $("code-options-close").onclick=()=>$("code-options-dialog").close();
 $("code-enlarge").onclick=()=>CodeTools.enlarge(preview,$("code-format").value);
 preview.onclick=$("code-enlarge").onclick;
 $("scan-stop").onclick=()=>{stop();status(scanStatus,"");};
 file.onchange=async()=>{const ticket=++fileEpoch,image=file.files[0];try{await importImage(image);}finally{if(ticket===fileEpoch)file.value="";}};
 $("scan-clear").onclick=()=>{clearResult();status(scanStatus,"");};
 $("scan-copy").onclick=async()=>{if(!result)return;try{await navigator.clipboard.writeText(result.text);status(scanStatus,"Copied.");}catch{$("scan-text").focus();$("scan-text").select();status(scanStatus,"Select and copy the content.");}};
 $("scan-generate").onclick=async()=>{const selected=result;if(!selected||!await AppUI.discard($("code-text").value&&$("code-text").value!==selected.text)||result!==selected)return;$("code-text").value=result.text;$("code-format").value=result.format||"qrcode";location.hash="generate";};
 for(const id of ["code-format","code-text","code-ecc"])$(id).addEventListener("input",render);
 $("code-clear").onclick=()=>{$("code-text").value="";render();$("code-text").focus();};
 $("code-save").onclick=()=>{
  const token=renderEpoch,name=$("code-format").value+".png";
  preview.toBlob(async blob=>{
   if(!blob||token!==renderEpoch)return;
   try{await AppUI.download(blob,name);}catch(error){status(codeStatus,error.message);}
  },"image/png");
 };
 window.addEventListener("hashchange",view);
 window.addEventListener("pagehide",()=>{stop();releasePreview();});
 window.addEventListener("pageshow",e=>{if(e.persisted)view();});
 document.addEventListener("visibilitychange",()=>{if(document.hidden){if(active){stop();status(scanStatus,"");}releasePreview();}else if(!$("generate").hidden)render();});
 view();
})();
