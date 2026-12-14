# Changelog

All subsequent implementation passes must update this file. The published
v1.0.0 baseline is immutable; unreleased changes do not imply release
approval.

## [1.0.3] — 2026-12-14

- Update the Android package to version code 113 for in-place upgrades.

- Bundle higher-precision multilingual Whisper Small Q8_0 on Android. Use
  timestamp-aware, bounded dictation decoding and wider VAD phrase context
  to reduce word loss and repetition. Keep speech inference local.

- Dictate directly into Android Notes with local Whisper. Tap the microphone
  to start, see phrases at the caret as they are recognized, and tap again
  to flush the final words. No preview or confirmation. One history group;
  audio stays in memory and the note still requires explicit Save.

- Align Notes table cells left, center or right and top, middle or bottom.
  Apply either axis to a cell, row, column or table. Rich copy preserves
  both axes alongside links and text formatting.

- Return the RSS unread filter to the first icon beside Refresh in Categories
  and folders. A filled funnel shows unread posts and an outline shows all.

- Detect English or Italian locally for each reading. Automatic mode uses
  the last chosen voice for each language. Manual overrides remain available.
- Prepare speech ahead of the audio player, favor complete sentences and
  indicate buffering. Tapping the editor and muted previews keep reading.
  Transient audio focus interruptions preserve the playback position.

- Add on-device Kokoro reading to Android Notes and RSS articles. Choose
  a shared English or Italian voice and speed, then play, pause, resume
  or stop. Leaving the document or backgrounding the app stops narration.
- Bundle verified speech models and a CPU runtime. No note text or
  generated speech is sent to a service or saved by the reader.

## [1.0.2] — 2026-12-13

- Update the Android package to version code 112 for in-place upgrades.

- Give Notes commands short English and Italian labels. Group row and
  column commands separately and distinguish insertion, movement and
  deletion with directional icons.
- Let a second Backspace or Delete in a cleared cell remove its row.
  Ask first if the row contains other content. Preserve the final row,
  keep the caret in the same column and support Undo.

- Add callouts, files, document excerpts, sketches, contacts, events, routes,
  citations, calculations, live contents, shared passages and filtered
  collections to Notes. Reuse the block picker and nested editing commands.
- Support named phone, message, email, map, web and internal destinations
  in rich text and table cells. Use explicit Android handoffs.
- Add grouped editing, directional drops, row and column moves, task creation,
  media markers, captions and revision-checked transfers between notes.

- Show saved note titles in the usual phone list and search order without
  protection badges. Require an independent fingerprint on each opening,
  even inside an unlocked folder. Move protection controls into Note settings.
- Define purpose, interactions and labeled icon controls for 37 block types
  in BETTER_NOTES.md, including 12 proposals for new types.

- Enable inline formatting and links in Notes tables, plus selection and
  copying of cells, rows, columns or entire tables. Enter inserts a row.
  Shift+Enter and the mobile line-break button stay inside a cell.
- Continue typing below or beside blocks. Mix headings, lists, tables,
  quotes and photo groups inside columns. Add swipeable photo carousels,
  local image zoom and contents navigation inside column layouts.
- Wait for post-save scheduling in the Android host smoke check so the
  notification permission change cannot race the reminder fixture.

- Add optional fingerprint-only access to Notes folders, notes, projects
  and tasks on Android. Restrict previews, media, linked content and
  reminders. Reauthenticate after backgrounding. Exclude protected data
  from laptop sessions and block plaintext Planner backups while locks exist.

- Add local photo groups to Planner Notes on the phone and paired laptop.
  Mix Stack, Masonry and Photoset layouts, choose row counts and widths,
  reorder or caption photos and navigate by heading or visible image.
  Mixed columns can use equal widths, 3:2 or 2:3.
- Address F037–F042. Resolve Italian controls after registering translations,
  separate magnetic labels, reframe dice on rotation and keep graph type
  and curved playfield strokes legible across screen sizes.

- Address F001–F036 in the repository audit. Revalidate shell assets with
  ETags, version offline caches by content, resolve offline aliases and
  declare the browser icon consistently.
- Keep Planner inert on failed startup, label cached results, bound saved
  searches and reconcile committed rows. Preserve later edits during a
  conflict copy, serialize retries and avoid quadratic deletion checks.
- Protect pending Media work during browser navigation, inspect raster
  headers before decoding, and add accessible crop and playfield controls.
- Refresh publisher fields without resetting RSS user state, share preference
  reads, scope deferred scripts to their views and restore landscape fit.
  Fetch Points by folder and label the folder editor.
- Support browsers missing static abort helpers, reuse numeric formatters,
  localize calendar and camera strings, and pin the host RSS regex engine.
- Reuse verified staged models, publish the APK and matching verification
  records, and select the startup message in the configured app language.
- Exercise failed requests, offline rows, delayed conflict copies, keyboard
  interactions, folder queries, refreshed articles and test cleanup.

### Earlier changes since 1.0.1

- Establish host workspace hygiene: use scoped temporary directories with
  cleanup on completion, and consolidate retained evidence/rollback material
  rather than creating scratch directories under /data. Retire 21 inactive
  local review workspaces into one reversible private archive. No application
  code or user storage changed.

- Establish the mandatory multilingual code documentation standard,
  repository agent instructions and release gate. Require real contracts
  for new/changed functions, methods, constructors and reusable components.
- Add a host-only Python AST, Acorn and JDK documentation checker with
  exact historical-debt fingerprints, pruning and regression fixtures.
  Integrate the documentation tier into all-tier verification.
- Hand-document shared Python contracts, saved filters, native selection
  and lifecycle helpers, card motion, view settings and position storage,
  reusable Jinja components/macros, all first-party CSS and native C/C++
  named functions. No application behavior change intended.
- Resolve 200 existing automated documentation omissions; retain the
  remaining 8,446 as explicit legacy debt. All 54 rendered view/platform
  combinations are byte-identical to the preceding commit. Native and
  embedded-code contracts and semantic quality remain source-review gates.

- Replace the Android floating text-selection menu for supported Note
  body selections while retaining the WebView selection lifecycle and
  handles; ordinary title/input selections remain native. Route explicit
  clipboard commands through selection actions.
- Expand text selection to two equal five-column rows. Add persisted
  inline highlighting and underline, inline code, clear formatting and
  textual block conversion. Keep ordinary writing at five controls.
- Verify selection scope signals, four viewport geometries, saved inline
  marks, backup validation, literal text conversion and existing editing
  regressions. Real Android selection-menu verification is pending a
  connected device.

- Implement approved Note editor menu ownership (R6). Share the Back,
  Save circle, Page actions and Settings header and editor chrome with the
  paired laptop. Remove duplicate navigation, theme and editing actions.
- Move Focus, Pin, laptop visibility, Folder, Tags and calendar date to
  contextual full-screen Note Settings. Preserve manual draft save,
  saved-property guards, cursor restoration and laptop permissions.
- Use five equal directly visible writing and text-selection accessory
  targets. Move list indentation, block type/layout, color, search and
  other context-dependent actions into the block/selection menus; retain
  file, clipboard and URL image sources and note references in insertion.
- Verify four viewport sizes including shortened keyboard-height layout,
  real saved-property writes, manual metadata save, caret restoration,
  touch selection/reorder, image/column/audio edits and renderer recovery.

- Audit only: inspect the open Note header, Page actions and writing
  accessory in isolated browser fixtures at three viewport sizes. Record
  duplicate commands, the oversized Focus switch grid and horizontal
  accessory overflow in the local findings. Proposed reorganization
  awaits owner review; no application behavior changed.

- Correct the actual visible Planner secondary submenu: New folder,
  New object, date Sort, Filter and Search. Replace the former
  List/Pinned/Folders/New/Sort row and remove the duplicate overflow menu.
- Direct object-specific creation; folder and pinned navigation through
  Filter. Apply the same template to the Notes folder browser and all
  Calendar modes. Keep calendar-only commands separate from Events.
- Move notification diagnostics to contextual full-screen Reminders
  Settings. Remove remaining artificial Unfiled headings and pseudo-folder
  labels; keep explicit folder removal and filtering available.
- Verify five visible icons, shared separator, no duplicates, 320/393 px
  geometry, English/Italian names, independent folder creation, saved
  filters, calendar, task/project drafts and settings navigation.

- Use one rendered Planner collection toolbar for Notes (including search
  and folder scopes), Reminders, Tasks, Projects and the Events list.
  Remove the orphan reminder count strip and Notes navigation badges
  and alternate sort/count strip.
- Omit absent or already-known note folder metadata; align dates and
  reminder title state glyphs using the common metadata construction.
- Record R5, the common collection presentation rule, and test equal
  shortcut geometry, absent counters and nonredundant folder labels.

- Establish the mandatory five-command Planner collection submenu for
  Notes, Reminders, Events, Tasks and Projects: New folder, New object,
  date sort, object-specific filter and search. Preserve the existing
  collection shortcuts and per-record actions.
- Migrate Planner schema to 8, adding independent event folders while
  retaining existing folder IDs and assignments. Create events directly
  with the existing all-day/timed/recurrence editor; add the all-events
  list to Calendar.
- Add database-backed, backup-compatible named note tag filters and
  task item-state filters, without persisting search history.
- Verify collection menu order, folder namespaces, event creation,
  filter persistence and schema migration.

- Add the canonical full-screen Settings template, shared navigation and
  contextual controller. Migrate existing settings surfaces and add view
  settings entry points without inventing preferences.
- Preserve originating views, editor drafts and existing control identities;
  validate same-app return routes and pause applicable live acquisitions.
- Migrate audited unread, focus, match-case, code-only, media, distance and
  precision Boolean choices to the shared switch. Keep transactional
  confirmations and existing preference owners.
- Test full-screen settings at two phone viewport widths, safe Back
  navigation and Notes draft preservation. Record remaining view-level
  coverage and binary-control gaps in the audit.

- Record mandatory binary-toggle, per-view settings and common settings
  construction rules in the component registry.
- Add a v1.0.1 compliance audit covering all 27 rendered view documents
  and named functional subviews. Record outstanding scope and component
  design decisions. Documentation only; no application behavior changed,
  APK rebuild or release upgrade in this audit.

## [1.0.1] — 2026-12-07

Android version code 111. Production remains embedded; isolated runtime
retirement stays opt-in pending physical paired-device acceptance.

### Component architecture
- All 27 route/view documents inherit a common Jinja layout; browser HTTP,
  laptop HTTPS and APK staging share a strict, autoescaping renderer.
  Android serves pre-rendered HTML without importing Jinja at runtime.
- Centralize header, heading, collection navigation, dialog heading and
  binary switch markup. Remove duplicate app-specific heading dimensions.
- Introduce one accessible switch contract for all 15 static binary
  preferences and modes, plus dynamic Planner switches. Preserve ordinary
  checkboxes for checklists and multi-selection.
- Split large views into named app components and share RSS/Planner script
  bundles; remove the obsolete comment-based header includes.
- Document decisions and their implementations in
  [docs/COMPONENTS.md](docs/COMPONENTS.md). Separate approved rules from
  existing components awaiting design review.
- Extract optical/acoustic measurement admission into MeasurementBridge;
  preserve Activity lifecycle and shared keep-awake ownership.
- Bump the offline shell cache generation and pin host template dependencies.

### v1.0.1 verification
- Host Python: 177 tests (175 passed, 2 optional skips); standalone Java:
  23/23; JavaScript: 16/16. Targeted browser regressions pass for layout
  and switch behavior, paired-laptop UI, Planner, RSS folders and media,
  Codes, Media density and Tools/Monitor. Full device acceptance not run.
- Production build, lint, signature, ZIP/ELF alignment, native API-29
  preflight and staged runtime smoke passed. APK SHA-256:
  `7e29adc3acd59ba9951a36f32935a6aed97382e1493786b0dfb6fe1666a69f76`.
- Phone disconnected; no installation or physical acceptance. Production
  retirement remains disabled. This release is the owner-approved
  upgrade, not a claim that outstanding hardware gates passed.

### Changes accumulated since v1.0.0

### Shared layout and Cards
- Generate browser and native launcher layout dimensions from one appearance
  contract. Align the Apps heading row, header targets and gutters with the
  primary app headings; retain responsive font scaling.
- Replace Card tilt interpolation with a bounded, damped spring (k=180,
  c=22), fixed substeps, a single animation frame, drag velocity and throw
  momentum. Catch and teardown reset motion; respect reduced motion.
- Add a brief printed-preview reveal, substrate-only sheen, reversible
  metadata face (double tap or accessible Flip action), and saved-card
  sharing where supported. Provide one rate-limited haptic on a completed
  intentional throw. Keep the actual code bitmap and its quiet zones intact.
- Resolve a saved-card single tap after a 240 ms double-tap window; explicit
  Enlarge and keyboard activation remain immediate. Scope dialog observers
  and use the current enlarge handler.

### Android runtime and architecture
- Introduce typed same-UID laptop start/status/approve/stop IPC. The isolated
  runtime owns the TLS listener and pairing state; the native foreground
  service owns Wi-Fi admission, fingerprint UI and an independent revocable
  runtime lease. Check the original network/address, certificate configuration
  and request identity; fail closed on lease loss.
- Keep the runtime alive while a laptop listener or its shutdown is active,
  even after the Activity's loopback HTTP lease drains.
- Extract NFC/mesh exchange, RSS playback, document-bound media picker and
  capture permissions, and sensor/instrument bridge responsibilities from
  MainActivity. Preserve route and lifecycle admission.
- Earlier unreleased work: extract runtime lease and launcher snapshot
  ownership, use bounded retirement backoff, and retain ordered state updates
  and native scheduling.

### RSS
- Earlier unreleased work: scope articles, counts, filters, refresh and mark
  read to the exact folder; use a one-line full-width title and remove the
  redundant play glyph.
- Use player-first video detail. Load the disposable native YouTube player
  or browser embed only after explicit Play, release it on lifecycle
  boundaries, and retain the external link fallback.
- Explicit Play remains the required behavior.

### Prior iteration verification
- Host Python: 176 tests, two optional skips; Java: 23 fixtures; JS: 16
  suites. Staged runtime smoke includes laptop listener/shutdown retirement
  admission. Browser: heading parity at three widths and 30 palette/page
  combinations; Codes, laptop parity, RSS folders and RSS media pass.
  A concurrent Codes browser-control timeout passed on standalone rerun.
- Physical phone disconnected for this pass. Keep the production variant
  embedded and the retirement pilot opt-in; actual paired-device acceptance
  and native look-and-feel testing remain mandatory before promotion.
- Prior production and pilot candidates rebuilt locally and their source
  changes published. The original v1.0.0 release and tag remain unchanged.

## [1.0.0] — 2026-12-07

- Initial clean public baseline, including the Android application and
  shared browser apps, active build scripts, regression fixtures and current
  architecture/design contracts.
