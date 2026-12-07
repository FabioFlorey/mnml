'use strict';

// Optional, bounded session navigation metadata; no record data.
function createUiPosition() {
  // Save small, session-scoped navigation metadata, never a document or
  // rendered list. An adjacent row is a fallback when a read/deleted item
  // disappears. Bound both route count and serialized state.
  const position = (() => {
    const key = 'mnml-view-position-v1';
    const maxRoutes = 32;
    // Bound UTF-16 storage as well as entry count; no in-memory fallback cache.
    const maxStoredChars = 32 * 1024;
    const validRoute = (route) =>
      typeof route === 'string' && route.length <= 4096;
    const validValue = (value) =>
      value !== null && typeof value === 'object' && !Array.isArray(value);

    function read() {
      try {
        const raw = sessionStorage.getItem(key);
        if (!raw || raw.length > maxStoredChars) return [];
        const rows = JSON.parse(raw);
        return Array.isArray(rows)
          ? rows
              .filter(
                (row) => row && validRoute(row.route) && validValue(row.value)
              )
              .slice(0, maxRoutes)
          : [];
      } catch {
        // Navigation metadata is optional. Blocked storage or corrupt JSON
        // must not prevent opening a view or loading the real records.
        return [];
      }
    }

    function get(route) {
      return read().find((row) => row.route === route)?.value || null;
    }

    function put(route, value) {
      if (!validRoute(route) || !validValue(value)) return false;
      try {
        const rows = read().filter((row) => row.route !== route);
        rows.unshift({ route, value });
        rows.length = Math.min(rows.length, maxRoutes);
        let serialized = JSON.stringify(rows);
        while (serialized.length > maxStoredChars && rows.length > 1) {
          rows.pop();
          serialized = JSON.stringify(rows);
        }
        if (serialized.length > maxStoredChars) return false;
        sessionStorage.setItem(key, serialized);
        return true;
      } catch {
        // A quota or policy failure only loses optional position metadata.
        // Keep existing storage untouched; never accumulate a second cache.
        return false;
      }
    }
    function capture(rows, extra = {}) {
      const nodes = Array.from(rows),
        visible = nodes.findIndex((n) => n.getBoundingClientRect().bottom > 0);
      const i = Math.max(0, visible),
        anchors = nodes
          .slice(i, i + 5)
          .map((n) => ({ id: n.dataset.id, y: n.getBoundingClientRect().top }))
          .filter((a) => a.id);
      return { ...extra, y: Math.max(0, scrollY), anchors };
    }
    let interacted = false;
    if (typeof window !== 'undefined')
      for (const name of ['pointerdown', 'touchstart', 'wheel', 'keydown'])
        window.addEventListener(
          name,
          (e) => {
            if (e.isTrusted) interacted = true;
          },
          { passive: true, capture: true }
        );
    async function restore(value, rows) {
      if (!validValue(value) || interacted) return;
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r))
      );
      if (interacted) return;
      const nodes = Array.from(
        typeof rows === 'function' ? rows() : rows || []
      );
      const map = new Map(nodes.map((n) => [n.dataset.id, n]));
      const anchors = Array.isArray(value.anchors) ? value.anchors : [];
      for (const a of anchors.slice(0, 5)) {
        if (!a || typeof a.id !== 'string') continue;
        const n = map.get(a.id);
        if (n && Number.isFinite(a.y)) {
          window.scrollTo(
            0,
            Math.max(0, scrollY + n.getBoundingClientRect().top - a.y)
          );
          return;
        }
      }
      if (Number.isFinite(value.y)) window.scrollTo(0, Math.max(0, value.y));
    }
    return { get, put, capture, restore };
  })();

  return position;
}
