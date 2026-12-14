# Decision → component

*Canonical component registry and design decision record.*

A decision describes what the user is trying to do. A component implements
that interaction once, with consistent geometry, accessibility and state
ownership. The application supplies meaning and data, not a local clone of
the control. This is a living contract: revise the decision here, update
the shared implementation, and test all consumers. Do not copy component
markup, CSS or behavior into another app.

## Mandatory cross-view rules — 2026-12-07

The owner requires all binary decisions to use toggles, each functional view
to have its own settings, and every settings surface to use the same base
construction. These are requirements, not a claim that the current
implementation conforms.

- **R1 — Binary state:** use the canonical switch for independent Boolean
  choices, including settings and session/view modes. Do not invent a
  separate switch track or substitute a plain action button. Preserve
  native state and accessible labels. Checklist membership and mutually
  exclusive choices were previously treated separately; confirm their
  exact scope with the owner before changing those semantics. Destructive
  confirmation and momentary actions are not persistent binary states.
  RSS Unread only is a collection filter. Keep it in the first action
  slot as an icon toggle with `aria-pressed`, even when the choice is
  remembered between visits. See the [RSS layout](VISUAL%20RULES.md#3-reference-layout-opened-rss-folder).
- **R2 — View settings:** every functional view must have settings scoped
  to that view. An app-wide settings page alone does not establish
  view-level compliance. Reuse shared app-wide preferences where relevant;
  do not duplicate persisted state or fabricate settings. The treatment of
  settings pages themselves, read-only views with no meaningful choices,
  and ephemeral pairing screens needs owner confirmation.
- **R3 — Common settings construction:** use one reusable settings shell,
  shared heading, groups, rows, navigation, switch and other typed
  controls. Settings content and persistence belong to the owning view;
  appearance and interaction belong to shared components. The owner approved
  full-screen Settings. Use the canonical Settings template and ViewSettings
  controller. A route page or full-viewport in-document screen may be used
  according to the need to preserve the originating view and its draft.
  Settings with no real choices display a truthful empty state.

- **R4 — Planner collection submenu:** the visible secondary command row
  on every Note, Reminder, Event, Task and Project collection has exactly
  five actions, in this order: New folder, New object, Sort object (by date),
  Filter object, Search object. It is not a hidden overflow menu. The
  object name and filter criteria are specific to the current collection.
  Use the shared `collection-toolbar.html` template and
  `collectionCommands` binding. New object opens the corresponding
  editor directly, preserving the selected folder; it never offers other
  object types. Browse folders and pinned records through Filter. Do not
  repeat the five commands or collection navigation in another submenu.
  Calendar-only commands remain in the calendar view, not the Events
  list; reminder diagnostics belong to Reminders Settings. Individual
  record/item context menus retain their own actual actions. Preserve
  the paired-laptop authorization boundary.
- **R5 — Collection presentation:** the R4 row has five equal icon targets,
  no inter-row gap, one neutral bottom separator and accessible,
  object-specific names/hold help. Apply the same construction to scoped,
  search and folder-browser views. No ad hoc count row, empty badge or
  collection-specific spacing. Record metadata names a real folder only
  when it is different from the current folder. Do not show "Unfiled" as a
  pseudo-folder, heading or placeholder. Explicit filtering for records
  without a folder and explicit removal from a folder remain possible;
  absence is never displayed as metadata. Retain meaningful counts (e.g.
  task progress) and warnings when they communicate new information.


- **R6 — Note editor menus:** the upper editor header has Back, explicit
  Save state/action, Page actions and contextual Settings. Reuse
  `editor-chrome.html` on phone and laptop. No duplicate collection
  navigation or global theme control in the editor. Page actions manage
  the note (duplicate, saved history, templates, information, deletion
  and conflict recovery), not its text. The common full-screen Settings
  hosts Focus, Pinned, Hidden from laptop, Folder, Tags and Calendar date
  on the phone. Boolean properties use the shared switch. Keep saved
  property operations guarded and preserve explicit Save for the draft.
  The lower writing accessory provides Block actions, Insert below, Undo,
  Redo and Dismiss keyboard. Android adds Dictate after Insert below when
  local microphone input is available. During dictation the same control stops
  capture and flushes the tail; no preview dialog. For selected text it has
  two five-column rows: Bold, Italic, Strikethrough, Highlight, Inline
  link; Underline, Inline code, Clear formatting, Change block type,
  More selection actions. Highlight is a persisted inline mark, not a
  block background. The textual conversion picker lists text, transcript,
  headings, lists, checklist, quote, code and toggle. Android keeps its
  selection handles but the note-body footer owns selection actions;
  title and other ordinary fields retain native selection menus.
  Clipboard commands remain accessible through More selection actions.
  Use contextual block menus and the common insertion picker for other
  actual operations, not duplicated toolbar entries. Distinct multi-block
  and whole-document selection operations remain supported. Preserve
  caret/selection, neutral separators, 44 px targets, keyboard positioning
  and authenticated laptop permissions. The laptop shares the chrome and
  available operations, not phone-only authority.

See [current compliance audit](VIEW%20SETTINGS%20AUDIT.md) for coverage,
concrete deviations and the next implementation steps.

## Approved and implemented

| Decision / intent | Component | Canonical implementation | State / contract |
| --- | --- | --- | --- |
| Display an application view | App layout | [base.html](../shared/templates/base.html), [views.py](../shared/views.py) | Common document, fonts, palette, stylesheet and UI scripts; app-specific blocks supply content. |
| Identify app and return to parent | App header | [header.html](../shared/templates/header.html), [base.css](../shared/base.css), [appearance_contract.py](../shared/appearance_contract.py) | Same header geometry, 44 px targets, 17 px icons. Native launcher consumes generated LayoutContract. Editor/laptop use shell for specialized commands. |
| Browse Planner objects | Collection toolbar and metadata | [collection-toolbar.html](../apps/planner/components/collection-toolbar.html), [planner-controls.js](../apps/planner/planner-controls.js), [base.css](../shared/base.css) | Five visible R4 commands, equal icon targets, no standalone count or redundant folder label, aligned date. |
| Configure current view | Full-screen Settings | [settings.html](../shared/templates/settings.html), [view-settings.js](../shared/view-settings.js), [base.css](../shared/base.css) | Shared heading, Back, groups, rows and navigation. Existing controls retain their owner; no duplicate preference storage. |
| Edit a note | Editor header, page actions and footer | [editor-chrome.html](../apps/planner/components/editor-chrome.html), [blocks.js](../apps/planner/blocks.js), [notes.css](../apps/planner/notes.css) | R6; shared phone/laptop shell, contextual writing and ten-slot selection accessory, explicit save. |
| Insert, group and edit Notes objects | Searchable icon picker, object buttons, field sheet | [writing.js](../apps/planner/writing.js), [writing.py](../apps/planner/writing.py), [blocks.js](../apps/planner/blocks.js) | The editor owns insertion, anchors, selection and history. Object actions resolve against the captured occurrence. Keep values separate from translated command names. |
| Configure the open note | Editor settings | [edit-settings.html](../apps/planner/components/edit-settings.html), [notes.js](../apps/planner/notes.js), [view-settings.js](../shared/view-settings.js) | Same full-screen Settings; actual draft inputs, canonical switches, saved-object permission and transaction guards. |
| Identify current view | Section heading | [heading.html](../shared/templates/heading.html) | One heading scale and row origin; use `section` for contextual actions, `single` for title only. |
| Turn an independent binary preference or mode on/off | Switch | [switch.html](../shared/templates/switch.html), [AppUI.switchField](../shared/ui-controls.js), [base.css](../shared/base.css) | A native checkbox with role=switch is authoritative. Entire label is a 44 px target; shared decorative track; keyboard, checked, disabled, native change, focus, reduced motion. |
| Navigate between persistent application sections | Route navigation | [navigation.html](../shared/templates/navigation.html), [base.css](../shared/base.css) | Route identity, one active section, icon labels; optional real counters. RSS and Planner share this macro. |
| Identify and dismiss an overlay | Dialog header | [dialog.html](../shared/templates/dialog.html), [ui-dialogs.js](../shared/ui-dialogs.js) | Title and close action; native dialog admission and focus return. |

### Binary decision example

Static template:

```jinja
{% import "shared/templates/switch.html" as S %}
{{ S.switch("pref-images", "Remote images and icons", checked=false) }}
```

Dynamically created control:

```js
const {row, input} = AppUI.switchField("Live transcription", {
  checked: false
});
input.onchange = () => setLiveTranscription(input.checked);
form.append(row);
```

The same `input.checked` is the state; the shared CSS draws the track.
Do not add a separate Boolean or emulate a click on a div. A checklist item
or weekday selection is not an independent persistent on/off setting:
keep ordinary checkbox/multi-selection semantics. A destructive or
irreversible yes/no decision uses explicit confirmation, not a switch.

## Existing shared components — decision review queue

These implementations already exist. Their exact use rules remain open
for discussion; the entries below are the starting point, not new approval
of every visual choice.

| Decision / intent | Existing shared implementation | Proposed rule for review |
| --- | --- | --- |
| One choice from a small set | [AppUI.chooseField](../shared/ui-controls.js), [AppUI.choose](../shared/ui-dialogs.js) | Segmented control or compact choice dialog, with native select backing. |
| One choice from many alternatives | [AppUI.choose](../shared/ui-dialogs.js) | Searchable choice where needed; no duplicate selected value. |
| Bounded number/duration | [AppUI.bounded](../shared/ui-controls.js) | Previous/current/next, exact validated entry, contextual unit. |
| Select date | [AppUI.calendar](../shared/ui-controls.js) | Calendar; one source date field. |
| Execute an immediate action | [AppUI.actionButton](../shared/ui.js), [AppIcons](../shared/icons.js) | Icon with accessible name; text when needed for clarity. |
| Several actions on one object | [AppUI.menu](../shared/ui-interaction.js) | Contextual menu; hold position, keyboard access, neutral row separator. |
| Confirm or discard irreversible action | [AppUI.ask / discard](../shared/ui-dialogs.js) | Explicit action and cancellation; no hidden or automatic consent. |
| Understand unfamiliar control | [AppUI.explain](../shared/ui-interaction.js) | Hold / keyboard contextual help; safety-critical limitations remain visible. |
| Show live status or measurement | [AppUI.status](../shared/ui.js), [reading.js](../shared/reading.js) | Actual bounded live data; no duplicate text or implied history. |
| Visualize spatial measurement | [instrument-geometry.js](../shared/instrument-geometry.js), [3D wireframe](3D%20WIREFRAME.md) | Shared physical geometry, theme colors, explicit limitations. |
| Transfer a file | [ui-transfer.js](../shared/ui-transfer.js) | One bounded native/browser transfer workflow; explicit user action. |
| Render a collection or record | [RSS and Planner components](../apps/rss/components/), [Planner views](../apps/planner/components/) | Decide collection row, card, hierarchy, count, sorting, empty/error state together before further migration. |

## Add or revise a component

1. Identify the decision (state, action, navigation, input, display or confirmation).
2. Search this registry. Extend the existing component before introducing
   another. If no component fits, record the proposed decision and discuss it.
3. Put shared static markup in `shared/templates/<component>.html`, shared
   dynamic construction in the appropriate `shared/ui-*.js` module, and
   shared appearance in `shared/base.css`. Use existing tokens; do not
   define competing app-level heights, icon sizes, tracks or palettes.
4. App-specific composite views belong in `apps/<app>/components/`, and
   carry meaningful domain names. Keep DOM IDs and event contracts stable.
5. Register new public JS/CSS assets in `shared/routes.py`, not template
   files. Browser and Android use the same rendered markup; laptop assets
   remain explicitly allowlisted. Native-only UI must consume generated
   layout/theme tokens where possible.
6. Add a structural and behavioral regression, including narrow viewport,
   themes, keyboard/focus, disabled state, and lifecycle as relevant.
   Update this registry and CHANGELOG.md in the same commit.

See [Visual rules](VISUAL%20RULES.md) for sizing and appearance;
[Architecture](ARCHITECTURE.md) for runtime ownership; and
[Release gates](RELEASE_GATES.md) for verification. A template does not by
itself guarantee correct geometry: shared style tokens and tests enforce
the contract. Physical native parity remains an owner acceptance check.
