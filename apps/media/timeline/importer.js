'use strict';

// Import validates immutable sources; the editor remains the only session owner.
function createTimelineImporter(
  state,
  {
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
  }
) {
  const { LIMIT, postMedia, snapshot } = MediaTimelineTransport;
  async function convertImport(
    blob,
    name,
    op,
    transfer = false,
    interval = {}
  ) {
    if (state.request) return false;
    if (
      transfer &&
      state.current &&
      !(await AppUI.ask('Replace the current audio editing session?', null, {
        title: 'Replace audio',
        confirmLabel: 'Replace',
      }))
    )
      return false;
    if (transfer) location.hash = '#audio';
    if (!blob.size || blob.size > LIMIT) {
      message('File exceeds 128 MiB processing limit.');
      return false;
    }
    stop();
    const token = state.epoch,
      controller = new AbortController();
    state.request = controller;
    controls();
    message(
      video ? 'Preparing recording locally…' : 'Extracting audio locally…'
    );
    MediaSpool.retain(blob);
    let result;
    try {
      result = await postMedia(
        new URLSearchParams({ kind, op, ...interval }),
        blob,
        controller.signal
      );
      if (state.epoch !== token) return false;
      if (!result.size || result.type !== (video ? 'video/mp4' : 'audio/wav'))
        throw Error('Invalid media output.');
      await validateMedia(result, controller.signal);
      controller.signal.throwIfAborted();
      if (state.epoch !== token) return false;
      state.request = null;
      clear();
      state.original =
        name.replace(/\.[^.]+$/, '') + (video ? '.mp4' : '-audio.wav');
      MediaSpool.retain(result);
      return await load({ blob: result, name: state.original });
    } catch (error) {
      if (state.epoch === token) {
        state.request = null;
        controls();
        if (!state.current) {
          footer.hidden = true;
          open.hidden = false;
        }
        message(
          controller.signal.aborted
            ? 'Cancelled.'
            : error.message || 'Unable to prepare media.'
        );
      }
      return false;
    } finally {
      MediaSpool.release(blob);
      MediaSpool.release(result);
    }
  }
  const extractAudio = (blob, name, transfer = false) =>
    !video && convertImport(blob, name, 'extract', transfer);
  if (video)
    $('extract-audio').addEventListener('click', async () => {
      if (!state.ready || state.request || !state.current) return;
      const token = state.epoch;
      if (
        state.mode === 'trim' &&
        pending() &&
        (!(await applyTrim()) || state.epoch !== token)
      )
        return;
      await extractFromVideo(state.current.blob, state.current.name, true);
    });
  async function importFile(file, owned = false) {
    if (!file || state.request) return false;
    if (!file.size || file.size > MediaPrefs.importBytes) {
      message(
        'File exceeds ' +
          MediaPrefs.importMiB +
          ' MiB import limit or is empty.'
      );
      return false;
    }
    const extract =
      !video &&
      (file.type.startsWith('video/') ||
        (!file.type.startsWith('audio/') &&
          /\.(mkv|avi|mov|mp4|webm|m4v|3gp|mpeg|mpg|ts)$/i.test(file.name)));
    if (
      !extract &&
      file.type &&
      !file.type.startsWith(kind + '/') &&
      file.type !== 'application/octet-stream'
    ) {
      picker.value = '';
      message('Unsupported ' + kind + '.');
      return;
    }
    const token = state.epoch,
      controller = new AbortController();
    stop();
    state.request = controller;
    controls();
    message('Reading media locally…');
    let blob;
    try {
      blob = await snapshot(file, controller.signal);
      if (state.epoch !== token || state.request !== controller) return;
      picker.value = '';
      if (extract) {
        state.request = null;
        return await extractAudio(blob, file.name);
      }
      await validateMedia(blob, controller.signal);
      if (state.epoch !== token) return false;
      state.request = null;
      clear();
      state.original = file.name;
      MediaSpool.retain(blob);
      return await load({ blob, name: file.name });
    } catch (error) {
      if (state.epoch === token && state.request === controller) {
        picker.value = '';
        state.request = null;
        controls();
        if (!state.current) {
          footer.hidden = true;
          open.hidden = false;
        }
        message(
          controller.signal.aborted
            ? 'Cancelled.'
            : error.message || 'Unable to open media.'
        );
      }
    } finally {
      MediaSpool.release(blob);
    }
    return false;
  }
  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    if (!file) return;
    if (
      video ||
      file.type.startsWith('video/') ||
      (!file.type.startsWith('audio/') &&
        /\.(mkv|avi|mov|mp4|webm|m4v|3gp|mpeg|mpg|ts)$/i.test(file.name))
    ) {
      try {
        await MediaImports.chooseVideo(file, kind);
      } finally {
        picker.value = '';
      }
    } else await importFile(file);
  });
  MediaImports[kind] = importFile;
  MediaUnsaved[kind] = () => unsaved() || !!state.request;
  MediaImports[kind + 'Clip'] = (file, range) =>
    convertImport(file, file.name, 'trim', false, range);
  if (!video) MediaImports.recording = (file) => extractAudio(file, file.name);
  else
    MediaImports.videoRecording = (file) =>
      convertImport(file, file.name, 'normalize');

  return { extractAudio };
}
