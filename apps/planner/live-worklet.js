// Capture the same microphone stream as the voice-note recorder, at 16 kHz.
class NotesLivePCM extends AudioWorkletProcessor {
 /** Use half-second speech frames only for dictation; retain recording cadence. */
 constructor(options){
  super();this.buffer=new Int16Array(options?.processorOptions?.dictation?8000:32000);this.count=0;this.closed=false;this.ratio=sampleRate/16000;this.weight=0;this.sum=0;
  this.port.onmessage=e=>{if(e.data==="finish"&&!this.closed){this.closed=true;if(this.weight>=this.ratio/2)this.emit(this.sum/this.weight);this.flush();this.port.postMessage("finished");}};
 }
 flush(){
  if(!this.count)return;
  const data=this.buffer.slice(0,this.count).buffer;this.count=0;this.port.postMessage(data,[data]);
 }
 emit(x){
  this.buffer[this.count++]=Math.round(x*(x<0?32768:32767));
  if(this.count===this.buffer.length)this.flush();
 }
 process(inputs){
  if(this.closed)return false;
  const channels=inputs[0];if(!channels?.length)return true;
  for(let i=0;i<channels[0].length;i++){
   let x=0;for(const c of channels)x+=c[i];x=Math.max(-1,Math.min(1,x/channels.length));
   if(this.ratio===1){this.emit(x);continue;}
   // Browser fallback when a 16 kHz AudioContext is unavailable. Integrate
   // over output sample periods rather than dropping input samples.
   let remaining=1;
   while(remaining>1e-8){
    const take=Math.min(remaining,this.ratio-this.weight);
    this.sum+=x*take;this.weight+=take;remaining-=take;
    if(this.weight>=this.ratio-1e-8){this.emit(Math.max(-1,Math.min(1,this.sum/this.ratio)));this.weight=0;this.sum=0;}
   }
  }
  return true; // Output remains silent.
 }
}
registerProcessor("notes-live-pcm",NotesLivePCM);
