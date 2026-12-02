# RSS VISUAL REVIEW

**Date:** 2026-12-01
**Standard:** [VISUAL RULES.md](VISUAL%20RULES.md), revision 3.
**Scope:** Review only; no application changes.

## Conclusion

The Categories/open-folder reference layout is sound. Its navigation, actions, sorting, scoped search and counts are already implemented consistently within folders. Other RSS routes need a small, targeted convergence pass, not a wholesale redesign. RSS is primarily a collection/document interface. The full-height single-value layout, mode carousel and 3D option gallery are not mandatory for ordinary article lists, reading or settings.

## Evidence

- Source review of all eight HTML templates, rss.js, rss.css, shared UI and base styles.
- Isolated Chromium audit: 19 named states/attempted states × four viewport/theme configurations = 76 captures and metric records. 393×873 dark, 320×640 light, 873×393 monochrome and 1280×900 dark. Zero horizontal overflow, zero enabled visible icon targets below the audit threshold (43 CSS px, allowing measurement tolerance), zero observed native visible selects, zero runtime exceptions, zero external requests.
- Reviewed contact sheets of Folder, Bookmarks, Article, Search, Settings and rule editor. The audit's attempted keyboard article-context capture did not retain the menu through resizing; the separate physical touch-event regression explicitly verified opening and dismissing the menu.
- Current RSS folder and media browser regression suites both passed. Tests exercise icon holds, disabled-action help, backdrop dismissal, ordering, scoped search, unread filtering, pagination, reading context, Italian titles, local media decoding and mocked native stream routing.
- Evidence directory: android/build/rss-visual-audit-20261201/ (report.json and screenshots). Audit script: android/build/rss-visual-audit-20261201.mjs. Regression tests: tests/test_rss_folders_browser.mjs and tests/test_rss_media_browser.mjs.
- All fixtures synthetic; no production subscription database, external publisher requests or native handset gestures used in this review. Not exhaustive of every dialog, data scale, language/theme combination or Android-specific share/playback state.

## View matrix

| View | Assessment | Notes |
| --- | --- | --- |
| Categories | Mostly conforms | Two aligned 44 px strips, no borders/gaps, correct title and top-icon help. Empty status collapses; nonempty status still sits between strips. Folder-row counters are bare numbers; their filter-dependent meaning is not explicit. |
| Open folder | Mostly conforms | Three 44 px strips (132 px), five aligned columns, zero inter-row gaps/borders. Sort, scoped search, count and holds pass. Parent Back icon lacks help. Header folder menu is constructed with a hidden trigger; subsequent source inspection confirmed an existing contextual hold binding on the folder heading. Preserve that binding. |
| Subfolder | Mostly conforms | Correct nested title, scoped data and stable fifth-column Add feed when New folder is hidden. Same Back/help issue. |
| Empty folder | Conforms in primary layout | Labeled 0 articles and contextual empty state. Disabled refresh/mark-read explanation works. |
| Search | Partial | Title, nav, count and sort help correct. Four-column sort row has different centers than five-column navigation. Dedicated search input is useful and should remain visible; it is not an unnecessarily exposed scoped search field. |
| Bookmarks | Partial | Four-column sort row has different centers than navigation. Bookmark count and sort help correct. A scoped search is a potential useful fourth-slot control, not a mandatory new feature. |
| History | Conforms in primary layout | Five columns, Recently opened plus three sorting options and labeled count. Contextual article holds rather than help are appropriate. |
| Settings | Partial | Common header/nav, flat grouped settings, shared Compact/Expanded segments and rule option dialogs are appropriate. Add rule and other secondary actions lack purpose help; backup controls use 3-column grid for 2 controls while OPML uses 2. |
| Article | Partial | Scrollable document is correct (not a single-value workspace). Article heading plus content h1, text translation links followed by a separate flex action group, no purpose holds on dynamic article controls, always Categories selected even for article opened from other collection. |
| Legacy manage | Conforms by redirect | Redirects to Categories; not an independent layout. |

## Recommended changes in order

1. **Shared help coverage and context.** Extend the existing shared purpose-help binding to secondary ordinary icon commands, including folder Back, article bookmark/read/extract/share/copy/save-to-Notes/neighbor controls, Settings Add rule and relevant media/notification commands. Use stable two-state explanations (bookmark/remove bookmark, read/unread, play/pause). Preserve contextual holds on folder, feed and article objects and normal document/external links; do not attach conflicting help to these. Verify native link preview behavior on the handset for internal icon navigation not implemented as buttons. Use existing light-dismiss semantics for help. Keep accessible names current after rerender and scope disabled help to nonactivating targets.

2. **Collection toolbar consistency.** Keep count in column five in Search and Bookmarks; align sort controls to the shared five-column grid. Do not invent a dummy action. A useful scoped bookmark search could occupy column four if approved; otherwise leave a deliberate empty slot. The dedicated global Search field should remain visible. Place root Categories status below both icon rows, as in opened folders. Consider labeling folder/subscription counts with the correct item/unit or otherwise making unread versus total explicit; avoid cluttering every list row with unnecessary extra text. Restore access to folder-specific actions from the opened-folder identity without adding a redundant permanent icon if a contextual hold is sufficient.

3. **Article reading view.** Preserve document scrolling, actual article title, source and date. Treat Article as section identity and title as document content (avoid competing primary h1s), or use one actual article heading in the title position. Use a single compact command arrangement before large inline media where practical; do not add a full-height single-value stage to article text. Keep intentional external links/language labels meaningful. Derive selected navigation context from validated readingContext.origin instead of always selecting Categories. Add useful article action explanations and preserve Back/previous/next behavior.

4. **Settings and secondary dialogs.** Keep real text for setting names, units, risky backup/restore operations and nonvisual option choices. Do not replace every setting with icons. Keep compact segmented choices for small enums, use a plain labeled option chooser for scope/target/filter action, and only use preview galleries when appearance actually determines the choice. Align backup and OPML action groups (two functional options each). Reduce nonessential separators/spacing on segments only; retain functional settings group separation. Ensure rule and subscription actions have appropriate purpose help or contextual labels. Existing shared managed-select conversion means there is no visible native dropdown in the tested settings/add-feed states; do not mistake hidden backing selects for visual failures.

## Verification required after implementation

Extend browser assertions to all list routes (row centers, heights, borders and count slot), actual article entry from Search/Bookmarks/History, dynamic control hold/release and outside dismissal, visible progress placement and English/Italian secondary labels. Keep RSS media and existing folder tests passing. Review phone portrait, narrow portrait, landscape and supported themes, then build, install in place and verify the signed update on the handset. This audit alone did not change the application and does not require installing an APK.

## Refinement implemented — 2026-12-01

All RSS view templates were refined without changing the app's collection/document layout.

- Root Categories and legacy manage: status below both command strips; labeled folder counters indicate unread versus article totals. Subscription rows label article counts.
- Open folders, nested and empty folders: existing five-column strips preserved. Parent navigation is a real button with purpose help; existing folder-title contextual hold retained, now explicitly described for accessibility.
- Search and Bookmarks: sorting aligns with the five-column navigation grid, count in column five, fourth slot deliberately vacant. Dedicated Search input stays visible below both strips. No new bookmark-search feature introduced.
- History: existing four sort choices and count retained; pagination controls now have purpose help.
- Article: section h1 and article h2, source/date, one compact action strip before translation links and inline media. Stable bookmark/read toggle explanations and share/copy/Notes/extraction/navigation/media help. Previous/next are buttons. Active navigation follows validated originating collection. Normal document links and article/folder/feed contextual holds preserved. Article remains scrollable.
- Settings and dialogs: two equally sized backup controls aligned with OPML actions; reduced rule-scope/segment separators. Purpose help for rule creation/deletion/save, backup/import/export/restore, notifications and feed saving/addition. Meaningful labels for settings and backup actions retained. English/Italian help translations.
- Shared RSS explanation dialog supports nested editors, X, Back and outside tap, with click suppression and bounded active gesture tracking. Dynamic controls use the same help binding. No Chance or wireframe changes.

### Verification

- RSS folder and media browser suites passed with added assertions for secondary help, nested dialog dismissal, article origin selection, media help without activation, count/status layout, and aligned columns.
- Repeated 76-configuration visual audit: no overflow, undersized enabled icon targets, unlabeled icon controls, visible native selects, runtime exceptions or external requests. Evidence: android/build/rss-visual-refined-20261201/.
- Full Python suite: 114 passed, two optional skips. Initial two runs hit a /proc stat read race in the native-worker test after the worker had exited; corrected the test-only check to accept ProcessLookupError as well as FileNotFoundError when a process is reaped. Lock-release and live/zombie assertions remain; runtime code unchanged.
- Standard Android lint: no issues found; build and APK signature verification passed; git diff --check passed.
- Signed standard APK: android/build/mnml-rss-refined.apk (package local.pea.preview, versionCode 108, 1.0-rc.8).
- APK SHA-256: 390952ec10f88ee45d4e807b83e2660c665572811ae8267a8a3bcdaa2c20e6df.
- Handset installation requested but blocked by execution safety check. Read-only checksum verification confirms previous installed APK fcb6a835a5f5cf28b6ef018bf50d7cdbe6757e863cf3bb954185edc26a440c50; no updated installation or handset gesture validation claimed. No user database accessed, no publication.

## Handset deployment follow-up

- Installation retried on explicit user request and succeeded on Pixel 8 at 15:20:15 on 2026-12-01. In-place update of local.pea.preview, unchanged versionCode 108 and original install time.
- Installed APK SHA-256 matches signed candidate: 390952ec10f88ee45d4e807b83e2660c665572811ae8267a8a3bcdaa2c20e6df. MainActivity already foreground; launch intent delivered successfully. No data clear, no publication. Physical gesture review remains untested.

## Settings control-panel refinement — 2026-12-01

- Five aligned section icons (Refresh, Reading, Storage, Filters, Data), one visible panel, section title and stable transient save feedback. The existing top-level RSS navigation remains unchanged.
- Refresh and Storage use previous/next preset buttons and centered value/unit, direct preset chooser and custom integer entry. Presets do not wrap; exact existing custom values remain available. No preference schema or allowed range changed. Android background timing notice is shown when relevant.
- Reading uses local schematic Compact/Expanded article previews based on actual list geometry and full-row toggle switches. Hold explains the purpose of selectors and switches. Ordinary preference writes are serialized with optimistic per-key state and error feedback; navigation waits for admitted saves. Reducing retention or enabling/shortening the unbookmarked-age limit requires confirmation because subsequent refresh may prune older unbookmarked articles. Backup/restore waits for pending preference writes.
- Filters retains scope selection and the existing multi-field rule editor. Count labeled; rule tap edits and hold opens edit/delete actions. Delete retains confirmation. Direct folder/feed rule shortcuts open Filters. Data retains labeled backup/restore and OPML actions.
- Verification: RSS folder and media browser suites passed, including new section, presets/custom, preview, switch, retention confirmation, keyword rule create/edit/hold/delete and persistence tests. Optional regex-specific browser suite could not complete because host Python lacks the regex package; Android build still includes the existing pinned dependency. Python 114 passed, two optional skips; Android lint clean; signed standard APK verified. Settings visual audit: 56 view/theme/viewport configurations across English and Italian, no overflow, undersized enabled icon controls, unlabeled icons, runtime errors or external requests. Representative dark phone screenshots reviewed. Evidence: android/build/rss-settings-visual/ and android/build/rss-settings-audit.mjs.
- Installed signed android/build/mnml-rss-settings-panel.apk in place on Pixel 8 at 15:35:35. Verified installed SHA-256 12b50de53eec79496bdee724c37aadd5668f92a121d8a04f82248dd0ec2843b7, unchanged original install time, versionCode 108 and successful activity intent. Physical gesture review not repeated; no database reset or publication.
