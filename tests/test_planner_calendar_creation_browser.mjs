
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {auditFixture} from "./browser-fixture.mjs";
const output=await fs.mkdtemp(path.join(os.tmpdir(),"mnml-day-actions-"));
const f=await auditFixture("",output),{ev,go,until,send,sleep}=f;
const click=s=>ev("document.querySelector("+JSON.stringify(s)+").click()");
const pick=async label=>{await until("!!document.querySelector('.app-choice-dialog[open]')","Day actions");await ev("[...document.querySelectorAll('.app-choice-dialog[open] .app-choice-row')].find(b=>b.textContent.trim()==="+JSON.stringify(label)+").click()");};
try{
 await go("/planner/calendar/");
 await until("!!document.querySelector('.planner-calendar-grid button[data-day]')","Month");
 const day=await ev("document.querySelector('.planner-calendar-grid button[data-day]:last-child')?.dataset.day||[...document.querySelectorAll('.planner-calendar-grid button[data-day]')].at(-1).dataset.day");
 const press=async()=>{
  const rect=await ev("document.querySelector('.planner-calendar-grid [data-day="+JSON.stringify(day)+"]').getBoundingClientRect().toJSON()");
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;

  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
  await sleep(650);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 };
 await press();await pick("Reminder");
 await until("!!document.querySelector('.reminder-page')","Reminder full page");
 assert.equal(await ev("document.querySelector('#reminder-due-date').value"),day);
 await ev("document.querySelector('.reminder-page input[type=text]').value='Calendar fixture'");
 await click('.reminder-page [aria-label="Save reminder"]');
 await until("location.pathname==='/planner/calendar/'&&!!document.querySelector('.planner-calendar-grid')","Saved to calendar");
 const reminder=await ev("AppUI.request('Planner','reminders',{}).then(d=>d.reminders.find(r=>r.title==='Calendar fixture'))");
 assert.equal(await ev("PlannerFields.dateString(new Date("+reminder.due+"*1000))"),day);
 await press();await pick("Task");
 await until("!!document.querySelector('.planner-item-entry input')","Task draft");
 await ev("document.querySelector('.planner-item-entry input').value='Dated task item';document.querySelector('.planner-item-entry').requestSubmit()");
 await until("!!document.querySelector('.planner-item')","Item added");
 await ev("document.querySelector('.planner-title-form').requestSubmit()");
 await until("!!new URLSearchParams(location.search).get('id')&&typeof AppUI!=='undefined'&&document.readyState==='complete'&&!!document.querySelector('.planner-item')","Task saved and rendered");
 const task=await ev("AppUI.request('Planner','planner_get',{id:new URLSearchParams(location.search).get('id')})");
 assert.equal(task.record.items[0].start,day);
 assert.equal(task.record.items[0].deadline,day);
 const calendar=await ev("AppUI.request('Planner','planner_calendar',{start:"+JSON.stringify(day)+",end:"+JSON.stringify(day)+"})");
 assert.ok(calendar.entries.some(x=>x.kind==="task"&&x.id===task.record.id));
 assert.ok(calendar.entries.some(x=>x.kind==="reminder"&&x.reminder_id===reminder.id));
 assert.deepEqual(f.errors,[]);
 console.log("PASS: real calendar touch hold, date-prefilled reminder, date-prefilled task item, both visible in calendar");
}finally{await f.close();await fs.rm(output,{recursive:true,force:true});}
