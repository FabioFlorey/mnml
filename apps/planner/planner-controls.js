'use strict';

// Shared Planner controls and context-menu behaviour.
function createPlannerControls(api) {
  const el = AppUI.element;
  const icons = {
    Previous: 'chevron-left',
    Next: 'chevron-right',
    Today: 'calendar-days',
    Close: 'xmark',
    Save: 'check',
    'Add item': 'plus',
    'Add task': 'plus',
    'Add member': 'plus',
    'Remove member': 'minus',
    'Add event': 'plus',
    New: 'plus',
    'Dates and duration': 'calendar-days',
    'Edit dates': 'calendar-days',
    Reminder: 'bell',
    'Reminder enabled': 'bell',
    'Reminder disabled': 'bell',
    Status: 'layer-group',
    'Edit item': 'ellipsis',
    Rename: 'pen',
    Delete: 'trash-can',
    Expand: 'expand',
    'Remove task': 'minus',
    Dependency: 'share-nodes',
    'Calculation method': 'layer-group',
    'GERT model': 'share-nodes',
    Checklist: 'list-ul',
    Kanban: 'table-cells-large',
    'Calendar view': 'calendar-days',
    Holidays: 'sun',
    Filter: 'list',
    Project: 'layer-group',
    Reset: 'rotate-left',
    'Hidden from laptop': 'mobile-screen',
    'Hide from laptop browser': 'mobile-screen',
    'Go to date': 'calendar-days',
    'Optional holiday': 'plus',
    'Edit holiday': 'pen',
    'Delete holiday': 'trash-can',
    Settings: 'gear',
    Notes: 'file-lines',
    Note: 'file-lines',
    Task: 'square-check',
    Event: 'calendar-days',
  };
  const btn = (name, fn, icon = icons[name], existing = null) => {
    const b = existing || el('button', tr(name));
    b.type = 'button';
    b.dataset.action = name;
    if (icon) {
      AppIcons.set(b, icon, name);
      b.classList.add('planner-icon');
      AppUI.explain(b, name, name);
    }
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        const status =
          b.closest('.planner-view')?.querySelector('.planner-status') ||
          document.getElementById('planner-message') ||
          document.getElementById('status') ||
          document.getElementById('message');
        if (status) AppUI.status(status, e.message);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  };
  const menu = (label, ...buttons) => AppUI.menu(tr(label), buttons);
  function segments(label, options, value, change) {
    const n = el('select');
    n.dataset.appControl = 'segments';
    n.setAttribute('aria-label', tr(label));
    for (const [v, t, icon] of options) {
      const o = el('option', tr(t));
      o.value = v;
      if (icon) o.dataset.icon = icon;
      n.append(o);
    }
    n.value = value;
    n.onchange = () =>
      Promise.resolve(change(n.value)).catch((e) => {
        const status =
          n.closest('.planner-view')?.querySelector('.planner-status') ||
          document.getElementById('planner-message') ||
          document.getElementById('status') ||
          document.getElementById('message');
        if (status) AppUI.status(status, e.message);
      });
    return n;
  }
  function holdRow(item, link, menu) {
    item.classList.add('planner-context-row');
    const summary = menu.querySelector('summary'),
      panel = menu.querySelector('.app-menu-panel');
    summary.hidden = true;
    summary.tabIndex = -1;
    link.setAttribute('aria-description', tr('Hold for contextual actions'));
    let press = null,
      timer = 0,
      suppress = 0;
    const stop = () => {
      clearTimeout(timer);
      press = null;
      delete item.dataset.holding;
    };
    const open = (x, y) => {
      if (!item.isConnected || document.querySelector('dialog[open]')) return;
      menu.open = true;
      const v = window.visualViewport,
        left = v?.offsetLeft || 0,
        top = v?.offsetTop || 0,
        w = v?.width || innerWidth,
        h = v?.height || innerHeight;
      panel.style.maxWidth = Math.max(0, w - 16) + 'px';
      panel.style.maxHeight = Math.max(44, h - 16) + 'px';
      const r = panel.getBoundingClientRect(),
        up = top + h - y - 8 < r.height && y - top > top + h - y;
      panel.style.left =
        Math.max(left + 8, Math.min(x - r.width, left + w - r.width - 8)) +
        'px';
      panel.style.top =
        Math.max(
          top + 8,
          Math.min(up ? y - r.height : y, top + h - r.height - 8)
        ) + 'px';
      panel.querySelector('button')?.focus({ preventScroll: true });
    };
    item.addEventListener('pointerdown', (e) => {
      if (menu.contains(e.target)) return;
      stop();
      if (!e.isPrimary || e.button !== 0) return;
      suppress = 0;
      item.dataset.holding = '';
      press = { x: e.clientX, y: e.clientY, id: e.pointerId };
      timer = setTimeout(() => {
        if (press) {
          const { x, y } = press;
          stop();
          suppress = performance.now() + 1200;
          open(x, y);
        }
      }, 500);
    });
    item.addEventListener('pointermove', (e) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10)
        stop();
    });
    for (const type of [
      'pointerup',
      'pointercancel',
      'pointerleave',
      'lostpointercapture',
    ])
      item.addEventListener(type, stop);
    item.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) stop();
      },
      { passive: true }
    );
    item.addEventListener('contextmenu', (e) => {
      if (menu.contains(e.target)) return;
      e.preventDefault();
      stop();
      suppress = performance.now() + 1200;
      if (!menu.open) open(e.clientX, e.clientY);
    });
    item.addEventListener('keydown', (e) => {
      if (
        !menu.contains(e.target) &&
        (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))
      ) {
        e.preventDefault();
        const r = link.getBoundingClientRect();
        open(r.right, r.bottom);
      }
    });
    item.addEventListener(
      'click',
      (e) => {
        if (menu.contains(e.target)) return;
        if (performance.now() < suppress) {
          e.preventDefault();
          e.stopImmediatePropagation();
          suppress = 0;
          return;
        }
        if (menu.open) {
          e.preventDefault();
          e.stopImmediatePropagation();
          menu.open = false;
          return;
        }
        // Explicit tag links retain their filtering behavior.
        if (!e.target.closest('a,button,input')) link.click();
      },
      true
    );
  }
  document.addEventListener(
    'scroll',
    (e) => {
      for (const menu of document.querySelectorAll(
        '.planner-context-row>.row-menu[open]'
      ))
        if (!menu.contains(e.target)) menu.open = false;
    },
    true
  );
  window.addEventListener('resize', () => {
    for (const menu of document.querySelectorAll(
      '.planner-context-row>.row-menu[open]'
    ))
      menu.open = false;
  });
  function secretButton(hidden, change) {
    return btn(hidden ? 'Unsecret' : 'Secret', () => change(!hidden), 'secret');
  }
  function pinButton(pinned, change) {
    return btn(pinned ? 'Unpin' : 'Pin', () => change(!pinned), 'thumbtack');
  }
  function pinIcon() {
    const n = el('span', undefined, 'planner-row-state');
    AppIcons.set(n, 'thumbtack', 'Pinned');
    n.setAttribute('role', 'img');
    return n;
  }
  function secretIcon() {
    const n = el('span', undefined, 'planner-row-state');
    AppIcons.set(n, 'secret', 'Secret');
    n.setAttribute('role', 'img');
    n.setAttribute('aria-description', tr('Hidden from laptop browser'));
    return n;
  }
  function rowMenu(label, buttons) {
    const n = menu(label, ...buttons);
    n.classList.add('row-menu');
    n.lastChild.classList.add('row-menu-panel');
    return n;
  }
  function collectionMeta({ folder, date, context }) {
    const meta = el('div', undefined, 'app-list-meta planner-collection-meta');
    if (folder || context)
      meta.append(
        el(
          'span',
          folder || context,
          folder ? 'planner-meta-folder' : 'planner-meta-context'
        )
      );
    if (date) meta.append(el('span', date, 'planner-meta-date'));
    meta.hidden = !meta.childElementCount;
    return meta;
  }

  // Every collection submenu begins with the same five real commands.
  // Stable command IDs are independent of localization and object names.
  function collectionCommands(kind, handlers) {
    const plural = kind + 's';
    const commands = [
      ['new-folder', 'New folder', 'folder-plus', 'New folder'],
      ['new', 'New ' + kind, 'file-circle-plus', 'New'],
      ['sort', 'Sort ' + plural, 'sort-notes', 'Sort'],
      ['filter', 'Filter ' + plural, 'list', 'Filter'],
      ['search', 'Search ' + plural, 'magnifying-glass', 'Search'],
    ];
    return commands.map(([key, label, icon, action]) => {
      const button = btn(label, handlers[key], icon);
      button.dataset.collectionCommand = key;
      button.dataset.action = action;
      return button;
    });
  }

  // Section-specific controls share the same header and dialog grammar.
  function collectionTools(
    label,
    filters,
    initial,
    refresh,
    sorts,
    kind,
    options = {}
  ) {
    const state = {
      filter: initial,
      sort: sorts[0][0],
      q: '',
      scope: 'all',
      folder: null,
      folderName: '',
    };
    const chooseValue = async (title, values, key) => {
      const v = await AppUI.choose(
        tr(title),
        values.map(([value, label]) => ({ value, label: tr(label) })),
        state[key]
      );
      if (v !== null) {
        state[key] = v;
        await refresh();
      }
    };
    const chooseScope = async (scope) => {
      state.scope = scope;
      state.folder = null;
      state.folderName = '';
      sync();
      await refresh();
    };
    const newFolder = async () => {
      const name = await AppUI.ask(tr('Folder name'), '', {
        title: 'New folder',
        maxLength: 100,
        confirmLabel: 'Save',
      });
      if (!name?.trim()) return;
      const created = await AppUI.request('Planner', 'folder', {
        operation: 'add',
        kind,
        name: name.trim(),
      });
      state.scope = 'folder';
      state.folder = created.id;
      state.folderName = name.trim();
      state.q = '';
      state.filter = initial;
      sync();
      await refresh();
    };
    const create = () => {
      if (options.create) return options.create(state.folder);
      const suffix =
        state.scope === 'folder' && state.folder
          ? '&folder=' + encodeURIComponent(state.folder)
          : '';
      const path = {
        reminder: 'reminders/?new=1',
        project: 'projects/?new=project',
        task: 'tasks/?new=checklist',
      }[kind];
      if (path) location.assign('/planner/' + path + suffix);
    };
    const sort = () => chooseValue('Sort', sorts, 'sort');
    const sortDates = () =>
      chooseValue(
        'Sort',
        sorts.filter(([value]) => value !== 'title'),
        'sort'
      );
    const filter = async () =>
      chooseValue(
        'Filter',
        typeof filters === 'function' ? await filters() : filters,
        'filter'
      );
    const search = () =>
      formDialog(
        'Search',
        (form) => {
          const input = field(form, 'Search', 'search', state.q);
          input.maxLength = 512;
          return () => input.value.trim();
        },
        async (q) => {
          state.q = q;
          await refresh();
        }
      );
    const commands = collectionCommands(kind, {
      'new-folder': newFolder,
      new: create,
      sort: sortDates,
      filter,
      search,
    });
    const n = menu(label, ...commands);
    n.classList.add('planner-section-menu');
    const bar = document
      .getElementById('planner-collection-toolbar-template')
      .content.firstElementChild.cloneNode(true);
    const nav = document.querySelector('.planner-section-nav');
    const heading = document.querySelector('.notes-heading h1');
    const baseTitle = heading?.textContent;
    if (!options.detached) document.querySelector('.notes-heading')?.append(n);
    const folderMenu = async () => {
      const folders = (await api('folders', { kind })).folders;
      const value = await AppUI.choose(
        tr('Folders'),
        [
          { value: 'unfiled', label: tr('Unfiled') },
          ...folders.map((f) => ({ value: f.id, label: f.name })),
          { value: 'new', label: tr('Add folder') },
          { value: 'move', label: tr('Move to folder') },
          { value: 'manage', label: tr('Folder actions') },
        ],
        state.folder || ''
      );
      if (value === null) return;
      if (value === 'new') return newFolder();
      if (value === 'manage') {
        const id = await AppUI.choose(
          tr('Folders'),
          folders.map((f) => ({ value: f.id, label: f.name })),
          state.folder || ''
        );
        if (id === null) return;
        const f = folders.find((f) => f.id === id);
        const op = await AppUI.choose(tr('Folder actions'), [
          { value: 'rename', label: tr('Rename') },
          { value: 'delete', label: tr('Delete') },
        ]);
        if (op === 'rename') {
          const name = await AppUI.ask(tr('Folder name'), f.name, {
            title: 'Rename folder',
            maxLength: 100,
            confirmLabel: 'Save',
          });
          if (name?.trim()) {
            await AppUI.request('Planner', 'folder', {
              operation: 'rename',
              kind,
              id,
              name,
            });
            if (state.folder === id) state.folderName = name.trim();
          }
        } else if (
          op === 'delete' &&
          (await AppUI.ask(tr('Its contents will become unfiled.'), null, {
            title: 'Delete folder',
            confirmLabel: 'Delete',
          }))
        ) {
          await AppUI.request('Planner', 'folder', {
            operation: 'delete',
            kind,
            id,
          });
          if (state.folder === id) {
            state.folder = null;
            state.folderName = tr('Unfiled');
          }
        }
        sync();
        await refresh();
        return;
      }
      if (value === 'move') {
        const rows =
          kind === 'reminder'
            ? (await AppUI.request('Planner', 'reminders', {})).reminders
            : (await api('list')).records.filter((r) => r.kind === kind);
        const id = await AppUI.choose(
          tr('Move to folder'),
          rows.map((r, i) => ({
            value: String(i),
            label: r.title || r.note_title,
          })),
          ''
        );
        if (id === null) return;
        const r = rows[Number(id)];
        const folder = await AppUI.choose(
          tr('Folders'),
          [
            { value: '', label: tr('Unfiled') },
            ...folders.map((f) => ({ value: f.id, label: f.name })),
          ],
          r.folder || ''
        );
        if (folder !== null) {
          await api('collection', {
            kind,
            owner: kind === 'reminder' ? r.note_id : r.id,
            ...(kind === 'reminder' ? { id: r.id } : {}),
            folder: folder || null,
          });
          await refresh();
        }
        return;
      }
      state.scope = 'folder';
      state.folder = value === 'unfiled' ? null : value;
      state.folderName =
        value === 'unfiled'
          ? tr('Unfiled')
          : folders.find((f) => f.id === value)?.name || '';
      sync();
      await refresh();
    };
    const shortcuts = {
      list: ['List', () => chooseScope('all'), 'list'],
      pinned: ['Pinned', () => chooseScope('pinned'), 'thumbtack'],
      folders: ['Folders', folderMenu, 'folder'],
      new: ['New', create, 'file-circle-plus'],
      sort: ['Sort', sort, 'sort-notes'],
    };
    const controls = [...bar.querySelectorAll('[data-collection-action]')].map(
      (button) => btn(...shortcuts[button.dataset.collectionAction], button)
    );
    const calendarScope = options.detached
      ? controls
          .slice(0, 3)
          .map((button) => btn(...shortcuts[button.dataset.collectionAction]))
      : [];
    function sync() {
      if (!options.detached && heading && baseTitle)
        heading.textContent = state.folderName
          ? baseTitle + ' / ' + state.folderName
          : baseTitle;
      controls[2].setAttribute(
        'aria-label',
        state.folderName
          ? tr('Folders') + ': ' + state.folderName
          : tr('Folders')
      );
      for (const [i, b] of controls.entries()) {
        if (i < 3)
          b.setAttribute(
            'aria-pressed',
            String(state.scope === ['all', 'pinned', 'folder'][i])
          );
      }
    }
    function showToolbar(show) {
      bar.hidden = !show;
      for (const button of calendarScope) button.hidden = show;
    }
    if (options.detached) {
      n.lastChild.append(...calendarScope);
      showToolbar(false);
    }
    nav?.after(bar);
    sync();
    return { state, menu: n, bar, showToolbar, chooseScope };
  }
  function stateSelector(label, values, value, change) {
    const n = segments(label, values, value, change);
    if (values.length > 3) delete n.dataset.appControl;
    return n;
  }
  function field(form, name, type, value) {
    if (type === 'checkbox') {
      const { row, input } = AppUI.switchField(name, { classes: 'app-field' });
      input.value = value ?? '';
      form.append(row);
      return input;
    }
    const l = el('label', tr(name), 'app-field'),
      n = el('input');
    n.type = type;
    if (type === 'date') {
      n.min = PlannerFields.limits.minDate;
      n.max = PlannerFields.limits.maxDate;
    }
    n.value = value ?? '';
    n.setAttribute('aria-label', tr(name));
    l.append(n);
    form.append(l);
    return n;
  }
  function modal(title, draw, { guarded = false } = {}) {
    return new Promise((resolve) => {
      const d = el('dialog');
      d.className = 'planner-dialog';
      d.setAttribute('aria-label', tr(title));
      const h = el('div', undefined, 'app-dialog-head');
      h.append(
        el('h2', tr(title)),
        btn('Close', () => {
          if (d.dispatchEvent(new Event('cancel', { cancelable: true })))
            d.close();
        })
      );
      d.append(h);
      const body = el('div', undefined, 'planner-view'),
        status = el('p', undefined, 'planner-status');
      status.setAttribute('role', 'status');
      body.append(status);
      d.append(body);
      const opener = document.activeElement;
      d.addEventListener(
        'close',
        () => {
          d.remove();
          if (opener?.isConnected) opener.focus();
          resolve();
        },
        { once: true }
      );
      document.body.append(d);
      if (!guarded) AppUI.lightDismiss(d);
      d.showModal();
      Promise.resolve()
        .then(() => draw(body, d))
        .catch((e) => (status.textContent = tr(e.message)));
    });
  }
  function formDialog(title, draw, commit) {
    return modal(title, (body, d) => {
      const form = el('form'),
        read = draw(form),
        b = el('button');
      AppIcons.set(b, 'check', 'Save');
      b.classList.add('planner-primary');
      b.type = 'submit';
      form.append(b);
      body.append(form);
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (b.disabled) return;
        b.disabled = true;
        try {
          await commit(read());
          d.close();
        } catch (e) {
          body.querySelector('.planner-status').textContent = tr(e.message);
        } finally {
          b.disabled = false;
        }
      };
    });
  }

  return {
    btn,
    menu,
    segments,
    holdRow,
    secretButton,
    pinButton,
    pinIcon,
    secretIcon,
    rowMenu,
    collectionCommands,
    collectionMeta,
    collectionTools,
    stateSelector,
    field,
    modal,
    formDialog,
  };
}
