package local.pea.preview;

import android.app.Activity;
import android.graphics.Rect;
import android.view.ActionMode;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.webkit.WebView;
import java.util.HashMap;
import java.util.Map;
import java.util.function.BooleanSupplier;

/** Keep WebView selection handles; the note footer owns body-selection commands. */
final class NotesSelection {
  private boolean bodySelection;
  private Callback current;

  /** Clear the previous page selection and callback reference during navigation. */
  void reset() {
    bodySelection = false;
    current = null;
  }

  /** Update body-selection admission and invalidate only the active native menu when it changes. */
  void update(boolean selected) {
    if (bodySelection == selected) return;
    bodySelection = selected;
    if (current != null && current.mode != null && current.active.getAsBoolean())
      current.mode.invalidate();
  }

  /**
   * Delegate an explicit clipboard action to the still-active WebView selection menu; return false
   * when unavailable.
   */
  boolean clipboard(String command) {
    Callback c = current;
    if (!bodySelection || c == null || c.mode == null || !c.active.getAsBoolean()) return false;
    MenuItem item = c.clipboard.get(command);
    return item != null && c.delegate.onActionItemClicked(c.mode, item);
  }

  /**
   * Wrap an admitted note editor callback once, leaving other WebView and Activity menus unchanged.
   */
  ActionMode.Callback wrap(
      Activity activity, WebView owner, ActionMode.Callback delegate, BooleanSupplier active) {
    if (!active.getAsBoolean() || delegate instanceof Callback) return delegate;
    return new Callback(activity, owner, delegate, active);
  }

  private final class Callback extends ActionMode.Callback2 {
    final Activity activity;
    final WebView owner;
    final ActionMode.Callback delegate;
    final BooleanSupplier active;
    final Map<String, MenuItem> clipboard = new HashMap<>();
    ActionMode mode;

    /**
     * Capture the WebView owner, original callback and live admission predicate for one action
     * mode.
     */
    Callback(
        Activity activity, WebView owner, ActionMode.Callback delegate, BooleanSupplier active) {
      this.activity = activity;
      this.owner = owner;
      this.delegate = delegate;
      this.active = active;
    }

    /**
     * Resolve clipboard commands across Android and provider resource IDs, falling back to
     * localized system labels.
     */
    private String itemName(MenuItem item) {
      int id = item.getItemId();
      if (id == android.R.id.copy) return "copy";
      if (id == android.R.id.cut) return "cut";
      if (id == android.R.id.paste) return "paste";
      if (id == android.R.id.selectAll) return "select_all";
      try {
        return activity.getResources().getResourceEntryName(id);
      } catch (android.content.res.Resources.NotFoundException ignored) {
        // WebView resources may belong to the provider rather than the app.
        CharSequence title = item.getTitle();
        if (title != null) {
          if (title.toString().equals(activity.getString(android.R.string.copy))) return "copy";
          if (title.toString().equals(activity.getString(android.R.string.cut))) return "cut";
          if (title.toString().equals(activity.getString(android.R.string.paste))) return "paste";
        }
        return "";
      }
    }

    /**
     * Recognize the native select-all action by its resource identity or supported localized label.
     */
    private boolean selectAll(MenuItem item) {
      String name = itemName(item);
      CharSequence title = item.getTitle();
      return name.equals("select_all")
          || name.equals("selectAll")
          || (title != null
              && (title.toString().equals(activity.getString(android.R.string.selectAll))
                  || title.toString().equalsIgnoreCase("Select all")
                  || title.toString().equalsIgnoreCase("Seleziona tutto")));
    }

    /**
     * Capture clipboard items and clear native commands only for an admitted body selection,
     * keeping handles alive.
     */
    private boolean replace(Menu menu) {
      clipboard.clear();
      if (!active.getAsBoolean() || !bodySelection) return false;
      for (int i = 0; i < menu.size(); i++) {
        MenuItem item = menu.getItem(i);
        String name = itemName(item);
        // Chromium uses select_action_menu_* resource names.
        for (String command : new String[] {"copy", "cut", "paste"}) {
          if (name.equals(command) || name.equals("select_action_menu_" + command))
            clipboard.put(command, item);
        }
      }
      // Never reject creation or finish the mode here: Chromium clears its
      // DOM selection in that case. An empty menu leaves the handles alive.
      menu.clear();
      return true;
    }

    /**
     * Let Chromium create its mode first, then replace commands if the note body owns selection.
     */
    @Override
    public boolean onCreateActionMode(ActionMode m, Menu menu) {
      if (!delegate.onCreateActionMode(m, menu)) return false;
      mode = m;
      current = this;
      replace(menu);
      return true;
    }

    /** Reapply the scoped command policy after Chromium refreshes its native menu. */
    @Override
    public boolean onPrepareActionMode(ActionMode m, Menu menu) {
      boolean changed = delegate.onPrepareActionMode(m, menu);
      return replace(menu) || changed;
    }

    /** Release only this mode and forward destruction to Chromium. */
    @Override
    public void onDestroyActionMode(ActionMode m) {
      if (current == this) current = null;
      mode = null;
      clipboard.clear();
      delegate.onDestroyActionMode(m);
    }

    /** Preserve the provider selection geometry for native handles and ordinary menus. */
    @Override
    public void onGetContentRect(ActionMode m, View v, Rect rect) {
      if (delegate instanceof ActionMode.Callback2)
        ((ActionMode.Callback2) delegate).onGetContentRect(m, v, rect);
      else super.onGetContentRect(m, v, rect);
    }

    /**
     * Intercept select-all for the active note editor; ignore a stale asynchronous result and
     * delegate ordinary actions.
     */
    @Override
    public boolean onActionItemClicked(ActionMode m, MenuItem item) {
      if (!active.getAsBoolean() || !selectAll(item)) return delegate.onActionItemClicked(m, item);
      owner.evaluateJavascript(
          "window.peaNotesSelectAll ? window.peaNotesSelectAll() : false",
          result -> {
            if (mode != m || !active.getAsBoolean()) return;
            if ("true".equals(result)) m.finish();
            else delegate.onActionItemClicked(m, item);
          });
      return true;
    }
  }
}
