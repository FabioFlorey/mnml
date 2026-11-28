# Local Apps

One loopback HTTP server and installable PWA on Android/Termux.
- /: application launcher
- /monitor/: device dashboard; API /api/monitor/status and /api/monitor/ping
- /rss/: category-based feed reader; /rss/settings/: subscriptions and preferences; API /api/rss/

- /media/: Media Editor workspace foundation; no editing features, storage or file permissions yet.

App modules live under apps/. Shared theme, styles, fonts and icons live under shared/.
Persistent RSS data is in data/ (not public). The server serves only explicitly listed frontend resources. It binds to 127.0.0.1:8000.
Service: local-apps (runit). Start/stop with sv up/down local-apps.
Old monitor API and asset paths remain compatibility aliases for previously open pages.
RSS refresh runs only while visible in the standalone PWA. The native Android build also supports scheduled background refresh. Regular expression rules require the optional Python regex package (bundled in Android).

## Notes
- /notes/: page list, folders, tags and search.
- /notes/edit/: native visual block editor, slash menu, formatting, images, video, links, subpages, autosave, local recovery and revision history.
- /notes/settings/: folder and template management, font size and native JSON backup/restore.
- /api/notes/: local API with SQLite storage at data/notes.sqlite3, outside public routes.
- Page content, formatting, media references, templates and revisions are structured JSON blocks. Search uses a derived text index.
- Deletion is immediate and permanent within the app; subpages are independent pages. Exported backups remain independent.

Run all automated regressions with python -m unittest discover -s tests.
After application changes, validate syntax and tests, restart local-apps, verify routes and APIs, then commit validated source to Git. Data and backups are excluded from Git.

### Reminder blocks
Add a Reminder block with a title, optional description, local date/time, repeat rule and enabled switch. The Reminders view shows overdue, upcoming, sent/completed and disabled reminders. The server checks every 15 seconds, persists delivery state in SQLite, and uses Termux:API notifications with open-note, snooze and completion actions. Native JSON backups include reminder schedules and delivery state. Duplicates and templates start with reminders disabled. Android may suspend the Termux process or delay notifications during sleep; this is not an exact-alarm implementation. Termux:API notification permission must remain enabled.

Reminder blocks display a compact tappable summary. The date calendar, 24-hour time, repeat settings, selected weekdays, end condition, notification offset and enable switch are only shown in the add/edit dialog; Cancel does not modify the saved reminder. Recurrence limits count scheduled occurrences, including missed occurrences.

The Notes interface uses a compact single-row header and contextual navigation. The editor keeps page actions, organization, insertion tools, history and document information in the page menu. Block handles appear on interaction, and image sizing and table expansion are block actions. List items expose secondary actions through their own menus. Routine save state is indicated by a small dot; errors remain visible.

RSS article cards and detail pages have direct monochrome icon buttons for native sharing, copying the original article URL, and saving a new native-block note. Sharing falls back to copying the URL when Web Share is unavailable; copying falls back to a selectable prompt. No external share scripts are used.

The root page always shows the app launcher. In a browser it also offers an install button for the single suite PWA, with browser menu instructions on demand. The install control is hidden in standalone mode. Only the home page advertises the manifest; its existing identity, root start URL and scope are unchanged.

### Local voice transcription

Use the text icon on a saved voice note to transcribe it on demand. The result
is an ordinary editable text block below the recording; the original stays
unchanged. New recordings request browser noise suppression, echo cancellation
and gain control, with 64 kbps Opus. Playback uses custom borderless play/pause,
stop and seek controls rather than the browser's default player chrome.

The optional native engine is outside this repository:
- ~/apps/whisper-local/build/bin/whisper-cli (whisper.cpp v1.8.4, CPU build).
- ~/apps/whisper-local/models/base-q5_1.bin (multilingual Base Q5_1).
  SHA-256: 422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898
- ~/apps/whisper-local/models/vad.bin (Silero VAD v6.2.0).
  SHA-256: 2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987
- FFmpeg in Termux PATH handles high-pass filtering, denoising, normalization,
  limiting and 16 kHz mono PCM conversion.

The protected local Notes API accepts the current note and audio asset IDs,
runs one transcription at a time on four CPU threads, and uses private
temporary files. No audio is uploaded externally. Keep the editor open until
the result arrives. Engine files are not included in Notes JSON backups.

### Phone Monitor retention

CPU, RAM, ping and connection history are volatile, capped at 15 minutes
and reset when the page is hidden, closed or manually cleared. The previous
localStorage history is removed when Monitor opens. Only UI preferences
persist. The backend keeps fixed-size recent samples in RAM, not a database
or history log; Wi-Fi details from a previous network are discarded.

### Permanent voice-note deletion

Confirming deletion of a voice note removes its attachment and references in
the current note and all revisions, without deleting independent text or
attachments with other IDs (including duplicated notes). Undo/Redo cannot
restore that recording. Minimal permanent deletion markers contain only
the attachment and note IDs; offline deletion intent is stored in IndexedDB
until the server acknowledges it. Open editors on the same browser origin
are notified and stale cache/draft writes are filtered. Refresh older
application tabs after upgrading. Offline deletion reaches SQLite on
reconnection; other disconnected browser profiles cannot learn of it until
they reconnect. An older imported backup cannot restore an attachment ID
deleted on this installation; exported backup files are not modified.

SQLite uses secure_delete and attempts a truncating WAL checkpoint after
each committed audio deletion. Free pages are reusable; no automatic VACUUM
or physical flash-erasure guarantee. An active transcription is cancelled
and its private temporary directory is cleaned up.
