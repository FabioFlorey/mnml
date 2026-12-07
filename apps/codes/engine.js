"use strict";
const CODE_FORMATS={
  qrcode:{label:"QR Code",matrix:true,read:"QR_CODE"},
  code128:{label:"Code 128",read:"CODE_128"},
  code39:{label:"Code 39",read:"CODE_39"},
  ean13:{label:"EAN-13",read:"EAN_13"},
  ean8:{label:"EAN-8",read:"EAN_8"},
  upca:{label:"UPC-A",read:"UPC_A"},
  interleaved2of5:{label:"ITF",read:"ITF"},
  datamatrix:{label:"Data Matrix",matrix:true,read:"DATA_MATRIX"},
  pdf417:{label:"PDF417",matrix:true,read:"PDF_417"},
  azteccode:{label:"Aztec",matrix:true,read:"AZTEC"}
 };
function codeGray(rgba,w,h){
  const gray=new Uint8ClampedArray(w*h);
  for(let i=0,j=0;i<gray.length;i++,j+=4){
   const a=rgba[j+3];
   gray[i]=Math.round(((rgba[j]*306+rgba[j+1]*601+rgba[j+2]*117)/1024)*a/255+255-a);
  }
 return gray;
}
function decodeGray(gray,w,h,harder=true){
  const source=new ZXing.RGBLuminanceSource(gray,w,h);
  const hints=new Map();
  if(harder)hints.set(ZXing.DecodeHintType.TRY_HARDER,true);
  hints.set(ZXing.DecodeHintType.ALLOWED_LENGTHS,[...Array.from({length:128},(_,i)=>(i+1)*2)]);
  const reader=new ZXing.MultiFormatReader();
  for(const luminance of [source,...(harder?[source.invert()]:[])]){
   try{
    const result=reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(luminance)),hints);
    const type=ZXing.BarcodeFormat[result.getBarcodeFormat()];
    const format=Object.keys(CODE_FORMATS).find(k=>CODE_FORMATS[k].read===type);
    const text=result.getText();
    // UPC-A and zero-prefixed EAN-13 have identical bar patterns. Keep the
    // 13-digit representation by default; expose both to the user.
    if(type==="UPC_A"&&/^\d{12}$/.test(text))return {text:"0"+text,format:"ean13",label:"EAN-13",alternate:{text,format:"upca",label:"UPC-A"}};
    if(type==="EAN_13"&&/^0\d{12}$/.test(text))return {text,format:"ean13",label:"EAN-13",alternate:{text:text.slice(1),format:"upca",label:"UPC-A"}};
    return {text,format:format||null,label:format?CODE_FORMATS[format].label:type.replace(/_/g," ")};
   }catch(error){
    if(![ZXing.ReaderException,ZXing.NotFoundException,ZXing.FormatException,ZXing.ChecksumException].some(c=>typeof c==="function"&&error instanceof c))throw error;
   }finally{reader.reset();}
  }
  return null;
 }
// This same local script is the import worker entry point. The worker
// never creates DOM nodes, loads the generator, or accesses card storage.
if(typeof document==="undefined"){
 importScripts("/codes/vendor/zxing.min.js");
 self.onmessage=e=>{
  try{
   const {rgba,w,h}=e.data;
   if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>4096*4096||rgba.byteLength!==w*h*4)throw Error("Invalid image buffer.");
   const gray=codeGray(new Uint8ClampedArray(rgba),w,h);
   let value=decodeGray(gray,w,h,true);
   if(!value){
    const rotated=new Uint8ClampedArray(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)rotated[x*h+(h-1-y)]=gray[y*w+x];
    value=decodeGray(rotated,h,w,true);
   }
   self.postMessage({value});
  }catch(error){self.postMessage({error:String(error?.message||error)});}
 };
}

const CodeTools=typeof document!=="undefined"?(()=>{
 const formats=CODE_FORMATS;
 // The two libraries are independent. Listing saved cards or opening
 // Codes does not execute either engine. Local scripts remain in the
 // offline service-worker cache; failures can be retried.
 const loading=new Map();
 function ensure(kind){
  const files={decode:["/codes/vendor/zxing.min.js","ZXing"],generate:["/codes/vendor/bwip-js.min.js","bwipjs"]};
  const spec=files[kind];if(!spec)return Promise.reject(Error("Unsupported code engine."));
  if(window[spec[1]])return Promise.resolve();
  if(loading.has(kind))return loading.get(kind);
  const task=new Promise((resolve,reject)=>{
   const script=document.createElement("script");script.src=spec[0];script.async=true;
   const done=ok=>{clearTimeout(timer);script.onload=script.onerror=null;if(ok&&window[spec[1]])resolve();else{script.remove();reject(Error("Unable to load code engine. Retry."));}};
   const timer=setTimeout(()=>done(false),15000);
   script.onload=()=>done(true);script.onerror=()=>done(false);document.head.append(script);
  }).finally(()=>loading.delete(kind));
  loading.set(kind,task);return task;
 }
 function options(format,text,ecc="M"){
  if(!Object.hasOwn(formats,format))throw Error("Unsupported format.");
  const spec=formats[format];
  if(!text.length)throw Error("Enter content.");
  if(new TextEncoder().encode(text).length>8192||!spec.matrix&&text.length>256)throw Error("Content too long for this format.");
  const lengths={ean13:12,ean8:7,upca:11};
  if(Object.hasOwn(lengths,format)){
   const n=lengths[format];
   if(!/^\d+$/.test(text)||![n,n+1].includes(text.length))throw Error(spec.label+" requires "+n+" or "+(n+1)+" digits.");
   if(text.length===n+1){
    const digits=text.slice(0,-1).split("").reverse();
    const check=(10-digits.reduce((sum,d,i)=>sum+Number(d)*(i%2===0?3:1),0)%10)%10;
    if(check!==Number(text.at(-1)))throw Error("Invalid check digit.");
   }
  }
  if(format==="interleaved2of5"&&(!/^\d+$/.test(text)||text.length%2))throw Error("ITF requires an even number of digits.");
  if(format==="code39"&&!/^[0-9A-Z .$/+%\-]+$/.test(text))throw Error("Code 39 requires uppercase letters, digits or supported symbols.");
  if(format==="code128"&&/[^\x20-\x7e]/.test(text))throw Error("Code 128 requires printable ASCII.");
  const result={bcid:format,text,scale:3,paddingwidth:spec.matrix?4:12,paddingheight:spec.matrix?4:4,backgroundcolor:"FFFFFF",barcolor:"000000",includetext:!spec.matrix};
  if(format==="qrcode")result.eclevel=["L","M","Q","H"].includes(ecc)?ecc:"M";
  if(!spec.matrix)result.height=18;
  return result;
 }
 function generate(canvas,format,text,ecc){
  bwipjs.toCanvas(canvas,options(format,text,ecc));
  return canvas;
 }
 function decode(canvas,harder=true){
  const w=canvas.width,h=canvas.height;if(!w||!h)return null;
  const rgba=canvas.getContext("2d",{willReadFrequently:true}).getImageData(0,0,w,h).data;
  return decodeGray(codeGray(rgba,w,h),w,h,harder);
 }
 // Fullscreen is an independent, disposable presentation surface.
 // Never reparent the source canvas, mutate its style or use CSS rotation.
 const fullDialog=document.getElementById("code-fullscreen");
 const fullStage=document.getElementById("code-full-stage");
 const fullCanvas=document.getElementById("code-full-preview");
 // A separate projection layer leaves enlargement and quarter-turn
 // animation independent of the live sensor transform.
 const fullTiltLayer=document.createElement("div");
 fullTiltLayer.id="code-full-tilt";fullStage.append(fullTiltLayer);fullTiltLayer.append(fullCanvas);
 let fullGravity=null;
 function fullTilt(g){
  fullGravity=g;
  if(!full||!fullDialog.open||full.only||!full.saved||!g||presentationAnimation){fullTiltLayer.style.transform="";return;}
  const m=InstrumentGeometry.camera(g).matrix;
  // The card is already rasterized at its displayed quarter-turn. Apply
  // the screen-space projection directly rather than rotating the sensor.
  fullTiltLayer.style.transform=m[0]===1&&m[1]===0&&m[2]===0&&m[3]===1?"":"matrix("+[...m,0,0].join(",")+")";
 }

 const rotateButton=document.getElementById("code-rotate"),rotateLeft=document.getElementById("code-rotate-left");
 const codeOnly=document.getElementById("code-only");
 const FULL_PIXELS=1500000;
 let full=null,presentationAnimation=null,animationKind="";
 function stopPresentationAnimation(){presentationAnimation?.cancel();presentationAnimation=null;animationKind="";}
 function fitFull(){
  if(!full||!fullDialog.open)return;
  const r=fullStage.getBoundingClientRect();
  const scale=Math.min(Math.max(1,r.width-12)/fullCanvas.width,Math.max(1,r.height-12)/fullCanvas.height);
  const width=Math.max(1,Math.floor(fullCanvas.width*scale))+"px",height=Math.max(1,Math.floor(fullCanvas.height*scale))+"px";
  // WebView can emit redundant resize events while entering a dialog.
  // Never cancel the approach just because the viewport reports itself again.
  if(fullCanvas.style.width===width&&fullCanvas.style.height===height)return;
  stopPresentationAnimation();
  fullCanvas.style.width=width;fullCanvas.style.height=height;fullTilt(fullGravity);
 }
 function paintFull(){
  if(!full)return;
  stopPresentationAnimation();
  const {source,turn,saved,only}=full,card=saved&&!only;
  if(source.width<=1||source.height<=1){closeFull();return;}
  // Whole-card presentation retains the exact approved proportions.
  // Choose a bounded raster large enough for ordinary source symbols,
  // and keep the original code canvas entirely independent.
  let w,h,sw,sh;
  if(card){
   // Preserve the module grid through the card-compositing step:
   // use an integral replication of the source unless the allocation
   // cap requires downsampling. Fractional enlargement followed by
   // screen downscaling can otherwise introduce irregular bar widths.
   const natural=Math.max(source.width/226,source.height/130);
   const limit=Math.sqrt((FULL_PIXELS-4096)/(260*164))/natural;
   const scale=Math.min(limit,Math.max(1,Math.min(Math.ceil(2/natural),Math.floor(limit))));
   const unit=natural*scale;
   w=Math.ceil(260*unit);h=Math.ceil(164*unit);
   sw=Math.max(1,Math.floor(source.width*scale));sh=Math.max(1,Math.floor(source.height*scale));
  }else{
   const scale=Math.min(1,Math.sqrt(FULL_PIXELS/(source.width*source.height)));
   sw=w=Math.max(1,Math.floor(source.width*scale));sh=h=Math.max(1,Math.floor(source.height*scale));
  }
  fullDialog.dataset.presentation=card?"card":"code";
  fullTilt(fullGravity);
  fullDialog.setAttribute("aria-label",tr(card?"Enlarged card":"Enlarged code"));
  fullDialog.dataset.rotation=String(turn*90);
  fullCanvas.width=turn%2?h:w;fullCanvas.height=turn%2?w:h;
  const ctx=fullCanvas.getContext("2d");ctx.imageSmoothingEnabled=false;
  ctx.clearRect(0,0,fullCanvas.width,fullCanvas.height);
  if(turn===1)ctx.setTransform(0,1,-1,0,h,0);
  else if(turn===2)ctx.setTransform(-1,0,0,-1,w,h);
  else if(turn===3)ctx.setTransform(0,-1,1,0,0,w);
  ctx.fillStyle="#fff";
  if(card){
   ctx.beginPath();ctx.roundRect(0,0,w,h,w*16/260);ctx.fill();
   ctx.strokeStyle="#dedede";ctx.lineWidth=Math.max(1,w/260*.65);ctx.stroke();
  }else ctx.fillRect(0,0,w,h);
  ctx.drawImage(source,Math.floor((w-sw)/2),Math.floor((h-sh)/2),sw,sh);
  ctx.setTransform(1,0,0,1,0,0);
  codeOnly.hidden=!saved;
  codeOnly.closest("label").hidden=!saved;
  codeOnly.checked=only;
  fitFull();
 }
 // The final scan canvas is already flat and quarter-turned. Animate
 // only its disposable display layer from the actual projected face.
 // No waiting for motion before the controls or final scan view work.
 function approach(from){
  if(!from||matchMedia("(prefers-reduced-motion: reduce)").matches||!fullCanvas.animate)return;
  const r=fullCanvas.getBoundingClientRect(),q=full.turn;
  if(r.width<1||r.height<1)return;
  const w=q%2?r.height:r.width,h=q%2?r.width:r.height;
  const x=from.width/w,y=from.height/h;
  const c=[1,0,-1,0][q],s=[0,1,0,-1][q];
  const a=from.a*x*c-from.c*y*s,b=from.b*x*c-from.d*y*s;
  const cc=from.a*x*s+from.c*y*c,d=from.b*x*s+from.d*y*c;
  if(![a,b,cc,d].every(Number.isFinite)||Math.abs(a*d-b*cc)<1e-6)return;
  // Start at the actual displayed card, including its center, rather than
  // jumping directly to the final scan stage. The raster remains unchanged.
  const dx=from.e-(r.left+r.width/2),dy=from.f-(r.top+r.height/2);
  if(![dx,dy].every(Number.isFinite))return;
  playPresentation([{transform:"matrix("+[a,b,cc,d,dx,dy].join(",")+")"},{transform:"none"}],"approach");
 }
 function playPresentation(keyframes,kind){
  fullTiltLayer.style.transform="";
  const anim=fullCanvas.animate(keyframes,{duration:220,easing:"cubic-bezier(.2,.7,.2,1)"});
  presentationAnimation=anim;animationKind=kind;
  anim.onfinish=()=>{if(presentationAnimation===anim){presentationAnimation=null;animationKind="";fullTilt(fullGravity);}};
 }
 function closeFull(){
  // Idempotent and synchronous, including the shared Android Back path.
  stopPresentationAnimation();full=null;fullTilt(null);fullCanvas.width=fullCanvas.height=1;
  fullCanvas.removeAttribute("style");delete fullDialog.dataset.presentation;delete fullDialog.dataset.rotation;
  codeOnly.hidden=true;codeOnly.closest("label").hidden=true;codeOnly.checked=false;
  if(fullDialog.open)fullDialog.close();
 }
 function enlarge(source,format,saved=false,from=null){
  if(!source||source.hidden||source.width<=1||source.height<=1||!formats[format])return;
  closeFull();
  full={source,saved,only:false,turn:(saved||!formats[format].matrix)&&innerHeight>=innerWidth?1:0};
  try{
   document.activeElement?.blur();
   document.body.append(fullDialog);fullDialog.showModal();paintFull();approach(from);
   document.getElementById("code-full-close").focus({preventScroll:true});
  }catch(error){closeFull();throw error;}
 }
 function rotate(delta){
  if(!full)return;
  const animated=fullCanvas.animate&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
  const oldWidth=parseFloat(fullCanvas.style.width),oldHeight=parseFloat(fullCanvas.style.height);
  let angle=-delta*90,previousScale=1;
  if(animated&&animationKind==="rotate"){
   const m=new DOMMatrix(getComputedStyle(fullCanvas).transform);
   angle+=Math.atan2(m.b,m.a)*180/Math.PI;previousScale=Math.hypot(m.a,m.b);
  }
  stopPresentationAnimation();
  full.turn=(full.turn+delta+4)%4;paintFull();
  if(!animated)return;
  const w=parseFloat(fullCanvas.style.width),h=parseFloat(fullCanvas.style.height),r=fullStage.getBoundingClientRect();
  if(![oldWidth,oldHeight,w,h].every(v=>Number.isFinite(v)&&v>0))return;
  // The new raster is already correctly rotated. Undo the quarter turn
  // visually at t=0, then rotate and fit uniformly around one center.
  // Limit each intermediate diagonal to the available presentation stage.
  const initial=Math.min(oldHeight/w,oldWidth/h)*previousScale,frames=[];
  for(let i=0;i<=24;i++){
   const t=i/24,deg=angle*(1-t),rad=deg*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
   const fit=Math.min((r.width-12)/(w*c+h*s),(r.height-12)/(w*s+h*c));
   const scale=Math.min(initial+(1-initial)*t,fit);
   frames.push({offset:t,transform:"rotate("+deg+"deg) scale("+scale+")"});
  }
  frames[frames.length-1].transform="rotate(0deg) scale(1)";
  playPresentation(frames,"rotate");
 }
 rotateButton.onclick=()=>rotate(1);
 rotateLeft.onclick=()=>rotate(-1);
 codeOnly.onchange=()=>{if(full?.saved){full.only=codeOnly.checked;paintFull();}};
 fullDialog.addEventListener("keydown",e=>{
  if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();rotate(e.key==="ArrowRight"?1:-1);}
 });
 document.getElementById("code-full-close").onclick=closeFull;
 fullDialog.addEventListener("cancel",e=>{e.preventDefault();closeFull();});
 fullDialog.addEventListener("close",()=>{if(!fullDialog.open)closeFull();});
 window.addEventListener("resize",fitFull);
 window.visualViewport?.addEventListener("resize",fitFull);
 window.addEventListener("pagehide",closeFull);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)closeFull();});
 // Format tiles contain real encoded examples, never the user's content.
 const examples={qrcode:"mnml",code128:"MNML1234",code39:"MNML",ean13:"4006381333931",ean8:"96385074",upca:"036000291452",interleaved2of5:"12345678",datamatrix:"mnml",pdf417:"mnml example",azteccode:"mnml"};
 const picker=document.getElementById("code-format-dialog"),gallery=document.getElementById("code-format-gallery");
 let formatTarget=null;
 function syncFormat(id){
  const field=document.getElementById(id);
  document.getElementById(id+"-label").textContent=tr(formats[field.value]?.label||"Format");
  if(id==="code-format")document.getElementById("code-format-count").textContent=(Object.keys(formats).indexOf(field.value)+1)+" / "+Object.keys(formats).length;
 }
 function clearFormats(){
  formatTarget=null;
  for(const canvas of gallery.querySelectorAll("canvas"))canvas.width=canvas.height=1;
  gallery.replaceChildren();
 }
 let formatEpoch=0;
 AppUI.lightDismiss(picker);
 async function chooseFormat(id){
  const ticket=++formatEpoch;clearFormats();formatTarget=id;
  const owner=document.getElementById("card-editor"),session=owner.dataset.session;
  try{if(!window.bwipjs)await ensure("generate");}catch(e){if(ticket===formatEpoch)AppUI.report(document.getElementById(id==="card-format"?"card-edit-status":"code-status"),e.message);return;}
  if(ticket!==formatEpoch||formatTarget!==id||document.hidden||id==="card-format"&&(!owner.open||owner.dataset.session!==session)||id==="code-format"&&document.getElementById("generate").hidden)return;
  const field=document.getElementById(id);
  for(const [key,spec] of Object.entries(formats)){
   const button=document.createElement("button"),canvas=document.createElement("canvas"),label=document.createElement("span");
   button.type="button";button.className="visual-card";button.dataset.format=key;button.setAttribute("aria-pressed",String(field.value===key));
   label.textContent=tr(spec.label);canvas.setAttribute("aria-hidden","true");
   // Small static sample; preserve the real symbol shape and quiet zones.
   const opts=options(key,examples[key]);opts.scale=2;
   bwipjs.toCanvas(canvas,opts);
   button.append(canvas,label);
   button.onclick=()=>{
    if(formatTarget!==id)return;
    field.value=key;syncFormat(id);picker.close();clearFormats();
    field.dispatchEvent(new Event("input",{bubbles:true}));
    field.dispatchEvent(new Event("change",{bubbles:true}));
   };gallery.append(button);
  }
  document.body.append(picker);picker.showModal();gallery.querySelector("[aria-pressed=true]")?.focus({preventScroll:true});
 }
 for(const id of ["code-format","card-format"]){
  document.getElementById(id+"-open").onclick=()=>chooseFormat(id);
  document.getElementById(id).addEventListener("input",()=>syncFormat(id));
  document.getElementById(id).addEventListener("change",()=>syncFormat(id));
 }
 document.getElementById("code-format-close").onclick=()=>{picker.close();clearFormats();};
 picker.addEventListener("close",()=>{if(!picker.open)clearFormats();});
 window.addEventListener("pagehide",()=>{if(picker.open)picker.close();clearFormats();});
 document.addEventListener("visibilitychange",()=>{if(document.hidden){if(picker.open)picker.close();clearFormats();}});
 return {fullTilt,formats,options,ensure,generate,decode,enlarge,closeFull,syncFormat};

})():null;
