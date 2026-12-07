import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { auditFixture } from './browser-fixture.mjs';
const output = await fs.mkdtemp(path.join(os.tmpdir(), 'mnml-collections-'));
const f = await auditFixture('', output),
  { go } = f;
const ev = async (expression) => {
  for (let i = 0; i < 30; i++) {
    try {
      return await f.ev(expression);
    } catch (e) {
      if (
        !/Inspected target navigated|Execution context was destroyed|Cannot find context/.test(
          e.message
        )
      )
        throw e;
      await f.sleep(100);
    }
  }
  throw Error('Navigation did not settle');
};
const until = async (expression, message) => {
  for (let i = 0; i < 150; i++) {
    if (await ev(expression)) return;
    await f.sleep(40);
  }
  throw Error(message);
};
const click = (s) =>
  ev('document.querySelector(' + JSON.stringify(s) + ').click()');
const pick = async (label) => {
  await until("!!document.querySelector('.app-choice-dialog[open]')", 'Picker');
  await ev(
    "[...document.querySelectorAll('.app-choice-dialog[open] .app-choice-row')].find(x=>x.textContent.trim()===" +
      JSON.stringify(label) +
      ').click()'
  );
};
const command = async (name) => {
  await until(
    "!!document.querySelector('.planner-collection-toolbar [data-collection-command=" +
      name +
      "]')",
    'Collection submenu'
  );
  await click(
    '.planner-collection-toolbar [data-collection-command=' + name + ']'
  );
};
const fill = async (value) => {
  await until("!!document.querySelector('.app-question[open] input')", 'Input');
  await f.ev(
    "document.querySelector('.app-question[open] input').value=" +
      JSON.stringify(value) +
      ";document.querySelector('.app-question[open] form').requestSubmit()"
  );
};
const api = (name, data = {}) =>
  ev(
    "AppUI.request('Planner'," +
      JSON.stringify('planner_' + name) +
      ',' +
      JSON.stringify(data) +
      ')'
  );
try {
  for (const width of [320, 393]) {
    await f.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 740,
      mobile: true,
      deviceScaleFactor: 1,
    });
    let reference = null;
    for (const route of [
      '/planner/',
      '/planner/?scope=pinned',
      '/planner/folders/',
      '/planner/search/?q=fixture',
      '/planner/reminders/',
      '/planner/tasks/',
      '/planner/projects/',
      '/planner/calendar/',
    ]) {
      await go(route);
      if (route.includes('/calendar/')) {
        await until(
          "!!document.querySelector('.planner-calendar-modes select')",
          'Calendar selector'
        );
        await ev(
          "(()=>{const n=document.querySelector('.planner-calendar-modes select');n.value='events';n.dispatchEvent(new Event('change',{bubbles:true}));})()"
        );
      }
      await until(
        "!!document.querySelector('.planner-collection-toolbar:not([hidden])')",
        'Common toolbar'
      );
      const shape = await ev(
        `(()=>{const bar=document.querySelector('.planner-collection-toolbar:not([hidden])'),rect=bar.getBoundingClientRect(),nav=document.querySelector('.planner-section-nav').getBoundingClientRect(),buttons=[...bar.querySelectorAll('button[data-collection-action]')],rows=buttons.map(b=>b.getBoundingClientRect());return {keys:buttons.map(b=>b.dataset.collectionAction),count:!!document.querySelector('#note-count,.reminder-utility-strip,.planner-collection-toolbar [data-icon-count]'),gap:Math.round((rect.top-nav.bottom)*100)/100,height:rect.height,width:rect.width,buttons:rows.map(r=>[r.width,r.height,r.top-rect.top])};})()`
      );
      assert.deepEqual(
        shape.keys,
        ['new-folder', 'new', 'sort', 'filter', 'search'],
        route
      );
      assert.equal(shape.count, false, route + ' no ad hoc count');
      assert.equal(
        await ev(
          `(()=>{const b=document.querySelector('.planner-collection-toolbar'),items=[...b.querySelectorAll('button')];return getComputedStyle(b).boxShadow!=='none'&&items.length===5&&items.every((n,i)=>n.classList.contains('icon-only')&&n.getAttribute('aria-label')&&n.querySelector('.fa-'+['folder-plus','file-circle-plus','sort-notes','filter','magnifying-glass'][i])&&n.textContent.trim()==='')&&document.querySelectorAll('[data-collection-command]').length===5})()`
        ),
        true,
        route + ' visible commands and no duplicates'
      );

      assert.ok(Math.abs(shape.gap) < 1, route + ' no extra gap');
      assert.ok(
        shape.buttons.every(
          ([w, h, y]) => w >= 44 && h >= 44 && Math.abs(y) < 1
        ),
        route + ' same touch targets'
      );
      if (reference)
        assert.deepEqual(
          shape,
          reference,
          route + ' identical toolbar geometry'
        );
      else reference = shape;
    }
  }
  await go('/planner/reminders/');
  await until(
    "!!document.querySelector('#planner-settings[data-reminder-settings]')",
    'Reminder settings'
  );
  await click('#planner-settings');
  await until('ViewSettings.isOpen', 'Full-screen Reminder settings');
  assert.equal(
    await ev(
      "document.querySelector('#view-settings-screen').contains(document.getElementById('test-notification'))"
    ),
    true
  );
  await click('#view-settings-back');
  await until('!ViewSettings.isOpen', 'Settings closed');
  await go('/planner/');
  await until(
    "document.querySelectorAll('#note-list .note-row').length===2",
    'Fixture notes'
  );
  const metadata = await ev(
    `Object.fromEntries([...document.querySelectorAll('#note-list .note-row')].map(r=>[r.querySelector('.app-list-title').textContent.trim(),[...r.querySelector('.note-meta').children].map(n=>[n.className,n.textContent])]))`
  );
  assert.equal(
    metadata['Unfiled fixture'].length,
    1,
    'Only date when no folder exists'
  );
  assert.ok(metadata['Unfiled fixture'][0][0].includes('planner-meta-date'));
  assert.equal(metadata['Pinned fixture'][0][1], 'Folder');
  const folder = await ev('state.folders[0].id');
  await go('/planner/?folder=' + encodeURIComponent(folder));
  await until(
    "!!document.querySelector('#note-list .note-row')",
    'Scoped note'
  );
  assert.equal(
    await ev("document.querySelector('.note-meta').children.length"),
    1,
    'Do not repeat current folder'
  );
  console.log(
    'PASS: common toolbar geometry, no loose counters or redundant folder labels'
  );
  for (const [route, kind] of [
    ['/planner/', 'note'],
    ['/planner/reminders/', 'reminder'],
    ['/planner/tasks/', 'task'],
    ['/planner/projects/', 'project'],
    ['/planner/calendar/', 'event'],
  ]) {
    await go(route);
    await until(
      "document.querySelectorAll('.planner-collection-toolbar [data-collection-command]').length===5",
      'Five commands ' + kind
    );
    assert.deepEqual(
      await ev(
        "[...document.querySelectorAll('.planner-collection-toolbar [data-collection-command]')].map(b=>b.dataset.collectionCommand)"
      ),
      ['new-folder', 'new', 'sort', 'filter', 'search']
    );
    await command('new-folder');
    await fill('Shared fixture');
    await until(
      "document.readyState==='complete'&&typeof AppUI!=='undefined'&&!document.querySelector('.app-question[open]')",
      'Folder saved'
    );
    if (kind === 'note')
      await until(
        "new URLSearchParams(location.search).has('folder')&&typeof listInitialized!=='undefined'&&listInitialized",
        'Folder route loaded'
      );
    let found;
    for (let i = 0; i < 30; i++) {
      const rows = (await api('folders', { kind })).folders;
      found = rows.find((x) => x.name === 'Shared fixture');
      if (found) break;
      await f.sleep(100);
    }
    assert.ok(found, kind);
    console.log('Created independent ' + kind + ' folder');
  }
  await until(
    "document.querySelector('.planner-view').textContent.includes('No events')",
    'Empty scoped events'
  );
  await command('new');
  await until(
    "!!document.querySelector('.planner-dialog[open] input[aria-label=Title]')",
    'Event editor'
  );
  await ev(
    "document.querySelector('.planner-dialog[open] input[aria-label=Title]').value='Scoped event';document.querySelector('.planner-dialog[open] form').requestSubmit()"
  );
  await until(
    "!!document.querySelector('.planner-event-row')",
    'Created event'
  );
  const event = (await api('list')).records.find((r) => r.kind === 'event');
  assert.equal(event.title, 'Scoped event');
  assert.equal(
    event.folder,
    (await api('folders', { kind: 'event' })).folders[0].id
  );
  await command('filter');
  await pick('Timed events');
  await until(
    "!document.querySelector('.planner-event-row')",
    'Event type filter'
  );
  await command('filter');
  await pick('All events');
  await until(
    "!!document.querySelector('.planner-event-row')",
    'Event filter reset'
  );
  await command('search');
  await until(
    "!!document.querySelector('.planner-dialog[open] input[type=search]')",
    'Event search'
  );
  await ev(
    "document.querySelector('.planner-dialog[open] input[type=search]').value='absent';document.querySelector('.planner-dialog[open] form').requestSubmit()"
  );
  await until(
    "!document.querySelector('.planner-event-row')",
    'Event search matches'
  );
  await go('/planner/');
  await command('filter');
  await pick('New named filter');
  await until(
    "!!document.querySelector('.planner-dialog[open] input[aria-label=Tag]')",
    'Named filter editor'
  );
  await ev(
    `document.querySelector('.planner-dialog[open] input[aria-label="Filter name"]').value="Research";document.querySelector(".planner-dialog[open] input[aria-label=Tag]").value="#research";document.querySelector(".planner-dialog[open] form").requestSubmit()`
  );
  await until(
    "new URLSearchParams(location.search).has('filter')&&document.readyState==='complete'",
    'Named filter applied'
  );
  assert.equal((await api('note_filters')).filters[0].name, 'Research');
  await go('/planner/');
  await command('filter');
  await pick('Research');
  await until(
    "new URLSearchParams(location.search).get('tag')==='#research'&&document.readyState==='complete'&&typeof AppUI!=='undefined'",
    'Saved filter reused'
  );
  const taskId = await ev('crypto.randomUUID()');
  await api('save', {
    id: taskId,
    revision: 0,
    kind: 'task',
    title: 'State fixture',
    view: 'checklist',
    states: ['todo', 'done'],
    items: [
      {
        id: await ev('crypto.randomUUID()'),
        title: 'Open item',
        status: 'todo',
      },
      {
        id: await ev('crypto.randomUUID()'),
        title: 'Done item',
        status: 'done',
      },
    ],
  });
  await go('/planner/tasks/?id=' + taskId);
  await until(
    "document.querySelectorAll('.planner-item[data-item-state]').length===2",
    'Task items'
  );
  await click('.planner-task-toolbar summary');
  await click('.planner-task-toolbar [data-action="Filter items"]');
  await pick('Done');
  await until(
    "document.querySelectorAll('.planner-item:not([hidden])').length===1",
    'Filtered task items'
  );
  assert.equal(
    await ev(
      "document.querySelector('.planner-item:not([hidden])').dataset.itemState"
    ),
    'done'
  );
  assert.equal((await api('get', { id: taskId })).record.items.length, 2);
  await go('/planner/tasks/');
  await command('filter');
  await pick('Item state: Done');
  await until(
    "!!document.querySelector('.planner-record-row')",
    'Task collection state filter'
  );
  assert.equal(
    await ev(
      "document.querySelector('.planner-record-row').textContent.includes('State fixture')"
    ),
    true
  );
  assert.deepEqual(f.errors, []);
  console.log(
    'PASS: common collection menus, isolated folder namespaces, new event and named note filter'
  );
} finally {
  await f.close();
  await fs.rm(output, { recursive: true, force: true });
}
