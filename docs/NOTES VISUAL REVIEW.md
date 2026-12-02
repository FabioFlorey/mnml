# NOTES VISUAL REVIEW

**Standard:** [VISUAL RULES.md](VISUAL%20RULES.md), revision 5.
**Date:** 2026-12-01.
**Scope:** Review only. No application changes or deployment.

## Conclusion

Notes is primarily a collection/document application. Its editor already has important interaction patterns worth preserving: compact paragraphs, actual text selection, keyboard-aware contextual formatting, semantic block insertion, autosave, draft recovery and precise audio scrubbing. The surrounding collection chrome, Settings and reminder editor are the highest-value refinement targets. The single-value layout is appropriate only where a focused recording, playback or calibration task genuinely benefits from it. Neither Chance-style animation nor 3D previews should be imposed on document editing.

## Evidence and limits

Reviewed all six Notes HTML views, notes.js, notes.css, blocks.js, audio.js, reminder-editor.js and shared UI. Ran a dedicated isolated Chromium audit with synthetic notes/folder/reminder data: 23 named states × four viewport/theme configurations = 92 captures and measurement records. Configurations: 393×873 dark, 320×640 light, 873×393 monochrome and 1280×900 dark; included Italian Settings and simulated Android recording capability. No horizontal document overflow, browser runtime exceptions, external requests or visible native select elements. The audit measured visible layout rectangles, not all effective hit targets or every modal interaction; underlying document controls can appear in the metrics even while a modal is open. Representative phone screenshots reviewed. The seven-column calendar is 34.4 px per day at 320 px viewport and 44.8 px at 393 px; its day height is 44 px. The paragraph grip has document-line height, intentionally below 44 px for single lines, with a full-size accessory alternative.

Evidence: android/build/notes-visual-audit-r5/ (report.json and screenshots), android/build/notes-visual-audit-r5.mjs. No production data or physical handset interaction used.

Regression runs:
- test_notes_editing_browser.mjs: all five fixture assertions and actual touch-event text selection/format action passed on both attempts. Both processes exited nonzero afterward because Chromium was still writing its temporary profile during cleanup (ENOTEMPTY). Do not count as a clean suite exit.
- test_navigation_state_browser.mjs: passed, including Notes search/sort/80-row window/anchored scroll restoration.
- test_language_browser.mjs: Italian Notes primary navigation checks completed; suite stopped at /rss/ because its assertion selects only main>.app-nav>a, while RSS navigation is now implemented with buttons. The full language and backup workflow assertions were not reached. No claim that the full suite passed.
- Native microphone/notification delivery, full audio recording dialog, recovery under process death and all locale/data combinations were not exercised in this visual audit. Audio UI conclusions use source and the existing synthetic audio fixture.

## Collection views (sections 2–7)

| View | Assessment | Findings and refinement |
| --- | --- | --- |
| All notes, Pinned, Unfiled | Partial | Five main icons and three filters plus New/Sort align already. However title is below nav, nav has top/bottom borders (46 px), and a title/status row and margin interrupt consecutive command strips. Move title above nav, use 44 px borderless rows and separate status from count. Preserve filter badge semantics, new note and sort preferences. |
| Folders and tags | Partial | Meaningful names, flat rows and folder/tag icons. Folder counts are bare numbers; folder rename/delete is behind a persistent ellipsis. Use labeled counts and contextual hold with accessible alternative; preserve confirmation and move-to-Unfiled behavior. |
| Open folder/tag | Partial | Main Folders selection is correct; heading gives actual scope. Global filters hide correctly. New/Sort stretch into two half-width targets rather than retaining shared slots. Add appropriate parent navigation and local scope count; preserve inherited folder for creation. A scoped search is useful if implemented, not an obligatory new action. |
| Search | Partial | Dedicated search field and highlighted matches are appropriate. New/Sort use half-width slots. Keep search visible below compact controls; align meaningful command slots and show actual result total with unit. |
| Reminders | Partial | Existing state groups (Overdue, Upcoming, Completed/sent, Disabled), due times and explicit permission warnings are useful. New reminder and test notification share the bell glyph but have very different purposes. Keep creation visible, put diagnostic testing/permission management in an appropriate secondary area without concealing denied-permission warnings. Use contextual holds on reminder entries, with keyboard/accessible alternative. |

All five collection/settings templates place the h1 after #note-scope. Ordinary navigation/filter/New links are anchors without the shared purpose-help binding. Use explicit in-app navigation buttons and a reusable hold explanation for command-strip controls; preserve regular document links and contextual object holds. Current list total is written into #status as a bare number (or OFFLINE · number). Give count its own labeled region and real status separate. Keep filter totals and filtered list total distinct; do not add redundant counts merely to fill a slot. The sort chooser is already themed and preserves the current choice, but for three stable sorts direct icons are preferable where room permits. Reuse shared sorting glyphs and local selection; if space remains constrained, retain the chooser with visible current sort and purpose help. Do not duplicate New or filters to manufacture an exact RSS grid. Preserve existing pagination and anchored scroll restoration.

## Settings and input types (sections 9–10)

Settings currently shows Editor, browser Recording and Backup/restore groups. Native Android streamed recording deliberately hides duration/size limits; do not expose nonfunctional controls on the handset. The remaining small native settings set may fit one panel. Only introduce secondary section navigation if distinct content warrants it.

| Input | Existing | Recommended |
| --- | --- | --- |
| Text size | Four shared labeled segments, selected state; localStorage preference | This is already a reasonable small enum. Add meaningful live typography preview using actual small/normal/large/extra-large sizes. Keep immediate persistence, visibly report storage failure rather than swallowing it. A slider would invent unsupported intermediate sizes. |
| Recording duration (web fallback) | Raw integer seconds, 1–86400, default 600 | Bounded human-scale duration presets, readable min/hour units, exact Custom seconds. No wrapping. Preserve all supported values. |
| Recording size (web fallback) | Raw integer MiB, 1–8 | Direct small-count choices or bounded unit steps, with MiB and real current value. No arbitrary continuous slider or new unsupported range. |
| Backup/restore | Explicit labeled pairs, progress/result, confirmation | Preserve; scope includes Notes, Points and saved measurements. Keep essential scope text visible. Existing draft/recording protection must remain. Add purpose help where useful. |

Use the same compact heading/strip principles and save-feedback semantics as RSS Settings. Do not copy its five sections into Notes. Ordinary preferences save on change; a genuine data operation is not a switch. No data migration is needed for a visual change.

## Reminder scheduling (highest-priority input redesign)

The reminder editor already has a calendar with selected day and month arrows, persistent field labels, dependent recurrence fields, actual notification capability warnings, and one explicit Save transaction. These are sound foundations. Date, clock time, recurrence and notification lead are different concepts and should not share a generic number field.

| Input | Existing behavior | Recommended |
| --- | --- | --- |
| Due date | Full calendar always visible | Compact selected date, opens shared calendar when requested; optionally Today/Tomorrow shortcuts with exact dates. Keep calendar as appropriate dedicated input. |
| Clock time | Separate 24-hour and 60-minute option lists via shared managed chooser | One compact HH:MM control with dedicated clock picker or bounded hour/minute adjustment and exact time entry; no long list of 60 minutes as the primary experience. Preserve all minutes and local-time semantics. |
| Repeat | Six named options in chooser | Keep named choice (Once, Daily, Weekly, Selected weekdays, Monthly, Custom interval), selected state and conditional reveal. No animated or 3D gallery. |
| Selected weekdays | Seven small checkbox/label pairs | Seven individually selectable weekday targets with clear shape/underline/check state. At narrow widths wrap or provide a compact chooser rather than squeeze seven 44 px targets. At least one day required. |
| Custom repeat interval | Raw minutes 1–525600 | Bounded human-scale presets and exact custom minutes, with duration units. Preserve actual backend range; do not confuse this with calendar recurrence. |
| Ends | Never / date / occurrences chooser | Small direct segments if labels fit, otherwise named chooser. Reveal only relevant end date or count. |
| End date | Shared date chooser | Keep calendar; show actual selected date and validation relative to start. |
| Occurrences | Raw integer 1–100000 | Meaningful count presets or bounded steps and exact custom input. Avoid a 100000-position slider. |
| Notification lead | Named presets 0, 5, 10, 15, 30, 60, 1440 min; existing non-preset value retained | This is already a good preset chooser. Keep At scheduled time explicit; use stepped values only if helpful. Do not add a new custom lead range without backend support. |
| Enabled | Native checkbox in labeled row | Shared full-row switch with clear state and stable two-state help. |
| Title / description | Actual text fields | Keep; these are genuinely arbitrary text. Description may expand on request when empty. |

Use a compact schedule summary and progressive disclosure: basic title, date/time, repeat, notify, enabled; advanced end/weekday/interval controls only when applicable. Retain one explicit Save because the reminder is an atomic multi-field object. Add precise inline validation, keep the draft on error and protect consequential unsaved changes on dismissal. Do not auto-commit incomplete scheduling fields or request notifications merely while previewing choices. Continue to show permission and precise-alarm limitations. The existing editor clones the block before editing; preserve this cancellation property. The calendar's narrow target geometry needs a responsive solution rather than widening the entire page. No unnecessary animation.

The fixed Snooze 10 min action should remain fixed unless a separately approved backend extension supports alternate snooze intervals. Do not imply a visual chooser changes functionality that does not exist.

## Editor and contextual controls

Preserve the document-first layout, optional title, compact paragraph heights, slash commands, keyboard-aware accessory, selection and local recovery. Do not add a permanent five-icon navigation strip to the editor or inflate every text line to 44 px. The note text/title is the actual content, not a settings value.

- Header Back/Page actions/navigation and ordinary formatting commands need concise purpose explanations. Any extension must preserve native word selection, caret/range, keyboard behavior and existing block manipulation. Never apply generic hold handling to editable text or a drag handle.
- The formatting accessory already exposes correct editing/selection-specific commands and 44 px targets; Bold/Italic/Strike currently disable in plaintext fields but do not indicate whether the selected text has those marks. Add selected/mixed state tied to the actual range, not a false persistent toggle. A hold must not alter formatting or lose selection.
- Paragraph grip is intentionally line-height tall with a 44 px wide gutter; preserve compact lines. The full-size Block actions accessory provides a safe alternative. Consider a larger target for the active block only if it does not overlap adjacent grips or interfere with selection. Document this justified dense-editor exception rather than forcing each paragraph to toolbar height.
- Block background palette is already a meaningful static color gallery with accessible names and selected outline. Preserve it; check distinguishability in monochrome and avoid animation. Image size (Small/Medium/Full) can use three direct options or miniature actual layout previews. Block type chooser could show small semantic 2D examples of headings, list, quote, task, table; retain searchable slash commands. Avoid heavy previews where labels suffice.
- Folder assignment uses a shared labeled chooser; consider searchable choices when the folder list becomes large. Keep tags as real text/identifiers, optionally improve known-tag multi-selection without losing arbitrary input. Link note search should offer direct result selection with identity. Preserve actual saved folder/tag values.
- Page actions, templates/history, focus mode and document info are already progressively disclosed. Avoid adding redundant chrome. Consolidate only duplicated commands that do not harm discovery; preserve explicit restore/delete/template-replacement confirmations, recovery and autosave.

## Recording and playback

The audio seek slider is a correct continuous input: it follows actual playback time, displays elapsed/total and exposes accessible value text. Do not replace it with interval presets. Recording duration is a readout, not a selectable input while recording. A clear timer, actual recording state and concise controls are more important than decorative animation.

Use a focused single-value recording workspace only if it materially improves recording/preview and still supports transcript editing. No mandatory waveform or 3D effect; any waveform must reflect actual captured audio, not decorative random motion. Keep record, stop, save and cancel deliberate. Preserve explicit microphone permission, local capture, preview and unsaved-recording confirmation. Add stable Play/Pause, Stop, Record and Transcribe/Cancel explanations; retain live-transcription capability checks and status. A full-row live transcription switch is appropriate. Keep playback status and real transcription progress visible only when relevant. Retain the existing interruption/resource cleanup and recording recovery.

## Recommended implementation order

1. Shared collection chrome: title above nav, compact aligned strips, explicit counts/status, consistent sort and purpose help; folder/reminder contextual actions.
2. Reminder editor: compact date and time, duration/occurrence selectors, weekday multi-select, full-row Enabled, progressive disclosure and correct atomic save/cancel.
3. Settings: text-size preview, immediate persistence feedback, meaningful web recording limits, preserve Android capability filtering and data operation safety.
4. Editor and audio: selected/mixed formatting state, purpose help without losing selection, appropriate block/image options and accessible contextual actions. Preserve compact paragraphs and actual text/audio editing behavior.

After implementation, extend the real browser suites for 320 px portrait, ordinary handset, landscape, themes/languages, keyboard/selection, date/time and recurrence, custom values, cancel, storage failure, permission states and navigation context. Rerun existing editing, recovery, navigation, backup and audio regressions; update stale anchor-only test assumptions rather than weakening intended navigation checks. Build and install the validated signed update in place on the handset only after application changes are requested and validated.

## Refinement implemented and deployed — 2026-12-01

- Collection views: visible title above button-based navigation, contiguous 44 px command rows without decorative borders, scoped parent navigation, explicit scoped result and folder counts, separate status. Global All/Pinned/Unfiled keeps its existing five-slot filter/create/sort arrangement and direct chooser because all three filters are useful; scoped folder/tag and Search use direct sort icons, New and labeled count. Folder and enabled-reminder rows use contextual holds with keyboard alternatives. Notification testing is disclosed through a diagnostic action rather than sharing the New reminder icon.
- Settings: a single panel remains appropriate; actual typography preview follows supported text-size choices. Browser-only recording limits use bounded presets, exact custom values and immediate persistence feedback. Native streamed recording retains its existing hidden fallback limits. Backup/restore scope and safeguards retained.
- Reminder editor: compact date and dedicated 24-hour time selector (exact hour/minute entry and bounded arrows), shared calendar, named recurrence, multi-select weekdays, bounded repeat/occurrence presets with exact custom entry, conditional end fields, full-row Enabled, collapsed optional description and discard confirmation. Save remains an atomic reminder edit. Existing notification and scheduling semantics retained. At 320 px the calendar day targets are at least 44.56 × 44 CSS px.
- Editor: current/mixed formatting state, purpose help with range restoration, actual 2D semantic examples for visual block types and image widths. Existing keyboard accessory, paragraph spacing, slash commands, undo, drafts, autosave and contextual block grip retained. The grip remains intentionally line-height tall with a full-size accessory alternative.
- Audio: timer emphasis, full-row live transcription switch and stable recording/playback/transcription help; existing continuous seek, actual capture, recovery and lifecycle retained. No decorative animation or synthetic waveform.
- Shared opt-in UI helpers: purpose explanation, light dismissal, bounded selectors with validated custom entry, calendar responsive sizing. Existing RSS behavior retained; RSS folder/media suites passed.
- Validation: 96 isolated browser view/theme/viewport records, no horizontal overflow, unlabeled icons, runtime errors or external requests. Exact clock/interval validation, cancel/discard and saved reminder reopen exercised. Notes editing suite passed including real CDP touch selection and keyboard help preserving range; Notes live/audio/long recording fixtures passed; navigation state, English/Italian language and actual backup round trip passed. Python 114 passed, two optional skips; Android lint clean, signed APK verification and git diff --check passed. Corrected stale navigation assertions and Chromium temporary-profile cleanup in tests. No native physical microphone/notification/gesture test repeated. Evidence: android/build/notes-refined-final-visual/ and android/build/notes-visual-audit-r5.mjs.
- Installed standard signed android/build/mnml-notes-refined.apk in place on Pixel 8 at 16:15:02. Verified installed SHA-256 cebb59049a005d14ee498460301001b9954104e8d528be10ba743d0ec57277c3, appId 10311, versionCode 108, original install time retained and launch intent successful. No production data reset or publication.


## Writing-first editor follow-up — 2026-12-01

The manual-commit rule supersedes earlier editor autosave recommendations. The existing header circle is the Save action: hollow = clean, filled accent = pending changes, thicker outline = saving. Tap saves without closing the editor; Ctrl/Cmd+S is equivalent. Back keeps a recoverable local draft but does not commit it. The draft journal remains automatic and silent; a successful explicit commit removes the draft. Actual errors remain visible. Explicit audio recording storage and initial preparation of an unsaved note for native recording retain their required atomic database operations. History, pinning and other actions requiring a saved note ask for the circle to be used first.

New notes focus the optional title, request the Android keyboard, and move to body on Enter. The empty body offers a writing placeholder. Ordinary writing hides secondary navigation and theme controls. Editor position records active block, editable field, range offsets and scroll; recovery and saved-note reopening restore them.

The keyboard accessory contains the requested insertion, block-type, indentation, attachment, undo/redo and keyboard dismissal actions, plus a full-size contextual block-actions alternative to the narrow drag grip. Insertion presents six common choices with searchable additional types. Markdown shortcuts convert literal typing; ordinary word selection stays native. Text selection exposes formatting, inline links, block color and more actions; deletion of whole blocks is excluded from that toolbar. Select All spans the body, while the separate title field retains normal text-input selection. Batch mode supports duplication, move, type conversion and undoable deletion where the block types permit it. Permanent audio deletion stays separate and confirmed. URL paste offers plain text, inline link, bookmark card or supported media preview; rich-text paste can retain supported source formatting. Touch grip dragging uses slot feedback, edge scrolling and scoped Android haptics.

Android Quick note shortcut and text/plain sharing open the capture editor. Shared text goes into a durable recovery draft rather than an implicit saved note. Existing local-first navigation and database format are retained; optional run href and list indentation are validated on persistence.

Verification: browser editing/selection/audio/mobile/spacing tests, grouped history and recovery tests, actual-editor writing-flow tests (including touch reorder, picker cancel, inline links and caret restoration), Notes backend tests, broader Python and browser regression suites. Final Android lint: no issues. Signed APK installed in-place on Pixel 8, version 1.0-rc.8 (108), SHA-256 d697a2b79194478a2c5790b38bad2275038aba708ed30c652cca6d92d85d5f61. Installed hash matched. Quick note shortcut was registered; a warm capture intent reached a visible keyboard within about 0.6 seconds in an ADB poll, with an editable field focused in the subsequent UI hierarchy. This is a warm observation, not a cold-start benchmark. Native selection-menu interception and haptic sensation were not manually exercised on the handset; document selection and touch reordering were verified in browser tests. Native share text handoff is implemented, but not tested against a user's saved data.


## Unified block picker and explicit-save-only notes — 2026-12-01

The user explicitly rejected note recovery and recovery text in the collection. This supersedes the earlier silent note-draft recovery rule. Notes opens only committed content (including the existing offline cache of committed notes); editing does not create recovery drafts, autosave, or automatically reopen a draft. The old RECOVER section is removed from Notes and Search; old draft parameters are ignored. Legacy stored drafts are retained without being shown or restored, and do not block an explicitly confirmed backup restoration. Unsaved navigation has a discard confirmation; a renderer crash returns to the Notes collection. The save circle represents state and actual failures, without inline editor status text. Save failures remain actionable in a dialog; a revision conflict permits an explicit Save as copy. Separate streamed-audio safety and recording-spool behavior are retained.

The + button, slash search, grip insertion and type conversion use the same anchored six-preview picker, with searchable additional types, direct Color access, and image source choices. Add Color creates a colored paragraph; slash Color and the contextual Color command affect the current block. Cancellation does not insert a block.

Validation: editor, text-selection, audio, mobile picker, spacing, history, optimization, actual renderer-crash, navigation, language and backup browser tests passed (the combined editor run timed out during Chromium audio; the individual audio/mobile/spacing runs passed). The crash regression checks no new note drafts, no recovery section, ignoring and retaining legacy drafts, and cancel/discard preserving the last explicit save. Notes Python tests: 21 passed. Android lint clean. Signed APK android/build/mnml-notes-unified-picker.apk installed in place on Pixel 8 at 17:51:07, SHA-256 558e6fb0dfad40ee4b475969b747ea1808daa1b0f936e4a2d8053554aac85405; installed hash matched, original install identity retained. Physical gestures and microphone delivery were not retested.


## Nested columns — 2026-12-01

Column groups support ordered text, image and table items, one nesting level. Existing rich-run arrays are accepted unchanged; a column becomes a block array when inserting nested items. An active column's accessory + uses the same picker restricted to Text, Image and Table; document footer + inserts at document level. /image and /table are supported inside column text. File and URL import, table row/column growth, nested image size and item removal are scoped to the selected column item. Ungroup preserves types, formatting, table data, and image references; empty-column removal never removes media or tables. The canvas remains grip-free.

Review addressed nested attachment reference traversal in save, compact save, duplication, conflict-copy, history/search and backup restore; one-level schema validation; stable insertion target captured before asynchronous file/clipboard reads; exact image-byte and count limits checked again at admission; canceled picker focus restoration; bounded item count and undo guards. The backend rejects unsupported nested types and further nested column groups. Legacy text-only column data remains readable; new nested-content notes must not be edited using an older APK unaware of this format.

Validation: 23 Notes backend tests including nested image/table attachment integrity, duplicate remapping, missing-attachment rejection, revision and backup round trips. Actual editor tests verified file chooser handoff with synthetic PNG, image/table save and reopen, table expansion, undo and lossless ungroup. Selection tests verified mixed-column document copy, rich formatting and nested table find/replace. Existing editor, audio, mobile, spacing, recovery, history and language suites passed. Full Python suite: 118 tests, 116 passed, 2 optional skips. Physical picker/keyboard/haptic interactions were not retested.
