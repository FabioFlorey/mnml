'use strict';

function categoryURL(cat, sub = '') {
  const p = new URLSearchParams({ category: cat });
  if (sub) p.set('subcategory', sub);
  return '/rss/category/?' + p.toString();
}
function folderPath(c) {
  return [c.category, c.subcategory].filter(Boolean).join(' / ');
}
function sameFolder(a, b) {
  return a.category === b.category && a.subcategory === b.subcategory;
}
// A folder is a normal navigation link. Holding it opens the context menu.
// Cancel on scrolling/multitouch, and suppress the synthetic click after hold.
function holdContext(node, openMenu, { article = false } = {}) {
  let press = null,
    timer = 0,
    held = false,
    suppressUntil = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
    press = null;
  };
  const open = (point) => {
    const modal = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (!modal || modal.contains(node)) openMenu(point);
  };
  const insideMenu = (e) => article && !!e.target.closest('.app-action-menu');
  const menuOpen = () =>
    article && !!node.querySelector('.app-action-menu[open]');
  node.classList.add(article ? 'rss-hold-article' : 'rss-hold-folder');

  node.addEventListener('pointerdown', (e) => {
    if (insideMenu(e) || menuOpen()) return;
    if (!e.isPrimary || e.button !== 0) {
      stop();
      return;
    }
    stop();
    held = false;
    suppressUntil = 0;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      if (!press) return;
      const point = { x: press.x, y: press.y };
      held = true;
      suppressUntil = performance.now() + 1200;
      stop();
      open(point);
    }, 500);
  });
  node.addEventListener('pointermove', (e) => {
    if (
      press &&
      e.pointerId === press.id &&
      Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10
    )
      stop();
  });
  for (const type of [
    'pointerup',
    'pointercancel',
    'pointerleave',
    'lostpointercapture',
  ])
    node.addEventListener(type, stop);
  node.addEventListener(
    'click',
    (e) => {
      if (insideMenu(e)) return;
      if (held || performance.now() < suppressUntil) {
        e.preventDefault();
        e.stopImmediatePropagation();
        held = false;
      }
    },
    true
  );
  node.addEventListener('contextmenu', (e) => {
    if (insideMenu(e)) return;
    e.preventDefault();
    if (menuOpen()) return;
    stop();
    held = true;
    suppressUntil = performance.now() + 1200;
    open({ x: e.clientX, y: e.clientY });
  });
  node.addEventListener('keydown', (e) => {
    if (
      !insideMenu(e) &&
      (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))
    ) {
      e.preventDefault();
      open();
    }
  });
  if (article)
    node.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) stop();
      },
      { passive: true }
    );
  return node;
}
function openFolderMenu(menu) {
  if (!menu?.isConnected) return;
  menu.open = true;
  menu
    .querySelector('.app-menu-panel button:not(:disabled)')
    ?.focus({ preventScroll: true });
}
function holdFolder(node, getMenu) {
  return holdContext(node, () => openFolderMenu(getMenu()));
}
function categoryLink(cat, sub, counts) {
  const row = el('div', undefined, 'rss-category-row' + (sub ? ' sub' : '')),
    c = data.categories.find(
      (x) => x.category === cat && x.subcategory === (sub || '')
    );
  const link = el('a', undefined, 'rss-folder-name');
  link.href = categoryURL(cat, sub);
  link.setAttribute('aria-label', 'Open ' + folderPath(c));
  link.append(AppIcons.svg('folder'), el('span', sub || cat));
  const n = unread ? counts.unread : counts.total,
    end = el('span', undefined, 'rss-folder-open'),
    count = el('span', undefined, 'rss-row-count');
  count.append(
    el('span', String(n)),
    el('small', tr(unread ? 'unread' : n === 1 ? 'article' : 'articles'))
  );
  end.append(count, AppIcons.svg('chevron-right'));
  link.append(end);
  const menu = folderMenu(c);
  row.append(
    holdFolder(link, () => menu),
    menu
  );
  return row;
}
function countsFor(cat, sub) {
  const row = data.categories.find(
    (c) => c.category === cat && c.subcategory === (sub || '')
  );
  if (row && row.total !== undefined) return row;
  return data.feeds
    .filter((f) => f.category === cat && f.subcategory === (sub || ''))
    .reduce(
      (a, f) => ({ unread: a.unread + f.unread, total: a.total + f.total }),
      { unread: 0, total: 0 }
    );
}
/** Keep the translated toolbar button and filled/outline glyph in sync with the current filter. */
function syncUnreadFilter() {
  const button = $('unread');
  button.setAttribute('aria-pressed', String(unread));
  const icon = unread ? 'filter' : 'filter-outline';
  if (button.dataset.fa !== icon) {
    button.dataset.fa = icon;
    AppIcons.set(button, icon, button.dataset.faLabel);
  }
}

/** Redraw folder controls and counts, then load the current category's articles when applicable. */
async function renderReader() {

  $('new-folder').hidden = !!currentFolder.subcategory;
  const selected = data.feeds.filter(
    (f) =>
      view !== 'category' ||
      (f.category === scope.category && f.subcategory === scope.subcategory)
  );
  $('mark-all').disabled = busy || !selected.some((f) => f.unread);
  $('refresh-feeds').disabled = busy || !selected.length;
  if (view === 'category') {
    if (!data.categories.some((c) => sameFolder(c, currentFolder))) {
      location.replace(
        currentFolder.subcategory &&
          data.categories.some(
            (c) => c.category === currentFolder.category && !c.subcategory
          )
          ? categoryURL(currentFolder.category)
          : '/rss/'
      );
      return;
    }
    $('category-title').textContent =
      [scope.category, scope.subcategory].filter(Boolean).join(' / ') ||
      'Category';
    const current = data.categories.find((c) => sameFolder(c, currentFolder));
    $('category-menu').replaceChildren(folderMenu(current));
    const nav = $('category-links');
    nav.replaceChildren();
    const up = $('folder-up');
    up.dataset.route = scope.subcategory
      ? categoryURL(scope.category)
      : '/rss/';
    up.onclick = () => location.assign(up.dataset.route);
    up.setAttribute(
      'aria-label',
      scope.subcategory
        ? tr('Parent folder') + ': ' + scope.category
        : tr('Back to folders')
    );
    if (!scope.subcategory)
      for (const c of data.categories.filter(
        (c) => c.category === scope.category && c.subcategory
      ))
        nav.append(
          categoryLink(
            c.category,
            c.subcategory,
            countsFor(c.category, c.subcategory)
          )
        );
    return results(true, true);
  }
  const list = $('articles');
  list.replaceChildren();
  const cats = data.categories.filter((c) => !c.subcategory);
  listInitialized = true;
  if (!cats.length) {
    list.append(el('p', tr('No subscriptions.'), 'rss-empty'));
    return;
  }
  for (const c of cats) {
    list.append(categoryLink(c.category, '', countsFor(c.category, '')));
  }
}
function reconcile(list, items) {
  const old = new Map(
    [...list.querySelectorAll('article[data-id]')].map((n) => [n.dataset.id, n])
  );
  for (const n of [...list.children])
    if (!n.matches('article[data-id]')) n.remove();
  const keep = new Set(items.map((i) => String(i.id)));
  for (const [id, n] of old) if (!keep.has(id)) n.remove();
  let cursor = list.firstElementChild;
  for (const i of items) {
    let n = old.get(String(i.id));
    if (!n || n.dataset.signature !== JSON.stringify(i)) {
      const fresh = card(i);
      if (n && n.isConnected) {
        if (cursor === n) cursor = fresh;
        n.replaceWith(fresh);
      }
      n = fresh;
    }
    if (n !== cursor) list.insertBefore(n, cursor);
    cursor = n.nextElementSibling;
  }
}
function syncSortButtons() {
  for (const button of document.querySelectorAll(
    '.rss-list-toolbar [data-sort]'
  ))
    button.setAttribute('aria-pressed', String(button.dataset.sort === sort));
}
function articleFilter() {
  const input =
    view === 'search'
      ? $('search-query')
      : view === 'category'
        ? $('folder-search-query')
        : null;
  return {
    ...scope,
    q: input?.value.trim() || '',
    bookmarked: view === 'bookmarks',
    history: view === 'history',
    unread: view === 'category' && unread,
    sort: sort === 'recent' ? undefined : sort,
  };
}
function articleCount(total = null) {
  const node = $('rss-count');
  if (!node) return;
  $('rss-count-value').textContent = total === null ? '—' : String(total);
  $('rss-count-label').textContent = tr(total === 1 ? 'article' : 'articles');
  node.setAttribute(
    'aria-label',
    tr('Article count') + (total === null ? '' : ': ' + total)
  );
}
const LIST_LIMIT = 120;
let listStart = 0,
  restoringPosition = false,
  listInitialized = false;
function positionRoute() {
  return view === 'search'
    ? '/rss/search/'
    : location.pathname + location.search;
}
function articleRows() {
  return $('articles')?.querySelectorAll('article[data-id]') || [];
}
const savedPosition =
  listView || view === 'reader' ? AppUI.position.get(positionRoute()) : null;
function rememberPosition() {
  if (!listInitialized || restoringPosition || loadingResults) return;
  const filter = listView ? articleFilter() : null;
  AppUI.position.put(
    positionRoute(),
    AppUI.position.capture(articleRows(), {
      filter,
      start: listStart,
      count: offset - listStart,
    })
  );
}
if (listView || view === 'reader')
  window.addEventListener('pagehide', rememberPosition);

function observeMore() {
  const more = $('more');
  if (!paginationObserver || !more) return;
  paginationObserver.disconnect();
  if (
    !more.hidden &&
    !document.hidden &&
    !restoringPosition &&
    offset - listStart < LIST_LIMIT
  )
    paginationObserver.observe(more);
}
async function results(reset = true, preserve = false, target = null) {
  if (
    (!reset || target !== null) &&
    (loadingResults || (!reset && $('more').hidden))
  )
    return;
  const version = ++queryVersion,
    list = $('articles'),
    filter = articleFilter();
  paginationObserver?.disconnect();
  loadingResults = true;
  $('more').disabled = true;
  try {
    if (view === 'search' && !filter.q) {
      list.replaceChildren();
      $('more').hidden = true;
      $('previous-articles').hidden = true;
      offset = listStart = 0;
      articleCount();
      status('');
      return;
    }
    const moving =
      target !== null || (!reset && offset - listStart >= LIST_LIMIT);
    const start =
      target !== null
        ? Math.max(0, target)
        : reset
          ? preserve
            ? listStart
            : 0
          : offset;
    const wanted = moving
        ? 40
        : reset
          ? preserve
            ? Math.min(LIST_LIMIT, Math.max(40, offset - listStart))
            : 40
          : Math.min(40, LIST_LIMIT - (offset - listStart)),
      items = [];
    const replace = reset || moving;
    let total = 0;
    for (let i = 0; i < wanted; i += 40) {
      const r = await api('query', {
        ...filter,
        preview: true,
        offset: start + i,
        limit: Math.min(40, wanted - i),
      });
      if (version !== queryVersion) return;
      total = r.total;
      items.push(...r.items);
      if (start + i + r.items.length >= total) break;
    }
    if (replace) {
      reconcile(list, items);
      listStart = start;
      offset = start + items.length;
    }
    if (replace && start > 0 && !items.length && total > 0) {
      loadingResults = false;
      return results(
        true,
        false,
        Math.max(0, Math.floor((total - 1) / LIST_LIMIT) * LIST_LIMIT)
      );
    } else if (!replace) {
      const existing = new Set(
        [...list.querySelectorAll('article[data-id]')].map((n) => n.dataset.id)
      );
      list.append(
        ...items.filter((i) => !existing.has(String(i.id))).map(card)
      );
      offset += items.length;
    }
    $('more').hidden = offset >= total || !items.length;
    $('previous-articles').hidden = listStart === 0;
    AppIcons.set(
      $('more'),
      offset - listStart >= LIST_LIMIT ? 'chevron-right' : 'chevron-down',
      offset - listStart >= LIST_LIMIT
        ? 'Next batch of articles'
        : 'More articles'
    );
    if (moving) {
      $('articles').scrollIntoView({ block: 'start' });
    }
    articleCount(total);
    scheduleRssTitleFit();
    status('');
    if (!total)
      list.replaceChildren(
        el(
          'p',
          tr(
            view === 'bookmarks'
              ? 'No bookmarks.'
              : view === 'history'
                ? 'No reading history.'
                : view === 'category' && unread && !filter.q
                  ? 'No unread articles.'
                  : 'No matching articles.'
          ),
          'rss-empty'
        )
      );
    listInitialized = true;
    observeMore();
  } finally {
    if (version === queryVersion) {
      loadingResults = false;
      $('more').disabled = false;
    }
  }
}

/** Refresh selected subscriptions with two workers, pausing automatic work while hidden. */
async function refresh(feeds = data.feeds, automatic = false) {
  if (busy || !feeds.length) return;
  busy = true;
  let done = 0,
    added = 0,
    errors = 0;
  status('0 / ' + feeds.length);
  try {
    const queue = [...feeds];
    /** Drain the shared queue, leaving unseen background entries for a later refresh. */
    async function worker() {
      while (queue.length) {
        if (automatic && document.hidden) break;
        const f = queue.shift();
        attempts.set(f.id, Date.now());
        try {
          const r = await api('refresh', { id: f.id });
          if (r.error) errors++;
          else added += r.new || 0;
        } catch {
          errors++;
        }
        status(++done + ' / ' + feeds.length);
      }
    }
    await Promise.all([worker(), worker()]);
    await load();
    status('+' + added + ' new' + (errors ? ' · ' + errors + ' failed' : ''));
  } finally {
    busy = false;
    if (reading) await renderReader();
  }
}
let filterBusy = false;
/** Persist the unread filter and reload the first result page once. */
async function setUnread(value) {
  if (!reading || !ready || filterBusy) return;
  filterBusy = true;
  offset = listStart = 0;
  unread = value;
  syncUnreadFilter();
  try {
    localStorage.setItem('rss-unread', String(unread));
  } catch {}
  try {
    await load();
  } catch (e) {
    status(e.message);
  } finally {
    filterBusy = false;
  }
}
