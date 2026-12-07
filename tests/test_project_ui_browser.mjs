
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {auditFixture} from "./browser-fixture.mjs";
const output=process.argv[2]||await fs.mkdtemp(path.join(os.tmpdir(),"mnml-project-ui-"));
const A="10000000-0000-4000-8000-000000000001",B="10000000-0000-4000-8000-000000000002",P="10000000-0000-4000-8000-000000000003";
const task=(id,title)=>({id,kind:"task",title,revision:0,view:"board",reminders:[],states:["todo","progress","done"],schedule_mode:"items",items:[{id:id.slice(0,-1)+"9",title:"Work",status:"todo",body:"Details stay collapsed",duration:[1,2,3],start:"2026-12-06",deadline:"2026-12-08"}]});
const tasks=[task(A,"Prepare"),task(B,"Review")];
const model={type:"choice",options:[{probability:.5,node:{type:"task",id:A}},{probability:.5,node:{type:"repeat",max_visits:3,repeat_probability:.25,on_limit:"failure",node:{type:"task",id:B}}}]};
const project={id:P,revision:0,kind:"project",title:"Release",members:[A,B],edges:[],mode:"gert",gert_model:model,gert_seed:42,gert_trials:1000};
const sample={status:"ready",counts:{success:900,failure:100,truncated:0},completion_rate:.9,evaluated_trials:1000,trials:1000,seed:42,mean:2,median:2,p90:3,criticality:{[A]:.4,[B]:.6},example:{path:[[A,1]]}};
const f=await auditFixture(`
if(location.pathname==="/laptop-fixture/"){
 const records=${JSON.stringify([project,...tasks])};
 for(const r of records)r.revision=1;window.testRecords=records;window.testCalls=[];let connected=false;
 const actual=fetch.bind(window);
 window.fetch=async (url,options)=>{
  if(typeof url!=="string"||!["/resume","/claim","/poll","/disconnect"].includes(url)&&!url.startsWith("/api/"))return actual(url,options);
  const d=JSON.parse(options?.body||"{}");window.testCalls.push([url,d]);
  let value={},status=200;
  if(url==="/resume")value={state:"waiting"};
  else if(url==="/claim")value={code:"07"};
  else if(url==="/poll"){connected=true;value={approved:true};}
  else if(url==="/api/status"){if(connected)value={remaining:3600};else status=401;}
  else if(!connected)status=401;
  else if(url==="/api/notes")value={notes:[]};
  else if(url==="/api/list")value={records};
  else if(url==="/api/get"){const record=records.find(r=>r.id===d.id);value={record,...(record.kind==="project"?{tasks:records.slice(1),forecast:${JSON.stringify(sample)}}:{})};}
  else if(url==="/api/record_update"){const record=records.find(r=>r.id===d.id);Object.assign(record,d);record.revision++;value={id:record.id};}
  else if(url==="/disconnect"){connected=false;value={ok:true};}
  else status=404;
  return new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}});
 };
}
`,output);
const {ev,go,until,send,sleep}=f;
const click=s=>ev("document.querySelector("+JSON.stringify(s)+").click()");
const api=(name,data)=>ev("AppUI.request('Planner',"+JSON.stringify("planner_"+name)+","+JSON.stringify(data)+")");
const snapshot=async n=>{const x=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await fs.writeFile(output+"/"+n+".png",Buffer.from(x.data,"base64"));};
try{
 await go("/planner/");
 for(const t of tasks)await api("save",t);
 await api("save",project);
 await go("/planner/projects/?id="+P);
 await until("!!document.querySelector('.project-forecast')","Phone forecast");
 assert.equal(await ev("document.querySelector('.project-forecast-details').open"),false);
 assert.equal(await ev("document.querySelector('.project-edit-section').open"),false);
 await click('summary[aria-label="Project actions"]');await click('[data-action="GERT model"]');
 await until("!!document.querySelector('.project-model')","Visual GERT editor");
 assert.equal(await ev("document.querySelectorAll('.project-model textarea,.project-model pre').length"),0);
 assert.equal(await ev("document.querySelector('.project-model').textContent.includes("+JSON.stringify(A)+")"),false);
 assert.equal(await ev("document.querySelector('.project-model-advanced').open"),false);
 assert.match(await ev("document.querySelector('.project-model').textContent"),/Prepare.*Review/s);
 assert.ok(await ev("[...document.querySelectorAll('.project-model .app-field')].filter(n=>n.getBoundingClientRect().height>0).every(n=>n.getBoundingClientRect().height<=52)"),"Model values stay on one row");
 await snapshot("phone-model");
 await click('.planner-dialog[open] button[aria-label="Save"]');
 await until("!document.querySelector('.planner-dialog[open]')","Unchanged model saved");
 assert.deepEqual((await api("get",{id:P})).record.gert_model,model);
 await click('summary[aria-label="Project actions"]');await click('[data-action="GERT model"]');
 await until("!!document.querySelector('.project-model')","Reopen model");
 await ev(`(()=>{const n=[...document.querySelectorAll('.project-model input[aria-label="Probability (%)"]')];n.forEach((v,i)=>{v.value=i===0?"60":"40";v.dispatchEvent(new Event("input",{bubbles:true}));})})()`);
 await click('.planner-dialog[open] button[aria-label="Save"]');
 await until("!document.querySelector('.planner-dialog[open]')","Probability saved");
 assert.deepEqual((await api("get",{id:P})).record.gert_model.options.map(x=>x.probability),[.6,.4]);
 // Real creation: use the named editor to wrap a task in a repeat operation.
 await click('summary[aria-label="Project actions"]');await click('[data-action="GERT model"]');
 await until("!!document.querySelector('.project-model')","Reopen to wrap operation");
 await click('.project-model button[aria-label="Change operation"]');
 await until("!!document.querySelector('.app-choice-dialog[open]')","Named operation picker");
 await ev("[...document.querySelectorAll('.app-choice-row')].find(x=>x.textContent==='Repeat work').click()");
 await until("document.querySelectorAll('.project-model input[aria-label=\"Maximum visits\"]').length===2","Repeat operation wraps original task");
 await click('.planner-dialog[open] button[aria-label="Save"]');
 await until("!document.querySelector('.planner-dialog[open]')","Repeat saved");
 const stored=(await api("get",{id:P})).record.gert_model;
 assert.equal(stored.options[0].node.type,"repeat");assert.equal(stored.options[0].node.node.id,A);
 for(const width of [320,393,900]){
  await send("Emulation.setDeviceMetricsOverride",{width,height:873,deviceScaleFactor:1,mobile:width<600});
  await sleep(100);
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);
 }
 await send("Emulation.setDeviceMetricsOverride",{width:1100,height:850,deviceScaleFactor:1,mobile:false});
 await go("/laptop-fixture/");
 await until("!document.querySelector('#claim button').disabled","Pairing ready");
 await click("#claim button");
 await until("document.querySelector('#pairing-code').textContent==='07'","Leading zero code");
 await until("!document.querySelector('#workspace').hidden","Synthetic desktop authorized");
 assert.ok(await ev("[...document.querySelectorAll('#workspace nav button')].every(b=>b.querySelector('svg')&&!b.textContent.trim())"));
 await click('#workspace nav [data-section=project]');
 await until("document.querySelector('#records button')?.textContent==='Release'","Project list");
 await click("#records button");
 await until("!!document.querySelector('#editor .project-forecast')","Shared desktop project");
 assert.equal(await ev("document.querySelector('#editor .project-forecast dt').textContent"),"Completion rate");
 await snapshot("desktop-project");
 await click('summary[aria-label="Project actions"]');await click('[data-action="Calculation method"]');
 await until("!!document.querySelector('.app-choice-dialog[open]')","Calculation method picker");
 assert.deepEqual(await ev("[...document.querySelectorAll('.app-choice-row')].map(b=>b.textContent.trim())"),["PERT","GERT"]);
 await ev("peaBack()");await until("!document.querySelector('.app-choice-dialog[open]')","Picker closed");
 await click('summary[aria-label="Project actions"]');await click('[data-action="GERT model"]');
 await until("!!document.querySelector('.project-model')","Shared desktop model");
 assert.equal(await ev("document.querySelectorAll('.project-model textarea,.project-model pre').length"),0);
 assert.equal(await ev("document.querySelector('.project-model').textContent.includes("+JSON.stringify(A)+")"),false);
 assert.equal(await ev("document.querySelector('.project-model-advanced').open"),false);
 await snapshot("desktop-model");
 await click('.planner-dialog[open] button[aria-label="Save"]');
 await until("!document.querySelector('.planner-dialog[open]')","Desktop model saved");
 assert.equal(await ev("testCalls.some(x=>x[0]==='/api/record_update')"),false,"Unchanged model not resubmitted");
 await click('#workspace nav [data-section=task]');
 await until("document.querySelectorAll('#records button').length===2","Task list");
 await click("#records button");
 await until("!!document.querySelector('#editor .planner-board')","Actual shared board");
 assert.ok(await ev("document.querySelector('#editor .planner-item').getBoundingClientRect().height<=52"));
 await snapshot("desktop-task");
 await click('#editor .planner-item-title');
 await until("!!document.querySelector('.planner-dialog[open] textarea')","Shared item editor");
 await ev("peaBack()");await until("!document.querySelector('.planner-dialog[open]')","Item editor closed");
 await click("#disconnect");
 await until("document.querySelector('#workspace').hidden","Disconnect");
 assert.equal(await ev("document.querySelector('#editor').textContent"),"");
 assert.equal(await ev("localStorage.length"),0);
 assert.deepEqual(f.errors,[]);
 console.log("PASS: named model edit/roundtrip, repeat wrapping, responsive phone, shared laptop model/forecast/timeline, compact items, ephemeral browser state");
}finally{await f.close();}
