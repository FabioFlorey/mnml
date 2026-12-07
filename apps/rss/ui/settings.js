'use strict';

const RULE_SCOPES = { general: 'General', folder: 'Folder', feed: 'Feed' };
let ruleScopeView = 'general',
  ruleEditId = null;
const ruleLink = (kind, id) =>
  '/rss/settings/?rule_scope=' + kind + '&rule_target=' + id + '#manage-rules';
function ruleTargetName(r) {
  if (r.scope === 'folder') {
    const c = data.categories.find((c) => c.id === r.folder_id);
    return c ? folderPath(c) : 'Missing folder';
  }
  if (r.scope === 'feed') {
    const f = data.feeds.find((f) => f.id === r.feed_id);
    return f ? f.title + ' · ' + folderPath(f) : 'Missing feed';
  }
  return 'General';
}
function renderRules() {
  const list = $('rules');
  if (!list) return;
  list.replaceChildren();
  for (const button of $('rule-scopes').children)
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.scope === ruleScopeView)
    );
  const fieldNames = {
    all: 'All text',
    title: 'Title',
    body: 'Article text',
    link: 'Link',
    source: 'Source',
  };
  let lastTarget = null;
  const rules = (data.rules || [])
    .filter((r) => (r.scope || 'general') === ruleScopeView)
    .sort(
      (a, b) =>
        ruleTargetName(a).localeCompare(ruleTargetName(b)) || a.id - b.id
    );
  $('rss-rule-count').textContent =
    rules.length + ' ' + tr(rules.length === 1 ? 'rule' : 'rules');
  for (const r of rules) {
    const target = ruleTargetName(r);
    if (ruleScopeView !== 'general' && target !== lastTarget) {
      list.append(el('h3', target, 'rss-rule-target'));
      lastTarget = target;
    }
    const row = el('div', undefined, 'rss-feed-row rss-rule-row'),
      open = btn('', () => openRuleEditor(r));
    open.className = 'rss-rule-open';
    open.append(
      el('strong', r.keyword),
      el(
        'small',
        tr(r.kind === 'regex' ? 'Regex' : 'Keyword') +
          ' · ' +
          tr(fieldNames[r.field || 'all']) +
          ' · ' +
          tr(r.mode)
      )
    );
    open.setAttribute('aria-label', 'Edit rule ' + r.keyword);
    const remove = btn('DELETE', async () => {
      if (
        await AppUI.ask('Delete this rule?', null, {
          title: 'Delete rule',
          confirmLabel: 'Delete',
        })
      ) {
        await api('rule', { id: r.id, remove: true });
        await load();
      }
    });
    const menu = AppUI.menu(tr('Rule actions'), [
      btn('', () => openRuleEditor(r), 'pen', 'Edit rule'),
      remove,
    ]);
    menu.classList.add('rss-folder-menu', 'rss-rule-menu');
    menu.querySelector('summary').hidden = true;
    open.setAttribute('aria-description', tr('Hold for rule actions'));
    AppUI.holdAction(open, () => openFolderMenu(menu));
    row.append(open, menu);
    list.append(row);
  }
}
const RULE_CHOICES = {
  'rule-scope': 'Scope',
  'rule-target': 'Target',
  'rule-kind': 'Match',
  'rule-field': 'Field',
  'rule-mode': 'Action',
};
function syncRuleChoices() {
  for (const [id, title] of Object.entries(RULE_CHOICES)) {
    const field = $(id),
      button = document.querySelector('[data-choice="' + id + '"]');
    if (!field || !button) continue;
    const label =
      field.selectedOptions[0]?.textContent ||
      'Choose ' +
        (id === 'rule-target' ? $('rule-scope').value : title.toLowerCase());
    button.replaceChildren(el('span', label), AppIcons.svg('chevron-right'));
    button.setAttribute('aria-label', title + ': ' + label);
  }
  alertControls();
}
function updateRuleTargets(selected = null) {
  const scope = $('rule-scope').value,
    field = $('rule-target'),
    old = selected === null ? field.value : String(selected);
  $('rule-target-row').hidden = scope === 'general';
  $('rule-target-label').textContent = tr(RULE_SCOPES[scope] || 'Target');
  const rows =
    scope === 'folder'
      ? data.categories.map((c) => [c.id, folderPath(c)])
      : scope === 'feed'
        ? data.feeds.map((f) => [f.id, f.title + ' · ' + folderPath(f)])
        : [];
  field.replaceChildren(
    ...rows.map(([id, label]) => {
      const option = el('option', label);
      option.value = String(id);
      return option;
    })
  );
  field.value = rows.some(([id]) => String(id) === old) ? old : '';
  syncRuleChoices();
}
function openRuleEditor(r = null, preset = null) {
  if (!ready || $('rule-dialog').open) return;
  ruleEditId = r?.id ?? null;
  $('rule-form').reset();
  $('rule-title').textContent = tr(r ? 'Edit rule' : 'Add rule');
  $('rule-word').value = r?.keyword || '';
  $('rule-kind').value = r?.kind || 'keyword';
  $('rule-field').value = r?.field || 'all';
  $('rule-mode').value = r?.mode || 'hide';
  $('rule-scope').value = r?.scope || preset?.scope || ruleScopeView;
  updateRuleTargets(r?.folder_id ?? r?.feed_id ?? preset?.target ?? '');
  $('rule-status').textContent = '';
  const dialog = $('rule-dialog');
  dialog.append($('rss-alert-controls'));
  document.body.append(dialog);
  dialog.showModal();
  syncRuleChoices();
}
function openRuleChoice(id) {
  const field = $(id),
    owner = $('rule-dialog'),
    opener = document.querySelector('[data-choice="' + id + '"]');
  if (!field || !owner.open) return;
  const scope = $('rule-scope').value,
    title = tr(id === 'rule-target' ? RULE_SCOPES[scope] : RULE_CHOICES[id]);
  const empty = tr(
    scope === 'folder' ? 'No folders available.' : 'No feeds available.'
  );
  return AppUI.chooseField(field, title, {
    owner,
    opener,
    allowHidden: true,
    empty,
    checkmark: true,
  });
}
// A sectioned control panel. Keep existing preference IDs/API and save
// semantics; selectors are presentation, not a new settings schema.
const SETTINGS_SECTIONS = {
  refresh: ['Refresh', 'Choose when feeds refresh and which conditions apply.'],
  reading: ['Reading', 'Choose article appearance and reading behavior.'],
  storage: ['Storage', 'Manage article retention and the local image cache.'],
  filters: [
    'Filters',
    'Manage rules that hide, highlight or notify about articles.',
  ],
  data: ['Data', 'Export, restore or transfer RSS data and subscriptions.'],
};
const PREF_NUMBERS = {
  foreground: {
    title: 'While open',
    presets: [0, 1, 5, 15, 30, 60, 120, 360, 1440, 10080],
    unit: 'min',
    zero: 'Off',
    help: 'Refresh interval while browsing RSS. Off disables automatic refresh while open.',
  },
  background: {
    title: 'While closed',
    presets: [0, 15, 30, 60, 120, 360, 720, 1440, 10080],
    unit: 'min',
    zero: 'Off',
    help: 'Refresh when RSS is closed. Android background checks run no more often than every 15 minutes and may be delayed.',
  },
  retention: {
    title: 'Articles per feed',
    presets: [1, 50, 100, 250, 500, 1000, 2500, 5000, 10000],
    unit: 'articles',
    help: 'Limit the number of unbookmarked articles retained per feed. Bookmarked articles are protected.',
  },
  days: {
    title: 'Delete unbookmarked after',
    presets: [0, 7, 14, 30, 90, 180, 365, 730, 36500],
    unit: 'days',
    zero: 'Never',
    help: 'Remove older unbookmarked articles during refresh. Never disables the age limit.',
  },
  image_mb: {
    title: 'Image cache',
    presets: [0, 10, 20, 40, 80, 120, 160, 200],
    unit: 'MiB',
    help: 'Maximum disk space for downloaded images. Zero disables the image cache.',
  },
};
const PREF_TOGGLES = {
  adaptive: [
    'Adaptive intervals',
    'Check quiet feeds less often, without going below the chosen interval.',
  ],
  wifi_only: [
    'Background: Wi-Fi only',
    'Allow background refresh only on Wi-Fi.',
  ],
  charging_only: [
    'Background: charging only',
    'Allow background refresh only while charging.',
  ],
  auto_extract: [
    'Fetch full articles on open',
    'Try to load the full article when opening it. Off uses the feed content until requested.',
  ],
  dedup: [
    'Hide duplicate links',
    'Show one entry when several feeds contain the same article URL.',
  ],
  images: [
    'Remote images and icons',
    'Load remote article images and feed icons. Off reduces network use.',
  ],
};
let settingsSection = 'refresh',
  preferenceQueue = Promise.resolve(),
  prefFeedbackTimer = 0,
  confirmingPreference = false,
  prefFailure = false;
const pendingPreferences = new Map();
function selectSettingsSection(key) {
  if (!Object.hasOwn(SETTINGS_SECTIONS, key)) return;
  for (const menu of document.querySelectorAll('.rss-rule-menu[open]'))
    menu.open = false;
  settingsSection = key;
  $('rss-settings-title').textContent = tr(SETTINGS_SECTIONS[key][0]);
  for (const button of document.querySelectorAll(
    '.rss-settings-nav [data-section]'
  ))
    button.setAttribute('aria-pressed', String(button.dataset.section === key));
  for (const panel of document.querySelectorAll('[data-settings-panel]'))
    panel.hidden = panel.dataset.settingsPanel !== key;
}
function effectivePreference(key) {
  return pendingPreferences.get(key)?.value ?? data.preferences[key];
}
function numberParts(key, value) {
  const p = PREF_NUMBERS[key];
  if (!Number.isInteger(value)) return ['—', ''];
  if (value === 0 && p.zero) return [tr(p.zero), ''];
  if (p.unit === 'min' && value >= 60 && value % 60 === 0) {
    if (value % 1440 === 0)
      return [String(value / 1440), tr(value === 1440 ? 'day' : 'days')];
    return [String(value / 60), tr(value === 60 ? 'hour' : 'hours')];
  }
  return [
    String(value),
    tr(
      p.unit === 'articles' && value === 1
        ? 'article'
        : p.unit === 'days' && value === 1
          ? 'day'
          : p.unit
    ),
  ];
}
function renderPreferenceControls() {
  for (const [key, value] of Object.entries(data.preferences)) {
    const field = $('pref-' + key);
    if (!field) continue;
    const shown = effectivePreference(key);
    if (field.type === 'checkbox') field.checked = Boolean(shown);
    else field.value = String(shown);
    const number = PREF_NUMBERS[key];
    if (number) {
      const row = field.closest('.rss-pref-number'),
        [amount, unit] = numberParts(key, shown);
      row.querySelector('.rss-pref-amount').textContent = amount;
      row.querySelector('.rss-pref-unit').textContent = unit;
      const pick = row.querySelector('[data-pick]');
      pick.setAttribute(
        'aria-label',
        tr(number.title) + ': ' + [amount, unit].filter(Boolean).join(' ')
      );
      for (const arrow of row.querySelectorAll('[data-step]'))
        arrow.disabled =
          Number(arrow.dataset.step) < 0
            ? !number.presets.some((n) => n < shown)
            : !number.presets.some((n) => n > shown);
    }
    if (key === 'layout')
      for (const button of $('rss-layout-options').children)
        button.setAttribute(
          'aria-pressed',
          String(Number(button.dataset.layout) === shown)
        );
  }
  const hasBackground = effectivePreference('background') > 0;
  $('android-rss-schedule').hidden = !window.PeaNative || !hasBackground;
  for (const key of ['wifi_only', 'charging_only']) {
    const field = $('pref-' + key);
    // Preserve the saved state even while background refresh is off.
    field
      .closest('label')
      .classList.toggle('rss-inactive-pref', !hasBackground);
  }
}
function preferenceFeedback(text) {
  clearTimeout(prefFeedbackTimer);
  const node = $('rss-pref-feedback');
  node.textContent = tr(text);
  if (text === 'Saved.')
    prefFeedbackTimer = setTimeout(() => {
      if (!pendingPreferences.size) node.textContent = '';
    }, 1400);
}
function enqueuePreference(key, value) {
  if (!pendingPreferences.size) {
    prefFailure = false;
    status('');
  }
  const request = { value };
  pendingPreferences.set(key, request);
  renderPreferenceControls();
  preferenceFeedback('Saving');
  preferenceQueue = preferenceQueue.then(async () => {
    try {
      data.preferences = await api('preferences', { [key]: value });
      updateChrome();
      alertControls();
    } catch (err) {
      prefFailure = true;
      status(err.message);
    } finally {
      if (pendingPreferences.get(key) === request)
        pendingPreferences.delete(key);
      renderPreferenceControls();
      if (!pendingPreferences.size)
        preferenceFeedback(prefFailure ? 'Not saved' : 'Saved.');
    }
  });
}
async function setPreference(key, value) {
  const field = $('pref-' + key);
  if (!field || !ready || confirmingPreference) return;
  const old = effectivePreference(key);
  const number = PREF_NUMBERS[key];
  if (
    !Number.isInteger(value) ||
    (number
      ? value < Number(field.min) || value > Number(field.max)
      : value !== 0 && value !== 1)
  ) {
    status('Enter a valid whole number.');
    renderPreferenceControls();
    return;
  }
  if (value === old) {
    renderPreferenceControls();
    return;
  }
  // Retention is applied on subsequent refreshes and can discard old data.
  const restrictive =
    (key === 'retention' && value < old) ||
    (key === 'days' && value > 0 && (old === 0 || value < old));
  if (restrictive) {
    renderPreferenceControls();
    confirmingPreference = true;
    let answer = false;
    try {
      answer = await AppUI.ask(
        'This limit can delete older unbookmarked articles during refresh. Bookmarked articles are kept. Continue?',
        null,
        { title: tr(number.title), confirmLabel: 'Confirm' }
      );
    } finally {
      confirmingPreference = false;
    }
    if (!answer) return;
  }
  enqueuePreference(key, value);
}
async function choosePreference(key) {
  if (!ready || confirmingPreference) return;
  const p = PREF_NUMBERS[key],
    field = $('pref-' + key),
    current = effectivePreference(key);
  const values = [...new Set([...p.presets, current])].sort((a, b) => a - b);
  const choosing = AppUI.choose(
    tr(p.title),
    [
      ...values.map((n) => ({
        value: String(n),
        label: numberParts(key, n).filter(Boolean).join(' '),
      })),
      { value: 'custom', label: tr('Custom') },
    ],
    String(current)
  );
  const chooser = [...document.querySelectorAll('.app-choice-dialog[open]')].at(
    -1
  );
  if (chooser) {
    const outside = (e) => {
      const box = chooser.getBoundingClientRect();
      return (
        e.target === chooser &&
        (e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom)
      );
    };
    let pressed = false;
    chooser.addEventListener('pointerdown', (e) => {
      pressed = e.isPrimary && e.button === 0 && outside(e);
    });
    chooser.addEventListener('pointercancel', () => {
      pressed = false;
    });
    chooser.addEventListener('click', (e) => {
      const dismiss = pressed && outside(e);
      pressed = false;
      if (dismiss) {
        e.preventDefault();
        chooser.close();
      }
    });
  }
  const answer = await choosing;
  if (answer === null) return;
  if (answer === 'custom') {
    const input = await AppUI.ask(
      tr(p.title) + ' (' + field.min + '–' + field.max + ' ' + tr(p.unit) + ')',
      String(current),
      {
        title: tr('Custom'),
        maxLength: 5,
        inputMode: 'numeric',
        confirmLabel: 'Confirm',
      }
    );
    if (input === null) return;
    if (!/^\d+$/.test(input.trim())) {
      status('Enter a valid whole number.');
      return;
    }
    return setPreference(key, Number(input.trim()));
  }
  return setPreference(key, Number(answer));
}
function makeLayoutPreview(expanded) {
  // Representative local article using the actual list geometry classes.
  // No publisher data, remote image or canvas simulation is needed.
  const preview = el('span', undefined, 'rss-layout-preview');
  preview.dataset.rssLayout = expanded ? 'expanded' : 'compact';
  preview.setAttribute('aria-hidden', 'true');
  const body = el('span', undefined, 'rss-article-body has-image'),
    image = el('span', undefined, 'rss-layout-image'),
    copy = el('span', undefined, 'rss-article-text');
  image.append(AppIcons.svg('image'));
  copy.append(
    el('span', tr('Article title'), 'rss-layout-sample-title'),
    el('span', tr('Article summary'), 'rss-layout-sample-summary')
  );
  body.append(image, copy);
  preview.append(
    body,
    el('span', tr('Source') + ' · 12:00', 'rss-layout-sample-meta')
  );
  return preview;
}
function initSettingsPanel() {
  const initial = params.get('section');
  const deep = params.has('rule_scope') || location.hash === '#manage-rules';
  selectSettingsSection(
    deep
      ? 'filters'
      : location.hash === '#manage-data'
        ? 'data'
        : Object.hasOwn(SETTINGS_SECTIONS, initial)
          ? initial
          : 'refresh'
  );
  for (const button of document.querySelectorAll(
    '.rss-settings-nav [data-section]'
  )) {
    const key = button.dataset.section;
    button.onclick = () => selectSettingsSection(key);
    rssHelp.bind(button, () => SETTINGS_SECTIONS[key]);
  }
  for (const [key, p] of Object.entries(PREF_NUMBERS)) {
    const row = $('pref-' + key).closest('.rss-pref-number'),
      pick = row.querySelector('[data-pick]');
    pick.onclick = () =>
      choosePreference(key).catch((err) => status(err.message));
    rssHelp.bind(pick, () => [p.title, p.help]);
    for (const arrow of row.querySelectorAll('[data-step]')) {
      const direction = Number(arrow.dataset.step);
      arrow.onclick = () => {
        if (!ready || confirmingPreference) return;
        const value = effectivePreference(key),
          next =
            direction < 0
              ? p.presets.filter((n) => n < value).at(-1)
              : p.presets.find((n) => n > value);
        if (next !== undefined)
          setPreference(key, next).catch((err) => status(err.message));
      };
      rssHelp.bind(arrow, () => [
        direction < 0 ? 'Previous preset' : 'Next preset',
        p.help,
      ]);
    }
  }
  for (const [key, help] of Object.entries(PREF_TOGGLES)) {
    const field = $('pref-' + key),
      label = field.closest('label');
    rssHelp.bind(label, () => help);
    rssHelp.bind(field, () => help);
  }
  for (const n of [0, 1]) {
    const label = n ? 'Expanded' : 'Compact',
      b = btn('', () => setPreference('layout', n));
    b.dataset.layout = n;
    b.className = 'rss-layout-option';
    b.setAttribute('aria-pressed', 'false');
    b.append(makeLayoutPreview(!!n), el('span', tr(label), 'rss-layout-name'));
    rssHelp.bind(b, () => [
      label,
      n
        ? 'Show a wide image above the article title and summary.'
        : 'Show a smaller image beside the article title and summary.',
    ]);
    $('rss-layout-options').append(b);
  }
  for (const key of [
    ...Object.keys(PREF_NUMBERS),
    ...Object.keys(PREF_TOGGLES),
    'layout',
  ]) {
    const field = $('pref-' + key);
    field.onchange = () =>
      setPreference(
        key,
        field.type === 'checkbox'
          ? Number(field.checked)
          : field.type === 'number'
            ? field.valueAsNumber
            : Number(field.value)
      ).catch((err) => status(err.message));
  }
  // Finish already-admitted preference saves before leaving the view.
  let leaving = false;
  const leave = (route) => {
    if (leaving) return;
    leaving = true;
    preferenceQueue.then(() => location.assign(route));
  };
  for (const button of document.querySelectorAll(
    '.rss-views button[data-route]'
  ))
    button.onclick = () => {
      if (button.dataset.route !== '/rss/settings/')
        leave(button.dataset.route);
    };
  const home = document.querySelector("header a[href='/']");
  home?.addEventListener('click', (e) => {
    e.preventDefault();
    leave('/');
  });
  window.peaAppBack = () => {
    leave(ViewSettings.returnURL());
    return true;
  };
  $('settings-back').onclick = window.peaAppBack;
}
function renderSettings() {
  renderPreferenceControls();
  alertControls();
  renderRules();
}
