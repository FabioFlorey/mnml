'use strict';

// Single-owner native export and explicit browser file download.
function createUiTransfer() {
  function nearingLimit(bytes, chunk, limit) {
    return bytes + Math.max(64 * 1024, 2 * chunk) >= limit;
  }
  let nativeExport = null;
  async function download(blob, name) {
    if (typeof window !== 'undefined' && window.PeaNative?.beginExport) {
      if (nativeExport) throw Error('Another export is in progress.');
      const token = PeaNative.beginExport(
        name,
        blob.type || 'application/octet-stream',
        blob.size
      );
      if (!token) throw Error('Unable to start export.');
      // Register immediately, before the first asynchronous Blob read.
      // A single owner protects preparation as well as picker completion.
      const pending = {
        token,
        phase: 'preparing',
        resolve: null,
        reject: null,
      };
      nativeExport = pending;
      try {
        for (let offset = 0; offset < blob.size; offset += 262144) {
          const bytes = new Uint8Array(
            await blob.slice(offset, offset + 262144).arrayBuffer()
          );
          if (nativeExport !== pending) return false;
          let binary = '';
          for (let i = 0; i < bytes.length; i += 8192)
            binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
          if (!PeaNative.appendExport(token, btoa(binary)))
            throw Error('Unable to prepare export.');
        }
        if (nativeExport !== pending) return false;
        return await new Promise((resolve, reject) => {
          pending.phase = 'waiting';
          pending.resolve = resolve;
          pending.reject = reject;
          if (!PeaNative.finishExport(token))
            reject(Error('Unable to open export.'));
        });
      } catch (error) {
        if (nativeExport !== pending && pending.phase === 'abandoned')
          return false;
        PeaNative.cancelExport(token);
        throw error;
      } finally {
        if (nativeExport === pending) nativeExport = null;
      }
    }
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  }
  if (typeof window !== 'undefined') {
    window.peaDownloadComplete = (token, ok, message) => {
      if (nativeExport?.token !== token || nativeExport.phase !== 'waiting')
        return;
      const pending = nativeExport;
      nativeExport = null;
      if (ok) pending.resolve(true);
      else if (message === 'Export cancelled.') pending.resolve(false);
      else pending.reject(Error(message));
    };
    window.addEventListener('pagehide', () => {
      const pending = nativeExport;
      if (!pending) return;
      nativeExport = null;
      pending.phase = 'abandoned';
      try {
        PeaNative.cancelExport(pending.token);
      } finally {
        pending.resolve?.(false);
      }
    });
  }
  function offerOriginal(dialog, status, blob, name) {
    const link = document.createElement('a'),
      url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    AppIcons.set(link, 'download', 'Save original recording', true);
    if (window.PeaNative?.beginExport)
      link.onclick = async (e) => {
        e.preventDefault();
        try {
          await download(blob, name);
        } catch (error) {
          status.textContent = error.message;
        }
      };
    status.replaceChildren(
      document.createTextNode('Save the original recording. '),
      link
    );
    const dispose = () => {
      link.remove();
      URL.revokeObjectURL(url);
    };
    dialog.addEventListener('close', dispose, { once: true });
    return dispose;
  }

  return { nearingLimit, download, offerOriginal };
}
