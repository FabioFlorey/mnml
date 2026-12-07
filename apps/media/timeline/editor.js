'use strict';

// One editor owns its current media, undo/redo and operation lifecycle.
function createMediaTimelineEditor(kind, extractFromVideo) {
  const { LIMIT } = MediaTimelineTransport;
  const $ = (suffix) => document.getElementById(kind + '-' + suffix);
  const player = $('preview'),
    picker = $('file'),
    status = $('status'),
    root = $('editor'),
    footer = $('tools');
  const open = document.getElementById('open-' + kind),
    replace = document.getElementById('replace-' + kind),
    close = document.getElementById('close-' + kind);
  const start = $('start'),
    end = $('end');
  const undo = $('undo'),
    redo = $('redo'),
    save = $('save');
  let savingExport = false,
    current = null,
    exported = null,
    exportedCues = '[]',
    original = '',
    url = null,
    previous = [],
    next = [],
    request = null,
    ready = false,
    epoch = 0,
    mode = 'trim',
    duration = 0,
    stopAt = null;
  const video = kind === 'video',
    gradeCanvas = video ? $('grade-preview') : null,
    gradePlayback = video ? $('grade-playback') : null;
  let gradeFrame = 0,
    lastPaint = 0,
    trimFrame = 0,
    resumeSelection = null,
    cancelLoad = null,
    fitBeforeSubtitles = null,
    suspended = false,
    suspendedTime = 0,
    restoring = false;
  const film = video
    ? createMediaFilmstrip(
        player,
        { start, end },
        {
          duration: () => duration,
          ready: () => ready,
          busy: () => !!request,
          stop,
        }
      )
    : null;
  const wave = video
    ? null
    : MediaWaveform.create(player, {
        duration: () => duration,
        ready: () => ready,
        busy: () => !!request,
        stop,
        mode: () => mode,
        fields: () =>
          mode === 'trim'
            ? { start, end }
            : mode === 'censor'
              ? audioEffects.fields
              : null,
        censor: () => audioEffects.censor,
      });
  const liveAudio = video ? null : MediaAudioPreview.create(player, message);
  const colors = video
    ? MediaColors.create(
        () =>
          current && player.readyState >= 2 && player.videoWidth
            ? player
            : null,
        drawGrade,
        applyGrade,
        'video-'
      )
    : null;
  const subtitles = video
    ? MediaSubtitles.create(player, {
        duration: () => duration,
        ready: () => ready && !request,
        token: () => current,
        stop,
        changed: subtitleHistory,
        generate: generateSubtitles,
      })
    : null;
  function captionUndo() {
    return mode === 'subtitles' && subtitles?.canUndo();
  }
  function captionRedo() {
    return mode === 'subtitles' && subtitles?.canRedo();
  }
  function subtitleHistory() {
    if (!ready || request) return;
    undo.disabled = !previous.length && !colors?.pending() && !captionUndo();
    redo.disabled = !!colors?.pending() || (!next.length && !captionRedo());
  }
  function cancelGradeFrame() {
    if (gradeFrame) cancelAnimationFrame(gradeFrame);
    gradeFrame = 0;
  }
  function setPlayIcon(button, label) {
    if (!button) return;
    const paused = player.paused,
      icon = paused ? 'play' : 'pause',
      name = (paused ? 'Play ' : 'Pause ') + label;
    if (
      button.dataset.playState !== icon ||
      button.getAttribute('aria-label') !== tr(name)
    ) {
      AppIcons.set(button, icon, name);
      button.dataset.playState = icon;
    }
  }
  function updateTransport() {
    if (!video) {
      setPlayIcon($('wave-play'), mode === 'trim' ? 'selection' : 'audio');
      wave.update();
    }
    if (video) updatePlayback();
  }
  function updatePlayback() {
    if (!video) return;
    $('grade-seek').max = String(duration || 0);
    $('grade-seek').value = String(player.currentTime || 0);
    const stamp = MediaSources.formatTime;
    $('grade-time').textContent =
      stamp(player.currentTime || 0) + ' / ' + stamp(duration);
    setPlayIcon($('grade-play'), mode === 'trim' ? 'selection' : 'preview');
  }
  function drawGrade(now = performance.now()) {
    if (!video) return;
    const pending = !!colors?.pending();
    const active =
      !document.hidden &&
      ready &&
      pending &&
      player.readyState >= 2 &&
      !player.closest('[hidden]');
    gradeCanvas.hidden = !active;
    gradePlayback.hidden = !ready;
    $('grade-seek').hidden = mode === 'trim';
    $('fit').hidden = !ready || mode === 'subtitles';
    player.classList.toggle('grade-hidden', active);
    updatePlayback();
    cancelGradeFrame();
    undo.disabled =
      !!request || !ready || (!previous.length && !pending && !captionUndo());
    redo.disabled =
      !!request || !ready || pending || (!next.length && !captionRedo());
    if (!active) {
      gradeCanvas.width = gradeCanvas.height = 1;
      return;
    }
    colors.videoFrame(gradeCanvas);
    lastPaint = now;
    updatePlayback();
    if (!request && !player.paused)
      gradeFrame = requestAnimationFrame(animateGrade);
  }
  function animateGrade(now) {
    gradeFrame = 0;
    if (
      player.paused ||
      request ||
      !colors.pending() ||
      player.closest('[hidden]')
    )
      return;
    if (now - lastPaint >= MediaPrefs.budget[4]) drawGrade(now);
    else gradeFrame = requestAnimationFrame(animateGrade);
  }
  function message(text) {
    AppUI.status(status, text);
  }
  function stop() {
    stopAt = null;
    resumeSelection = null;
    player.pause();
  }
  function stopSelection(interval) {
    if (!ready || request) return;
    stop();
    player.currentTime = interval?.start || 0;
    film?.update();
    updateTransport();
  }
  async function playSelection(interval) {
    if (!ready || request || !interval) return;
    if (!player.paused) {
      resumeSelection = interval;
      player.pause();
      return;
    }
    const resume =
      resumeSelection &&
      resumeSelection.start === interval.start &&
      resumeSelection.end === interval.end &&
      player.currentTime >= interval.start &&
      player.currentTime < interval.end;
    resumeSelection = null;
    if (
      !resume &&
      (player.currentTime < interval.start ||
        player.currentTime >= interval.end)
    )
      player.currentTime = interval.start;
    stopAt = interval.end;
    try {
      await player.play();
    } catch {
      stopAt = null;
      message('Unable to play selection.');
    }
  }
  function reset() {
    start.value = MediaSources.formatTime(0);
    end.value = MediaSources.formatTime(duration);
    film?.update();
  }
  function select(tool) {
    const was = mode;
    mode = tool;
    if (video && was !== 'subtitles' && tool === 'subtitles')
      fitBeforeSubtitles = player.parentElement.dataset.fit;
    if (video && was === 'subtitles' && tool !== 'subtitles') {
      setFit(fitBeforeSubtitles === 'contain');
      fitBeforeSubtitles = null;
    }
    for (const name of video
      ? ['trim', 'effect', 'adjust', 'filters', 'subtitles']
      : ['trim', 'sound', 'censor']) {
      $(name + '-options').hidden = tool !== name;
      $(name + '-tab').setAttribute('aria-pressed', String(tool === name));
    }
    if (colors) {
      colors.setMode(tool);
      if (tool === 'subtitles') setFit(true);
      subtitles.setMode(tool === 'subtitles');
      drawGrade();
    }
    if (tool === 'trim' && ready) film?.populate(url);
    else film?.clear();
    if (wave) {
      audioEffects.preview();
      updateTransport();
    }
  }
  function controls() {
    const disabled = !!request || !ready;
    for (const el of root.querySelectorAll('button,input,textarea'))
      el.disabled = disabled;
    replace.disabled = !!request;
    close.disabled = false;
    if (request || current) {
      footer.hidden = false;
      open.hidden = true;
    }
    open.disabled = !!request;
    document.getElementById('capture-' + kind).disabled = !!request;
    if (video) $('extract-audio').disabled = disabled;
    undo.disabled =
      disabled || (!previous.length && !colors?.pending() && !captionUndo());
    redo.disabled =
      disabled || !!colors?.pending() || (!next.length && !captionRedo());
    save.disabled = disabled || !current || savingExport;
    if (colors) {
      colors.setLocked(disabled);
      subtitles.setLocked(disabled);
      $('grade-play').disabled =
        $('grade-stop').disabled =
        $('grade-seek').disabled =
          disabled;
      $('fit').disabled = disabled;
    }
    if (wave) {
      $('wave-play').disabled = $('wave-stop').disabled = disabled;
      wave.update();
      audioEffects.updateHistory();
    }
  }
  function clear() {
    suspended = restoring = false;
    suspendedTime = 0;
    epoch++;
    cancelLoad?.();
    if (request) request.abort();
    request = null;
    ready = false;
    stop();
    liveAudio?.reset();
    player.removeAttribute('src');
    player.load();
    if (url) URL.revokeObjectURL(url);
    for (const item of [current, ...previous, ...next])
      MediaSpool.release(item?.blob);
    url = null;
    current = exported = null;
    exportedCues = '[]';
    original = '';
    previous = [];
    next = [];
    duration = 0;
    if (colors) {
      colors.reset();
      subtitles.reset();
      cancelGradeFrame();
      gradeCanvas.width = gradeCanvas.height = 1;
    }
    film?.clear();
    wave?.clear();
    if (wave) $('wave').hidden = true;
    open.hidden = false;
    player.hidden = root.hidden = footer.hidden = true;
    picker.value = '';
    message('');
    reset();
    select('trim');
    controls();
    if (kind === 'video') {
      $('angle').value = '0';
      setFit(MediaPrefs.fit === 'contain');
    } else audioEffects.reset();
  }
  function load(item) {
    suspended = restoring = false;
    suspendedTime = 0;
    cancelLoad?.();
    stop();
    ready = false;
    film?.clear();
    wave?.clear(false);
    if (liveAudio) {
      liveAudio.reset();
      audioEffects.resetSound();
      audioEffects.resetRange();
    }
    if (colors) {
      colors.reset();
      subtitles.reset();
      drawGrade();
    }
    controls();
    const old = url;
    current = item;
    if (!exported) {
      exported = new WeakRef(item);
      exportedCues = '[]';
    }
    footer.hidden = false;
    open.hidden = true;
    url = URL.createObjectURL(item.blob);
    const completion = new Promise((resolve) => {
      let timer;
      const finish = (ok) => {
        clearTimeout(timer);
        player.removeEventListener('loadedmetadata', loaded);
        player.removeEventListener('error', failed);
        cancelLoad = null;
        resolve(ok);
      };
      const loaded = () => finish(current === item && ready),
        failed = () => finish(false);
      cancelLoad = failed;
      player.addEventListener('loadedmetadata', loaded);
      player.addEventListener('error', failed);
      timer = setTimeout(failed, 12000);
    });
    player.src = url;
    if (old) URL.revokeObjectURL(old);
    return completion;
  }
  function remember(item) {
    previous.push(current);
    for (const old of next) MediaSpool.release(old.blob);
    next = [];
    while (
      previous.length > 5 ||
      previous.reduce((total, x) => total + x.blob.size, 0) > LIMIT
    )
      MediaSpool.release(previous.shift().blob);
    MediaSpool.retain(item.blob);
    return load(item);
  }
  function travel(from, to) {
    if (request || !ready || !from.length) return;
    if (subtitles) {
      const cues = subtitles.snapshot();
      if (!cues) return;
      current.cues = cues;
    }
    to.push(current);
    load(from.pop());
  }
  function range() {
    const a = MediaSources.parseTime(start.value),
      rawEnd = MediaSources.parseTime(end.value),
      b = Math.abs(rawEnd - duration) < 0.001 ? duration : rawEnd;
    if (
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      a < 0 ||
      b > duration + 0.001 ||
      Math.min(b, duration) - a < 0.001
    ) {
      message('Invalid trim interval.');
      return null;
    }
    return { start: a, end: Math.min(b, duration) };
  }
  function formatField(field) {
    field.addEventListener('change', () => {
      const t = MediaSources.parseTime(field.value);
      if (Number.isFinite(t)) field.value = MediaSources.formatTime(t);
    });
  }
  formatField(start);
  formatField(end);
  function pending() {
    const a = MediaSources.parseTime(start.value),
      b = MediaSources.parseTime(end.value);
    return (
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      Math.abs(a) > 0.001 ||
      Math.abs(b - duration) > 0.001
    );
  }
  const operationState = {
    get current() {
      return current;
    },
    get epoch() {
      return epoch;
    },
    get ready() {
      return ready;
    },
    get request() {
      return request;
    },
    set request(value) {
      request = value;
    },
    get original() {
      return original;
    },
    set original(value) {
      original = value;
    },
    get duration() {
      return duration;
    },
    get mode() {
      return mode;
    },
  };
  const validateMedia = (blob, signal) =>
    MediaTimelineTransport.validateMedia(kind, blob, signal);
  const operations = createTimelineEdits(operationState, {
    kind,
    video,
    colors,
    subtitles,
    controls,
    drawGrade,
    message,
    pending,
    range,
    remember,
    stop,
    validateMedia,
  });
  function edit(...args) {
    return operations.edit(...args);
  }
  function applyTrim() {
    return operations.applyTrim();
  }
  function applyGrade() {
    return operations.applyGrade();
  }
  function generateSubtitles() {
    return operations.generateSubtitles();
  }
  function exportSubtitles(...args) {
    return operations.exportSubtitles(...args);
  }
  async function switchTool(tool) {
    if (tool === mode || !ready || request) return;
    stop();
    const token = epoch;
    if (mode === 'trim' && pending() && !(await applyTrim())) return;
    if (colors?.pending() && !(await applyGrade())) return;
    if (audioEffects?.pending() && !(await audioEffects.apply())) return;
    if (subtitles?.pending() && !subtitles.snapshot()) return;
    if (epoch === token) select(tool);
  }
  function metadata() {
    if (!current || suspended) return;
    if (restoring) {
      restoring = false;
      try {
        player.currentTime = Math.max(0, Math.min(duration, suspendedTime));
      } catch {}
      controls();
      drawGrade();
      updateTransport();
      if (mode === 'trim') film?.populate(url);
      if (wave) wave.populate(current.blob);
      return;
    }
    duration = Number.isFinite(player.duration) ? player.duration : 0;
    ready = duration > 0;
    open.hidden = true;
    player.hidden = root.hidden = footer.hidden = false;
    reset();
    if (video) {
      subtitles.restore(current.cues || []);
      subtitles.setMode(mode === 'subtitles');
    }
    if (!video) {
      audioEffects.resetRange();
      $('wave').hidden = false;
      wave.populate(current.blob);
    }
    controls();
    drawGrade();
    updateTransport();
    if (mode === 'trim') film?.populate(url);
    message('');
    if (document.hidden || player.closest('[hidden]'))
      queueMicrotask(() => {
        if (document.hidden || player.closest('[hidden]'))
          MediaPreviewLifecycle[kind]?.(false);
      });
  }
  function unsaved() {
    if (!current) return false;
    return (
      current !== exported?.deref() ||
      (mode === 'trim' && pending()) ||
      !!colors?.pending() ||
      !!audioEffects?.pending() ||
      (!!subtitles && JSON.stringify(subtitles.snapshot()) !== exportedCues)
    );
  }
  open.addEventListener('click', () => picker.click());
  replace.addEventListener('click', async () => {
    if (
      !unsaved() ||
      (await AppUI.ask(
        'Replace the current ' + kind + '? Unsaved edits will be discarded.',
        null,
        { title: 'Replace ' + kind, confirmLabel: 'Replace' }
      ))
    )
      MediaSources.open(kind);
  });
  function cancelOperation() {
    if (!request) return false;
    request.abort();
    message('Cancelling…');
    return true;
  }
  async function closeEditor() {
    if (cancelOperation() || savingExport) return;
    if (
      !unsaved() ||
      (await AppUI.ask('Discard unsaved ' + kind + ' edits?', null, {
        title: 'Close ' + kind,
        confirmLabel: 'Discard',
      }))
    )
      clear();
  }
  close.addEventListener('click', closeEditor);
  MediaBack[kind] = () => {
    if (cancelOperation() || savingExport) return true;
    if (!current) return false;
    if (!player.paused) {
      stop();
      return true;
    }
    closeEditor();
    return true;
  };
  const { extractAudio } = createTimelineImporter(operationState, {
    $,
    kind,
    video,
    controls,
    clear,
    load,
    footer,
    open,
    picker,
    stop,
    unsaved,
    message,
    validateMedia,
    applyTrim,
    pending,
    extractFromVideo,
  });
  player.addEventListener('loadedmetadata', metadata);
  player.addEventListener('error', () => {
    if (!current || suspended) return;
    if (restoring) {
      restoring = false;
      ready = false;
      controls();
      message('Unable to resume preview. Reopen the media.');
      return;
    }
    if (previous.length) {
      const item = previous.pop(),
        failed = current;
      for (const old of next) MediaSpool.release(old.blob);
      next = [];
      load(item);
      MediaSpool.release(failed.blob);
      message('Unable to open edited file.');
    } else {
      clear();
      message('Unable to open this ' + kind + '.');
    }
  });
  function checkSelection() {
    if (stopAt !== null && player.currentTime >= stopAt) {
      const t = stopAt;
      stop();
      player.currentTime = t;
    }
    if (mode === 'trim') film?.update();
    updateTransport();
  }
  function tickTrim() {
    trimFrame = 0;
    checkSelection();
    if (
      !player.paused &&
      ready &&
      (mode === 'trim' || (!video && mode === 'censor'))
    )
      trimFrame = requestAnimationFrame(tickTrim);
  }
  player.addEventListener('timeupdate', checkSelection);
  player.addEventListener('seeked', () => {
    film?.update();
    updateTransport();
  });
  player.addEventListener('play', () => {
    updateTransport();
    if (!trimFrame && (mode === 'trim' || (!video && mode === 'censor')))
      trimFrame = requestAnimationFrame(tickTrim);
  });
  player.addEventListener('pause', () => {
    if (player.paused) {
      stopAt = null;
      if (trimFrame) cancelAnimationFrame(trimFrame);
      trimFrame = 0;
      film?.update();
      updateTransport();
    }
  });
  player.addEventListener('ended', updateTransport);
  $('trim-tab').addEventListener('click', () => switchTool('trim'));
  $('effect-tab')?.addEventListener('click', () => switchTool('effect'));
  function setFit(contain) {
    if (!video) return;
    player.parentElement.dataset.fit = contain ? 'contain' : 'cover';
    $('fit').setAttribute('aria-pressed', String(contain));
    AppIcons.set(
      $('fit'),
      contain ? 'expand' : 'compress',
      contain ? 'Fill video preview' : 'Fit entire video'
    );
  }
  if (colors) {
    setFit(MediaPrefs.fit === 'contain');
    window.addEventListener('media-preferences', (e) => {
      if (e.detail === 'fit' && mode !== 'subtitles')
        setFit(MediaPrefs.fit === 'contain');
    });
    $('fit').addEventListener('click', () =>
      setFit(player.parentElement.dataset.fit !== 'contain')
    );
    $('adjust-tab').addEventListener('click', () => switchTool('adjust'));
    $('filters-tab').addEventListener('click', () => switchTool('filters'));
    $('subtitles-tab').addEventListener('click', () => switchTool('subtitles'));
    player.addEventListener('loadeddata', () => {
      if (mode === 'filters') colors.thumbnails();
      drawGrade();
    });
    player.addEventListener('seeked', () => drawGrade());
    player.addEventListener('play', () => drawGrade());
    player.addEventListener('pause', () => drawGrade());
    player.addEventListener('ended', () => drawGrade());
    player.addEventListener('timeupdate', () => {
      if (!gradePlayback.hidden) updatePlayback();
    });
    $('grade-play').addEventListener('click', async () => {
      if (!ready || request) return;
      if (mode === 'trim') return playSelection(range());
      if (player.paused) {
        try {
          await player.play();
        } catch {
          message('Unable to play preview.');
        }
      } else player.pause();
    });
    $('grade-stop').addEventListener('click', () =>
      stopSelection(mode === 'trim' ? range() : null)
    );
    $('grade-seek').addEventListener('input', () => {
      if (ready && !request) player.currentTime = Number($('grade-seek').value);
    });
    window.addEventListener('hashchange', () => drawGrade());
  }
  $('trim-reset').addEventListener('click', () => {
    stop();
    reset();
    if (ready) player.currentTime = 0;
    updateTransport();
  });
  $('trim-apply').addEventListener('click', applyTrim);
  if (kind === 'video') {
    for (const op of ['left', 'right', 'flip-h', 'flip-v'])
      $(op).addEventListener('click', () => edit(op));
    $('angle-apply').addEventListener('click', () => {
      const angle = $('angle').valueAsNumber;
      if (Number.isFinite(angle) && angle >= -360 && angle <= 360) {
        if (angle % 360) edit('angle', { angle });
      } else message('Invalid rotation angle.');
    });
  }
  const audioEffects = video
    ? null
    : createMediaAudioEffects({
        $,
        liveAudio,
        wave,
        undo,
        redo,
        message,
        edit,
        switchTool,
        get mode() {
          return mode;
        },
        get duration() {
          return duration;
        },
        get ready() {
          return ready;
        },
        get request() {
          return request;
        },
        get previous() {
          return previous;
        },
        get next() {
          return next;
        },
        get current() {
          return current;
        },
      });
  if (wave) {
    window.addEventListener('media-preferences', (e) => {
      if (
        ['waveform', 'waveSeconds', 'waveSize'].includes(e.detail) &&
        current &&
        ready
      ) {
        wave.clear(false);
        wave.populate(current.blob);
      }
    });
    audioEffects.reset();
    $('wave-play').addEventListener('click', async () => {
      if (!ready || request) return;
      if (mode === 'trim') {
        await liveAudio.prepare();
        return playSelection(range());
      }
      if (!player.paused) {
        player.pause();
        return;
      }
      const token = epoch,
        item = current,
        tool = mode;
      try {
        const prepared = await liveAudio.prepare(
          mode === 'sound' || mode === 'censor'
        );
        if (mode === 'censor' && !prepared) return;
        if (
          ready &&
          !request &&
          epoch === token &&
          current === item &&
          mode === tool &&
          !document.getElementById('audio').hidden
        )
          await player.play();
      } catch {
        message('Unable to play audio.');
      }
    });
    $('wave-stop').addEventListener('click', () =>
      stopSelection(mode === 'trim' ? range() : null)
    );
  }
  undo.addEventListener('click', () => {
    if (colors?.pending()) {
      colors.reset();
      if (mode === 'filters') colors.thumbnails();
      drawGrade();
    } else if (audioEffects?.pending()) audioEffects.resetSound();
    else if (captionUndo()) subtitles.undo();
    else travel(previous, next);
  });
  redo.addEventListener('click', () => {
    if (colors?.pending() || audioEffects?.pending()) return;
    if (captionRedo()) subtitles.redo();
    else travel(next, previous);
  });
  save.addEventListener('click', async () => {
    if (!ready || request || !current || savingExport) return;
    savingExport = true;
    controls();
    const token = epoch;
    let source, blob;
    try {
      if (
        mode === 'trim' &&
        pending() &&
        (!(await applyTrim()) || epoch !== token)
      )
        return;
      if (colors?.pending() && (!(await applyGrade()) || epoch !== token))
        return;
      if (
        audioEffects?.pending() &&
        (!(await audioEffects.apply()) || epoch !== token)
      )
        return;
      // Capture the exact immutable media object, caption values and filename
      // before rendering or opening the document picker. New edits are allowed
      // during the picker, but are never marked saved by this export.
      const item = current,
        cues = subtitles ? subtitles.snapshot() : [];
      if (!item || !cues || epoch !== token) return;
      const captionRevision = JSON.stringify(cues),
        filename = cues.length
          ? original.replace(/\.[^.]+$/, '') + '-edited.mp4'
          : item.name;
      source = MediaSpool.retain(item.blob);
      blob = video
        ? await exportSubtitles(item, cues, token)
        : MediaSpool.retain(item.blob);
      if (!blob || epoch !== token) return;
      const output =
        MediaSpool.isDisk(blob) && !window.PeaNative?.beginExport
          ? new Blob([await blob.arrayBuffer()], { type: blob.type })
          : blob;
      if (epoch !== token) return;
      if ((await AppUI.download(output, filename)) && epoch === token) {
        exported = new WeakRef(item);
        exportedCues = captionRevision;
      }
    } catch (error) {
      if (epoch === token) message(error.message);
    } finally {
      MediaSpool.release(source);
      MediaSpool.release(blob);
      savingExport = false;
      controls();
    }
  });
  MediaPreviewLifecycle[kind] = (active) => {
    if (!active) {
      stop();
      cancelGradeFrame();
      if (trimFrame) cancelAnimationFrame(trimFrame);
      trimFrame = 0;
      colors?.releasePreviews();
      if (gradeCanvas) gradeCanvas.width = gradeCanvas.height = 1;
      film?.clear();
      wave?.clear(false);
      // Keep in-flight imports/exports alive, as well as edited content.
      // Unloading a ready player releases its decoded frames, not its Blob.
      if (current && ready && !request && !suspended) {
        if (!restoring) suspendedTime = player.currentTime || 0;
        suspended = true;
        restoring = false;
        player.removeAttribute('src');
        player.load();
      }
    } else if (current) {
      if (suspended) {
        suspended = false;
        restoring = true;
        player.src = url;
        player.load();
      } else if (ready) {
        drawGrade();
        if (mode === 'trim') film?.populate(url);
        if (wave) wave.populate(current.blob);
      }
    }
  };
  window.addEventListener('pagehide', clear);
  select('trim');
  controls();
  return { extractAudio };
}
