package local.pea.preview;

import android.app.Activity;
import android.webkit.WebView;
import java.util.function.BooleanSupplier;

/** Notes-specific Select All action with Activity-owned page/owner admission. */
final class NotesSelection {
  private NotesSelection() {}

  private static boolean selectAllItem(Activity activity, android.view.MenuItem item) {
    if (item.getItemId() == android.R.id.selectAll) return true;
    try {
      String name = activity.getResources().getResourceEntryName(item.getItemId());
      if (name.equals("select_all") || name.equals("selectAll")) return true;
    } catch (android.content.res.Resources.NotFoundException ignored) {
    }
    CharSequence title = item.getTitle();
    if (title != null) {
      String label = title.toString();
      if (label.equals(activity.getString(android.R.string.selectAll))) return true;
      if (label.equalsIgnoreCase("Select all") || label.equalsIgnoreCase("Seleziona tutto"))
        return true;
    }
    return false;
  }

  static android.view.ActionMode.Callback wrap(
      Activity activity,
      WebView owner,
      android.view.ActionMode.Callback delegate,
      BooleanSupplier active) {
    if (!active.getAsBoolean()) return delegate;
    return new android.view.ActionMode.Callback2() {
      @Override
      public boolean onCreateActionMode(android.view.ActionMode m, android.view.Menu menu) {
        return delegate.onCreateActionMode(m, menu);
      }

      @Override
      public boolean onPrepareActionMode(android.view.ActionMode m, android.view.Menu menu) {
        return delegate.onPrepareActionMode(m, menu);
      }

      @Override
      public void onDestroyActionMode(android.view.ActionMode m) {
        delegate.onDestroyActionMode(m);
      }

      @Override
      public void onGetContentRect(
          android.view.ActionMode m, android.view.View v, android.graphics.Rect rect) {
        if (delegate instanceof android.view.ActionMode.Callback2)
          ((android.view.ActionMode.Callback2) delegate).onGetContentRect(m, v, rect);
        else super.onGetContentRect(m, v, rect);
      }

      @Override
      public boolean onActionItemClicked(android.view.ActionMode m, android.view.MenuItem item) {
        if (!active.getAsBoolean() || !selectAllItem(activity, item))
          return delegate.onActionItemClicked(m, item);
        owner.evaluateJavascript(
            "window.peaNotesSelectAll ? window.peaNotesSelectAll() : false",
            result -> {
              if (!active.getAsBoolean()) return;
              if ("true".equals(result)) m.finish();
              else delegate.onActionItemClicked(m, item);
            });
        return true;
      }
    };
  }
}
