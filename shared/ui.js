'use strict';
const AppUI = (() => {
  // Same-origin JSON request. Domain callers choose deadlines and user-facing errors.
  async function request(app, action, body, options = {}) {
    const headers = { ['X-Local-' + app]: '1' };
    const init = { headers, cache: 'no-store' };
    const deadline =
      options.timeout == null ? null : AbortSignal.timeout(options.timeout);
    const signal = options.signal;
    if (deadline && signal) init.signal = AbortSignal.any([deadline, signal]);
    else if (deadline || signal) init.signal = deadline || signal;
    if (body !== undefined) {
      init.method = 'POST';
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let response, raw;
    try {
      response = await fetch('/api/' + app.toLowerCase() + '/' + action, init);
      raw = await response.text();
    } catch (cause) {
      const error = Error(cause?.message || 'Request unavailable', { cause });
      error.transport = true;
      error.name = cause?.name || 'Error';
      throw error;
    }
    let data, invalid;
    try {
      data = JSON.parse(raw);
    } catch (cause) {
      invalid = cause;
    }
    if (!response.ok) {
      const message =
        typeof data?.error === 'string' && data.error
          ? data.error
          : options.error || 'Request failed';
      const error = Error(message);
      error.http = response.status;
      error.data = data;
      const retryAfter = response.headers.get('Retry-After');
      if (retryAfter !== null) error.retryAfter = retryAfter;
      throw error;
    }
    if (invalid) {
      const error = Error('Invalid server response', { cause: invalid });
      error.protocol = true;
      throw error;
    }
    return data;
  }
  // Creation is deliberately presentation-neutral: callers supply translated text.
  function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function formatNumber(value, precision = 0) {
    return new Intl.NumberFormat(
      document.documentElement.lang === 'it' ? 'it-IT' : 'en',
      { maximumFractionDigits: precision, useGrouping: false }
    ).format(value);
  }
  function actionButton(text, fn, onError, icon) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = tr(text);
    if (icon) AppIcons.set(button, ...icon);
    button.onclick = () =>
      Promise.resolve()
        .then(fn)
        .catch((e) => onError(e.message));
    return button;
  }
  function status(node, text) {
    node.textContent = tr(text);
    node.hidden = !text;
    report(node, text.endsWith('…') ? '' : text);
  }
  function timeAt(track, x, duration) {
    const r = track.getBoundingClientRect();
    return (
      Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) * duration
    );
  }
  function formatTime(s, precision = 3) {
    const ms = Math.round(Math.max(0, Number.isFinite(s) ? s : 0) * 1000);
    return (
      Math.floor(ms / 60000) +
      ':' +
      String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
      (precision ? '.' + String(ms % 1000).padStart(3, '0') : '')
    );
  }
  function parseTime(value) {
    const text = value.trim().replace(',', '.');
    if (/^\d+(?:\.\d{1,3})?$/.test(text)) return Number(text);
    const match = text.match(/^(?:(\d+):)?(\d+):([0-5]?\d)(?:\.(\d{1,3}))?$/);
    if (!match || (match[1] && Number(match[2]) >= 60)) return NaN;
    return (
      Number(match[1] || 0) * 3600 +
      Number(match[2]) * 60 +
      Number(match[3]) +
      Number('0.' + (match[4] || '0'))
    );
  }
  function number(key, fallback, min, max) {
    try {
      const value = localStorage.getItem(key),
        n = Number(value);
      return value !== null && Number.isInteger(n) && n >= min && n <= max
        ? n
        : fallback;
    } catch {
      return fallback;
    }
  }
  const { nearingLimit, download, offerOriginal } = createUiTransfer();
  const { report, dismiss, menu } = createUiMenus();
  const help = createUiHelp(element);
  const { holdAction, explain, lightDismiss } = help;
  const dialogs = createUiDialogs(element, lightDismiss);
  const { urlPrefix, urlField, ask, choose, discard } = dialogs;
  const { chooseField, calendar, bounded, switchField } = createUiControls(
    element,
    dialogs,
    help
  );
  const position = createUiPosition();
  function back() {
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    const modal =
      document.activeElement?.closest('dialog[open]') || dialogs.at(-1);
    if (modal) {
      if (modal.dispatchEvent(new Event('cancel', { cancelable: true })))
        modal.close();
      return true;
    }
    const menus = [...document.querySelectorAll('details[open]')].filter((d) =>
      d.matches('.app-action-menu,.row-menu,.app-menu')
    );
    if (menus.length) {
      menus.at(-1).open = false;
      return true;
    }
    if (window.peaAppBack?.()) return true;
    const path = location.pathname;
    if (path === '/') return false;
    if (path === '/planner/edit/') {
      document.getElementById('back')?.click();
      return true;
    }
    if (path === '/rss/article/') {
      try {
        const source = new URL(document.referrer);
        if (
          source.origin === location.origin &&
          source.pathname.startsWith('/rss/') &&
          source.pathname !== path
        ) {
          location.replace(source.href);
          return true;
        }
      } catch {}
    }
    if (path === '/planner/' && location.search) {
      location.replace('/planner/');
      return true;
    }
    const app = path.split('/')[1];
    if (path !== '/' + app + '/') {
      location.replace('/' + app + '/');
      return true;
    }
    const firstTab = document.querySelector("main>.app-nav a[href^='#']");
    if (location.hash && location.hash !== firstTab?.hash) {
      location.replace(firstTab?.hash || '#');
      return true;
    }
    const home = document.querySelector('header a[href="/"]');
    if (home) home.click();
    else location.replace('/');
    return true;
  }
  if (typeof window !== 'undefined') window.peaBack = back;
  return {
    request,
    element,
    formatNumber,
    actionButton,
    status,
    timeAt,
    urlPrefix,
    urlField,
    holdAction,
    explain,
    bounded,
    lightDismiss,
    position,
    formatTime,
    parseTime,
    nearingLimit,
    number,
    report,
    dismiss,
    offerOriginal,
    menu,
    discard,
    download,
    ask,
    choose,
    chooseField,
    switchField,
    calendar,
    back,
  };
})();
