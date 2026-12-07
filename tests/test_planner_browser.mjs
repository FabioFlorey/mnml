import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import {auditFixture} from "./browser-fixture.mjs";
const output=await fs.mkdtemp(path.join(os.tmpdir(),"mnml-planner-browser-"));
const f=await auditFixture("",output);
const {ev,until,go,send,origin}=f;
const click=selector=>ev("document.querySelector("+JSON.stringify(selector)+").click()");
const pick=async label=>{await until("!!document.querySelector('.app-choice-dialog[open]')","Choice open");await ev("[...document.querySelectorAll('.app-choice-dialog[open] .app-choice-row')].find(x=>x.textContent==="+JSON.stringify(label)+").click()");};
const fill=async value=>{await until("!!document.querySelector('.app-question[open] input')","Input dialog open");await ev("document.querySelector('.app-question[open] input').value="+JSON.stringify(value)+";document.querySelector('.app-question[open] form').requestSubmit()");};
const api=(name,data)=>ev("AppUI.request('Planner',"+JSON.stringify("planner_"+name)+","+JSON.stringify(data)+")");
try{
 await go("/planner/");
 assert.deepEqual(await ev("[...document.querySelectorAll('[data-planner-section]')].map(b=>b.getAttribute('aria-label'))"),["Notes","Reminders","Calendar","Tasks","Projects"]);
 const isNeutral=selector=>ev(`(()=>{const n=document.querySelector(${JSON.stringify(selector)}),sample=document.createElement("span");sample.style.color="var(--site-muted)";document.body.append(sample);const muted=getComputedStyle(sample).color;sample.remove();return !!n&&getComputedStyle(n).color===muted})()`);
 assert.equal(await isNeutral("#new-note"),true,"New uses ordinary muted icon color");
 await click("#new-note");
 await until("!!document.querySelector('.planner-new-grid')","Icon New menu");
 await click(".planner-new-grid [data-action=Task]");
 await until("location.pathname==='/planner/tasks/'&&!!document.querySelector('.planner-title-form input')","Checklist draft opens directly");
 assert.equal(await ev("!!document.querySelector('#planner-new')"),false,"No duplicate global New");
 await ev("document.querySelector('.planner-item-entry input').value='Bread';document.querySelector('.planner-item-entry').requestSubmit()");
 await until("!!document.querySelector('.planner-item input')","Item added before title");
 assert.equal((await api("list",{})).records.length,0,"Unsaved draft not persisted");
 assert.equal(await ev("document.querySelector('.planner-title-form input').value"),"","Title is optional");
 await ev("document.querySelector('.planner-title-form input').value='Groceries';document.querySelector('.planner-title-form').requestSubmit()");
 await until("!!new URLSearchParams(location.search).get('id')&&!!document.querySelector('.planner-item input')","Explicit save creates task");
 const id=await ev("new URLSearchParams(location.search).get('id')");
 await click(".planner-item input");await until("document.querySelector('.planner-progress').textContent.startsWith('1 / 1')","Checklist saves");
 assert.ok(await ev("document.querySelector('.planner-task-dense .planner-item').getBoundingClientRect().height<=48"),"Opened checklist one touch row");

 await until("!!document.querySelector('.planner-task-toolbar [data-choice=board]')","Shared selector");
 assert.equal(await ev("[...document.querySelectorAll('.planner-task-toolbar .app-segments button')].every(b=>b.querySelector('svg')&&b.textContent.trim()==='')"),true,"Checklist/Kanban choices are icons");
 assert.equal(await ev("(()=>{const s=getComputedStyle(document.querySelector('.planner-task-toolbar [aria-pressed=true]'));return parseFloat(s.borderBottomWidth)===0||s.borderBottomColor==='rgba(0, 0, 0, 0)'})()"),true,"No selected frame");
 await click(".planner-task-toolbar [data-choice=board]");
 await until("!!document.querySelector('.planner-board')","Kanban renderer");
 assert.equal((await api("get",{id})).record.items[0].status,"done");
 const r=(await api("get",{id})).record;
 await api("save",{...r,view:"checklist",states:["todo","done"],items:r.items.map(i=>({...i,start:"2026-12-06",deadline:"2026-12-07",duration:[2,2,2]})),schedule_mode:"items"});
 await go("/planner/");
 await click("#new-note");await until("!!document.querySelector('.planner-new-grid')","Global menu");
 await click(".planner-new-grid [data-action=Project]");
 await until("!!document.querySelector('.planner-gantt')","Project draft has Gantt before title");
 assert.equal(await ev("!!document.querySelector('#planner-new')"),false);
 await click('summary[aria-label="Project actions"]');await click('[data-action="Add member"]');await pick("Groceries");
 await until("document.querySelector('.planner-gantt').textContent.includes('Groceries')","Member before project title");
 assert.equal((await api("list",{})).records.filter(r=>r.kind==="project").length,0,"Project remains local until Save");
 await ev("document.querySelector('.planner-title-form input').value='Shopping project';document.querySelector('.planner-title-form').requestSubmit()");
 await until("!!new URLSearchParams(location.search).get('id')&&!!document.querySelector('.planner-bar')","Saved project");
 const pid=await ev("new URLSearchParams(location.search).get('id')");
 const project=(await api("get",{id:pid})).record;
 await api("save",{...project,mode:"pert"});
 await go("/planner/projects/?id="+pid);
 await until("!!document.querySelector('.planner-bar')","Real Gantt bar");
 // The compact project has one open destination, with a decorative glyph.
 await ev(`(()=>{const n=document.createElement("section");n.id="compact-project-fixture";
 document.querySelector("main").append(n);Planner.mount(n,${JSON.stringify(pid)},{kind:"project",compact:true});})()`);
 await until("!!document.querySelector('#compact-project-fixture .planner-compact-title')","Compact project");
 assert.equal(await ev("document.querySelectorAll('#compact-project-fixture .planner-compact-header a').length"),1);
 assert.equal(await ev("document.querySelector('#compact-project-fixture .planner-compact-title').textContent"),"Shopping project");
 await ev("document.querySelector('#compact-project-fixture').remove()");

 assert.equal(await ev("document.querySelector('.project-forecast dt').textContent"),"Baseline forecast");assert.equal(await ev("document.querySelector('.project-forecast dd').textContent"),"2 days");
 // An existing member remains selectable in another project.
 const second=await api("save",{id:await ev("crypto.randomUUID()"),kind:"project",title:"Shared groceries project",revision:0,mode:"gantt",members:[]});
 await go("/planner/projects/?id="+second.id);
 await until("!!document.querySelector('.planner-gantt')","Second project");
 await click('summary[aria-label="Project actions"]');await click('[data-action="Add member"]');await pick("Groceries");
 await until("document.querySelector('.planner-gantt-list').textContent.includes('Groceries')","Shared member added through UI");
 assert.deepEqual((await api("get",{id:second.id})).record.members,[id]);
 assert.deepEqual((await api("get",{id:pid})).record.members,[id]);

 await go("/planner/tasks/");
 assert.equal(await ev("!!document.querySelector('#planner-new')"),false,"No New button in Task collection");
 await go("/planner/projects/");
 assert.equal(await ev("!!document.querySelector('#planner-new')"),false,"No New button in Project collection");
 await go("/planner/");
 await click("#new-note");await until("!!document.querySelector('.planner-new-grid')","Global menu");
 await click(".planner-new-grid [data-action=Task]");
 await until("!!document.querySelector('.planner-task-toolbar [data-choice=board]')","Unified task draft");
 await click(".planner-task-toolbar [data-choice=board]");
 await until("!!document.querySelector('.planner-board')","Three-state task");
 await ev("document.querySelector('.planner-column[data-status=todo] .planner-item-entry input').value='Pack bag';document.querySelector('.planner-column[data-status=todo] .planner-item-entry').requestSubmit()");
 await until("!!document.querySelector('.planner-item')","Kanban card before title");
 await click(".planner-item-title");
 await until("!!document.querySelector('.planner-card-editor')","Open card as a note-like editor");
 assert.ok(await ev("document.querySelector('.planner-card-editor textarea').getBoundingClientRect().height<=100"),"Empty item editor does not reserve a large body");
 assert.equal(await ev("document.querySelector('.planner-card-dates').open"),false);

 await ev("document.querySelector('.planner-card-editor textarea').value='Pack medication and charger'");
 await ev(`document.querySelector('.planner-card-dates').open=true;document.querySelector('.planner-card-dates input[aria-label="Start date"]').value='2026-12-11';document.querySelector('.planner-card-dates input[aria-label="Deadline"]').value='2026-12-12';document.querySelectorAll('.planner-card-dates input[type=number]').forEach(n=>n.value='2')`);

 await click(".planner-card-editor .planner-item-bell");
 await until("!!document.querySelector('.reminder-dialog[open]')","Draft card reminder form");
 await click('.reminder-dialog [aria-label="Save reminder"]');
 await until("!document.querySelector('.reminder-dialog[open]')","Draft card reminder stored locally");
 await ev("document.querySelector('.planner-card-editor').requestSubmit()");
 await until("!document.querySelector('.planner-card-editor')&&!!document.querySelector('.planner-item-title')","Card body saved in draft");
 assert.equal((await api("list",{})).records.filter(r=>r.title==="Pack bag").length,0,"Draft card and reminder not persisted");
 await ev("document.querySelector('.planner-title-form').requestSubmit()");
 await until("!!new URLSearchParams(location.search).get('id')&&typeof AppUI!=='undefined'&&document.readyState==='complete'","Titleless Kanban saved");
 const boardId=await ev("new URLSearchParams(location.search).get('id')");
 assert.equal((await api("get",{id:boardId})).record.title,"Pack bag");
 const card=(await api("get",{id:boardId})).record;
 assert.equal(card.items[0].body,"Pack medication and charger");
 assert.deepEqual(card.items[0].duration,[2,2,2]);
 assert.equal(card.items[0].deadline,"2026-12-12");
 assert.equal(card.schedule_mode,"items");
 assert.deepEqual(card.duration,[2,2,2]);

 assert.equal(card.reminders[0].item,card.items[0].id);
 assert.equal(card.reminders[0].enabled,true);
 const next=()=>click(".planner-column[data-selected=true] .planner-card-moves [data-move=next]");
 await next();await until("!!document.querySelector('.planner-column[data-status=progress][data-selected=true] .planner-item')","Direct next state");
 assert.equal((await api("get",{id:boardId})).record.items[0].status,"progress");
 await next();await until("!!document.querySelector('.planner-column[data-status=done][data-selected=true] .planner-item')","Complete with direct next");
 assert.equal((await api("get",{id:boardId})).record.reminders[0].enabled,false);
 await click(".planner-column[data-selected=true] .planner-card-moves [data-move=previous]");
 await until("!!document.querySelector('.planner-column[data-status=progress][data-selected=true] .planner-item')","Direct previous state");
 const reopened=(await api("get",{id:boardId})).record;
 assert.equal(reopened.items[0].body,card.items[0].body);
 assert.equal(reopened.reminders[0].id,card.reminders[0].id);
 assert.equal(reopened.reminders[0].enabled,false);
 // A notification/deep link must select the correct mobile state.
 await go("/planner/tasks/?id="+boardId+"&item="+card.items[0].id);
 await until("!!document.querySelector('.planner-column[data-status=progress][data-selected=true] .planner-item')","Reminder opens correct board state");

 await click('summary[aria-label="Task actions"]');await click('[data-action=Workflow]');
 await until("!!document.querySelector('.planner-dialog[open] textarea')","Workflow editor");
 await ev("document.querySelector('.planner-dialog[open] textarea').value='progress\\nReview';document.querySelector('.planner-dialog[open] form').requestSubmit()");
 await until("!!document.querySelector('.planner-column[data-status=Review]')","Fourth workflow state");
 assert.deepEqual((await api("get",{id:boardId})).record.states,["todo","progress","Review","done"]);
 const expandedStates=["todo","progress",...Array.from({length:20},(_,i)=>"Stage "+(i+1)),"done"];
 await click('summary[aria-label="Task actions"]');await click('[data-action=Workflow]');
 await until("!!document.querySelector('.planner-dialog[open] textarea')","Long workflow editor");
 await ev("document.querySelector('.planner-dialog[open] textarea').value="+JSON.stringify(expandedStates.slice(1,-1).join("\n"))+";document.querySelector('.planner-dialog[open] form').requestSubmit()");
 await until("!!document.querySelector('.planner-many-states')","Large workflow renderer");
 assert.deepEqual((await api("get",{id:boardId})).record.states,expandedStates);
 assert.equal(await ev("document.querySelectorAll('.planner-many-states .planner-column').length"),1,"Long workflows render only the active column");
 await ev("(()=>{const n=document.querySelector('.planner-many-states .planner-board-tabs select');n.value='Stage 20';n.dispatchEvent(new Event('change'))})()");
 await until(`!!document.querySelector('.planner-column[data-status="Stage 20"]')`,"Jump to distant state");
 assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true);

 await go("/planner/edit/");
 await until("typeof ready!=='undefined'&&ready","Editor ready");
 // Use the real block picker, not an injected saved note.
 await click("#add-block");
 await until("!!document.querySelector('.notes-insert-picker input[type=search]')","Picker open");
 await ev("(()=>{const s=document.querySelector('.notes-insert-picker input[type=search]');s.value='Task';s.dispatchEvent(new Event('input'))})()");
 await click("[data-block-choice=task_link]");
 await pick("Groceries");
 await until("!!document.querySelector('[data-type=task_link] .planner-item input')","Live preview");
 assert.equal(await ev("document.querySelector('[data-type=task_link] .planner-item input').disabled"),true,"Unsaved embed read-only");
 await click("#save-note");
 await until("document.querySelector('#save-note').dataset.saveState==='clean'&&!document.querySelector('[data-type=task_link] .planner-item input')?.disabled","Acknowledged embed active");
 // Unrelated unsaved note text must remain local while the task commits.
 await ev("document.querySelector('#title').value='Unsaved text';document.querySelector('#title').dispatchEvent(new Event('input'))");
 await click("[data-type=task_link] .planner-item input");
 await until("document.querySelector('[data-type=task_link] .planner-progress').textContent.startsWith('0 / 1')","Live toggle saved");
 assert.equal((await api("get",{id})).record.items[0].status,"todo");
 assert.equal(await ev("document.querySelector('#title').value"),"Unsaved text");
 assert.equal(await ev("document.querySelector('#save-note').dataset.saveState"),"dirty");
 await click("#save-note");await until("document.querySelector('#save-note').dataset.saveState==='clean'","Note saved");
 const nid=await ev("new URLSearchParams(location.search).get('id')");
 const note=await ev("AppUI.request('Planner','get',{id:"+JSON.stringify(nid)+"})");
 assert.ok(note.blocks.some(b=>b.type==="task_link"&&b.target_id===id&&!Object.hasOwn(b,"items")));
 // Embed a large board and prove it does not become a second full board.
 const largeBoard=await api("save",{id:await ev("crypto.randomUUID()"),kind:"task",title:"Compact board fixture",revision:0,states:["todo","progress","done"],schedule_mode:"items",items:Array.from({length:12},(_,i)=>({id:boardId.slice(0,-2)+i.toString(16).padStart(2,"0"),title:"Card "+(i+1),status:"todo",body:"Long body text. ".repeat(20)}))});
 await click("#add-block");
 await until("!!document.querySelector('.notes-insert-picker input[type=search]')","Board picker");
 await ev("(()=>{const s=document.querySelector('.notes-insert-picker input[type=search]');s.value='Task';s.dispatchEvent(new Event('input'))})()");
 await click("[data-block-choice=task_link]");await pick("Compact board fixture");
 await until("document.querySelectorAll('.planner-compact').length===2&&document.querySelectorAll('.planner-compact')[1].querySelectorAll('.planner-item').length===3","Compact checklist and board");
 const compact="document.querySelectorAll('.planner-compact')[1]";
 assert.equal(await ev(compact+".querySelectorAll('.planner-item').length"),3);
 assert.equal(await ev(compact+".querySelectorAll('.planner-compact-header a').length"),1,"Single title link");
 assert.equal(await ev(compact+".querySelector('.planner-compact-title').textContent"),"Compact board fixture");
 assert.ok(await ev(compact+".querySelector('.planner-compact-title').getBoundingClientRect().height>=44"),"Title remains a touch target");

 // Computed styles, not just CSS declarations: neither embed nor item rows
 // may draw a frame or separators in Notes.
 const flatEmbeds=()=>ev(`[...document.querySelectorAll('.note-block[data-type=task_link],.note-block[data-type=project_link],.note-block:is([data-type=task_link],[data-type=project_link])>.block-content,.note-block .planner-view,.note-block .planner-compact-row')].every(n=>{const c=getComputedStyle(n);return ['Top','Right','Bottom','Left'].every(side=>parseFloat(c['border'+side+'Width'])===0)&&c.boxShadow==='none'&&(c.outlineStyle==='none'||parseFloat(c.outlineWidth)===0)})`);
 assert.equal(await flatEmbeds(),true,"Checklist and Kanban embeds are borderless");
 // Reproduce the previously missed outer wrapper focus after insertion.
 // A keyboard event ensures that programmatic focus can be focus-visible.
 await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
 await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
 await ev("document.querySelectorAll('.note-block[data-type=task_link]')[1].focus({preventScroll:true})");
 assert.equal(await ev("document.activeElement.matches('.note-block[data-type=task_link]:focus-visible')"),true,"Outer task focus reproduced");
 assert.equal(await flatEmbeds(),true,"Focused task wrapper never draws a frame");
 await ev("document.activeElement.blur()");


 assert.equal(await ev(compact+".querySelectorAll('.planner-board,.planner-task-toolbar,.planner-item-preview').length"),0);
 assert.ok(await ev(compact+".getBoundingClientRect().height<=250"),"Compact preview height bounded");
 await click("#save-note");await until("document.querySelector('#save-note').dataset.saveState==='clean'","Board embed saved");
 await ev(compact+".querySelector('[data-move=next]').click()");
 await until(compact+".querySelector('.planner-compact-state').textContent==='In progress'","Board status changes inline");
 assert.equal((await api("get",{id:largeBoard.id})).record.items[0].status,"progress");
 await ev(compact+".querySelector('.planner-compact-toggle').click()");
 assert.equal(await ev(compact+".querySelector('.planner-compact-items').hidden"),true);
 assert.ok(await ev(compact+".getBoundingClientRect().height<=60"),"Collapsed embed occupies one row");
 assert.equal(await flatEmbeds(),true,"Collapsed task remains borderless");
 // An unsaved note must not disappear when a live link is followed.
 await ev("document.querySelector('#title').value='Keep local edit';document.querySelector('#title').dispatchEvent(new Event('input'))");
 await ev(compact+".querySelector('[data-action=Expand]').click()");
 await until("!!document.querySelector('.app-question[open]')","Unsaved note navigation confirmation");
 await click('.app-question[open] [aria-label="Cancel"]');
 await until("!document.querySelector('.app-question[open]')","Cancelled navigation");
 assert.equal(await ev("location.pathname"),"/planner/edit/");
 assert.equal(await ev("document.querySelector('#title').value"),"Keep local edit");
 await ev("document.querySelector('#title').value='Unsaved text';document.querySelector('#title').dispatchEvent(new Event('input'))");
 await click("#save-note");await until("document.querySelector('#save-note').dataset.saveState==='clean'","Note saved before navigating");
 await ev(compact+".querySelector('[data-action=Expand]').click()");
 await until("location.pathname==='/planner/tasks/'&&document.querySelector('.planner-board')!==null","Open standalone board");
 assert.equal(await ev("document.querySelectorAll('dialog[open]').length"),0);
 assert.equal(await ev("new URLSearchParams(location.search).get('id')"),largeBoard.id);
 assert.equal(await ev("!!document.querySelector('.planner-title-form input')"),true);

 assert.equal(await ev("document.querySelectorAll('.planner-task-dense [data-item-id]').length"),12);
 assert.ok(await ev("[...document.querySelectorAll('.planner-task-dense .planner-item')].filter(n=>n.getBoundingClientRect().height>0).every(n=>n.getBoundingClientRect().height<=48)"),"Expanded board single-row cards");
 assert.equal(await ev("document.querySelectorAll('.planner-task-dense .planner-item-preview,.planner-task-dense .planner-item-dates').length"),0,"Details not repeated on cards");
 // Every opened card remains one touch row at narrow and wide viewport sizes.
 for(const width of [320,393,900]){
  await send("Emulation.setDeviceMetricsOverride",{width,height:873,deviceScaleFactor:1,mobile:width<600});
  await f.sleep(100);
  assert.ok(await ev("[...document.querySelectorAll('.planner-task-dense .planner-item')].filter(n=>n.getBoundingClientRect().height>0).every(n=>n.getBoundingClientRect().height<=48)"),"Opened rows at "+width+"px");
  assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,"No page overflow at "+width+"px");
 }
 await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:1,mobile:true});await f.sleep(100);


 await ev("peaBack()");await until("location.pathname==='/planner/edit/'&&typeof ready!=='undefined'&&ready","Back returns to originating note");

 // A saved reminder has its own full-page editor; saving only changes its owner.
 await go("/planner/reminders/?new=1");
 await until("!!document.querySelector('.reminder-page input[placeholder]')","Standalone reminder creation");
 assert.equal(await ev("document.querySelectorAll('dialog[open]').length"),0);
 await ev("document.querySelector('.reminder-page input[type=text]').value='Standalone reminder'");
 await click('.reminder-page [aria-label="Save reminder"]');
 await until("location.pathname==='/planner/reminders/'&&!location.search&&document.querySelector('.reminder-row')","Reminder saved to collection");
 const rr=await ev("AppUI.request('Planner','reminders',{}).then(d=>d.reminders.find(r=>r.title==='Standalone reminder'))");
 assert.ok(rr?.id);
 await ev("[...document.querySelectorAll('.reminder-row a')].find(a=>a.textContent.includes('Standalone reminder')).click()");
 await until("!!document.querySelector('.reminder-page')&&new URLSearchParams(location.search).has('id')","Saved reminder page");
 assert.equal(await ev("document.querySelectorAll('dialog[open]').length"),0);
 await ev("document.querySelector('.reminder-page input[type=text]').value='Edited standalone reminder'");
 await click('.reminder-page [aria-label="Save reminder"]');
 await until("!location.search&&!!document.querySelector('.reminder-row')","Reminder edit saved");
 assert.equal((await ev("AppUI.request('Planner','reminders',{})")).reminders.find(x=>x.id===rr.id).title,"Edited standalone reminder");
 // The real saved task bell uses a page rather than an edit modal.
 await go("/planner/tasks/?id="+boardId+"&item="+card.items[0].id);
 await until("!!document.querySelector('.planner-card-controls .planner-item-bell')","Existing item reminder bell");
 await click(".planner-card-controls .planner-item-bell");
 await until("location.pathname==='/planner/reminders/'&&!!document.querySelector('.reminder-page')","Task reminder opens full page");
 await ev("document.querySelector('.reminder-page input[type=text]').value='Edited item reminder'");
 await click('.reminder-page [aria-label="Save reminder"]');
 await until("location.pathname==='/planner/tasks/'&&!!document.querySelector('.planner-board')","Reminder back to task");
 assert.equal((await api("get",{id:boardId})).record.reminders[0].title,"Edited item reminder");

 // Project links open their own full editor.
 await go("/planner/projects/?id="+pid);
 await until("!!document.querySelector('.planner-grid-row a')","Project child link");
 await click(".planner-grid-row a");
 await until("location.pathname==='/planner/tasks/'&&!!document.querySelector('.planner-title-form input')","Project member opens full task");
 assert.equal(await ev("document.querySelectorAll('dialog[open]').length"),0);
 await ev("peaBack()");
 await until("location.pathname==='/planner/projects/'&&!!document.querySelector('.planner-gantt')","Back to project");
 await api("note_date",{id:nid,day:"2026-12-06"});
 await api("holidays",{region:"IT"});
 await go("/planner/calendar/");
 await until("!!document.querySelector('.planner-calendar-grid')","Calendar rendered");
 assert.equal(await ev(`!!document.querySelector('#planner-new,[data-action="Add event"]')`),false,"Calendar is an aggregate view, not a creation screen");

 // Today remains accent text independently of the selected date, and
 // selection alone never adds an event ring or text underline.
 const todayColor=`(()=>{const n=document.querySelector('[aria-current=date] span'),root=document.documentElement;const sample=document.createElement("span");sample.style.color="var(--site-accent)";document.body.append(sample);const accent=getComputedStyle(sample).color;sample.remove();return !!n&&getComputedStyle(n).color===accent&&getComputedStyle(n).textDecorationLine==="none"})()`;
 assert.equal(await ev(todayColor),true,"Today is accent when selected");
 await ev("document.querySelector('.planner-calendar-grid [data-day]:not([aria-current=date])').click()");
 assert.equal(await ev(todayColor),true,"Today stays accent when another day is selected");
 const accentDates=()=>ev(`(()=>{const probe=document.createElement("span");probe.style.color="var(--site-accent)";document.body.append(probe);const accent=getComputedStyle(probe).color;probe.remove();return [...document.querySelectorAll(".planner-calendar-grid button[data-day]")].filter(b=>getComputedStyle(b.querySelector("span")).color===accent).map(b=>b.dataset.day)})()`);
 assert.deepEqual(await accentDates(),await ev("[...document.querySelectorAll('.planner-calendar-grid [aria-current=date]')].map(b=>b.dataset.day)"),"Only today is accented, never selected dates");


 await ev("(()=>{const n=document.querySelector('input[type=date]');n.value='2200-12-25';n.dispatchEvent(new Event('change'))})()");
 await until("document.querySelector('.planner-day-agenda')?.textContent.includes('Natale')","Rule-based calendar beyond 2100");
 await ev("(()=>{const n=document.querySelector('input[type=date]');n.value='9999-12-31';n.dispatchEvent(new Event('change'))})()");
 await until(`!!document.querySelector('[data-day="9999-12-31"]')`,"Civil maximum year");
 await click("[data-action=Next]");
 await until(`!!document.querySelector('[data-day="9999-12-31"]')`,"No overflow at civil boundary");
 await ev("(()=>{const n=document.querySelector('input[type=date]');n.value='2026-12-06';n.dispatchEvent(new Event('change'))})()");
 await until("document.querySelector('#planner-content').textContent.includes('Bread')&&document.querySelector('#planner-content').textContent.includes('Unsaved text')","Unified agenda");
 assert.equal(await ev("document.querySelector('.planner-calendar-grid').children.length"),49,"Six fixed weeks plus weekday headings");
 assert.equal(await ev(`document.querySelector('[data-day="2026-12-06"]').classList.contains("has-events")`),true,"Real records circle");
 assert.equal(await ev(`document.querySelector('[data-day="2026-12-08"]').classList.contains("muted")&&!document.querySelector('[data-day="2026-12-08"]').classList.contains("has-events")`),true,"Holiday is muted, not an event");
 assert.equal(await ev(`(()=>{const n=document.querySelector(".has-events span"),v=document.createElement("span");v.style.color="var(--site-muted)";document.body.append(v);const c=getComputedStyle(v).color;v.remove();const s=getComputedStyle(n);return s.borderTopColor===c&&s.backgroundColor==="rgba(0, 0, 0, 0)"})()`),true,"Neutral unfilled event ring");
 const height=await ev("document.querySelector('.planner-calendar-grid').getBoundingClientRect().height");
 await click("[data-action=Next]");
 await until(`!!document.querySelector('[data-day="2027-01-01"]')`,"Next month");
 assert.equal(await ev("document.querySelectorAll('.planner-calendar-grid [aria-pressed=true]').length"),0,"Month navigation does not select day 1");
 assert.deepEqual(await accentDates(),[],"No accented date in a different month");
 assert.equal(await ev("document.querySelector('.planner-day-agenda').hidden"),true,"No fake selected day agenda");
 await click("[data-day='2027-01-01']");
 assert.deepEqual(await accentDates(),[],"Even explicitly selected first day is not accented");
 // Inspect the shared date picker with an explicitly selected first day too.
 await click('summary[aria-label="Calendar actions"]');await click('[data-action="Go to date"]');
 await until("!!document.querySelector('.planner-dialog[open] .app-date-button')","Go to date field");
 await click(".planner-dialog[open] .app-date-button");
 await until("!!document.querySelector('.app-calendar-grid button[data-day]')","Shared calendar");
 const pickerAccent=()=>ev(`(()=>{const probe=document.createElement("span");probe.style.color="var(--site-accent)";document.body.append(probe);const accent=getComputedStyle(probe).color;probe.remove();return [...document.querySelectorAll(".app-calendar-grid button[data-day]")].filter(b=>getComputedStyle(b).color===accent).map(b=>b.dataset.day)})()`);
 assert.deepEqual(await pickerAccent(),[],"Shared picker selected first day stays neutral");
 assert.equal(await ev("document.querySelector('.app-calendar-grid [aria-pressed=true]').dataset.day"),"2027-01-01");
 await ev("peaBack()");await until("!document.querySelector('.app-calendar-dialog[open]')","Picker closed");
 await ev("peaBack()");await until("!document.querySelector('.planner-dialog[open]')","Go to date closed");

 assert.equal(await ev("document.querySelector('.planner-day-agenda').hidden"),false);

 assert.equal(await ev("document.querySelector('.planner-calendar-grid').getBoundingClientRect().height"),height);
 await click("[data-action=Previous]");
 await until(`!!document.querySelector('[data-day="2026-12-08"]')`,"Previous month");
 await click("[data-day='2026-12-08']");
 assert.match(await ev("document.querySelector('.planner-day-agenda').textContent"),/Immacolata Concezione/);
 assert.equal(await ev("document.querySelectorAll('.planner-day-agenda a').length"),0,"Holiday is not an event row");

 // Open real icon submenus and create a persistent optional holiday.
 await click('summary[aria-label="Calendar actions"]');
 await click('[data-action="Holidays"]');
 await until(`!!document.querySelector('.planner-dialog[open] [data-action="Optional holiday"]')`,"Holiday settings");
 await ev("(()=>{const n=document.querySelector('.planner-dialog[open] select');n.value='IT-BR-MI';n.dispatchEvent(new Event('change'))})()");
 await click('.planner-dialog[open] [data-action="Optional holiday"]');
 await until("document.querySelectorAll('.planner-dialog[open]').length===2","Optional holiday editor");
 assert.equal(await ev(`!!document.querySelector('input[aria-label="Easter offset"]')`),false,"No custom Easter offset editor");

 await ev("(()=>{const d=[...document.querySelectorAll('.planner-dialog[open]')].at(-1);d.querySelector('input[aria-label=Title]').value='Personal holiday';d.querySelector('input[aria-label=Month]').value='12';d.querySelector('input[aria-label=Day]').value='9';d.querySelector('form').requestSubmit()})()");
 await until("document.querySelectorAll('.planner-dialog[open]').length===1","Optional holiday added");
 await ev("document.querySelector('.planner-dialog[open] form').requestSubmit()");
 await until("!document.querySelector('.planner-dialog[open]')","Holiday settings committed");
 const prefs=await api("holidays",{});
 assert.equal(prefs.region,"IT-BR-MI");assert.equal(prefs.optional[0].title,"Personal holiday");
 await until(`document.querySelector('[data-day="2026-12-09"]')?.classList.contains("muted")`,"Optional holiday marked");
 assert.equal(await ev(`document.querySelector('[data-day="2026-12-09"]').classList.contains("has-events")`),false);
 // A real horizontal touch gesture advances the month, not the selected date.
 const box=await ev("(()=>{const r=document.querySelector('.planner-calendar-grid').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:box.x+box.w*.8,y:box.y+box.h*.4}]});
 await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:box.x+box.w*.4,y:box.y+box.h*.4}]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 await until(`!!document.querySelector('[data-day="2027-01-01"]')`,"Swipe next month");
 // The writing collection excludes reminder-only records. Privacy and list
 // controls are exercised through the real long-press/context menu.
 const remindersFixture=await ev(`(async()=>{const owner=crypto.randomUUID(),id=crypto.randomUUID(),expired=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
  await AppUI.request("Planner","save",{id:owner,title:"Standalone reminder fixture",revision:0,blocks:[{type:"reminder",id,title:"Pending private alert",due:now+3600,repeat:"once",enabled:true},{type:"reminder",id:expired,title:"Finished alert",due:now+7200,repeat:"once",enabled:true}]});
  await AppUI.request("Planner","reminder_control",{note_id:owner,id:expired,operation:"complete",occurrence:now+7200});
  return {owner,id,expired};})()`);
 await go("/planner/");
 await until("!!document.querySelector('#note-list .note-row')","Writing collection");
 assert.equal(await ev("document.querySelector('#note-list').textContent.includes('Standalone reminder fixture')"),false);
 async function secret(selector,menuSelector){
  await until("!!document.querySelector("+JSON.stringify(selector)+")","Context row");
  const rect=await ev("(()=>{const n=document.querySelector("+JSON.stringify(selector)+"),r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  await send("Input.dispatchMouseEvent",{type:"mousePressed",x:rect.x,y:rect.y,button:"left",buttons:1,clickCount:1});
  await new Promise(resolve=>setTimeout(resolve,650));
  await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:rect.x,y:rect.y,button:"left",buttons:0,clickCount:1});
  await until("!!document.querySelector("+JSON.stringify(menuSelector)+")","Secret in long-press menu");
  const order=await ev("[...document.querySelectorAll('.row-menu[open] .app-menu-panel button')].map(b=>b.getAttribute('aria-label'))");
  assert.ok(order[0]==="Pin"||order[0]==="Unpin",JSON.stringify(order));assert.equal(order[1],"Secret");assert.match(order[2],/^Delete/);assert.equal(order.length,3);
  await click(menuSelector);
 }
 // Privacy glyphs must not add another child to the folder/date line or move the date.
 const dateBounds=()=>ev(`(()=>{const row=document.querySelector("#note-list .note-row"),m=row.querySelector(".note-meta"),d=m.lastElementChild,r=d.getBoundingClientRect();return {count:m.childElementCount,text:d.textContent,x:r.x,y:r.y,width:r.width,height:r.height}})()`);
 const beforeSecret=await dateBounds();
 await secret("#note-list .note-row",".row-menu[open] [data-action=Secret]");
 await until("!!document.querySelector('#note-list .app-list-title .fa-secret')","Secret note title icon");
 assert.equal(await ev("!!document.querySelector('#note-list .app-list-title .fa-secret')"),true,"Secret glyph is in title");
 const afterSecret=await dateBounds();
 assert.equal(afterSecret.count,beforeSecret.count);assert.ok(beforeSecret.count===1||beforeSecret.count===2);
 assert.equal(afterSecret.text,beforeSecret.text);
 assert.equal(afterSecret.x,beforeSecret.x);assert.equal(afterSecret.width,beforeSecret.width);

 await go("/planner/tasks/");
 await secret(".planner-record-row",".row-menu[open] [data-action=Secret]");
 await until("!!document.querySelector('.planner-record-row .fa-secret')","Secret task icon");
 await go("/planner/projects/");
 await secret(".planner-record-row",".row-menu[open] [data-action=Secret]");
 await until("!!document.querySelector('.planner-record-row .fa-secret')","Secret project icon");
 await go("/planner/reminders/");
 await until("document.querySelector('#reminder-list').textContent.includes('Pending private alert')","Active reminders");
 assert.equal(await ev("document.querySelector('#reminder-list').textContent.includes('Finished alert')"),false);
 const reminderSelector='.reminder-row:has(a[href*="id='+remindersFixture.id+'"])';
 await secret(reminderSelector,".row-menu[open] [data-action=Secret]");
 await until("!!document.querySelector("+JSON.stringify(reminderSelector+" .fa-secret")+")","Secret reminder icon");
 const states=await ev("AppUI.request('Planner','reminders',{})");
 assert.equal(states.reminders.find(r=>r.id===remindersFixture.id).hidden,true);
 await click('summary[aria-label="Reminder views"]');await click('.app-action-menu[open] [data-action=Filter]');await pick("Completed");
 await until("!document.querySelector('.reminder-row')","Completed one-shots removed");
 assert.equal(states.reminders.some(r=>r.id===remindersFixture.expired),false);
 assert.equal(await ev("document.querySelector('#reminder-list').textContent.includes('Completed / sent')"),false);
 await click('[data-collection-action=sort]');await pick("Title");
 await click('summary[aria-label="Reminder views"]');await click('.app-action-menu[open] [data-action=Search]');
 await until("!!document.querySelector('.planner-dialog[open] input[type=search]')","Search reminders");
 await ev("document.querySelector('.planner-dialog[open] input[type=search]').value='missing';document.querySelector('.planner-dialog[open] form').requestSubmit()");
 await until("!document.querySelector('.reminder-row')","Search filter");
 const heights=[];
 for(const path of ["/planner/","/planner/reminders/","/planner/calendar/","/planner/tasks/","/planner/projects/"]){
  await go(path);await until("!!document.querySelector('.notes-heading .app-action-menu')","Section submenu");
  heights.push(await ev("document.querySelector('.notes-heading').getBoundingClientRect().height"));
  assert.deepEqual(await ev("[...document.querySelectorAll('.notes-heading [data-collection-command]')].map(b=>b.dataset.collectionCommand)"),["new-folder","new","sort","filter","search"],path);

  if(path!=="/planner/calendar/"){
   await until("document.querySelectorAll('.planner-collection-toolbar [data-collection-action]').length===5","Shared five actions");
   assert.deepEqual(await ev("[...document.querySelectorAll('.planner-collection-toolbar [data-collection-action]')].map(b=>b.dataset.collectionAction)"),["list","pinned","folders","new","sort"]);
  }
 }
 assert.ok(heights.every(h=>h===heights[0]),JSON.stringify(heights));
 await send("Emulation.setDeviceMetricsOverride",{width:320,height:640,deviceScaleFactor:1,mobile:true});
 assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth+1"),true,"No page overflow");
 assert.deepEqual(f.errors,[]);
 console.log("PASS: real New menu, task CRUD, board/checklist identity, Gantt/PERT, live block manual activation and independent commit, calendar, narrow layout");
}finally{await f.close();await fs.rm(output,{recursive:true,force:true});}
