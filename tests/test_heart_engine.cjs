const assert=require("node:assert/strict"),H=require("../apps/instruments/heart-engine.js");
function recording(bpm=72,{gyro=true,acc=true,gap=false,motion=false,noise=.0006,alternate=false,second=.35,fs=200,silent=false,continuous=false,gyroBpm=bpm}={}){
 const r={duration:30,accelerometer:[],gyroscope:[],accResolution:1e-5,gyroResolution:1e-6};
 for(let i=0;i<33*fs;i++){
  const t=i/fs+.0001*Math.sin(i*1.17);if(gap&&t>15&&t<16)continue;
  const wave=(delay,rate)=>{const beat=60/rate,u=(t-delay+beat*10)%beat,k=d=>d>=0&&d<.23?Math.exp(-d/.045)*Math.sin(2*Math.PI*18*d):0;
   return silent?0:continuous?Math.sin(2*Math.PI*18*t):(k(u)+second*k(u-beat*.42))*(alternate&&Math.floor((t-delay)/beat)%2===0?.45:1)*(1+.12*Math.sin(2*Math.PI*.23*t));};
  const n=noise*Math.sin(i*2.345),m=motion&&t>14&&t<14.5?1.8*Math.sin(2*Math.PI*3*t):0;
  r.accelerometer.push([Math.round(t*1e9),n+m,.02*Math.sin(t*1.4),9.80665+(acc?.10*wave(0,bpm):0)+n+.025*Math.sin(t*1.4),3,false]);
  if(gyro)r.gyroscope.push([Math.round(t*1e9),n*.1,.018*wave(.04,gyroBpm)+n*.1+m*.2,0,3,false]);
 }
 return r;
}
for(const [bpm,options] of [[60,{}],[72,{}],[120,{}],[180,{}],[30,{}],[72,{gap:true,motion:true}],[72,{gyro:false}],[72,{acc:false}],[72,{fs:80}]]){
 const out=H.analyze(recording(bpm,options));
 console.log(bpm,options,out.reason||{bpm:out.bpm,usable:out.usable,reference:out.reference,quality:out.quality,agreement:out.agreement});
 assert.ok(Number.isFinite(out.bpm)&&Math.abs(out.bpm-bpm)<1.5,JSON.stringify({bpm,options,reason:out.reason,estimate:out.bpm}));
 assert.ok(out.usable>=15&&out.beats.every(b=>b.time>=3&&b.time<=33));
 if(options.gap){assert.ok(out.beats.every(b=>b.time<=15||b.time>=16));assert.ok(out.intervals.every(v=>v.end<=15||v.start>=16));}
 assert.equal(out.intervals.filter(v=>v.status==="accepted").length,out.intervalCount);
}
for(const options of [{silent:true},{continuous:true},{fs:40},{gyroBpm:99},{second:1}]){
 const out=H.analyze(recording(72,options));assert.ok(out.reason,JSON.stringify({options,bpm:out.bpm}));
}
const alternating=H.analyze(recording(72,{alternate:true}));
assert.ok(alternating.reason||Math.abs(alternating.bpm-72)<1.5,"Do not report half-rate on alternating complexes");
console.log("Alternating amplitude:",alternating.reason||alternating.bpm);
// SciPy 1.17.0 butter(2, [low, high], btype="bandpass", fs=fs,
// output="sos"), evaluated with sosfreqz. Compare transfer magnitudes,
// independent of pole/zero pairing between cascades.
for(const [fs,lo,hi,expected] of [
 [80,7,30,[.0152053996934,.400706990776,.707106781187,.999633722201,.707106781187,.186635763274]],
 [80,10,32,[.0067547302394,.18091789648,.707106781187,.977327104574,.707106781187,.102482207732]],
 [100,7,30,[.0139556420838,.385315447492,.707106781187,.999977630138,.707106781187,.377413837379]],
 [100,10,40,[.00749841576189,.196116135138,.707106781187,.963303298903,.707106781187,.196116135138]],
 [200,7,30,[.0125324107724,.366382422402,.707106781187,.999999978134,.707106781187,.506136251676]],
 [200,10,40,[.00604170179494,.166313273563,.707106781187,.984643335811,.707106781187,.529280249381]]
]){
 const sections=H.sos(fs,lo,hi);
 for(const [i,f] of [1,5,lo,15,hi,Math.min(fs*.48,hi+5)].entries()){
  const w=2*Math.PI*f/fs;
  const mag=sections.reduce((s,[b0,b1,b2,a1,a2])=>s*Math.hypot(b0+b1*Math.cos(w)+b2*Math.cos(2*w),b1*Math.sin(w)+b2*Math.sin(2*w))/Math.hypot(1+a1*Math.cos(w)+a2*Math.cos(2*w),a1*Math.sin(w)+a2*Math.sin(2*w)),1);
  assert.ok(Math.abs(mag-expected[i])<1e-8,"Butterworth response "+fs+" "+lo+" "+f+" "+mag);
 }
 const input=Float64Array.from({length:fs*10},(_,i)=>Math.sin(2*Math.PI*15*i/fs));
 const y=H.zeroPhase(input,fs,lo,hi);
 let ip=0,iq=0;for(let i=fs*2;i<fs*8;i++){ip+=y[i]*input[i];iq+=y[i]*Math.cos(2*Math.PI*15*i/fs);}
 assert.ok(Math.abs(ip/(3*fs)-expected[3]**2)<1e-5&&Math.abs(iq/(3*fs))<1e-5,"Forward-backward response and zero phase");
}
const s=H.stats([[0,1,2,3,3,false],[0,1,2,3,3,false],[5000000,1,2,3,3,false],[10000000,1,2,3,3,false]]);
assert.equal(s.anomalies,1);assert.equal(s.hz,200);
const t=H.ncc([0,1,2,3,0],[-Math.SQRT1_2,0,Math.SQRT1_2]);assert.ok(Math.abs(t[1]-1)<1e-9);
console.log("PASS: known cardiac rates, alternate amplitudes, sensor fallback, gaps, motion, low bandwidth, silence, periodic vibration, disagreement and timestamps");
module.exports={recording};
