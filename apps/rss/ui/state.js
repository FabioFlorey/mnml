'use strict';

const $ = (id) => document.getElementById(id),
  view = document.body.dataset.rssView;
const params = new URLSearchParams(location.search),
  scope = {};
if (view === 'category') {
  scope.category = params.get('category') || '';
  scope.subcategory = params.get('subcategory') || '';
}
const currentFolder = {
  category: scope.category || '',
  subcategory: scope.subcategory || '',
};
let savingFeed = false,
  feedTarget = null,
  subscriptionsTarget = null;
let readingContext = null,
  articleNeighbors = { previous: null, next: null },
  extracting = false,
  loadingResults = false,
  paginationObserver = null;
const reading = ['reader', 'category'].includes(view),
  listView = ['category', 'search', 'bookmarks', 'history'].includes(view);
let sort = view === 'history' ? 'recent' : 'newest';
try {
  if (
    view !== 'history' &&
    ['newest', 'oldest', 'source'].includes(localStorage.getItem('rss-sort'))
  )
    sort = localStorage.getItem('rss-sort');
} catch {}
let data = {
    feeds: [],
    categories: [],
    preferences: { foreground: 15, background: 0 },
  },
  busy = false,
  ready = false,
  unread = true,
  editing = null,
  discovered = null,
  originalUrl = '',
  queryVersion = 0,
  offset = 0,
  detail = null;
const attempts = new Map();
try {
  unread = localStorage.getItem('rss-unread') !== 'false';
} catch {}
const status = (t) => {
  const node = $('feed-dialog')?.open
    ? $('feed-status')
    : $('rule-dialog')?.open
      ? $('rule-status')
      : $('rss-status');
  node.textContent = tr(t);
  AppUI.report(node, t);
};
const el = AppUI.element;
const actionIcons = {
  '↑': ['arrow-up', 'Move up'],
  '↓': ['arrow-down', 'Move down'],
  RENAME: ['pen', 'Rename'],
  EDIT: ['pen', 'Edit feed'],
  REFRESH: ['arrows-rotate', 'Refresh'],
  DELETE: ['trash-can', 'Delete'],
  'FETCH ARTICLE': ['file-arrow-down', 'Fetch article'],
};
function btn(t, fn, icon = null, label = t) {
  return AppUI.actionButton(
    t,
    fn,
    status,
    icon ? [icon, label] : actionIcons[t]
  );
}
function bookmarkButton(i) {
  const b = btn(
    '',
    () => save(i, !i.bookmarked),
    'bookmark',
    i.bookmarked ? 'Remove bookmark' : 'Bookmark article'
  );
  b.setAttribute('aria-pressed', String(!!i.bookmarked));
  return b;
}
function readButton(i) {
  const b = btn(
    '',
    () => mark(i, !i.read),
    i.read ? 'envelope' : 'envelope-open',
    i.read ? 'Mark unread' : 'Mark read'
  );
  b.setAttribute('aria-pressed', String(!i.read));
  return b;
}
function api(name, body) {
  return AppUI.request('RSS', name, body, {
    timeout: ['discover', 'refresh'].includes(name) ? 75000 : 30000,
  });
}
function updateChrome() {
  const unreadCount =
    data.unread ?? data.feeds.reduce((n, f) => n + f.unread, 0);
  $('nav-unread').textContent = unreadCount ? String(unreadCount) : '';
  $('nav-saved').textContent = data.bookmarks ? String(data.bookmarks) : '';
  $('nav-reader').setAttribute(
    'aria-label',
    tr('Categories') + ', ' + unreadCount + ' ' + tr('unread')
  );
  $('nav-saved').parentElement.setAttribute(
    'aria-label',
    tr('Bookmarks') + ', ' + (data.bookmarks || 0) + ' ' + tr('articles')
  );
  document.body.dataset.rssLayout = data.preferences.layout
    ? 'expanded'
    : 'compact';
  syncSortButtons();
  const originPath =
    view === 'article' && readingContext
      ? new URL(readingContext.origin, location.origin).pathname
      : '';
  const path = reading
    ? '/rss/'
    : view === 'article'
      ? ['/rss/search/', '/rss/bookmarks/', '/rss/history/'].includes(
          originPath
        )
        ? originPath
        : '/rss/'
      : '/rss/' + view + '/';
  for (const a of document.querySelectorAll('.rss-views button[data-route]'))
    if (a.dataset.route === path) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
}

/** Build a scoped rules link for category and subscription actions. */
const ruleLink = (kind, id) =>
  '/rss/settings/?rule_scope=' + kind + '&rule_target=' + id + '#manage-rules';
