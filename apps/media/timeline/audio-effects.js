'use strict';

// Audio effect and censor controls; read the current editor state on demand.
function createMediaAudioEffects(session) {
  const { $, liveAudio, wave, undo, redo, message, edit, switchTool } = session;
  const entries = [
    [
      'pitch',
      'Pitch',
      'pitch',
      -12,
      12,
      0.5,
      0,
      'st',
      'Deep ← 0 → High. Changes pitch without changing duration.',
    ],
    [
      'speed',
      'Speed',
      'speed',
      0.5,
      2,
      0.05,
      1,
      '×',
      'Slow ← 1× → Fast. Preserves pitch.',
    ],
    [
      'robot',
      'Robot',
      'robot',
      0,
      100,
      1,
      80,
      '%',
      'Rapid amplitude modulation.',
    ],
    ['radio', 'Radio', 'radio', 0, 100, 1, 80, '%', 'Narrow-band radio sound.'],
    ['echo', 'Echo', 'echo', 0, 100, 1, 55, '%', 'Short repeating echoes.'],
    [
      'gain',
      'Volume',
      'gain',
      -24,
      12,
      0.5,
      0,
      'dB',
      'Adjust loudness; high gain may clip.',
    ],
    [
      'fade-in',
      'Fade in',
      'fade-in',
      0,
      30,
      0.01,
      1,
      's',
      'Fade in from silence.',
    ],
    [
      'fade-out',
      'Fade out',
      'fade-out',
      0,
      30,
      0.01,
      1,
      's',
      'Fade out to silence.',
    ],
  ];
  const buttons = [],
    slider = $('sound-value'),
    cs = $('censor-start'),
    ce = $('censor-end');
  let selected = entries[0],
    censor = 'beep',
    regions = [],
    chosen = -1;
  const neutral = () => (selected[2] === 'speed' ? 1 : 0);
  function pendingSound() {
    return session.mode === 'sound' && slider.valueAsNumber !== neutral();
  }
  function preview() {
    if (session.mode === 'censor') liveAudio.setCensor(regions);
    else
      liveAudio.set(
        session.mode === 'sound' ? selected[2] : 'none',
        session.mode === 'sound' ? slider.valueAsNumber : 0
      );
  }
  function updateHistory() {
    if (!session.ready || session.request) return;
    undo.disabled = !session.previous.length && !pendingEdit();
    redo.disabled = !session.next.length || pendingEdit();
    $('censor-delete').disabled = chosen < 0;
    $('censor-apply').disabled = !regions.length;
  }
  function resetSound() {
    slider.value = String(neutral());
    updateSound();
  }
  async function applySound() {
    return (
      !pendingSound() || edit(selected[2], { amount: slider.valueAsNumber })
    );
  }
  function updateSound(defaultValue = false) {
    const [key, label, op, min, max, step, value, unit, description] = selected;
    slider.min = min;
    slider.max = max;
    slider.step = step;
    if (defaultValue) slider.value = op === 'speed' ? 1 : 0;
    $('sound-label').textContent = tr(label);
    $('sound-number').textContent = slider.value + ' ' + unit;
    $('sound-description').textContent = tr(description);
    if (op === 'speed' && session.duration > 0)
      $('sound-description').textContent +=
        ' Output: ' +
        (session.duration / slider.valueAsNumber).toFixed(2) +
        ' s.';
    slider.setAttribute('aria-label', label + ' amount');
    for (const b of buttons)
      b.setAttribute('aria-pressed', String(b.dataset.sound === key));
    preview();
    updateHistory();
    reverse.disabled = !!session.request || !session.ready || pendingSound();
  }
  for (const e of entries) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.sound = e[0];
    MediaToolIcons.set(b, e[0], e[1]);
    AppUI.explain(b, e[1], e.at(-1));
    $('sound-list').append(b);
    buttons.push(b);
    b.addEventListener('click', async () => {
      if (selected === e || session.request || !session.ready) return;
      if (pendingSound() && !(await applySound())) return;
      selected = e;
      updateSound(true);
    });
  }
  const reverse = document.createElement('button');
  reverse.type = 'button';
  reverse.id = 'audio-reverse';
  MediaToolIcons.set(reverse, 'reverse', 'Reverse audio');
  AppUI.explain(
    reverse,
    'Reverse audio',
    'Reverse the sample order of the current audio.'
  );
  $('sound-list').append(reverse);
  reverse.addEventListener('click', async () => {
    if (session.request || !session.ready) return;
    if (pendingSound()) return;
    await edit('reverse');
  });
  function pendingEdit() {
    return pendingSound() || (session.mode === 'censor' && regions.length > 0);
  }
  function paintRegions() {
    $('censor-fields').hidden = chosen < 0;
    for (const op of ['beep', 'mute'])
      $('censor-' + op).setAttribute('aria-pressed', String(op === censor));
    $('censor-hint').textContent = regions.length
      ? regions.length +
        ' interval' +
        (regions.length === 1 ? '' : 's') +
        ' · Drag to add, tap to edit.'
      : 'Drag across the waveform to highlight intervals.';
    if (chosen >= 0) {
      const r = regions[chosen];
      cs.value = MediaSources.formatTime(r.start);
      ce.value = MediaSources.formatTime(r.end);
    }
    wave.setRegions(regions, chosen);
    updateHistory();
    preview();
    wave.update();
  }
  function chooseCensor(value) {
    censor = value;
    if (chosen >= 0) regions[chosen].type = value;
    paintRegions();
  }
  function resetRange() {
    regions = [];
    chosen = -1;
    cs.value = ce.value = MediaSources.formatTime(0);
    paintRegions();
  }
  function chooseRegion(t) {
    chosen = regions.findIndex((r) => t >= r.start && t < r.end);
    if (chosen >= 0) censor = regions[chosen].type;
    paintRegions();
  }
  function addRegion(a, b) {
    a = Math.round(Math.max(0, Math.min(a, session.duration)) * 1000) / 1000;
    b = Math.min(
      session.duration,
      Math.round(Math.max(0, Math.min(b, session.duration)) * 1000) / 1000
    );
    if (b - a < 0.01) return false;
    if (regions.length >= 64) {
      message('Maximum 64 intervals.');
      return false;
    }
    if (regions.some((r) => a < r.end && b > r.start)) {
      message('Intervals cannot overlap. Tap an existing interval to edit it.');
      return false;
    }
    const r = { start: a, end: b, type: censor };
    regions.push(r);
    regions.sort((x, y) => x.start - y.start);
    chosen = regions.indexOf(r);
    message('');
    paintRegions();
    return true;
  }
  function adjustRegion(which, t) {
    if (chosen < 0 || !Number.isFinite(t)) return false;
    const r = regions[chosen],
      lo = regions[chosen - 1]?.end || 0,
      hi = regions[chosen + 1]?.start ?? session.duration;
    const value = Math.round(t * 1000) / 1000;
    if (which === 0) r.start = Math.max(lo, Math.min(value, r.end - 0.01));
    else r.end = Math.min(hi, Math.max(value, r.start + 0.01));
    paintRegions();
    return true;
  }
  function removeRegion() {
    if (chosen < 0) return;
    regions.splice(chosen, 1);
    chosen = -1;
    paintRegions();
  }
  async function applyCensor() {
    if (!regions.length) return true;
    const data = new TextEncoder().encode(JSON.stringify(regions)),
      header = new Uint8Array(4);
    new DataView(header.buffer).setUint32(0, data.length, false);
    return edit(
      'censor',
      {},
      new Blob([header, data, session.current.blob], {
        type: 'application/octet-stream',
      })
    );
  }
  function resetAll() {
    selected = entries[0];
    updateSound(true);
    censor = 'beep';
    resetRange();
  }
  for (const [i, field] of [cs, ce].entries())
    field.addEventListener('change', () => {
      if (!session.ready || session.request || chosen < 0) return;
      if (!adjustRegion(i, MediaSources.parseTime(field.value))) paintRegions();
    });
  for (const op of ['beep', 'mute'])
    $('censor-' + op).addEventListener('click', () => chooseCensor(op));
  $('sound-tab').addEventListener('click', () => switchTool('sound'));
  $('censor-tab').addEventListener('click', () => switchTool('censor'));
  slider.addEventListener('input', () => updateSound());
  $('sound-apply').addEventListener('click', applySound);
  $('censor-delete').addEventListener('click', removeRegion);
  $('censor-apply').addEventListener('click', applyCensor);
  // Initial state is established after audioEffects has been assigned.
  return {
    reset: resetAll,
    resetRange,
    get fields() {
      return chosen >= 0 ? { start: cs, end: ce } : null;
    },
    censor: { choose: chooseRegion, add: addRegion, adjust: adjustRegion },
    preview,
    pending: pendingEdit,
    apply: () => (session.mode === 'censor' ? applyCensor() : applySound()),
    resetSound: () => (session.mode === 'censor' ? resetRange() : resetSound()),
    updateHistory,
  };
}
