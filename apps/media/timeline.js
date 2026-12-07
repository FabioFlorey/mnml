'use strict';
(() => {
  const { snapshot } = MediaTimelineTransport;
  const audioEditor = createMediaTimelineEditor('audio');
  createMediaTimelineEditor('video', (...args) =>
    audioEditor.extractAudio(...args)
  );
  MediaImports.chooseVideo = async (file, preferred = 'video') => {
    let owned;
    try {
      owned = await snapshot(file);
      return await routeVideo(owned, preferred);
    } catch (error) {
      const status = document.getElementById(preferred + '-status');
      status.textContent = error.message;
      status.hidden = false;
      return false;
    } finally {
      MediaSpool.release(owned);
    }
  };
  async function routeVideo(file, preferred = 'video') {
    const duration = await MediaSources.duration(file);
    const choice = await MediaSources.choose({
      title: file.name,
      duration,
      kind: preferred,
    });
    if (!choice) return null;
    return openVideoChoice(file, choice, duration);
  }
  async function openVideoChoice(file, choice, duration) {
    const kind = choice.kind,
      footer = document.getElementById(kind + '-tools');
    if (
      !footer.hidden &&
      !(await AppUI.ask(
        'Replace the current ' + kind + ' editing session?',
        null,
        { title: 'Replace ' + kind, confirmLabel: 'Replace' }
      ))
    )
      return null;
    location.hash = '#' + kind;
    const full =
      choice.start === 0 &&
      (choice.end === null ||
        (Number.isFinite(duration) && Math.abs(choice.end - duration) < 0.001));
    if (full)
      return kind === 'audio'
        ? MediaImports.recording(file)
        : Number.isFinite(duration)
          ? MediaImports.video(file, true)
          : MediaImports.videoRecording(file);
    if (choice.end === null) throw Error('Enter an end time for this clip.');
    return MediaImports[kind + 'Clip'](file, {
      start: choice.start,
      end: choice.end,
    });
  }

  const linkForm = document.getElementById('media-link-form'),
    linkInput = document.getElementById('media-link-url'),
    linkImport = document.getElementById('media-link-import'),
    linkCancel = document.getElementById('media-link-cancel'),
    linkStatus = document.getElementById('media-link-status');
  AppUI.urlField(linkInput);
  let linkRequest = null;
  function linkBusy(busy) {
    linkInput.disabled = linkImport.disabled = busy;
    linkImport.hidden = busy;
    linkCancel.hidden = !busy;
  }
  function cancelLink() {
    if (linkRequest) {
      linkRequest.abort();
      MediaSources.cancelChoice();
    }
    linkRequest = null;
    linkBusy(false);
    linkStatus.textContent = '';
  }
  linkCancel.addEventListener('click', cancelLink);
  window.addEventListener('pagehide', cancelLink);
  async function linkFetch(payload, signal) {
    return fetch('/api/media/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Local-Media': '1',
        'X-Media-Import-MiB': String(MediaPrefs.importMiB),
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal,
    });
  }
  linkForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (linkRequest) return;
    const controller = new AbortController();
    linkRequest = controller;
    linkBusy(true);
    linkStatus.textContent = tr('Importing media…');
    let file;
    try {
      const url = new URL(linkInput.value.trim());
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw Error('Use a public HTTP(S) media URL.');
      url.hash = '';
      let response = await linkFetch({ url: url.href }, controller.signal),
        youtubeClip = false;
      if (
        response.headers.get('Content-Type')?.startsWith('application/json') &&
        response.ok
      ) {
        const info = await response.json();
        linkStatus.textContent = '';
        const choice = await MediaSources.choose({
          title: info.title,
          duration: info.duration,
          kind: 'video',
        });
        if (!choice || controller.signal.aborted) return;
        linkStatus.textContent = tr('Downloading selected clip…');
        youtubeClip = true;
        response = await linkFetch(
          { youtube: info.id, ...choice },
          controller.signal
        );
      }
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw Error(error.error || 'Import failed.');
      }
      const type = (response.headers.get('Content-Type') || '')
          .split(';')[0]
          .trim(),
        kind = type.split('/')[0];
      if (!MediaImports[kind]) throw Error('Unsupported media file.');
      const name =
        response.headers.get('X-Media-Filename') || 'imported-' + kind;
      file =
        kind === 'image'
          ? new File([await response.blob()], name, { type })
          : await MediaSpool.response(
              response,
              name,
              MediaPrefs.importBytes,
              controller.signal
            );
      if (controller.signal.aborted) return;
      if (!file.size || file.size > MediaPrefs.importBytes)
        throw Error(
          'File exceeds ' + MediaPrefs.importMiB + ' MiB import limit.'
        );
      if (kind === 'video' && !youtubeClip) {
        if (await routeVideo(file)) {
          linkInput.value = AppUI.urlPrefix;
          linkStatus.textContent = '';
        } else linkStatus.textContent = '';
        return;
      }
      const footer = document.getElementById(
        kind === 'image' ? 'image-actions' : kind + '-tools'
      );
      if (
        !footer.hidden &&
        !(await AppUI.ask(
          'Replace the current ' + kind + ' editing session?',
          null,
          { title: 'Replace ' + kind, confirmLabel: 'Replace' }
        ))
      ) {
        linkStatus.textContent = tr('Import cancelled.');
        return;
      }
      if (!(await MediaImports[kind](file, true)))
        throw Error(
          'Editor unavailable. Retry after finishing the current operation.'
        );
      location.hash = kind === 'image' ? '#images' : '#' + kind;
      linkInput.value = AppUI.urlPrefix;
      linkStatus.textContent = '';
    } catch (error) {
      if (!controller.signal.aborted)
        linkStatus.textContent = error.message || 'Unable to import media.';
    } finally {
      MediaSpool.release(file);
      if (linkRequest === controller) {
        linkRequest = null;
        linkBusy(false);
      }
    }
  });
  MediaBack.links = () => {
    if (!linkRequest) return false;
    linkRequest.abort();
    linkStatus.textContent = tr('Cancelled.');
    return true;
  };
})();
