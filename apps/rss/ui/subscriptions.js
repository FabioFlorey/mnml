'use strict';

async function catAction(operation, c, extra = {}) {
  await api('category', {
    operation,
    category: c.category,
    subcategory: c.subcategory,
    ...extra,
  });
  const current =
    view === 'category' &&
    scope.category === c.category &&
    (!c.subcategory || scope.subcategory === c.subcategory);
  if (current && operation === 'remove') {
    location.replace(c.subcategory ? categoryURL(c.category) : '/rss/');
    return;
  }
  if (current && operation === 'rename') {
    const name = extra.name.trim().replace(/\s+/gu, ' ');
    location.replace(
      categoryURL(
        c.subcategory ? c.category : name,
        c.subcategory ? name : scope.subcategory
      )
    );
    return;
  }
  await load();
}
async function renameFolder(c) {
  const name = await AppUI.ask('Folder name', c.subcategory || c.category, {
    title: 'Rename folder',
    maxLength: 200,
    confirmLabel: 'Save',
  });
  if (name?.trim()) await catAction('rename', c, { name: name.trim() });
}
async function removeFolder(c) {
  const target = c.subcategory ? c.category : 'Uncategorized';
  if (
    await AppUI.ask(
      'Feeds in ' +
        (c.subcategory || c.category) +
        ' will move to ' +
        target +
        '. Subscriptions, articles and bookmarks will be kept. Rules attached to deleted folders will be removed.',
      null,
      { title: 'Delete folder', confirmLabel: 'Delete' }
    )
  )
    await catAction('remove', c);
}
function folderMenu(c) {
  const siblings = data.categories.filter((x) =>
    c.subcategory ? x.category === c.category && x.subcategory : !x.subcategory
  );
  const idx = siblings.findIndex((x) => sameFolder(x, c));
  const buttons = [];
  for (const [icon, label, fn, disabled] of [
    ['rss', 'Subscriptions', () => showSubscriptions(c), false],
    [
      'gear',
      'Filter rules',
      () => {
        location.href = ruleLink('folder', c.id);
      },
      false,
    ],
    ['pen', 'Rename folder', () => renameFolder(c), false],
    [
      'arrow-up',
      'Move up',
      () => catAction('move', c, { direction: -1 }),
      idx <= 0,
    ],
    [
      'arrow-down',
      'Move down',
      () => catAction('move', c, { direction: 1 }),
      idx < 0 || idx === siblings.length - 1,
    ],
    [
      'trash-can',
      'Delete folder',
      () => removeFolder(c),
      !c.subcategory && c.category === 'Uncategorized',
    ],
  ]) {
    const button = btn('', fn, icon, label);
    AppIcons.set(button, icon, label, true);
    button.disabled = disabled;
    buttons.push(button);
  }
  const menu = AppUI.menu('Folder actions', buttons);
  menu.classList.add('rss-folder-menu', 'row-menu');
  menu.dataset.folderId = String(c.id);
  menu.firstElementChild.setAttribute(
    'aria-label',
    tr('Folder actions') + ': ' + folderPath(c)
  );
  menu.firstElementChild.hidden = true;
  menu.firstElementChild.tabIndex = -1;
  return menu;
}
function showSubscriptions(c) {
  const dialog = el('dialog');
  dialog.className = 'rss-subscriptions-dialog';
  dialog.setAttribute('aria-label', 'Subscriptions');
  const head = el('div', undefined, 'app-dialog-head');
  head.append(
    el('h2', folderPath(c)),
    btn('', () => dialog.close(), 'xmark', 'Close')
  );
  const rows = el('div', undefined, 'rss-subscription-rows'),
    add = rssHelp.bind(
      btn('', () => form(null, c), 'plus', 'Add feed'),
      rssActionHelp.add
    );
  const actions = el('div', undefined, 'action-group');
  actions.append(add);
  dialog.append(head, actions, rows);
  document.body.append(dialog);
  subscriptionsTarget = {
    category: c.category,
    subcategory: c.subcategory || '',
  };
  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      subscriptionsTarget = null;
    },
    { once: true }
  );
  renderSubscriptions();
  dialog.showModal();
}
function renderSubscriptions() {
  const rows = document.querySelector('.rss-subscription-rows');
  if (!rows || !subscriptionsTarget) return;
  rows.replaceChildren();
  const feeds = data.feeds.filter((f) => sameFolder(f, subscriptionsTarget));
  for (const f of feeds) rows.append(feedRow(f));
  if (!feeds.length)
    rows.append(el('p', tr('No subscriptions here.'), 'rss-empty'));
}
function feedRow(f) {
  const row = el('div', undefined, 'rss-library-row');
  const label = btn('', () => form(f));
  label.className = 'rss-library-open';
  label.setAttribute('aria-label', 'Edit ' + f.title);
  label.append(AppIcons.svg('rss'), el('span', f.title));
  if (f.error || f.failures)
    label.append(el('small', '!', 'rss-feed-health failed'));
  else
    label.append(
      el(
        'small',
        String(f.total) + ' ' + tr(f.total === 1 ? 'article' : 'articles')
      )
    );
  row.append(holdContext(label, () => feedOptions(f)));
  return row;
}
function feedOptions(f) {
  const dialog = el('dialog');
  dialog.setAttribute('aria-label', 'Feed options');
  const head = el('div', undefined, 'app-dialog-head');
  head.append(
    el('h2', f.title),
    btn('', () => dialog.close(), 'xmark', 'Close')
  );
  dialog.append(head, el('p', f.url, 'rss-empty'));
  const health = f.failures
    ? f.failures + ' consecutive failures'
    : f.last_new && Date.now() / 1000 - f.last_new > 7 * 86400
      ? 'Inactive · no new articles for 7+ days'
      : f.empty >= 3
        ? 'Quiet · ' + f.empty + ' unchanged checks'
        : f.last_fetch
          ? 'Healthy'
          : 'Not refreshed';
  dialog.append(
    el('p', health, 'rss-feed-health' + (f.failures ? ' failed' : ''))
  );
  if (f.last_new)
    dialog.append(
      el('p', 'Last new article ' + stamp(f.last_new), 'rss-empty')
    );
  if (f.last_fetch)
    dialog.append(
      el(
        'p',
        'Updated ' + new Date(f.last_fetch * 1000).toLocaleString('en-GB'),
        'rss-empty'
      )
    );
  if (f.error) dialog.append(el('p', f.error, 'rss-empty'));
  if (data.preferences.foreground && f.last_attempt)
    dialog.append(
      el(
        'p',
        'Next auto-check ' +
          new Date(f.next_foreground * 1000).toLocaleString('en-GB'),
        'rss-empty'
      )
    );
  const actions = el('div', undefined, 'rss-folder-options');
  for (const [icon, label, fn] of [
    [
      'gear',
      'Filter rules',
      () => {
        location.href = ruleLink('feed', f.id);
      },
    ],
    ['pen', 'Edit or move feed', () => form(f)],
    ['arrows-rotate', 'Refresh', () => refresh([f])],
    [
      'trash-can',
      'Delete feed',
      async () => {
        if (
          await AppUI.ask(
            'Delete ' +
              f.title +
              ' and its articles, saved articles and feed-specific rules?',
            null,
            { title: 'Delete feed', confirmLabel: 'Delete' }
          )
        ) {
          await api('delete', { id: f.id });
          await load();
        }
      },
    ],
  ]) {
    const button = btn(
      '',
      () => {
        dialog.close();
        return fn();
      },
      icon,
      label
    );
    AppIcons.set(button, icon, label, true);
    actions.append(button);
  }
  dialog.append(actions);
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}
async function newFolder() {
  if (!ready || currentFolder.subcategory) return;
  const name = await AppUI.ask('Folder name', '', {
    title: 'New folder',
    maxLength: 200,
    confirmLabel: 'Create',
  });
  const clean = name?.trim().replace(/\s+/gu, ' ');
  if (!clean) return;
  const target = {
    category: currentFolder.category || clean,
    subcategory: currentFolder.category ? clean : '',
  };
  if (data.categories.some((c) => sameFolder(c, target))) {
    status('Folder already exists');
    return;
  }
  await api('category', { operation: 'add', ...target });
  location.href = categoryURL(target.category, target.subcategory);
}
function alertControls() {
  if (view !== 'settings') return;
  const enabled =
    ($('rule-dialog').open && $('rule-mode').value === 'notify') ||
    data.rules?.some((r) => r.mode === 'notify');
  $('rss-alert-controls').hidden = !enabled;
  $('rule-example').hidden = $('rule-kind').value !== 'regex';
  if (!enabled) return;
  const native = window.PeaNative?.rssNotificationsReady;
  const allowed = native ? PeaNative.rssNotificationsReady() : false;
  $('rss-notification-enable').hidden = !native || allowed;
  $('rss-alert-status').textContent =
    tr(
      !native
        ? 'Native Android notifications are available in mnml.'
        : !allowed
          ? 'Enable notifications in Android.'
          : 'Matching new articles will notify.'
    ) +
    ' · ' +
    tr(
      data.preferences.background
        ? 'Background refresh on'
        : 'Background refresh off'
    );
}
window.peaRssNotificationPermission = alertControls;
