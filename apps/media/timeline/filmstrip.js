'use strict';

// Video filmstrip owns decoder, tile buffers and drag state.
function createMediaFilmstrip(player, fields, callbacks) {
  const $ = (id) => document.getElementById('video-' + id);
  const track = $('filmstrip'),
    frames = $('film-frames'),
    handles = [$('film-start'), $('film-end')];
  const tiles = Array.from({ length: 8 }, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 60;
    frames.append(canvas);
    return canvas;
  });
  let sourceURL = null,
    decoder = null,
    version = 0,
    drag = null,
    waitCancel = null;
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const duration = () => callbacks.duration();
  const valid = () => callbacks.ready() && !callbacks.busy() && duration() > 0;
  const format = MediaSources.formatTime;
  function bounds() {
    const d = duration(),
      a = MediaSources.parseTime(fields.start.value),
      b = MediaSources.parseTime(fields.end.value);
    return [
      clamp(Number.isFinite(a) ? a : 0, 0, d),
      clamp(Number.isFinite(b) ? b : d, 0, d),
    ];
  }
  function update() {
    const d = duration(),
      [a, b] = bounds(),
      t = clamp(player.currentTime || 0, 0, d);
    const percent = (n) => (d ? (n / d) * 100 : 0) + '%';
    track.style.setProperty('--film-start', percent(a));
    track.style.setProperty('--film-end', percent(Math.max(a, b)));
    track.style.setProperty('--film-position', percent(t));
    $('trim-length').textContent =
      drag && drag.which >= 0
        ? tr(drag.which ? 'End' : 'Start') + ' · ' + format(drag.which ? b : a)
        : tr('Selection:') + ' ' + format(Math.max(0, b - a));
    $('trim-length').hidden =
      !(drag && drag.which >= 0) && a < 0.001 && Math.abs(b - d) < 0.001;
    for (const [i, handle] of handles.entries()) {
      handle.setAttribute('aria-valuemax', String(d));
      handle.setAttribute('aria-valuenow', String(i ? b : a));
      handle.setAttribute('aria-valuetext', format(i ? b : a));
    }
  }
  function scrub(t) {
    if (!valid()) return;
    callbacks.stop();
    const target = clamp(t, 0, duration());
    player.currentTime = target;
    update();
  }
  function mark(which, t) {
    if (!valid()) return;
    const d = duration(),
      [a, b] = bounds(),
      gap = Math.min(0.001, d);
    const value =
      which === 0
        ? clamp(t, 0, Math.max(0, b - gap))
        : clamp(t, Math.min(d, a + gap), d);
    const input = which === 0 ? fields.start : fields.end;
    input.value = MediaSources.formatTime(value);
    scrub(value);
    update();
  }
  function timeAt(e) {
    return AppUI.timeAt(track, e.clientX, duration());
  }
  track.addEventListener('pointerdown', (e) => {
    if (!valid() || e.button !== 0 || drag) return;
    const handle = e.target.closest('.film-handle');
    const which = handle ? handles.indexOf(handle) : -1;
    drag = {
      id: e.pointerId,
      which,
      offset: which < 0 ? 0 : bounds()[which] - timeAt(e),
      x: e.clientX,
    };
    if (handle) {
      handle.classList.add('film-editing');
      update();
    }
    track.setPointerCapture(e.pointerId);
    if (drag.which < 0) scrub(timeAt(e));
    e.preventDefault();
  });
  track.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    if (drag.which < 0) scrub(timeAt(e));
    else if (e.clientX !== drag.x) {
      mark(drag.which, timeAt(e) + drag.offset);
      const value = bounds()[drag.which];
      $('trim-length').hidden = false;
      $('trim-length').textContent =
        tr(drag.which ? 'End' : 'Start') + ' · ' + format(value);
    }
  });
  const finish = (e) => {
    if (drag?.id === e.pointerId) {
      drag = null;
      handles.forEach((h) => h.classList.remove('film-editing'));
      update();
    }
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    track.addEventListener(name, finish);
  handles.forEach((handle, i) =>
    handle.addEventListener('keydown', (e) => {
      const [a, b] = bounds(),
        t = i ? b : a,
        step = e.shiftKey ? 1 : 0.1;
      const target = {
        ArrowLeft: t - step,
        ArrowDown: t - step,
        ArrowRight: t + step,
        ArrowUp: t + step,
        Home: 0,
        End: duration(),
      }[e.key];
      if (target !== undefined) {
        e.preventDefault();
        mark(i, target);
      }
    })
  );
  track.addEventListener('keydown', (e) => {
    if (e.target !== track) return;
    const t = player.currentTime,
      step = e.shiftKey ? 1 : 0.1,
      target = {
        ArrowLeft: t - step,
        ArrowDown: t - step,
        ArrowRight: t + step,
        ArrowUp: t + step,
        Home: 0,
        End: duration(),
      }[e.key];
    if (target !== undefined) {
      e.preventDefault();
      scrub(target);
    }
  });
  for (const [i, input] of [fields.start, fields.end].entries())
    input.addEventListener('input', () => {
      const t = MediaSources.parseTime(input.value);
      if (valid() && Number.isFinite(t) && t >= 0 && t <= duration()) scrub(t);
      update();
    });
  $('start-here').addEventListener('click', () => mark(0, player.currentTime));
  $('end-here').addEventListener('click', () => mark(1, player.currentTime));
  function releaseDecoder() {
    if (waitCancel) waitCancel();
    if (decoder) {
      decoder.removeAttribute('src');
      decoder.load();
      decoder = null;
    }
  }
  function clear() {
    version++;
    releaseDecoder();
    sourceURL = null;
    drag = null;
    for (const canvas of tiles) canvas.width = canvas.height = 1;
    update();
  }
  function wait(video, event, action) {
    return new Promise((resolve) => {
      let timer;
      function done(ok) {
        clearTimeout(timer);
        video.removeEventListener(event, onEvent);
        video.removeEventListener('error', onError);
        if (waitCancel === cancel) waitCancel = null;
        resolve(ok);
      }
      const onEvent = () => done(true),
        onError = () => done(false),
        cancel = () => done(false);
      waitCancel = cancel;
      video.addEventListener(event, onEvent, { once: true });
      video.addEventListener('error', onError, { once: true });
      timer = setTimeout(cancel, 4000);
      try {
        action();
      } catch {
        cancel();
      }
    });
  }
  async function populate(url) {
    if (
      document.hidden ||
      track.closest('[hidden]') ||
      !url ||
      url === sourceURL ||
      !duration()
    )
      return;
    clear();
    sourceURL = url;
    const token = version,
      d = duration();
    const video = document.createElement('video');
    decoder = video;
    video.muted = true;
    video.preload = 'auto';
    video.playsInline = true;
    try {
      if (
        !(await wait(video, 'loadeddata', () => {
          video.src = url;
          video.load();
        })) ||
        token !== version
      )
        return;
      for (let i = 0; i < tiles.length; i++) {
        if (token !== version) return;
        const t = (d * (i + 0.5)) / tiles.length;
        if (
          Math.abs(video.currentTime - t) > 0.001 &&
          !(await wait(video, 'seeked', () => {
            video.currentTime = t;
          }))
        )
          return;
        if (token !== version) return;
        const canvas = tiles[i];
        canvas.width = 80;
        canvas.height = 60;
        const g = canvas.getContext('2d'),
          scale = Math.max(
            canvas.width / video.videoWidth,
            canvas.height / video.videoHeight
          );
        if (!Number.isFinite(scale)) return;
        const w = video.videoWidth * scale,
          h = video.videoHeight * scale;
        g.drawImage(
          video,
          (canvas.width - w) / 2,
          (canvas.height - h) / 2,
          w,
          h
        );
      }
    } finally {
      if (token === version) releaseDecoder();
    }
  }
  return { update, clear, populate };
}
