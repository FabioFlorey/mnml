"use strict";
const CodeTools=(()=>{
 const formats={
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
  const w=canvas.width,h=canvas.height;
  if(!w||!h)return null;
  const rgba=canvas.getContext("2d",{willReadFrequently:true}).getImageData(0,0,w,h).data;
  const gray=new Uint8ClampedArray(w*h);
  for(let i=0,j=0;i<gray.length;i++,j+=4){
   const a=rgba[j+3];
   gray[i]=Math.round(((rgba[j]*306+rgba[j+1]*601+rgba[j+2]*117)/1024)*a/255+255-a);
  }
  const source=new ZXing.RGBLuminanceSource(gray,w,h);
  const hints=new Map();
  if(harder)hints.set(ZXing.DecodeHintType.TRY_HARDER,true);
  hints.set(ZXing.DecodeHintType.ALLOWED_LENGTHS,[...Array.from({length:128},(_,i)=>(i+1)*2)]);
  const reader=new ZXing.MultiFormatReader();
  for(const luminance of [source,...(harder?[source.invert()]:[])]){
   try{
    const result=reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(luminance)),hints);
    const type=ZXing.BarcodeFormat[result.getBarcodeFormat()];
    const format=Object.keys(formats).find(k=>formats[k].read===type);
    const text=result.getText();
    // UPC-A and zero-prefixed EAN-13 have identical bar patterns. Keep the
    // 13-digit representation by default; expose both to the user.
    if(type==="UPC_A"&&/^\d{12}$/.test(text))return {text:"0"+text,format:"ean13",label:"EAN-13",alternate:{text,format:"upca",label:"UPC-A"}};
    if(type==="EAN_13"&&/^0\d{12}$/.test(text))return {text,format:"ean13",label:"EAN-13",alternate:{text:text.slice(1),format:"upca",label:"UPC-A"}};
    return {text,format:format||null,label:format?formats[format].label:type.replace(/_/g," ")};
   }catch(error){
    if(![ZXing.ReaderException,ZXing.NotFoundException,ZXing.FormatException,ZXing.ChecksumException].some(c=>typeof c==="function"&&error instanceof c))throw error;
   }finally{reader.reset();}
  }
  return null;
 }
 return {formats,options,generate,decode};
})();
