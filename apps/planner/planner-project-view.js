'use strict';

// Project member management and forecast rendering.
function createPlannerProjectView({
  api,
  controls,
  navigation,
  editors,
  createTask,
}) {
  const el = AppUI.element;
  const { btn, menu } = controls;
  const { recordPath } = navigation;
  const { editGert } = editors;
  function gantt(out, r, tasks, forecast) {
    PlannerProjectUI.gantt(out, r, tasks, forecast, (t) => {
      const a = el('a', t.title);
      a.href = recordPath(t.kind, t.id);
      return a;
    });
  }
  function projectView(out, r, tasks, forecast, commit, active, full, ui) {
    out.append(
      el(
        'p',
        tasks.filter((t) => t.done).length +
          ' / ' +
          tasks.length +
          ' ' +
          tr('Done'),
        'planner-progress'
      )
    );
    PlannerProjectUI.forecast(out, forecast, tasks);
    if (full && active) {
      const actions = el('div', undefined, 'planner-actions');
      actions.append(
        menu(
          'Project actions',
          btn('Add member', async () => {
            const records = (await api('list')).records,
              ancestors = records.find((t) => t.id === r.id)?.ancestors || [];
            const all = records.filter(
              (t) =>
                ['task', 'project'].includes(t.kind) &&
                t.id !== r.id &&
                !ancestors.includes(t.id) &&
                !r.members.includes(t.id)
            );
            const choice = await AppUI.choose(tr('Add member'), [
              { value: 'new', label: tr('New task') },
              ...all.map((t) => ({ value: t.id, label: t.title })),
            ]);
            if (choice === null) return;
            const selected =
              choice === 'new'
                ? await createTask()
                : all.find((t) => t.id === choice);
            const id = selected?.id;
            if (id) {
              if (
                (r.hidden ||
                  records.find((t) => t.id === r.id)?.inherited_hidden) &&
                !selected.hidden &&
                !selected.inherited_hidden &&
                !(await AppUI.ask(
                  tr(
                    'Adding a member to a secret project hides it from laptop access in all projects. Continue?'
                  )
                ))
              )
                return;
              ui.addDraftTask?.(selected);
              if (
                r.gert_model &&
                !(await AppUI.ask(
                  tr('Clear GERT model to change project membership?')
                ))
              )
                return;
              await commit({
                ...r,
                members: [...r.members, id],
                gert_model: null,
              });
            }
          }),
          btn('Remove member', async () => {
            const id = await AppUI.choose(
              tr('Remove member'),
              tasks.map((t) => ({ value: t.id, label: t.title }))
            );
            if (id !== null) {
              const current = (await api('list')).records.find(
                (t) => t.id === r.id
              );
              if (
                (r.hidden || current?.inherited_hidden) &&
                !(await AppUI.ask(
                  tr(
                    'Removing this member may reveal it to a paired browser. Continue?'
                  )
                ))
              )
                return;
              if (
                r.gert_model &&
                !(await AppUI.ask(
                  tr('Clear GERT model to change project membership?')
                ))
              )
                return;
              await commit({
                ...r,
                members: r.members.filter((i) => i !== id),
                edges: r.edges.filter((e) => !e.includes(id)),
                gert_model: null,
              });
            }
          }),
          btn('Dependency', async () => {
            const a = await AppUI.choose(
              tr('Predecessor'),
              tasks.map((t) => ({ value: t.id, label: t.title }))
            );
            if (a === null) return;
            const b = await AppUI.choose(
              tr('Successor'),
              tasks
                .filter((t) => t.id !== a)
                .map((t) => ({ value: t.id, label: t.title }))
            );
            if (b === null) return;
            const exists = r.edges.some((e) => e[0] === a && e[1] === b);
            if (exists && !(await AppUI.ask(tr('Remove dependency?')))) return;
            await commit({
              ...r,
              edges: exists
                ? r.edges.filter((e) => e[0] !== a || e[1] !== b)
                : [...r.edges, [a, b]],
            });
          }),
          btn('Calculation method', async () => {
            const mode = await AppUI.choose(
              tr('Calculation method'),
              [
                { value: 'pert', label: 'PERT' },
                { value: 'gert', label: 'GERT' },
              ],
              r.mode
            );
            if (mode === null || mode === r.mode) return;
            if (
              mode === 'pert' &&
              r.gert_model &&
              !(await AppUI.ask(
                tr(
                  'PERT uses only explicit dependencies, not GERT alternatives or loops. Continue?'
                )
              ))
            )
              return;
            if (mode === 'gert' && !r.gert_model) {
              await editGert(r, tasks, commit);
              return;
            }
            await commit({ ...r, mode });
          }),
          ...(r.mode === 'gert'
            ? [btn('GERT model', () => editGert(r, tasks, commit))]
            : []),
          ...(ui.recordActions || [])
        )
      );
      out.append(actions);
    }
    gantt(out, r, tasks, forecast, active);
  }

  return projectView;
}
