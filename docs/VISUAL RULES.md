# VISUAL RULES

**Status:** Design specification — revision 5

**Canonical references:**
- RSS → Categories → open folder: compact collection navigation and command strips.
- RSS → Settings: sectioned control panel, appropriate preference controls, immediate persistence and contextual configuration.
- Games → Chance: single-result layout, selectable modes, option galleries, and direct manipulation.

**Independent rendering standard:** [3D WIREFRAME.md](3D%20WIREFRAME.md), derived from Compass, applies to 3D drawings wherever they occur. It is not a third screen-layout pattern.

**Scope:** All mnml application screens, navigation menus, collection views, contextual toolbars and icon controls. Spatial instrument rendering additionally follows [3D WIREFRAME.md](3D%20WIREFRAME.md).

The two fundamental content layouts are collection views and single-value/result views. Settings is a control-panel application of these patterns, not a separate rendering style. Mode selectors and option galleries are reusable components, independent of either layout. A 3D wireframe is an independent rendering choice, usable in either layout and in option previews. Neither animation nor 3D geometry is a prerequisite for the single-value layout. These rules generalize existing patterns for future work; they are not a request to change the reference implementations.

## 1. Visual philosophy

- Content is the priority. Navigation and commands must use the minimum necessary screen space without sacrificing touch accessibility.
- Use one consistent visual language: flat surfaces, familiar icons, restrained typography and existing theme colors.
- Remove redundant information rather than reducing everything to tiny type.
- Do not add a visible label, divider, container or spacer merely to fill space.
- Keep useful semantic content visible: view titles, folder names, measurement units, counts and genuine warnings.

## 2. Choose the appropriate pattern

Decide by the primary activity on the screen, not the application name. One application may contain different screen types.

| Screen or task | General pattern | Reference and rationale |
| --- | --- | --- |
| Browsing a collection of records, folders, articles or files | Collection layout | Categories: compact command rows above scrollable content. |
| Showing one dominant value, reading, answer, direction or outcome | Single-value layout | Chance: use available space for the primary display and place its result at the bottom. Applies to static, live, 2D and 3D displays alike. |
| Choosing between alternative modes or options within one task | Selectable-mode component | Chance: previous/next arrows, current name and position, direct chooser. |
| Choosing among visually distinct objects, shapes, modes or options | Visual option gallery | Chance: recognizable previews with names and selected state; 3D wireframes preferred when the underlying object is spatial. |
| Choosing simple small sets of options, such as order or quantity | Compact controls | Icons or labeled segments; previews are not always useful. |
| A collection with an active single-result view or editor | Combined layout | Compact collection controls and a focused workspace; avoid duplicate controls and conflicting gestures. |
| Configuring preferences, automation, appearance or stored data | Settings control panel | Use section navigation for distinct groups; compose switches, selectors, visual options, lists and explicit actions according to the preference. See section 9. |

Choose the content layout first. A single-value view has one principal outcome even when secondary measurements, multiple physical objects or contributing values are present. For example, a total from several dice is still a single result. A continuously updated measurement, a textual answer, a static output and a direction all qualify. Do not equate single-value with a game, an animated scene or a 3D object.

Then decide independently whether there are meaningful selectable modes or options. Use the mode carousel for related alternatives in the same workspace, whether the choices are numeric, named, visual or spatial. Use the same selector in a collection when it helps choose a collection mode or option. A single-result view with only one mode does not need previous/next arrows, a mode count or a gallery.

For direct selection, prefer a meaningful preview when appearance distinguishes options. If the options are spatial objects, use a small 3D wireframe preview following the separate wireframe standard. For planar choices use a faithful 2D preview; for nonvisual options use meaningful names or values. Do not invent 3D geometry merely to make options look graphical.

**Combination rule:** collection layout, single-value layout, mode selector, option gallery, and 3D rendering are composable, not mutually exclusive. Examples: a list with a format picker; a single live measurement with selectable modes; a single-result view with compact icon actions and a 2D display; an option gallery containing actual wireframes. Keep each component's distinct purpose and avoid duplicated titles or selectors.

Section navigation changes destinations with distinct content and purposes. A mode selector changes an alternative within the same task. Choose the simplest useful control for the actual choices; do not force permanent menus, galleries, animations or wireframes onto unrelated screens.

### Collection screen hierarchy

For collections and document views, the normal order from top to bottom is:

1. Existing app header: app identity, global navigation and theme control.
2. Current view title, with an optional Back icon for a nested view.
3. Main navigation icons.
4. Contextual action icons, only when needed.
5. List sorting, filtering, scoped search and count, only when needed.
6. Content.

Where main section navigation icons exist, the current view title MUST appear above them, consistently across sibling views. In short landscape, NFC and opened RSS folders place the title to the left of navigation. RSS pairs the two remaining five-column strips side by side at widths of at least 600 CSS px. In the article reader, the headline is the view title. Keep Back, Bookmark and read state in the header and disclose other actions, translation and section navigation together. A secondary control-panel section title may follow a second aligned icon strip, naming the selected subsection; it is not a duplicate view title. RSS shows Categories, Search, Bookmarks, History and Settings in this position. An opened category shows its actual folder name, including its parent path where needed. Do not retain a redundant generic title below the icons.

Keep one primary visible identity for the current view. Do not substitute an icon, a hidden heading, a browser page title or a breadcrumb alone for the visible title. The collection title row normally needs only 44 CSS px of minimum height. A long user-defined folder name may wrap rather than be truncated or cause horizontal overflow.

### Single-value screen hierarchy

1. Existing app header.
2. Current title, or compact current-mode selector if selectable alternatives exist.
3. Primary display occupying the remaining useful viewport: a value visualization, 2D graphic, 3D wireframe, static preview or interactive scene.
4. Only the necessary contextual controls and principal value/result, anchored at the bottom.

The mode name can serve as the visible view identity. If the primary output is itself the value, avoid duplicating it merely to populate a footer; a graphical-only result can occupy the full stage. Keep supporting readings or explanations subordinate or available on demand. See section 8.

## 3. Reference layout: opened RSS folder

The labels in this diagram explain the slots. They are not visible captions to reproduce underneath the icons.

| Column 1 | Column 2 | Column 3 | Column 4 | Column 5 |
| --- | --- | --- | --- | --- |
| Categories | Search | Bookmarks | History | Settings |
| All posts / Unread only | Refresh | Mark all read | New folder | Add feed |
| Newest | Oldest | Source | Search in folder | Count + unit |

The first row navigates between views. The second row acts on the current collection. The third row changes the presentation of the current list and displays its result count.

In Categories at the root, omit the list toolbar because the content is a folder list. In History retain the meaningful Recently opened sort option. Other applications may use fewer rows or columns when the available functions differ. Do not create dummy controls to reproduce the RSS layout.

## 4. Density, alignment and separators

| Property | Reference / requirement |
| --- | --- |
| Minimum icon touch target | 44 × 44 CSS px |
| Ordinary icon size | 17 × 17 CSS px (shared --app-icon) |
| Standard folder toolbar row | 44 CSS px |
| Three complete toolbar rows | Approximately 132 CSS px in total |
| Inter-row vertical gap | 0 |
| Full-width bottom separators on menu/submenu rows | One neutral 1 CSS px rule per visible row |
| Selected ordinary control | No frame or underline; active glyph accent or foreground text weight |
| Column distribution | Equal-width columns |
| Row padding and margin | No extra vertical padding or margins between command-strip rows |
| Count position | Last column of the relevant list toolbar |

Use aligned columns across consecutive rows. If a conditional control disappears, preserve the remaining controls in their familiar positions where possible. In RSS, when New folder is unavailable in a subfolder, Add feed remains in column five.

Menu and submenu rows MUST retain one thin neutral bottom separator using the existing site-border token. Draw the rule on the row container (an inset 1 CSS px line preserves the 44 px target and existing alignment). Do not add a second rule, an HTML hr element, a top border, extra vertical gap or a selected-item underline. Contextual menu entries use the same thin neutral separation between adjacent visible commands.

The icon target determines the row height; do not make the glyph itself 44 px. Do not shrink targets below accessibility requirements to achieve density. If the screen cannot accommodate the chosen number of controls at the minimum target size, use an appropriate overflow or responsive arrangement rather than overcrowding.

Keep a small intentional separation from actual content when needed. The reference empty-list message uses 0.25rem top margin and 0.5rem bottom margin. Content rows, input fields, charts and technical diagrams may still use necessary separators or outlines. This rule preserves functional menu-row separators while removing duplicate ornamental borders. Preview galleries may have small gaps and meaningful tile outlines, while a scene may use a small functional gap between picker, stage and footer. The 44 px row height and zero inter-row gap are rules for stacked command strips, not for preview cards, result panels or every component.

**Open Note editor:** follow R6 in [COMPONENTS.md](COMPONENTS.md).
The shared upper editor header has Back, Save, Page actions and Settings.
The writing toolbar has five equal targets and a sixth for on-device
dictation on Android. Keep each at least 44 px wide and tall. Selected body text uses two five-column rows of ten formatting
and conversion commands; no lateral scrolling. Android selection handles
remain native, but the floating system command menu is suppressed for
the supported note-body selection. Keep the neutral bottom
separator on the header and the neutral boundary on the keyboard-side
accessory. Contextual menus own other commands; never squeeze a settings
switch into an icon grid or require lateral scrolling to dismiss the
keyboard. The document is the primary surface, not a third control strip.

## 5. Icons and selection

- Primary navigation and common actions MUST use the shared icon system, not boxed text buttons, redundant captions or decorative cards. The Chance visual picker is a deliberate exception: a preview tile contains meaningful visual information needed to identify an option.
- Use one familiar glyph for a given purpose throughout mnml. Opposite actions should have related but distinguishable glyphs, such as ascending and descending list order.
- Use the existing theme foreground, muted, accent and background tokens. Unselected commands are muted; selected or active controls use the accent.
- Navigation uses aria-current="page". Mutually exclusive sort choices and toggle buttons use aria-pressed. Native checkboxes and switches expose their checked state through their own semantics instead. Expanding controls use aria-expanded and aria-controls.
- Indicate persistent selection with the active glyph or foreground text weight and contrast. Do not use accent borders or underlines on ordinary controls. Functional visual previews may retain meaningful selected outlines. Keep a visible neutral keyboard focus indicator. Hover and focus must not masquerade as persistent selection.
- Disabled actions remain visually distinguishable and cannot perform the command. Their explanation should remain available.
- Do not show permanent tooltips, information dots, strings such as LIGHT or REFRESH beside familiar glyphs, or a duplicate row of icon captions.
- Preserve meaningful focus indication and translated accessible names. Use shape, weight and contrast as well as color, including in monochrome.

Icon-only is not an absolute prohibition on text. Names, titles, user input, counts, units, unfamiliar technical choices and consequential confirmation text still require clear language. Do not replace meaningful content with ambiguous symbols.

**Live measurement displays:** Device has no historical archive or connection-event log. RAM, CPU and latency traces use bounded in-memory samples from the active measurement view only; leaving, pausing latency or backgrounding discards them. Do not provide a History destination or a Clear History command for these live charts. This current requirement supersedes older dated Device review evidence below. Tools also has no saved-measurement destination, Save Result command or trace-inclusion checkbox. Preserve intentional Points and explicit file exports. Completed finite captures may remain only as the current foreground result; release recordings, workers and result DOM on exit/background. Keep temporary functional state only for the task that needs it.

## 6. Tap and hold interaction

A hold is a deliberate secondary interaction. Its meaning depends on the target, not on a universal rule that every hold must show help.

| Target | Primary interaction | Secondary hold |
| --- | --- | --- |
| Ordinary icon in a command strip | Tap to navigate or execute | Purpose explanation (RSS, 500 ms) |
| Measured reading | Inspect as applicable | Explain the reading (Sensors) |
| Setting value or toggle | Select or change the preference | Explain the purpose, effect and available states |
| Configurable list entry | Open editor | Contextual edit, move or delete options, as applicable |
| Collection item | Open the item | Contextual item actions |
| Individual editable object | Its documented direct interaction | Object-specific configuration (Chance die, 480 ms) |
| Interactive scene background | Mode-specific tap, swipe or shake | No generic explanation unless explicitly defined |

Ordinary icon-only command-strip controls should have a purpose explanation following Sensors and RSS. A standard 500 ms help hold opens the explanation without executing the command or changing state. On an editable object, a hold may instead open its configuration, requiring a subsequent explicit choice. Where an icon has meaningful secondary commands, its hold may open a contextual menu at the actual touch position instead of a separate explanation dialog. Preserve the ordinary tap action, use the existing gesture cancellation and keyboard alternative, and keep contextual menu placement within the visual viewport. Do not attach both help and configuration to the same hold, and do not immediately commit a destructive change on a hold. Make the secondary affordance discoverable through accessible labels and appropriate keyboard interaction.

- For ordinary help, cancel the pending hold if the pointer moves more than 10 CSS px, scrolling begins, multitouch occurs, the gesture is canceled, or the view is hidden. A direct-manipulation scene can use its own documented thresholds: Chance cancels its per-die shape hold after movement exceeds 12 CSS px, allowing the movement to become a throw.
- Suppress the synthetic click following a successful hold, including a click retargeted to the newly opened dialog.
- Avoid Android WebView native link previews, URL menus, selection handles and browser tooltips on command-strip icons. Use actual buttons for in-app navigation commands with fixed, validated local routes, as RSS does. Do not disable normal article links or text selection globally.
- Make the help reachable by keyboard context-menu key or Shift+F10. Preserve ordinary keyboard activation.
- Disabled controls must remain non-activating; use an accessible help target if a native-disabled button cannot receive hold events.
- Use AppUI.holdAction for ordinary icon explanations. A dedicated pointer state machine is appropriate where a hold competes with drag, flick and physical motion; do not layer an independent generic hold recognizer on top. Chance uses a 480 ms per-die timer, pointer capture and explicit cancellation. Preserve these intentional differences.

### Explanation dialog

Use the shared theme and dialog header. Display a concise title, a close X icon, and a short statement of purpose.

The explanation MUST describe what the control does, its scope and any meaningful alternative states. It must not merely repeat the icon label.

Example:

**All posts / Unread only**

All posts shows every article, including ones already read. Unread only hides articles you have read. Tap to switch.

This is one stable explanation for both states, rather than two inconsistent explanations. Apply the same rule to other toggles and mutually related states.

Examples of useful descriptions:

- Newest: Show the most recently published articles first.
- Source: Group articles by source name, with the newest articles first within each source.
- Search in folder: Find articles by title, source or content within this folder. Tap again to clear the search.

The user must be able to dismiss a non-destructive explanation by tapping outside it, tapping X, pressing Back or using Escape where supported. Require a new intentional outside tap; releasing the original hold must not close the explanation. Dismissal must not activate any underlying control. Closing the dialog returns to the same view and state.

Light-dismiss is required for help and is an appropriate default for non-destructive selectors that have made no changes, provided the original hold release is suppressed. Chance currently closes its mode and shape choosers through X, selection, Back or lifecycle cleanup; RSS-style outside-tap dismissal is not implemented in those choosers. The design rule is not an instruction to modify Chance. Do not blindly apply light-dismiss to unsaved editors, progress dialogs or confirmations that need explicit decisions.

## 7. Sorting, scoped search and counters

Prefer a short row of mutually exclusive sort icons to a dropdown when there are only a few stable choices. Preserve the existing sort preference and underlying ordering semantics. For RSS the reference is Newest, Oldest and Source; History also supports Recently opened.

A search icon within a collection opens search for that collection, not the global search view. Reveal the input only when requested. A second tap clears and collapses the field. Search respects the active scope, sort and filters, updates the actual results and count, and restores the query when returning from a result. The active search state is indicated on its icon.

When a result count is needed (such as the RSS reference collection), keep it in the final column of the toolbar, with an explicit small unit label underneath the number. For example, 0 articles, 1 article and 42 articles. Counts must use the correct singular/plural form and current language. Use the same row height; do not add another row for the unit. Do not display a naked 0 between toolbars.

Reference count typography:

- Number: foreground color, tabular numerals, 0.85–1.05rem responsive size.
- Unit: muted color, 0.65rem.
- Number/unit spacing: 1 CSS px.
- Line height: 1.15.

The count represents the exact filtered result total, not just the loaded page size. Unknown or not-yet-loaded totals display an em dash rather than a false zero. Numeric badges on navigation icons may communicate their associated unread or saved counts without extra captions.

Keep status and count separate. The status region is for actual progress, failures or other relevant messages, below the toolbar; when empty it occupies no space. An empty collection may show a brief contextual message such as No unread articles. Do not invent counts or use a status line to duplicate the count. Planner uses its shared visible five-action submenu (New folder, New object, Sort, Filter, Search), with no counter or duplicate overflow. Omit absent folder names; never label a record or pseudo-folder "Unfiled". Do not repeat the current folder in every row.

## 8. Single-value views and selectable options

General layout: a compact header, optional mode/option selector, expanding primary display, and bottom value/result with necessary controls. Use this for screens focused on one principal output, independent of whether it is measured, calculated, randomly generated, static or interactive. The primary display may be a number, a gauge, a diagram, a 2D/3D object or an animation. Do not add a graphic just to fill space: make meaningful content dominant.

Chance (Games → Chance, route /games/chance/) is the implementation reference. The following exact dimensions and gesture details describe that example, not mandatory game-specific behavior for every single-value screen.

### 8.1 Mode and option selection carousel

This is a reusable selection component for any task with multiple related modes or options. It is not tied to animation, single-value screens or 3D content. For one option, omit the carousel. For a small choice set with obvious compact controls, prefer direct icons or segments when they are clearer.

| Previous | Current mode | Next |
| --- | --- | --- |
| Chevron left | Mode name in accent; small position underneath | Chevron right |

- Previous/next are borderless icon buttons with minimum 44 CSS px targets. The centered mode button grows into the remaining width.
- Display the actual mode name and muted ordinal/total, e.g. Coin and 1 / 4. The ordinal is meaningful, unlike an unlabeled count.
- Reference typography: 0.86rem Pixelify Sans mode name (line-height 1.2) and 0.65rem Syne Mono position. Center both.
- Arrows cycle through Coin, Dice, 8 Ball and Bottle with wraparound. Swiping across the selector changes mode, not the contents of the playfield. Chance recognizes more than 40 CSS px horizontal movement with less than 30 CSS px vertical movement, and suppresses the subsequent click for 350 ms.
- Tap the centered name to open the full visual mode chooser. No separate Mode button, duplicate title or permanently visible gallery.
- Preserve the selected mode and independent mode-specific preferences. Mode change intentionally resets the current scene without discarding the saved dice count or shapes.

### 8.2 Option galleries and direct selection

The centered selector can open a direct chooser of available options, even when they are not visual. For visually distinct options, prefer a gallery with meaningful previews and names. For spatial options, prefer actual 3D wireframes following the independent wireframe specification; use accurate planar previews for 2D choices. For abstract options, a named or value-based selection list or compact grid is sufficient. The preview is functional content, not decoration. A chooser is not required to contain animated objects.

| Property | Mode chooser | Die shape chooser |
| --- | --- | --- |
| Opening action | Tap current mode | Hold individual resting die |
| Choices | Coin, Dice, 8 Ball, Bottle | D4, D6, D8, D10, D12, D20 |
| Columns | 2 | 3 |
| Gap | 0.35rem | 0.35rem |
| Tile minimum height | 104 CSS px | 116 CSS px |
| Preview | Actual model, 78 CSS px tall; 144 × 120 bitmap | Same |
| Dialog maximum width | 32rem, responsive viewport cap | Same |
| Selected state | Accent outline and text, aria-pressed | Same |

Use a themed dialog, concise heading and X. Shape selection identifies the actual object (e.g. Die 1 · D6). Each tile has a recognizable model preview and meaningful name. Tap a tile to apply that one choice and close. A hold opens the chooser, not an automatic selection.

Reuse the actual scene geometry and wireframe drawing. Create expensive or canvas-backed static previews only when the relevant chooser or panel is visible; redraw on theme changes and release their backing buffers when closed or backgrounded. Lightweight static HTML/CSS or SVG previews of a small visual preference may remain directly visible within its selected Settings panel. Do not run independent physics simulations or sensor subscriptions for thumbnails.

For familiar small enums use compact segments instead. Chance's four numbered die-quantity choices are labeled segments beneath the stage; do not replace them with a preview gallery or dropdown.

### 8.3 Primary display uses remaining useful viewport height

For single-value workspaces, give the principal content priority over navigation and settings. The following full-height stage parameters are the Chance reference and apply to other single-value displays where an expanding stage is appropriate, including nonanimated displays.

| Property | Chance reference |
| --- | --- |
| Page height | 100dvh |
| Main | Flex column, flex: 1 1 0, min-height: 0 |
| Main width | Shared content width, max-width: 48rem |
| Main gap | 0.45rem; 0.15rem on short landscape |
| Mode selector | Non-growing top row |
| Scene stage | flex: 1 1 0; min-height: 0; transparent; no border |
| Canvas | 100% of stage width and height |
| Footer | Non-growing, no enclosing border or opaque panel |
| Bottom inset | max(0.45rem, env(safe-area-inset-bottom)) |

Reserve room for the functional header, controls, result and safe-area insets, then allocate all remaining height to the scene. The result must not require scrolling. Do not use an arbitrary fixed percentage or a small fixed aspect-ratio container for an expanding single-value workspace. The size of an individual wireframe within its display is a separate rendering decision. Do not add a decorative tray, grid, shadow, enclosing card or unnecessary floor outline.

For any 3D object or preview, follow [3D WIREFRAME.md](3D%20WIREFRAME.md) for geometry, projection, strokes and pose. That standard is independent of page layout. For moving objects, frame the full allowed playfield and motion envelope rather than the instantaneous bounding box of the moving object. The scene may contain one or several objects; an individual object need not occupy 78–90% of a whole playfield. For a fixed viewport, camera pose and scene configuration, retain scale and camera framing through launch, flight, landing and result reveal. Actual tilt may legitimately alter projection; changing the result must not cause zoom or camera jumps.

### 8.4 Bottom controls and single value/result

Use a stable bottom readout for the principal value whenever a separate readout is useful. A live reading updates in place; a static result remains visible; a generated outcome appears when ready. Include its unit or meaningful label, consistent precision and only necessary secondary values. The same layout works with or without animation. A graphical result that already conveys the entire answer need not be duplicated as text visually.

The bottom region is part of the layout, not an overlay that covers the animation. In portrait, mode-specific controls precede the result. In short landscape (height at most 520 CSS px), the footer uses side-by-side controls and result to give space back to the stage.

- Dice: quantity segments (1–4), Total and individual values (e.g. 3 + 5). Before a roll, show selected die types and an em dash rather than an invented result.
- Coin: Result, then Heads or Tails after the flip.
- 8 Ball: Answer, then the actual answer, using readable text instead of forcing phrases into the numeric font.
- Bottle: direction is the result. The stopped object and accented tip communicate it in the stage; no numeric/text result footer. The stage extends to the bottom safe area.

Reserve result space from the beginning of each mode so waiting, motion and settlement do not shift the canvas. Chance reserves 68 CSS px for ordinary results and 84 CSS px for 8 Ball. The result value uses the theme accent: 1.75rem Press Start 2P for numeric results, 1.35rem Pixelify Sans for 8 Ball. Secondary labels and individual values are subordinate.

Use an em dash before a result exists and an ellipsis during motion; the 8 Ball reveal uses aria-busy and withholds its answer until the reveal completes. Publish settled results through a polite, atomic live region. The animation and its result must agree.

**Important distinction:** an empty collection status region collapses because it conveys nothing. A single-value view's reserved result region is a functional anchor and remains stable even before a result exists. Omit it entirely only when no separate result is needed, as with Bottle.

### 8.5 Direct manipulation and gesture ownership

These rules apply where a display or object actually supports direct manipulation. Static or passive single-value displays do not require swipe, shake, physics or object holds. A hold on a configurable object can open its options; a hold on a passive value can explain the value.

| Gesture / target | Chance behavior |
| --- | --- |
| Tap Coin, Dice or 8 Ball stage | Does not throw |
| Swipe/flick in stage | Launch in the direction and with strength derived from movement |
| Continued drag/shake | Energize the active motion rather than restart an independent result for each pulse |
| Tap Bottle stage | Spin the bottle |
| Swipe or shake Bottle | Apply signed angular impulse; contact position and tangential speed determine direction and strength |
| Hold resting individual die | After 480 ms, open shape chooser for that die only |
| Move more than 12 CSS px before die hold completes | Cancel configuration hold; allow the drag/flick gesture |
| Keyboard Enter on individual die | Open its shape chooser |
| Tilt handset | Change projected scene through the appropriate camera/physical orientation model |

Chance does not require a prominent Roll button on touch screens: the stage is the primary input. Retain the accessible keyboard/focus fallback for Roll dice, Flip coin, Ask 8 Ball or Spin, visible when keyboard-focused.

Keep gesture ownership scoped to its surface. The mode selector's swipe and the stage's swipe deliberately do different things. Do not add generic hold-for-help to an individual die or replace its configuration action with an explanation. Invisible object hit targets should not add opaque tap overlays or decorative outlines; preserve meaningful keyboard focus.

For a combined screen, ordinary toolbar icons retain RSS-style tap/hold behavior, a collection remains vertically scrollable, and only the active scene owns its direct gestures. Do not apply touch-action:none or global pointer interception to the entire app; Chance uses it on its non-scrolling stage, while RSS preserves vertical scrolling with pan-y.

### 8.6 Animation integrity and resource lifecycle

- Render coherent motion tied to actual input or documented simulation, preserving the prior resting pose when starting a new throw where appropriate.
- Use the common wireframe stroke hierarchy and semantic accent (result pips, answer pixels or bottle tip). Keep the stage transparent and free from solid decorative fills.
- Do not create a new physics world for every continued input pulse.
- Respect reduced-motion preferences without losing functionality or changing the meaning of the result.
- Stop or cancel active animation on backgrounding or view exit; release pointer capture, preview buffers, scene canvas backing memory and unnecessary sensor subscriptions.
- Bound rendering cost. Chance caps its canvas device-pixel scale at 1.5 and uses a roughly 600,000-pixel backing budget; these are reference values, not universal renderer limits.
- Recalculate layout on real viewport changes and redraw on theme changes. Never keep a render loop just to update an invisible scene.

## 9. Settings: a control panel, not an administration form

**Reference:** RSS → Settings. Configuration should be direct, understandable, predictable and reversible where possible. Settings expose meaningful choices, not the underlying storage schema. Combine Categories navigation and collection patterns with Chance selection and preview patterns according to the actual task.

### 9.1 Structure

A few related preferences need only one compact panel. Divide larger settings into sections according to user intent. Refresh, Reading, Storage, Filters and Data are the RSS example, not mandatory sections for every app.

Normal hierarchy: app header; Settings title; existing main navigation; optional secondary section selector; selected subsection title and concise save feedback; selected panel content.

- Use aligned icon rows with 44 × 44 CSS px targets, active glyph indication, zero ornamental inter-row gaps and purpose help on hold.
- Only show the selected panel. Hidden panels must not participate in focus or layout. Switch sections without reloading the application.
- Do not invent a second navigation row for a simple settings screen. When icons cannot communicate the available categories clearly, use a compact named selector or grouped index.
- Preserve direct links into relevant sections and their context, such as a particular feed's rules.
- Prioritize commonly changed settings. Avoid permanently expanded long forms, repeated headings, unnecessary rules and a global Save button.

### 9.2 Match control to purpose

| Setting | Appropriate control | Interaction |
| --- | --- | --- |
| On/off preference | Full-row switch or checkbox | Tap the labeled row. |
| Few familiar alternatives | Segments or direct icons | Tap the desired option. |
| Ordered value, interval or limit | Bounded step selector | Previous/next, tap value for presets and Custom. |
| Continuous adjustment | Slider or direct manipulation | Visible exact value and unit; precise entry when needed. |
| Appearance or geometry | Meaningful visual previews | Tap the named preview. |
| Named modes or abstract options | Carousel or labeled chooser | Show current selection; allow direct selection. |
| Arbitrary text or exact custom number | Focused editor | Open keyboard only when necessary. |
| Rules, profiles or configured objects | Compact collection | Tap to edit; hold for contextual actions. |
| Import, export, backup, reset, restore | Clearly named command | Deliberate action with feedback and appropriate confirmation. |

Choose the simplest control that communicates the actual setting. Section 10 defines the shared input decision rules for all application views. Do not expose native dropdowns or numeric spinners just because the implementation stores a select or number field. Do not force a full-height animation onto settings without a real preview or calibration purpose.

### 9.3 Values, switches and previews

Keep meaningful labels and current values visible. Align related controls; retain shared type, theme, focus treatment and minimum touch targets. Wrap long labels rather than shrinking text or targets.

**Switches:** the entire labeled row is the target. State must be distinguishable by position or shape as well as color, including monochrome. Expose the checked state to accessibility services. Changing state must not shift nearby layout.

**Bounded values:** borderless previous/next arrows flank the central value and unit. Choose useful presets based on actual semantics and range. Unlike a cyclic mode selector, ordered limits normally do not wrap at the ends. Boundary arrows cannot exceed supported values. Tapping the center opens a direct chooser with the current value selected, including an existing non-preset value. Custom entry must retain the real supported range and precision. Cancel preserves the previous value. Use exact readable units and meaningful states (Off, Never, 15 min, 1 hour, 250 articles, 40 MiB); distinguish zero, unlimited, disabled and unavailable. Never round or silently change an existing stored value to fit a preset.

Reference dimensions in RSS: 44 px arrow targets, central value at least 60 px high, numeric row at least 64 px high. These are examples rather than mandatory heights for other settings.

**Visual options:** use actual geometry and styling of the choice, such as the Compact/Expanded article preview with an image beside or above its title and summary. Prefer 3D wireframes for relevant spatial choices, faithful 2D previews for planar choices, and clear names for nonvisual options. A functional preview border and selected accent are legitimate. Use lightweight local sample content; do not make previews fetch private data, start unnecessary animations or subscribe to sensors.

### 9.4 Progressive disclosure and gestures

Keep necessary labels, states, units, limitations and material consequences visible. Move optional explanations, technical details and examples behind hold or intentional expansion.

- Tap section icons to navigate; hold explains the section.
- Tap a value, switch or visual option to change it; hold explains its purpose, effects and alternative states without changing it.
- Tap a configured item to edit; hold opens its contextual actions. Never delete or commit an option on the hold itself.
- Preserve shared gesture cancellation, click suppression, scrolling, keyboard access and explanation dismissal. Non-destructive choosers should cancel via X, Back, Escape or deliberate outside tap without changes. Do not accidentally dismiss a consequential confirmation or discard an edited draft.

Reveal dependent controls when relevant or clearly indicate when a saved setting is inactive. Disabling a parent must not erase the underlying choice (for example, retain Wi-Fi-only policy when background refresh is Off). Distinguish saved intent from system permission, actual availability and scheduling restrictions. Never present an unavailable feature as enabled or a requested schedule as guaranteed.

### 9.5 Persistence and safety

Ordinary independent preferences save immediately on deliberate selection. Show the selected state promptly and discreet feedback such as Saving followed by Saved only when persistence succeeds. Keep feedback stable without a success modal or permanently reserved empty status strip.

- Load actual stored preferences before accepting changes. Preserve existing values, defaults, supported ranges, storage formats and semantics in visual refinements.
- Order concurrent writes correctly. Rapid changes must converge on the final intent without stale responses overwriting newer choices. Do not claim Saved while changes remain pending.
- A failed save must be visible, restore the actual persisted state or explicitly distinguish a retryable pending state, and permit retry. Preserve other successful changes.
- Ensure admitted saves complete before app-controlled navigation and dependent operations. Consider interruption, process recreation and background/resume; verify persistence by reopening.
- Require explicit confirmation or permission where a setting risks data loss, privacy changes or consequential external effects. Explain consequences before applying it. For example, reducing retention can delete older unbookmarked items during subsequent refresh; bookmarked items remain protected.
- Related fields forming a single object (rule, profile, connection) may need an explicit Save/Apply and cancelable editor. Validate atomically; do not persist an incomplete object just because independent preferences save immediately.
- Avoid confirmation fatigue for reversible routine choices. Never treat opening Settings, changing section or trying a preview as authorization to reset user data.

### 9.6 Configured collections and data operations

Use the collection pattern for rules and profiles: meaningful name, compact scope/effect summary, count with unit if useful, visible Add action and contextual edit/delete options. Hold opens actions rather than permanently repeating delete buttons on each row. Provide keyboard or alternative access to context actions. Confirm deletion as appropriate and show a useful empty state.

Data operations are commands, not preferences. Visually pair related operations (backup/restore, export/import) while retaining meaningful action labels and shared icons. Show actual progress, failures, cancellation and completion. Prevent conflicting or duplicate operations, confirm replacement or loss and preserve recovery capability where supported. Do not report a successful export or restore until it actually succeeds.

### 9.7 Reference and applicability

RSS Settings combines two aligned icon rows, a subsection heading, bounded numeric selectors, full-row switches, lightweight reading-layout previews, scoped rule lists and labeled data commands. It uses serialized preference writes, per-key pending state and a transient 1.4-second Saved indication. Rules retain their explicit editor Save. The section names, presets and exact dimensions are examples, not mandatory defaults. Interruption recovery, accessibility and other general requirements must be evaluated on future implementations; the reference is not certification of every possible state.

## 10. UI inputs: choosing, adjusting and entering values

These rules apply throughout mnml, not only in Settings. An input should feel like manipulating the thing it controls, rather than editing a database field. Choose controls by the meaning of the value, the range of valid alternatives, the precision needed, and the consequences of changing it. The shared visual language does not require the same widget for every type of data.

### 10.1 Decision guide

| What the user needs to express | Prefer | Avoid |
| --- | --- | --- |
| Enable or disable one independent feature | Full-row switch; obvious on/off state | A two-item dropdown or separate Save button |
| Choose among a few familiar mutually exclusive options | Direct segments or recognizable icons | A carousel that hides the alternatives unnecessarily |
| Choose among several related modes | Chance-style previous/current/next selector with direct chooser | A long strip of tiny icons or mandatory sequential tapping |
| Choose among visually distinct objects or appearances | Named preview gallery, selected outline | Identical icons with different labels, or decorative thumbnails |
| Choose a limited ordered quantity | Step buttons or direct numeric segments | Continuous slider for only three or four integers |
| Set a time interval or wide-range numeric limit | Meaningful presets, bounded arrows, Custom | Hundreds of equal slider steps or repeated manual number entry |
| Adjust a continuous perceptual property | Slider with live preview and visible value | Arbitrary fixed presets when fine adjustment matters |
| Adjust a precise measurement, calibration, or threshold | Exact numeric editor with units; optional steps for fine tuning | Slider alone when exact values matter |
| Set two boundaries of a range | Paired minimum/maximum inputs or a labeled dual-thumb control | One slider whose meaning silently switches |
| Select several independent items | Selectable rows with checkboxes and count | Radio buttons, mode carousel, or silently committing partial selections |
| Find one item in a large collection | Searchable chooser with current choice and identity | Endless scrolling or cycling through every item |
| Select calendar date, clock time, or recurring schedule | Appropriate calendar/time/schedule picker | Treating a date as a raw integer or a time of day as a duration |
| Enter arbitrary text, URL, credentials or expression | Focused text editor with appropriate keyboard | A selector that cannot represent the valid input |

The number of alternatives is a guideline, not an absolute threshold. Three long names may need a chooser; six obvious short labels may fit in a grid. Prefer directly visible alternatives when they fit comfortably and comparison is useful. Prefer a compact current-selection control when options are numerous or the workspace needs space. Provide direct access to every valid choice without requiring traversal through preceding choices.

### 10.2 Discrete choices and mode selectors

Use a switch only for a genuine boolean. Mutually exclusive alternatives require a single selected item; independent selections require independent state. An icon that executes an operation is not a switch. Show the real selected state before, during and after interaction. Never change selection on focus, hover, opening a chooser, or merely holding an option for help.

Use a segmented control for a small, comparable choice set. Segments have equal visual weight, sufficient targets, clear labels and a foreground-weight selection indicator. Do not box every segment unnecessarily. Use a Chance-style mode selector when the current option has a corresponding workspace, or when all alternatives would occupy too much permanent space. Previous and next move by one meaningful option. Tap the center to choose directly. The central label is the actual option name, with an ordinal such as 2 / 4 only if position is useful.

Wraparound is appropriate for genuinely cyclic alternatives (e.g. interchangeable game modes). It is not appropriate for safety thresholds, retention limits, counts, or ordered minimum/maximum values. Do not imply that the largest value is adjacent to the smallest. Disable the relevant arrow at a boundary; retain its position to avoid layout movement.

When a choice is spatial, a faithful 3D wireframe can make the difference visible; when it is planar, use a 2D preview; when it is abstract, use meaningful labels or values. Do not invent 3D representations for settings that have no spatial meaning. Follow the independent [3D WIREFRAME.md](3D%20WIREFRAME.md) for all appropriate spatial previews.

### 10.3 Numeric values, intervals and step selection

A numerical input must communicate the quantity, units, valid domain and current value. The internal representation (integer, float, seconds, bytes, degrees) is not necessarily the most useful display representation. Use an exact conversion where possible and keep the original stored precision. Do not show ambiguous bare numbers or use zero to mean unknown.

Choose the numerical interaction according to how people reason about the quantity:

| Kind of numeric input | Appropriate stepping or adjustment |
| --- | --- |
| Small discrete count | Unit steps, or direct choices (e.g. 1–4) |
| Count with large domain | Useful round presets, optional exact value |
| Short fixed-resolution measurement | Fixed increments matching actual meaningful resolution |
| Time interval or duration | Human-scale increments and presets with readable units |
| Large multiplicative range | Meaningful progressively spaced presets; logarithmic adjustment only if perceptually/physically justified |
| Continuous perceptual value | Linear or domain-appropriate slider with actual value and endpoints |
| Precision-critical threshold | Exact entry and optional fine-step arrows |

For **intervals**, prefer a bounded preset selector when users normally think in recognizable durations rather than a precise count of seconds. For example, 1, 5, 15, 30 minutes, 1, 2, 6, 12 hours and 1 day may form useful candidates, subject to the feature's actual limits. Do not adopt this sequence universally. A stopwatch, sensor sampling period, feed refresh interval and retention age each need different choices. A background operation may have platform scheduling limits: show its requested interval and communicate actual scheduling restrictions. Never present an unsupported interval as an effective guarantee.

Use equal increments when each change has comparable meaning (one item, one degree, one frame). Use progressively wider preset intervals when the useful domain spans orders of magnitude. An arrow should move to the next valid meaningful value, not apply arbitrary acceleration or round a custom value silently. A current custom value between presets remains valid; arrows find the adjacent lower or higher preset, and the complete chooser includes that custom value.

Tap the central value to open the full set of presets and Custom where supported. Custom entry shows unit, legal minimum/maximum, required resolution and the current value, with a suitable keyboard. Validate finite values, integer requirements and range before committing. Do not silently clamp, truncate or change precision. If invalid, keep the editor and entered value available with a clear correction message. Cancellation leaves the original value untouched.

Represent special states with words when meaningful: Off, Never, Unlimited, Automatic. Include them only when supported; show 0 when zero is genuinely a quantity. Do not conflate an unavailable reading (em dash) with zero. Use consistent singular/plural and unit localization. Keep labels and value widths stable as digits or units change.

A duration is not a time of day. A recurring interval is not a calendar date. Use a clock picker for a wall-clock time, a calendar for a date, and explicit schedule choices when days, time zone or recurrence matter. Preserve the application's actual time semantics rather than converting between local time and absolute timestamps without explanation.

### 10.4 Sliders and direct adjustment

Use a slider when the user can judge intermediate values and moving the control provides useful continuous feedback (e.g. volume, opacity, sensitivity or brightness). Do not use a slider simply because a preference is numeric. Large ranges, exact durations, precise thresholds and small discrete choices usually benefit more from steps, presets or direct entry.

- Display current value and meaningful unit or named endpoint. Make the direction and actual range understandable. Use a neutral marker only when the domain has a meaningful neutral value.
- Map travel to the actual supported domain. Linear mapping is the default when equal changes are meaningful; a nonlinear mapping needs a domain-specific reason and readable actual values.
- Use native accessible range semantics or an equivalent keyboard-operable control. Preserve the minimum touch target around the thumb/track; avoid fine-motor precision requirements.
- During drag, update the local readout and useful preview immediately. For expensive persistence, network calls or hardware changes, commit the final value on release or debounce/coalesce safely; never enqueue an unbounded write for every animation frame.
- Allow cancellation to restore the previous state when the adjustment is only a preview. Distinguish preview from committed value. Do not repeatedly invoke destructive operations while dragging.
- Provide an exact entry or step alternative when precision matters. For a dual-ended range, identify both handles and enforce lower ≤ upper; do not silently swap the user's intended boundaries.

A direct graphical control is appropriate when the geometry is the value: e.g. selecting a direction, rotating a model or positioning a marker. Keep it constrained to the relevant surface, show the selected value where useful, and provide keyboard or equivalent non-gesture access. Direct manipulation should follow the input, not fight scrolling or trigger a different command.

### 10.5 Animation is feedback, not decoration

Default to immediate state changes. Motion is justified when it communicates causality, spatial continuity, a changing physical state or useful feedback. A value selector should not require animation to understand what was selected.

| Situation | Motion rule |
| --- | --- |
| Ordinary switch | Optional short thumb movement that follows the state; instant semantic state update |
| Discrete step, preset or segment | Immediate value/selection update; usually no number rolling or animated highlight |
| Mode or view change | Immediate content replacement; optional short spatial transition only if it clarifies the relationship |
| Opening a chooser or help | Immediate access; optional subtle transition that does not delay interaction |
| Continuous adjustment | Live preview directly coupled to the control, without laggy easing |
| Selecting a static layout, shape or material | Static representative preview by default |
| Choosing an animation, movement, transition or dynamic effect | Short purposeful preview of the actual behavior, on demand |
| Simulation, instrument motion or interactive scene | Actual coherent motion appropriate to the task, with stable framing and result |
| Save, loading or long operation | Real progress when measurable; a quiet indeterminate indicator only while genuinely pending |
| Error, confirmation or disabled state | Clear stable feedback; no shaking, flashing or decorative motion necessary |

For ordinary interface feedback, prefer short transitions around 100–180 ms when they genuinely improve continuity. This is a recommended design range, not a measured animation requirement for every existing screen. A switch may use the current RSS reference's 120 ms transition. Animation must be interruptible; rapid repeated taps must respond to the latest state without queued transitions. Do not delay acceptance of input, saving, navigation or displaying an error just to finish a visual effect.

A preview of movement should show actual distinguishing behavior, not an unrelated animation applied to every option. Animate only the relevant active preview, stop on selection, dismissal, backgrounding or view exit, and avoid permanent animation loops in settings menus. Static previews should remain the default whenever appearance alone communicates the choice.

For an interactive scene where motion is the primary content, the separate single-value and rendering rules apply. This is not a reason to animate ordinary lists or number controls. Respect reduced-motion preferences: remove nonessential transitions, preserve all choices and meaningful results, and provide a static or simplified equivalent for explanatory motion. Never make animation, color, sound or vibration the only indication of selection or success.

### 10.6 Choosers, editing and confirmation

Open an in-app chooser that fits the type of choice, not a native dropdown or OS link preview simply because a backing HTML element supports it. A chooser has a concise title naming the actual setting, its current selection, distinguishable options and an X. Use a simple list for named choices, a grid for useful previews and search for large collections. Avoid redundant Select/OK after a single reversible choice: tapping it applies it and closes the chooser. Multiple selections and interdependent fields may require an explicit Apply/Done because the set is one meaningful transaction. Display the proposed changes before confirmation where consequences matter.

Ordinary non-destructive choosers support Back, Escape, X and deliberate outside tap, with no change on cancellation. Hold explains a control without changing its value. Holding an editable object may instead open its contextual chooser, following section 6. Do not combine both meanings on one target. Focus returns to a sensible invoking control after dismissal. A chooser must fit the viewport and scroll its own long list rather than hide its close control.

Text fields are legitimate when the user needs to write, not when the app can offer a better structured choice. Use the actual appropriate keyboard (number/decimal, URL, email, text), a persistent meaningful label, and concise validation. Do not use placeholder-only labels or force a keyboard open just by entering a settings panel. Preserve spaces, characters and precision according to the actual input domain; never reinterpret an arbitrary identifier as a number. For sensitive entries, mask appropriately and avoid displaying or persisting unnecessary secrets. Invalid input stays editable; cancel discards it without modifying the previous state.

Separate the selected value, its committed persistence and any asynchronous operation. Ordinary changes save immediately with restrained honest feedback. Destructive or privacy-sensitive actions require the appropriate explicit confirmation or permission, regardless of which input type invokes them. A selector must not trigger those consequences merely while browsing previews or crossing an intermediate value.

### 10.7 Design and implementation review

The control choice is a design decision made before styling. Check whether a user can recognize the current value, compare relevant alternatives, make a typical change quickly, choose an unusual valid value, cancel, and understand the outcome. Prefer reducing unnecessary interactions over adding effects. Use shared input components where semantics match, but do not merge a cyclic mode selector and a bounded numeric selector into a behavior that is wrong for either.

The examples from Chance (mode and shape selection) and RSS Settings (ordered presets, custom values, full-row switches, planar previews) establish the visual and interaction language. Other recommendations in this section are general rules for future input design, not assertions that every existing app already implements them.

## 11. Responsive and theme requirements

Maintain the same order, relationships and controls in dark, light and monochrome. Use the shared typography, theme variables and icon assets instead of independent palettes or one-off icon libraries.

The initial RSS reference has a five-column menu that fits a 320 CSS px viewport. Check portrait at 320 px and ordinary handset width, landscape, and desktop. Content width may grow, but controls remain aligned and accessible. Long translated strings, real folder names, large counters and keyboard appearance must not create clipped controls or horizontal page overflow.

Do not introduce a permanent empty input, extra help caption, new status strip or redundant heading to compensate for a layout problem. Use conditional reveal and appropriate overflow behavior.

## 12. Acceptance criteria

Before considering a redesign complete, apply the checks relevant to its chosen pattern:

- [ ] Visible current-view title above the main icon row, or centered current-mode identity in a scene selector.
- [ ] Navigation, contextual actions and list controls have distinct purposes and consistent order.
- [ ] No redundant dividers, empty status rows, unexplained numbers or unnecessary vertical spacing.
- [ ] Consecutive command-strip rows have aligned columns and no inter-row gaps; ordinary rows are approximately 44 px tall.
- [ ] All interactive icons retain at least 44 × 44 CSS px targets and accessible translated names.
- [ ] Persistent selection is clear: active glyph or foreground weight for ordinary controls; meaningful selected outline for preview tiles; no decorative underlines.
- [ ] Normal taps execute the intended action; command-strip holds explain without activation or native HTTP previews; contextual object holds open the appropriate selector without committing a choice.
- [ ] Both states of toggles are covered by a single purpose explanation.
- [ ] Help dismisses by outside tap, X and Back without click-through or unwanted navigation.
- [ ] Disabled actions remain safe and explainable.
- [ ] Sort icons use the actual sorting semantics; scoped search and count respect the active list.
- [ ] Zero, singular, plural and unavailable counts are distinct and correctly localized.
- [ ] Empty, loading, error, populated and long-content states remain usable.
- [ ] Responsive checks at 320 px portrait, ordinary handset portrait, landscape and desktop; review all supported themes.
- [ ] Existing behavioral regression tests pass. Verify the resulting layout visually rather than relying only on successful compilation.
- [ ] For application changes, install the validated signed update on the connected handset in place, retain user data and verify the installed APK.

### Additional single-value, selector and combined-pattern checks

- [ ] The content layout is chosen independently of the rendering style: a single value/result does not require animation or 3D.
- [ ] Selectable alternatives have an appropriate reusable selector; single-mode screens do not have artificial carousel controls.
- [ ] Option galleries use actual 3D wireframes for spatial choices where useful, accurate 2D previews for planar choices, or clear labels for nonvisual options.
- [ ] Combined screens reuse only necessary components without duplicated navigation or conflicting gestures.
- [ ] Mode arrows, swipe and direct gallery selection resolve to the same mode; ordinal, wraparound and preferences are correct.
- [ ] Galleries show distinct actual previews and selected state; previews are static and released when closed.
- [ ] Scene fills the available viewport between picker and footer without dead space, unintended scrolling or overlap.
- [ ] Principal values/results remain in a stable bottom position where a separate readout is needed; graphical-only outputs do not have redundant footers (Chance examples: Coin, Dice, 8 Ball and Bottle).
- [ ] At a fixed pose, stage dimensions, camera origin and scale remain stable throughout launch, motion, landing and result reveal.
- [ ] Mode swipe, scene gestures, per-object hold, command help and keyboard fallback do not conflict.
- [ ] Direct gestures match the actual task; Chance reference: a short tap on a non-Bottle scene does not throw, and a held die opens its own shape selector.
- [ ] Motion remains coherent with the input and result, including reduced-motion, cancel and background states.
- [ ] Check applicable modes at representative portrait and landscape sizes; the Chance reference browser suite tests 320×480, 360×740, 393×873, 873×393 and 1280×900.

### Additional Settings checks

- [ ] Settings grouped by user intent; one meaningful panel visible, selected section clearly identified, no unnecessary nested navigation.
- [ ] Control type matches meaning; current state, value and unit are visible and translated; previews genuinely represent options.
- [ ] Bounded arrows stop at valid ends; direct chooser includes existing custom value; custom validation and cancellation preserve values.
- [ ] Full-row switches, keyboard focus and accessibility state are correct in all themes; ordinary holds never activate the setting.
- [ ] Dependent and unavailable settings clearly distinguish inactive, unsupported, denied and saved states.
- [ ] Rapid repeated and cross-setting changes persist correctly; reopen to verify; no false Saved messages or layout shifts.
- [ ] Cancel, failed writes, navigation during pending saves, and background/resume preserve correct state.
- [ ] Rule/profile editors validate atomically; contextual actions are discoverable and never delete on hold.
- [ ] Destructive or privacy-sensitive changes explain consequences before confirmation; data operations have accurate feedback and protect data.
- [ ] Narrow portrait, landscape, desktop, long translated labels, custom values and nested dialogs remain usable, without ornamental separators or horizontal overflow.

### Additional UI input checks

- [ ] Control matches the value domain, number of alternatives, typical use and required precision.
- [ ] All valid choices are directly reachable, including existing non-preset values; no artificial wraparound for bounded domains.
- [ ] Correct labels, units, special states, limits and precision; no silent rounding, clamping or unsupported scheduling promises.
- [ ] Continuous inputs have a useful live preview and a precise alternative when needed; expensive commits are bounded.
- [ ] Choice dialogs preserve current selection, support cancellation, return focus and work at narrow widths.
- [ ] Static previews communicate actual differences; moving previews demonstrate actual dynamic behavior and stop when inactive.
- [ ] Motion has a functional purpose, does not delay actions, and remains correct under rapid input and reduced-motion preferences.
- [ ] Invalid custom values remain editable, cancellation is non-mutating and consequential changes require appropriate confirmation.

## 13. Reference implementation

- [RSS Categories](../apps/rss/index.html) and [opened folder](../apps/rss/category.html): header and toolbar structure.
- [RSS styles](../apps/rss/rss.css): compact layout, active states, count and explanation presentation.
- [RSS behavior](../apps/rss/rss.js): section navigation, help, sort, search and count; settings selectors, preference queue and contextual rule actions.
- [RSS Settings](../apps/rss/settings.html): sectioned control panel, switches, preset and custom value selection, appearance previews, and data management.
- [Shared UI](../shared/ui.js): common hold handling and dialogs.
- [Shared base styles](../shared/base.css): targets, typography and theme.
- [Shared icons](../shared/icons.js) and [translations](../shared/i18n.js).
- [RSS browser regression](../tests/test_rss_folders_browser.mjs): responsive geometry, gesture behavior and scoped list tests.
- [Chance layout](../apps/games/chance.html) and [styles](../apps/games/dice.css): mode carousel, visual galleries, full-height stage and bottom result.
- [Chance interaction](../apps/games/dice.js) and [engine](../apps/games/dice-engine.js): gesture ownership, camera, animation, configuration and resource lifecycle.
- [Chance browser regression](../tests/test_dice_browser.mjs) and [engine regression](../tests/test_dice_engine.cjs): actual reference behavior and viewport checks.
- [UI_UX.md](../UI_UX.md): previous control audit and functional exceptions.
- [3D WIREFRAME.md](3D%20WIREFRAME.md): spatial object and instrument design.

Choose collection or single-value layout according to the content. For Settings, compose a focused control panel using the control type suited to each preference and operation. Add reusable mode and option selection only when the task has meaningful alternatives. Apply the independent 3D wireframe standard to every appropriate spatial drawing, including option previews, regardless of layout. Combine these components where their functions complement each other. Preserve the shared visual identity, accessibility and gesture clarity without imposing identical layouts or hold actions on fundamentally different targets. The reference applications themselves are not change requests.

## Dated implementation and verification records (historical)

The dated sections below record earlier implementations and test evidence. They are not new requirements and do not override the current rules above or current feature-specific acceptance below. In particular, former Device connection history and Tools saved measurements have been removed.

### General Settings application of section 9 (2026-12-01)

General Settings uses the existing app header, a visible Settings title, a compact named Language / Themes / Wallpaper section strip and a single selected panel. Named segments are preferable here because the language/theme/wallpaper symbols alone would be ambiguous. Themes is the default section; direct section query links and the selected section survive the deliberate language reload.

Light, Dark and Monochrome expose their actual palettes in small previews. Additional base themes use an on-demand gallery followed by the existing explicit preview Apply; the saved preset remains distinct from the manual Custom palette. Custom colors and wallpaper are composite drafts with Apply and Cancel in the dialog header, not independent partially committed fields. Wallpaper shows its configured visibility, selected-app count and actual active/inactive status. The reset confirmation names every affected appearance preference, including the saved preset. Ordinary theme changes persist immediately and a failed storage write does not advance the in-memory selection; two-key config/theme commits restore the prior selection on synchronous config write failure. No stored preference IDs, ranges or file formats changed.

### Bottle: free-standing object and direct impulse (2026-12-02)

Remove the round plane, bezel and tick marks from the Bottle scene and its gallery preview. Retain the actual transparent 3D bottle mesh, shared overhead camera and accent on the stopped tip. The stage center is the rotation pivot. Direct pushes map the actual screen contact point and velocity back into the tilted floor coordinates, account for the elevated bottle axis, and constrain the lever arm to the bottle dimensions. The signed cross product determines spin direction and angular impulse; radial pushes exert little or no torque, opposite ends respond oppositely to the same swipe, and faster tangential pushes spin harder. Sustained and repeated pushes add momentum to the current rotation, including braking and reversal. The bounded angular velocity (25 rad/s maximum) decays with constant friction (5.2 rad/s²), without selecting a random endpoint for a directed gesture. A directional shake applies an impulse at the neck. Tap and keyboard Spin retain the uniformly sampled random endpoint. Reduced motion resolves the same frictional outcome directly; backgrounding, cancellation and mode changes stop the scene as before.

Validation: analytic signed-torque and rotated/tilted projection tests, velocity bounds and frame-rate-independent friction; actual browser touch pushes at neck/base, opposing directions, different speeds and additional pushes while spinning. Four bottle mesh stroke groups only; no plane strokes or filled faces. Existing Chance physics, modes, camera, lifecycle, reduced-motion and responsive tests passed. Physical finger feel remains a handset check.

### Tools application of the shared workspace (2026-12-02)

Tools and Sensors now have a visible current-view title above their shared button navigation. Tool collections retain readable names and actual purpose summaries. Measurement families use a cyclic Chance-style selector with the actual current name, ordinal, arrows, scoped swipe, keyboard stepping and a direct named chooser. Named choices distinguish measurement purposes rather than presenting fabricated readings as previews. Compass, Level, Magnetics, GPS, Altitude, Motion, Acoustics, Environment and Activity use a common expanding stage and bottom reading/command region; existing scientific geometry and numerical calculations are unchanged. Primary history regions reserve their space even before a reading arrives. The actual field vector follows the fine Compass stroke hierarchy.

Heart, camera-referenced magnetic localization, acoustic/optical capture and saved measurement inspection use the same stage/footer principle. Configuration and diagnostics are progressively disclosed; capture/save remain explicit. Heart's selected duration is visible in the collapsed configuration summary. Raw sensor inspection fills the viewport while preserving native dialog focus and Back handling. Disabled reference/capture actions have an independent contextual help target that cannot execute the action. Ordinary command holds use shared help; reading-specific explanations remain unchanged. Morse uses a growing editor/receiver with compact medium/direction/frequency selectors and bottom capture controls; Bluetooth retains its independent directory/conversation and session lifecycle, with scoped room counts, filter swipe, chooser and ordinary command help. Points collection uses compact title, destination selection and action/count strip; guidance preserves a common square compass projection in an expanding stage above its reading.

Validation: existing monitor, measurement, communication, language and geometry regression suites pass, including actual browser holds on enabled and disabled controls, mode stepping and cancellation. The final Tools-specific visual review covers 330 configurations across five viewport sizes and dark/light/monochrome; zero horizontal overflow, runtime errors or external requests. Representative stage/footer bounds checked without overlap or collapsed stages. These tests use isolated synthetic sensor and communication fixtures; physical accuracy, remote Bluetooth/NFC peers and camera/microphone behavior are not newly validated on the handset.

### Device application of collection and single-value patterns (2026-12-02)

Device retains its diagnostic purpose rather than adopting artificial 3D geometry. Overview and System are compact information collections with a visible current-view title above the seven icon buttons, active glyph indication, 44 px targets and shared hold explanations. Device identity and platform are visible in Overview; System groups actual hardware, operating system and security fields without inventing missing values. Overview keeps three measured summary tiles, with em dashes for unavailable readings.

Battery uses a planar charge diagram and a stable bottom percentage/status. Storage shows measured used, available and reserved filesystem capacity in one proportionate segmented bar, with actual byte-derived legend values; unavailable or inconsistent partitions do not create fabricated segments. Memory and CPU expand their real 15-minute history graphs into the remaining stage. SVG chart coordinates are derived from the actual stage dimensions, keeping axis text and trace geometry readable on resize. CPU retains individual cluster frequencies rather than inventing an aggregate. Supporting diagnostics are accessible through a compact Details action; measurement explanations retain their existing content and now support outside dismissal. Short landscape places controls beside the bottom reading.

Connection has named Connection / Latency / History sections because these are distinct diagnostic activities. Explicit Start/Pause retains the existing persisted probe preference; probes run only while the latency section is active and foregrounded. Stale callbacks from a previous view or preference state cannot publish a result. History displays the actual retained connection-change count and all retained changes (maximum 20); its clear action confirms that all temporary RAM, CPU, latency and connection history will be discarded, preserving the original session-wide clear semantics. The volatile 15-minute retention and background cleanup remain unchanged. Preference writes commit before advancing the toggle state. No backend measurements, permissions, data schema or saved user content changed.

Validation: 45 actual rendered Device views (nine sections/subsections, five viewport/theme configurations), with title order, 44 px buttons, borderless navigation, minimum usable stage height and footer containment checked. Synthetic telemetry exercises measured capacity, unavailable readings, scoped latency, touch-hold purpose explanations, outside dismissal, failed preference persistence, correct count and confirmed/canceled clear. Existing monitor/Tools browser, history/unit and English/Italian regression suites passed. Actual network RTT and physical device telemetry were not measured as part of this visual audit.

### Raw Sensors inspector refinement (2026-12-02)

Raw sensor inventory remains metadata-only until one sensor is inspected. Each row identifies the Android measurement class: physical measurement, derived/fused, vendor-specific or generic Android sensor. This classification describes the measurement contract, not an assertion about the underlying hardware or a guarantee of accuracy. Existing group counts, advanced disclosure and row hold explanations remain.

The inspector reserves the graph for known vector, rotation and scalar measurement types before their first sample. The SVG uses actual viewport dimensions and a fixed 20-second time window, retaining the existing physical scale bounds, expand-only scaling, timestamp deduplication, pause gaps and relative pressure reference. Resize redraws without recording new samples. Event/discrete or undocumented multi-value sensors keep the focused reading and details rather than inventing a trace. Pause/Resume, pressure Zero and optional activity permission are grouped in the bottom command strip. The Details disclosure and close/Back behavior remain.

Continuous sensors now show observed native event cadence in Hz separately from the driver's nominal maximum (reciprocal of declared minimum delay). Native timestamp windows are limited to two seconds and 1024 timestamps, require at least 250 ms of observation, reject duplicate/out-of-order timestamps and suppress the estimate after one second without an event. Pause, selection and stop reset the rate window. The actual delivered cadence is not the graph refresh cadence; no estimate is presented for on-change, one-shot or special event sensors. The existing inventory sampling request (50 ms) and publication cadence (250 ms) remain unchanged. No new permissions, stored sensor history or external traffic.

Validation: standalone Java timestamp-window tests, monitor/history/browser regressions and responsive graph checks at 320×480, 393×873, 873×393 and 1280×900. Tests cover reserved graph dimensions before the first reading, native versus nominal rate presentation, stale/paused rate suppression, sensor class labels, pressure reference, resize without adding samples, and existing foreground lifecycle. Physical calibration and observed rate on every hardware sensor are not certified by these synthetic tests.

## Current navigation and instrument requirements

### Navigation: Distance

Navigation includes Compass, GPS, Distance and Points. Distance uses
the existing foreground-only GPS permission and satellite provider.
An explicit Set start captures a recent valid fix. The main result is
horizontal straight-line distance on a mean-radius spherical Earth;
the separate travelled estimate sums accepted GPS displacements that
exceed the combined reported position uncertainty (minimum 3 m).
Fixes must be at most three seconds old and have reported horizontal
accuracy within 25 m. Duplicate timestamps are not counted. Pause,
invalid/stale fixes and gaps greater than five seconds break the
travelled-distance accumulation baseline, so unobserved segments
are excluded. The starting reference survives pause, but leaving the
mode or resetting clears the volatile measurement. No route history,
network requests, or automatic saving. The north-up A/B graphic uses
actual relative distance, bearing and estimated accuracy, not a road
map. Metres switch to kilometres at 1000 m. Short motions can be missed
and GPS drift can still affect the estimate; it is not a survey tool.
Tests cover antimeridian and antipodal cases, invalid and repeated
fixes, stationary jitter, return to origin, permission, pause/resume,
reset and four screen sizes. Actual outdoor GPS measurement remains
to be evaluated.

### Distance: explicit multi-point paths

Distance has separate Live and Path modes. Path contains up to 100
explicitly captured current GPS fixes or read-only snapshots of saved
Points, with names and original accuracy. The saved-point chooser
works even with GPS paused or no current fix, using the existing local
Points API. The list exposes ordered segment lengths and per-point
reorder/removal; the main graphic is a north-up relative sketch, not
a map. Closing connects the final vertex to the first, displays the
perimeter and estimates spherical area in square metres (and hectares
when at least one hectare). Area is unavailable for duplicate edges,
degenerate or self-intersecting polygons, and boundaries with vertices
more than 100 km from the first point. A gnomonic intersection test
and signed spherical triangle excess handle antimeridian crossings.
Live travelled distance is not accumulated while in Path mode.
Both measurements are temporary and independent while Distance is
open; leaving clears them. No saved Points are modified or removed.
Tests cover known square and small areas, orientation reversal,
antimeridian, invalid polygons, the real isolated Points API,
capture, reorder/removal, closing/opening and four dialog sizes.

### Shared offline positioning

GPS, Distance and Points (capture and guidance) use a shared native
satellite-only position estimator. No fused-provider fallback or
last-known startup fix. Android may use GNSS assistance when available;
the app does not upload positions or require a network service.
Request 500 ms GNSS updates, without assuming that the receiver
actually supplies fixes at that cadence. Reject invalid fixes,
nonmonotonic timestamps and isolated large jumps; reset after a
gap or repeated relocation. Live uses an adaptive position-only
Kalman update in spherical vector coordinates, with motion-responsive
gain and conservative estimated uncertainty. Do not accumulate
travelled distance across a native reset epoch.

Precision is an explicit capture choice in GPS and Distance; it is
enabled by default in Points capture and may be switched off for
a live capture. A bounded stationary window (15–60 seconds, at least
12 retained samples, maximum 120 observations) uses an accuracy-weighted
robust medoid, outlier screening and weighted spherical mean. Observed
movement, inconsistent fixes and gaps invalidate the window. Require
a fresh stationary estimate within 10 m reported estimated uncertainty
before precise capture. The uncertainty floor does not shrink as
1/sqrt(N); correlated and systematic GNSS error remains. Precision
is an estimate, not survey-grade or centimetre accuracy. Satellites
used, constellation diversity, signal strength and observed carrier
frequency groups are diagnostics, not raw pseudorange corrections.
Distance/path uncertainty uses endpoint accuracy; area sensitivity
estimates the effect of vertex uncertainty, not a calibrated interval.
Guidance suppresses overly uncertain bearing instructions and displays
position-derived bearing uncertainty. Existing saved points retain their
original accuracy. No changes to the saved schema or manual saving.

Tests: synthetic stationary-noise RMS 2.39 to 0.89 m, motion,
relocation, duplicates, gaps, antimeridian and conservative uncertainty;
browser precision gating, live/path, saved-points API, capture,
geometry tilt, labels, language and responsive layouts. Synthetic
noise reduction is not an outdoor accuracy benchmark.


### Navigation field presentation

GPS overhead sky chart uses solid elevation rings and measured satellite
markers; tilted handheld view retains the orthographic hemisphere.
Precision GPS and Points capture remain top-down at every inclination:
a single measured uncertainty radius, center and expand-only metre scale.
Distance Live and Path replace the physical 3D survey plate with a
north-up, equal-axis field sketch, sparse metric grid and labeled scale
bar. Live emphasizes the A–B displacement and endpoint uncertainty;
Path emphasizes ordered vertices, perimeter and valid enclosed area.
No decorative depth, no fictitious track or terrain, no pose distortion.
Capture, permission, freshness and offline measurement semantics are unchanged.


### Altimeter workspace

One large elevation instrument, one signed relative altitude headline.
A fixed zero plane and a measured current plane communicate vertical
separation on a graduated metre axis. Zero and Pause retain their usual
positions. Move the elevation history, atmospheric pressure, standard
pressure altitude and vertical speed into Details; keep the existing
reference and pause/resume behavior. The view remains readable when the
phone is flat, upright or in landscape.

## Current feature-specific acceptance
Preserve Notes common five-action submenu and writing-first layout, RSS aligned five-column collection strips and scrollable article, and Codes three-button navigation with six-slot Cards strip. Use meaningful labels/units, contextual object holds, command-purpose holds and keyboard alternatives. Retain graphical previews and platform permission/document pickers. Selectors follow backing values after reset and reject stale choices. Modal accessible names follow actual title, including add/edit in both languages; child dismissal restores parent focus. Native home uses scalable text at 100%, 150% and 200%, narrow portrait and landscape, scroll access and 48 dp targets. Browser audits preserve established matrices; synthetic rendering does not replace physical checks.


### Shared project and laptop presentation

Planner uses named project members and structured operations (in order, in parallel, alternatives, repeat and failure). Internal identifiers and serialized models are not visible editing formats. Simulation configuration and detailed statistics are disclosed on demand. Laptop Planner uses the same shared icon, theme, form, selection, dependency, model, timeline and forecast components. Its separate layout and narrower authorized data scope remain intentional. Certificate trust and fingerprint prompts remain native security interactions. Do not expose hidden record relationships or add persistent laptop storage to achieve visual parity.

### Identity

The terminal-style brand prompt and blinking underscore are intentional mnml signature elements. Preserve their original accent, timing and appearance; they are not generic decorative status indicators. The native launcher retains its original static prompt.


### RSS folder and video reader correction

An opened folder displays only directly assigned articles, with immediate
child folders as separate links. Counts and scoped commands use that same
direct membership. Do not mix descendant articles into the parent.

Place article/video titles on a single full-width line. Match Notes' readable
font-size floor; exceptionally long titles may ellipsize without changing
the underlying title. Do not reserve an extra row for a play glyph. Tapping
the article card, including its thumbnail, opens its reader. Standalone
videos put the player before the description; mixed articles preserve
reading order. Playback begins only after explicit Play. Keep a usable
original-source fallback, and release the player at the lifecycle boundary.
