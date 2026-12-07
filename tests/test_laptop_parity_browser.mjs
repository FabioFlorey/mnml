import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {auditFixture} from "./browser-fixture.mjs";
const output=process.argv[2]||await fs.mkdtemp(path.join(os.tmpdir(),"mnml-laptop-parity-"));
const note={id:"10000000-0000-4000-8000-000000000001",title:"Research",revision:1,blocks_editable:true,assets:[],blocks:[
 {type:"h1",runs:[{text:"Heading",marks:[]}]},
 {type:"text",runs:[{text:"Bold writing",marks:["bold"]}]},
 {type:"columns",columns:[[{text:"Left",marks:[]}],[{text:"Right",marks:[]}]]},
 {type:"table",rows:[["One","Two"],["Three","Four"]]},
 {type:"task",text:"Checklist",checked:false}
]};
const now=Math.floor(Date.now()/1000);
const active={id:"10000000-0000-4000-8000-000000000002",note_id:note.id,owner_revision:1,title:"Future fixture",due:now+3600,next_due:now+3600,enabled:true,repeat:"once",minutes:60};
const completed={...active,id:"10000000-0000-4000-8000-000000000003",title:"Completed fixture",next_due:null,last_sent:now-3600};
const f=await auditFixture(`
if(location.pathname==="/laptop-fixture/"){
 const note=${JSON.stringify(note)},reminders=${JSON.stringify([active,completed])};
 window.fixtureNote=note;window.fixtureCalls=[];let connected=false;
 const actual=fetch.bind(window);
 window.fetch=async (url,options)=>{
  if(typeof url!=="string"||!["/resume","/poll","/disconnect"].includes(url)&&!url.startsWith("/api/"))return actual(url,options);
  const d=JSON.parse(options?.body||"{}");fixtureCalls.push([url,d]);
  let value={},status=200;
  if(url==="/resume")value={state:"pending",code:"07"};
  else if(url==="/poll"){connected=true;value={approved:true};}
  else if(!connected)status=401;
  else if(url==="/api/status")value={remaining:3600};
  else if(url==="/api/notes")value={notes:[{id:note.id,title:note.title,revision:note.revision,preview:"Heading",folder:"note-folder"}]};
  else if(url==="/api/folders")value={folders:[{id:d.kind+"-folder",name:d.kind==="note"?"Notes only":"Reminders only"}]};
  else if(url==="/api/note")value={record:note};
  else if(url==="/api/note_update"){Object.assign(note,d);note.revision++;value={id:note.id};}
  else if(url==="/api/reminders")value={reminders,timezone:"CET"};
  else if(url==="/api/reminder_update"){Object.assign(reminders.find(r=>r.id===d.id),d);value={id:d.id};}
  else if(url==="/disconnect"){connected=false;value={ok:true};}
  else status=404;
  return new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}});
 };
}
`,output);
const {ev,go,until,send}=f;
const click=s=>ev("document.querySelector("+JSON.stringify(s)+").click()");
try{
 await send("Emulation.setDeviceMetricsOverride",{width:1400,height:950,deviceScaleFactor:1,mobile:false});
 await go("/laptop-fixture/");
 await until("!document.querySelector('#workspace').hidden","Resume pending pairing");
 assert.equal(await ev("fixtureCalls.some(x=>x[0]==='/claim')"),false);
 await until("!!document.querySelector('#records button')","Notes list");
 await click("#folders");await until("!!document.querySelector('.app-choice-dialog[open]')","Typed note folders");
 assert.equal(await ev("document.querySelector('.app-choice-dialog[open]').textContent.includes('Reminders only')"),false);
 await ev("[...document.querySelectorAll('.app-choice-row')].find(x=>x.textContent.trim()==='Notes only').click()");
 await until("!document.querySelector('.app-choice-dialog')&&document.querySelector('#folders').getAttribute('aria-pressed')==='true'&&!!document.querySelector('#records button')","Notes folder selection");
 await click("#records button");
 await until("!!document.querySelector('#blocks [data-type=columns]')&&!!document.querySelector('#blocks [data-type=table]')","Actual note columns and table");
 assert.ok(await ev("!!document.querySelector('#blocks [data-type=table]')"));
 assert.ok(await ev("!!document.querySelector('#blocks [data-type=h1]')"));
 assert.deepEqual(await ev("[...document.querySelectorAll('#desktop-note [data-component=editor-header] > button')].map(b=>b.id)"),["back","save-note","page-actions","editor-settings"]);
 assert.equal(await ev("document.querySelector('#view-settings').hidden"),true);
 await ev("NoteBlocks.focus();document.querySelector('#editor-settings').click()");
 await until("ViewSettings.isOpen","Paired note settings");
 assert.equal(await ev("document.querySelectorAll('#view-settings-screen input[role=switch]').length"),1,"Only admitted local focus setting");
 assert.equal(await ev("!!document.querySelector('#view-settings-screen #planner-laptop-privacy')"),false);
 await click('#view-settings-back');
 await until("!ViewSettings.isOpen","Close paired settings");
 assert.equal(await ev("document.querySelectorAll('#blocks .desktop-block-actions').length"),5);
 assert.equal(await ev("document.querySelectorAll('#blocks .desktop-block-actions [draggable=true]').length"),5);
 await ev(`(()=>{const rows=[...document.querySelectorAll('#blocks .note-block')],dt=new DataTransfer(),grip=rows[0].querySelector('[draggable=true]');grip.dispatchEvent(new DragEvent("dragstart",{bubbles:true,dataTransfer:dt}));const r=rows[1].getBoundingClientRect();rows[1].dispatchEvent(new DragEvent("drop",{bubbles:true,dataTransfer:dt,clientY:r.bottom}));grip.dispatchEvent(new DragEvent("dragend",{bubbles:true,dataTransfer:dt}));})()`);
 assert.equal(await ev("NoteBlocks.blocks()[0].type"),"text","Desktop drag reordered blocks");
 await ev("NoteBlocks.focus();document.querySelector('#desktop-note #selection-tools [aria-label=Undo]').click()");
 assert.equal(await ev("NoteBlocks.blocks()[0].type"),"h1","Undo drag");
 await ev("(()=>{const n=document.querySelector('#blocks [data-type=text] [contenteditable]');n.focus();const r=document.createRange();r.selectNodeContents(n);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);document.execCommand('insertText',false,' edited');})()");
 assert.match(await ev("NoteBlocks.blocks()[1].runs.map(r=>r.text).join('')"),/edited/);
 await click('#desktop-note button[aria-label="Save note"]');
 await until("fixtureCalls.some(x=>x[0]==='/api/note_update')","Structured save");
 assert.equal(await ev("fixtureNote.blocks.some(b=>b.type==='columns')"),true);
 assert.equal(await ev("fixtureNote.blocks.some(b=>b.type==='table')"),true);
 await until("!document.querySelector('#desktop-note')","Return to list");
 await click("#records button");await until("!!document.querySelector('#blocks [data-type=columns]')","Reopen saved note");
 const screen=await send("Page.captureScreenshot",{format:"png"});await fs.writeFile(output+"/desktop-note.png",Buffer.from(screen.data,"base64"));
 await click('#workspace nav [data-section=reminder]');
 await until("document.querySelector('#records').textContent.includes('Future fixture')","Active reminders");
 assert.equal(await ev("document.querySelector('#records').textContent.includes('Completed fixture')"),false);
 await click("#folders");await until("!!document.querySelector('.app-choice-dialog[open]')","Typed reminder folders");
 assert.equal(await ev("document.querySelector('.app-choice-dialog[open]').textContent.includes('Notes only')"),false);
 await ev("[...document.querySelectorAll('.app-choice-row')].find(x=>x.textContent.trim()==='All folders').click()");
 await until("!document.querySelector('.app-choice-dialog')&&fixtureCalls.filter(x=>x[0]==='/api/reminders').length>=2&&document.querySelector('#records').textContent.includes('Future fixture')","Reminders folder scope");
 await click("#filter");await until("!!document.querySelector('.app-choice-dialog[open]')","Reminder filter");
 await ev("[...document.querySelectorAll('.app-choice-row')].find(x=>x.textContent.trim()==='All').click()");
 await until("!document.querySelector('.app-choice-dialog')","Filter closed");
 await f.sleep(150);
 assert.equal(await ev("document.querySelector('#records').textContent.includes('Completed fixture')"),false,"Completed one-shots not retained in history");
 await ev("[...document.querySelectorAll('#records .desktop-record>button')].find(x=>x.textContent.includes('Future fixture')).click()");
 await until("!!document.querySelector('.reminder-page')","Shared reminder form");
 assert.ok(await ev("!!document.querySelector('#reminder-repeat')&&!!document.querySelector('#reminder-enabled')&&!!document.querySelector('.reminder-clock-button')"));
 await ev("const w=document.querySelector('select[aria-label=When]');w.value='delay';w.dispatchEvent(new Event('change'));document.querySelector('#reminder-delay').value='5';document.querySelector('#reminder-repeat').value='daily';document.querySelector('#reminder-repeat').dispatchEvent(new Event('change'))");
 await click('.reminder-page button[aria-label="Save reminder"]');
 await until("fixtureCalls.some(x=>x[0]==='/api/reminder_update'&&x[1].repeat==='daily')","Recurrence saved");
 assert.ok(await ev("Math.abs(fixtureCalls.find(x=>x[0]==='/api/reminder_update')[1].due-Math.floor(Date.now()/1000)-300)<=3"),"Relative time computed at Save");
 await until("!document.querySelector('.reminder-page')","Reminder list restored");
 await click("#disconnect");await until("document.querySelector('#workspace').hidden","Disconnect");
 assert.equal(await ev("document.querySelector('#editor').textContent"),"");
 assert.equal(await ev("localStorage.length"),0);
 assert.deepEqual(f.errors,[]);
 console.log("PASS: pending pairing resume, shared note editor, rich save/reopen, active and history reminder filters, shared recurrence editor, session cleanup");
}finally{await f.close();}
