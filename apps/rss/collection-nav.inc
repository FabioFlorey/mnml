{# Shared RSS collection destinations; RSS view bindings own active navigation. -#}
{% from "shared/templates/navigation.html" import route_nav %}
{{ route_nav("RSS views", "rss-views", [
  {"route": "/rss/", "icon": "rss", "label": "Categories", "id": "nav-reader", "count": "nav-unread"},
  {"route": "/rss/search/", "icon": "magnifying-glass", "label": "Search"},
  {"route": "/rss/bookmarks/", "icon": "bookmark", "label": "Bookmarks", "count": "nav-saved"},
  {"route": "/rss/history/", "icon": "clock-rotate-left", "label": "History"},
  {"route": "/rss/settings/", "icon": "gear", "label": "Settings"}
]) }}
