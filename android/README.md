# mnml Android — build and implementation guide

The standalone ARM64 Android package (local.pea.preview) includes embedded CPython 3.13, Chaquopy 17.2 and SQLite. Termux is not required. Existing data is not included or modified.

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
verifies android/build/mnml.apk. Native build sources and archives are
retained locally; consult their original license files before redistribution.
Version 1.00 uses the existing application identity and signing certificate for in-place upgrades. The signing key remains outside Git. The standard APK is non-debuggable; experimental runtime isolation flags remain disabled by default.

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
- Local HTTP on 127.0.0.1:18764 (isolated runtime pilot: 18765) allows TCP address reuse after restart and requires a per-process session cookie for all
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

## Focused Monitor and sensor inspector (v0.66)
Overview and seven focused sections replace the scrolling dashboard. Tap
overview tiles or the icon strip; Back returns to overview. Keep hold
explanations and stable reading rows during refresh. Internet latency
probes run only in Connection while explicitly enabled. Battery cache is
15 seconds to match system snapshots; CPU chart ceiling uses reported
cluster frequencies. SensorManager enumeration runs only in Sensors.
Group primary sensors by Motion, Orientation, Environment and Activity;
Advanced preserves duplicate, uncalibrated and manufacturer-specific
instances. Vector magnitudes and components, rotation quaternion angles,
and proximity values have appropriate units; vendor fields remain raw.
Tap a sensor for live components, metadata, interpretation and a signed
20-second trace for supported numerical sensor types. Native listeners
request 10 Hz; latest snapshots update four times per second (not a
full-rate recording). Trigger sensors rearm no faster than once per second.
Pause freezes readings and unregisters all listeners; resume starts a new
session and reopens the inspected sensor if available. Leaving Sensors or
backgrounding clears volatile readings and charts. Step permissions are
still opt-in. No new storage or remote telemetry.

## Monitor instruments (v0.67)
Ten focused instruments complement the raw sensor inventory: tilt-compensated
magnetic compass, magnetic field/delta, bubble level, quaternion wireframe
orientation, pressure altimeter, motion/G-force and sampled peaks,
environment, steps/activity, GPS and sound level. The selected tool requests
only its needed sensor types. The compass uses a north-referenced rotation
vector or the gravity/magnetic vector fallback, remapped for screen rotation;
near-vertical headings are suppressed. Barometric altitude is a standard
atmosphere estimate with a resettable relative baseline. Magnetic detection
is not a general-purpose metal detector.
GPS requires a separate explicit Start and precise Android location permission;
uses GPS_PROVIDER and GNSS status, not a network/geocoding service. Displays
fix age, uncertainty, ellipsoid altitude, speed, course and satellite counts
when supplied. No cached fix lookup or retained track. Audio requires explicit
Start and microphone permission. Native AudioRecord reads 16 kHz PCM in RAM;
only short-window RMS/peak dBFS and clipping flags reach the UI. No audio
files or upload. Optional reference calibration estimates unweighted SPL,
not calibrated dBA or a safety instrument. Stopping/backgrounding/navigation
releases GPS and audio; late callbacks are discarded. No automatic restart
of GPS/microphone on permission grant or foreground resume.
References: Android SensorManager, LocationManager, AudioRecord, and
MediaRecorder.AudioSource API documentation.

## Instruments (v0.68)
The former Phone Monitor is now Instruments. The sensor catalog is metadata
only: opening an individual sensor registers that exact instance, closing
it unregisters and clears its samples. Opening a derived instrument starts
only its needed sensor session; permission-gated tools start after Android
grants access. Background/navigation stop listeners, location and microphone
sessions. Returning to an open instrument starts fresh; explicit pause stays
paused. No measurement, audio, location, calibration or graph is persisted.
Live graphs use a bounded 20-second RAM-only window, separate units and gaps
for missing or wrapped angular samples. The compass uses a transparent raised
case, rotating cardinal/degree rose, north needle and short-path animation.
Vibration uses native linear acceleration samples for one-second RMS, peak
and observed sample rate. Spectrum analyzes 2048 PCM samples at 16 kHz with
a Hann window, reporting 72 logarithmic spectral bands and an interpolated
strongest component (not necessarily fundamental pitch). GPS adds a GNSS
sky plot; barometric vertical speed and cadence are short-window estimates.
Sensor request rates are hardware-dependent. No diagnostic certification.

## Separate Monitor and Instruments (v0.69)
Two launcher entries, independent HTML and controllers. Monitor retains its
existing /monitor/ route, device diagnostics and volatile charts; Instruments
uses /instruments/, opens to the twelve-tool catalog and provides a separate
raw sensor inventory. Only Instruments can request the measurement native
bridges. No monitor status or ping polling is performed in Instruments.
Shared reading explanations and chart primitives avoid duplication. Existing
wallpaper scopes including Monitor are migrated to both entries; each can
then be selected independently. No data or permission reset.

## Memory and spherical 8 Ball (v0.70)
The full-screen procedural noise overlay is replaced by a 32x32 pre-rasterized
texture painted with the background. WebView off-screen pre-rasterization
is disabled; Android background memory trim events release disposable
WebView memory cache without clearing storage. The Chance canvas is limited
to 1.5 device-pixel scale and approximately 600,000 backing pixels, and is
released to 1x1 when hidden. The 8 Ball window follows great-circle edges
on the sphere and is clipped to the visible hemisphere. It knocks out the
wireframe underneath without filling the whole sphere. Full answer text
fits into progressively wider rows inside the window; after physics settles
the visible sphere turns toward the reader for the cosmetic answer reveal.
The random answer and collision simulation are unchanged.
RSS list previews request at most 181 summary characters and 40 rows per
request. At most 120 cards remain in a batch; next/previous batch controls
retain access to all results. Full content and search/rule semantics are
unchanged. Media releases inactive preview canvases, filter thumbnails,
filmstrip decoders and player decoders, restoring the same source, edits
and playhead when returning. Original media and undo states are deliberately
retained; in-flight processing is not aborted just to reclaim memory.
These changes bound temporary allocations; Android's total proportional
memory and graphics accounting still depends on device and current workload.

## Codes and uniform background (v0.71)
The remaining raster grain is removed; solid theme backgrounds and headers
match, with optional custom wallpaper still retained. The former QR & Barcode
is Codes, retaining the /codes/ route and card storage key. Camera and image
scan start directly. The generator is content-first, with QR correction in
options and result actions only when a valid code exists. Tapping generated
or saved codes opens an enlarged white presentation using the original
canvas; linear barcodes default to 90-degree rotation in portrait, with
manual rotation and viewport fitting. Exported PNG pixels are unchanged.
Folders are navigated directly and new cards inherit the current folder.
Hold a folder or card (or Shift+F10) for contextual actions. Folder removal
still moves its cards to Unfiled. Root search includes all cards, and folder
search is scoped. Hidden generator previews are discarded and regenerated
on return. All existing formats and local library data are preserved.

## Codes presentation isolation (v0.72)
Fullscreen now renders into a separate temporary canvas capped at 1.5
million pixels. Rotation is rasterized rather than applied to the source
canvas; original preview and export pixels, DOM parent, style and layout
are untouched. Close, cancel, Back, page exit and background release the
presentation buffer and reset orientation. The original preview is still
released independently when its tab becomes inactive. Codes controls use
neutral theme colors, with the selected navigation underline retaining the
accent; fullscreen controls are black on white. Linear barcode cards have
a distinct barcode icon. Repeated open/rotate/close and actual rendered
EAN-13 decoding are covered by browser regression tests.

## Visual selectors (v0.73)
Codes uses a Tetris-style visual format gallery for generation and card
editing. All ten tiles show actual encoded synthetic examples, with current
selection indicated. Chance mode and die-shape selectors show static
wireframe previews of the actual coin, sphere and six polyhedral meshes.
The main mesh renderer is reused. No extra physics or sensor sessions.
Temporary gallery canvases are released on close, navigation or background.
Existing content, card data, game settings and roll behavior are preserved.

## Chance layout (v0.74)
Dice quantity is in the lower controls alongside shake; the top row is
reserved for mode selection. Quantity remains hidden outside Dice mode.

## Dice quantity selector (v0.75)
Four direct quantity buttons replace the native dropdown. The active count
is underlined; controls are disabled during a throw. Saved count and shapes
are unchanged.

## RSS scoped filter rules (v0.76)
Rules have General, Folder or Feed scope. General applies everywhere,
parent folders include descendants, subfolders match exactly, and feed
rules follow the subscription ID when renamed or moved. All applicable
rules combine; Hide suppresses matching highlights in ordinary reader
lists and prevents new notifications. Saved/history access remains intact.
Folder/feed IDs use foreign keys; deletion removes only the attached rules.
Existing rules migrate to General. Older backup rows lacking scope fields
restore as General; scoped backups preserve and validate their targets.
The settings rule editor uses in-app dialogs for all choice fields, with
three scope tabs and contextual Filter rules shortcuts from folder/feed
options. Existing rules can be edited. No new permissions or network calls.

## Studio (v0.77)
Media Editor is renamed Studio; routes, preferences and processing APIs
are unchanged. Empty image/video/audio workspaces expose file and capture
actions directly. Replacement and video audio extraction use the shared
context menu; the footer keeps undo/redo/save/close. Crop has a visual ratio
gallery with free, presets and explicit custom dimensions. Preview quality
and framing are inline selectors instead of native dropdowns. Actions use
neutral theme colors and active-tool underlines. Replacement, closing and
leaving with unsaved edits use themed confirmations. Image preview backing
pixels follow the existing quality budget, and inactive color tools drop
recomputable preview buffers. Source media, editing operations and undo
behavior are preserved. Video import retains its optional interval/audio
selection step.

## English / Italian interface (v0.78)
Global Settings offers English and Italiano. The selected language is a
local preference; English remains the default. Each app page loads a shared
offline translation catalog before controllers populate the UI. Static
labels, tool names, navigation, common dialogs, and many generated labels
and statuses are translated explicitly, while user-entered content, IDs,
URLs, stored data, code payloads and native sensor values stay unchanged.
Chance translates the 20 answer strings for display only. Current app
names/routes are retained pending naming review. This is initial Italian
coverage across the suite, not a fully audited translation: some extended
diagnostic help, generated messages, native notifications and lower-level
errors still fall back to English.

## App names (v0.79)
Monitor is now Device and Studio is now Media Studio, including the
launcher, headers, wallpaper settings and relevant dialog labels.
App names stay consistent across English and Italian. Routes, internal
IDs, preferences and stored data are unchanged.

## Export reliability (v0.80)
Native SAF copy succeeds only after destination close, not just flush.
The JavaScript export token is registered before the first chunk; page
exit cancels preparation, with native navigation as a second cleanup
path. Already-open pickers and destination copies finish independently.
Media Studio captures media identity, captions and filename before export
and only marks that snapshot saved. The save button prevents overlapping
exports in the same editor. Native confirmation and prompt labels follow
the selected language and native dialogs use the active palette. Android
controls retain their platform layout. Isolated Notes fixtures load the
real language helper.

## Consistent navigation and data management (v0.81)
Notes and RSS primary destinations have visible labels, with the shared
accent underline. Notes All/Pinned/Unfiled filters and counts live in the
list, not the destination bar. Folder/tag views keep their own scope.
RSS folders and current-folder headers use the shared ellipsis menu;
hold and keyboard context shortcuts open the same menu. Feed details
remain available through a visible ellipsis and hold. Folder rule
shortcuts use the actual stable folder ID. Codes uses a scan-frame icon
and visible Scan/Generate/Cards labels. NFC uses a near-field symbol
and Read tag, and a save icon for saved tags and messages. The magnifier
is reserved for search in these views. Notes and RSS both expose Backup
and restore directly in their own Settings; OPML is a distinct section.
Backup formats, recovery protections, and stored user data are unchanged.

## Instrument-first visual design (v0.82)
The compass symbol is shared by the launcher, Instruments tab and
Compass row. Launcher app glyphs use foreground color and navigation
arrows are muted. Opening an instrument focuses its stage, with Back
returning to the two-tab instrument catalog. Headline readings precede
the visualization, status and telemetry follow it. Compass housing and
fixed index are visible without data; the measured heading alone drives
the oblique dial and north tip. No guessed heading or needle is shown.
Paused readings are labeled and muted, resume clears old samples. Level
has a housing and target, with the bubble only on a valid gravity reading.
Orientation projects the actual quaternion with visible screen and top
markers, solid front edges and dashed rear edges. No-data orientation
is a neutral phone outline. Fix SVG hidden-attribute handling so graphics
really render. Spectrum and GPS have empty axes/sky outlines while waiting;
Vibration puts the measured 20-second trace first. Motion, vibration and
spectrum have distinct glyphs. Media Studio source tiles use visible
labels. The compass uses a deliberately fixed viewing angle; it is not
a phone-tilt-driven 3D simulation. Hardware measurements are unchanged.

## Instrument lifecycle and sample-driven traces (v0.83)
Foreground return leaves open instruments stopped; Resume is explicit.
An open raw inspector can reopen in stopped mode after foreground return,
without activating its sensor. The inventory remains passive. Permission
requests that background the activity also require Resume on return.
Native sensor, GPS fix/sky and audio window timestamps identify distinct
measurements. Traces record only new observed sample identities, retain
their actual sample time, separate series by source, break on missing data
and time gaps, and expire after 20 seconds. They sample the latest native
publication, not every hardware callback. Fixed physical scale floors
expand as needed and never shrink during a session. No data are saved.
Secondary charts, driver specifications and explanations sit in Details;
only primary traces render while Details is closed. Compass, Level,
Orientation, Spectrum and GPS keep their task-specific visuals. Italian
measurement-specific labels, cardinal directions and decimal separators
are independent of Notes document terminology. Extended sensor help may
still contain English.

## Classic Tetris and Chance spinner (v0.84)
Classic renders the complete 10 × 40 board with square cells. Other
projections and the engine are unchanged; fitting the full square-cell
board makes Classic narrower, especially on short landscape screens.
Button, swipe and shake throws use the displayed resting position and
orientation. The button supplies a random impulse rather than replacing
the visible pose; the 8 Ball uses its displayed reveal orientation.
Chance adds Spinner, a transparent numbered wheel with 2–12 equal
sectors, a fixed pointer, unbiased random outcomes and eased rotation.
Tap, swipe, shake or the keyboard fallback spin the wheel; repeated
input during a spin is ignored. Sector count and mode are preferences.
No rigid-body world or tilt subscription is used for the wheel.
Reduced motion reveals immediately; backgrounding cancels unfinished
spins and releases the canvas. No outcome history is stored.

## Measurement sessions and relative charts (v0.85)
Pause and foreground return keep the open measurement session in memory,
including altitude/magnetic references, accumulated activity steps,
calibration and recent traces. Resume requires explicit action, starts
a fresh native listener generation and leaves a gap in history.
Derivative and microphone calibration input windows restart; the actual
calibration offset is retained and applied only for the same input type.
Activity accumulates observed counter increases within active intervals.
The first reading after Resume establishes a new counter baseline, so
steps while paused are not reconstructed or counted. Azzera explicitly
resets supported session measurements; Back ends the session. No history
is written to disk. The 20-second chart windows still expire normally.
Altimeter uses an elevation-change trace with a zero reference instead
of a range-changing gauge. Raw pressure shows absolute hPa and a separate
relative chart, initially ±0.5 hPa, with a resettable opening reference.
Activity uses horizontal/vertical stair steps, not diagonal interpolation.
Rotation leads with inclination from horizontal; angles and quaternion
components are in Details. Italian sensor descriptions, measurement help,
labels, graph values and decimal calibration inputs are localized; native
identifiers and vendor text remain unchanged. Sound is digital dBFS unless
an applicable reference calibration enables an approximate SPL estimate.

## Points and experimental measurements (v0.86)

Points stores named waypoints, capture accuracy and time, and folders in
private SQLite. Stable UUIDs link from Notes; rename/move does not change
the reference. Save here collects a fresh GPS fix. Guide owns GPS and
magnetic heading together, uses Android distance/bearing and local
declination, and suppresses the arrow when heading is unreliable or the
destination is within estimated location uncertainty. Guidance is straight
line only, not a route or an arrival guarantee. Opening a linked point
keeps the Notes editor open. Notes backup now includes Points and saved
derived measurements. Older backups without these tables leave them
untouched; older app versions cannot read the extended archive.

Level Compare captures a signed slope from a stable gravity sample window
along a fixed phone edge, rejects rotation when a gyro is available, and
preserves the reference through pause/resume and reopening Level in the
same Instruments page. Its 0.2-degree alignment tolerance is provisional,
not measured repeatability.

Four additional foreground capture tools are explicitly experimental:
Room Decay (three accepted claps, 500 Hz and 1 kHz band T20 estimates),
Voice Hold (voiced duration and YIN pitch), Pulse (rear camera with torch
and regional periodicity agreement), and Breathing Tempo (60-second
front-camera capture with background-compensated block matching).
Unusable signals may be rejected. Raw audio and camera frames are not
saved. Derived results and optional traces are saved only on request.
Leaving capture stops the native session; late callbacks are ignored.
Synthetic estimator and mocked browser tests pass, but handset
accuracy, torch behavior, camera compatibility, acoustic input processing,
repeatability and agreement with reference instruments have not been
verified. Pulse and breathing are not medical or diagnostic tools.

## Measurement interface cleanup (v0.87)

Instruments now offers Room Decay, Pulse and Voice Hold under Measurements.
Removed Breathing Tempo capture, its front-camera path and motion estimator.
Existing breathing results remain read-only in Saved measurements, including
backup compatibility. Removed repetitive warning banners and the experimental
label from measurement screens; capture prompts, signal quality checks and
actual result units are unchanged. New saved results contain method/input
quality flags; legacy experimental flags are accepted but not displayed.
No new physical handset testing was performed for this UI cleanup.

## Points inside Instruments (v0.88)

Points is reached from Instruments, beside GPS; no standalone launcher or
wallpaper entry. The existing /points/ route, SQLite data, note UUID links
and backups are retained. The Points page inherits Instruments wallpaper
and Back returns to Instruments. Guide always displays a compass housing.
The compass rose follows magnetic heading before a location fix and true
north when fresh declination is available. The destination arrow appears
only with a fresh fix and usable heading, using short-arc rotation. A
gravity/magnetometer fallback is collected alongside the preferred
rotation sensor during guidance. Unreliable heading or Nearby hides the
arrow, not the housing. Save here still uses GPS alone. No handset
validation was performed.

## Full-screen Points guidance and precision (v0.89)

Guide and Save here replace the visible page content rather than opening
a modal. A linked point temporarily hides the Notes editor without
recreating it; Back restores its draft, focus and scroll position.
The compass is centered in portrait and placed beside the readout in
landscape. Heading uses both screen axes from the full quaternion (or
gravity/magnetometer frame), rather than projecting the screen top alone.
Flat, upright, intermediate tilt and all Android display rotations are
covered by synthetic tests. A nearly inverted frame can be ambiguous.

Point sessions request GPS at 500 ms and, where supported (Android 12+),
the framework fused provider with high accuracy and no batching. The
app adds no Play Services dependency or external location API. Guide may
seed from a <=2-second cached fix with <=10 m reported accuracy; Save
requires a fix captured after the session starts. Live candidates expire
after 3 seconds, are selected by reported accuracy and recency, and
are not averaged across a moving path. New point saves require <=10 m
reported accuracy in both UI and backend (backend also checks capture
time). Guidance waits for the same accuracy limit, shows combined
uncertainty, and identifies older, less accurate targets. Android's
reported accuracy is an estimate, not guaranteed position error.
Position acquisition time and actual accuracy remain handset-dependent;
no physical acquisition-time benchmark was performed.

## Magnetic localization (v0.90)

Instruments adds a single-dipole inverse localization view. Save the
printable SVG reference, measure the black square (50–200 mm), and keep
it fixed above the scan region. Move the rear camera around it at two
heights, holding a consistent attitude and pausing briefly at each
position. The marker supplies metric scale and a camera pose; the
magnetometer supplies three field components and the IMU gates motion.
The camera must expose calibrated intrinsics and lens pose. The tool
rejects saturated, stale, unstable, duplicate or untracked observations.
At least 24 distinct positions and adequate 3D coverage are required.
A bounded variable-projection least-squares fit estimates source XYZ,
dipole moment direction and constant background field. Held-out residual
and local ambiguity checks reject poor or unresolved fits. Strong/moderate
fit describes model agreement, not a calibrated probability. The unknown
camera-to-magnetometer lever arm can shift the camera-referenced position
and depth. This is a controlled single-source scan, not freehand visual-
inertial SLAM. Native capture runs only in the foreground, without torch
or persistent frame storage; scan data is volatile. Synthetic metric
marker and inverse-model tests pass; handset accuracy and camera
compatibility have not yet been measured.

## Guidance, measurement views and bottle spinner (v0.91)

Points guidance emphasizes a solid destination arrow and signed turn
instructions (left/right, turn around or walk straight within 12 degrees).
It retains the heading and location quality gates. Pulse, Room Decay and
Voice Hold, including saved results, now use dedicated Instruments views
instead of modal dialogs. Pulse includes a fingertip placement schematic.
Magnet finder shows magnetic magnitude before Zero and signed magnitude
change afterwards, with a matching primary trace and short sweep prompt.
Magnetic localization still requires the metric camera reference; its
100 mm default marker size is in Details. The source fit is unchanged.
Chance Spinner now renders a rotating bottle, with a uniformly sampled
continuous screen-relative angle, no numbered sectors or slot count.
Existing mode preferences survive; old sector-count preferences are ignored.
Physical heading and magnetic-source accuracy remain unmeasured.

## Instrument toolkits (v0.93 source)

One catalog entry per measurement purpose. Navigation groups Compass, GPS
and Points; the existing waypoint route and Notes links remain intact.
Level groups Absolute, Compare and 3D orientation, retaining the relative
reference when changing modes. Motion groups Acceleration, Rotation and
Vibration. Acoustics groups Sound level, Spectrum and Room Decay. Voice
groups Hold and live Pitch, using the existing YIN estimator with a bounded
50–500 Hz reading and recent-frame agreement. Environment groups Light,
Proximity, Temperature and Humidity. Magnetics retains its four modes;
Altimeter, Activity and Pulse remain independent. Switching modes closes
the previous capture; the selected native sensor set excludes unrelated
sensors. Camera and explicit acoustic captures require Start. Existing
saved measurements and backup formats are unchanged. Source/browser and
host estimator tests are independent of APK packaging. APK compilation
and handset testing for this revision have not been performed.

## Heart / Cuore (v0.94 source)

Mechanical Heart phase one adds a foreground, hands-free accelerometer/
gyroscope capture with three seconds of settling and 30/60/120-second
recordings. It requests physical sensors at 200 Hz, no batching, and
records integer nanoseconds relative to one monotonic origin. A dedicated
handler thread delivers ordered, bounded chunks; leaving the view,
locking/backgrounding the activity or switching instruments cancels
the session. No microphone, camera, speaker or vibration is used.

A local Web Worker calculates effective sampling rate, jitter, estimated
missing samples and clipping; resamples only within valid intervals;
masks motion using robust 0.7–5 Hz energy thresholds; and independently
evaluates three axes of each physical sensor in 7–30 and 10–40 Hz bands
(adapted to measured bandwidth). The order-2 Butterworth prototype is
transformed into two SOS and filtered forward/backward with reflected
padding and discarded edges. Its frequency response is tested against
SciPy. Squared/fourth-power envelopes, ACF, Welch spectral evidence,
automatic template selection, sliding NCC, competing-period checks and
one-to-one family matching produce a quality-gated average BPM. The
reference family supplies the intervals; no missing beat is synthesized.
At least 15 seconds of eligible intervals is required. Only detected
mechanical events, mean interval and signal agreement are reported.

The detector is an independently implemented adaptive first pass, not an
exact reproduction of AutoTempMatch. It does not yet include multiple
template families, trained HMM/HSMM, dynamic local-rate sequence decoding,
ECG-calibrated uncertainty, validated variability, microphone PCG or
mechanical–acoustic synchronization. Alternating strong/weak beats can
be rejected. Motion thresholds and periodicity gates do not establish
cardiac origin in arbitrary external vibrations. No public physiological
dataset or physical ECG comparison has been executed.

The dedicated view shows a placement diagram, countdown, rate and separate
SCG/GCG waveforms with gaps and detected beat markers. Completed captures
remain in memory until a new capture or leaving the view. Explicit Export
recording writes a JSON file through the existing local document picker
with raw timestamped rows (physical units), diagnostics, configuration,
processed waveforms and interval validity. There is no automatic raw-data
persistence, SQLite history or audio storage in this phase. The filter
and capture engine have synthetic/host and Chromium workflow tests;
HeartCapture compiles against the Android SDK, but the complete APK has
not been rebuilt or tested on a handset.

## Heart toolkit and bounded capture memory (v0.95 source)

Heart / Cuore is one catalog entry with Mechanical (SCG/GCG), Optical
(existing fingertip Pulse) and Acoustic (PCG listening) tabs. Switching
modes stops the old capture and discards its unsaved result. The optical
mode retains the existing estimator, permission flow and explicit saved
measurement format. Old Pulse results remain accessible from the library.

Acoustic uses the existing native microphone executor, requesting mono
48 kHz PCM and UNPROCESSED when the device reports support. Following a
three-second settling period, it records 30 seconds; streamed 20 Hz
high-pass and cascaded 500 Hz low-pass filtering precede decimation to
8 kHz, with a further 250 Hz low-pass for a 50 ms RMS energy envelope.
The listening buffer is bounded to 480,000 PCM bytes and 600 envelope
bins. Playback is available only after capture has ended. Explicit WAV
export saves the filtered audio; full-rate PCM is not retained. The blob
URL and audio element source are released on exit/mode change; playback
pauses when backgrounded. No acoustic BPM or S1/S2 timing is inferred.

Mechanical raw rows are packed into Float64Array buffers with exact
relative integer nanoseconds and physical values. The worker takes
ownership through transfer lists. Unselected candidate envelopes and
waveforms are discarded. Results retain min/max display bins (about 500
per sensor family plus segment boundaries) and detected events, rather
than full processed waveforms. The raw sample buffers are dropped by
default after analysis; an explicit pre-capture checkbox retains them for
optional export. Export format mnml-heart-2 preserves physical units and
row columns, with raw rows present only when requested. Default 30-second
capture preallocates 633,600 bytes of raw typed buffers in total at the
requested rate; buffers can grow on higher achieved rates, bounded at
60,000 rows per sensor. These are buffer sizes, not measured process RAM.

Host acoustic filter, mechanical regression and browser lifecycle tests
cover the new paths. Android capture classes compile against the SDK,
but no APK build or handset measurement has been performed. PCG is an
independent listening mode, not synchronized mechanical-acoustic fusion;
heart-sound quality and cardiac origin remain dependent on physical
coupling and device hardware.

## Communicator (v0.99 development — memory-only)

In Instruments, choose Communicator → Bluetooth → Join Everyone. The radio network
supports independent rooms without reconnecting. The room directory uses the same flat rows, icon tabs, and theme-aware dialogs as RSS. Tap a room to open the full conversation; Back returns to the directory without ending the session. Returning to the Instruments menu also retains the live session in RAM, including drafts and messages; leaving the page or backgrounding wipes it. The All, Private, and My groups tabs filter the directory. The latter hides Everyone, private conversations, and pending invitations; it never exposes unjoined groups. The filter is not saved:

- **Everyone**: any nearby compatible installation can join. Messages
  use a fresh, session-only OpenPGP signing identity and pseudonym.
  All message bytes are encrypted on each Bluetooth hop, but Everyone
  is intentionally open: any participant (including a malicious participant
  or active relay) can read public-room messages.
- **Private**: one independent 1:1 conversation per reciprocally
  NFC-verified contact. The two endpoints generate fresh temporary
  OpenPGP keys every session, and use signed recipient-specific
  OpenPGP AES-256-GCM AEAD envelopes with wildcard recipient identifiers.
  Other relays cannot decrypt the private message or signature.
- **Private room**: create a room with zero to seven NFC-verified contacts.
  The owner can invite additional contacts from inside the room after an NFC exchange.
  The creator sends signed and separately encrypted invitations carrying
  an independent random 256-bit group key. Guests explicitly accept.
  Group-specific temporary Ed25519 keys sign messages within AES-256-GCM
  group ciphertext; group pseudonyms are distinct from the public
  pseudonym and temporary NFC contact fingerprint. A group secret
  holder can create a new pseudonym; it is not a permanent identity.

### NFC and session lifetime

One phone shares its temporary contact public key via NFC HCE, and the
other reads via ISO-DEP. Compare the full fingerprints, confirm within
60 seconds, swap roles and tap again. No persistent contact identity
or trust is carried between sessions. The creator of a private room must have reciprocally touched each invited
participant; guests need not touch one another. Adding a contact preserves
the existing room ID and key, and sends authenticated roster updates to
previous invitees. Newly added members can decrypt retained room history;
only the owner can issue recognized membership updates. Leaving a group or removing a contact is local,
not a remote revocation; create a fresh group without an excluded
participant.

Communicator does not write chat text, drafts, room membership,
contacts, private keys, public-key trust, identifiers, packet caches,
or message IDs to any file, database, preferences, browser storage,
clipboard, backup, or network service. The old v0.96/v0.97 development
identity wrapping key and exactly the legacy Communicator files and
their atomic-file remnants are deleted on startup. A cleanup failure
blocks Communicator rather than restoring or generating stored identity.
Other application modules' data are untouched. All session state is
held in Java/native-library and WebView process memory, cleared or
released when leaving the Instruments page, backgrounding, ending the session, or after
one hour. A new session requires a new NFC touch. Chat content and
invitations expire after 15 minutes; signed timestamps impose a 15-minute
past and two-minute future acceptance window. Devices need reasonably
synchronized clocks.

The Communicator window requests Android FLAG_SECURE to suppress
screenshots, screen recording and recent-app previews. WebView form
saving/autofill are disabled; the composer disables spellcheck and
autocomplete, requests IME_FLAG_NO_PERSONALIZED_LEARNING, and suppresses
app-level copy/cut/paste/drag actions. These measures are best effort:
a third-party IME, privileged OS, accessibility service, external
camera, compromised device or forensic memory capture is outside the
app's control. Java/WebView managed memory cannot be guaranteed to be
immediately physically overwritten. Deleting legacy files and the
Keystore key does not guarantee erasure of independent backups or
copies from prior versions.

### Encrypted radio transport

All traffic, including Everyone messages, public keys carried in public
messages, signatures, and private or group packets, is wrapped on every
Bluetooth hop using fresh X25519, transcript-bound HKDF-SHA-256 and
separate directional AES-256-GCM keys. HMAC key confirmation uses a
separate derived key. Directional sequence numbers determine unique
nonces and prevent link replay; encrypted lengths are padded to
256-byte buckets. The public discovery service UUID and ephemeral
X25519 public values are not secret. The radio handshake is deliberately
open and unauthenticated to support Everyone, so passive sniffers
cannot read packet contents, but active man-in-the-middle peers can
join or intercept open-room traffic. NFC-verified private messages
and touched group ciphertext remain end-to-end protected from
nonmembers. Traffic timing, approximate sizes, Bluetooth metadata
and physical presence remain observable. Android controls addresses.
Absolute anonymity is not guaranteed.

The relay cache holds up to 24 public and 24 protected packets;
history is capped at 48 messages per room and 256 total, with a
2048-packet session replay budget, seven temporary touched contacts,
eight groups, and 320 UTF-8 bytes per message. Delivery is best effort,
without receipts. A new session has no old private keys or group
secrets, but recently captured public messages can be replayed within
the signed timestamp window. Compromising current keys exposes
current session ciphertext; there is no per-message ratchet.
Open networks are subject to jamming, flooding and active relay
attacks. This is a custom application protocol, not Bluetooth SIG Mesh,
and not independently audited. All devices must use this new wire
protocol. The rest of mnml continues to store its own unrelated data.

The v0.99 interface uses Tetris-style carousel/gallery selectors,
a room directory with in-memory previews and unread counts, and
compact incoming/outgoing message bubbles. The chat interface uses compact controls, with a session lifetime notice before joining. Android notifications are optional
(permission requested before joining) and only for received direct
messages when that chat is not visible during the foreground session.
The notification contains a generic title only, no contact, room
identifier, or message body. It is cleared on session end or app
backgrounding and times out after one minute. Android may retain
generic notification history and channel settings independently of
Communicator. No background radio or persistent service is used.

The attachment picker and voice recorder use only session memory for
Communicator content. Images are resized and re-encoded as JPEG; audio
and video imports must fit the 48 KiB limit and a supported container.
Voice recording uses a supported browser audio encoder (preferably
Opus), requests microphone permission explicitly, and stops after
10 seconds or before the attachment byte budget is exhausted. A
completed recording can be previewed, discarded, or sent. Cancellation,
session termination and ordinary backgrounding stop the recording and
release its stream. A controlled system picker or microphone permission
handoff suspends radio exchange and may preserve the volatile session
for up to 60 seconds; late callbacks cannot resurrect a cleared session.
Imported files can contain source metadata; audio/video imports are not
transcoded to strip it. Device/OS-managed memory and permission state
are outside the application's guarantees.

### RSS multimedia reader

RSS and Atom article content now uses bounded, typed text/image/audio/video
blocks rather than raw publisher HTML. Media RSS and RSS/Atom enclosures
are included; inline images retain their relative positions and use the
existing compressed image cache and Images preference. Existing RSS
database and backup rows migrate without losing saved items; refresh old
feeds to populate media metadata that was previously discarded.

Direct media plays through local, borderless controls after explicit
Play, with no autoplay or publisher scripts. The local media endpoint
accepts only keys from stored articles and uses public-IP-pinned,
bounded HTTP(S) fetches. Byte ranges are limited to 4 MiB each; origins
without range support must return a file no larger than 32 MiB. Media
compatibility depends on Android WebView's decoders and the publisher's
server. YouTube references open externally; arbitrary embedded players and
provider-specific authentication are not supported.

Adaptive HLS (.m3u8) and MPEG-DASH (.mpd) manifests, including MIME-only
enclosures, open the in-app Android Media3 player on explicit Play.
The player supports live and on-demand playback, adaptive bitrates,
and a compact borderless play/pause, stop and seek bar. Direct HTTP
adaptive streams are not supported; manifests and their resources must
use public HTTPS. All requests use an isolated public-IP-checked HTTP
client, with bounded redirect count, no cookie jar, no proxy, and no
download/offline cache. Leaving the article or backgrounding releases
the player. The browser-only version offers the original stream link.

For authorized Widevine playback, choose the gear icon on the stream
row and enter the provider's HTTPS license URL. The Android MediaDrm
and Media3 license exchange handles encrypted DASH and supported
fragmented-MP4 HLS; there is no decryption or rights bypass, offline
license storage, or provider-specific credential/login handling.
The license server must grant the device permission. Other DRM
schemes, provider-specific access workflows and unsupported codecs
are not implemented. License URL is not stored by mnml.


### Isolated runtime retirement pilot

Build the native exec guard with `android/build-native.sh guard`, then build with both `-PmnmlRuntimePilot=true -PmnmlRuntimeRetire=true`. Neither flag is enabled by default. The pilot package and HTTP port differ from production. Scheduler callbacks remain native and bind the runtime only for the operation; after all bindings and admitted work drain the private runtime can retire. For synthetic instrumentation only, install the isolated pilot with notification permission and allow its exact alarms, then run `adb shell am instrument -w -e schedulerPilot true local.pea.preview.runtimepilot.test/local.pea.preview.StreamSmokeInstrumentation`. See the release notes for remaining hardware and interoperability limitations. Do not activate production isolation or change production origin until migration and release gates pass.


### Mixed soak and isolated legacy upgrade fixture

For the isolated retirement pilot only, the instrumentation runner supports `-e concurrencySoak true -e soakRounds 100 -e soakGroup 50 -e soakOsJobs true` (100 revisioned Notes/FFmpeg/RSS cycles, real empty-feed JobScheduler callbacks and runtime retirement between groups). This is synthetic stress, not production network traffic.

Prepare the source-derived v0.100 fixture using `python3 android/tests/prepare_legacy_upgrade_fixture.py /path/to/legacy/mnml /path/to/new/output` (Python with tarfile data filtering). The helper requires the exact v0.100 commit, generates and verifies synthetic legacy DBs/backups, stages only application sources, changes package identity/port to runtimepilot/18765, and reuses pinned current native engine/model assets. Build the prepared directory's android project with assembleDebug and assembleDebugAndroidTest. On a dedicated test device, install the isolated legacy app and test APK, run instrumentation with `-e upgradeSeed true` then `-e upgradeSeedVerify true` (both must pass). Install-replace with the current retirement pilot and its test APK (do not clear app data); run `-e upgradePilot true`. All package identities must be local.pea.preview.runtimepilot and its test package; never run the upgrade fixture on production. Remove only the synthetic packages after testing. No actual legacy production binary/data or downgrade test is implied.


### Repeat profile, media stress and host rollback

On an idle dedicated test handset, install only an isolated retirement pilot and matching test APK. The runner accepts `-e foregroundProfile true` for six-route combined package PSS, natural retirement and Device reopening; keep-awake is scoped to the test Activity. Compare retained pilot builds with identical instrumentation and fresh isolated installations, and exclude samples taken after focus loss. Instrumentation PSS must not be directly compared with shell-only measurements. Use `-e notesRecovery true` for the synthetic physical Notes recovery suite.

Run `python3 android/tests/prepare_media_stress_fixtures.py` before building androidTest to generate public speech and synthetic video/DNG test-only assets. `-e mediaStress true` validates real media export, cancellation/retry, RAW, speech and parallel public HTTPS feed refresh. The default StreamSmokeInstrumentation run tests public HLS/DASH/Widevine playback. These tests are isolated-pilot only; do not install them over production data.

After staging current and v0.100 application sources, run `node android/tests/production_origin_rehearsal.mjs /path/to/legacy/android/build/generated/pea/python` on a host where port 18764 is unused. It creates a disposable Chromium profile and synthetic SQLite data, switches staged backends at the real production origin, recovers drafts, verifies OPFS/localStorage and rolls back. It does not connect to a phone or operate on a real user database. This historical rehearsal is not a new physical production upgrade test. See the release notes for current validation and remaining limitations.


### Physical acquisition and extended media regression

On an idle isolated runtimepilot installation, `-e hardwareSmoke true -e hardwareDenied true` verifies actual Android Back and denied permission paths with no runtime grants. Grant only CAMERA/RECORD_AUDIO to the synthetic pilot for `-e hardwareSmoke true`; it checks accelerometer samples/stop, microphone scalar sampling/release, and optical camera frames/release, emitting aggregate results only. It does not validate over-air NFC or Bluetooth/Morse exchange. Stop testing when the user needs the handset.

`-e mediaStress true -e mediaPairs 3` runs six 60-second video exports plus 12 public RSS refreshes at 15s intervals, cancellation/retry, RAW and speech. The mixed soak accepts `-e soakRounds 200 -e soakGroup 100 -e soakOsJobs true` with concurrencySoak. Use the generated test-only media assets. Clean lint is required for standard and pilot; rerun lintReportDebug when checking manifest/resource changes. Final idle launcher reclamation must be retested; no production package rollback authorized or completed in this phase.


### Isolated forward-version rollback rehearsal and native API preflight

Prepare the legacy fixture with the existing helper and `--rollback` to build a test-only versionCode 109 of the v0.100 source. Use only a dedicated synthetic runtimepilot installation: seed versionCode 100 using upgradeSeed, confirm upgradeSeedVerify after process restart, install-replace with the 108 retirement pilot and its current test APK, then run rollbackSeed. Install-replace with the 109 legacy fixture and matching instrumentation, run rollbackVerify. Require success at each stage; do not clear data between replacements. The 109 fixture is a normal higher-version update using older source, not a production downgrade. Remove only the synthetic packages afterward.

Run `python3 android/tests/apk_native_api_audit.py APK NDK_LLVM_PREBUILT_DIRECTORY --api 29` to audit native ELF objects (including nested Chaquopy archives) against public API 29 NDK stubs. Passing this check is not a substitute for Android 10 device testing.
