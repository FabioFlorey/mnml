# mnml Android

This source snapshot builds the standalone ARM64 mnml Android package
(local.pea.preview), with embedded CPython 3.13, Chaquopy 17.2, SQLite and
local application interfaces. Termux is not needed by the APK. Existing
data and the development signing key are not included.

## Build
SDK 36 / build-tools 36.0.0, NDK r28c, Gradle 8.13, JDK 21, host Python 3.13.
Local SDK defaults to ~/.local/share/pea-android-sdk. Native source archives
and the x264 source checkout are stored under its downloads directory;
android/build-native.sh records the versions and checksums and builds the
five ARM64 engines. FFmpeg and FFprobe share the packaged `_pea.so` libraries.
Both offline speech models are extracted on first transcription. They are stored in android/native-models:
small-q5_1.bin and vad.bin. Model SHA-256:
- small-q5_1.bin: ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb
- vad.bin: 2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987

Run android/build-native.sh all, then android/build-android.sh. The latter
stages only tracked application files and the explicit models, builds and
verifies android/build/PEA-android.apk. Native build sources and archives are
retained locally; consult their original license files before redistribution.
The existing local preview signing key is retained outside Git. This is a
private development package, not a production release.

## Integrated
- Original Notes/RSS/Monitor/Media/QR interfaces and Python backends.
- Private SQLite databases and existing explicit Notes/RSS backup/import.
- Native system metrics, permission-gated camera, microphone and notifications.
- Document picker import and export; no broad storage permission.
- Local FFmpeg/ffprobe (H.264/AAC, libass subtitles), LibRaw, Whisper CPU models.
- Embedded yt-dlp/EJS and restricted QuickJS; YouTube interoperability still
  needs live testing. The JS runtime exposes no file/process/network API.
- NFC foreground reading and read-only Type 4 NDEF emulation (text, URL, email, phone, SMS, geo,
  vCard, Smart Poster), until stopped or the screen is left. Reads NDEF, barcode and MIFARE metadata
  when supported by the hardware. Supports writing and explicit formatting of
  standard NDEF tags; no emulation of scanned credentials.
- Local HTTP on 127.0.0.1:18764 allows TCP address reuse after restart and requires a per-process session cookie for all
  routes. WebView restricts navigation and resources to the local UI. Explicit
  user-initiated external links may open in a separate browser after confirmation.
- Internet permission supports RSS and requested remote media; no external
  analytics. Android backup is disabled.

## Cards and appearance (v0.4)

QR & Barcode includes a local card library: save a scanned or generated code,
create/edit cards manually, organize them in named folders, filter and search.
Deleting a folder moves its cards to Unfiled. Cards persist in app-private
WebView localStorage (up to 500 cards / 100 folders / 512 KiB); scanning alone
never saves a card. No network sync or backup export for cards yet.
Shared theme cycles Light, Dark, Monochrome; the monochrome UI is black and
grayscale without altering media content or barcode rendering.

## Navigation and barcode representation (v0.6)

Zero-prefixed EAN-13 and UPC-A share a bar pattern; scans default to EAN-13
without dropping a leading zero, with a representation selector for UPC-A.
Existing saved cards are not rewritten. Folder/card dialogs use shared HTML
controls; remaining legacy JavaScript dialogs are rendered as Android dialogs
without displaying a localhost origin. Android Back closes dialogs, stops
scanning and returns through application sections rather than browser history.

## Global appearance (v0.11)

The three built-in themes are fixed. Custom is available in the quick cycle
only when saved or when a wallpaper is imported. The cycle is Light, Dark,
Monochrome, optional Custom, Light. A themed RGB/hex dialog replaces the browser
color picker. Existing appearance preferences migrate into Custom (the current
legacy override, otherwise dark then light); previous palettes remain in local
legacy metadata until reset. Wallpaper is part of Custom, scoped to any subset
of launcher, settings and the seven apps. Visibility remains 5–30%. Images are
converted to bounded JPEGs locally. Removing Custom restores the default dark
theme and removes only appearance preferences. Eight editor-inspired base
palettes are available in the Custom editor. Selecting one changes only the
editable draft; Apply saves it into the existing Custom slot, keeping wallpaper
and its app selection. Built-in themes occupy a single row; the preset gallery
and custom editor are separate sections. Presets open a direct preview with
Apply/Cancel, and the wallpaper editor stages the image, opacity and app scope
until Apply. Cancel leaves saved appearance unchanged.

## Notes permissions (v0.10)

Reminder creation and the reminder list expose notification permission and
optional precise-alarm settings. Saving an enabled reminder requests missing
notification permission. Android microphone capture uses ordinary audio input
without voice-processing constraints, with a fallback to default input and
MODIFY_AUDIO_SETTINGS for routing. Base themes are directly accessible in
Appearance. No recording starts without an explicit Record action.

## Camera capture (v0.12)

Media Editor delegates photo and video capture to the Android camera activity
using an explicit user action and a scoped URI grant to a non-exported
capture provider. The captured file is imported from private temporary storage;
size limits are checked before import, camera grants are revoked on return,
and the temporary copy is removed after import or on cancellation/activity
cleanup. Video capture requests the configured duration and size limits (camera
apps may handle these hints differently). The browser version retains its
existing capture path. QR scanning and audio recording are unchanged.

## Media import and temporary storage (v0.13)

Links accepts complete public unencrypted HLS VOD playlists, MPEG-TS and
fragmented MP4 segments, and simple self-contained master variants. Every URL
is validated and downloaded through the existing public-IP-pinned HTTP client;
FFmpeg receives local files only. Live, encrypted, byte-range, discontinuous
and separate-track playlists are rejected. Imports have aggregate size,
segment count, time and dimension limits. Cancellation checks run during
network fetches and media subprocesses. Python temporary jobs use an exclusive
private directory removed at the next runtime start after interrupted jobs.
Native camera/export temporary files are cleaned after use and on activity
startup; the WebView HTTP cache is cleared on activity creation/destruction.
In-memory media editor sessions are released on page exit; Android backgrounding
is not equivalent to process termination. Explicitly exported files, note
attachments/history/drafts, cards, wallpapers and configured RSS caches persist.
No secure-erasure guarantee is made for flash storage.

## Games (v0.14)

Games is available from the launcher and shares global appearance,
wallpaper selection, offline assets and Android Back navigation. v0.15 adds
an offline falling-block Tetris game, with seven-piece bag, hold, ghost,
score, levels, touch/keyboard controls and automatic pause on backgrounding.
v0.16 renders flat blocks using only the active theme accent (including
previews) and muted ghost outlines. Board gestures: tap to rotate,
horizontal drag to move, slow downward drag to descend, quick downward
swipe to drop, upward swipe to hold. v0.17 removes desktop keyboard
shortcuts and movement buttons; gameplay is gesture-only.
v0.18 uses a compact HUD and viewport-sized board, with independent game
settings for speed, sensitivity, ghost, grid and hints. Tetris Projections
adapts the 14 projection formulas and 10×40 wrapping board from the supplied
Unlicense project, using PEA's shared game engine, gestures and theme.
v0.19 combines Classic and 14 map projections in one Tetris entry. Swipe the
projection selector or tap its label for a visual gallery. Map-to-map changes
preserve the current game. Switching between Classic and map rules starts a
new game with confirmation if needed. Every projection change pauses play;
resume is explicit. Settings are shared, with existing Classic settings used
first (or legacy map settings if absent). Best scores remain ruleset-specific;
selection is saved, sessions are not persisted.
v0.22 removes the outer board border and visible gesture descriptions.
Cylinder 3D adds an orthographically rendered 10×40 cylindrical surface
with a camera following the active piece and outlined rear cells. It shares
the map ruleset, controls, theme and scores; no new volumetric rules.
v0.23 uses one 10×40 wraparound board and gravity/scoring rules for all 16
views. Switching any view pauses the same session without restarting or
confirming. Classic uses rectangular cells to fit the full board into the
mobile viewport. Best score is shared (highest existing score retained).
v0.24 adds optional Cylinder tilt using Android gravity input (accelerometer
fallback). Neutral is calibrated on Start/Resume. Roll and pitch move the
camera only, not the game state. Sensor registration is restricted to active
foreground Cylinder play and stopped on pause, navigation and destruction.
v0.25 skips repeated Notes schema setup (database user_version), selects only
referenced attachments and copies duplicate blobs in SQLite, streams converted
HLS/YouTube responses and caps playlist receipt, and uses a lightweight RSS
background deadline query. Tetris coalesces active-play rendering per frame,
reuses cells/previews and filters small sensor movements before the bridge.
No extra permissions or network services are added.

## Live Notes transcription (v0.26)

Notes voice recording offers
optional live transcription using the same offline Whisper model and native
executable. The persistent worker receives two-second PCM frames, trims
silence using VAD and waits for natural speech boundaries, with a bounded
continuous-speech window and low-energy cuts on the PCM timeline. Decoded
intervals never overlap, so repeated words are not removed by text matching.
Language detection settles once enough speech has been captured. Text is progressively
displayed and may be edited before Save. Recording and playback do not wait
for Whisper; Save can explicitly keep an incomplete transcript. PCM windows
are held in memory; no temporary live audio files or transcript cache. Live
sessions stop on cancellation, backgrounding, inactivity or failure. Long recordings and saved transcription have no duration cutoff. A slow or
failed live session preserves the recording for explicit saving and subsequent
batch transcription. Recognition is approximate; speech
boundaries and language selection can still affect accuracy.

## Verification and limitations
Run the existing Python/JS/browser suites and android/tests/test_runtime.py
after staging. Native binaries have been exercised separately on the Pixel;
APK v0.3 installed on Pixel 8: cold restart, launcher, Notes/RSS opening and
text/URL NDEF emulation activation verified. Other NDEF formats compile,
but over-the-air interoperability has not been tested.
Camera, microphone, SAF, notification delivery and NFC require physical checks.
RSS uses persisted Android JobScheduler jobs (minimum 15 minutes; disabled\nwhen background refresh is zero), with Wi-Fi and charging constraints. Notes\nuses AlarmManager with optional user-authorized exact alarms, boot rescheduling\nand Snooze/Done notification actions. Android may defer background work; force\nstop prevents delivery until the app is opened again. No permanent background\nservice. External inline images and embedded external video are not migrated.
Some privileged system metrics may be unavailable on stock Android.
Import the existing Notes/RSS backups explicitly; no automatic migration or
destructive changes to the PWA. Keep the PWA operational until parity is confirmed.

Saved voice notes use the same persistent per-job Whisper/VAD worker as live
transcription, with eight-second input frames, short-gap phrase grouping and
adaptive audio context. The saved-audio button cancels an active request;
leaving Notes or backgrounding also cancels processing. The engine is released
after each job. Media subtitles retain timed SRT output with bounded decoding.

Android Notes supports long lessons: no configured duration or audio attachment
size cutoff. Five-second recording chunks are stored in the local browser
recording spool and recovered when the same note is opened again. Saving
commits the note and recording atomically into SQLite in 1 MiB chunks; audio
playback uses authenticated byte ranges and saved transcription decodes
bounded PCM directly from FFmpeg. Existing inline audio remains compatible.
Backups with streamed recordings include the optional note_audio_chunks
table; older backups without it remain importable. The ordinary note-text,
backup-file and available-storage constraints still apply. Recording and
transcription keep the foreground Notes editor awake, and stop/cancel on
backgrounding. No background microphone service is started.


## Whisper quality upgrade (v0.29)
Version 0.29 used whisper.cpp v1.9.6 and the multilingual Small Q5_1
model, replacing Base Q5_1. Model integrity is verified during staging.
The ARM64 engine targets the Pixel 8's dot-product and FP16 instructions.
Saved Notes transcription retains up to 20 seconds of a phrase, a larger
audio context, bounded preceding text context and a three-candidate beam;
live uses greedy decoding and longer speech-aware phrases. The live queue
allows up to 30 seconds of pending PCM; sustained overload still stops
live recognition without stopping the recording. The same model is shared
with Media subtitles. Accuracy takes priority over minimum latency.
The prior model/binary are retained locally for regression benchmarking,
not included in the APK. No user recordings were used in benchmarking.

## Large V3 Turbo trial (v0.30)
The v0.30 trial packaged multilingual Large V3 Turbo Q5_0
(574,041,195 bytes), checksum verified against the upstream GGML model.
The native engine remains whisper.cpp v1.9.6 with the existing CPU decoding
settings, streaming PCM protocol and shared Notes/Media model. No GPU backend
or additional model is packaged. The Small and Turbo model files are retained locally for comparison.

## Small model restored (v0.31)
Restores Small Q5_1 as the sole packaged recognition model. On the Pixel 8
CPU benchmark, Turbo took 50.90 s versus Small at 13.21 s for the same
11-second fixture, with zero word errors for both. The existing engine,
decoding settings, unlimited-duration recording and streaming support remain.

## NFC presentation (v0.32)
Tag information reports actual metadata and NDEF availability without policy
boilerplate. The emulation screen describes the read-only Type 4 NDEF mode
and its 60-second lifetime. NFC permissions, access boundaries, and protocol
behavior are unchanged.

## NFC read/write/emulate (v0.33)
Standard NDEF writing uses one explicitly armed write per scan, checks tag
capacity and writability, and verifies formatted-tag writes by reading back.
Replacing an existing message or formatting a tag requires explicit opt-in.
Read and emulation have no fixed timeout, keep the display awake only while
active, and stop on leaving the screen or backgrounding.

## NFC workspace (v0.34)
Continuous foreground scans keep the latest 100 results in memory. Users may
explicitly save tag information and complete NDEF messages into a local library,
inspect decoded and hex record data, edit supported record types, reorder/add/remove
records, and import/export binary NDEF files. Records that are not editable are
preserved as NDEF record bytes. Android may normalize NDEF framing on serialization.
The workspace supports messages up to 65,534 bytes and 512 records; Type 4
emulation retains its 2,048-byte limit and physical writes check tag capacity.
Non-NDEF tags retain technology metadata, not arbitrary memory dumps.
Active operations stop on pause/navigation, while the in-memory draft survives
document picker activity. Saved library data uses local WebView storage and is
not part of the server database backup; export messages separately.

## Hemisphere 3D (v0.35)
Tetris adds a spherical dome projection with equal-area latitude bands, pole
spawn, equator floor, wraparound longitude, front/rear horizon clipping and
the same optional native camera tilt as Cylinder 3D. Switching views preserves
the unified 10×40 game and pauses it.

## Flower Tower 3D (v0.36)
Adds a five-petal flared tower with a narrow waist and a level bottom rim.
The board wraps horizontally, retains normal downward gravity and line clears,
and uses the existing 3D camera tilt. All views share the same game state.

## RSS folder actions (v0.37)
Tapping a folder name opens its local action dialog: open, rename, reorder,
and delete. The count/chevron opens the folder directly. Category pages also
provide an options button. Deletion retains subscriptions and articles, moving
feeds to their parent category or Uncategorized.

## RSS filter alerts (v0.38)
Filter rules support literal keyword/phrase or case-insensitive regular
expression matching over local title, summary, available content and source.
Actions are Hide, Highlight and Notify. Newly downloaded unread matches
are queued after insertion and delivered locally through the separate RSS
notification channel; hidden articles are not notified. Stable article keys
prevent repeat notifications across refreshes. Permission and background
refresh settings are explicit; Android job scheduling is not exact. Regex
matching uses the bundled regex package with a 25 ms per-match timeout.
The previous rule schema and version-1 backups migrate automatically; the
transient notification delivery ledger is not part of portable backups.

## RSS translation, filter fields and clean links (v0.39)
Article pages offer explicit English/Italian website translation links through
Google Translate, opening externally; no article text is sent automatically.
Filter rules can target all text (legacy behavior), title, article text, link
or source. The Shorts preset fills a Link/Regex/Hide rule for review; watch
URLs and shortened video links alone do not identify Shorts. YouTube sharing
parameters including si are removed from stored/new/restored article links,
retaining functional parameters, original paths and fragments.

## General URL tracking cleanup (v0.40)
RSS strips known campaign, click and newsletter tracking query parameters
across sites, with extra domain-specific rules for social, media and shopping
links. Unknown parameters, destination IDs, fragments and authenticated/signed
URLs are retained. The list is bundled and works offline; no remote redirects
are followed to clean links. Existing article URLs migrate on opening the DB,
and the same cleaner applies to new and restored article URLs. This is URL
cleanup, not a browser-wide tracker blocker.
Reference: https://github.com/brave/brave-browser/wiki/Query-String-Filter
and https://github.com/AdguardTeam/AdguardFilters/tree/master/TrackParamFilter/sections.

## YouTube sharing identifiers (v0.41)
Strip both is and si from YouTube and youtu.be links; preserve is on other sites.
Reference: https://github.com/ClearURLs/Rules/issues/192

## NFC chip identification (v0.42)
Optional identification-only reader mode skips Android NDEF probing for
non-NDEF cards and bracelets. Both scan modes report chip family hints,
identifier byte length and unsigned decimal representations in both byte
orders. SAK hints are not exact chip identification. A detected chip without
NDEF is reported separately from an unreadable or undetected tag. This does
not add access to protected sectors or support for 125 kHz RFID.

## NFC public memory reads (v0.43)
Normal scans read accessible Type 2 discovery and declared user pages (or
known Ultralight user geometry), and standard ISO 15693 system information
and readable blocks. Output includes byte offsets, hex and ASCII, retains
partial reads and reports refused reads. Identification-only mode remains
quick. No keys are tried, no commands modify tags, and no unknown memory
geometry is guessed. Other chip families retain discovery/NDEF information.
Read protocol tests use simulated responses; physical tags are untested.

## Dice 3D (v0.44)
Games includes a local animated 3D six-sided dice roller, one to twelve dice,
individual values and sum. Random values use Web Crypto rejection sampling;
tumbling quaternions settle with the chosen face up. Tap or use the native
accelerometer's two-peak shake gesture. Sensor subscriptions exist only on
the visible foreground Dice screen; no samples are saved. The web version
uses device motion where available and always supports tap. Count and shake
preference are saved locally. Rendering is theme-aware and offline.

## Dice shapes and shared tray (v0.45)
Hold a die to select D4, D6, D8, D10, D12 or D20 independently. Convex
polyhedral meshes, theme-aware outlined faces and a tray grid are rendered
locally. D4 is top-vertex read; others read the top face. Fixed-step planar
circular collision envelopes transfer momentum between dice and bounce off
tray walls; this is an approximation, not a full rigid-body solver. The
unbiased random result remains independent of the animation and collisions.
Shape choices persist; tap and native shake controls remain available.

## Dice full rigid-body physics (v0.46)
Dice tray now supports one to four dice. Larger saved counts migrate to four,
retaining the first four shape selections. Cannon-es 0.20.0 (MIT, bundled
locally) simulates convex polyhedral contacts, angular velocity, gravity,
friction, restitution and rigid tray planes at 120 Hz. Render transforms
follow the solver, and results come from actual settled face/vertex
orientations, not predetermined random numbers. Random initial orientations
and velocities use Web Crypto; outcome distribution has not been certified.
Cocked throws retry up to twice. An interrupted or unsettled throw reports
no result. The launcher icon uses the shared muted game-icon style.
Vendor package: https://registry.npmjs.org/cannon-es/-/cannon-es-0.20.0.tgz
Integrity: sha512-eZhWTZIkFOnMAJOgfXJa9+b3kVlvG+FX4mdkpePev/w/rP5V8NRquGyEozcjPfEoXUlb+p7d9SUcmDSn14prOA==

## Dice wireframe and motion (v0.47)
Dice render only transparent wireframe edges and face pips. Rear edges are
dashed; the selected face's pips use the theme accent (D4 uses top-read
vertex pip groups). No rendered tray, background, floor grid, or shadow.
The gravity sensor drives a calibrated, bounded camera tilt independently
of shake-to-roll; it reuses Tetris's orientation handling. Peak acceleration
magnitude across the shake gesture scales initial linear/angular velocity
(0.7–1.7×); tapping uses a default throw. Both sensors stop outside the
foreground Dice page. Invisible rigid-body floor and walls remain.

## Dice / Coin selector (v0.49)
Tetris-style previous/next mode selector and selection dialog, with swipe.
Coin mode uses a single thin cylindrical convex rigid body with transparent
wireframe rim and projected H/T cap marks. Tap or shake to flip; measured
acceleration controls launch velocity and spin, calibrated tilt controls
the camera. Actual settled cap determines Heads or Tails; the result
mark uses the theme accent. Edge or wall-resting coins retry (up to four
retries); unresolved throws report no result. Switching mode cancels an
active throw, preserves dice count/shapes and stores mode locally. No
statistical fairness or physical-device performance certification.

## Chance and continuous throws (v0.50)
Chance precedes Tetris; Coin then Dice in its selector. Fresh preferences
start on Coin; existing chosen mode and dice settings are retained. The
existing internal route and storage key are unchanged. Each throw uses one
continuous physics world, with low-friction walls and higher dice/wall
restitution. Sleeping is disabled during throws. Quiet non-flat bodies get
bounded physical impulses in place, never a respawn or forced face. Other
dice remain in the world. Resizing changes the projection, not the active
physics coordinates. If a throw cannot settle in 18 simulated seconds,
its last pose stays visible with no result and a manual retry option.

## Directional Chance input (v0.51)
Native shake reports the strongest acceleration peak's gravity-corrected
vector, remapped to screen orientation. Swipe direction is projected back
onto the simulated floor, and measured gesture speed controls launch
strength. Directional throws start from the existing poses and apply a
common directional velocity with individual spin. Screen taps no longer
throw; the explicit roll button remains a keyboard-accessible fallback.
Long press still changes die shape. Physical sensor tuning is unverified.

## Coin settling assist (v0.52)
Slow floor-supported coins receive a symmetric cap-aligning torque,
with an inward force near walls to free leaning contacts. Already-flat
coins and airborne or fast-spinning coins are unaffected. Coin friction
is reduced and persistent stalls retain a bounded physical escape impulse.
No respawn, pose assignment or predetermined outcome. Outcome fairness
remains uncertified; physical device gameplay requires testing.

## Stronger Chance throws (v0.53)
Directional swipe and accelerometer launches multiply horizontal speed
by 2.3 and primary spin by 1.5. Upward velocity gains are 1.15 for coins
and 1.45 for dice. The measured strength and direction remain intact;
keyboard fallback, collision solver and settling assist are unchanged.

## Chance orientation and touch (v0.54)
Native shake recognition uses linear acceleration relative to the fused
Android gravity reading (low-pass fallback), not the raw accelerometer
magnitude. Both threshold and strength are gravity-corrected. The vector
is remapped to display coordinates for all four screen rotations; the
renderer maps screen direction through its current camera to the tray.
Identical screen-relative gestures should respond consistently upright,
flat or face-down. Browser fallback prefers gravity-free DeviceMotion
acceleration. Invisible hit targets suppress WebView tap highlight and
long-press selection, while retaining keyboard focus.

## 8 Ball (v0.55)
Chance adds 8 Ball after Coin and Dice. A transparent latitude/longitude
wireframe sphere uses a Cannon-es sphere body, with directional shake
and swipe launch, theme-aware reading window and tilt projection. After
settling, the answer is chosen uniformly from the 20 provided phrases
using Web Crypto rejection sampling. The result is a random toy answer,
not derived from sphere orientation or a simulated internal liquid die.
No typed question, network request, answer history or new dependency.

## Continuous Chance motion (v0.56)
Sustained shakes emit bounded directional pulses (160 ms minimum interval
after two initial peaks); ongoing motion uses a lower continuation threshold.
Repeated swipes and sustained drags also add momentum to the same physics
bodies. Every pulse resets the settling window; no result is published until
at least 720 ms without input and a valid physical rest. Velocity and spin
are capped to protect the contact solver. Additional upward kicks are
limited to bodies near the floor, avoiding indefinite airborne lift.
The view expands for high collision-induced rebounds.
8 Ball answers dissolve into
noise over 300 ms, scramble during motion and compose over 650 ms after
settling. Reduced motion skips text animation. Switching modes or leaving
the foreground cancels pending animations. Scramble glyphs use separate
visual randomness; final answers remain uniform and local.

## mnml branding (v0.57)
Visible app label, launcher header, web manifest and theme previews use
mnml. Launcher artwork is a centred black circular dot on a plain white
background, with adaptive, round and themed monochrome support. The
existing Android application ID, signing key, routes, database and
preference identifiers remain unchanged for an in-place update.

## Device-specific Monitor heading (v0.58)
Phone Monitor uses the runtime Android model name instead of a fixed
Pixel 8 title. The system section also shows the reported manufacturer
and device identifier. No marketing-name lookup or network dependency;
unknown model values fall back to Phone Monitor.

## RSS folder library (v0.59)
Manage feeds is one scoped library: navigate into a category or subcategory,
create a folder by entering only its name, or add a subscription to the
current folder. Root-level feeds default to Uncategorized. Existing feeds
can be moved with a single existing-folder selector; changing only the name
or folder does not fetch again or delete articles. Folder and feed options
retain rename/reorder/delete/refresh and health details. Filter rules and
OPML/backup remain at the root. The existing two-level schema, saved
subscriptions, article IDs, bookmarks and backup formats are unchanged.

## RSS reading gestures (v0.60)
Original, ENG and ITA links share the article header (video uses Original
only). Folder taps navigate and a 500 ms hold opens options, including the
current folder heading and management breadcrumb. Right click or Shift+F10
provides keyboard/desktop access. The reader shows the persistent Unread
only / All posts mode explicitly; a foreground shake selects Unread only
and refreshes local state, never changes read flags or deletes posts.
Chance's gravity-compensated detector is reused, with a reader debounce
and lifecycle gating. Saved and history views are not filtered by shake.

## Minimal RSS add controls (v0.61)
Icon-only plus opens the feed dialog directly in a reading folder or the
management library. The current category/subcategory is inherited; no
management navigation is needed for new subscriptions. Folder creation
and feed confirmation also use the existing icon-only controls.

## RSS chrome and workflows (v0.62)
Remove repeated tab headings and redundant sort labels, use an icon-only
unread/all toggle (closed/open envelope with active underline and accessible
mode), one parent-folder arrow, and video play symbols. Article title is
the actual heading; Original/ENG/ITA remain explicit. Management uses the
folder path as the visible heading; tap feed to edit, hold for its options.
Rule editor opens from a plus, with notification controls available in
the dialog and existing rules listed outside. Keep contextual menu labels,
setting meanings/units, error messages and destructive confirmations.
No storage or backend schema changes.

## Unified RSS reader (v0.63)
The root displays only top-level folders; each folder displays its own
subfolders and articles. Folder/plus controls create in place. Holding
a folder opens options, including direct subscriptions; editing/moving
feeds uses nested dialogs in the same reader. Legacy Manage URLs redirect
to their equivalent reader location. Feed names default to discovery
metadata; editing exposes the name and destination. Rules, OPML and
backup/restore are in RSS Settings, including notification permissions.
Lists automatically request the next 40 rows near the bottom, retaining
the manual more button for retry/accessibility. Article swipes left/right
navigate unread neighbors in the originating reader folder and sort order;
Saved and Search respect their filters, History uses the loaded order.
Navigation queries include the current read article as an anchor. Back
returns to the originating list. Optional auto_extract preference defaults
to off; when enabled opening uncached nonvideo articles requests public
article extraction once and leaves summaries available on failure. Existing
feed/article/bookmark data and the two-level schema remain unchanged.

## RSS add and data controls (v0.64)
Add feed exposes the optional name; blank or whitespace-only names use
the discovered title. The destination remains the current folder. Data
settings group OPML import/export and the backup/restore dialog trigger
on one icon-only row. No storage format changes.

## Monitor explanations and sensors (v0.65)
Hold a reading for its definition, purpose and contextual interpretation;
keyboard Enter/Space or context menu also works. Values are not graded
against universal health thresholds. The Sensors section enumerates
Android SensorManager TYPE_ALL and dynamic sensors, including distinct
instances and vendor-specific types. Continuous sensors request 5 Hz;
Android may choose different rates. Latest samples render once a second.
One-shot triggers rearm at most once per snapshot; event-only readings
show last-event age. No fabricated units for vendor values, and no
recording, storage or remote transfer. Sensor listeners and samples are
cleared on pause/navigation, and a pause icon disables them in Monitor.
Activity recognition is optional, requested only through the step-access
control; restricted sensors remain unavailable. GPS, camera, microphone
and privileged hardware telemetry are outside the SensorManager list.
Android references: https://developer.android.com/reference/android/os/BatteryManager
https://developer.android.com/reference/android/hardware/SensorEvent
https://developer.android.com/reference/android/hardware/SensorManager
