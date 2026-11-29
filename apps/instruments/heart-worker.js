"use strict";
importScripts("/instruments/heart-engine.js");
self.onmessage=e=>{
 const recording=e.data;let result;
 try{result=HeartEngine.analyze(recording);}catch{result={reason:"Heart analysis failed"};}
 const raw=recording.keepRaw?{accelerometer:recording.accelerometer,gyroscope:recording.gyroscope}:null;
 self.postMessage({result,raw},raw?[raw.accelerometer.buffer,raw.gyroscope.buffer]:[]);
};
