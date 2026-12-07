# Planner · personal organizer

**Product specification · proposed feature · personal use**

## Scope

**Working name.** Planner replaces Notes as the user-facing name of this destination in mnml. Notes remains the name of the writing section. The new name is proposed. The five sections and offline Calendar are required.

| Section | Responsibility |
|---|---|
| Notes | Write and organize notes in the existing editor, with live Task and Project blocks. |
| Reminders | Manage upcoming, recurring and snoozed notifications across records. |
| Calendar | Browse holidays, dated notes, reminders and scheduled work together by date. |
| Tasks | Manage personal checklists and Kanban boards. |
| Projects | Plan related Tasks on a Gantt chart and estimate duration and critical paths. |

Use this order in the phone and desktop navigation. Keep folders and search accessible within Notes. Move existing Notes preferences under Planner settings. Update the launcher, section headers, accessibility labels, translations and desktop title together. Preserve existing routes, shortcuts, storage names, record IDs and backup compatibility. The mnml suite keeps its name.

New in each collection creates only that object. The Note collection opens the writing editor directly. Task opens a checklist or Kanban board. Project opens a Gantt chart of its tasks, with optional deadlines and a choice of PERT or GERT for estimating duration and identifying critical paths.

Notes gains two live blocks. Embedding a Task displays its checklist or board **inside the note**. Embedding a Project displays its **Gantt chart inside the note**. Standalone tasks and tasks in projects support notifications through the existing Notes reminder block. Sharing here means embedding the same personal record in one or more notes.

These are the requested behaviors. The defaults, save rules, graph constraints and calculation methods below are proposed implementation decisions. This document describes future behavior. [Current behavior](BEHAVIOR.md) and [architecture](ARCHITECTURE.md) describe the existing app.

## Create and reopen

| New | First action | Saved view |
|---|---|---|
| Note | Write in the existing editor | The note, including any live blocks |
| Task | Name it and choose Checklist or Board | The last selected view of its items |
| Project | Name it and add existing or new tasks | Gantt, with an equivalent accessible list |

Proposed default landing section is Notes. Keep all five sections reachable from Planner navigation. Quick note and Android text sharing continue to open the editor directly. A task or project can exist without a note.

## Offline Calendar

Calendar brings dated records together on the phone without an internet connection, account or external calendar service. The paired laptop uses the same views over local Wi-Fi, even if the network has no internet access. Laptop session and privacy rules still apply.

### What appears on a date

| Source | Display and interaction |
|---|---|
| Holidays and festivities | Show local names and national or regional scope as all-day entries. Enable calendars by country and region in Settings. |
| Notes | Offer **Show on Calendar** with an optional date. Tap the entry to open the original note. Creation and edit timestamps alone do not populate Calendar. |
| Reminders | Show scheduled occurrences within the displayed range, including recurrence and snooze. Open the existing reminder editor. Distinguish the event time from an advance alert. |
| Tasks | Show planned spans, start markers or deadlines using the Gantt date rules. Include status and optional Project name. Keep undated Tasks in Tasks. |
| Projects | Group or filter member Tasks by Project and open the Gantt from a row. Display each Task once, even when embedded in multiple notes. |

**Proposed personal events.** Offer **Add event** inside Calendar for appointments, birthdays and personal festivities. Store a title, all-day date or timed interval, optional recurrence and optional reminder. Reuse the reminder scheduler and phone-only visibility control. Events are the only independent calendar records. The global New menu retains Note, Task and Project.

### Navigation and scheduling

- Offer Month, Week and Agenda, Today, a date picker and filters by source and Project. On a phone, tapping a day opens its agenda. On desktop, place the selected day beside the calendar when space permits.
- Selecting a date can prefill a new note date, reminder, task date or personal event. Confirm changes in the owning editor. Removing a note’s calendar date preserves the note.
- Query source records by ID and visible date range. Scheduling or editing a Task from Calendar updates its board, Gantt and note embeds. Calendar creates no duplicate record or alarm. Group related deadlines and reminders while keeping their times distinguishable.
- Keep date-only entries on their chosen calendar day. Display timed entries in the phone’s time zone and label it in the browser. Reuse existing reminder recurrence rules. Distinguish the original occurrence from a snoozed alert.
- Show entered dates by default. Any forecast overlay is optional and labeled. PERT/GERT recalculation and holidays leave entered dates, duration assumptions and notifications unchanged.
- Apply phone-only visibility before calculating day dots, counts, filters, titles or agenda entries. Hidden work contributes nothing to the laptop Calendar. A change in visibility refreshes open calendar views immediately.

### Offline holidays and storage

Bundle versioned holiday rules or data for supported regions, including movable dates and observed days where applicable. List supported regions, year coverage and data sources. Display a coverage warning outside the supported range. Let the owner select the region independently of interface language. Region selection and individual holiday calendars can be changed or disabled offline. The initial set of supported regions remains open.

Store note dates, personal events, enabled calendars and privacy preferences locally and include them in backup and restore. Rebuild the combined agenda from source records. Keep holiday entries read-only and notifications opt-in.

### Calendar acceptance checks

- In airplane mode, restart the phone and browse holidays, notes, reminders and scheduled Tasks. Edit a dated record and verify the change in each linked view.
- Test a movable holiday, region switch, unsupported year, leap day, daylight-saving transition and recurring reminder. All-day dates stay on the selected day.
- Embed a project Task in two notes. Verify one Task entry and one alert per configured occurrence. Hide its Project and verify the laptop shows no related calendar entries or counts.
- Restore an older backup without calendar fields. Existing notes stay undated and reminders retain their schedules. Round-trip new dates, events and privacy flags.
- Verify all five sections on phone and desktop, including existing Notes shortcuts, folders, search and manual Save.

## Tasks

A **Task** is a named set of items. “Buy groceries” is a Task. “Bread” and “Coffee” are items. A project row references a Task. It can be as simple as a single item or as detailed as a board.

- **Checklist** shows ordered rows. Check an item to finish it. Uncheck to return it to To do. Label active items In progress.
- **Board** groups the same items into To do, In progress and Done. A tap menu changes status. On narrow screens, offer labeled column tabs with counts. Dragging is optional.
- Switching views preserves item IDs, order and status. Remember the view on the Task so its embeds follow it.
- Show completed items over total items. A nonempty Task is Done when every item is Done. Adding or reopening an item reopens the Task. An empty Task stays open.
- Each Task can belong to one Project initially. Removing it from the Project preserves the Task, its reminders and its note embeds.

## Live blocks in the editor

Keep the existing `task` block for ordinary inline checkboxes. Add **Task** and **Project** in the picker using distinct persisted types, such as `task_link` and `project_link`. Select an existing record by title. Store only the target type and stable ID.

| Target | Inline rendering | Available actions |
|---|---|---|
| Checklist Task | Title, progress, rows, checkboxes and reminder indicator | Toggle items, manage reminders, expand |
| Board Task | Title, progress, status columns or tabs, cards and reminder indicator | Move a card, manage reminders, expand |
| Project | Task labels, dated bars, milestones, dependencies, criticality and Today | Scroll dates, inspect a row or reminder, expand |

Use the same renderers and data owners in embedded and full-screen views. An embed is a working view. A title alone, thumbnail or static export does not satisfy this requirement.

### Editing and navigation

- Inserting, moving or removing a block follows the note’s existing manual Save. An uncommitted embed previews the target until the note is saved.
- In a saved embed, an item toggle or card move commits to the Task immediately. Label this behavior in the editor. Discarding unrelated note edits leaves committed Task changes intact. Reminder and date edits have explicit Save and Cancel.
- Refresh other visible instances after a commit. Check the target revision before writing. On conflict, reload the target and preserve unsaved note text. Saving an older note never writes a snapshot of the board or chart.
- Keep horizontal scrolling inside the block and vertical scrolling available to the note. Provide tap and keyboard alternatives, readable status labels and a full-screen action. Back restores the editor position. Guard unsaved edits before leaving.
- Deleting a note or unlinking a block leaves its target intact. Confirm target deletion and show affected references. Render a removable unavailable block if the target is missing. Deleting a Project keeps its Tasks.

## Notifications through Notes reminders

Open **Reminder** from a standalone Task, an item/card, a project task row or its live embed. All entry points edit the same reminder for that target. Reuse the existing form, validation, recurrence, advance notice, snooze, delivery retry and Android permission flow. Show scheduled work in the existing Reminders view with its task and optional project title.

| Event | Required behavior |
|---|---|
| Add a reminder | Choose a local date and time, optionally prefilled from a deadline. Save explicitly. A date-only deadline creates no alarm by itself. |
| Open a notification | Navigate to the Task and focus the relevant item. If its Project still exists, offer the project row. No containing note is required. |
| Change a deadline or recalculate | Preserve the saved reminder time. Offer an explicit update when editing the deadline. Forecasts never reschedule notifications. |
| Snooze or dismiss | Apply to the identified occurrence. Dismissing a notification leaves work status unchanged. Label any separate work-completion action clearly. |
| Complete or delete work | Cancel pending and posted alerts for that target. Completion suspends recurring reminders. On reopening, offer to resume future occurrences. |
| Denied permission or unavailable exact timing | Keep the reminder visible, explain the delivery limitation and offer the existing settings action. |
| Multiple embeds, reboot or restore | Reconcile once per reminder owner and occurrence. Suppress stale actions and duplicate scheduled or posted alerts. |

**Integration constraint.** [reminders.py](../apps/planner/reminders.py) currently keys state by note ID and block ID with a foreign key to notes. [schedule_contract.py](../shared/schedule_contract.py) supplies the native scheduling queries. Reusing the editor alone is insufficient.

Extend the existing reminder owner model to distinguish note, task, item and optional personal event, with stable owner and reminder IDs. Preserve current note schedules, occurrence tokens and delivery state during migration. Update reconciliation, posted-alert cleanup, notification routing, generated scheduling queries and backup/restore together. Renderers must never register alarms. A project row and a note embed always resolve to the same underlying owner.

## Projects and the Gantt view

A Project owns ordered Task references, dependencies, a planning mode and an optional project start date. The Task owns its entered dates, duration inputs and work status. Order controls display. Only an explicit dependency constrains another task.

| Entered dates | Display |
|---|---|
| Start and deadline | Inclusive planned window, one cell for a same-day window |
| Deadline only | Due marker |
| Start only | Start marker |
| Neither | Unscheduled row, still available for duration estimation |

Reject a deadline before the start. Overdue means unfinished after the local deadline date. Draw calculated intervals separately from entered dates and label forecast overruns. Preserve entered dates, reminders and completed work when recalculating. A task deadline is a target, separate from its estimated duration.

Show progress as completed Tasks over applicable Tasks. In GERT, keep hypothetical branches separate from actual work. Exclude explicitly skipped alternatives and label unresolved choices. A simulation never marks a task done or skipped. An empty project stays open.

## Duration and critical paths

Offer **PERT** for a fixed dependency graph and **GERT** for alternatives or repeat work. A project can remain a plain Gantt chart until the inputs are sufficient. Changing mode preserves its data. Explain incompatible branches or loops before switching to PERT.

### Common conventions

- Estimate elapsed calendar days. Keep fractional precision internally. Without a project start, display offsets from day zero. With a start, map offsets to local calendar dates and show the rounding convention.
- The baseline assumes parallel tasks can run simultaneously. Personal availability, weekends and resource leveling are outside the initial calculation. Show this assumption beside the estimate.
- Use explicit finish-to-start links. For the baseline, entered task dates are comparison targets. Show discrepancies instead of silently shifting the forecast or dates.
- A fixed duration is allowed. Missing duration is unknown. Zero is reserved for an explicit milestone. Identify incomplete inputs and withhold a whole-project result when they could change it.
- Label results as baseline forecasts. Completion alone gives no measured duration. A remaining-work forecast requires explicit actual or remaining durations and a calculation date.
- Calculate once per project revision and reuse the result across embeds. Reject stale results. Keep lengthy simulations cancellable and off the UI thread.

### PERT with critical path analysis

For each Task enter optimistic O, most likely M and pessimistic P, satisfying 0 ≤ O ≤ M ≤ P. Use the weighted duration **(O + 4M + P) / 6**. A fixed duration has O = M = P.

1. Validate all references and reject cycles. Connect independent starts and finishes to virtual zero-duration start and finish nodes.
2. Traverse in dependency order. Earliest start is the latest predecessor finish, or zero. Earliest finish is earliest start plus duration.
3. Project duration is the maximum earliest finish. Traverse backward from that finish to calculate latest starts and finishes.
4. Total float is latest start minus earliest start. Highlight every continuous longest path, including ties. A critical edge connects zero-float tasks where the predecessor’s earliest finish equals the successor’s earliest start. Use a documented numerical tolerance.

Show duration, earliest and latest dates, float and critical paths. This is the longest path using expected task durations. It is an approximation to expected project duration when uncertain parallel paths can exchange places. Report deadline variance separately from float.

**Example.** A and B run in parallel. C follows both. A takes 2 days, B takes 4 and C takes 3. The project takes 7 days. B → C is critical and A has 2 days of float. If A also takes 4 days, both paths are critical.

### GERT with bounded simulation

The proposed first version supports exclusive probabilistic choices, parallel work with an all-required join, merges of mutually exclusive alternatives, and bounded rework loops. Identify the successful finish and any failure exits. A merge waits only for the selected alternative. Reject ambiguous joins, unreachable finishes, invalid probabilities and unbounded loops.

1. Require outgoing probabilities for each exclusive choice to sum to 1 within a documented tolerance. Each loop has a visit limit and an explicit outcome at the limit.
2. Sample choices and durations locally. Use fixed durations or a documented three-point distribution, such as beta-PERT with weight 4. Record the model, random seed, trial count and limits.
3. Expand repeated visits into distinct occurrences in each trial. Compute the longest paths on the realized sequence of dependencies. Classify success, failure and truncated trials separately.
4. Show mean, median and 90th-percentile duration **among successful trials**, plus counts and completion rate across all trials. If no trial succeeds, withhold duration and criticality. Flag truncation because it can bias the estimates.
5. Show each task’s **criticality** as the percentage of successful trials where at least one occurrence is on a critical path. Count it once per trial, including tied paths. Show a representative realized critical path with its scenario. Different trials can have different paths.

**Example.** A 2-day preparation leads to either a 1-day review with probability 75% or a 5-day review with probability 25%. The possible totals are 3 and 7 days. Their theoretical mean is 4 days. Preparation is critical in every successful trial. The two review branches have theoretical criticalities of 75% and 25%.

## Implementation and acceptance

Reuse [the block renderer](../apps/planner/blocks.js), [block validation](../apps/planner/features.py), [the reminder editor](../apps/planner/reminder-editor.js) and existing storage and Android delivery paths. Keep live blocks, standalone records, dates, graph inputs and reminder identities in portable backups. Recompute forecasts after restore. Preserve old backups and inline checkbox semantics.

| Check | Pass condition |
|---|---|
| Editor compatibility | Existing notes, manual Save, Quick note, sharing and inline checkboxes behave as before. |
| Live views | Embed the same board twice and its Project in another note. Move a card and reopen all views. Status, progress and Gantt agree. A stale note save preserves the move. |
| Reminder ownership | Schedule from a project row, edit through a note and restart. One alert opens the correct Task. Test snooze, recurrence, denial, completion, deletion and restore. |
| Gantt | Test all date cases, overlapping tasks, invalid ranges, an overdue task and a forecast overrun. Recalculation changes no entered date or alert. |
| PERT | Reproduce the 7-day example and tied paths. Check O = 1, M = 2, P = 9 gives 3 days. Reject cycles and incomplete inputs. |
| GERT | Enumerate the two-branch example as a reference. Check seeded simulation against a declared sampling tolerance. Test loops, failed finishes, truncation and zero successes. |
| Mobile and offline | Use both full and inline views offline on Pixel 8 in English and Italian. Verify scrolling, screen-reader labels, tap alternatives, Back and backup round trips. |

## Method references

- [Carnegie Mellon University · Advanced Scheduling Techniques](https://www.cmu.edu/cee/projects/PMbook/11_Advanced_Scheduling_Techniques.html)
- [Project Management Institute · GERT analysis](https://www.pmi.org/learning/library/2019/04/07/15/21/gert-graphical-evaluation-review-technique-5716)

## Laptop access over the same Wi-Fi

**Requested behavior.** Tap **Connect laptop** in Planner on the phone. Pair a laptop browser using a two-digit number match and fresh fingerprint approval on the phone. The browser can create, read, update and delete personal notes, tasks and projects that the phone makes visible to it. The phone remains the authoritative store. This is temporary access for the owner, with no separate account or cloud sync.

### Pairing and disconnecting

1. Connect the phone and laptop to the same Wi-Fi network. Tap **Connect laptop**. Check Wi-Fi availability, supported fingerprint authorization and HTTPS setup. Explain a missing prerequisite and keep access off.
2. The phone displays its local HTTPS address. Open that address in the laptop browser; verify the trusted connection and tap Connect.
3. The phone accepts only one pending browser request. The laptop displays a two-digit one-time number; a separate 256-bit random challenge is held in its Secure, HttpOnly cookie. The phone shows the requesting laptop address.
4. Enter the two digits from your laptop on the phone, then authenticate with a fingerprint. The native approval must match the exact pending browser challenge and number. A mismatch, rejection or timeout grants no access. Disconnect and start again if the intended browser cannot claim the request.
5. The authorized browser opens Planner in the Notes section. The phone displays **Laptop connected**, session expiry and **Disconnect**. The laptop also offers **Disconnect**. Ending the session invalidates access immediately.

### Session duration and background access

**One browser session at a time.** After fingerprint approval, the browser can continue working while Planner is closed, another app is in use or the phone is locked. A second browser must wait until the current session ends or the owner disconnects it.

**Automatic disconnection.** The session lasts **60 minutes by default**, measured from successful pairing. Change the duration in **Settings → Planner → Laptop access → Session duration**. Activity, inactivity and reconnecting leave the expiry unchanged. Show the remaining time and Disconnect on both devices. At expiry, revoke the session, stop the listener and require fresh pairing.

**Proposed settings behavior.** Accept a positive whole number of minutes and offer Reset to 60 minutes. Save the preference on the phone and apply it to the next pairing. Show the current session’s expiry separately. The proposed 2-minute connection-request window and 1-minute approval window apply only before pairing.

**Background operation.** Give the phone’s session service ownership of the listener and expiry independently of the Planner screen. Provide a persistent connection indicator with Disconnect. Enforce elapsed time on the phone, including time asleep, and check expiry before accepting requests and committing writes. If the service loses session state or the phone restarts, require fresh pairing.

**Wi-Fi interruption.** Pause access whenever the paired Wi-Fi network is unavailable. The timer keeps running. Resume only for the same authorized browser on the original network before expiry. Keep the listener inaccessible on other networks.

### Desktop web version of Planner

**Required.** After pairing, open the familiar Notes collection in the browser. Use the same navigation labels, object-specific New command, icons, typography, themes, editor chrome, Save indicator, block picker, reminders and confirmation dialogs as on the phone, within the authorized laptop capabilities. Keep the same actions and their meanings across screen sizes. Adapt the layout to the available browser width.

Reuse the [Notes navigation](../apps/planner/collection-nav.inc), [editor](../apps/planner/edit.html), [Notes styles](../apps/planner/notes.css), shared controls and [visual rules](VISUAL%20RULES.md). Apply responsive styles to the shared views. Preserve the phone layout and keep browser access limited to authorized records and actions. The phone-only visibility controls stay on the phone.

**Proposed desktop layout**

| Area | Wide window | Narrow window or high zoom |
|---|---|---|
| Navigation and collection | Keep a collapsible collection pane beside the selected note, task or project. Preserve filters, selection and scroll position. | Show one view at a time with the familiar Back action. |
| Notes editor | Center prose at a readable width. Let wide blocks use the available editor pane. Keep manual Save and its status visible. | Reflow text and controls. Preserve the caret and unsaved edits when resizing. |
| Checklist and Kanban | Keep checklist rows compact. Show To do, In progress and Done side by side when they fit. | Switch to labeled status tabs when columns become too narrow. |
| Project Gantt | Keep task names visible while the timeline scrolls. Use the extra width to show more dates and dependencies. | Scroll dates inside the chart and offer the same accessible list view. |
| Embedded views | Show live boards and Gantt charts directly in the note. Size each to its own available width and offer Expand. | Keep horizontal scrolling inside the block. Expanded views return to the same editor position. |

Place remaining session time and Disconnect in the Planner header. Support mouse, keyboard and touch. Provide visible focus, keyboard access to every action and a menu alternative to dragging or long press. Ctrl+S or Cmd+S invokes the existing note Save action while editing. Resizing or collapsing the collection pane preserves the open record and any unsaved work.

### What the laptop can do

| Record | Browser behavior |
|---|---|
| Calendar | Browse the same filtered calendar and open visible records. Edit personal events if enabled. |
| Notes | Browse and search, create and edit with manual Save, insert live blocks and confirm deletion. Preserve unsupported blocks unchanged. |
| Tasks | Create checklists or boards, edit and reorder items, change status, manage reminders and confirm deletion. |
| Projects | Create and edit Gantt plans, add or remove Tasks, edit dates and dependencies, run PERT or GERT and confirm deletion. |
| Reminders | Use the same reminder editor and owner IDs. The phone schedules and delivers alerts, even after the laptop disconnects. Show the phone’s time zone when entering reminder times. |

Reuse the same renderers, validation, deletion rules and transaction handlers as the phone. Keep notes and task/project records independently revisioned. A stale update or delete returns a conflict and preserves the last committed version. Allow comparison or copying unsaved text before reloading. Show connection loss, disable writes and never automatically replay a mutation with an unknown outcome. On deliberate logout clear the displayed records and warn about unsaved edits before proceeding. Forced revocation always takes precedence.

### Phone-only visibility controls

**Hide from laptop browser** is a privacy setting on each Note, Task, Project and optional personal event. Set or clear it from the record’s menu on the phone. Show a **Hidden from laptop** badge on the phone. Hidden records remain usable on the phone, including their reminders. Only the phone can change visibility. An ordinary editable tag cannot grant access.

**Proposed defaults.** Records are visible unless hidden. Save the setting immediately, independently of note content and manual Save. Preserve it across restarts, new pairings, edits, duplication and backup/restore. For a new record, allow hiding before its first save. Explain inherited visibility on the phone.

| Hidden record | What the paired browser can see |
|---|---|
| Note | Omit the note, its history, attachments and reminders. Independently visible Tasks or Projects linked from it remain accessible without a backlink to the note. |
| Task | Omit the Task, its items, reminders, embedded checklist or board, Gantt row and incident dependencies everywhere. |
| Project | Omit its Gantt, embeds and member Tasks everywhere, including the Tasks collection. Showing the Project again restores access only to Tasks that are individually visible. |

**Proposed inheritance rule.** Hiding a Project also hides its Tasks for as long as they belong to it. Preserve each Task’s individual setting. On the phone, warn before removing a Task or deleting a hidden Project if that would make a Task visible. Offer to keep it hidden. Browser actions cannot detach hidden Tasks or change their effective visibility.

#### Enforce visibility on the phone

- Filter every browser read and write by effective visibility, including direct IDs, search, pickers, counts, previews, reminders, attachments, revision history, links and updates. Return the same response for hidden and nonexistent IDs. Reject attempts to set or clear privacy flags through the browser.
- Omit hidden blocks and references before sending a visible parent. Send no hidden title, ID, placeholder, count or cached preview. Calculate browser progress from visible records only. Withhold forecasts or critical paths that depend on hidden work. Never represent a partial schedule as a whole-project estimate.
- Apply edits to visible fields and items while preserving omitted blocks and relationships on the phone. Reject a destructive or ambiguous parent operation if it would change hidden work. Recheck access within the write transaction, including for stale tabs.
- Apply a visibility change to an active session immediately. Invalidate affected views and pending responses, stop attachment streams and clear affected content from connected tabs. Recheck visibility before showing data after reconnect. Previously viewed content, screenshots and downloaded copies cannot be recalled.

### Security and platform requirements

- **Separate network boundary.** Keep the [embedded runtime](../android/python/pea_runtime.py) on loopback. Add a temporary HTTPS listener bound only to the selected Wi-Fi interface and restrict peers to the local network. Stop it when access ends. A matching Wi-Fi name or reachable address does not establish identity. Explain guest-network isolation if connection fails.
- **Browser trust is a prerequisite.** Provision a certificate trusted by the laptop for the exact local hostname or address. Verify the phone’s identity during initial trust setup through an independent channel. Document renewal and removal. Never ask users to ignore certificate warnings or pair over plain HTTP. Choose and test the trust setup on supported browsers before shipping.
- **Pairing is separate from the session.** Generate a fresh 256-bit pending browser challenge. Keep it in a secure cookie, not in URLs, history or logs. The two-digit number is a human confirmation, never a bearer password. Accept a single browser claim per pairing window, bind native fingerprint and number matching to its exact challenge, and invalidate pairing after a mismatch. Competing browsers cannot redeem another browser’s approval.
- **Fingerprint on the phone.** Bind a fresh Android authentication operation to the pending challenge. Keep biometric data on the phone. A generic strong-biometric result can include another modality. If the implementation cannot enforce fingerprint-only approval, keep this feature unavailable and explain why. Do not silently substitute face recognition, a PIN or the existing sensor diagnostic.
- **Narrow authorization.** Issue a fresh, revocable, server-side session with a host-only Secure, HttpOnly, SameSite=Strict cookie. Enforce exact Host and Origin checks, CSRF protection, request limits and server-side expiry. Recheck authorization before committing a write. Keep the Android loopback cookie and native bridge private.
- **Explicit allowlist.** Expose only required Note, Calendar, Task, Project, reminder and scoped attachment operations. Exclude other apps, device controls, arbitrary file paths, bulk backup/restore and unrelated endpoints under the Notes API. Serve only necessary assets. Sanitize content and restrict external resources.
- **Laptop privacy.** Disable offline caches, service-worker registration, persistent browser storage of records and caching of authenticated responses for this origin. Clear rendered content on session end. Revocation prevents further access but cannot erase copies the user already saved.

### Acceptance checks for laptop access

| Scenario | Pass condition |
|---|---|
| Pairing | An authorized browser on the same Wi-Fi can connect. The two-digit code alone reveals no records. Expired, reused and raced challenges, mismatched numbers and canceled or unsupported fingerprint approval grant no session. |
| Transport and scope | An untrusted certificate blocks setup. Other network interfaces, unrelated APIs, cross-origin writes and the native bridge remain inaccessible. |
| CRUD and concurrency | Create, reopen, edit and delete each record type from the laptop. Verify changes on the phone. Conflicting edits and deletes preserve committed data. |
| Embedded views | A card move updates the live board and project progress. An edited dependency refreshes the Gantt and estimate in both views. |
| Notifications | A reminder created on the laptop fires once on the phone after disconnect. Editing it from an embed updates the same schedule. |
| Desktop UI parity | Compare phone and browser in the same theme and language. Verify the same New choices, editor controls, Save states, reminder dialogs and live blocks. Phone-only controls stay absent. |
| Responsive layout | At 1366 × 768 and 1920 × 1080, then in a narrow window and at 200% zoom, verify readable text, keyboard-only editing, visible focus and no page-wide horizontal overflow. Resize during an edit and preserve text, caret and selection. |
| Hidden records | Hide each record type on the phone. Check lists, search, direct requests, embeds, reminders, attachments, history and project calculations. Hidden data stays on the phone and the browser cannot change visibility. |
| Mixed visibility | Hide a Task in a visible Project and note. Edit visible content from the laptop and verify omitted relationships survive. Hide and show the Project and verify individual Task flags remain intact. |
| Live privacy changes | Hide an open record during a browser edit. Clear the view, reject a stale save or delete, and verify privacy survives reconnect, restart and backup/restore. Test that phone reminders still fire. |
| Session duration | Use the 60-minute default and a custom duration. Verify expiry from pairing during both continuous use and inactivity. Settings changes apply to the next pairing. Invalid input leaves the preference unchanged. |
| Background access | Leave Planner, lock the phone and continue browser CRUD. Verify a second browser is refused. The session expires on schedule even if the phone sleeps. |
| Wi-Fi interruption | Leave and rejoin the original network before expiry. The same browser resumes with the original time remaining. Other networks cannot access the session. No writes replay automatically. |
| Revocation | Test Disconnect from either device, expiry during a write and phone restart. Old credentials fail and a fresh pairing is required. |

### Platform references

- [Android Developers · BiometricPrompt](https://developer.android.com/reference/androidx/biometric/BiometricPrompt)
- [MDN · Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts)
- [OWASP · Session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

### Required collection submenus

All five phone/web Planner collections (Notes, Reminders, Calendar Events,
Tasks and Projects) expose exactly five visible secondary-row actions: New folder,
New object, Sort by date, Filter, Search. New opens only the current object editor. Folder browsing and pinned selection belong to Filter, not a duplicate action row. Folder ownership is per object kind;
the same folder name may exist independently in each collection. Existing
folders and assignments are retained by schema 8 migration.

Notes sort by last edit; reminders by scheduled time; events, tasks and
projects by start/deadline date, with undated records after dated records.
Pinned priority remains independent of date order. Named note filters are
explicit saved tag predicates, including conventional hashtag spelling;
they are backed up with Planner preferences, not stored as search history.
Task collections can select actual item states; task details can filter
visible items without modifying their workflow. Event filters distinguish
all-day, timed and recurring events; event search covers the Events list,
not only one calendar month. The existing calendar-source filter remains
separate. Existing authenticated laptop capabilities are not broadened
by this phone/web menu change.

### Open Note editor — approved command ownership

The upper editor header uses the shared Back, Save circle, Page actions
and Settings construction. Page actions contains note-level operations
only. The shared Settings screen hosts the editor's existing metadata
inputs and actual Boolean state; Pin, visibility and calendar-date
changes require a saved note. Folder and Tags remain part of the manual
Save transaction. Focus is session-local and can be reversed in Settings.
Opening and closing the menus does not persist the draft.

While editing body text, the lower writing accessory is one five-column
row: Block actions, Insert below, Undo, Redo and Dismiss keyboard.
Selected text uses two five-column rows: Bold, Italic, Strikethrough,
Highlight and inline web link; Underline, Inline code, Clear formatting,
Change block type and More selection actions. Underline and highlight
are validated inline marks, saved with the existing explicit Save.
The type picker exposes the textual blocks without offering destructive
media replacement. List indentation, column layout, block color and
document search remain contextual. Android's ActionMode stays alive
for selection handles but its native floating menu is replaced for
supported body selections; title and ordinary field menus stay native.
Copy, cut, paste and select all remain accessible from selection actions. The insertion
picker exposes local file, supported clipboard and URL image sources and
existing note-reference insertion where allowed. End-of-document insertion
remains available when not writing. Whole-document and multi-block
selection retain their distinct operations.

The laptop reuses editor-chrome.html and NoteBlocks, with the same save
indicator and writing toolbar. It exposes local Focus settings, not
phone-only property controls or previously unauthorized operations.
