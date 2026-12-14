'use strict';

function rememberReading(id, context) {
  try {
    sessionStorage.setItem(
      'rss-reading-context',
      JSON.stringify({
        id,
        filter: context.filter,
        origin: context.origin,
        order: context.order,
      })
    );
  } catch {}
}
function getReadingContext(i) {
  try {
    const c = JSON.parse(
      sessionStorage.getItem('rss-reading-context') || 'null'
    );
    if (
      !params.has('alert') &&
      c?.id === i.id &&
      c.filter &&
      typeof c.origin === 'string'
    ) {
      const u = new URL(c.origin, location.origin);
      if (
        u.origin === location.origin &&
        [
          '/rss/category/',
          '/rss/search/',
          '/rss/bookmarks/',
          '/rss/history/',
        ].includes(u.pathname)
      )
        return {
          filter:
            u.pathname === '/rss/category/'
              ? {
                  ...c.filter,
                  category: u.searchParams.get('category') || '',
                  subcategory: u.searchParams.get('subcategory') || '',
                }
              : c.filter,
          origin: u.pathname + u.search,
          order:
            u.pathname === '/rss/history/' && Array.isArray(c.order)
              ? c.order
              : null,
        };
    }
  } catch {}
  return {
    filter: {
      category: i.category,
      subcategory: i.subcategory,
      unread: true,
      sort: 'newest',
    },
    origin: categoryURL(i.category, i.subcategory),
  };
}
async function updateArticleNeighbors() {
  const i = detail;
  if (!i || !readingContext) return;
  if (readingContext.order) {
    const idx = readingContext.order.indexOf(i.id);
    articleNeighbors = {
      previous: idx > 0 ? readingContext.order[idx - 1] : null,
      next: idx >= 0 ? readingContext.order[idx + 1] || null : null,
    };
    return;
  }
  articleNeighbors = await api('query', {
    ...readingContext.filter,
    anchor: i.id,
  });
}
/** Stop narration before transferring the reading context to the adjacent article. */
function navigateArticle(id) {
  if (!id || !readingContext) return;
  articleNarration?.stop();
  rememberReading(id, readingContext);
  location.replace('/rss/article/?id=' + id);
}
async function fetchFullArticle() {
  if (
    !detail ||
    extracting ||
    !canExtract(detail) ||
    detail.extracted ||
    !detail.url
  )
    return;
  extracting = true;
  syncArticleExtract();
  status('Fetching…');
  try {
    const d = await api('extract', { id: detail.id });
    // Keep the latest local bookmark/read state if changed while fetching.
    detail.content = d.content;
    detail.blocks = d.blocks;
    detail.extracted = d.extracted;
    refreshArticleContent();
    status('');
  } catch (e) {
    status(e.message || 'Could not fetch full article');
  } finally {
    extracting = false;
    syncArticleExtract();
  }
}
function translationActions(i) {
  const url = articleURL(i.url);
  if (!url) return null;
  const group = el('div', undefined, 'rss-translation-actions');
  const original = el(
    'a',
    tr(youtubeArticle(i) ? 'Watch on YouTube' : 'Open original article'),
    'rss-original'
  );
  original.href = url;
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  group.append(original);
  if (!youtubeArticle(i))
    for (const [lang, label] of [
      ['en', 'Translate to English'],
      ['it', 'Translate to Italian'],
    ]) {
      const a = el('a', tr(label)),
        target = new URL('https://translate.google.com/translate');
      target.search = new URLSearchParams({
        sl: 'auto',
        tl: lang,
        u: url,
      }).toString();
      a.href = target.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', tr(label) + ' · Google Translate');
      group.append(a);
    }
  return group;
}
// A single safe article renderer. The API returns typed blocks, never
// publisher HTML; resource URLs are opaque same-origin item/media keys.
function youtubeArticle(i) {
  try {
    return [
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
      'youtu.be',
      'www.youtu.be',
    ].includes(new URL(i.url).hostname);
  } catch {
    return false;
  }
}
function canExtract(i) {
  try {
    return (
      !youtubeArticle(i) &&
      !/[.](mp4|webm|mov|m4v|ogv|mp3|m4a|aac|ogg|wav|flac|opus|m3u8|mpd)$/i.test(
        new URL(i.url).pathname
      )
    );
  } catch {
    return false;
  }
}
let articleBody = null,
  articleBodyKey = '',
  activeMedia = null;
function disposeMedia() {
  if (!articleBody) return;
  stopRssYoutubeFrames(articleBody);
  for (const m of articleBody.querySelectorAll('audio,video')) {
    m.pause();
    m.removeAttribute('src');
    m.load();
  }
  activeMedia = null;
  articleBody = null;
  articleBodyKey = '';
}
function playbackBlock(i, b, url) {
  const box = el(
    'figure',
    undefined,
    'rss-player ' +
      (b.kind === 'video' ? 'rss-player-video' : 'rss-player-audio')
  );
  const m = el(b.kind);
  m.preload = 'none';
  m.setAttribute('playsinline', '');
  m.setAttribute(
    'aria-label',
    b.label || tr(b.kind === 'video' ? 'Video' : 'Audio')
  );
  m.hidden = true;
  const tools = el('div', undefined, 'rss-player-controls'),
    play = btn('', () => {}, 'play', 'Play'),
    stop = btn('', () => {}, 'stop', 'Stop'),
    seek = el('input'),
    time = el('span', '0:00', 'rss-player-time'),
    notice = el('span', '', 'rss-player-status');
  seek.type = 'range';
  seek.min = '0';
  seek.max = '1';
  seek.step = '.1';
  seek.value = '0';
  seek.disabled = true;
  seek.setAttribute('aria-label', tr('Seek'));
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const stamp = (t) =>
    Number.isFinite(t)
      ? Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
      : '—';
  const sync = () => {
    const paused = m.paused || m.ended;
    const label = paused ? 'Play' : 'Pause';
    if (play.getAttribute('aria-label') !== tr(label))
      AppIcons.set(play, paused ? 'play' : 'pause', label);
    seek.disabled = !Number.isFinite(m.duration) || m.duration <= 0;
    if (!seek.disabled) {
      seek.max = String(m.duration);
      seek.value = String(m.currentTime);
    }
    time.textContent =
      stamp(m.currentTime) +
      (Number.isFinite(m.duration) ? ' / ' + stamp(m.duration) : '');
  };
  play.onclick = async () => {
    if (!m.paused) {
      m.pause();
      return;
    }
    stopRssYoutubeFrames(articleBody);
    if (activeMedia && activeMedia !== m) activeMedia.pause();
    activeMedia = m;
    notice.hidden = true;
    if (!m.hasAttribute('src')) {
      m.src = url;
      if (b.kind === 'video') m.hidden = false;
    }
    try {
      await m.play();
    } catch {
      notice.hidden = false;
      notice.textContent = tr('Media unavailable');
      sync();
    }
  };
  stop.onclick = () => {
    m.pause();
    if (m.readyState)
      try {
        m.currentTime = 0;
      } catch {}
    m.removeAttribute('src');
    m.load();
    if (b.kind === 'video') m.hidden = true;
    notice.hidden = true;
    sync();
  };
  seek.oninput = () => {
    if (Number.isFinite(m.duration)) m.currentTime = Number(seek.value);
  };
  for (const event of [
    'loadedmetadata',
    'durationchange',
    'timeupdate',
    'play',
    'pause',
    'ended',
    'emptied',
  ])
    m.addEventListener(event, sync);
  m.addEventListener('error', () => {
    if (!m.hasAttribute('src')) return;
    notice.hidden = false;
    notice.textContent = tr('Media unavailable');
    sync();
  });
  tools.append(explain(play, 'play'), explain(stop, 'stop'), seek, time);
  if (b.kind === 'video') {
    const full = btn(
      '',
      () => {
        if (m.hasAttribute('src'))
          (m.requestFullscreen?.() || Promise.resolve()).catch(() => {});
      },
      'expand',
      'Fullscreen'
    );
    tools.append(explain(full, 'fullscreen'));
  }
  const cap = el(
    'figcaption',
    b.label || tr(b.kind === 'video' ? 'Video' : 'Audio')
  );
  box.append(cap, m, tools, notice);
  return box;
}
let streamToken = 0,
  streamPending = null;
window.peaRssStreamResult = (token, error) => {
  if (!streamPending || token !== streamPending.token) return;
  const { buttons, notice } = streamPending;
  clearTimeout(streamPending.timer);
  streamPending = null;
  for (const b of buttons) b.disabled = false;
  notice.hidden = !error;
  notice.textContent = error ? tr(error) : '';
};
function streamBlock(i, b) {
  const box = el('figure', undefined, 'rss-player rss-stream'),
    cap = el('figcaption', b.label || b.kind.toUpperCase()),
    tools = el('div', undefined, 'rss-player-controls'),
    notice = el('span', '', 'rss-player-status');
  notice.hidden = true;
  notice.setAttribute('role', 'status');
  if (!window.PeaNative?.rssPlayStream) {
    const a = el('a', undefined, 'rss-external-media');
    a.href = articleURL(b.url);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.append(AppIcons.svg('play'), el('span', tr('Open stream')));
    box.append(cap, a);
    return box;
  }
  const open = (license) => {
    if (
      streamPending ||
      !box.isConnected ||
      !detail ||
      detail.id !== i.id ||
      document.hidden
    )
      return;
    stopRssYoutubeFrames(articleBody);
    for (const m of articleBody?.querySelectorAll('audio,video') || [])
      m.pause();
    notice.hidden = true;
    const token = ++streamToken,
      buttons = [play, drm];
    for (const n of buttons) n.disabled = true;
    streamPending = {
      token,
      buttons,
      notice,
      timer: setTimeout(
        () => window.peaRssStreamResult(token, 'Stream unavailable'),
        15000
      ),
    };
    window.PeaNative.rssPlayStream(i.id, b.key, license, token);
  };
  const play = btn('', () => open(''), 'play', 'Play'),
    drm = btn(
      '',
      async () => {
        const license = await AppUI.ask('Widevine license URL', '', {
          title: 'Widevine',
          inputMode: 'url',
          maxLength: 2048,
          confirmLabel: 'Play',
        });
        if (!license?.trim()) return;
        try {
          const u = new URL(license.trim());
          if (
            u.protocol !== 'https:' ||
            u.username ||
            u.password ||
            u.hash ||
            u.port
          )
            throw Error();
          open(u.href);
        } catch {
          notice.hidden = false;
          notice.textContent = tr('Use an HTTPS license URL');
        }
      },
      'gear',
      'Widevine'
    );
  tools.append(play, drm, el('span', b.kind.toUpperCase(), 'rss-player-time'));
  explainDisabled(play, 'stream');
  explainDisabled(drm, 'drm');
  box.append(cap, tools, notice);
  return box;
}
function renderArticleBody(i) {
  const original = Array.isArray(i.blocks) ? i.blocks : [];
  const primary = primaryRssVideo(i);
  const blocks = primary
    ? [primary, ...original.filter((b) => b !== primary)]
    : original;
  const key = JSON.stringify([
    i.id,
    i.content,
    i.summary,
    blocks,
    !!data.preferences.images,
  ]);
  if (articleBody && key === articleBodyKey) return articleBody;
  disposeMedia();
  articleBodyKey = key;
  const body = el('div', undefined, 'rss-detail-content');
  articleBody = body;
  const description =
    !blocks.some((b) => b.kind === 'text') && (i.content || i.summary);
  if (description && !primary) body.append(el('p', description));
  if (!blocks.length) return body;
  for (const b of blocks) {
    if (b.kind === 'text') {
      body.append(el('p', b.text));
      continue;
    }
    if (b.kind === 'external') {
      const player = youtubeRssBlock(i, b, b === primary);
      if (player) body.append(player);
      if (b === primary && description) body.append(el('p', description));
      continue;
    }
    if (!/^[a-f0-9]{32}$/.test(b.key || '')) continue;
    const url = '/api/rss/media/' + i.id + '/' + b.key;
    if (b.kind === 'image') {
      if (!data.preferences.images) continue;
      const f = el('figure', undefined, 'rss-inline-image'),
        img = el('img');
      img.alt = b.label || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = url;
      img.onerror = () => {
        f.remove();
      };
      f.append(img);
      if (b.label) f.append(el('figcaption', b.label));
      body.append(f);
    } else if (b.kind === 'video' || b.kind === 'audio')
      body.append(playbackBlock(i, b, url));
    else if (b.kind === 'hls' || b.kind === 'dash')
      body.append(streamBlock(i, b));
    if (b === primary && description) body.append(el('p', description));
  }
  return body;
}
window.addEventListener('pagehide', disposeMedia);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && articleBody) {
    stopRssYoutubeFrames(articleBody);
    for (const m of articleBody?.querySelectorAll('audio,video') || [])
      m.pause();
  }
});
/** Speak the visible article paragraphs, without navigating to the publisher or loading media. */
function spokenArticle() {
  if (!detail || !articleBody?.isConnected) return null;
  const title = (detail.title || '').trim();
  const lines = [];
  if (title) lines.push(title);
  for (const p of articleBody.querySelectorAll(':scope > p')) {
    const text = p.textContent.trim();
    if (text && !(lines.length === 1 && text === title)) lines.push(text);
  }
  return lines.join('\n');
}

let articleNarration;
/** Reuse one voice chooser and player across bookmark, extraction and read-state redraws. */
function articleSpeechButton() {
  if (typeof window.PeaNative?.readAloud !== 'function') return null;
  if (!articleNarration) {
    const dialog = el('dialog', undefined, 'narration-dialog');
    const reader = createNarration(spokenArticle, /** Stop competing article media on explicit Play. */ () => {
      dialog.close();
      stopRssYoutubeFrames(articleBody);
      for (const player of articleBody.querySelectorAll('audio,video')) player.pause();
    });
    if (!reader) return null;
    const label = tr('Read aloud');
    dialog.setAttribute('aria-label', label);
    const head = el('div', undefined, 'app-dialog-head');
    const close = btn('', /** Dismiss without requesting speech. */ () => dialog.close(), 'xmark', 'Close');
    head.append(el('strong', label), close);
    dialog.append(head, reader.fields);
    AppUI.lightDismiss(dialog);
    document.body.append(dialog);
    const open = el('button', undefined, 'narration-open');
    open.type = 'button';
    open.append(AppIcons.svg('file-audio'), el('span', label));
    open.onclick = /** Resolve article content on Play, including any newly extracted body. */ () => dialog.showModal();
    articleNarration = {open, dialog, stop: reader.stop};
  }
  return articleNarration.open;
}

/** Refresh the article header without restarting media or duplicating the speech controls. */
function renderArticle() {
  const p = $('article-detail');
  if (!detail) {
    articleNarration?.stop();
    articleNarration?.dialog.close();
    disposeMedia();
    p.replaceChildren();
    return;
  }
  const i = detail,
    title = el('h1', i.title || tr('Article'), 'rss-detail-title'),
    meta = el(
      'p',
      [i.source, stamp(i.published)].filter(Boolean).join(' · '),
      'rss-empty'
    ),
    actions = $('reader-actions'),
    img =
      primaryRssVideo(i) ||
      (Array.isArray(i.blocks) &&
        i.blocks.some((b) => b.kind === 'image' && b.url === i.image))
        ? null
        : thumb(i, 'rss-detail-image');
  const head = document.createDocumentFragment();
  title.title = i.title || tr('Article');
  p.classList.toggle('rss-video-mode', !!primaryRssVideo(i));
  head.append(title, meta);
  const bookmark = explain(bookmarkButton(i), 'bookmark'),
    read = explain(readButton(i), 'read');
  const nav = document.querySelector('.rss-views'),
    extra = el('div', undefined, 'rss-reader-tools');
  const menu = AppUI.menu(tr('Article actions'), [extra]);
  const panel = menu.lastElementChild,
    links =
      primaryRssVideo(i)?.kind === 'external' ? null : translationActions(i);
  const listen = articleSpeechButton();
  if (listen) panel.append(listen);
  if (links) panel.append(links);
  panel.append(nav);
  panel.addEventListener('click', (e) => {
    if (e.target.closest('a')) menu.open = false;
  });
  const focus = actions.contains(document.activeElement)
    ? document.activeElement
    : null;
  const focusIndex = focus
    ? [...actions.children].findIndex((n) => n.contains(focus))
    : -1;
  actions.replaceChildren(bookmark, read, menu);
  if (focusIndex >= 0)
    [bookmark, read, menu.firstElementChild][focusIndex].focus({
      preventScroll: true,
    });
  if (canExtract(i) && i.url && !i.extracted) {
    const fetch = btn('FETCH ARTICLE', fetchFullArticle);
    fetch.dataset.articleExtract = '';
    fetch.disabled = extracting;
    extra.append(fetch);
    explainDisabled(fetch, 'extract');
  }
  const shares = shareActions(i);
  for (const button of [...shares.children])
    extra.append(explain(button, button.dataset.shareKind));
  if (img && !primaryRssVideo(i)) head.append(img);
  const body = renderArticleBody(i);
  for (const child of [...p.children]) if (child !== body) child.remove();
  p.prepend(head);
  if (body.parentElement !== p) p.append(body);
  renderArticleNavigation(p);
  scheduleRssTitleFit();
}
function syncArticleExtract() {
  const button = $('reader-actions').querySelector('[data-article-extract]');
  if (!button) return;
  if (detail.extracted) {
    const wrapper = button.parentElement;
    if (wrapper.matches('.rss-reader-tools')) button.remove();
    else wrapper.remove();
  } else button.disabled = extracting;
}
function refreshArticleContent() {
  const p = $('article-detail'),
    old = articleBody,
    body = renderArticleBody(detail);
  if (old !== body) {
    if (old?.parentElement === p) old.replaceWith(body);
    else p.insertBefore(body, p.querySelector('.rss-detail-nav'));
  }
  const existing = p.querySelector('.rss-detail-image'),
    inline =
      Array.isArray(detail.blocks) &&
      detail.blocks.some((b) => b.kind === 'image' && b.url === detail.image);
  if (
    existing &&
    (inline || !data.preferences.images || primaryRssVideo(detail))
  )
    existing.remove();
  else if (!existing && !inline && !primaryRssVideo(detail)) {
    const img = thumb(detail, 'rss-detail-image');
    if (img) p.insertBefore(img, body);
  }
}
function renderArticleNavigation(p = $('article-detail')) {
  p.querySelector('.rss-detail-nav')?.remove();
  const nav = el('div', undefined, 'rss-detail-nav');
  for (const [label, id, icon] of [
    ['Previous article', articleNeighbors.previous, 'arrow-left'],
    ['Next article', articleNeighbors.next, 'arrow-right'],
  ])
    if (id) {
      const direction = label === 'Previous article' ? 'previous' : 'next';
      const button = explain(
        btn('', () => navigateArticle(id), icon, label),
        direction
      );
      button.dataset.direction = direction;
      nav.append(button);
    }
  if (nav.childElementCount) p.append(nav);
}
async function loadArticle() {
  const id = Number(new URL(location.href).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) throw Error('Article not found');
  const alert = params.get('alert');
  detail = await api('article', { id, ...(alert ? { alert } : {}) });
  readingContext = getReadingContext(detail);
  if (!detail.read) {
    await api('read', { ids: [id], read: true });
    detail.read = 1;
  }
  const images = !!data.preferences.images;
  renderArticle();
  await load(false);
  if (images !== !!data.preferences.images) refreshArticleContent();
  // Neighbor lookup changes only the navigation footer. Preserve the active
  // header controls and their pending touch holds while the query resolves.
  await updateArticleNeighbors();
  renderArticleNavigation();
  if (data.preferences.auto_extract) await fetchFullArticle();
}
async function draw() {
  renderSubscriptions();
  if (reading) await renderReader();
  else if (listView) await results(true, restoringPosition);
  else if (view === 'settings') renderSettings();
}
