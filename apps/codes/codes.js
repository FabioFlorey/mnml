"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const video=$("scan-video"),capture=document.createElement("canvas"),preview=$("code-preview");
 const ctx=capture.getContext("2d",{willReadFrequently:true});
 const scanStatus=$("scan-status"),codeStatus=$("code-status"),file=$("scan-file");
 let stream=null,timer=0,epoch=0,active=false,result=null,renderTimer=0,renderEpoch=0,fileEpoch=0;
 let importWorker=null,importReply=null,importTimeout=0;
 function releaseImport(){
  clearTimeout(importTimeout);importTimeout=0;
  importWorker?.terminate();importWorker=null;
  const pending=importReply;importReply=null;pending?.reject(new DOMException("Scan cancelled","AbortError"));
 }
 function decodeImported(){
  if(!importWorker){
   const worker=importWorker=new Worker("/codes/engine.js");
   worker.onmessage=e=>{
    if(importWorker!==worker)return;
    const pending=importReply;importReply=null;clearTimeout(importTimeout);
    if(e.data.error)pending?.reject(Error(e.data.error));else pending?.resolve(e.data.value);
   };
   worker.onerror=e=>{
    e.preventDefault();if(importWorker!==worker)return;const pending=importReply;importReply=null;clearTimeout(importTimeout);pending?.reject(Error("Unable to decode image. Retry."));
   };
  }
  const w=capture.width,h=capture.height,rgba=ctx.getImageData(0,0,w,h).data.buffer;
  return new Promise((resolve,reject)=>{
   importReply={resolve,reject};importTimeout=setTimeout(()=>{importReply=null;reject(Error("Image scan timed out."));},30000);
   try{importWorker.postMessage({rgba,w,h},[rgba]);}catch(e){importReply=null;clearTimeout(importTimeout);reject(e);}
  });
 }

 function status(el,message){el.textContent=tr(message);}
 function stop(){
  epoch++;active=false;clearTimeout(timer);timer=0;releaseImport();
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
   await CodeTools.ensure("decode");if(token!==epoch||document.hidden)return;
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
 // Inspect bounded raster headers before creating a potentially huge
 // bitmap. A second decoded-size check remains mandatory.
 async function imageDimensions(file){
  const u=new Uint8Array(await file.slice(0,2*1024*1024).arrayBuffer()),v=new DataView(u.buffer);
  const ascii=(i,t)=>i+t.length<=u.length&&[...t].every((c,j)=>u[i+j]===c.charCodeAt(0));
  const result=(w,h)=>{if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>64000000)throw Error("Image exceeds 64 megapixels.");return {width:w,height:h};};
  if(u.length>=24&&u[0]===137&&ascii(1,"PNG")&&u[4]===13&&u[5]===10&&u[6]===26&&u[7]===10&&v.getUint32(8)===13&&ascii(12,"IHDR"))return result(v.getUint32(16),v.getUint32(20));
  if(u.length>=10&&(ascii(0,"GIF87a")||ascii(0,"GIF89a")))return result(v.getUint16(6,true),v.getUint16(8,true));
  if(u.length>=26&&ascii(0,"BM")){
   const dib=v.getUint32(14,true);
   if(dib===12)return result(v.getUint16(18,true),v.getUint16(20,true));
   if(dib>=40)return result(v.getInt32(18,true),Math.abs(v.getInt32(22,true)));
  }
  if(u.length>=30&&ascii(0,"RIFF")&&ascii(8,"WEBP")){
   const le24=i=>u[i]+u[i+1]*256+u[i+2]*65536;
   for(let p=12;p+8<=u.length;){
    const size=v.getUint32(p+4,true),i=p+8;
    if(ascii(p,"VP8X")&&size>=10&&i+10<=u.length)return result(1+le24(i+4),1+le24(i+7));
    if(ascii(p,"VP8L")&&size>=5&&i+5<=u.length&&u[i]===47){const bits=v.getUint32(i+1,true);return result(1+(bits&16383),1+((bits>>>14)&16383));}
    if(ascii(p,"VP8 ")&&size>=10&&i+10<=u.length&&u[i+3]===157&&u[i+4]===1&&u[i+5]===42)return result(v.getUint16(i+6,true)&16383,v.getUint16(i+8,true)&16383);
    p=i+size+(size&1);
   }
  }
  if(u.length>=4&&u[0]===255&&u[1]===216){
   for(let p=2;p+3<u.length;){
    if(u[p++]!==255)break;while(p<u.length&&u[p]===255)p++;
    const marker=u[p++];if(marker===217||marker===218||p+2>u.length)break;
    if(marker===1||marker>=208&&marker<=215)continue;
    const size=v.getUint16(p);if(size<2||p+size>u.length)break;
    if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&size>=7)return result(v.getUint16(p+5),v.getUint16(p+3));
    p+=size;
   }
  }
  throw Error("Unsupported or unreadable image header. Use PNG, JPEG, WebP, GIF or BMP.");
 }
 async function importImage(image){
  if(!image)return;
  clearResult();stop();const token=epoch;active=true;$("scan-controls").hidden=false;$("scan-actions").hidden=true;
  status(scanStatus,"Reading image…");let bitmap;
  try{
   if(image.size>128*1024*1024)throw Error("Image exceeds 128 MiB.");
   await imageDimensions(image);if(token!==epoch||document.hidden)return;
   bitmap=await createImageBitmap(image);
   if(token!==epoch)return;
   if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>64000000)throw Error("Image exceeds 64 megapixels.");
   for(const size of [2048,4096]){
    draw(bitmap,bitmap.width,bitmap.height,size);
    const value=await decodeImported();if(token!==epoch||document.hidden)return;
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
  CodeCards.releaseGenerated();$("generate-empty").hidden=!!$("code-text").value;$("generate-wireframe-open").disabled=$("code-enlarge").disabled=$("code-save").disabled=$("code-card").disabled=true;
 }
 function render(){
  releasePreview();const token=renderEpoch;
  CodeTools.syncFormat("code-format");
  const format=$("code-format").value,text=$("code-text").value,ecc=$("code-ecc").value;
  $("code-options").hidden=format!=="qrcode";$("code-clear").disabled=!text;status(codeStatus,"");
  if(!text||$("generate").hidden||document.hidden)return;
  renderTimer=setTimeout(async()=>{
   if(token!==renderEpoch)return;
   try{
    await CodeTools.ensure("generate");if(token!==renderEpoch||document.hidden)return;
    CodeTools.generate(preview,format,text,ecc);
    if(!preview.width||!preview.height||preview.width*preview.height>16000000)throw Error("Generated code is too large.");
    preview.hidden=false;CodeCards.showGenerated(preview);$("generate-empty").hidden=true;$("generate-wireframe-open").disabled=$("code-enlarge").disabled=$("code-save").disabled=$("code-card").disabled=false;
   }catch(error){if(token!==renderEpoch)return;preview.width=preview.height=1;status(codeStatus,String(error?.message||error).replace(/^bwipp:/,""));}
  },150);
 }
 function view(){
  CodeTools.closeFull();const mode=["generate","cards"].includes(location.hash.slice(1))?location.hash.slice(1):"scan";
  for(const id of ["scan","generate","cards"]){
   $(id).hidden=id!==mode;
   const link=document.querySelector('.code-nav button[data-mode="'+id+'"]');
   if(id===mode)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
  }
  document.body.dataset.codeMode=mode;
  $("card-data").hidden=mode!=="cards";
  if(mode!=="cards"){$("card-folder-title").textContent=tr(mode==="scan"?"Scan":"Generate");$("card-folder-title").tabIndex=-1;$("card-up").hidden=true;}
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
 window.peaAppBack=()=>{if(active){stop();status(scanStatus,"");return true;}if(location.hash==="#cards"&&CodeCards.back())return true;if(location.hash&&location.hash!=="#scan"){location.replace("#scan");return true;}if(result){clearResult();return true;}document.querySelector('header a[href="/"]').click();return true;};
 $("scan-card").onclick=()=>{if(result?.format)CodeCards.edit({format:result.format,text:result.text});};
 $("code-card").onclick=()=>{if(!$("code-card").disabled)CodeCards.edit({format:$("code-format").value,text:$("code-text").value,ecc:$("code-ecc").value});};
 $("source-camera").onclick=startCamera;
 $("source-file").onclick=()=>file.click();
 $("code-options").onclick=()=>$("code-options-dialog").showModal();
 $("code-options-close").onclick=()=>$("code-options-dialog").close();
 $("code-enlarge").onclick=()=>{if(!$("code-enlarge").disabled){CodeTools.enlarge(preview,$("code-format").value,true,CodeCards.generatedPose());CodeCards.syncTilt();}};
 function stepFormat(delta){
  const formats=Object.keys(CodeTools.formats),field=$("code-format");
  field.value=formats[(formats.indexOf(field.value)+delta+formats.length)%formats.length];
  field.dispatchEvent(new Event("input",{bubbles:true}));
 }
 $("code-format-prev").onclick=()=>stepFormat(-1);$("code-format-next").onclick=()=>stepFormat(1);
 // Same scoped swipe gesture as Chance; no page-wide touch interception.
 const carousel=$("code-format-carousel");let swipe=null,suppressFormatClick=0;
 carousel.addEventListener("pointerdown",e=>{if(e.isPrimary&&e.button===0)swipe={id:e.pointerId,x:e.clientX,y:e.clientY};});
 carousel.addEventListener("pointercancel",()=>{swipe=null;});
 carousel.addEventListener("pointerup",e=>{
  if(swipe?.id===e.pointerId&&Math.abs(e.clientX-swipe.x)>40&&Math.abs(e.clientY-swipe.y)<30){
   stepFormat(e.clientX>swipe.x?-1:1);suppressFormatClick=performance.now()+350;
  }swipe=null;
 });
 carousel.addEventListener("click",e=>{if(e.detail&&performance.now()<suppressFormatClick){e.preventDefault();e.stopPropagation();}},{capture:true});
 $("code-format-open").addEventListener("keydown",e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();stepFormat(e.key==="ArrowLeft"?-1:1);}});
 preview.onclick=$("code-enlarge").onclick;
 $("scan-stop").onclick=()=>{stop();status(scanStatus,"");};
 file.onchange=async()=>{const ticket=++fileEpoch,image=file.files[0];try{await importImage(image);}finally{if(ticket===fileEpoch)file.value="";}};
 $("scan-clear").onclick=()=>{clearResult();status(scanStatus,"");};
 $("scan-copy").onclick=async()=>{if(!result)return;try{await navigator.clipboard.writeText(result.text);status(scanStatus,"");}catch{$("scan-text").focus();$("scan-text").select();status(scanStatus,"Select and copy the content.");}};
 $("scan-generate").onclick=async()=>{const selected=result,previous=$("code-text").value;if(!selected||!await AppUI.discard(previous&&previous!==selected.text)||result!==selected||$("code-text").value!==previous||document.hidden||$("scan").hidden)return;$("code-text").value=result.text;$("code-format").value=result.format||"qrcode";location.hash="generate";};
 for(const id of ["code-format","code-text","code-ecc"])$(id).addEventListener("input",render);
 $("code-clear").onclick=()=>{$("code-text").value="";render();$("code-text").focus();};
 $("code-save").onclick=()=>{
  const token=renderEpoch,name=$("code-format").value+".png";
  preview.toBlob(async blob=>{
   if(!blob||token!==renderEpoch)return;
   try{await AppUI.download(blob,name);}catch(error){status(codeStatus,error.message);}
  },"image/png");
 };
 for(const b of document.querySelectorAll(".code-nav button"))b.onclick=()=>{location.hash=b.dataset.mode;};
 window.addEventListener("hashchange",view);
 window.addEventListener("pagehide",()=>{stop();releasePreview();});
 window.addEventListener("pageshow",e=>{if(e.persisted)view();});
 document.addEventListener("visibilitychange",()=>{if(document.hidden){if(active){stop();status(scanStatus,"");}releasePreview();}else if(!$("generate").hidden)render();});
 const help={
  "source-camera":["Scan with camera","Read a QR code or barcode using the camera."],
  "source-file":["Scan image","Read a QR code or barcode from a local image."],
  "scan-stop":["Cancel scan","Stop scanning and release the camera."],
  "scan-clear":["Clear result and scan again","Clear the current result."],
  "scan-copy":["Copy content","Copy the decoded content without saving a card."],
  "scan-generate":["Use content to generate a code","Open the generator with this content."],
  "scan-card":["Save as card","Open a card editor. Nothing is stored until you save."],
  "code-options":["QR options","Choose the QR error correction level."],
  "code-clear":["Clear content","Clear the generator input and preview."],
  "code-enlarge":["Enlarge card","Present the whole card flat, with quarter-turn rotation."],
  "code-format-prev":["Previous format","Select the previous code format."],
  "code-format-next":["Next format","Select the next code format."],
  "code-save":["Save PNG","Export the current code as a PNG image."],
  "code-card":["Save as card","Open a card editor. Nothing is stored until you save."],
  "code-format-open":["Choose code format","Compare actual encoded samples and select a format."],
  "card-format-open":["Choose code format","Compare actual encoded samples and select a format."],
  "code-rotate-left":["Rotate left 90°","Turn the presentation counterclockwise by one quarter turn."],
  "code-rotate":["Rotate right 90°","Turn the presentation clockwise by one quarter turn."],
  "code-only":["Code only","Switch between the whole card and the largest possible scannable code."],
  "code-full-close":["Close enlarged code","Return to the previous preview."],
  "code-options-close":["Done","Close the QR options."],
 };
 for(const [id,[title,body]] of Object.entries(help))AppUI.explain($(id),title,body);
 for(const b of document.querySelectorAll(".code-nav button"))AppUI.explain(b,()=>({scan:"Scan",generate:"Generate",cards:"Cards"}[b.dataset.mode]),()=>({scan:"Read a QR code or barcode using the camera or an image.",generate:"Create a code from your content.",cards:"Browse saved cards and folders."}[b.dataset.mode]));
 AppUI.lightDismiss($("code-options-dialog"));
 function inputHelp(){
  const levels={L:"Low: least redundancy, more room for content.",M:"Medium: balanced error correction.",Q:"Quartile: stronger error correction, less room for content.",H:"High: most redundancy, least room for content."};
  for(const id of ["code-ecc","card-ecc"])for(const b of document.querySelectorAll("#"+id+" + .app-selection button"))AppUI.explain(b,"Error correction",()=>levels[b.dataset.choice]);
  for(const b of document.querySelectorAll("#scan-retail + .app-selection button"))AppUI.explain(b,()=>b.textContent,"The equivalent UPC-A and EAN-13 representations differ by a leading zero.");
  AppUI.explain(document.querySelector("#card-folder + .app-selection button"),"Folder","Choose where the card will be stored when saved.");
 }
 inputHelp();document.addEventListener("DOMContentLoaded",inputHelp,{once:true});

 view();
 ViewSettings.register(()=>{
  const mode=location.hash.slice(1)||"scan";
  if(mode==="generate"&&$("code-format").value==="qrcode")return {open:()=>$("code-options-dialog").showModal()};
  return {title:tr({scan:"Scan",generate:"Generate",cards:"Cards"}[mode]||"Codes"),before:()=>{if(active)stop();}};
 });
})();
