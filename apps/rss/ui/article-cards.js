'use strict';

async function load(render = true) {
  data = await api('state');
  ready = true;
  updateChrome();
  if (render) await draw();
}
const names = () => new Map(data.feeds.map((f) => [f.id, f.title]));
const stamp = (t) =>
  t
    ? new Date(t * 1000).toLocaleDateString(PeaLanguage.locale(), {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';
function thumb(i, cls) {
  if (!i.image || !data.preferences.images) return null;
  const img = el('img', undefined, cls);
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.src = '/api/rss/image/' + i.id;
  img.onerror = () => {
    img.parentElement?.classList.remove('has-image');
    img.remove();
  };
  return img;
}
// Local icon actions; no external sharing scripts or tracking services.
const shareIcons = {
  share: 'share-nodes',
  copy: 'copy',
  note: 'file-circle-plus',
};
function articleURL(value) {
  try {
    const u = new URL(value);
    return ['http:', 'https:'].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : '';
  } catch {
    return '';
  }
}
function iconAction(kind, label, fn) {
  const b = el('button', undefined, 'rss-icon-action');
  b.type = 'button';
  b.setAttribute('aria-label', label);
  AppIcons.set(b, shareIcons[kind], label);
  b.dataset.shareKind = kind;
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await fn(b);
    } catch (e) {
      if (e.name !== 'AbortError') status(e.message || 'Action failed');
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
async function copyArticleLink(url) {
  try {
    if (!navigator.clipboard?.writeText) throw Error('Clipboard unavailable');
    await navigator.clipboard.writeText(url);
    status('Link copied');
  } catch {
    await AppUI.ask('Copy article link', url, { maxLength: 2048 });
  }
}
async function shareArticle(i, url) {
  if (!navigator.share) return copyArticleLink(url);
  const payload = { title: i.title || '', url };
  if (navigator.canShare && !navigator.canShare(payload))
    return copyArticleLink(url);
  try {
    await navigator.share(payload);
  } catch (e) {
    if (e.name === 'AbortError') return;
    await copyArticleLink(url);
  }
}
async function articleToNote(i, url) {
  // Use native Notes blocks, not Markdown or a localhost article address.
  const title = [...(i.title || 'Article')].slice(0, 240).join('');
  const payload = {
    id: crypto.randomUUID(),
    revision: 0,
    title,
    blocks: [{ type: 'web', url, label: 'Open original' }],
    folder: '',
    tags: [],
    assets: [],
  };
  const response = await fetch('/api/planner/save', {
    method: 'POST',
    headers: { 'X-Local-Planner': '1', 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Could not save note');
  status('Saved to Notes');
}
function shareActions(i) {
  const group = el('div', undefined, 'rss-share-actions'),
    url = articleURL(i.url);
  if (!url) return group;
  if (
    navigator.share &&
    (!navigator.canShare || navigator.canShare({ title: i.title || '', url }))
  )
    group.append(
      iconAction('share', 'Share article', () => shareArticle(i, url))
    );
  group.append(
    iconAction('copy', 'Copy article link', () => copyArticleLink(url)),
    iconAction('note', 'Save to Notes', () => articleToNote(i, url))
  );
  return group;
}
// Article menus must escape the swipe clipping area, remain above the
// next row, and fit in the viewport even beside the bottom edge.
function placeArticleMenu(menu) {
  const panel = menu.querySelector('.app-menu-panel'),
    anchor = menu.closest('.rss-item')?.querySelector('.rss-article-title');
  if (!menu.open || !panel || !anchor) return;
  const viewport = window.visualViewport,
    w = viewport?.width || innerWidth,
    h = viewport?.height || innerHeight;
  const left = viewport?.offsetLeft || 0,
    top = viewport?.offsetTop || 0,
    gap = 8;
  const a = anchor.getBoundingClientRect(),
    point = menu.articlePress;
  const r = point ? { right: point.x, top: point.y, bottom: point.y } : a;
  panel.style.maxWidth = Math.max(0, w - gap * 2) + 'px';
  panel.style.maxHeight = Math.max(44, h - gap * 2) + 'px';
  const height = panel.getBoundingClientRect().height,
    below = top + h - gap - r.bottom,
    above = r.top - top - gap;
  const up = below < height && above > below;
  panel.style.maxHeight = Math.max(44, up ? above : below) + 'px';
  const p = panel.getBoundingClientRect();
  panel.style.left =
    Math.max(
      left + gap,
      Math.min(r.right - p.width, left + w - p.width - gap)
    ) + 'px';
  panel.style.top =
    Math.max(
      top + gap,
      Math.min(up ? r.top - p.height : r.bottom, top + h - p.height - gap)
    ) + 'px';
}
document.addEventListener(
  'toggle',
  (e) => {
    const menu = e.target;
    if (menu.matches?.('.rss-item-controls .app-action-menu') && menu.open)
      placeArticleMenu(menu);
  },
  true
);
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape') {
      const menu = document.querySelector(
        '.rss-item-controls .app-action-menu[open]'
      );
      if (menu) {
        menu.open = false;
        menu
          .closest('.rss-item')
          ?.querySelector('.rss-article-title')
          ?.focus({ preventScroll: true });
      }
    }
  },
  true
);
function closeArticleMenus(e) {
  for (const menu of document.querySelectorAll(
    '.rss-item-controls .app-action-menu[open]'
  )) {
    // Scrolling the menu itself is allowed.
    if (e?.target instanceof Node && menu.contains(e.target)) continue;
    menu.open = false;
  }
}
document.addEventListener('scroll', closeArticleMenus, true);
window.addEventListener('resize', closeArticleMenus);
window.visualViewport?.addEventListener('resize', closeArticleMenus);
function card(i) {
  const a = el('article', undefined, 'rss-item' + (i.read ? ' read' : '')),
    body = el('div', undefined, 'rss-article-body'),
    txt = el('div', undefined, 'rss-article-text');
  a.dataset.id = String(i.id);
  a.dataset.signature = JSON.stringify(i);
  if (i.highlighted) a.classList.add('highlighted');
  const title = el('a', i.title, 'rss-article-title');
  title.href = '/rss/article/?id=' + i.id;
  title.addEventListener('click', () => {
    const filter = articleFilter();
    if (view === 'category') filter.unread = true;
    const origin =
      view === 'search'
        ? '/rss/search/?' + new URLSearchParams({ q: filter.q })
        : location.pathname + location.search;
    const order =
      view === 'history'
        ? [...document.querySelectorAll('#articles article')].map((x) =>
            Number(x.dataset.id)
          )
        : null;
    rememberPosition();
    rememberReading(i.id, { filter, origin, order });
  });
  if (i.video) {
    const video = el('span', undefined, 'rss-video-label');
    video.append(AppIcons.svg('play'));
    video.setAttribute('aria-label', 'Video');
    txt.append(video);
  }
  txt.append(title);
  if (i.summary)
    txt.append(
      el(
        'p',
        i.summary.length > 180 ? i.summary.slice(0, 180) + '…' : i.summary
      )
    );
  const img = thumb(i, i.video ? 'video-thumbnail' : '');
  if (img) {
    body.classList.add('has-image');
    body.append(img);
  }
  body.append(txt);
  const meta = el('div', undefined, 'rss-meta'),
    controls = el('div', undefined, 'rss-item-controls');
  const source = el('span', undefined, 'rss-source');
  if (data.preferences.images) {
    const icon = el('img', undefined, 'rss-favicon');
    icon.alt = '';
    icon.loading = 'lazy';
    icon.src = '/api/rss/icon/' + i.feed_id;
    icon.onerror = () => icon.remove();
    source.append(icon);
  }
  source.append(
    el(
      'span',
      [i.source || names().get(i.feed_id), stamp(i.published)]
        .filter(Boolean)
        .join(' · ')
    )
  );
  meta.append(source);
  const menu = AppUI.menu('Article actions', [
    bookmarkButton(i),
    readButton(i),
    ...shareActions(i).children,
  ]);
  menu.querySelector('summary').hidden = true;
  menu.querySelector('summary').tabIndex = -1;
  controls.append(menu);
  meta.append(controls);
  a.append(body, meta);
  const feedback = el('div', undefined, 'rss-swipe-action'),
    surface = el('div', undefined, 'rss-swipe-surface');
  feedback.hidden = true;
  surface.append(body, meta);
  a.replaceChildren(feedback, surface);
  let start = null,
    suppress = false,
    axis = null;
  const reset = () => {
    start = null;
    axis = null;
    delete a.dataset.swiping;
    surface.style.transform = '';
    feedback.hidden = true;
  };
  holdContext(
    a,
    (point) => {
      reset();
      if (!menu.isConnected) return;
      menu.articlePress = point;
      menu.open = true;
      placeArticleMenu(menu);
      menu
        .querySelector('.app-menu-panel button:not(:disabled)')
        ?.focus({ preventScroll: true });
    },
    { article: true }
  );
  const actionName = (dx) =>
    dx > 0
      ? i.read
        ? 'Mark unread'
        : 'Mark read'
      : i.bookmarked
        ? 'Remove bookmark'
        : 'Bookmark';
  a.addEventListener(
    'touchstart',
    (e) => {
      reset();
      if (
        e.target.closest('button,details') ||
        a.querySelector('.app-action-menu[open]') ||
        e.touches.length !== 1
      )
        return;
      start = [e.touches[0].clientX, e.touches[0].clientY];
    },
    { passive: true }
  );
  a.addEventListener(
    'touchmove',
    (e) => {
      if (!start || e.touches.length !== 1) {
        reset();
        return;
      }
      const t = e.touches[0],
        dx = t.clientX - start[0],
        dy = t.clientY - start[1];
      if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) > 10)
        axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : 'y';
      if (axis !== 'x') return;
      if (e.cancelable) e.preventDefault();
      a.dataset.swiping = 'true';
      feedback.hidden = false;
      feedback.textContent = tr(actionName(dx));
      feedback.classList.toggle('right', dx < 0);
      surface.style.transform =
        'translateX(' + Math.sign(dx) * Math.min(126, Math.abs(dx)) + 'px)';
    },
    { passive: false }
  );
  a.addEventListener(
    'touchend',
    (e) => {
      if (!start) return;
      const t = e.changedTouches[0],
        dx = t.clientX - start[0],
        dy = t.clientY - start[1],
        commit =
          Math.abs(dx) > 75 &&
          Math.abs(dx) > Math.abs(dy) * 1.7 &&
          axis !== 'y';
      reset();
      if (commit) {
        suppress = true;
        setTimeout(() => (suppress = false), 400);
        const read = dx > 0,
          old = !!(read ? i.read : i.bookmarked),
          change = read ? mark : save;
        change(i, !old)
          .then(() => showSwipeUndo(actionName(dx), () => change(i, old)))
          .catch((err) => status(err.message));
      }
    },
    { passive: true }
  );
  a.addEventListener('touchcancel', reset, { passive: true });
  a.addEventListener(
    'click',
    (e) => {
      if (suppress) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { capture: true }
  );
  return a;
}
let swipeUndoTimer = 0,
  swipeUndoNode = null;
function showSwipeUndo(label, undo) {
  clearTimeout(swipeUndoTimer);
  swipeUndoNode?.remove();
  const node = el('div', undefined, 'rss-swipe-undo'),
    text = el('span', tr(label)),
    button = btn('Undo', async () => {
      clearTimeout(swipeUndoTimer);
      node.remove();
      await undo();
    });
  node.setAttribute('role', 'status');
  node.append(text, button);
  document.body.append(node);
  swipeUndoNode = node;
  swipeUndoTimer = setTimeout(() => {
    node.remove();
    if (swipeUndoNode === node) swipeUndoNode = null;
  }, 7000);
}
async function save(i, saved) {
  await api('bookmark', { id: i.id, saved });
  if (view === 'article') {
    detail.bookmarked = +saved;
    await updateArticleNeighbors();
    renderArticle();
    await load(false);
  } else {
    await load(false);
    await results(true, true);
  }
}
async function mark(i, read) {
  await api('read', { ids: [i.id], read });
  if (view === 'article') {
    detail.read = +read;
    await updateArticleNeighbors();
    renderArticle();
    await load(false);
  } else {
    await load(false);
    await results(true, true);
  }
}
