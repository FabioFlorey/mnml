{# Shared RSS collection destinations; RSS view bindings own active navigation. -#}
{% from "shared/templates/navigation.html" import route_nav %}
{{ route_nav("RSS views", "rss-views", [
  {"route": "/rss/", "icon": "rss", "label": "Categories", "id": "nav-reader", "count": "nav-unread"},
  {"route": "/rss/search/", "icon": "magnifying-glass", "label": "Search"},
  {"route": "/rss/bookmarks/", "icon": "bookmark", "label": "Bookmarks", "count": "nav-saved"},
  {"route": "/rss/history/", "icon": "clock-rotate-left", "label": "History"},
  {"route": "/rss/settings/", "icon": "gear", "label": "Settings"}
]) }}
{% if show_category_actions|default(false) %}
{# Shared by Categories, Manage and opened folders. rss.js binds the command IDs,
   reader.js syncs filter state and rss.css keeps Add feed in the last slot. #}
<div class="rss-actions rss-category-actions" role="group" aria-label="Category actions">
  <button id="unread" type="button" aria-pressed="true" data-fa="filter" data-fa-label="Unread only">Unread only</button>
  <button id="refresh-feeds" type="button" data-fa="arrows-rotate" data-fa-label="Refresh feeds">Refresh feeds</button>
  <button id="mark-all" type="button" data-fa="check-double" data-fa-label="Mark all read">Mark all read</button>
  <button id="new-folder" type="button" data-fa="folder-plus" data-fa-label="New folder">Folder</button>
  <button id="add" type="button" data-fa="plus" data-fa-label="Add feed">Feed</button>
</div>
{% endif %}
