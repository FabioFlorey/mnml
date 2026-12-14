# View settings and binary decisions audit

**Baseline:** v1.0.1, commit `09ba515156f642e31d612169e83c108d4106397b`.
**Date:** 2026-12-07.

Scope: all 27 rendered source view documents, including Android NFC and
paired-laptop HTML; inspection of the named internal navigation views,
existing settings entry points, shared and app-local CSS, and selected
dynamic Boolean handlers. This is a source/markup audit, not a physical
device acceptance test or an exhaustive enumeration of every runtime
generated instrument, dialog, or menu state. No application behavior has
been changed during this audit.

## Requirements

R1: binary decisions use toggles. R2: each functional view has its own
settings. R3: all settings use the same base construction. See
[COMPONENTS.md](COMPONENTS.md#mandatory-cross-view-rules--2026-12-07).

## Findings by application and view

| App / functional views | R1: Boolean state | R2: settings access/scope | R3: construction |
| --- | --- | --- | --- |
| Apps launcher | Theme quick action needs scope decision; appearance mode has more than two alternatives | Global settings available; launcher-specific scope not established | Global settings own custom layout |
| Global settings: Themes, Language, Wallpaper | Wallpaper uses dynamic checkbox membership; Select/Clear all is a bulk action | Global settings exists; these are settings subsections, not independent app views | Custom navigation, theme gallery and row construction |
| Planner: Notes, Folders, Search, Reminders, Calendar, Tasks, Projects | Pin/secret actions, focus and match-case are Boolean alternatives to audit; reminder enabled/live transcription already shared switches | Common Planner settings accessible, including editor navigation; no separate scope for each view | Shared settings-row/group CSS mixed with Planner-specific rules |
| Planner editor | Focus, pin, secret and match-case do not consistently use shared switch; checklist completion is a separate semantic question | Settings reachable through navigation; not editor-scoped entry | Same Planner settings page, custom editor controls |
| Paired laptop: pairing, notes, reminders, calendar, tasks, projects | Shared dynamic Planner controls where present | No settings entry found; ephemeral session constraints must be respected | Shared base view, no common settings shell |
| RSS: Categories, Manage, Folder, Search, Bookmarks, History, Article | Six settings switches compliant; unread-only is a persistent Boolean pressed button; sort options are exclusive choices | All share RSS settings; no current-view-specific scope | RSS-specific settings nav, number rows, groups and toggle row geometry |
| Media: Images, Videos, Audio, Links | Waveform compliant; pan and video fit use pressed buttons; favorite is binary membership/action to discuss | Media Settings tab exists, shared among views | Custom settings nav, row grid, selector and group styling |
| Codes: Scan, Generate, Cards, full-screen card | Code-only is a pressed button; card sort is an exclusive choice | QR options dialog exists only for generator; no settings for Scan/Cards | QR options uses shared row CSS but custom dialog |
| Device: Overview, Battery, Memory, Storage, CPU, Connection, System | Ping start/pause is a foreground acquisition action; no static binary switches | No dedicated settings entry found | No settings surface |
| Tools: instrument catalog, Sensors, instrument modes | Raw capture toggle compliant; close path/precision use pressed buttons; Morse medium/direction are exclusive choices | Instrument-specific controls/calibration exist, but no common view settings entry | Custom inline controls and dialogs, no shared settings shell |
| Points: library, guidance | Precision is a dynamic pressed button | No settings entry found | No settings surface |
| NFC: Read, Write, Emulate, Library | Four binary inputs use shared switch; destructive write choices must keep explicit safety checks | Inline scan/write preferences, no dedicated view settings | Inline switches, no settings shell |
| Games: catalog | No static binary decision | No settings entry found | No settings surface |
| Chance: Coin, Dice, 8 Ball, Bottle | Mode, count and shape are exclusive choices | No dedicated settings entry; mode/shape selection dialogs are not settings by themselves | No common settings shell |
| Tetris / Projections | Ghost piece, Grid and 3D tilt are shared switches | Game settings dialog exists | Shared rows and switches inside game-specific dialog |

## Concrete violations and evidence

- The structural component test verifies 15 static checkbox inputs use
  `role="switch"` and a matching shared track. It does not enforce that
  every logical Boolean uses the component.
- [RSS unread](../apps/rss/rss.js): the handler calls
  `setUnread(!unread)` and the preference is persisted as `rss-unread`.
- [Planner](../apps/planner/notes.js) toggles focus and pinned state;
  [Planner controls](../apps/planner/planner-controls.js) returns Pin/Unpin
  and Secret/Unsecret actions; [note find](../apps/planner/blocks.js)
  constructs a raw match-case checkbox.
- [Media pan](../apps/media/media.js), [Codes fullscreen](../apps/codes/engine.js),
  [Tools distance](../apps/tools/distance-view.js) and
  [Points precision](../apps/points/points.js) use bespoke Boolean controls.
  [Media settings](../apps/media/index.html) also uses a two-option
  fill/fit selector. Its mapping to toggle versus exclusive selector should
  follow the owner's decision, not an arbitrary change.
- [RSS CSS](../apps/rss/rss.css) defines a five-column settings navigation
  and 48 px toggle rows; [Media CSS](../apps/media/media.css) defines a
  three-column settings navigation and 64 px settings rows;
  [Global settings CSS](../apps/settings/settings.css) defines another
  navigation construction; [Planner CSS](../apps/planner/notes.css) defines
  its own group/row overrides. The common page layout does not eliminate
  these differences.

## Proposed implementation order

1. Confirm scope: all functional subviews, not every transient overlay;
   decide whether read-only views and the settings view itself are exempt.
2. Establish `shared/templates/settings.html` as the canonical
   construction, with reusable settings navigation, group, row and typed
   control macros and a corresponding dynamic API when needed.
3. Migrate existing Global, RSS, Planner, Media, Tetris and QR settings
   surfaces without changing their storage contracts or duplicating state.
4. Add a uniform settings entry scoped to the current functional view.
   Provide only actual configurable choices; shared preferences should
   have one storage owner. Preserve offline, lifecycle and privacy rules.
5. Inventory dynamic Boolean choices and migrate to the canonical switch
   after distinguishing independent state from action, checklist membership,
   exclusive modes and confirmation.
6. Extend regression tests to enforce view-to-settings registration,
   settings shell provenance, all Boolean component usage, one state
   owner, theme/viewport geometry, keyboard behavior and return navigation.

## Implementation pass — full-screen Settings

The owner selected full-screen Settings. The shared template and controller
now supply the common construction and contextual return navigation.
Global, RSS, Planner, Media, Tetris and QR settings use the shared
construction; additional entry points expose contextual settings without
destroying an editor draft or copying preference storage. A view without
genuine preferences has an explicit empty state.

The RSS unread filter uses the collection toolbar's first icon slot.
Notes focus and match-case, code-only, Media pan and video fit,
Tools precision and path closure, and Points precision use canonical switches.
NFC read and Chance dice settings reuse the existing controls.

**Remaining compliance work:** record Pin/Secret commands and other
unmigrated binary decisions; complete the scope of specialized instrument,
sensor-inspector and paired-laptop subviews; review residual app-specific
settings row/group styling. Empty settings are not evidence of meaningful
view-specific configuration. The earlier audit findings above describe the
baseline, not a claim that every issue remains unchanged.

The browser regression checks common full-viewport geometry at 320 and
393 px, return navigation, rejection of external return targets, and
preservation of the actual editor draft and control nodes.

### Note editor implementation follow-up — 2026-12-07

The editor now uses the shared full-screen Settings component with
Focus, Pin and Hidden from laptop switches, existing Folder and Tags
inputs, and calendar-date action. Pin and laptop visibility use the
existing saved-note operations, while Folder/Tags remain draft metadata
until explicit Save. The paired editor has local Focus settings without
phone-only authority. The earlier baseline observations above are
historical; collection-level Pin/Secret commands remain separate
compliance work.
