'use strict';

// Shared immutable media transport; no editor state.
const MediaTimelineTransport = (() => {
  const LIMIT = 128 * 1024 * 1024;
  // Copy picker-backed files into immutable private files before the
  // document picker is released; old WebViews retain the Blob fallback.
  async function snapshot(file, signal) {
    if (!file.size || file.size > MediaPrefs.importBytes)
      throw Error(
        'Choose a media file between 1 byte and ' +
          MediaPrefs.importMiB +
          ' MiB.'
      );
    return MediaSpool.copy(file, MediaPrefs.importBytes, signal);
  }
  async function postMedia(query, body, signal) {
    let response;
    try {
      response = await fetch('/api/media/edit?' + query, {
        method: 'POST',
        body,
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Local-Media': '1',
        },
        signal,
        cache: 'no-store',
      });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Local media server could not be reached. Retry the edit.');
    }
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw Error(
        error.error || 'Media processing failed (HTTP ' + response.status + ').'
      );
    }
    try {
      return /(?:^|&)op=transcribe(?:&|$)/.test(String(query))
        ? await response.blob()
        : await MediaSpool.response(response, 'edited', LIMIT, signal);
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Media download interrupted. Retry the edit.');
    }
  }

  function validateMedia(kind, blob, signal) {
    const video = kind === 'video';
    return new Promise((resolve, reject) => {
      const candidate = document.createElement(kind),
        object = URL.createObjectURL(blob);
      let timer,
        done = false;
      const finish = (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        candidate.onloadeddata = candidate.onerror = null;
        candidate.removeAttribute('src');
        candidate.load();
        URL.revokeObjectURL(object);
        if (error) reject(error);
        else resolve();
      };
      const abort = () => finish(new DOMException('Cancelled', 'AbortError'));
      candidate.preload = 'auto';
      candidate.muted = true;
      candidate.playsInline = true;
      candidate.onloadeddata = () =>
        finish(
          Number.isFinite(candidate.duration) &&
            candidate.duration > 0 &&
            (!video || candidate.videoWidth > 0)
            ? null
            : Error('Invalid media duration or dimensions.')
        );
      candidate.onerror = () =>
        finish(Error('Unable to decode this ' + kind + '.'));
      timer = setTimeout(
        () => finish(Error('Media validation timed out.')),
        12000
      );
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) {
        abort();
        return;
      }
      candidate.src = object;
    });
  }

  return { LIMIT, snapshot, postMedia, validateMedia };
})();
