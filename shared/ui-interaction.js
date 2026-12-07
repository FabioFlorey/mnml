'use strict';

// Action menus, status notices and contextual hold/help interactions.
function createUiMenus() {
  let notice = null;
  function dismiss() {
    if (!notice) return;
    notice.source.classList.remove('app-status-obscured');
    notice.element.remove();
    notice = null;
  }
  function report(source, text) {
    if (notice?.source === source) dismiss();
    if (!text) return;
    const modal = [...document.querySelectorAll('dialog[open]')].at(-1);
    const rect = source.getBoundingClientRect();
    if (
      (!modal || modal.contains(source)) &&
      rect.bottom > 0 &&
      rect.top < innerHeight &&
      !source.hidden
    )
      return;
    dismiss();
    const element = document.createElement('div'),
      message = document.createElement('span'),
      close = document.createElement('button');
    element.className = 'app-notice';
    element.setAttribute('role', 'status');
    message.textContent = typeof tr === 'function' ? tr(text) : text;
    close.type = 'button';
    AppIcons.set(close, 'xmark', 'Dismiss message');
    close.onclick = dismiss;
    element.append(message, close);
    (modal || document.body).append(element);
    source.classList.add('app-status-obscured');
    notice = { source, element };
    if (modal)
      modal.addEventListener(
        'close',
        () => {
          if (notice?.element === element) dismiss();
        },
        { once: true }
      );
  }
  const nativeMenuGrouping =
    typeof HTMLDetailsElement !== 'undefined' &&
    'name' in HTMLDetailsElement.prototype;
  function menu(label, buttons) {
    const details = document.createElement('details'),
      summary = document.createElement('summary'),
      panel = document.createElement('div');
    details.className = 'app-action-menu';
    if (nativeMenuGrouping) details.name = 'mnml-action-menu';
    panel.className = 'app-menu app-menu-panel';
    AppIcons.set(summary, 'ellipsis', label);
    for (const button of buttons) {
      const label = button.getAttribute('aria-label') || button.textContent;
      if (button.classList.contains('icon-only')) {
        button.classList.remove('icon-only');
        button.classList.add('icon-label');
        button.append(document.createTextNode(label));
      }
      panel.append(button);
    }
    details.append(summary, panel);
    panel.addEventListener('click', (e) => {
      if (e.target.closest('button')) details.open = false;
    });
    return details;
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', (e) => {
      for (const menu of document.querySelectorAll('.app-action-menu[open]'))
        if (!menu.contains(e.target)) menu.open = false;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape')
        for (const menu of document.querySelectorAll(
          '.app-action-menu[open]'
        )) {
          menu.open = false;
          menu.firstElementChild.focus();
        }
    });
    if (!nativeMenuGrouping)
      document.addEventListener(
        'toggle',
        (e) => {
          if (e.target.open && e.target.matches?.('.app-action-menu'))
            for (const menu of document.querySelectorAll(
              '.app-action-menu[open]'
            ))
              if (menu !== e.target) menu.open = false;
        },
        true
      );
  }

  return { report, dismiss, menu };
}

function createUiHelp(element) {
  // When a hold opens a dialog under the finger, Android/Chromium may
  // retarget the eventual synthetic click to a button in that dialog.
  // Consume that click globally, but disarm on a new intentional press.
  let heldClick = false;
  if (typeof document !== 'undefined') {
    document.addEventListener(
      'pointerdown',
      () => {
        heldClick = false;
      },
      true
    );
    document.addEventListener(
      'click',
      (e) => {
        if (!heldClick) return;
        heldClick = false;
        if (e.detail !== 0 || e.pointerType === 'touch') {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true
    );
  }
  // Context actions on touch hold, mouse context menu and keyboard.
  function holdAction(node, callback) {
    let timer = 0,
      point = null,
      suppressed = false;
    const cancel = () => {
      clearTimeout(timer);
      timer = 0;
      point = null;
    };
    const open = () => {
      if (point) heldClick = true;
      cancel();
      suppressed = true;
      callback();
    };
    node.addEventListener('pointerdown', (e) => {
      cancel();
      const control = e.target.closest(
        'button,a,input,select,textarea,summary'
      );
      if (control && control !== node) return;
      suppressed = false;
      if (e.isPrimary && e.button === 0) {
        point = [e.clientX, e.clientY];
        timer = setTimeout(open, 500);
      }
    });
    node.addEventListener('pointermove', (e) => {
      if (point && Math.hypot(e.clientX - point[0], e.clientY - point[1]) > 10)
        cancel();
    });
    for (const name of [
      'pointerup',
      'pointercancel',
      'pointerleave',
      'lostpointercapture',
    ])
      node.addEventListener(name, cancel);
    node.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) cancel();
      },
      { passive: true }
    );
    node.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!suppressed) open();
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        open();
      }
    });
    node.addEventListener(
      'click',
      (e) => {
        if (suppressed && e.detail !== 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          suppressed = false;
        }
      },
      true
    );
    node.setAttribute('aria-haspopup', 'dialog');
    return cancel;
  }
  // Reusable opt-in purpose explanations. No global bindings on document text.
  let helpDialog, helpTitle, helpBody;
  const helpBound = new WeakSet(),
    activeHolds = new Set();
  function lightDismiss(dialog) {
    let pressed = false;
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.target === dialog &&
        (e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom)
      );
    };
    dialog.addEventListener('pointerdown', (e) => {
      pressed = e.isPrimary && e.button === 0 && outside(e);
    });
    dialog.addEventListener('pointercancel', () => {
      pressed = false;
    });
    dialog.addEventListener('click', (e) => {
      const close = pressed && outside(e);
      pressed = false;
      if (close) {
        e.preventDefault();
        dialog.close();
      }
    });
  }
  function explain(node, title, description, afterClose) {
    if (!node || helpBound.has(node)) return node;
    helpBound.add(node);
    node.setAttribute('aria-description', tr('hold for explanation'));
    node.classList.add('app-explain');
    const stop = holdAction(node, () => {
      const modal =
        document.activeElement?.closest('dialog[open]') ||
        [...document.querySelectorAll('dialog[open]')].at(-1);
      if (
        document.hidden ||
        !node.isConnected ||
        (modal && !modal.contains(node))
      )
        return;
      if (!helpDialog) {
        helpDialog = document.createElement('dialog');
        helpDialog.id = 'app-icon-help';
        helpDialog.setAttribute('aria-labelledby', 'app-help-title');
        const head = document.createElement('div'),
          close = document.createElement('button');
        head.className = 'app-dialog-head';
        helpTitle = document.createElement('h2');
        helpTitle.id = 'app-help-title';
        close.type = 'button';
        AppIcons.set(close, 'xmark', 'Close explanation');
        close.onclick = () => helpDialog.close();
        helpBody = document.createElement('p');
        head.append(helpTitle, close);
        helpDialog.append(head, helpBody);
        lightDismiss(helpDialog);
      }
      helpTitle.textContent = tr(typeof title === 'function' ? title() : title);
      helpBody.textContent = tr(
        typeof description === 'function' ? description() : description
      );
      document.body.append(helpDialog);
      if (afterClose)
        helpDialog.addEventListener('close', afterClose, { once: true });
      helpDialog.showModal();
    });
    node.addEventListener('pointerdown', (e) => {
      if (e.isPrimary && e.button === 0) activeHolds.add(stop);
    });
    return node;
  }
  if (typeof document !== 'undefined') {
    const cancelHolds = () => {
      for (const stop of activeHolds) stop();
      activeHolds.clear();
    };
    for (const name of ['pointerup', 'pointercancel', 'scroll'])
      document.addEventListener(name, cancelHolds, name === 'scroll');
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary) cancelHolds();
      },
      true
    );
    document.addEventListener('visibilitychange', () => {
      cancelHolds();
      if (document.hidden && helpDialog?.open) helpDialog.close();
    });
    window.addEventListener('pagehide', cancelHolds);
  }

  return { holdAction, explain, lightDismiss };
}
