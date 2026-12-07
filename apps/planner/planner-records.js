'use strict';

// Drafts, revisions, record lifecycle and shared record host.
function createPlannerRecords({
  api,
  channel,
  views,
  refresh,
  save,
  controls,
  navigation,
}) {
  const el = AppUI.element;
  const { btn, menu, modal, secretButton } = controls;
  const { link, recordLink, navigate } = navigation;
  const editors = createPlannerEditors({ controls, navigation });
  const { editEvent, reminderButton } = editors;
  const { compactRecordTitle, compactTask, taskView } = createPlannerTaskView({
    controls,
    navigation,
    editors,
  });
  const projectView = createPlannerProjectView({
    api,
    controls,
    navigation,
    editors,
    createTask,
  });
  // New records use the same editors as existing records, with local changes
  // until the user explicitly saves. A missing title is derived from content.
  function draftValue(r, input) {
    const entered = input.value.trim();
    const fallback = r.kind === 'task' ? r.items[0]?.title : null;
    return { ...r, title: entered || fallback || 'Untitled' };
  }
  function draftEditor(
    parent,
    initial,
    onSave,
    { projectTasks = [], day = '' } = {}
  ) {
    let r = initial,
      dirty = false,
      busy = false;
    const titleForm = el('form', undefined, 'planner-title-form'),
      input = el('input'),
      submit = el('button'),
      preview = el('section', undefined, 'planner-view'),
      status = el('p', undefined, 'planner-status');
    input.placeholder = tr('Title');
    input.setAttribute('aria-label', tr('Title'));
    input.maxLength = 256;
    AppIcons.set(submit, 'check', 'Save');
    submit.type = 'submit';
    submit.classList.add('planner-primary');
    titleForm.append(input, submit);
    status.setAttribute('role', 'status');
    parent.append(titleForm, status, preview);
    const ui = { day };
    function pending() {
      return (
        dirty ||
        input.value.trim() ||
        [...preview.querySelectorAll('.planner-item-entry input')].some((n) =>
          n.value.trim()
        )
      );
    }
    async function commit(value) {
      if (busy) throw Error('Saving');
      const focused = document.activeElement?.closest('.planner-item-entry');
      r = value;
      if (
        r.kind === 'task' &&
        r.items.length &&
        r.items.every((i) => i.status === 'done')
      )
        r = {
          ...r,
          reminders: (r.reminders || []).map((b) => ({ ...b, enabled: false })),
        };
      dirty = true;
      draw();
      if (focused)
        [...preview.querySelectorAll('.planner-item-entry')]
          .find((f) => f.dataset.status === focused.dataset.status)
          ?.querySelector('input')
          ?.focus({ preventScroll: true });
    }
    function draw() {
      preview.replaceChildren();
      if (r.kind === 'task') taskView(preview, r, commit, true, true, ui);
      else
        projectView(
          preview,
          r,
          projectTasks.filter((t) => r.members.includes(t.id)),
          null,
          commit,
          true,
          true,
          ui
        );
    }
    titleForm.onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      // Include text still in the inline entry box, without requiring an extra +.
      let value = r;
      if (r.kind === 'task') {
        const entries = [...preview.querySelectorAll('.planner-item-entry')]
          .map((f) => ({
            title: f.querySelector('input').value.trim(),
            status: f.dataset.status,
          }))
          .filter((x) => x.title);
        if (entries.length)
          value = {
            ...r,
            items: [
              ...r.items,
              ...entries.map((i) => ({
                ...i,
                id: crypto.randomUUID(),
                ...(day ? { start: day, deadline: day } : {}),
              })),
            ],
          };
      }
      if (
        !input.value.trim() &&
        !(value.items?.length || value.members?.length)
      ) {
        status.textContent = tr('Add content before saving');
        return;
      }
      busy = true;
      submit.disabled = true;
      try {
        await onSave(draftValue(value, input));
        dirty = false;
        input.value = '';
      } catch (e) {
        status.textContent = tr(e.message);
      } finally {
        busy = false;
        submit.disabled = false;
      }
    };
    ui.addDraftTask = (t) => {
      if (!projectTasks.some((x) => x.id === t.id)) projectTasks.push(t);
    };
    draw();
    return { pending: () => !!pending(), busy: () => busy };
  }
  async function createTask() {
    let result = null;
    await modal(
      'Task',
      (body, d) => {
        const editor = draftEditor(
          body,
          {
            id: crypto.randomUUID(),
            revision: 0,
            kind: 'task',
            title: '',
            view: 'checklist',
            states: ['todo', 'done'],
            schedule_mode: 'items',
            items: [],
          },
          async (value) => {
            result = await save(value);
            d.close();
          }
        );
        d.addEventListener('cancel', (e) => {
          if (editor.busy() || editor.pending()) {
            e.preventDefault();
            if (!editor.busy())
              AppUI.discard(true).then((ok) => {
                if (ok) d.close();
              });
          }
        });
      },
      { guarded: true }
    );
    return result;
  }
  function newRecord(notePath = '/planner/edit/', only = null) {
    return modal('New', (body, d) => {
      const actions = el('div', undefined, 'planner-new-grid');
      for (const [name, kind, view] of [
        ['Note', 'note'],
        ['Task', 'task', 'checklist'],
        ['Project', 'project'],
      ]) {
        if (only && kind !== only) continue;
        const b = btn(name, () => {
          d.close();
          if (kind === 'note') location.assign(notePath);
          else
            location.assign(
              '/planner/' +
                (kind === 'task' ? 'tasks' : 'projects') +
                '/?new=' +
                (view || kind)
            );
        });
        actions.append(b);
      }
      body.append(actions);
    });
  }
  function mount(
    parent,
    id,
    {
      kind,
      active = () => true,
      full = false,
      expanded = false,
      compact = false,
    } = {}
  ) {
    const out = el('section', undefined, 'planner-view');
    if (compact) out.classList.add('planner-compact');
    parent.append(out);
    let generation = 0,
      busy = false,
      stale = true,
      message = '';
    const ui = {};

    function showUnavailable(error) {
      stale = true;
      let status = out.querySelector(':scope > .planner-status');
      if (!status) {
        status = el('p', undefined, 'planner-status');
        status.setAttribute('role', 'status');
        out.prepend(status);
      }
      const explanation = tr(
        error?.transport ? 'Record unavailable offline' : 'Record unavailable'
      );
      status.hidden = false;
      status.textContent = [message, explanation].filter(Boolean).join(' · ');
      // Separate retry from the status text: other command error handlers
      // may update the status without accidentally removing recovery.
      let retry = out.querySelector(':scope > .planner-reload');
      if (!retry) {
        retry = btn('Refresh', load, 'rotate-right');
        retry.classList.add('planner-reload');
        status.after(retry);
      }
      // Preserve the existing editor and any draft, but prohibit mutations
      // against a revision that could not be refreshed.
    }

    async function load() {
      if (!out.isConnected) {
        views.delete(load);
        return;
      }
      if (busy) return;
      const epoch = ++generation;
      let data;
      try {
        data = await api('get', { id });
      } catch (error) {
        if (epoch === generation && out.isConnected) showUnavailable(error);
        return;
      }
      if (epoch !== generation || !out.isConnected) return;
      const r = data?.record;
      if (!r || (kind && r.kind !== kind)) {
        showUnavailable();
        return;
      }
      stale = false;
      if (ui.titleDraft === r.title) {
        ui.titleDraft = ui.titleBase = undefined;
      }
      const focus = document.activeElement,
        restoreFocus =
          focus &&
          out.contains(focus) &&
          focus.matches('input[type=text],input:not([type])');
      const entry = restoreFocus && focus.closest('.planner-item-entry');
      const caret = restoreFocus
        ? [focus.selectionStart, focus.selectionEnd]
        : null;
      const enabled = active(),
        status = el('p', message, 'planner-status');
      ui.saved = full;
      status.setAttribute('role', 'status');
      const title = el('h2', r.title);
      title.dataset.noTranslate = '';
      title.hidden = expanded && r.kind === 'task';
      out.replaceChildren(title, status);
      async function commit(value, onError) {
        if (busy || stale || !active()) {
          onError?.();
          const error = Error(
            busy
              ? 'Saving'
              : stale
                ? 'Record unavailable'
                : 'Record no longer editable'
          );
          if (stale) showUnavailable();
          else status.textContent = tr(error.message);
          throw error;
        }
        busy = true;
        ++generation; // Invalidate a read begun before this mutation.
        message = '';
        try {
          await save(value);
        } catch (error) {
          onError?.();
          message = tr(error.message);
          throw error;
        } finally {
          stale = true;
          busy = false;
          await load();
        }
      }
      if (full) {
        const titleForm = el('form', undefined, 'planner-title-form'),
          input = el('input'),
          saveTitle = el('button');
        input.value = ui.titleDraft ?? r.title;
        input.placeholder = tr('Title');
        input.setAttribute('aria-label', tr('Title'));
        input.maxLength = 256;
        input.required = true;
        AppIcons.set(saveTitle, 'check', 'Save title');
        saveTitle.type = 'submit';
        saveTitle.classList.add('planner-primary');
        saveTitle.hidden = input.value === r.title;
        const resetTitle = btn('Reset', () => {
          ui.titleDraft = ui.titleBase = undefined;
          input.value = r.title;
          saveTitle.hidden = resetTitle.hidden = true;
          if (stale) showUnavailable();
          else status.textContent = '';
        });
        resetTitle.hidden = saveTitle.hidden;
        input.oninput = () => {
          if (ui.titleDraft === undefined) ui.titleBase = r.title;
          ui.titleDraft = input.value === r.title ? undefined : input.value;
          if (ui.titleDraft === undefined) ui.titleBase = undefined;
          saveTitle.hidden = resetTitle.hidden = input.value === r.title;
        };
        titleForm.append(input, saveTitle, resetTitle);
        let submittingTitle = false;
        titleForm.onsubmit = async (event) => {
          event.preventDefault();
          if (
            submittingTitle ||
            !input.value.trim() ||
            input.value === r.title
          ) {
            return;
          }
          if (ui.titleBase !== undefined && ui.titleBase !== r.title) {
            status.textContent = tr('Record changed in another view');
            return;
          }
          const value = input.value;
          const base = r.title;
          ui.titleDraft = value;
          ui.titleBase = base;
          submittingTitle = true;
          input.disabled = saveTitle.disabled = resetTitle.disabled = true;
          try {
            await commit({ ...r, title: value }, () => {
              ui.titleDraft = value;
              ui.titleBase = base;
            });
          } catch (error) {
            // commit owns recovery and may already have replaced this form.
            if (titleForm.isConnected && !stale) {
              status.textContent = tr(error.message);
            }
          } finally {
            submittingTitle = false;
            input.disabled = saveTitle.disabled = resetTitle.disabled = false;
          }
        };
        title.replaceWith(titleForm);
        ui.recordActions = [
          ...(!window.mnmlLaptop
            ? [
                secretButton(r.hidden, async (hidden) => {
                  if (
                    r.kind === 'project' &&
                    !(await AppUI.ask(
                      tr(
                        r.hidden
                          ? 'Showing this project may reveal its visible tasks to a future paired browser.'
                          : 'Hiding this project also hides its tasks from a future paired browser.'
                      )
                    ))
                  )
                    return;
                  await commit({ ...r, hidden });
                }),
              ]
            : []),
          btn('Delete', async () => {
            if (stale || busy || !active()) {
              if (stale) showUnavailable();
              return;
            }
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
            if (r.kind === 'project') {
              const current = (await api('list')).records.find(
                (t) => t.id === r.id
              );
              if (
                (r.hidden || current?.inherited_hidden) &&
                !(await AppUI.ask(
                  tr(
                    'Deleting this secret project may reveal its members to a paired browser. Continue?'
                  )
                ))
              )
                return;
            }
            await api('delete', {
              id: r.id,
              revision: r.revision,
              confirm: true,
            });
            channel?.postMessage({ id: r.id });
            refresh();
            await navigate(link(r.kind, r.id).split('?')[0]);
          }),
        ];
      } else if (!expanded && !compact) out.append(recordLink(r.kind, id));
      if (compact && r.kind === 'task') {
        ui.active = active;
        compactTask(out, r, commit, enabled, ui, title, status);
        return;
      }
      if (compact && r.kind === 'project') {
        const row = el('div', undefined, 'planner-compact-header'),
          name = compactRecordTitle(r.kind, id, r.title);
        row.append(
          name,
          el(
            'span',
            data.tasks.filter((t) => t.done).length + ' / ' + data.tasks.length,
            'planner-progress'
          )
        );
        title.replaceWith(row);
        return;
      }

      if (r.kind === 'task') {
        const focusItem =
          full && !ui.focused
            ? r.items.find(
                (i) => i.id === new URLSearchParams(location.search).get('item')
              )
            : null;
        if (focusItem) ui.board = focusItem.status;
        taskView(out, r, commit, enabled, full, ui);
        if (full && !ui.focused) {
          const id = new URLSearchParams(location.search).get('item'),
            row = [...out.querySelectorAll('[data-item-id]')].find(
              (n) => n.dataset.itemId === id
            );
          if (row) {
            ui.focused = true;
            row.scrollIntoView({ block: 'center' });
            row
              .querySelector('.planner-item-title,button,input,summary')
              ?.focus({ preventScroll: true });
          }
        }
      } else if (r.kind === 'project')
        projectView(
          out,
          r,
          data.tasks,
          data.forecast,
          commit,
          enabled,
          full,
          ui
        );
      else if (r.kind === 'event') {
        out.append(
          el('p', (r.start || '—') + ' → ' + (r.deadline || '—')),
          menu(
            'Event actions',
            btn('Edit dates', () => editEvent(r, commit)),
            reminderButton(r, commit, null, !!ui.saved),
            ...(ui.recordActions || [])
          )
        );
      }
      if (restoreFocus && document.activeElement === document.body) {
        const target = entry
          ? [...out.querySelectorAll('.planner-item-entry')]
              .find((f) => f.dataset.status === entry.dataset.status)
              ?.querySelector('input')
          : out.querySelector('.planner-title-form input');
        if (target && target.offsetParent !== null) {
          target.focus({ preventScroll: true });
          if (caret) target.setSelectionRange(...caret);
        }
      }
    }
    views.add(load);
    queueMicrotask(load);
    return load;
  }

  return { mount, draftEditor, newRecord };
}
