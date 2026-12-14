'use strict';

let shakeToken = 0,
  shakeEnabled = false,
  shakeForeground = true,
  lastShake = -Infinity;
function syncRssShake() {
  const on = reading && shakeForeground && !document.hidden;
  if (on === shakeEnabled) return;
  shakeEnabled = on;
  shakeToken++;
  window.PeaNative?.setRssShake?.(on, shakeToken);
}
window.peaRssShake = (token, strength) => {
  if (
    !shakeEnabled ||
    token !== shakeToken ||
    document.hidden ||
    !shakeForeground ||
    !ready ||
    strength < 1.8 ||
    document.querySelector('dialog[open]') ||
    performance.now() - lastShake < 1200
  )
    return;
  lastShake = performance.now();
  setUnread(true);
};
window.peaRssForeground = () => {
  shakeForeground = true;
  shakeEnabled = false;
  syncRssShake();
  if (reading && ready) load().catch((e) => status(e.message));
};
window.peaRssBackground = () => {
  shakeForeground = false;
  syncRssShake();
};
if (reading) {
  document.addEventListener('visibilitychange', syncRssShake);
  addEventListener('pagehide', () => {
    shakeForeground = false;
    syncRssShake();
  });
  addEventListener('pageshow', /** Resume shake detection and restore the saved filter after history navigation. */ (e) => {
    shakeForeground = true;
    syncRssShake();
    if (e.persisted) {
      try {
        unread = localStorage.getItem('rss-unread') !== 'false';
      } catch {}
      syncUnreadFilter();
      load().catch((e) => status(e.message));
    }
  });
  syncRssShake();
}
if (reading) {
  $('new-folder').onclick = () => newFolder().catch((e) => status(e.message));
  if (view === 'category') {
    const heading = $('category-title');
    heading.tabIndex = 0;
    heading.setAttribute('aria-description', tr('Hold for folder actions'));
    holdFolder(heading, () => $('category-menu').firstElementChild);
    window.peaAppBack = () => {
      location.replace(
        scope.subcategory ? categoryURL(scope.category) : '/rss/'
      );
      return true;
    };
  }
  syncUnreadFilter();
  /** Toggle the collection filter on tap or keyboard activation. */
  $('unread').onclick = () => setUnread(!unread);
  $('refresh-feeds').onclick = () =>
    refresh(
      data.feeds.filter(
        (f) =>
          view !== 'category' ||
          (f.category === scope.category && f.subcategory === scope.subcategory)
      )
    ).catch((e) => status(e.message));
  $('mark-all').onclick = async () => {
    try {
      if (
        await AppUI.ask(
          view === 'category'
            ? 'Mark this category as read?'
            : 'Mark all articles as read?'
        )
      ) {
        await api('mark_all', scope);
        await load();
      }
    } catch (e) {
      status(e.message);
    }
  };
}
if (view === 'article') {
  const header = document.querySelector('body>header');
  const back = btn('', () => AppUI.back(), 'arrow-left', 'Back');
  AppUI.explain(back, 'Back', 'Return to the article list.');
  header.prepend(back);
  const actions = el('div', undefined, 'rss-article-actions');
  actions.id = 'reader-actions';
  actions.setAttribute('role', 'group');
  actions.setAttribute('aria-label', tr('Article actions'));
  header.querySelector('.actions').append(actions);
  const panel = $('article-detail');
  let start = null;
  panel.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      start =
        e.touches.length === 1 &&
        t.clientX > 24 &&
        t.clientX < innerWidth - 24 &&
        !e.target.closest('a,button,input,select')
          ? [t.clientX, t.clientY]
          : null;
    },
    { passive: true }
  );
  panel.addEventListener(
    'touchcancel',
    () => {
      start = null;
    },
    { passive: true }
  );
  panel.addEventListener(
    'touchend',
    (e) => {
      if (!start) return;
      const t = e.changedTouches[0],
        dx = t.clientX - start[0],
        dy = t.clientY - start[1];
      start = null;
      if (
        Math.abs(dx) >= 75 &&
        Math.abs(dx) > Math.abs(dy) * 1.7 &&
        !window.getSelection()?.toString()
      )
        navigateArticle(
          dx < 0 ? articleNeighbors.next : articleNeighbors.previous
        );
    },
    { passive: true }
  );
  window.peaAppBack = () => {
    if (!readingContext) return false;
    location.replace(readingContext.origin);
    return true;
  };
}
if (listView) {
  if ('IntersectionObserver' in window) {
    paginationObserver = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((e) => e.isIntersecting) &&
          !document.hidden &&
          !restoringPosition &&
          !loadingResults &&
          !$('more').hidden &&
          offset - listStart < LIST_LIMIT
        ) {
          paginationObserver.disconnect();
          results(false).catch((e) => status(e.message));
        }
      },
      { rootMargin: '320px' }
    );
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) observeMore();
    });
  }
  for (const button of document.querySelectorAll(
    '.rss-list-toolbar [data-sort]'
  )) {
    button.onclick = () => {
      const next = button.dataset.sort;
      if (next === sort) return;
      sort = next;
      syncSortButtons();
      try {
        if (view !== 'history') localStorage.setItem('rss-sort', sort);
      } catch {}
      results().catch((e) => status(e.message));
    };
  }
  syncSortButtons();
  if (view === 'category') {
    const input = $('folder-search-query'),
      row = $('folder-search-row'),
      toggle = $('folder-search-toggle');
    input.value =
      typeof savedPosition?.filter?.q === 'string'
        ? savedPosition.filter.q
        : '';
    let timer = 0;
    const setOpen = (open, focus = false) => {
      row.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (open && focus) input.focus();
    };
    setOpen(!!input.value);
    const close = () => {
      clearTimeout(timer);
      const changed = !!input.value.trim();
      input.value = '';
      setOpen(false);
      input.blur();
      if (changed) results().catch((e) => status(e.message));
    };
    toggle.onclick = () => {
      if (row.hidden) setOpen(true, true);
      else close();
    };
    input.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => results().catch((e) => status(e.message)), 250);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        toggle.focus();
      }
    });
  }
  $('previous-articles').onclick = () =>
    results(true, false, Math.max(0, listStart - LIST_LIMIT)).catch((e) =>
      status(e.message)
    );
  $('more').onclick = () => results(false).catch((e) => status(e.message));
  if (view === 'search') {
    $('search-query').value = params.has('q')
      ? params.get('q')
      : savedPosition?.filter?.q || '';
    let timer;
    $('search-query').oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => results().catch((e) => status(e.message)), 250);
    };
  }
}
if ($('feed-dialog')) bindFeedEditor();
if (view === 'settings') {
  bindRssSettings();
  initSettingsPanel();
}
async function autoRefresh() {
  if (
    !ready ||
    busy ||
    savingFeed ||
    document.querySelector('dialog[open]') ||
    document.hidden ||
    !reading
  )
    return;
  const min = data.preferences.foreground;
  if (!min) return;
  const due = data.feeds.filter(
    (f) =>
      Date.now() >=
      Math.max(
        (f.next_foreground || 0) * 1000,
        (attempts.get(f.id) || 0) + min * 60000
      )
  );
  if (due.length) await refresh(due, true);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && reading)
    load()
      .then(autoRefresh)
      .catch((e) => status(e.message));
});
if (reading)
  setInterval(async () => {
    if (document.hidden || busy || document.querySelector('dialog[open]'))
      return;
    try {
      const old = JSON.stringify([
        data.categories,
        data.rules,
        data.feeds.map((f) => [f.id, f.last_fetch, f.unread, f.total]),
      ]);
      await load(false);
      if (
        old !==
        JSON.stringify([
          data.categories,
          data.rules,
          data.feeds.map((f) => [f.id, f.last_fetch, f.unread, f.total]),
        ])
      )
        await renderReader();
      await autoRefresh();
    } catch (e) {
      status(e.message);
    }
  }, 30000);
(async () => {
  try {
    if (location.pathname === '/rss/manage/') {
      const c = params.get('category');
      location.replace(
        c ? categoryURL(c, params.get('subcategory') || '') : '/rss/'
      );
      return;
    }
    await load(false);
    if (!localStorage.getItem('rss-preferences-migrated')) {
      const old = localStorage.getItem('rss-auto-refresh');
      if (old !== null && [0, 5, 15, 30, 60].includes(Number(old)))
        data.preferences = await api('preferences', {
          foreground: Number(old),
        });
      localStorage.setItem('rss-preferences-migrated', '1');
    }
    if (view === 'article') await loadArticle();
    else {
      restoringPosition =
        !!savedPosition &&
        (view === 'reader' ||
          (listView &&
            JSON.stringify(savedPosition.filter) ===
              JSON.stringify(articleFilter())));
      if (restoringPosition && listView) {
        listStart = Math.max(
          0,
          Math.min(100000, Number(savedPosition.start) || 0)
        );
        offset =
          listStart +
          Math.min(LIST_LIMIT, Math.max(40, Number(savedPosition.count) || 40));
      }
      await draw();
      if (restoringPosition)
        await AppUI.position.restore(savedPosition, articleRows);
      restoringPosition = false;
      observeMore();
      await autoRefresh();
    }
  } catch (e) {
    status(e.message);
  }
})();
