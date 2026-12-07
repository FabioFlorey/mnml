"use strict";

// Full-screen settings for views with volatile state. Never navigate away
// from a draft, start acquisition, or create a second preference store.
/** Own one contextual settings screen per live view; reuse real controls and preserve draft/session state. See docs/COMPONENTS.md (R2/R3). */
const ViewSettings = (() => {
  let provider = null;
  let active = null;
  let moved = [];
  const screen = document.getElementById("view-settings-screen");
  const body = document.getElementById("view-settings-body");
  /** Translate a settings label with the current app dictionary. */
  const tr = text => typeof PeaLanguage !== "undefined" ? PeaLanguage.t(text) : text;
  /** Return the current view heading, falling back to the document title. */
  const title = () => document.querySelector("main .app-section-heading h1,main h1.app-section-heading,#dice-mode-label,main h1")?.textContent.trim() || document.title;
  /** Construct a translated settings status message. */
  const label = text => AppUI.element("p", tr(text), "app-status");

  /**
   * Register the sole settings provider for this view.
   * @param {Function} resolve Returns a fresh descriptor with title, rows,
   * optional admission, before/after hooks or a delegated open operation.
   * @throws {Error} If a provider has already been registered.
   */
  function register(resolve) {
    if (provider) throw Error("Duplicate view settings provider");
    provider = resolve;
  }

  /** Build a shared settings group from a title and existing non-null row nodes. */
  function group(name, rows) {
    const section = AppUI.element("section", undefined, "settings-group");
    if (name) section.append(AppUI.element("h2", tr(name)));
    section.append(...rows.filter(Boolean));
    return section;
  }

  // Existing real controls can be temporarily hosted by the settings screen.
  // Restore their exact DOM position on close; listeners, IDs and state survive.
  /**
   * Reserve the original location of a connected control before reparenting.
   * @param {Element} node Live input or row; its identity and listeners survive.
   * @returns {Element|null} The original node, or null if unavailable/already hosted.
   */
  function host(node) {
    if (!node?.isConnected || moved.some(entry => entry.node === node)) return null;
    const marker = document.createComment("settings control");
    node.before(marker);
    moved.push({node, marker});
    return node;
  }

  /** Return hosted controls in reverse order to their original DOM markers. */
  function restore() {
    for (const {node, marker} of moved.reverse()) {
      if (marker.isConnected) marker.replaceWith(node);
    }
    moved = [];
  }

  /**
   * Bind the canonical switch to a single existing preference owner.
   * @param {string} name Accessible setting label.
   * @param {Function} read Reads the actual current Boolean value.
   * @param {Function} write Applies an explicit change, synchronously or asynchronously.
   * @param {Function} disabled Reports whether the setting is unavailable.
   * @returns {HTMLElement} The shared switch row.
   * @remarks Blocks concurrent writes from this row and reconciles from
   * read() after success or failure; never creates another persisted value.
   */
  function switchFor(name, read, write, disabled = () => false) {
    const {row, input} = AppUI.switchField(name, {checked: !!read(), classes: "settings-row"});
    input.disabled = !!disabled();
    input.onchange = async () => {
      input.disabled = true;
      if (row.nextElementSibling?.classList.contains("settings-error")) row.nextElementSibling.remove();
      try {
        await write(input.checked);
      } catch (failure) {
        row.after(AppUI.element("p", failure.message || tr("Unable to save setting."), "settings-error app-status"));
      } finally {
        input.checked = !!read();
        input.disabled = !!disabled();
      }
    };
    return row;
  }

  /** Create the standard gear action for a dynamically rendered view. */
  function entry() {
    const button = AppUI.element("button");
    button.type = "button";
    button.dataset.settingsEntry = "";
    AppIcons.set(button, "gear", "Settings");
    button.addEventListener("click", open);
    return button;
  }

  /** Open the admitted view settings without navigation; restore moved controls on construction failure. */
  function open() {
    if (!screen || screen.open || active || document.hidden) return;
    const spec = provider?.() || {title: title()};
    if (spec.admitted === false) return;
    if (spec.open) {
      spec.open();
      return;
    }
    active = spec;
    try {
      spec.before?.();
      document.getElementById("view-settings-title").textContent =
        tr("Settings") + " · " + (spec.title || title());
      const rows = spec.rows?.().filter(Boolean) || [];
      body.replaceChildren(...(rows.length ? rows : [label("No view-specific settings.")]));
      screen.showModal();
      dispatchEvent(new CustomEvent("mnml-view-settings", {detail: true}));
    } catch (failure) {
      restore();
      body.replaceChildren(label(failure.message || "Settings unavailable"));
      if (!screen.open) screen.showModal();
    }
  }

  if (screen) {
    document.getElementById("view-settings")?.addEventListener("click", open);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && screen.open) screen.close();
    });
    addEventListener("pagehide", () => { if (screen.open) screen.close(); });
    screen.addEventListener("close", () => {
      if (screen.open) return;
      restore();
      body.replaceChildren();
      const previous = active;
      active = null;
      previous?.after?.();
      dispatchEvent(new CustomEvent("mnml-view-settings", {detail: false}));
    });
  }

  // All full-screen settings surfaces have the same explicit Back control.
  // Existing transactional forms retain their original Apply/Cancel semantics.
  for (const button of document.querySelectorAll("dialog[data-component=settings] [data-settings-back]"))
    button.addEventListener("click", () => button.closest("dialog").close());

  // A settings route may return only to an explicitly admitted same-app path.
  // Never interpret an arbitrary return URL or allow a cross-origin redirect.
  const allowed = {
    "/rss/settings/": new Set(["/rss/","/rss/manage/","/rss/category/","/rss/article/","/rss/search/","/rss/bookmarks/","/rss/history/"]),
    "/planner/settings/": new Set(["/planner/","/planner/folders/","/planner/search/","/planner/reminders/","/planner/calendar/","/planner/tasks/","/planner/projects/"]),
    "/settings/": new Set(["/"])
  };
  /** Resolve a bounded same-app return path, falling back safely and stripping abandoned Planner creation routes. */
  function returnURL() {
    const paths = allowed[location.pathname];
    if (!paths) return null;
    const raw = new URLSearchParams(location.search).get("return");
    try {
      if (raw && raw.length <= 2048 && raw.startsWith("/") && !raw.startsWith("//")) {
        const url = new URL(raw, location.origin);
        if (url.origin === location.origin && paths.has(url.pathname)) {
          if (url.pathname.startsWith("/planner/") && url.searchParams.has("new")) return url.pathname;
          return url.pathname + url.search + url.hash;
        }
      }
    } catch {}
    return location.pathname === "/settings/" ? "/" : "/" + location.pathname.split("/")[1] + "/";
  }
  /** Add the current admitted return route and contextual section to a settings destination. */
  function destination(path) {
    const paths = allowed[path];
    if (!paths?.has(location.pathname)) return path;
    const origin = location.pathname.startsWith("/planner/") && new URLSearchParams(location.search).has("new")
      ? location.pathname : location.pathname + location.search + location.hash;
    const query = new URLSearchParams({return: origin});
    if (path === "/rss/settings/") {
      const reading = ["/rss/article/","/rss/category/","/rss/search/","/rss/bookmarks/","/rss/history/"].includes(location.pathname);
      query.set("section", reading ? "reading" : "refresh");
    }
    return path + "?" + query;
  }
  const routeBack = document.querySelector("main[data-component=settings] [data-settings-back]");
  if (routeBack) {
    /** Replace the settings history entry with the validated originating view. */
    const back = () => { location.replace(returnURL() || "/"); return true; };
    routeBack.onclick = back;
    // Register after app modules initialize their own Back handlers.
    document.addEventListener("DOMContentLoaded", () => { if (!window.peaAppBack) window.peaAppBack = back; });
  }
  return {register, group, host, switchFor, entry, open, destination, returnURL,
    /** Whether the in-document settings screen is currently open. */
    get isOpen() {return !!screen?.open;}};
})();
