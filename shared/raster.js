"use strict";
/** Inspect at most 2 MiB of a raster header before decoding.
 * @param {Blob} file Local image bytes.
 * @param {number} maxSide Optional per-axis limit for editor surfaces.
 * @returns {Promise<{width:number,height:number}|null>} Dimensions, or null for unknown headers.
 * @throws {Error} For invalid or oversized dimensions in a recognized image.
 */
async function rasterDimensions(file,maxSide=Infinity){
  const u=new Uint8Array(await file.slice(0,2*1024*1024).arrayBuffer()),v=new DataView(u.buffer);
  /** Match an in-bounds ASCII chunk signature. */
  const ascii=(i,t)=>i+t.length<=u.length&&[...t].every(/** Check each signature byte at its relative offset. */ (c,j)=>u[i+j]===c.charCodeAt(0));
  /** Reject invalid surfaces before allocating any pixel buffers. */
  const result=(w,h)=>{if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>64000000)throw Error("Image exceeds 64 megapixels.");if(w>maxSide||h>maxSide)throw Error("Image exceeds the supported dimensions.");return {width:w,height:h};};
  if(u.length>=24&&u[0]===137&&ascii(1,"PNG")&&u[4]===13&&u[5]===10&&u[6]===26&&u[7]===10&&v.getUint32(8)===13&&ascii(12,"IHDR"))return result(v.getUint32(16),v.getUint32(20));
  if(u.length>=10&&(ascii(0,"GIF87a")||ascii(0,"GIF89a")))return result(v.getUint16(6,true),v.getUint16(8,true));
  if(u.length>=26&&ascii(0,"BM")){
   const dib=v.getUint32(14,true);
   if(dib===12)return result(v.getUint16(18,true),v.getUint16(20,true));
   if(dib>=40)return result(v.getInt32(18,true),Math.abs(v.getInt32(22,true)));
  }
  if(u.length>=30&&ascii(0,"RIFF")&&ascii(8,"WEBP")){
   /** Decode the WebP extended header’s 24-bit little-endian dimensions. */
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
  return null;
 }
