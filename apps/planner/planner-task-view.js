'use strict';

// Checklist, board and compact task renderers.
function createPlannerTaskView({ controls, navigation, editors }) {
  const el = AppUI.element;
  const { btn, menu, segments, stateSelector } = controls;
  const { recordPath } = navigation;
  const {
    setWorkflow,
    editWorkflow,
    legacySchedule,
    reminderButton,
    editItem,
    itemEntry,
  } = editors;
  const { defaultStates, stateName, workflow } = PlannerFields;
  function compactRecordTitle(kind, id, title) {
    const name = el('a', undefined, 'planner-compact-title');
    const caption = el('span', title);
    caption.dataset.noTranslate = '';
    name.href = recordPath(kind, id);
    name.dataset.action = 'Expand';
    name.append(caption, AppIcons.svg('arrow-right'));
    return name;
  }
  function compactTask(out, r, commit, active, ui, title, status) {
    const states = workflow(r),
      done = r.items.filter((i) => i.status === 'done').length;
    const header = el('div', undefined, 'planner-compact-header'),
      name = compactRecordTitle('task', r.id, r.title),
      progress = el('span', done + ' / ' + r.items.length, 'planner-progress');
    const toggle = btn(
      'Collapse',
      () => {
        ui.collapsed = !ui.collapsed;
        visibility();
      },
      'chevron-up'
    );
    toggle.classList.add('planner-compact-toggle');
    header.append(name, progress, toggle);
    title.replaceWith(header);
    const items = el('div', undefined, 'planner-compact-items');
    function visibility() {
      items.hidden = !!ui.collapsed;
      toggle.setAttribute('aria-expanded', String(!ui.collapsed));
      AppIcons.set(
        toggle,
        ui.collapsed ? 'chevron-down' : 'chevron-up',
        ui.collapsed ? 'Expand' : 'Collapse'
      );
    }
    const move = async (i, next, button) => {
      button.disabled = true;
      try {
        await commit({
          ...r,
          items: r.items.map((x) =>
            x.id === i.id ? { ...x, status: next } : x
          ),
          reminders: (r.reminders || []).map((b) =>
            next === 'done' && b.item === i.id ? { ...b, enabled: false } : b
          ),
        });
      } finally {
        button.disabled = !active;
      }
    };
    // Keep the note compact, even for hundreds of items. Full details and all
    // items remain available in the expanded task, without duplicating data.
    const limit = 3;
    for (const i of r.items.slice(0, limit)) {
      const row = el('div', undefined, 'planner-item planner-compact-row');
      row.dataset.itemId = i.id;
      const name = el(
        active ? 'button' : 'span',
        i.title,
        'planner-item-title'
      );
      name.dataset.noTranslate = '';
      if (active) {
        name.type = 'button';
        name.onclick = () => editItem(r, i, commit);
      }
      if (i.status === 'done') row.classList.add('planner-done');
      if (states.length === 2) {
        const label = el('label', undefined, 'planner-compact-check'),
          check = el('input');
        check.type = 'checkbox';
        check.checked = i.status === 'done';
        check.disabled = !active;
        check.setAttribute('aria-label', i.title);
        check.onchange = async () => {
          try {
            await move(i, check.checked ? 'done' : 'todo', check);
          } catch {
            check.checked = i.status === 'done';
          }
        };
        label.append(check);
        row.append(label);
      }
      row.append(name);
      if (states.length > 2) {
        const state = el(
          'span',
          tr(stateName(i.status)),
          'planner-compact-state'
        );
        row.append(state);
        const next = states[states.indexOf(i.status) + 1];
        if (active && next) {
          const advance = btn(
            stateName(next),
            () => move(i, next, advance),
            'chevron-right'
          );
          advance.dataset.move = 'next';
          row.append(advance);
        }
      }
      items.append(row);
    }
    if (r.items.length > limit) {
      const more = el(
        'a',
        '+' + (r.items.length - limit),
        'planner-compact-more'
      );
      more.href = recordPath('task', r.id);
      more.setAttribute('aria-label', tr('Expand'));
      items.append(more);
    }
    if (!active)
      items.append(
        el(
          'small',
          tr('Save the note to activate this block.'),
          'planner-muted'
        )
      );
    out.append(items);
    visibility();
  }
  function taskView(out, r, commit, active, full, ui) {
    out.classList.add('planner-task-dense');
    const states = workflow(r),
      top = el('div', undefined, 'planner-task-toolbar');
    if (!states.includes(ui.itemFilter)) ui.itemFilter = null;
    const applyItemFilter = () => {
      for (const row of out.querySelectorAll('.planner-item[data-item-state]'))
        row.hidden = !!ui.itemFilter && row.dataset.itemState !== ui.itemFilter;
    };
    const filterItems = async () => {
      const value = await AppUI.choose(
        tr('Filter items'),
        [
          { value: '', label: tr('All') },
          ...states.map((state) => ({
            value: state,
            label: tr(stateName(state)),
          })),
        ],
        ui.itemFilter || ''
      );
      if (value === null) return;
      ui.itemFilter = value || null;
      if (ui.itemFilter && r.view === 'board') {
        const selector = out.querySelector('.planner-board-tabs select');
        if (selector) {
          selector.value = ui.itemFilter;
          selector.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      applyItemFilter();
    };
    top.append(
      el(
        'p',
        r.items.filter((i) => i.status === 'done').length +
          ' / ' +
          r.items.length,
        'planner-progress'
      )
    );
    if (active) {
      const preset = segments(
        'Task view',
        [
          ['checklist', 'Checklist', 'list-ul'],
          ['board', 'Kanban', 'table-cells-large'],
        ],
        r.view,
        async (v) => {
          if (
            !(await setWorkflow(
              r,
              v === 'checklist'
                ? ['todo', 'done']
                : states.length > 2
                  ? states
                  : defaultStates,
              commit,
              ui
            ))
          )
            preset.value = r.view;
        }
      );
      top.append(
        preset,
        menu(
          'Task actions',
          btn('Workflow', () => editWorkflow(r, commit, ui), 'layer-group'),
          ...(full ? [btn('Filter items', filterItems, 'list')] : []),
          ...((r.reminders || []).some((b) => !b.item)
            ? [reminderButton(r, commit, null, !!ui.saved)]
            : []),
          ...(ui.recordActions || [])
        )
      );
    }
    out.append(top);
    if (active) {
      const legacy = legacySchedule(r, commit);
      if (legacy) out.append(legacy);
    }
    if (!active && !full)
      out.append(
        el('p', tr('Save the note to activate this block.'), 'planner-muted')
      );
    const items = el(
      'div',
      undefined,
      r.view === 'board' ? 'planner-board' : 'planner-checklist'
    );
    const changeStatus = async (i, status) => {
      const before = ui.board;
      ui.board = status;
      try {
        await commit(
          {
            ...r,
            items: r.items.map((x) => (x.id === i.id ? { ...x, status } : x)),
            reminders: (r.reminders || []).map((b) =>
              status === 'done' && b.item === i.id
                ? { ...b, enabled: false }
                : b
            ),
          },
          () => (ui.board = before)
        );
      } catch (e) {
        ui.board = before;
        throw e;
      }
    };
    function item(i) {
      const row = el('article', undefined, 'planner-item');
      row.dataset.itemId = i.id;
      row.dataset.itemState = i.status;
      row.hidden = !!ui.itemFilter && i.status !== ui.itemFilter;
      const name = el(
        active ? 'button' : 'span',
        i.title,
        'planner-item-title'
      );
      name.dataset.noTranslate = '';
      if (active) {
        name.type = 'button';
        name.onclick = () => editItem(r, i, commit);
      }
      const detail = el('div', undefined, 'planner-item-content');
      detail.append(name);
      // Details belong to the item editor, not every task row.
      if (i.body || i.start || i.deadline || i.duration)
        name.setAttribute('aria-description', tr('Edit item'));
      if (i.status === 'done') row.classList.add('planner-done');
      if (r.view === 'checklist') {
        const check = el('input'),
          target = el('label', undefined, 'planner-compact-check');
        check.type = 'checkbox';
        check.checked = i.status === 'done';
        check.disabled = !active;
        check.setAttribute('aria-label', i.title);
        check.onchange = async () => {
          check.disabled = true;
          try {
            await changeStatus(i, check.checked ? 'done' : 'todo');
          } catch {
            check.checked = i.status === 'done';
          } finally {
            check.disabled = !active;
          }
        };
        target.append(check);
        row.append(target);
      }
      row.append(detail);
      if (active) {
        const controls = el('div', undefined, 'planner-card-controls');
        const bell = reminderButton(r, commit, i, !!ui.saved),
          choices = [];
        if ((r.reminders || []).some((b) => b.item === i.id))
          controls.append(bell);
        else choices.push(bell);
        if (full)
          choices.push(
            ...[-1, 1].map((delta) =>
              btn(
                delta < 0 ? 'Move up' : 'Move down',
                async () => {
                  const values = r.items.slice(),
                    index = values.findIndex((x) => x.id === i.id),
                    j = index + delta;
                  if (j < 0 || j >= values.length) return;
                  [values[j], values[index]] = [values[index], values[j]];
                  await commit({ ...r, items: values });
                },
                delta < 0 ? 'arrow-up' : 'arrow-down'
              )
            ),
            btn('Delete', async () => {
              if (await AppUI.ask(tr('Delete this item?')))
                await commit({
                  ...r,
                  items: r.items.filter((x) => x.id !== i.id),
                  reminders: (r.reminders || []).filter((b) => b.item !== i.id),
                });
            })
          );
        if (r.view === 'board') {
          const index = states.indexOf(i.status),
            moves = el('div', undefined, 'planner-card-moves');
          for (const delta of [-1, 1]) {
            const target = states[index + delta];
            if (!target) continue;
            const b = btn(
              stateName(target),
              () => changeStatus(i, target),
              delta < 0 ? 'chevron-left' : 'chevron-right'
            );
            b.dataset.move = delta < 0 ? 'previous' : 'next';
            moves.append(b);
          }
          controls.prepend(moves);
          row.draggable = true;
          row.addEventListener('dragstart', (e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData(
              'application/x-mnml-item',
              JSON.stringify({ task: r.id, item: i.id })
            );
          });
        }
        if (choices.length) controls.append(menu('Item actions', ...choices));
        row.append(controls);
      }
      return row;
    }
    if (r.view === 'board') {
      const tabs = el('div', undefined, 'planner-board-tabs'),
        columns = el('div', undefined, 'planner-columns');
      const many = states.length > 8,
        groups = new Map(states.map((s) => [s, []]));
      for (const i of r.items) groups.get(i.status)?.push(i);
      const initial =
        ui.itemFilter || (states.includes(ui.board) ? ui.board : 'todo');
      if (many) items.classList.add('planner-many-states');
      function select(state) {
        if (ui.itemFilter && ui.itemFilter !== state) ui.itemFilter = null;
        ui.board = state;
        if (many) {
          columns.replaceChildren(column(state));
          columns.firstChild.dataset.selected = 'true';
        } else
          for (const col of columns.children)
            col.dataset.selected = String(col.dataset.status === state);
        applyItemFilter();
      }
      tabs.append(
        stateSelector(
          'Status',
          states.map((s) => [
            s,
            stateName(s) + ' (' + groups.get(s).length + ')',
          ]),
          initial,
          select
        )
      );
      function column(state) {
        const col = el('section', undefined, 'planner-column'),
          list = groups.get(state),
          label = tr(stateName(state)) + ' (' + list.length + ')';
        col.dataset.status = state;
        col.append(el('h3', label), ...list.map(item));
        if (active) {
          col.addEventListener('dragover', (e) => {
            if (e.dataTransfer.types.includes('application/x-mnml-item')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }
          });
          col.addEventListener('drop', async (e) => {
            e.preventDefault();
            try {
              const d = JSON.parse(
                  e.dataTransfer.getData('application/x-mnml-item')
                ),
                card = r.items.find((i) => i.id === d.item);
              if (d.task === r.id && card && card.status !== state)
                await changeStatus(card, state);
            } catch (error) {
              const status = out.querySelector('.planner-status');
              if (status) status.textContent = tr(error.message);
            }
          });
        }
        if (full && active) col.append(itemEntry(r, commit, state, ui));
        return col;
      }
      if (!many) columns.append(...states.map(column));
      columns.style.setProperty(
        '--planner-states',
        String(many ? 1 : states.length)
      );
      items.append(tabs, columns);
      select(initial);
    } else {
      items.append(...r.items.map(item));
      if (full && active) items.append(itemEntry(r, commit, 'todo', ui));
    }
    out.append(items);
  }

  return { compactRecordTitle, compactTask, taskView };
}
