'use strict';

// Record/item forms; mutations are supplied by the owning record view.
function createPlannerEditors({ controls, navigation }) {
  const el = AppUI.element;
  const { btn, field, formDialog, modal, stateSelector } = controls;
  const { navigate, reminderLink, opts } = navigation;
  const { stateName, workflow, validateStates, statesFromText } = PlannerFields;
  const scheduleFields = (form, record) =>
    PlannerFields.scheduleFields(form, record, field);
  async function setWorkflow(r, values, commit, ui) {
    validateStates(values);
    const removed = r.items.filter((i) => !values.includes(i.status));
    if (
      removed.length &&
      !(await AppUI.ask(tr('Move items in removed states to To do?')))
    )
      return false;
    const before = ui.board;
    ui.board = values.includes(before) ? before : 'todo';
    await commit(
      {
        ...r,
        states: values,
        view: values.length === 2 ? 'checklist' : 'board',
        items: r.items.map((i) =>
          values.includes(i.status) ? i : { ...i, status: 'todo' }
        ),
      },
      () => (ui.board = before)
    );
    return true;
  }
  function editWorkflow(r, commit, ui) {
    return formDialog(
      'Workflow',
      (form) => {
        const note = el(
            'p',
            tr(
              'To do and Done are fixed. Enter intermediate states, one per line, in their working order.'
            )
          ),
          n = el('textarea');
        n.value = workflow(r).slice(1, -1).join('\n');
        n.rows = 5;
        n.setAttribute('aria-label', tr('Intermediate states'));
        form.append(note, n);
        return () => statesFromText(n.value);
      },
      (values) => setWorkflow(r, values, commit, ui)
    );
  }
  function legacySchedule(r, commit) {
    const old =
      r.legacy_schedule ||
      (r.schedule_mode === 'legacy' &&
      [r.start, r.deadline, r.duration].some((v) => v != null)
        ? { start: r.start, deadline: r.deadline, duration: r.duration }
        : null);
    if (!old) return null;
    const box = el('div', undefined, 'planner-legacy-schedule');
    box.append(
      el(
        'small',
        tr('Previous task-level schedule') +
          ': ' +
          (old.start || '—') +
          ' → ' +
          (old.deadline || '—') +
          (old.duration
            ? ' · ' + old.duration.join(' / ') + ' ' + tr('days')
            : '')
      )
    );
    if (r.items.length)
      box.append(
        btn(
          'Assign to item',
          async () => {
            const id = await AppUI.choose(
              tr('Assign to item'),
              r.items.map((i) => ({ value: i.id, label: i.title }))
            );
            if (id == null) return;
            if (
              !(await AppUI.ask(
                tr(
                  "Replace this item's dates and duration with the previous task schedule?"
                )
              ))
            )
              return;
            await commit({
              ...r,
              schedule_mode: 'items',
              legacy_schedule: null,
              items: r.items.map((i) => (i.id === id ? { ...i, ...old } : i)),
            });
          },
          'calendar-days'
        )
      );
    return box;
  }
  function reminderButton(r, commit, item = null, openPage = false) {
    const existing = (r.reminders || []).find(
      (b) => (b.item || null) === (item?.id || null)
    );
    const finished =
      r.kind === 'task' &&
      ((r.items.length && r.items.every((i) => i.status === 'done')) ||
        item?.status === 'done');
    const button = btn(
      existing
        ? existing.enabled && !finished
          ? 'Reminder enabled'
          : 'Reminder disabled'
        : 'Reminder',
      async () => {
        if (openPage && !window.mnmlLaptop) {
          await navigate(reminderLink(r.id, existing?.id, item?.id, r.kind));
          return;
        }
        if (existing) {
          const action = await AppUI.choose(
            tr('Reminder'),
            opts(['Edit reminder', 'Delete reminder'])
          );
          if (action === null) return;
          if (action === 'Delete reminder') {
            if (await AppUI.ask(tr('Delete reminder?')))
              await commit({
                ...r,
                reminders: r.reminders.filter((b) => b.id !== existing.id),
              });
            return;
          }
        }
        const deadline = item?.deadline || (item ? null : r.deadline);
        const date = deadline ? new Date(deadline + 'T09:00:00') : null;
        const due =
          date && date.getTime() > Date.now()
            ? Math.floor(date.getTime() / 1000)
            : Math.ceil(Date.now() / 60000) * 60 + 300;
        await new Promise((resolve) =>
          ReminderEditor.open(
            existing || {
              type: 'reminder',
              id: crypto.randomUUID(),
              title: (item?.title || r.title || tr('Reminder')).slice(0, 100),
              description: '',
              due,
              repeat: 'once',
              minutes: 60,
              enabled: !finished,
            },
            async (value) => {
              await commit({
                ...r,
                reminders: [
                  ...(r.reminders || []).filter((b) => b.id !== existing?.id),
                  {
                    ...value,
                    enabled: !finished && value.enabled,
                    ...(item ? { item: item.id } : {}),
                  },
                ],
              });
              resolve();
            },
            resolve
          )
        );
      }
    );
    button.classList.add('planner-item-bell');
    return button;
  }
  // Card content belongs to the task revision, not a second Notes record.
  // Keep edits local to this dialog until Save; re-use the shared reminder form.
  function editItem(r, i, commit) {
    return modal(
      'Item',
      (body, d) => {
        const form = el('form', undefined, 'planner-card-editor'),
          heading = el('input'),
          content = el('textarea'),
          actions = el('div', undefined, 'planner-card-actions'),
          status = el('p', undefined, 'planner-status');
        let value = { ...i },
          reminders = (r.reminders || []).slice(),
          busy = false;
        const dates = el('details', undefined, 'planner-card-dates'),
          dateTitle = el('summary', tr('Dates and duration')),
          fields = el('div');
        dates.append(dateTitle, fields);
        const readDates = scheduleFields(fields, i);
        dates.open = false;
        heading.value = i.title;
        heading.placeholder = tr('Title');
        heading.setAttribute('aria-label', tr('Title'));
        heading.maxLength = 256;
        heading.required = true;
        content.value = i.body || '';
        content.placeholder = tr('Write something…');
        content.setAttribute('aria-label', tr('Item body'));
        content.rows = 3;
        content.maxLength = 16000;
        const dateSnapshot = () =>
          [...fields.querySelectorAll('input')].map((n) => n.value);
        const original = JSON.stringify([
          i.title,
          i.body || '',
          i.status,
          reminders,
          dateSnapshot(),
        ]);
        const snapshot = () =>
          JSON.stringify([
            heading.value,
            content.value,
            value.status,
            reminders,
            dateSnapshot(),
          ]);
        function move(next) {
          value = { ...value, status: next };
          if (next === 'done')
            reminders = reminders.map((b) =>
              b.item === i.id ? { ...b, enabled: false } : b
            );
          drawActions();
        }
        function drawActions() {
          actions.replaceChildren();
          actions.append(
            stateSelector(
              'Status',
              workflow(r).map((s) => [s, stateName(s)]),
              value.status,
              move
            )
          );
          const local = {
            ...r,
            items: r.items.map((x) =>
              x.id === i.id
                ? {
                    ...value,
                    title: heading.value || i.title,
                    deadline:
                      fields.querySelector(
                        'input[aria-label="' + tr('Deadline') + '"]'
                      )?.value || i.deadline,
                  }
                : x
            ),
            reminders,
          };
          actions.append(
            reminderButton(
              local,
              async (next) => {
                reminders = next.reminders;
                drawActions();
              },
              local.items.find((x) => x.id === i.id)
            )
          );
        }
        const saveButton = el('button');
        AppIcons.set(saveButton, 'check', 'Save');
        saveButton.type = 'submit';
        saveButton.classList.add('planner-primary');
        form.append(heading, actions, content, dates, status, saveButton);
        body.append(form);
        drawActions();
        fields.addEventListener('change', drawActions);
        heading.addEventListener('change', drawActions);
        form.onsubmit = async (e) => {
          e.preventDefault();
          if (busy) return;
          if (!heading.value.trim()) {
            status.textContent = tr('Invalid title');
            return;
          }
          busy = true;
          saveButton.disabled = true;
          try {
            const schedule = readDates(),
              scheduled =
                r.schedule_mode === 'items' ||
                schedule.start ||
                schedule.deadline ||
                schedule.duration ||
                'duration' in i;
            await commit({
              ...r,
              schedule_mode: scheduled ? 'items' : r.schedule_mode,
              items: r.items.map((x) =>
                x.id === i.id
                  ? {
                      ...value,
                      title: heading.value,
                      body: content.value,
                      ...(scheduled ? schedule : {}),
                    }
                  : x
              ),
              reminders,
            });
            d.close();
          } catch (error) {
            status.textContent = tr(error.message);
          } finally {
            busy = false;
            saveButton.disabled = false;
          }
        };
        d.addEventListener('cancel', (e) => {
          if (busy || snapshot() !== original) {
            e.preventDefault();
            if (!busy)
              AppUI.discard(true).then((ok) => {
                if (ok) d.close();
              });
          }
        });
      },
      { guarded: true }
    );
  }
  function editEvent(r, commit) {
    return formDialog(
      r.revision === 0 ? 'New event' : 'Event schedule',
      (form) => {
        const name =
          r.revision === 0 ? field(form, 'Title', 'text', r.title) : null;
        if (name) {
          name.required = true;
          name.maxLength = 256;
        }
        const start = field(form, 'Start date', 'date', r.start),
          end = field(form, 'End date', 'date', r.clock ? '' : r.deadline);
        const timed = field(form, 'Timed event', 'checkbox', '');
        timed.checked = !!r.clock;
        const d = r.clock ? new Date(r.clock.due * 1000) : null;
        const time = field(
          form,
          'Time',
          'time',
          d
            ? String(d.getHours()).padStart(2, '0') +
                ':' +
                String(d.getMinutes()).padStart(2, '0')
            : '09:00'
        );
        const length = field(
          form,
          'Duration (minutes)',
          'number',
          r.clock ? r.clock.seconds / 60 : 60
        );
        length.min = '1';
        length.max = '44640';
        length.step = '1';
        const l = el('label', tr('Repeat'), 'app-field'),
          repeat = el('select');
        for (const [v, label] of [
          ['once', 'Does not repeat'],
          ['daily', 'Every day'],
          ['weekly', 'Every week'],
          ['monthly', 'Every month'],
        ]) {
          const o = el('option', tr(label));
          o.value = v;
          repeat.append(o);
        }
        repeat.value = r.clock?.repeat || 'once';
        l.append(repeat);
        form.append(l);
        const until = field(
          form,
          'End recurrence on',
          'date',
          r.clock?.until
            ? new Date(r.clock.until * 1000).toLocaleDateString('sv-SE')
            : ''
        );
        const sync = () => {
          end.parentElement.hidden = timed.checked;
          for (const n of [time, length, repeat, until])
            n.parentElement.hidden = !timed.checked;
        };
        timed.onchange = sync;
        sync();
        return () => {
          if (!start.value) throw Error('Invalid event dates');
          if (!timed.checked)
            return {
              ...r,
              title: name ? name.value.trim() : r.title,
              start: start.value,
              deadline: end.value || null,
              clock: null,
            };
          const due = Math.floor(
              new Date(start.value + 'T' + time.value + ':00').getTime() / 1000
            ),
            seconds = length.valueAsNumber * 60;
          if (
            !PlannerFields.validEpoch(due) ||
            !Number.isInteger(seconds) ||
            seconds <= 0 ||
            !PlannerFields.validEpoch(due + seconds - 1)
          )
            throw Error('Invalid event interval');
          const clock = { due, seconds, repeat: repeat.value, minutes: 60 };
          if (until.value && repeat.value !== 'once') {
            clock.end = 'date';
            clock.until = Math.floor(
              new Date(until.value + 'T23:59:59').getTime() / 1000
            );
          }
          return {
            ...r,
            title: name ? name.value.trim() : r.title,
            start: start.value,
            deadline: null,
            clock,
          };
        };
      },
      commit
    );
  }
  function editGert(r, tasks, commit) {
    return formDialog(
      'GERT model',
      (form) => {
        const read = PlannerProjectUI.modelEditor(form, r, tasks);
        return () => ({ ...r, ...read(), mode: 'gert' });
      },
      commit
    );
  }
  function itemEntry(r, commit, status = 'todo', ui = {}) {
    const form = el('form', undefined, 'planner-item-entry'),
      n = el('input'),
      b = el('button');
    n.type = 'text';
    n.placeholder = tr('Add item');
    n.setAttribute('aria-label', tr('Add item'));
    n.maxLength = 256;
    n.required = true;
    n.value = ui.entryDraft?.[status] || '';
    n.oninput = () => {
      (ui.entryDraft ??= Object.create(null))[status] = n.value;
    };
    form.dataset.status = status;
    AppIcons.set(b, 'plus', 'Add item');
    b.type = 'submit';
    b.classList.add('planner-primary');
    form.append(n, b);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!n.value.trim() || b.disabled) return;
      b.disabled = true;
      const title = n.value;
      try {
        (ui.entryDraft ??= Object.create(null))[status] = '';
        await commit(
          {
            ...r,
            items: [
              ...r.items,
              {
                id: crypto.randomUUID(),
                title,
                status,
                ...(ui.day ? { start: ui.day, deadline: ui.day } : {}),
              },
            ],
          },
          () => (ui.entryDraft[status] = title)
        );
        n.value = '';
      } catch (e) {
        (ui.entryDraft ??= Object.create(null))[status] = title;
        const statusNode = form
          .closest('.planner-view')
          ?.querySelector('.planner-status');
        if (statusNode) statusNode.textContent = tr(e.message);
      } finally {
        b.disabled = false;
      }
    };
    return form;
  }

  return {
    setWorkflow,
    editWorkflow,
    legacySchedule,
    reminderButton,
    editItem,
    editEvent,
    editGert,
    itemEntry,
  };
}
