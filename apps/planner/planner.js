'use strict';
/** Coordinate collection actions and native-only protection across Planner views. */
const Planner = (() => {
  const el = AppUI.element,
    api = (name, data = {}) =>
      window.mnmlLaptop
        ? window.mnmlLaptop.planner(name, data)
        : AppUI.request('Planner', 'planner_' + name, data, { timeout: 15000 });
  const channel =
      !document.documentElement.hasAttribute('data-ephemeral') &&
      typeof BroadcastChannel === 'function'
        ? new BroadcastChannel('mnml-planner')
        : null,
    views = new Set();
  const refresh = () => {
    for (const fn of views) fn();
  };
  channel?.addEventListener('message', refresh);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener('pageshow', refresh);
  const controls = createPlannerControls(api);
  const {
    btn,
    menu,
    field,
    formDialog,
    holdRow,
    rowMenu,
    secretButton,
    secretIcon,
    pinButton,
    pinIcon,
    collectionTools,
    collectionCommands,
    collectionMeta,
  } = controls;
  const { defaultStates } = PlannerFields;
  const link = (kind, id) =>
    '/planner/' +
    (kind === 'project'
      ? 'projects'
      : kind === 'event'
        ? 'calendar'
        : 'tasks') +
    '/?id=' +
    encodeURIComponent(id);
  const reminderLink = (owner, id, item = null, kind = null) =>
    '/planner/reminders/?' +
    new URLSearchParams({
      owner,
      ...(id ? { id } : { new: '1' }),
      ...(item ? { item } : {}),
      ...(kind ? { from: kind } : {}),
    });
  // Explicit local return route; the app deliberately sends no referrer.
  function returnRoute(raw) {
    if (!raw) return null;
    try {
      const url = new URL(raw, location.origin);
      if (
        url.origin !== location.origin ||
        ![
          '/planner/',
          '/planner/edit/',
          '/planner/tasks/',
          '/planner/projects/',
          '/planner/calendar/',
          '/planner/reminders/',
        ].includes(url.pathname) ||
        url.searchParams.has('new')
      )
        return null;
      if (url.pathname === '/planner/edit/' && !url.searchParams.has('id'))
        return null;
      url.searchParams.delete('return');
      return url.pathname + url.search;
    } catch {
      return null;
    }
  }
  function recordPath(kind, id) {
    const dest = link(kind, id),
      back = returnRoute(location.pathname + location.search);
    return back && back !== dest
      ? dest + '&return=' + encodeURIComponent(back)
      : dest;
  }
  function recordLink(kind, id, label = 'Expand', icon = 'arrow-right') {
    const a = el('a');
    a.href = recordPath(kind, id);
    a.dataset.action = label;
    AppIcons.set(a, icon, label);
    a.classList.add('planner-icon');
    return a;
  }
  async function navigate(path) {
    if (typeof window.peaPlannerNavigate === 'function')
      return window.peaPlannerNavigate(path);
    location.assign(path);
    return true;
  }
  const today = () => PlannerFields.dateString(new Date());
  const plus = (d, n) =>
    PlannerFields.shift(d, n) ||
    (n < 0 ? PlannerFields.limits.minDate : PlannerFields.limits.maxDate);
  const opts = (values) => values.map((v) => ({ value: v, label: tr(v) }));
  async function save(r) {
    const result = await api('save', r);
    channel?.postMessage({ id: r.id });
    refresh();
    return result;
  }
  async function choose(kind) {
    const list = (await api('list')).records.filter((r) => r.kind === kind);
    return AppUI.choose(
      tr(kind === 'task' ? 'Task' : 'Project'),
      list.map((r) => ({ value: r.id, label: r.title })),
      '',
      { empty: tr('No records') }
    );
  }
  const navigation = {
    link,
    reminderLink,
    recordPath,
    recordLink,
    navigate,
    today,
    plus,
    opts,
  };
  const { mount, draftEditor } = createPlannerRecords({
    api,
    channel,
    views,
    refresh,
    save,
    controls,
    navigation,
  });
  const calendarPage = createPlannerCalendar({
    api,
    views,
    controls,
    navigation,
    save,
  });
  async function dateNote(id) {
    const current = await api('get_note_date', { id });
    await formDialog(
      'Show on Calendar',
      (form) => {
        const n = field(form, 'Date', 'date', current.day);
        return () => ({ id, day: n.value || null, expected: current.day });
      },
      (value) => api('note_date', value)
    );
  }
  // The common collection shell owns navigation on every Planner section.
  function collectionNavigation() {
    const nav = document.querySelector('.planner-section-nav');
    if (!nav) return;
    const path = location.pathname.split('/')[2] || 'notes';
    const section = ['reminders', 'calendar', 'tasks', 'projects'].includes(
      path
    )
      ? path
      : 'notes';
    const settings = document.getElementById('planner-settings');
    for (const b of nav.querySelectorAll('[data-planner-section]')) {
      if (path !== 'settings' && b.dataset.plannerSection === section)
        b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
      b.onclick = () => location.assign(b.dataset.route);
      AppUI.explain(b, b.dataset.faLabel, b.dataset.faLabel);
    }
    if (settings) {
      settings.onclick = () =>
        location.assign(ViewSettings.destination(settings.dataset.route));
      if (path === 'settings') settings.setAttribute('aria-current', 'page');
      AppUI.explain(
        settings,
        'Settings',
        'Change editor preferences and manage backups.'
      );
    }
    if (section === 'notes' && path !== 'settings') {
      const bar = document.querySelector('.planner-collection-toolbar');
      if (!bar) return;
      const scoped = new URLSearchParams(location.search);
      collectionCommands(
        'note',
        {
          'new-folder': async () => {
            const name = await AppUI.ask(tr('Folder name'), '', {
              title: 'New folder',
              maxLength: 100,
              confirmLabel: 'Save',
            });
            if (!name?.trim()) return;
            const folder = await AppUI.request('Planner', 'folder', {
              operation: 'add',
              kind: 'note',
              name: name.trim(),
            });
            location.assign(
              '/planner/?folder=' + encodeURIComponent(folder.id)
            );
          },
          new: () =>
            location.assign(
              '/planner/edit/' +
                (scoped.has('folder')
                  ? '?folder=' + encodeURIComponent(scoped.get('folder'))
                  : '')
            ),
          sort: async () => {
            const input = document.getElementById('sort');
            const value = await AppUI.choose(
              tr('Sort notes'),
              [
                { value: 'newest', label: tr('Recently edited') },
                { value: 'oldest', label: tr('Oldest') },
              ],
              input?.value || 'newest'
            );
            if (value === null) return;
            if (input) {
              input.value = value;
              input.dispatchEvent(new Event('change', { bubbles: true }));
            } else location.assign('/planner/?sort=' + value);
          },
          filter: () => filterNotes(scoped),
          search: async () => {
            const value = await AppUI.ask(
              tr('Search notes'),
              document.getElementById('search')?.value || scoped.get('q') || '',
              {
                title: 'Search notes',
                maxLength: 512,
                confirmLabel: 'Search',
              }
            );
            if (value === null) return;
            const query = new URLSearchParams(scoped);
            query.set('q', value.trim());
            location.assign('/planner/search/?' + query);
          },
        },
        bar
      );
      bar
        .querySelector('[data-collection-command=filter]')
        .toggleAttribute(
          'data-active-filter',
          scoped.has('folder') || scoped.has('tag') || scoped.has('scope')
        );
      bar
        .querySelector('[data-collection-command=search]')
        .toggleAttribute('data-active-filter', !!scoped.get('q'));
    }
  }
  async function filterNotes(scoped) {
    const { filters } = await api('note_filters');
    const chosen = await AppUI.choose(
      tr('Filter notes'),
      [
        { value: 'all', label: tr('All notes') },
        { value: 'pinned', label: tr('Pinned notes') },
        { value: 'unfiled', label: tr('Without folder') },
        { value: 'folders', label: tr('Folders') },
        ...filters.map((f) => ({ value: f.id, label: f.name })),
        { value: 'new', label: tr('New named filter') },
        ...(filters.length
          ? [{ value: 'delete', label: tr('Delete named filter') }]
          : []),
      ],
      scoped.get('filter') || scoped.get('scope') || 'all'
    );
    if (chosen === null) return;
    if (chosen === 'folders') return location.assign('/planner/folders/');
    const apply = (filter) => {
      const query = new URLSearchParams(scoped);
      query.delete('tag');
      query.delete('scope');
      query.delete('filter');
      if (chosen === 'all') query.delete('folder');
      if (filter) {
        query.set('tag', filter.tag);
        query.set('filter', filter.id);
      } else if (chosen !== 'all') {
        query.delete('folder');
        query.set('scope', chosen);
      }
      const path =
        location.pathname === '/planner/search/'
          ? '/planner/search/'
          : '/planner/';
      location.assign(path + '?' + query);
    };
    if (chosen === 'new') {
      return formDialog(
        'New named filter',
        (form) => {
          const name = field(form, 'Filter name', 'text', '');
          const tag = field(form, 'Tag', 'text', '');
          name.required = tag.required = true;
          name.maxLength = tag.maxLength = 100;
          return () => ({ name: name.value, tag: tag.value });
        },
        async (value) => {
          const saved = await api('note_filters', {
            operation: 'add',
            ...value,
          });
          apply(saved.filters.at(-1));
        }
      );
    }
    if (chosen === 'delete') {
      const id = await AppUI.choose(
        tr('Delete named filter'),
        filters.map((f) => ({ value: f.id, label: f.name }))
      );
      if (id && (await AppUI.ask(tr('Delete this filter?')))) {
        await api('note_filters', { operation: 'delete', id });
        if (scoped.get('filter') === id) {
          const query = new URLSearchParams(scoped);
          query.delete('tag');
          query.delete('filter');
          location.assign('/planner/?' + query);
        }
      }
      return;
    }
    apply(filters.find((f) => f.id === chosen));
  }
  collectionNavigation();
  /** Show the note policy only inside the admitted editor. Other entities retain their row menus. */
  function fingerprintButtons(kind, record) {
    if (window.mnmlLaptop || !window.PeaNative?.plannerFingerprintAvailable?.()) return [];
    if (kind === 'note' && !record.revision) return [];
    const op = record.fingerprint ? 'remove' : 'protect';
    const name = record.fingerprint ? 'Remove fingerprint protection' : 'Protect with fingerprint';
    const command = btn(name, /** Scrub cached previews before requesting protection. */ async () => {
      if (op === 'protect' && (kind === 'folder' || kind === 'note')) {
        // Purge pre-protection previews, details and tags. Keep pending deletion markers.
        await NotesLocal.clear('cache');
      }
      window.PeaNative.plannerFingerprint(op, kind, record.id);
    });
    AppIcons.set(command, 'fingerprint', name, true);
    return [command];
  }

  /** Render anonymous numbered targets outside search results, pickers and editor data. */
  function fingerprintRows(target, entries = []) {
    const native = window.PeaNative;
    if (native?.plannerUnlocked?.()) {
      const lock = btn('Lock now', /** Revoke the complete foreground session. */ () => native.plannerFingerprint('lock', '', ''));
      AppIcons.set(lock, 'fingerprint', 'Lock now', true);
      lock.classList.add('planner-protected');
      target.append(lock);
    }
    const labels = {folder: 'Protected folder',
                    project: 'Protected project', task: 'Protected task'};
    for (const entry of entries) {
      const label = tr(labels[entry.kind]) + ' · ' + entry.number;
      const button = btn(label, /** Request the matching native challenge. */ () => native.plannerFingerprint('unlock', entry.kind, entry.id));
      AppIcons.set(button, 'fingerprint', label, true);
      button.classList.add('planner-protected');
      button.setAttribute('aria-label', tr('Unlock with fingerprint') + ' · ' + label);
      button.disabled = !native?.plannerFingerprintAvailable?.();
      target.append(button);
    }
  }

  /** Build a Planner collection or editor from the current authorized projection. */
  async function page() {
    const target = document.getElementById('planner-content');
    if (!target) return;
    const section = location.pathname.split('/')[2],
      id = new URLSearchParams(location.search).get('id');

    document.getElementById('planner-title').textContent = tr(
      section[0].toUpperCase() + section.slice(1)
    );
    const draft = new URLSearchParams(location.search).get('new');
    if (
      (section === 'tasks' && ['checklist', 'board'].includes(draft)) ||
      (section === 'projects' && draft === 'project')
    ) {
      const kind = draft === 'project' ? 'project' : 'task',
        r = {
          id: crypto.randomUUID(),
          revision: 0,
          kind,
          title: '',
          ...(kind === 'task'
            ? {
                view: draft,
                states: draft === 'board' ? defaultStates : ['todo', 'done'],
                schedule_mode: 'items',
                items: [],
              }
            : { mode: 'pert', members: [], edges: [] }),
        };
      const list =
        kind === 'project'
          ? (await api('list')).records.filter((t) =>
              ['task', 'project'].includes(t.kind)
            )
          : [];
      let leaving = false;
      const editor = draftEditor(
        target,
        r,
        async (value) => {
          const folder = new URLSearchParams(location.search).get('folder');
          const saved = await save({ ...value, ...(folder ? { folder } : {}) });
          leaving = true;
          location.replace(link(kind, saved.id));
        },
        {
          projectTasks: list,
          day: PlannerFields.validCivil(
            new URLSearchParams(location.search).get('date')
          )
            ? new URLSearchParams(location.search).get('date')
            : '',
        }
      );
      async function leave(url) {
        if (editor.busy()) return;
        if (await AppUI.discard(editor.pending())) {
          leaving = true;
          location.assign(url);
        }
      }
      for (const b of document.querySelectorAll(
        '[data-planner-section],#planner-settings'
      ))
        b.onclick = () => leave(ViewSettings.destination(b.dataset.route));
      const home = document.querySelector('header a[href="/"]');
      if (home)
        home.onclick = (e) => {
          e.preventDefault();
          leave(home.href);
        };
      window.peaAppBack = () => {
        leave('/planner/');
        return true;
      };
      window.addEventListener('beforeunload', (e) => {
        if (!leaving && (editor.pending() || editor.busy())) {
          e.preventDefault();
          e.returnValue = '';
        }
      });
      return;
    }
    if (id) {
      let back =
        returnRoute(new URLSearchParams(location.search).get('return')) ||
        '/planner/' + section + '/';
      try {
        const source = new URL(document.referrer);
        if (
          source.origin === location.origin &&
          source.pathname.startsWith('/planner/') &&
          source.pathname + source.search !==
            location.pathname + location.search &&
          !source.searchParams.has('new')
        )
          back = source.pathname + source.search;
      } catch {}
      const exit = btn('Back', () => location.replace(back), 'arrow-left');
      document.querySelector('.notes-heading')?.prepend(exit);
      window.peaAppBack = () => {
        location.replace(back);
        return true;
      };
      mount(target, id, {
        kind:
          section === 'projects'
            ? 'project'
            : section === 'calendar'
              ? 'event'
              : 'task',
        full: true,
      });
      return;
    }
    if (section === 'calendar') {
      await calendarPage(target);
      return;
    }
    const kind = section === 'projects' ? 'project' : 'task';
    let epoch = 0;
    const filters =
      kind === 'task'
        ? [
            ['all', 'All'],
            ['open', 'To do'],
            ['done', 'Done'],
            ['checklist', 'Checklist'],
            ['board', 'Kanban'],
            ['secret', 'Secret'],
          ]
        : [
            ['all', 'All'],
            ['pert', 'PERT'],
            ['gert', 'GERT'],
            ['secret', 'Secret'],
          ];
    const tools = collectionTools(
      kind === 'task' ? 'Task views' : 'Project views',
      async () => {
        if (kind !== 'task') return filters;
        const records = (await api('list')).records.filter(
          (r) => r.kind === 'task'
        );
        const states = [
          ...new Set(records.flatMap((r) => r.item_states || [])),
        ].sort();
        return [
          ...filters,
          ...states.map((value) => [
            'item:' + value,
            tr('Item state') + ': ' + tr(PlannerFields.stateName(value)),
          ]),
        ];
      },
      'all',
      load,
      [
        ['date', 'Earliest date'],
        ['latest', 'Latest date'],
        ['title', 'Title'],
      ],
      kind
    );
    /** Keep protected placeholders outside sorted record data and filtered searches. */
    async function load() {
      const request = ++epoch,
        result = await api('list'),
        list = result.records.filter((r) => r.kind === kind);
      if (request !== epoch) return;
      const { q, filter, sort, scope, folder } = tools.state;
      const rows = list.filter(
        (r) =>
          (scope === 'all' ||
            (scope === 'pinned' && r.pinned) ||
            (scope === 'folder' && r.folder === folder)) &&
          r.title.toLocaleLowerCase().includes(q.toLocaleLowerCase()) &&
          (filter === 'all' ||
            (filter === 'secret' && (r.hidden || r.inherited_hidden)) ||
            (filter === 'open' && !r.done) ||
            (filter === 'done' && r.done) ||
            (filter.startsWith('item:') &&
              r.item_states?.includes(filter.slice(5))) ||
            filter === r.view ||
            filter === r.mode)
      );
      rows.sort((a, b) => {
        const x = a.start || a.deadline,
          y = b.start || b.deadline;
        const byDate =
          x && y
            ? x.localeCompare(y) * (sort === 'latest' ? -1 : 1)
            : x
              ? -1
              : y
                ? 1
                : 0;
        return (
          Number(b.pinned) - Number(a.pinned) ||
          (sort === 'title' ? 0 : byDate) ||
          a.title.localeCompare(b.title)
        );
      });
      target.replaceChildren();
      const protectedRows = !q && scope === 'all' && filter === 'all'
        ? (result.protected_records || []).filter(
            /** A protected child must also be unlockable from its parent collection. */
            r => r.kind === kind || (kind === 'project' && r.member)
          ) : [];
      fingerprintRows(target, protectedRows);
      if (!rows.length && !protectedRows.length)
        target.append(el('p', tr('No records'), 'planner-muted'));
      for (const r of rows) {
        const row = el('article', undefined, 'planner-row planner-record-row'),
          a = el('a', r.title);
        a.dataset.noTranslate = '';
        a.href = link(kind, r.id);
        a.prepend(
          AppIcons.svg(
            kind === 'project'
              ? 'layer-group'
              : r.view === 'board'
                ? 'table-cells-large'
                : 'list-ul'
          )
        );
        row.append(a);
        if (kind === 'task')
          row.append(el('small', r.completed + ' / ' + r.total));
        if (r.fingerprint) a.prepend(AppIcons.svg('fingerprint'));
        if (r.pinned) row.append(pinIcon());
        if (r.hidden || r.inherited_hidden) row.append(secretIcon());
        const actions = rowMenu(
          kind === 'task' ? 'Task actions' : 'Project actions',
          [
            ...fingerprintButtons(kind, r),
            pinButton(r.pinned, async (pinned) => {
              await api('collection', { kind, owner: r.id, pinned });
              await load();
            }),
            secretButton(r.hidden, async (hidden) => {
              await api('record_privacy', {
                id: r.id,
                revision: r.revision,
                hidden,
              });
              channel?.postMessage({ id: r.id });
              await load();
            }),
            btn(
              'Delete',
              async () => {
                const refs = window.mnmlLaptop
                  ? null
                  : await api('references', { id: r.id });
                if (
                  !(await AppUI.ask(
                    tr(
                      'Delete this record? Linked blocks will become unavailable.'
                    ) +
                      (refs
                        ? ' ' +
                          tr('Affected notes') +
                          ': ' +
                          refs.notes +
                          ' · ' +
                          tr('Affected projects') +
                          ': ' +
                          refs.projects
                        : '')
                  ))
                )
                  return;
                if (
                  r.kind === 'project' &&
                  (r.hidden || r.inherited_hidden) &&
                  !(await AppUI.ask(
                    tr(
                      'Deleting this secret project may reveal its members to a paired browser. Continue?'
                    )
                  ))
                )
                  return;
                await api('delete', {
                  id: r.id,
                  revision: r.revision,
                  confirm: true,
                });
                channel?.postMessage({ id: r.id });
                await load();
              },
              'trash-can'
            ),
          ]
        );
        row.append(actions);
        holdRow(row, a, actions);
        target.append(row);
      }
    }
    await load();
  }
  if (document.getElementById('planner-content'))
    page().catch(
      (e) =>
        (document.getElementById('planner-message').textContent = tr(e.message))
    );
  async function laptopSettings() {
    const cfg = await api('laptop_settings');
    await formDialog(
      'Laptop access',
      (form) => {
        const n = field(
          form,
          'Session duration (minutes)',
          'number',
          cfg.minutes
        );
        n.min = '1';
        n.max = '1440';
        n.step = '1';
        form.append(
          btn('Reset', () => {
            n.value = '60';
          })
        );
        return () => ({ minutes: n.valueAsNumber });
      },
      (value) => api('laptop_settings', value)
    );
  }
  async function notePrivacy(id) {
    const cfg = await api('note_privacy', { id });
    const v = await AppUI.choose(
      tr('Laptop visibility'),
      [
        { value: 'visible', label: tr('Visible') },
        { value: 'hidden', label: tr('Hidden from laptop') },
      ],
      cfg.hidden ? 'hidden' : 'visible'
    );
    if (v !== null) await api('note_privacy', { id, hidden: v === 'hidden' });
  }
  return {
    mount,
    draftEditor,
    calendarPage,
    choose,
    reminderLink,
    dateNote,
    refresh,
    laptopSettings,
    notePrivacy,
    fingerprintButtons,
    fingerprintRows,
    holdRow,
    secretButton,
    secretIcon,
    pinButton,
    pinIcon,
    collectionTools,
    collectionMeta,
  };
})();
