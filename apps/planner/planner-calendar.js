'use strict';

// Calendar navigation, day agenda and holiday configuration.
function createPlannerCalendar({ api, views, controls, navigation, save }) {
  const el = AppUI.element;
  const {
    btn,
    field,
    formDialog,
    menu,
    modal,
    segments,
    collectionTools,
    pinButton,
    secretButton,
    rowMenu,
    holdRow,
  } = controls;
  const { editEvent } = createPlannerEditors({ controls, navigation });
  const { link, reminderLink, today, plus } = navigation;
  async function holidaySettings() {
    const cfg = await api('holidays'),
      original = structuredClone(cfg.optional);
    await modal('Holidays', (body, d) => {
      const form = el('form'),
        regions = el('label', tr('Holidays'), 'app-field'),
        select = el('select');
      for (const [v, t] of [
        ['', 'Off'],
        ['IT', 'Italy'],
        ['IT-BR', 'Brindisi'],
        ['IT-MI', 'Milan'],
        ['IT-BR-MI', 'Brindisi + Milan'],
      ]) {
        const o = el('option', tr(t));
        o.value = v;
        select.append(o);
      }
      select.value = cfg.region;
      regions.append(select);
      form.append(regions);
      const rules = el('div'),
        top = el('div', undefined, 'planner-actions');
      top.append(
        el('h3', tr('Optional holidays')),
        btn('Optional holiday', () => editRule())
      );
      form.append(top, rules);
      let list = structuredClone(original);
      function draw() {
        rules.replaceChildren();
        for (const r of list) {
          const row = el('div', undefined, 'planner-row'),
            check = el('input');
          check.type = 'checkbox';
          check.checked = r.enabled;
          check.setAttribute('aria-label', r.title);
          check.onchange = () => (r.enabled = check.checked);
          const name = el('span', r.title);
          name.dataset.noTranslate = '';
          row.append(
            check,
            name,
            el(
              'small',
              r.kind === 'once'
                ? r.date
                : r.kind === 'annual'
                  ? String(r.day).padStart(2, '0') +
                    '/' +
                    String(r.month).padStart(2, '0')
                  : tr('Easter offset') + ' ' + r.offset
            ),
            menu(
              'Holiday actions',
              ...(r.kind === 'easter'
                ? []
                : [btn('Edit holiday', () => editRule(r))]),
              btn('Delete holiday', () => {
                list = list.filter((x) => x.id !== r.id);
                draw();
              })
            )
          );
          rules.append(row);
        }
      }
      function editRule(rule) {
        return formDialog(
          'Optional holiday',
          (f) => {
            const title = field(f, 'Title', 'text', rule?.title || '');
            title.required = true;
            title.maxLength = 256;
            let kind = rule?.kind || 'annual';
            const date = field(f, 'Date', 'date', rule?.date || today()),
              month = field(
                f,
                'Month',
                'number',
                rule?.month || Number(today().slice(5, 7))
              ),
              day = field(
                f,
                'Day',
                'number',
                rule?.day || Number(today().slice(8))
              );
            month.min = '1';
            month.max = '12';
            day.min = '1';
            day.max = '31';
            const sync = () => {
              date.parentElement.hidden = kind !== 'once';
              month.parentElement.hidden = day.parentElement.hidden =
                kind !== 'annual';
            };
            f.prepend(
              segments(
                'Holiday rule',
                [
                  ['annual', 'Annual'],
                  ['once', 'Once'],
                ],
                kind,
                (v) => {
                  kind = v;
                  sync();
                }
              )
            );
            sync();
            return () => ({
              id: rule?.id || crypto.randomUUID(),
              title: title.value,
              kind,
              enabled: rule?.enabled ?? true,
              ...(kind === 'once'
                ? { date: date.value }
                : { month: month.valueAsNumber, day: day.valueAsNumber }),
            });
          },
          async (value) => {
            list = rule
              ? list.map((x) => (x.id === rule.id ? value : x))
              : [...list, value];
            draw();
          }
        );
      }
      const save = el('button');
      AppIcons.set(save, 'check', 'Save');
      save.classList.add('planner-primary');
      save.type = 'submit';
      form.append(save);
      body.append(form);
      draw();
      form.onsubmit = async (e) => {
        e.preventDefault();
        save.disabled = true;
        try {
          await api('holidays', {
            region: select.value,
            optional: list,
            expected: original,
          });
          d.close();
        } catch (e) {
          body.querySelector('.planner-status').textContent = tr(e.message);
        } finally {
          save.disabled = false;
        }
      };
    });
  }
  async function calendarPage(target) {
    let selected = today(),
      month = selected.slice(0, 7) + '-01',
      mode = 'month',
      source = 'all',
      project = '',
      generation = 0;
    const controls = el('div', undefined, 'planner-calendar-head'),
      heading = el('output', undefined, 'planner-month'),
      content = el('section', undefined, 'planner-view'),
      dateInput = el('input');
    dateInput.type = 'date';
    dateInput.value = selected;
    dateInput.setAttribute('aria-label', tr('Date'));
    dateInput.hidden = true;
    dateInput.dataset.appControl = 'native';
    const setDay = (d) => {
      selected = d;
      month = d.slice(0, 7) + '-01';
      dateInput.value = d;
    };
    const step = (n) => {
      if (mode === 'month') {
        const next = PlannerFields.shiftMonth(month, n);
        if (next) {
          month = next;
          selected = null;
          dateInput.value = '';
        }
      } else setDay(plus(selected, n * (mode === 'week' ? 7 : 1)));
      return draw();
    };
    const returnToCalendar = () => {
      if (mode === 'events') {
        mode = 'month';
        modes.value = mode;
        modes.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      return draw();
    };
    const goDate = () =>
      formDialog(
        'Go to date',
        (form) => {
          const d = field(form, 'Date', 'date', selected || month);
          d.required = true;
          return () => d.value;
        },
        async (d) => {
          setDay(d);
          await returnToCalendar();
        }
      );
    const filter = () =>
      formDialog(
        'Filter',
        (form) => {
          let value = source;
          form.append(
            segments(
              'Filter',
              [
                ['all', 'All'],
                ['note', 'Note'],
                ['task', 'Task'],
                ['event', 'Event'],
                ['reminder', 'Reminder'],
              ],
              value,
              (v) => (value = v)
            )
          );
          return () => value;
        },
        async (v) => {
          source = v;
          await returnToCalendar();
        }
      );
    const projectFilter = async () => {
      const list = (await api('list')).records.filter(
        (r) => r.kind === 'project'
      );
      const v = await AppUI.choose(
        tr('Project'),
        [
          { value: '', label: tr('All') },
          ...list.map((r) => ({ value: r.id, label: r.title })),
        ],
        project
      );
      if (v !== null) {
        project = v;
        await returnToCalendar();
      }
    };
    controls.append(
      btn('Previous', () => step(-1)),
      heading,
      btn('Next', () => step(1))
    );
    const createEvent = async (folder = null, day = selected || month) => {
      const initial = {
        id: crypto.randomUUID(),
        revision: 0,
        kind: 'event',
        title: '',
        start: day,
        deadline: null,
        reminders: [],
      };
      await editEvent(initial, async (value) => {
        await save({ ...value, ...(folder ? { folder } : {}) });
        eventTools.state.filter = 'all';
        eventTools.state.q = '';
        if (!folder && eventTools.state.scope !== 'all')
          await eventTools.chooseScope('all');
        else await openEvents();
      });
    };
    const openEvents = async () => {
      mode = 'events';
      modes.value = 'events';
      modes.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const eventTools = !window.mnmlLaptop
      ? collectionTools(
          'Calendar actions',
          [
            ['all', 'All events'],
            ['all-day', 'All-day events'],
            ['timed', 'Timed events'],
            ['recurring', 'Recurring events'],
            ['secret', 'Secret'],
          ],
          'all',
          openEvents,
          [
            ['date', 'Earliest date'],
            ['latest', 'Latest date'],
          ],
          'event',
          { detached: true, create: createEvent }
        )
      : null;
    const actions = menu(
      'Calendar actions',
      ...(eventTools ? [...eventTools.menu.lastChild.children] : []),

      btn('Today', () => {
        setDay(today());
        return returnToCalendar();
      }),
      btn('Go to date', goDate),
      ...(!window.mnmlLaptop
        ? [
            btn('Holidays', async () => {
              await holidaySettings();
              await returnToCalendar();
            }),
          ]
        : []),
      btn('Filter calendar', filter, 'list'),
      btn('Project', projectFilter)
    );
    actions.classList.add('planner-section-menu');
    (window.mnmlLaptop
      ? target
      : document.querySelector('.notes-heading')
    )?.append(actions);
    const modes = segments(
      'Calendar view',
      [
        ['month', 'Month'],
        ['week', 'Week'],
        ['agenda', 'Agenda'],
        ...(!window.mnmlLaptop ? [['events', 'Events']] : []),
      ],
      mode,
      (v) => {
        if (v !== 'month' && v !== 'events' && !selected) setDay(month);
        mode = v;
        return draw();
      }
    );
    const bar = el('div', undefined, 'planner-calendar-modes');
    bar.append(modes);
    dateInput.onchange = () => {
      if (dateInput.value) {
        setDay(dateInput.value);
        draw().catch(error);
      }
    };
    target.append(controls, bar, dateInput, content);
    function error(e) {
      const n =
        document.getElementById('planner-message') ||
        document.getElementById('message');
      if (n) AppUI.status(n, e.message);
    }
    async function addOnDay(day) {
      const kind = await AppUI.choose(tr('New'), [
        { value: 'reminder', label: tr('Reminder'), icon: 'bell' },
        { value: 'task', label: tr('Task'), icon: 'square-check' },
        ...(!window.mnmlLaptop
          ? [{ value: 'event', label: tr('Event'), icon: 'calendar-days' }]
          : []),
      ]);
      if (kind == null) return;
      if (kind === 'event') return createEvent(null, day);
      if (window.mnmlLaptop) {
        await window.mnmlLaptop.createOnDay(kind, day);
        return;
      }
      location.assign(
        kind === 'reminder'
          ? '/planner/reminders/?new=1&date=' + day
          : '/planner/tasks/?new=checklist&date=' + day
      );
    }
    const weekday = (d) => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
    const format = (d, options) =>
      new Date(d + 'T12:00:00Z').toLocaleDateString(PeaLanguage.locale(), {
        ...options,
        timeZone: 'UTC',
      });
    async function drawEvents(epoch) {
      const records = (await api('list')).records.filter(
        (r) => r.kind === 'event'
      );
      if (epoch !== generation) return;
      const { scope, folder, filter, q, sort } = eventTools.state;
      const rows = records.filter(
        (r) =>
          (scope === 'all' ||
            (scope === 'pinned' && r.pinned) ||
            (scope === 'folder' && r.folder === folder)) &&
          r.title.toLocaleLowerCase().includes(q.toLocaleLowerCase()) &&
          (filter === 'all' ||
            (filter === 'all-day' && !r.clock) ||
            (filter === 'timed' && r.clock) ||
            (filter === 'recurring' &&
              r.clock?.repeat !== 'once' &&
              !!r.clock) ||
            (filter === 'secret' && r.hidden))
      );
      rows.sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          (a.start || '').localeCompare(b.start || '') *
            (sort === 'latest' ? -1 : 1) ||
          a.title.localeCompare(b.title)
      );
      content.replaceChildren();
      for (const r of rows) {
        const row = el(
          'article',
          undefined,
          'planner-row planner-record-row planner-event-row'
        );
        const a = el('a', r.title);
        a.dataset.noTranslate = '';
        a.href = link('event', r.id);
        a.prepend(AppIcons.svg('calendar-days'));
        row.append(
          a,
          el(
            'small',
            r.start +
              (r.deadline && r.deadline !== r.start ? ' – ' + r.deadline : '')
          )
        );
        const actions = rowMenu('Event actions', [
          pinButton(r.pinned, async (pinned) => {
            await api('collection', { kind: 'event', owner: r.id, pinned });
            await draw();
          }),
          secretButton(r.hidden, async (hidden) => {
            await api('record_privacy', {
              id: r.id,
              revision: r.revision,
              hidden,
            });
            await draw();
          }),
          btn('Delete', async () => {
            if (await AppUI.ask(tr('Delete this event?'))) {
              await api('delete', {
                id: r.id,
                revision: r.revision,
                confirm: true,
              });
              await draw();
            }
          }),
        ]);
        row.append(actions);
        holdRow(row, a, actions);
        content.append(row);
      }
      if (!rows.length)
        content.append(el('p', tr('No events'), 'planner-muted'));
    }
    async function draw() {
      const epoch = ++generation;
      controls.hidden = mode === 'events';
      eventTools?.showToolbar(mode === 'events');
      const title = document.getElementById('planner-title');
      if (title)
        title.textContent =
          mode === 'events'
            ? tr('Events') +
              (eventTools.state.folderName
                ? ' / ' + eventTools.state.folderName
                : '')
            : tr('Calendar');

      if (mode === 'events') return drawEvents(epoch);
      let start = selected,
        end = selected;
      heading.textContent = format(mode === 'month' ? month : selected, {
        month: 'long',
        year: 'numeric',
      });
      if (mode === 'month') {
        start = month;
        end = PlannerFields.monthEnd(month);
      }
      if (mode === 'week') {
        start = plus(selected, -weekday(selected));
        end = plus(start, 6);
      }
      const data = await api('calendar', { start, end });
      if (epoch !== generation) return;
      content.replaceChildren();
      const holidays = data.entries.filter((e) => e.kind === 'holiday');
      const entries = data.entries.filter(
        (e) =>
          e.kind !== 'holiday' &&
          (source === 'all' ||
            e.kind === source ||
            (source === 'reminder' && e.kind === 'snooze')) &&
          (!project ||
            e.project === project ||
            e.project_path?.includes(project))
      );
      const on = (list, d) => list.filter((e) => e.start <= d && e.end >= d);
      const agenda = el('section', undefined, 'planner-day-agenda');
      function showDay() {
        agenda.hidden = !selected;
        if (!selected) {
          agenda.replaceChildren();
          return;
        }
        const dayHead = el('div', undefined, 'planner-day-head');
        dayHead.append(
          el(
            'h3',
            format(selected, { weekday: 'long', day: 'numeric', month: 'long' })
          ),
          btn('New', () => addOnDay(selected))
        );
        agenda.replaceChildren(dayHead);
        for (const holiday of on(holidays, selected)) {
          const line = el('p', holiday.title, 'planner-holiday-name');
          line.dataset.noTranslate = '';
          agenda.append(line);
        }
        const dayEntries = on(entries, selected);
        for (const e of dayEntries) {
          const row = el('div', undefined, 'planner-row'),
            a = el('a', e.title);
          a.dataset.noTranslate = '';
          a.prepend(
            AppIcons.svg(
              e.kind === 'note'
                ? 'file-lines'
                : e.kind === 'task'
                  ? 'square-check'
                  : e.kind === 'event'
                    ? 'calendar-days'
                    : 'bell'
            )
          );
          a.href =
            e.kind === 'note'
              ? '/planner/edit/?id=' + encodeURIComponent(e.id)
              : ['reminder', 'snooze'].includes(e.kind)
                ? reminderLink(e.id, e.reminder_id)
                : link(e.kind, e.id) +
                  (e.item ? '&item=' + encodeURIComponent(e.item) : '');
          row.append(a);
          if (e.time)
            row.append(
              el(
                'small',
                new Date(e.time * 1000).toLocaleTimeString(
                  PeaLanguage.locale(),
                  { hour: '2-digit', minute: '2-digit' }
                ) +
                  (e.end_time
                    ? ' – ' +
                      new Date(e.end_time * 1000).toLocaleTimeString(
                        PeaLanguage.locale(),
                        { hour: '2-digit', minute: '2-digit' }
                      )
                    : '')
              )
            );
          agenda.append(row);
        }
        if (!dayEntries.length)
          agenda.append(el('p', tr('No entries'), 'planner-muted'));
      }
      if (mode !== 'agenda') {
        const grid = el('div', undefined, 'planner-calendar-grid');
        grid.dataset.mode = mode;
        grid.setAttribute('aria-label', heading.textContent);
        for (let i = 0; i < 7; i++) {
          const name = el(
            'small',
            new Date(Date.UTC(2026, 0, 5 + i, 12)).toLocaleDateString(
              PeaLanguage.locale(),
              { weekday: 'short', timeZone: 'UTC' }
            )
          );
          if (i >= 5) name.classList.add('muted');
          grid.append(name);
        }
        const offset = mode === 'month' ? weekday(start) : 0,
          cells = mode === 'month' ? 42 : 7;
        for (let i = 0; i < cells; i++) {
          const d = PlannerFields.shift(start, i - offset);
          if (!d || d < start || d > end) {
            grid.append(el('span', undefined, 'planner-empty-day'));
            continue;
          }
          const n = on(entries, d).length,
            h = on(holidays, d),
            b = btn(d.slice(8), () => {
              selected = d;
              dateInput.value = d;
              for (const cell of grid.querySelectorAll('button[data-day]'))
                cell.setAttribute(
                  'aria-pressed',
                  String(cell.dataset.day === selected)
                );
              showDay();
            });
          let held = null,
            timer = 0,
            releaseTimer = 0,
            consumed = false,
            queued = false;
          const stop = () => {
            clearTimeout(timer);
            held = null;
          };
          const showActions = () => {
            if (!queued) return;
            queued = false;
            clearTimeout(releaseTimer);
            if (b.isConnected) addOnDay(d).catch(error);
          };
          const queueActions = () => {
            if (queued) return;
            consumed = true;
            queued = true;
            // The release click must be consumed before a menu can appear
            // beneath the finger. Some WebViews omit that click after a hold.
            releaseTimer = setTimeout(showActions, 400);
          };
          b.addEventListener('pointerdown', (e) => {
            stop();
            clearTimeout(releaseTimer);
            queued = false;
            consumed = false;
            if (e.isPrimary && e.button === 0) {
              held = {
                x: e.clientX,
                y: e.clientY,
                id: e.pointerId,
                ready: false,
              };
              timer = setTimeout(() => {
                if (held) held.ready = true;
              }, 500);
            }
          });
          b.addEventListener('pointermove', (e) => {
            if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 10)
              stop();
          });
          b.addEventListener('pointerup', (e) => {
            const ready = held?.id === e.pointerId && held.ready;
            stop();
            if (ready) queueActions();
          });
          for (const event of ['pointercancel', 'pointerleave'])
            b.addEventListener(event, stop);
          b.addEventListener(
            'click',
            (e) => {
              if (consumed) {
                e.stopImmediatePropagation();
                e.preventDefault();
                if (queued) {
                  clearTimeout(releaseTimer);
                  releaseTimer = setTimeout(showActions, 0);
                }
              }
            },
            true
          );
          b.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            if (held) {
              held.ready = true;
              return;
            }
            if (!consumed) {
              queued = true;
              consumed = true;
              showActions();
            }
          });
          b.addEventListener('keydown', (e) => {
            if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              e.preventDefault();
              queued = true;
              consumed = true;
              showActions();
            }
          });
          b.dataset.day = d;
          b.setAttribute(
            'aria-label',
            format(d, { dateStyle: 'full' }) +
              (n ? ', ' + n + ' ' + tr('entries') : '') +
              (h.length ? ', ' + h.map((x) => x.title).join(', ') : '')
          );
          b.setAttribute('aria-pressed', String(d === selected));
          if (d === today()) b.setAttribute('aria-current', 'date');
          if (n) b.classList.add('has-events');
          if (weekday(d) >= 5 || h.length) b.classList.add('muted');
          const number = el('span', String(Number(d.slice(8))));
          b.replaceChildren(number);
          grid.append(b);
        }
        let pointer = null;
        grid.addEventListener('pointerdown', (e) => {
          if (e.isPrimary && e.button === 0)
            pointer = { x: e.clientX, y: e.clientY, id: e.pointerId };
        });
        grid.addEventListener('pointercancel', () => (pointer = null));
        grid.addEventListener('pointerup', (e) => {
          const p = pointer;
          pointer = null;
          if (!p || p.id !== e.pointerId) return;
          const dx = e.clientX - p.x,
            dy = e.clientY - p.y;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            grid.addEventListener(
              'click',
              (x) => {
                x.preventDefault();
                x.stopImmediatePropagation();
              },
              { once: true, capture: true }
            );
            step(dx < 0 ? 1 : -1).catch(error);
          }
        });
        content.append(grid);
      }
      content.append(agenda);
      showDay();
      if (data.truncated)
        content.append(
          el('p', tr('Too many occurrences; narrow the range'), 'planner-muted')
        );
    }
    views.add(() => draw().catch(error));
    await draw();
  }

  return calendarPage;
}
