import assert from "node:assert/strict";
import os from "node:os";
import { auditFixture } from "./browser-fixture.mjs";

const f = await auditFixture("", os.tmpdir());
const { ev, go, until, send, sleep } = f;
const click = selector => ev("document.querySelector(" + JSON.stringify(selector) + ").click()");
const footer = () => ev(`(() => {
  const toolbar = document.querySelector('#selection-tools'), r = toolbar.getBoundingClientRect();
  const buttons = [...toolbar.querySelectorAll('button:not([hidden])')];
  return {mode:toolbar.dataset.mode, hidden:toolbar.hidden, width:r.width, height:r.height,
    overflow:toolbar.scrollWidth-toolbar.clientWidth, bottom:r.bottom,
    names:buttons.map(b=>b.getAttribute('aria-label')),
    targets:buttons.map(b=>{const r=b.getBoundingClientRect();return [r.width,r.height];})};
})()`);
const editing = ["Block actions","Insert below","Undo","Redo","Dismiss keyboard"];
const selected = ["Bold","Italic","Strikethrough","Highlight","Inline link","Underline","Inline code","Clear formatting","Change block type","More selection actions"];
const checkFooter = (shape, names, height) => {
  assert.equal(shape.hidden, false);
  assert.deepEqual(shape.names, names);
  assert.equal(shape.overflow, 0);
  assert.ok(Math.abs(shape.bottom-height)<1);
  assert.ok(shape.height>=44*(names.length/5)&&shape.height<=46*(names.length/5));
  assert.ok(shape.targets.every(([w,h])=>w>=44&&h>=44&&Math.abs(w-shape.width/5)<1));
};
try {
  await go("/planner/");
  await until("!!document.querySelector('.note-row a')","Fixture note");
  const href=await ev("document.querySelector('.note-row a').getAttribute('href')");
  for (const [width,height] of [[320,640],[393,873],[740,360],[320,260]]) {
    await send("Emulation.setDeviceMetricsOverride",{width,height,mobile:true,deviceScaleFactor:1});
    await go(href); await until("ready","Note ready");
    await ev("window.selectionSignals=[];window.PeaNative={notesBodySelection:value=>selectionSignals.push(value)};window.peaNotesSelectionRefresh()");
    assert.deepEqual(await ev("[...document.querySelectorAll('[data-component=editor-header] > *')].map(b=>b.id)"),["back","save-note","page-actions","view-settings"]);
    assert.equal(await ev("!!document.querySelector('#theme,.nav-menu')"),false);
    await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:2,start:2})");
    await until("!document.querySelector('#selection-tools').hidden","Writing toolbar");
    checkFooter(await footer(),editing,height);
    await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:3,start:0})");
    await until("document.querySelector('#selection-tools').dataset.mode==='selection'","Text selected");
    checkFooter(await footer(),selected,height);
    assert.equal(await ev("selectionSignals.at(-1)"),true,"Native body selection reported");
    await ev("document.getElementById('title').focus();document.getElementById('title').select()");
    await until("selectionSignals.at(-1)===false","Native title selection restored");
    await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:3,start:0})");
    await until("selectionSignals.at(-1)===true","Body selection restored");
    await click('#selection-tools [aria-label="More selection actions"]');
    assert.equal(await ev(`!!document.querySelector('.block-menu:not([hidden]) [aria-label="Block actions"]')`),true);
    await click('.block-menu [aria-label="Close"]');
    await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:2,start:2})");
    await click('#page-actions');
    await until("document.getElementById('page-menu').open&&document.getElementById('selection-tools').hidden","Page actions");
    assert.deepEqual(await ev("[...document.querySelectorAll('#page-menu .editor-command-list > button:not([hidden])')].map(b=>b.id)"),["duplicate","history","delete"]);
    assert.equal(await ev("!!document.querySelector('#page-menu input[role=switch],#page-menu #undo,#page-menu #redo,#page-menu #image,#page-menu #link')"),false);
    assert.ok(await ev("[...document.querySelectorAll('#page-menu .editor-command-list > button:not([hidden]),#page-menu details > summary')].every(b=>b.getBoundingClientRect().height<=45&&b.getBoundingClientRect().height>=44&&getComputedStyle(b).boxShadow!=='none')"));
    await click('#close-page-menu'); await until("!document.getElementById('page-menu').open","Page actions closed");
    await click('#view-settings');
    await until("ViewSettings.isOpen&&!document.getElementById('planner-laptop-privacy').disabled","Settings loaded");
    assert.deepEqual(await ev("[...document.querySelectorAll('#view-settings-screen input[role=switch]')].map(b=>b.id)"),["focus","pin","planner-laptop-privacy"]);
    assert.ok(await ev("['folder','tags','planner-note-date'].every(id=>document.getElementById('view-settings-screen').contains(document.getElementById(id)))"));
    await click('#view-settings-back');await until("!ViewSettings.isOpen&&!document.getElementById('view-settings-body').children.length","Settings closed");
    assert.equal(await ev("NoteBlocks.cursor().offset"),2,"Caret preserved");
    console.log("Chrome geometry",width,height);
  }
  // Existing saved property operations remain real database writes.
  await go(href);await until("ready","Property fixture");
  await ev("window.originalRevision=note.revision;window.originalPin=!!note.pinned;window.originalBody=JSON.stringify(NoteBlocks.blocks())");
  await click('#view-settings');
  await until("ViewSettings.isOpen&&!document.getElementById('planner-laptop-privacy').disabled","Privacy loaded");
  await ev("document.getElementById('pin').click()");
  await until("!!note.pinned!==originalPin&&!document.getElementById('pin').disabled","Pin saved");
  assert.equal(await ev("(async()=>!!(await api('get',{id:note.id})).pinned!==originalPin)()"),true);
  await click('#planner-laptop-privacy');
  await until("document.getElementById('planner-laptop-privacy').checked&&!document.getElementById('planner-laptop-privacy').disabled","Privacy saved");
  assert.equal(await ev("(async()=>(await api('planner_note_privacy',{id:note.id})).hidden)()"),true);
  await click('#focus');
  assert.equal(await ev("document.body.classList.contains('notes-focus')"),true);
  await click('#view-settings-back');await until("!ViewSettings.isOpen&&!document.getElementById('view-settings-body').children.length","Settings closed");
  assert.equal(await ev("getComputedStyle(document.getElementById('page-actions')).visibility"),"hidden");
  assert.equal(await ev("note.revision===originalRevision&&JSON.stringify(NoteBlocks.blocks())===originalBody&&!dirty"),true);
  // Dirty metadata stays in the editor until the explicit Save circle.
  await click('#view-settings');
  await until("ViewSettings.isOpen&&!document.getElementById('planner-laptop-privacy').disabled","Settings reopen");
  await ev("document.getElementById('tags').value='fixture-tag';document.getElementById('tags').dispatchEvent(new Event('input',{bubbles:true}))");
  assert.equal(await ev("dirty&&document.getElementById('pin').disabled&&document.getElementById('planner-laptop-privacy').disabled"),true);
  assert.equal(await ev("(async()=>!(await api('get',{id:note.id})).tags.includes('fixture-tag'))()"),true);
  await click('#view-settings-back');await until("!ViewSettings.isOpen&&!document.getElementById('view-settings-body').children.length","Settings metadata returned");
  await click('#save-note');await until("!dirty&&!saving&&note.revision>originalRevision","Explicit metadata Save");
  assert.equal(await ev("(async()=>(await api('get',{id:note.id})).tags.includes('fixture-tag'))()"),true);
  // Persisted inline marks and textual conversion preserve literal text.
  await go("/planner/edit/");await until("ready","Formatting fixture");
  await ev("NoteBlocks.load([{type:'text',runs:[{text:'/literal text',marks:[]}]}]);currentBlocks=NoteBlocks.blocks();changed();NoteBlocks.restoreCursor({index:0,field:0,offset:8,start:0})");
  await until("document.querySelector('#selection-tools').dataset.mode==='selection'","Select literal text");
  await click('[data-command=highlight]');await until("!!document.querySelector('#blocks mark')","Highlight applied");
  await click('[data-command=underline]');await until("!!document.querySelector('#blocks u')","Underline applied");
  await click('[data-command=code]');await until("!!document.querySelector('#blocks code')","Inline code applied");
  assert.equal(await ev("getSelection().toString()"),"/literal");
  await click('[data-convert-selection]');
  assert.deepEqual(await ev("[...document.querySelectorAll('.block-menu [data-block-choice]')].map(b=>b.dataset.blockChoice)"),["text","transcript","h1","h2","h3","bullet","number","task","quote","code","toggle"]);
  await click('[data-block-choice=h2]');
  await until("NoteBlocks.blocks()[0].type==='h2'","Textual conversion");
  assert.equal(await ev("NoteBlocks.blocks()[0].runs.map(r=>r.text).join('')"),"/literal text");
  await click('#save-note');await until("!dirty&&!saving&&note.revision>0","Explicit formatted Save");
  const formatted=await ev("note.id");
  await go("/planner/edit/?id="+formatted);await until("ready","Reopen formatted note");
  assert.deepEqual(await ev("NoteBlocks.blocks()[0].runs[0].marks"),["code","highlight","underline"]);
  await ev("NoteBlocks.restoreCursor({index:0,field:0,offset:8,start:0})");
  await until("document.querySelector('#selection-tools').dataset.mode==='selection'","Reselect formatted text");
  await click('[data-clear-format]');await until("!document.querySelector('#blocks mark,#blocks u,#blocks code')","Clear formatting");
  assert.equal(await ev("dirty&&NoteBlocks.blocks()[0].runs.map(r=>r.text).join('')==='/literal text'"),true);
  // Preserve the note-reference operation formerly in Page actions.
  await go("/planner/edit/");await until("ready","New note fixture");
  await ev("NoteBlocks.focus();document.querySelector('#selection-tools [aria-label=\"Insert below\"]').click()");
  await ev("(()=>{const n=document.querySelector('.notes-picker-head input');n.value='Link note';n.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await click('[data-block-choice=note-reference]');
  await until("!!document.querySelector('.app-question[open] input')","Reference search");
  await ev("document.querySelector('.app-question[open] input').value='Pinned fixture';document.querySelector('.app-question[open] form').requestSubmit()");
  await until("NoteBlocks.blocks().some(b=>b.type==='link'&&b.text==='Pinned fixture')","Note reference inserted");
  // Exercise explicit clipboard image insertion with a synthetic image
  // source in the isolated browser, never the user's clipboard.
  await ev("(async()=>{const c=document.createElement('canvas');c.width=c.height=2;const blob=await new Promise(r=>c.toBlob(r,'image/png'));Object.defineProperty(navigator,'clipboard',{configurable:true,value:{read:async()=>[{types:['image/png'],getType:async()=>blob}]}});NoteBlocks.focus();document.querySelector('#selection-tools [aria-label=\"Insert below\"]').click();})()");
  await click('[data-block-choice=image]');
  await click('.block-menu [aria-label="Paste image"]');
  await until("NoteBlocks.blocks().some(b=>b.type==='image'&&b.asset)","Clipboard image inserted");
  assert.equal(await ev("dirty&&note.revision===0"),true,"Insertion does not auto-save");
  assert.deepEqual(f.errors,[]);
  console.log("PASS: common header, five-slot writing and ten-slot selection footers, contextual dialogs, real pin/privacy, focus, explicit metadata save and caret restoration");
}finally{await f.close();}
