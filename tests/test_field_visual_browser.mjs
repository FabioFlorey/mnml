// Run on a machine with Chromium, Node.js and Python: node tests/test_appearance_browser.mjs
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import {auditFixture} from "./browser-fixture.mjs";
const fixture=await auditFixture(`
 window.calls=[];window.PeaNative={meshAllowed:()=>true,meshPrepare:token=>calls.push({kind:"prepare",token}),meshStart:()=>{},meshStop:()=>{},meshCreateGroup:()=>{},meshNfc:()=>{},meshTrustTap:()=>{},meshVisibleRoom:()=>{},meshPrivacy:()=>{},meshNotificationsAllowed:()=>false,meshCapture:()=>{},remindersAllowed:()=>true,requestReminderPermission:()=>{},nfcAvailable:()=>true,readNfc:()=>{},stopNfc:()=>{},monitorToolAllowed:()=>true,monitorActivityAllowed:()=>true,pointsAllowed:()=>true,opticalAllowed:()=>true,acousticAllowed:()=>true,setMonitorSensors:(enabled,token)=>calls.push({kind:"raw",enabled,token}),setMonitorTool:(kind,token)=>calls.push({kind,token}),setPointSession:(kind,token)=>calls.push({kind,token}),setOpticalSession:(kind,token)=>calls.push({kind,token}),setAcousticSession:(kind,token)=>calls.push({kind,token}),setDiceShake:()=>{},setDiceTilt:(enabled,token,absolute)=>calls.push({kind:"diceTilt",enabled,token,absolute}),setTetrisTilt:(enabled,token)=>calls.push({kind:"tetrisTilt",enabled,token}),tetrisTiltAvailable:()=>true,setHeartSession:(duration,token)=>calls.push({kind:"heart",duration,token}),setRssShake:()=>{},setTheme:()=>{}};
 `);
const {send,ev,until,go,origin,output,sleep,errors,outside}=fixture;
try{

 const rows=[];
 const sample=(type,values,extra={})=>({type:"android.sensor."+type,name:type,state:"Reading",ageMs:0,accuracy:3,values,samples:1,sampleMs:performance.now(),...extra});
 const sensor=async(list,rotation=0)=>ev("peaMonitorToolSensors(toolToken,"+JSON.stringify(list)+","+rotation+")");
 const privateData=async(data)=>ev("peaMonitorTool(toolToken,"+JSON.stringify(data)+")");
 const q=(axis,deg)=>[...axis.map(v=>v*Math.sin(deg*Math.PI/360)),Math.cos(deg*Math.PI/360)];
 const take=async(label,full=true)=>{
  for(const [theme,width,height] of [["dark",360,740],["light",320,640],["monochrome",740,360]]){
   await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});await ev("PeaAppearance.select("+JSON.stringify(theme)+");document.fonts.ready.then(()=>true)");await sleep(80);
   const detail=await ev(`(()=>{const shown=n=>n.getClientRects().length&&!n.closest("[hidden]");const stages=[...document.querySelectorAll("svg[role=img],canvas")].filter(shown).map(n=>({id:n.id||n.getAttribute("class")||n.getAttribute("aria-label"),label:n.getAttribute("aria-label"),width:Math.round(n.getBoundingClientRect().width),height:Math.round(n.getBoundingClientRect().height),geometry:n instanceof SVGElement?[...n.querySelectorAll("path,line,circle,ellipse,rect,polygon,polyline")].map(e=>({type:e.tagName,cls:e.getAttribute("class"),fill:getComputedStyle(e).fill,stroke:getComputedStyle(e).stroke,dash:getComputedStyle(e).strokeDasharray})):[],visible:n instanceof SVGElement?[...n.children].filter(e=>e.getAttribute("visibility")!=="hidden").length:null}));const text=[...document.querySelectorAll("#instrument-headline,#instrument-status,#heart-headline,#heart-status,.measurement-result,.point-result,.point-instruction,#dice-total,#projection-label,#dipole-status")].filter(shown).map(n=>n.textContent);return {stages,text,overflow:document.documentElement.scrollWidth>innerWidth+1,visibleTabs:[...document.querySelectorAll(".toolkit-modes,.magnetic-modes,.point-navigation")].filter(shown).map(n=>({text:n.textContent,top:Math.round(n.getBoundingClientRect().top)}))};})()`);
   rows.push({label,theme,width,height,...detail});
   if(full&&theme==="dark"){const shot=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await fs.writeFile(output+"/"+label.replace(/[^a-z0-9_-]+/gi,"-")+".png",Buffer.from(shot.data,"base64"));}
  }
  console.log("REVIEWED "+label);
 };
 const open=async(id,mode=null)=>{await go("/tools/");await ev("chooseTool("+JSON.stringify(id)+","+JSON.stringify(mode)+")");await sleep(80);};
 const base=[sample("gravity",[0,0,9.81]),sample("magnetic_field",[0,40,-20])];
 await open("magnetic","field");await take("Waiting");
 await sensor([sample("magnetic_field",[0,25,-40])]);await take("Phone relative");
 for(const [label,pose] of [["Flat",[0,0,0,1]],["Yaw 90",q([0,0,1],90)],["Standing",q([1,0,0],90)],["Face down",q([1,0,0],180)],["Oblique",q([.70710678,.70710678,0],55)]]){
 const v=await ev("InstrumentGeometry.rotate("+JSON.stringify(pose.map((v,i)=>i===3?v:-v))+",[0,25,-40])");
 await sensor([sample("magnetic_field",v),sample("rotation_vector",pose),sample("game_rotation_vector",pose)]);await take(label);
 }
 for(const [label,v] of [["Front vector",[20,-50,20]],["Behind vector",[-20,50,-20]],["Axial front",[0,0,50]],["Axial behind",[0,0,-50]]]){
  await sensor([sample("magnetic_field",v),sample("rotation_vector",[0,0,0,1]),sample("game_rotation_vector",[0,0,0,1])]);await take(label);
 }
 await sensor([sample("magnetic_field",[0,0,0]),sample("rotation_vector",[0,0,0,1]),sample("game_rotation_vector",[0,0,0,1])]);await take("Zero");
 await fs.writeFile(output+"/report.json",JSON.stringify(rows,null,2));
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.ok(rows.every(r=>!r.overflow));
}finally{await fixture.close();}
