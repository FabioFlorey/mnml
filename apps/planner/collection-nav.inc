{# Shared Planner section destinations; the consuming view owns route selection and Back behavior. -#}
{% from "shared/templates/navigation.html" import route_nav %}
{{ route_nav("Planner sections", "planner-section-nav", [
  {"route": "/planner/", "icon": "file-lines", "label": "Notes", "section": "notes"},
  {"route": "/planner/reminders/", "icon": "bell", "label": "Reminders", "section": "reminders"},
  {"route": "/planner/calendar/", "icon": "calendar-days", "label": "Calendar", "section": "calendar"},
  {"route": "/planner/tasks/", "icon": "square-check", "label": "Tasks", "section": "tasks"},
  {"route": "/planner/projects/", "icon": "layer-group", "label": "Projects", "section": "projects"}
]) }}
