'use strict';

// Gesture-only explanations use the same shared hold behavior and modal
// visual language as Sensors. A normal tap still performs the icon action.
const rssNavHelp = {
  '/rss/': [
    'Categories',
    'Browse your feeds by folder and open a category to read its articles.',
  ],
  '/rss/search/': ['Search', 'Find articles by title, source or content.'],
  '/rss/bookmarks/': ['Bookmarks', 'Open articles you have saved for later.'],
  '/rss/history/': ['History', 'Revisit articles you have opened.'],
  '/rss/settings/': [
    'Settings',
    'Manage refresh intervals, reading preferences, filter rules and backups.',
  ],
};
const rssActionHelp = {
  /** Explain the funnel states without changing the active filter. */
  unread: () => [
    'All posts / Unread only',
    'The filled funnel shows unread articles only. The outlined funnel shows all articles, including read ones. Tap to switch.',
  ],
  'refresh-feeds': () => [
    'Refresh feeds',
    view === 'category'
      ? 'Check the feeds in this category for new articles.'
      : 'Check all subscribed feeds for new articles.',
  ],
  'mark-all': () => [
    'Mark all read',
    view === 'category'
      ? 'Mark articles in this category as read after confirmation.'
      : 'Mark all articles as read after confirmation.',
  ],
  'new-folder': () => [
    'New folder',
    'Create a folder here to organize your feeds.',
  ],
  add: () => ['Add feed', 'Subscribe to a website, channel or RSS feed.'],
  'sort-newest': () => [
    'Newest',
    'Show the most recently published articles first.',
  ],
  'sort-oldest': () => [
    'Oldest',
    'Show the earliest published articles first.',
  ],
  'sort-source': () => [
    'Source',
    'Group articles by source name, with the newest articles first within each source.',
  ],
  'sort-recent': () => [
    'Recently opened',
    'Show articles in the order you last opened them, most recent first.',
  ],
  'folder-search-toggle': () => [
    'Search in folder',
    'Find articles by title, source or content within this folder. Tap again to clear the search.',
  ],
  'folder-up': () => [
    'Parent folder',
    'Return to the parent folder without changing its articles or subscriptions.',
  ],
  'new-rule': () => [
    'Add rule',
    'Create a rule to hide, highlight or notify about matching articles.',
  ],
  backup: () => [
    'Export backup',
    'Export subscriptions, articles, bookmarks, settings and rules to a backup file.',
  ],
  restore: () => [
    'Restore backup',
    'Choose a backup file to restore RSS data after confirmation.',
  ],
  export: () => [
    'Export OPML',
    'Export the subscription list and folder structure as an OPML file.',
  ],
  import: () => [
    'Import OPML',
    'Import subscriptions and folders from an OPML file.',
  ],
  'rss-notification-enable': () => [
    'Enable RSS notifications',
    'Allow Android to show notifications for matching RSS rules.',
  ],
  'previous-articles': () => [
    'Previous batch of articles',
    'Show the previous group of articles in the current list.',
  ],
  more: () => [
    'More articles',
    'Load more articles or open the next group in the current list.',
  ],
  'save-feed': () => [
    'Save feed',
    'Save the subscription URL, name and selected folder.',
  ],
};
const detailHelp = {
  bookmark: [
    'Bookmark article / Remove bookmark',
    'Save this article for later in Bookmarks, or remove it from Bookmarks.',
  ],
  read: [
    'Mark read / Mark unread',
    'Change whether this article is counted as unread and shown by the unread filter.',
  ],
  extract: [
    'Fetch article',
    'Try to load the full article from its source without opening an external browser.',
  ],
  share: [
    'Share article',
    'Share the original article link using the system share menu.',
  ],
  copy: [
    'Copy article link',
    'Copy the original article URL to the clipboard.',
  ],
  note: [
    'Save to Notes',
    'Create a note containing the article title and original link.',
  ],
  previous: [
    'Previous article',
    'Open the preceding article in the originating reading list.',
  ],
  next: [
    'Next article',
    'Open the following article in the originating reading list.',
  ],
  play: ['Play / Pause', 'Start or pause playback of this media.'],
  stop: ['Stop', 'Stop playback and release the media source.'],
  fullscreen: ['Fullscreen', 'Show the playing video in fullscreen.'],
  stream: ['Play', 'Open this stream in the native media player.'],
  drm: ['Widevine', 'Enter an HTTPS license URL to play a protected stream.'],
  saveRule: [
    'Save rule',
    'Save this filter rule with its selected scope, match and action.',
  ],
};
function setupRssHelp() {
  const dialog = el('dialog');
  dialog.id = 'rss-icon-help';
  dialog.setAttribute('aria-labelledby', 'rss-help-title');
  const head = el('div', undefined, 'app-dialog-head'),
    title = el('h2');
  title.id = 'rss-help-title';
  const close = btn('', () => dialog.close(), 'xmark', 'Close explanation');
  close.id = 'rss-help-close';
  const body = el('p');
  body.id = 'rss-help-body';
  head.append(title, close);
  dialog.append(head, body);
  document.body.append(dialog);
  // Only a new tap beginning and ending outside the panel dismisses it.
  // Releasing the original long press must not immediately close the help.
  const outside = (e) => {
    const box = dialog.getBoundingClientRect();
    return (
      e.target === dialog &&
      (e.clientX < box.left ||
        e.clientX > box.right ||
        e.clientY < box.top ||
        e.clientY > box.bottom)
    );
  };
  let backdropPress = false;
  dialog.addEventListener('pointerdown', (e) => {
    backdropPress = e.isPrimary && e.button === 0 && outside(e);
  });
  dialog.addEventListener('pointercancel', () => {
    backdropPress = false;
  });
  dialog.addEventListener('click', (e) => {
    const dismiss = backdropPress && outside(e);
    backdropPress = false;
    if (dismiss) {
      e.preventDefault();
      dialog.close();
    }
  });
  dialog.addEventListener('close', () => {
    backdropPress = false;
  });
  const active = new Set(),
    bound = new WeakSet();
  const open = (definition, node) => {
    const modal = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (
      document.hidden ||
      !node.isConnected ||
      (modal && !modal.contains(node))
    )
      return;
    const [name, description] = definition();
    title.textContent = tr(name);
    body.textContent = tr(description);
    document.body.append(dialog);
    dialog.showModal();
  };
  function bind(node, definition) {
    if (bound.has(node)) return node;
    bound.add(node);
    node.setAttribute('aria-description', tr('hold for explanation'));
    node.classList.add('rss-explain');
    const stop = AppUI.holdAction(node, () => open(definition, node));
    node.addEventListener('pointerdown', (e) => {
      if (e.isPrimary && e.button === 0) active.add(stop);
    });
    return node;
  }
  function withDisabled(node, definition) {
    bind(node, definition);
    const target = el('span', undefined, 'rss-disabled-help');
    node.before(target);
    target.append(node);
    bind(target, definition);
    const sync = () => {
      if (node.disabled) {
        target.tabIndex = 0;
        target.setAttribute('role', 'button');
        target.setAttribute('aria-label', tr(definition()[0]));
      } else {
        target.removeAttribute('tabindex');
        target.removeAttribute('role');
        target.removeAttribute('aria-label');
      }
    };
    new MutationObserver(sync).observe(node, {
      attributes: true,
      attributeFilter: ['disabled'],
    });
    sync();
    target.addEventListener('keydown', (e) => {
      if (
        node.disabled &&
        e.target === target &&
        ['Enter', ' '].includes(e.key)
      ) {
        e.preventDefault();
        open(definition, target);
      }
    });
    return target;
  }
  for (const node of document.querySelectorAll(
    '.rss-views button[data-route]'
  )) {
    const route = node.dataset.route,
      definition = rssNavHelp[route];
    if (definition) {
      bind(node, () => definition);
      node.onclick = () => location.assign(ViewSettings.destination(route));
    }
  }
  for (const [id, definition] of Object.entries(rssActionHelp)) {
    const node = $(id);
    if (!node) continue;
    if (['refresh-feeds', 'mark-all'].includes(id))
      withDisabled(node, definition);
    else bind(node, definition);
  }
  const cancel = () => {
    for (const stop of active) stop();
    active.clear();
  };
  for (const event of ['pointerup', 'pointercancel'])
    document.addEventListener(event, cancel);
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isPrimary) cancel();
    },
    true
  );
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) cancel();
    },
    { passive: true, capture: true }
  );
  document.addEventListener('scroll', cancel, true);
  document.addEventListener('visibilitychange', () => {
    cancel();
    if (document.hidden && dialog.open) dialog.close();
  });
  addEventListener('pagehide', cancel);
  return { bind, withDisabled };
}
const rssHelp = setupRssHelp();
const ruleSave = document.querySelector('#rule-form button[type=submit]');
if (ruleSave) rssHelp.bind(ruleSave, () => detailHelp.saveRule);
function explain(node, key) {
  return rssHelp.bind(node, () => detailHelp[key]);
}
function explainDisabled(node, key) {
  return rssHelp.withDisabled(node, () => detailHelp[key]);
}
