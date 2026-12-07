import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {auditFixture} from "./browser-fixture.mjs";

const output = await fs.mkdtemp(path.join(os.tmpdir(),"mnml-planner-failure-"));
let fixture;
try {
  fixture = await auditFixture("",output);
  const {ev,go,until,sleep} = fixture;
  await go("/planner/");
  const task = await ev(`AppUI.request("Planner","planner_save",{
    id:crypto.randomUUID(),revision:0,kind:"task",title:"Original title",
    view:"checklist",states:["todo","done"],schedule_mode:"items",items:[]
  })`);
  await go("/planner/tasks/?id="+task.id);
  await until("!!document.querySelector('.planner-title-form input')","Editor loaded");
  await ev(`(() => {
    window.realRequest = fetch.bind(window);
    window.rejectSave = false;
    window.rejectRead = false;
    window.deferSave = false;
    window.saveCalls = 0;
    window.fetch = async (url,options) => {
      const op = String(url).split("/").at(-1);
      if (op === "planner_save") {
        saveCalls++;
        if (deferSave) await new Promise(resolve=>window.releaseSave=resolve);
        if (rejectSave) return new Response(JSON.stringify({error:"Fixture save failure"}),{status:503});
      }
      if (op === "planner_get" && rejectRead) throw new TypeError("Fixture offline");
      return realRequest(url,options);
    };
  })()`);
  const edit = value => ev(`(() => {
    const field = document.querySelector(".planner-title-form input");
    field.value = ${JSON.stringify(value)};
    field.dispatchEvent(new Event("input",{bubbles:true}));
  })()`);
  const submit = () => ev("document.querySelector('.planner-title-form').requestSubmit()");
  const value = () => ev("document.querySelector('.planner-title-form input').value");
  await edit("Unsaved title");
  await ev("rejectSave=true;rejectRead=true");
  await submit();
  await until("!!document.querySelector('.planner-reload')","Failed save and reload");
  assert.equal(await value(),"Unsaved title");
  assert.match(await ev("document.querySelector('.planner-status').textContent"),/Fixture save failure.*Record unavailable offline/);
  const calls = await ev("saveCalls");
  await submit();await sleep(100);
  assert.equal(await ev("saveCalls"),calls,"Stale editor cannot send another mutation");
  await ev("rejectRead=false;rejectSave=false;document.querySelector('.planner-reload').click()");
  await until("!document.querySelector('.planner-reload')","Read recovered");
  assert.equal(await value(),"Unsaved title");
  await ev("deferSave=true");
  await submit();
  await until("typeof releaseSave==='function'","Pending save");
  assert.equal(await ev("document.querySelector('.planner-title-form input').disabled"),true);
  await submit();await sleep(100);
  assert.equal(await ev("saveCalls"),calls+1,"Duplicate title submit suppressed");
  // A mutation may succeed even if its follow-up GET fails.
  await ev("rejectRead=true;deferSave=false;releaseSave()");
  await until("!!document.querySelector('.planner-reload')","Successful write, failed reload");
  assert.equal(await value(),"Unsaved title");
  await ev("rejectRead=false;document.querySelector('.planner-reload').click()");
  await until("!document.querySelector('.planner-reload')&&document.querySelector('.planner-title-form [aria-label=\"Save title\"]').hidden","Committed title reconciled");
  assert.equal(await value(),"Unsaved title");
  assert.equal(await ev("saveCalls"),calls+1,"No automatic mutation replay");
  // Competing revision: keep local input and reject overwrite.
  await edit("Local conflicting title");
  await ev(`(async()=>{
    const result=await AppUI.request("Planner","planner_get",{id:${JSON.stringify(task.id)}});
    await AppUI.request("Planner","planner_save",{...result.record,title:"Remote title"});
    Planner.refresh();
  })()`);
  await until("document.querySelector('.planner-title-form input')&&!document.querySelector('.planner-title-form input').disabled","Editor available");
  await sleep(250);
  assert.equal(await value(),"Local conflicting title");
  const conflictCalls=await ev("saveCalls");
  await submit();
  await until("document.querySelector('.planner-status').textContent.includes('Record changed in another view')","Revision conflict");
  assert.equal(await ev("saveCalls"),conflictCalls);
  assert.deepEqual(fixture.errors,[]);
  console.log("PASS: draft preservation on save/read failure, retry, stale write guard, duplicate submit, reconciliation and revision conflict");
} finally {
  await fixture?.close();
  await fs.rm(output,{recursive:true,force:true});
}
