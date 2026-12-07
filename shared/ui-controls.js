'use strict';

// Native backing-field revision ownership, choice and numeric controls.
function createUiControls(
  element,
  { dialogHead, presentDialog, choose },
  { explain }
) {
  // Existing select elements remain the source of truth for application
  // state, persistence, form submission and change handlers. They are never
  // presented as native dropdowns. Hidden backing selects already paired
  // with a bespoke visual selector are deliberately left alone.
  const managed = new WeakMap(),
    choosingFields = new WeakSet();
  function selectionLabel(n) {
    const explicit = n.getAttribute('aria-label');
    if (explicit) return explicit;
    const label = n.labels?.[0];
    if (label) {
      const copy = label.cloneNode(true);
      copy
        .querySelectorAll('select,input,button,.app-selection')
        .forEach((x) => x.remove());
      const text = copy.textContent.trim();
      if (text) return text;
    }
    return typeof tr === 'function' ? tr('Choose') : 'Choose';
  }
  function choiceOptions(n) {
    return [...n.options].map((o) => ({
      value: o.value,
      label: o.textContent,
      icon: o.dataset.icon || '',
      disabled: o.disabled || !!o.closest('optgroup[disabled]'),
    }));
  }
  function watchValue(n, key, refresh) {
    const p = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n), key);
    if (!p?.get || !p.set) return;
    Object.defineProperty(n, key, {
      configurable: true,
      get() {
        return p.get.call(this);
      },
      set(value) {
        p.set.call(this, value);
        refresh();
      },
    });
  }
  function trackControl(n, snapshot, paint = () => {}, keys = ['value']) {
    let signature,
      revision = 0;
    function refresh() {
      const next = JSON.stringify(snapshot()),
        changed = signature !== next;
      if (changed) {
        signature = next;
        revision++;
      }
      paint(changed);
      return revision;
    }
    managed.set(n, refresh);
    for (const key of keys) watchValue(n, key, refresh);
    n.addEventListener('input', refresh);
    n.addEventListener('change', refresh);
    refresh();
    return refresh;
  }
  function selectSnapshot(n) {
    return [
      choiceOptions(n),
      n.value,
      n.matches(':disabled'),
      n.hidden,
      n.isConnected,
    ];
  }
  function choiceAvailable(n, allowHidden = false) {
    return (
      n.isConnected &&
      !n.matches(':disabled') &&
      !(allowHidden
        ? n.parentElement?.closest('[hidden]')
        : n.closest('[hidden]'))
    );
  }
  function applyChoice(n, value, allowHidden = false) {
    if (
      !choiceAvailable(n, allowHidden) ||
      value === null ||
      !choiceOptions(n).some((o) => o.value === value && !o.disabled) ||
      n.value === value
    )
      return false;
    n.value = value;
    n.dispatchEvent(new Event('input', { bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  // Hidden domain-owned selects (e.g. RSS rule targets) use the same
  // revision and option checks but keep their specialized launcher.
  async function chooseField(
    n,
    title,
    {
      owner = null,
      allowHidden = false,
      empty = '',
      checkmark = false,
      opener = document.activeElement,
    } = {}
  ) {
    if (
      !choiceAvailable(n, allowHidden) ||
      choosingFields.has(n) ||
      (owner && !owner.open)
    )
      return false;
    const refresh =
      managed.get(n) ||
      trackControl(n, () => selectSnapshot(n), undefined, [
        'value',
        'selectedIndex',
      ]);
    choosingFields.add(n);
    const initial = refresh();
    try {
      const answer = await choose(title, choiceOptions(n), n.value, {
        empty,
        checkmark,
        fieldId: n.id,
        opener,
      });
      if (refresh() !== initial || (owner && !owner.open)) return false;
      return applyChoice(n, answer, allowHidden);
    } finally {
      choosingFields.delete(n);
    }
  }
  function attachSelect(n) {
    if (managed.has(n) || n.hidden || n.multiple) return;
    const box = element('span'),
      tabs = n.dataset.appControl === 'segments',
      label = selectionLabel(n);
    box.className =
      'app-selection ' + (tabs ? 'app-segments' : 'app-selection-launch');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    n.classList.add('app-select-backing');
    n.after(box);
    if (tabs && n.parentElement.matches('.settings-row'))
      n.parentElement.classList.add('app-segment-setting');
    function paint(changed) {
      if (!n.isConnected) return;
      const options = choiceOptions(n),
        disabled = n.matches(':disabled');
      box.hidden = n.hidden;
      if (!changed) return;
      if (tabs) {
        // Reuse focusable controls when only value/disabled state changes.
        if (
          box.children.length !== options.length ||
          options.some(
            (o, i) =>
              box.children[i]?.dataset.choice !== o.value ||
              box.children[i]?.dataset.choiceLabel !== o.label ||
              box.children[i]?.dataset.choiceIcon !== o.icon
          )
        ) {
          box.replaceChildren(
            ...options.map((o) => {
              const b = element('button', o.label);
              b.type = 'button';
              b.dataset.choice = o.value;
              b.dataset.choiceLabel = o.label;
              b.dataset.choiceIcon = o.icon;
              if (o.icon) AppIcons.set(b, o.icon, o.label);
              b.onclick = () => applyChoice(n, o.value);
              return b;
            })
          );
        }
        options.forEach((o, i) => {
          const b = box.children[i];
          b.disabled = disabled || o.disabled;
          b.setAttribute('aria-pressed', String(n.value === o.value));
        });
      } else {
        let b = box.firstElementChild;
        if (!b) {
          b = element('button', undefined, 'app-selection-button');
          b.type = 'button';
          b.setAttribute('aria-haspopup', 'dialog');
          b.onclick = () => chooseField(n, selectionLabel(n), { opener: b });
          box.append(b);
        }
        b.textContent = options.find((o) => o.value === n.value)?.label || '—';
        b.setAttribute('aria-label', label + ': ' + b.textContent);
        b.disabled = disabled || !options.length;
      }
    }
    trackControl(n, () => selectSnapshot(n), paint, ['value', 'selectedIndex']);
  }
  function attachDate(n) {
    if (managed.has(n) || n.hidden) return;
    const b = element(
      'button',
      undefined,
      'app-selection-button app-date-button'
    );
    b.type = 'button';
    b.setAttribute('aria-haspopup', 'dialog');
    n.classList.add('app-select-backing');
    n.after(b);
    const refresh = trackControl(
      n,
      () => [
        n.value,
        n.min,
        n.max,
        n.matches(':disabled'),
        n.hidden,
        n.isConnected,
      ],
      () => {
        b.textContent = n.value || '—';
        b.disabled = n.matches(':disabled');
        b.hidden = n.hidden;
        b.setAttribute('aria-label', selectionLabel(n) + ': ' + b.textContent);
      },
      ['value', 'valueAsNumber', 'valueAsDate']
    );
    b.onclick = async () => {
      if (!choiceAvailable(n) || choosingFields.has(n)) return;
      choosingFields.add(n);
      const initial = refresh();
      try {
        const answer = await calendar(selectionLabel(n), n.value, n.min, n.max);
        if (
          answer === null ||
          refresh() !== initial ||
          !choiceAvailable(n) ||
          (n.min && answer < n.min) ||
          (n.max && answer > n.max) ||
          answer === n.value
        )
          return;
        n.value = answer;
        n.dispatchEvent(new Event('input', { bubbles: true }));
        n.dispatchEvent(new Event('change', { bubbles: true }));
      } finally {
        choosingFields.delete(n);
      }
    };
  }
  function calendar(title, value, min = '', max = '') {
    return new Promise((resolve) => {
      const today = new Date(),
        date = value
          ? new Date(value + 'T12:00:00Z')
          : new Date(
              Date.UTC(
                today.getFullYear(),
                today.getMonth(),
                today.getDate(),
                12
              )
            ),
        month = new Date(date),
        dialog = element('dialog'),
        nav = element('div'),
        prev = element('button'),
        next = element('button'),
        caption = element('span'),
        grid = element('div');
      month.setUTCDate(1);
      dialog.className = 'app-choice-dialog app-calendar-dialog';
      dialog.setAttribute('aria-label', title);
      const { head } = dialogHead(dialog, title);
      prev.type = next.type = 'button';
      AppIcons.set(prev, 'chevron-left', 'Previous month');
      AppIcons.set(next, 'chevron-right', 'Next month');
      function step(n) {
        const candidate = new Date(month);
        candidate.setUTCMonth(candidate.getUTCMonth() + n);
        if (
          candidate.getUTCFullYear() >= 1 &&
          candidate.getUTCFullYear() <= 9999
        ) {
          month.setTime(candidate.getTime());
          draw();
        }
      }
      prev.onclick = () => step(-1);
      next.onclick = () => step(1);
      nav.className = 'app-calendar-nav';
      nav.append(prev, caption, next);
      grid.className = 'app-calendar-grid';
      let answer = null;
      function draw() {
        const locale =
          typeof PeaLanguage !== 'undefined' ? PeaLanguage.locale() : undefined;
        caption.textContent = month.toLocaleDateString(locale, {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        });
        grid.replaceChildren();
        prev.disabled =
          month.getUTCFullYear() === 1 && month.getUTCMonth() === 0;
        next.disabled =
          month.getUTCFullYear() === 9999 && month.getUTCMonth() === 11;
        const offset = (month.getUTCDay() + 6) % 7,
          last = new Date(month);
        last.setUTCMonth(last.getUTCMonth() + 1, 0);
        for (let i = 0; i < 7; i++) {
          const span = document.createElement('span'),
            d = new Date(month);
          d.setUTCDate(1 - offset + i);
          span.textContent = d.toLocaleDateString(locale, {
            weekday: 'narrow',
            timeZone: 'UTC',
          });
          grid.append(span);
        }
        for (let i = 0; i < offset; i++)
          grid.append(document.createElement('span'));
        for (let day = 1; day <= last.getUTCDate(); day++) {
          const d = new Date(month);
          d.setUTCDate(day);
          const key = d.toISOString().slice(0, 10),
            b = document.createElement('button');
          b.type = 'button';
          b.textContent = String(day);
          b.disabled = !!((min && key < min) || (max && key > max));
          b.dataset.day = key;
          if (d.getUTCDay() === 0 || d.getUTCDay() === 6)
            b.classList.add('muted');
          if (
            d.getUTCFullYear() === today.getFullYear() &&
            d.getUTCMonth() === today.getMonth() &&
            day === today.getDate()
          )
            b.setAttribute('aria-current', 'date');
          b.setAttribute('aria-pressed', String(key === value));
          b.setAttribute(
            'aria-label',
            d.toLocaleDateString(locale, { dateStyle: 'full', timeZone: 'UTC' })
          );
          b.onclick = () => {
            answer = key;
            dialog.close();
          };
          grid.append(b);
        }
      }
      draw();
      dialog.append(head, nav, grid);
      presentDialog(dialog, resolve, () => answer, { dismiss: true });
    });
  }
  if (typeof document !== 'undefined') {
    const selector = 'select:not([hidden]),input[type=date]:not([hidden])';
    function scan(root) {
      if (root.matches?.(selector))
        root.tagName === 'SELECT' ? attachSelect(root) : attachDate(root);
      for (const n of root.querySelectorAll?.(selector) || [])
        n.tagName === 'SELECT' ? attachSelect(n) : attachDate(n);
    }
    function init() {
      scan(document);
      // Native form resets update control state without invoking property
      // setters or firing input/change. Refresh after the default reset action.
      document.addEventListener(
        'reset',
        (e) => {
          const form = e.target;
          setTimeout(() => {
            if (!e.defaultPrevented)
              for (const n of form.elements || []) managed.get(n)?.();
          }, 0);
        },
        true
      );
      const observer = new MutationObserver((records) => {
        const dirty = new Set();
        for (const r of records) {
          const n = r.target.nodeType === 1 ? r.target : r.target.parentElement,
            source = n?.closest('select,input');
          if (source) {
            if (managed.has(source)) dirty.add(source);
            else if (source.matches(selector)) scan(source);
          }
          if (r.type === 'attributes' && n?.matches('fieldset'))
            for (const child of n.querySelectorAll('select,input'))
              if (managed.has(child)) dirty.add(child);
          if (r.type === 'childList')
            for (const a of r.addedNodes) if (a.nodeType === 1) scan(a);
        }
        for (const n of dirty) managed.get(n)?.();
      });
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
          'hidden',
          'disabled',
          'selected',
          'value',
          'label',
          'min',
          'max',
          'step',
        ],
      });
    }
    if (document.readyState === 'loading')
      document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }
  // Bounded numeric selector with exact custom entry, preserving backing field
  // and existing validation/change semantics. No writes on preview or cancel.
  function bounded(
    field,
    { title, presets, format = (n) => String(n), help = '', unit = '' }
  ) {
    field.hidden = true;
    field.setAttribute('aria-label', tr(title));
    const box = document.createElement('div');
    box.className = 'app-bounded';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', tr(title));
    const create = (icon, label) => {
      const b = document.createElement('button');
      b.type = 'button';
      if (icon) AppIcons.set(b, icon, label);
      return b;
    };
    const prev = create('chevron-left', 'Previous preset'),
      pick = create(),
      next = create('chevron-right', 'Next preset');
    pick.className = 'app-bounded-value';
    pick.setAttribute('aria-haspopup', 'dialog');
    box.append(prev, pick, next);
    field.after(box);
    const values = () =>
      [...new Set([...presets, field.valueAsNumber])]
        .filter((n) => Number.isFinite(n) && n >= +field.min && n <= +field.max)
        .sort((a, b) => a - b);
    const refresh = trackControl(
      field,
      () => [
        field.value,
        field.min,
        field.max,
        field.step,
        field.matches(':disabled'),
        field.isConnected,
      ],
      () => {
        const v = field.valueAsNumber,
          disabled = field.matches(':disabled');
        pick.textContent = Number.isFinite(v) ? format(v) : '—';
        pick.setAttribute('aria-label', tr(title) + ': ' + pick.textContent);
        pick.disabled = disabled;
        prev.disabled = disabled || !values().some((n) => n < v);
        next.disabled = disabled || !values().some((n) => n > v);
      },
      ['value', 'valueAsNumber']
    );
    function set(v) {
      if (
        !field.isConnected ||
        field.matches(':disabled') ||
        !Number.isInteger(v) ||
        v < +field.min ||
        v > +field.max ||
        v === field.valueAsNumber
      )
        return;
      field.value = String(v);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      refresh();
    }
    prev.onclick = () => {
      const v = values()
        .filter((n) => n < field.valueAsNumber)
        .at(-1);
      if (v !== undefined) set(v);
    };
    next.onclick = () => {
      const v = values().find((n) => n > field.valueAsNumber);
      if (v !== undefined) set(v);
    };
    let choosing = false;
    pick.onclick = async () => {
      if (choosing || !choiceAvailable(field, true)) return;
      choosing = true;
      const initial = refresh();
      try {
        const answer = await choose(
          tr(title),
          [
            ...values().map((n) => ({ value: String(n), label: format(n) })),
            { value: 'custom', label: tr('Custom') },
          ],
          field.value
        );
        if (
          answer === null ||
          refresh() !== initial ||
          !choiceAvailable(field, true)
        )
          return;
        if (answer !== 'custom') {
          set(Number(answer));
          return;
        }
        // A real numeric editor keeps invalid values editable until corrected.
        const d = element('dialog'),
          form = element('form'),
          label = element('label'),
          input = element('input'),
          ok = create('check', 'Confirm');
        d.className = 'app-choice-dialog app-bounded-custom';
        d.setAttribute('aria-label', tr(title));
        const { head } = dialogHead(d, tr(title));
        label.textContent =
          tr('Custom') +
          ' · ' +
          field.min +
          '–' +
          field.max +
          (unit ? ' ' + tr(unit) : '');
        input.type = 'number';
        input.inputMode = 'numeric';
        input.min = field.min;
        input.max = field.max;
        input.step = '1';
        input.required = true;
        input.value = field.value;
        label.append(input);
        ok.type = 'submit';
        form.append(head, label, ok);
        d.append(form);
        await new Promise((resolve) => {
          form.onsubmit = (e) => {
            e.preventDefault();
            if (
              !input.checkValidity() ||
              !Number.isInteger(input.valueAsNumber)
            )
              return;
            if (refresh() === initial && choiceAvailable(field, true))
              set(input.valueAsNumber);
            d.close();
          };
          presentDialog(d, resolve, () => null, { opener: pick });
          input.focus();
          input.select();
        });
      } finally {
        choosing = false;
        if (pick.isConnected) pick.focus({ preventScroll: true });
      }
    };
    if (help) {
      explain(pick, title, help);
      explain(prev, 'Previous preset', help);
      explain(next, 'Next preset', help);
    }
    return { refresh, box };
  }

  // The runtime twin of templates/switch.html: retain the real input,
  // native change events, validation, focus, and disabled/checked state.
  function switchField(text, { id = '', checked = false, classes = '' } = {}) {
    const row = element('label', undefined, ('app-switch ' + classes).trim());
    const input = element('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    if (id) input.id = id;
    input.checked = !!checked;
    const track = element('span', undefined, 'app-switch-track');
    track.setAttribute('aria-hidden', 'true');
    row.append(element('span', tr(text)), input, track);
    return { row, input };
  }

  return { chooseField, calendar, bounded, switchField };
}
