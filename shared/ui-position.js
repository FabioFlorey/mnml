'use strict';

// Optional, bounded session navigation metadata; no record data.
/** Create bounded, optional session navigation storage. Never persist a note draft or rendered list. */
function createUiPosition() {
  // Save small, session-scoped navigation metadata, never a document or
  // rendered list. An adjacent row is a fallback when a read/deleted item
  // disappears. Bound both route count and serialized state.
  /** Keep the storage key, limits and interaction guard private to this owner. */
  const position = (() => {
    const key = 'mnml-view-position-v1';
    const maxRoutes = 32;
    // Bound UTF-16 storage as well as entry count; no in-memory fallback cache.
    const maxStoredChars = 32 * 1024;
    /** Admit only bounded string route keys. */
    const validRoute = (route) =>
      typeof route === 'string' && route.length <= 4096;
    /** Admit only non-null object metadata, not arrays or primitives. */
    const validValue = (value) =>
      value !== null && typeof value === 'object' && !Array.isArray(value);

    /** Read at most maxRoutes validated entries; corrupt or blocked storage yields an empty list. */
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

    /** Return the optional metadata for route, or null when absent. */
    function get(route) {
      return read().find((row) => row.route === route)?.value || null;
    }

    /**
     * Replace the route metadata, evicting older entries to satisfy both limits.
     * @param {string} route Route key.
     * @param {object} value Navigation-only metadata.
     * @returns {boolean} Whether sessionStorage accepted the update.
     */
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
    /** Capture scroll offset and up to five nearby record anchors, plus caller-supplied navigation metadata. */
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
    /**
     * Restore the first surviving record anchor after layout settles.
     * @param {object} value Previously captured position metadata.
     * @param {Iterable<Element>|Function} rows Current list nodes or a resolver.
     * @returns {Promise<void>} Resolves after restoration or a safe no-op.
     * @remarks Trusted user input cancels restoration; use the stored scroll
     * offset only if no anchor survives.
     */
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
