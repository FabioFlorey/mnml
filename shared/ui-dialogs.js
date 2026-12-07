'use strict';

// URL entry and modal lifecycle; callers own validation and results.
function createUiDialogs(element, lightDismiss) {
  // A new web address starts with an editable scheme. A complete pasted
  // URL replaces the untouched starter, never an address the user edited.
  const urlPrefix = 'https://';
  const urlBound = new WeakSet();
  function urlField(input) {
    if (urlBound.has(input)) return input;
    urlBound.add(input);
    input.classList.add('app-url-field');
    input.autocapitalize = 'off';
    input.spellcheck = false;
    input.autocomplete = 'off';
    // The URL input type does not expose a writable caret position. These
    // fields use type=text + inputmode=url, retaining the URL keyboard.
    // Android may place the caret again after focus or the initial touch.
    let placement = 0,
      firstTap = null;
    const cancel = () => {
      placement++;
    };
    function placeStarter() {
      const token = ++placement;
      const move = () => {
        if (
          token === placement &&
          document.activeElement === input &&
          input.value === urlPrefix &&
          input.inputMode === 'url'
        )
          input.setSelectionRange(urlPrefix.length, urlPrefix.length);
      };
      move();
      requestAnimationFrame(move);
      setTimeout(move, 100);
    }
    input.addEventListener('focus', placeStarter);
    input.addEventListener('blur', () => {
      cancel();
      firstTap = null;
    });
    input.addEventListener('pointerdown', (e) => {
      cancel();
      firstTap =
        document.activeElement !== input && input.value === urlPrefix
          ? { x: e.clientX, y: e.clientY, time: performance.now() }
          : null;
    });
    input.addEventListener('pointermove', (e) => {
      if (
        firstTap &&
        Math.hypot(e.clientX - firstTap.x, e.clientY - firstTap.y) > 10
      ) {
        firstTap = null;
        cancel();
      }
    });
    input.addEventListener('pointercancel', () => {
      firstTap = null;
      cancel();
    });
    input.addEventListener('click', () => {
      const initial = firstTap;
      firstTap = null;
      if (initial && performance.now() - initial.time < 500) placeStarter();
    });
    for (const event of ['keydown', 'beforeinput', 'input', 'compositionstart'])
      input.addEventListener(event, cancel);

    input.addEventListener('paste', (e) => {
      const value = e.clipboardData?.getData('text/plain').trim();
      if (
        input.inputMode !== 'url' ||
        input.value !== urlPrefix ||
        !value ||
        !/^https?:\/\//i.test(value)
      )
        return;
      e.preventDefault();
      input.value =
        input.maxLength >= 0 ? value.slice(0, input.maxLength) : value;
      if (input.type === 'text' || input.tagName === 'TEXTAREA')
        input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return input;
  }
  // Shared modal chrome and teardown. Each workflow still owns its
  // result, focus target, form validation and outside-dismiss policy.
  function dialogHead(dialog, title) {
    const head = element('div', undefined, 'app-dialog-head'),
      heading = element('h2', title),
      close = element('button');
    close.type = 'button';
    AppIcons.set(close, 'xmark', 'Cancel');
    close.onclick = () => dialog.close();
    head.append(heading, close);
    return { head, close };
  }
  function presentDialog(
    dialog,
    resolve,
    result,
    { dismiss = false, opener = document.activeElement } = {}
  ) {
    if (dismiss) lightDismiss(dialog);
    document.body.append(dialog);
    dialog.addEventListener(
      'close',
      () => {
        dialog.remove();
        if (
          opener?.isConnected &&
          !opener.matches(':disabled') &&
          opener.getClientRects().length
        )
          opener.focus({ preventScroll: true });
        resolve(result());
      },
      { once: true }
    );
    dialog.showModal();
  }
  // Shared, theme-aware dialogs for local app interactions.
  function ask(
    message,
    value = null,
    {
      title = '',
      maxLength = 240,
      confirmLabel = 'Confirm',
      inputMode = 'text',
    } = {}
  ) {
    if (typeof tr === 'function') {
      message = tr(message);
      title = tr(title);
      confirmLabel = tr(confirmLabel);
    }
    return new Promise((resolve) => {
      const dialog = element('dialog'),
        form = element('form'),
        body = element('div'),
        actions = element('div'),
        ok = element('button');
      dialog.className = 'app-question';
      dialog.setAttribute('aria-label', title || message);
      const { head } = dialogHead(
        dialog,
        title ||
          (value === null
            ? typeof tr === 'function'
              ? tr('Confirm')
              : 'Confirm'
            : message)
      );
      form.append(head);
      let input = null;
      if (value !== null) {
        const label = document.createElement('label');
        label.className = 'app-field';
        label.textContent = title
          ? message
          : typeof tr === 'function'
            ? tr('Name')
            : 'Name';
        input = document.createElement('input');
        input.type = 'text';
        input.inputMode = inputMode;
        input.maxLength = maxLength;
        input.autocomplete = 'off';
        input.value = inputMode === 'url' && value === '' ? urlPrefix : value;
        if (inputMode === 'url') urlField(input);
        label.append(input);
        form.append(label);
      } else {
        body.textContent = message;
        body.className = 'app-question-message';
        form.append(body);
      }
      actions.className = 'action-group app-question-actions';
      ok.type = 'submit';
      AppIcons.set(ok, 'check', confirmLabel, true);
      actions.append(ok);
      form.append(actions);
      dialog.append(form);
      let answer = null;
      form.onsubmit = (e) => {
        e.preventDefault();
        answer = input ? input.value : true;
        dialog.close();
      };
      presentDialog(dialog, resolve, () => answer);
      if (input) {
        input.focus();
        if (
          inputMode === 'url' &&
          input.value === urlPrefix &&
          input.inputMode === 'url'
        )
          input.setSelectionRange(urlPrefix.length, urlPrefix.length);
        else input.select();
      }
    });
  }
  // A single theme-aware choice dialog, including nested modal workflows.
  function choose(
    title,
    options,
    selected = '',
    {
      empty = '',
      checkmark = false,
      fieldId = '',
      opener = document.activeElement,
    } = {}
  ) {
    return new Promise((resolve) => {
      const dialog = element('dialog'),
        list = element('div');
      dialog.className = 'app-choice-dialog';
      dialog.setAttribute('aria-label', title);
      if (fieldId) dialog.dataset.choiceField = fieldId;
      const { head, close } = dialogHead(dialog, title);
      list.className = 'app-choice-list';
      let answer = null,
        focus = null;
      for (const option of options) {
        const row = element('button', undefined, 'app-choice-row');
        row.type = 'button';
        row.disabled = !!option.disabled;
        if (checkmark) {
          row.classList.add('app-choice-checked');
          row.append(element('span', option.label));
          if (option.value === selected) row.append(AppIcons.svg('check'));
        } else row.textContent = option.label;
        row.setAttribute('aria-pressed', String(option.value === selected));
        if (option.value === selected && !row.disabled) focus = row;
        row.onclick = () => {
          answer = option.value;
          dialog.close();
        };
        list.append(row);
      }
      if (!options.length && empty)
        list.append(element('p', empty, 'app-choice-empty'));
      dialog.append(head, list);
      presentDialog(dialog, resolve, () => answer, { dismiss: true, opener });
      (focus || list.querySelector('button:not(:disabled)') || close).focus();
    });
  }
  async function discard(edited) {
    return !edited || !!(await ask('Discard unsaved edits?'));
  }

  return {
    urlPrefix,
    urlField,
    dialogHead,
    presentDialog,
    ask,
    choose,
    discard,
  };
}
