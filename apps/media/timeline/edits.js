'use strict';

// Edit and export operations share the owning editor revision and cancellation state.
function createTimelineEdits(
  state,
  {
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
  }
) {
  const { LIMIT, postMedia } = MediaTimelineTransport;
  async function edit(op, extra = {}, body = null) {
    if (!state.ready || state.request || !state.current) return false;
    if (state.current.blob.size > LIMIT) {
      message('File exceeds 128 MiB limit.');
      return false;
    }
    const cues = subtitles?.snapshot();
    if (subtitles && !cues) return false;
    stop();
    const token = state.epoch,
      controller = new AbortController();
    state.request = controller;
    controls();
    message('Processing locally…');
    const source = MediaSpool.retain(state.current.blob);
    let blob;
    try {
      const query = new URLSearchParams({ kind, op, ...extra });
      blob = await postMedia(query, body || source, controller.signal);
      const mime = kind === 'video' ? 'video/mp4' : 'audio/wav';
      if (state.epoch !== token || controller.signal.aborted)
        throw new DOMException('Cancelled', 'AbortError');
      if (!blob.size || blob.type !== mime)
        throw Error('Invalid edited media.');
      await validateMedia(blob, controller.signal);
      controller.signal.throwIfAborted();
      if (state.epoch !== token) return false;
      if (subtitles) state.current.cues = cues;
      const retained =
        op === 'trim' && cues
          ? cues
              .map((c) => ({
                ...c,
                start: Math.max(c.start, extra.start) - extra.start,
                end: Math.min(c.end, extra.end) - extra.start,
              }))
              .filter((c) => c.end - c.start >= 0.05)
          : cues;
      state.request = null;
      return await remember({
        blob,
        cues: retained,
        name:
          state.original.replace(/\.[^.]+$/, '') +
          (kind === 'video' ? '-edited.mp4' : '-edited.wav'),
      });
    } catch (error) {
      if (state.epoch === token) {
        state.request = null;
        controls();
        drawGrade();
        message(
          controller.signal.aborted
            ? 'Cancelled.'
            : error.message || 'Media edit failed.'
        );
      }
      return false;
    } finally {
      MediaSpool.release(source);
      MediaSpool.release(blob);
    }
  }
  async function applyTrim() {
    const interval = range();
    return interval ? !pending() || edit('trim', interval) : false;
  }
  async function applyGrade() {
    if (!colors?.pending()) return true;
    if (!state.ready || state.request || !state.current) return false;
    try {
      const { mapping, grain, vignette } = colors.videoGrade();
      return await edit(
        'grade',
        { grain, vignette },
        new Blob([mapping, state.current.blob], {
          type: 'application/octet-stream',
        })
      );
    } catch (error) {
      message(error.message || 'Unable to prepare colors.');
      return false;
    }
  }
  async function generateSubtitles() {
    if (!state.ready || state.request || !state.current || !video) return null;
    stop();
    const token = state.epoch,
      controller = new AbortController();
    state.request = controller;
    controls();
    message('');
    const source = MediaSpool.retain(state.current.blob);
    try {
      const result = await postMedia(
        'kind=video&op=transcribe',
        source,
        controller.signal
      );
      controller.signal.throwIfAborted();
      if (state.epoch !== token) return null;
      const text = await result.text();
      if (state.epoch !== token) return null;
      state.request = null;
      controls();
      message('');
      return text;
    } catch (error) {
      if (state.epoch !== token) return null;
      state.request = null;
      controls();
      throw error;
    } finally {
      MediaSpool.release(source);
    }
  }
  async function exportSubtitles(item, cues, token) {
    if (!cues.length) return MediaSpool.retain(item.blob);
    const data = new TextEncoder().encode(
        JSON.stringify(MediaSubtitles.normalize(cues, state.duration))
      ),
      header = new Uint8Array(4);
    new DataView(header.buffer).setUint32(0, data.length, false);
    const controller = new AbortController();
    stop();
    state.request = controller;
    controls();
    message('Rendering subtitles…');
    let blob,
      success = false;
    try {
      blob = await postMedia(
        'kind=video&op=subtitles',
        new Blob([header, data, item.blob], {
          type: 'application/octet-stream',
        }),
        controller.signal
      );
      if (token !== state.epoch) return null;
      if (!blob.size || blob.type !== 'video/mp4')
        throw Error('Invalid video output.');
      message('');
      success = true;
      return blob;
    } catch (error) {
      if (token === state.epoch)
        message(error.message || 'Unable to export subtitles.');
      return null;
    } finally {
      if (!success) MediaSpool.release(blob);
      if (token === state.epoch && state.request === controller) {
        state.request = null;
        controls();
      }
    }
  }

  return { edit, applyTrim, applyGrade, generateSubtitles, exportSubtitles };
}
