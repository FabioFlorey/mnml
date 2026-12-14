# Product behavior

## Shared interface

The eight Android destinations are Device, Tools, Notes, RSS, Media,
Codes, NFC and Games. Settings controls shared appearance, language and
preferences. Native and web launchers share destination definitions.
The interface uses the existing flat visual language, icon navigation,
stable controls, touch/keyboard accessibility and explicit confirmations
for destructive actions. Preserve the detailed requirements in VISUAL RULES,
3D WIREFRAME. Historical reviews are evidence only. Display actual
permission, unavailable, stale and error states.

## Keyboard controls and navigation

On the focused game board, Left and Right move, Up rotates, Down lowers,
Space drops and C holds. Keyboard Start and Resume focus the playfield.
On the focused image crop preview, arrows move the selection. Control plus
arrows resizes from its bottom-right corner, respecting the chosen ratio.
Shift changes the step from one to ten pixels. Browsers can prompt before
leaving pending edits after user activation.

## Notes

A startup error keeps the editor locked until Retry completes the recovery
checks. If editing continues during Save as copy, later changes stay pending
on the new copy. Search updates as you type. Enter commits a query for
offline use. List previews expire after seven days and share a two-MiB
UTF-8 budget. Note contents and deletion markers remain separate.
Cached fallback results are labeled when live reads fail.

Notes supports local pages, folders, tags, search, structured blocks,
attachments, tables, one-level nested columns, revision history, reminders
and explicit backup/restore. Only committed content opens in the editor,
including its offline committed-content cache. The save circle and Ctrl/Cmd+S
commit edits without closing. The circle expresses clean, pending and saving
states. Failed commits offer actionable errors and revision conflicts may
be saved explicitly as a copy. Unsaved navigation offers discard confirmation;
renderer failure returns to the collection. Old draft records remain hidden
and do not prevent an explicitly confirmed backup restoration. No autosave
or recovery drafts are created. Quick note and text sharing enter the
editor without silently committing content. Only one accepted unconsumed share is retained in memory across ordinary recreation. A second share cannot replace it. Consumed content cannot replay; unsaved editor state is not restored. Canceling a discard confirmation releases the refused capture. Retry/Home is available after local startup failure; Home abandons the failed navigation.

In Android Notes, tap **Dictate** beside the add button on a new note,
or place the caret and tap the microphone on the writing toolbar. For a
selected passage, choose **More selection actions → Dictate** to replace it.
Speak immediately after microphone access is granted. Recognized phrases
appear at the caret while listening; tap the same control again to finish
and flush the final words. The title stays separate. Undo reverses the
session and Save keeps the draft.

Whisper processes speech on the phone. Dictation stops narration, keeps
microphone samples in memory and creates no recording or attachment.
Leaving the foreground or starting a manual edit releases the microphone
and retains text already inserted. Recording an audio block remains separate.

In Android Notes, open **Page actions → Read aloud**. Pick a voice and
speed, then tap **Play**. The default **Automatic** option compares a sample
of the current text with English and Italian words and spelling patterns
on the device. It chooses one language for the whole reading. Short, mixed
or ambiguous passages can be misclassified. Weak evidence defaults to
the interface language. A named voice overrides detection until you pick
**Automatic** again. The reader remembers the most recently selected
voice for each language and shares these settings with RSS.

The reader prepares audio before starting. It reads a snapshot
of the title and draft, including unsaved edits, table rows, columns and photo
descriptions. It does not open links, fetch other pages or save a recording.
Notes over 500,000 characters of spoken text are declined without truncation.

Scroll, tap or select text while listening. A brief notification can lower
the volume. A temporary loss of audio focus pauses playback until focus
returns, provided the same page remains active. A manual pause, headphone
disconnection or permanent focus loss requires an explicit **Resume**.
Stop, two minutes on pause, actual text edits, leaving the editor and
backgrounding the app end playback. Protected notes still require their
normal unlock.

Use the insert icon or type a slash to search by block name or purpose.
The Note editor exposes command names to assistive technology. Callouts and
toggles can each own one ordered stack of compatible blocks. A selected
continuous range can be wrapped or ungrouped without flattening the contents.
Dropping at the side of another compatible block creates a pair of columns.
The middle of a disclosure or callout receives a dropped child. A vertical
drop keeps the outer reading order. Alt+Shift+Up or Down reorders a sibling.

Select words and paste a destination, or press Ctrl/Cmd+K. An ordinary link
paste at the caret remains editable while optional icon controls offer a link
or, on a standalone line, a card. Phone, text message, mail, map and HTTPS
handoffs require a deliberate action. A call opens the dialer. A message
opens a composer. Adding an event opens a calendar draft. Point references
and route stops read saved coordinates without starting location sensors.
The compass starts guidance. Changing a stop leaves the saved Point alone.

Copying a block link assigns an anchor. Save the source before sharing that
link. An outline follows document headings. A shared passage shows the
referenced text on load or refresh. A collection stores the query and view.
Neither projection saves retrieved results. Opaque files stay attached as
bytes. Excerpts store a page number and user-editable text. Inline playback
markers require a local media element. A controlled remote player owns its
own timeline.

Cross-note copy and move require confirmation, save the source and verify
both revisions inside one transaction. Transfers preserve selected order
and assign independent attachment IDs. A recording, reminder or subpage
requires separate ownership handling. Protected sources cannot be transferred
to an unprotected note. Undo in the source after a move restores a local
copy and leaves the destination intact. Creating a Planner task similarly
requires a deliberate confirmation and leaves the original writing intact.

The shared block picker provides six common previews, searchable additional
types, color and image source actions. Column items preserve their types,
references and order on ungroup. Explicit remote image import checks public
addresses, media type, byte and pixel limits and actual decoded image
content before adding an attachment. Cancellation leaves content unchanged.
Image count and total note limits apply to nested attachments as well.

Use **Write after block** or Ctrl/Cmd+Enter to type below a layout.
Tap the writing icon below the final structured block to continue the
note. This target adds no content until activated. **Write beside block**
puts a compatible block in the first column and opens a second for typing.
Use the column picker or slash command for headings, lists, text, quotes,
code, dividers, images, galleries, tables and links. **Write in column**
continues the current stack. Move individual entries between columns
or into the main flow using block actions.

Short labels distinguish similar commands in Notes pickers and block
menus. In table actions, the first group changes rows and the second
changes columns. **Insert row** adds a row below the current one.
**Append row** always adds it at the bottom.

Select characters inside a table for the usual formatting and links.
**Select cells** offers Cell, Row, Column and Table around the active
cell. Copy uses tab-separated text and a formatted HTML table where
supported. Paste a table into a blank paragraph or at a cell. In an
existing table the pasted rectangle replaces cells from that position,
expanding as needed within 200 rows and 30 columns. Enter inserts a row
below in the same column. Shift+Enter or **Line break in cell** inserts
a literal newline. Tab and Shift+Tab move between cells. Ctrl/Cmd+A
selects the cell, then the table, then the note. Existing plain cells
remain compatible.

Deleting the last character leaves the cell in place. Press Backspace or
Delete again in an empty cell to remove its row. If another cell in the
row has content, confirm first. Backspace moves to the row above and Delete
moves to the row below when available, in the same column. Undo restores
the row. The last row stays until you delete the table block.

Use an updated client for notes or backups containing
formatted cells or the new nested block types.

Use **Add block → Image → Photo group** to choose Stack, Masonry,
Photoset or Carousel and select one or more local images. Each group is an independent
block. Insert more groups, headings and text in any order. Hold a group or
use its block actions to change the layout, add photos or separate the
images. Consecutive individual local images can also be grouped from the
first image. Photo layout edits take effect on Apply and support undo.
The note still needs an explicit save. The group retains the original
attachments and any individual frame preferences for later separation.

Photoset uses one to three photos per row. For example, enter `1 2 3`
for six photos. The default pairs photos after an optional leading single.
Widths follow the original aspect ratios so all photos in a row share
an uncropped height. Narrow containers stack triples. Masonry uses two
flowing columns and falls back to one in very narrow containers. Choose
full, text or narrow width independently. Existing two-column blocks also
offer 3:2 and 2:3 proportions that stack on a small screen.

Swipe or use the carousel arrows to navigate a group. Double-tap a
local photo or choose **Zoom photo** in block actions to enlarge it.

The collapsible table of contents follows headings and local photographs
in document order, including those inside columns. Selecting a carousel
thumbnail also brings its slide into view. Photos before the first heading appear under Introduction.
While open, it tracks the current section and visible parts of photographs.
Choosing an entry navigates within the current note without changing the
route or its saved data. No linked image is downloaded to build this index.
Use a supporting version of mnml to open backups containing photo groups.

Record and transcribe only on explicit action. Preparing a previously
unsaved note for native recording and committing an explicit recording use
atomic database operations. Recording spool chunks have a separate safety
lifecycle; their recovery does not restore an ordinary unsaved editor.
Local speech results become editable text blocks, retaining the original
audio. Permanent audio deletion removes the attachment from the note and
all revisions, retains unrelated content, cancels transcription and uses
deletion markers to prevent stale writes and older backup resurrection.
Offline deletion synchronizes when possible; independent backups are not
changed. SQLite secure deletion and WAL checkpoint attempts are not
physical flash-erasure guarantees.

Reminders support local date/time, repeat, weekday, interval/end settings,
notification offset and enable state. Cancel preserves the saved reminder.
Delivery uses durable state, bounded dispatch and precise alarms when
permitted, with inexact scheduling otherwise. System sleep and restrictions
can delay delivery. Duplicates and templates start with reminders disabled.

### Fingerprint protection in Planner

Open a saved note on Android and choose **Protect with fingerprint**
in its settings. You can also hold the row and choose **Note settings**.
The phone keeps the saved title in the usual list and title search order,
without a protection badge. A blank title displays as Untitled. The body,
tags, previews, media and history require a fingerprint. Opening a protected
note through a link uses the same check. Leaving the editor retires access.
Reopening even the same note requires another scan. Remove direct protection
from the admitted note’s settings with a fresh scan.

For a Notes folder, project or task, hold its row and choose **Protect
with fingerprint**. Locked folders and Planner records retain numbered
entries. Opening a folder reveals the index. Each protected note inside
requires a separate fingerprint, including notes that only inherit the
folder rule. **Lock now** in the folder or Planner record list closes
current grants. Leaving Planner closes them too. Switching apps covers
an admitted document and requires another scan before resuming.
Closing the app discards unsaved edits.

A folder covers its current notes. A project covers all descendants,
including shared tasks. Moving a note or removing a member changes the
protection it inherits. Independent locks still apply. A project with
unavailable members cannot be opened until those members are unlocked.
A paired laptop never inherits phone grants. The separate laptop visibility
setting remains in force when fingerprint protection is removed.

Any enrolled fingerprint can authorize access. No PIN, face or password
fallback is offered. The feature controls access inside this version of
mnml. It does not encrypt the SQLite database, protect earlier exports,
erase independent copies or protect against an older build. Planner export
and restore are unavailable while any protection remains. The application
stores no fingerprint samples. A working reader and an enrolled print are
required to remove protection.

## Device and Tools

Device exposes actual system metrics, network and battery readings with
explicit diagnostics. RAM, CPU and latency charts retain only bounded live
samples (up to 15 minutes) while the corresponding measurement view is active.
Leaving the view, backgrounding, closing the page or pausing latency clears
its samples and rendered trace. No connection-event log, archive, manual
clear command or persisted measurement history exists in Device. Tools exposes
permission-gated sensors and instrument-specific acquisition, calibration,
units and uncertainty. Foreground sessions release hardware when left.
Completed room decay, voice, pulse, pitch and heart results are temporary
and disappear on background, navigation or a new capture. No saved
measurement library or measurement save/list/delete API. Keep short
functional session state only when required to complete the current
measurement. Raw sensor and instrument traces and last payloads are cleared
on background; retain explicit references, calibration, session counters and
functional waypoint paths. Explicit foreground pause may retain its bounded
current reading and trace until resume or exit. Explicit Points and
user-requested external file exports remain
available; no automatic measurement persistence.
Unknown readings remain unknown; simulated/research results are not live
hardware measurements. The detailed tool and geometry contracts remain in
the visual specifications. Sensor research and retired
library fixtures remain separate from application routes.

## RSS, Media, Codes, NFC and Games

RSS supports local subscriptions, categories, rules, saved items, search,
history, sharing and saving articles to Notes. Refresh uses bounded public
downloads, saved preferences and Android background scheduling.
In an open Android RSS article, use **Article actions → Read aloud**.
Use **Automatic** or a named voice, then tap **Play**. The player reads the headline
and the paragraphs currently available on this device. When RSS has only
a summary, use **Fetch article** first to read the full text if available.
Speech itself never requests publisher content, opens a link or starts media.
If extraction finishes during playback, press Play again for the updated
text. Article audio, video and narration take turns. Leaving the article
or backgrounding the app stops speech. Voice and speed are shared with Notes.

Article content is rendered as typed sanitized blocks. Media
uses explicit file/camera/URL imports and local editing, playback and export.
Audio/video work is bounded and disk-backed where appropriate. Original
media remains independent of edits. Local FFmpeg, RAW decoding and speech
processing operate within their supported formats; remote services and codecs
may fail and unsupported content must be reported.

Codes generates and scans supported barcodes and QR codes, with a local
user-managed card library. Scanning alone does not save a card. NFC reads
supported public tag data, writes/formats NDEF only on explicit action and
emulates read-only Type 4 NDEF content during an active session. It does not
emulate scanned credentials. Games retain their existing Tetris projections,
dice/coin/Chance interactions and physics/geometry contracts.

## Communicator and multimedia transport

### Communicator (memory-only)

In Tools, choose Communicator → Bluetooth → Join Everyone. The radio network
supports independent rooms without reconnecting. The room directory uses the same flat rows, icon tabs, and theme-aware dialogs as RSS. Tap a room to open the full conversation; Back returns to the directory without ending the session. Returning to the Tools menu also retains the live session in RAM, including drafts and messages; leaving the page or backgrounding wipes it. The All, Private, and My groups tabs filter the directory. The latter hides Everyone, private conversations, and pending invitations; it never exposes unjoined groups. The filter is not saved:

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
released when leaving the Tools page, backgrounding, ending the session, or after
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

The interface uses Tetris-style carousel/gallery selectors,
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
server. A folder query, its count, scoped search, Refresh and Mark All Read
cover only feeds directly assigned to that folder. Child folders are
separate navigation entries. Global search and parent-scoped filter rules
retain their existing broader semantics.

Standalone videos use a player-first reader; mixed articles retain their
text/media order. RSS titles use a full-width single line, fitting down to
the Notes readability floor and ellipsizing unusually long titles.

Canonical YouTube video references open the official embedded player only
on explicit Play. Android creates a separate disposable WebView with no
mnml JavaScript bridge, no file/content access, HTTPS provider-domain
admission and the app-ID Referer. The main app WebView retains its
external-frame prohibition. Closing, leaving or backgrounding releases
the player. The browser-only reader lazily loads the canonical sandboxed
YouTube frame and removes it when hidden or leaving. No video download or
offline playback cache is created by mnml. Provider-managed WebView state,
availability, advertisements and restrictions are outside its control.
The original YouTube link remains available when embedded playback fails.
Legacy stored YouTube URLs receive a normalized playback reference on read;
no database migration or feed refresh is required for those items.
Arbitrary publisher embeds and provider-specific authentication remain
unsupported.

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

## Current feature-specific interaction contracts
- Native launcher uses scalable text, available content width, scroll access and minimum 48 dp actions. Shared selectors mirror backing values after programmatic updates and reset. Reject stale, disabled or detached choices. Cancel emits no changes; accepted change emits input and change once. Nested dismissal restores focus.
- A successful NFC read places the result before setup options and hides troubleshooting. Stop stays available during continuous scanning. Scan history identifies the selected tag. In short landscape, format and record controls sit beside the editor.
- Storage reports used bytes in the legend, with percentage and total capacity below.
- Notes rows omit the current folder in a scoped list and skip a complete first preview line that repeats the title. Mixed lists keep folder information. Notes collections retain scoped labeled counts, writing-first editor, keyboard accessory, slash commands, undo, block grip and full-size alternative, current/mixed formatting and selection preservation. Exact time/interval entry, conditional recurrence/end fields, weekdays and Enabled state persist only on Save.
- RSS articles use the headline as the title. Back, bookmark and read state remain visible. The actions menu includes original and translated links and collection navigation. RSS keeps aligned sort/count strips, labeled unread/total counts, scrollable articles, originating collection and neighbor navigation. Settings separates Refresh, Reading, Storage, Filters and Data. Presets do not wrap and preserve exact custom values. Tightening retention/age requires confirmation. Preference saves serialize and backup waits for admitted saves. Rules retain scope/target and meaningful add/edit labels; nested choices keep parent state.
- Codes uses a unique edit session and immutable submission snapshot. Cancel/Back guards unsaved edits; stale submissions cannot commit. Backup retains exact IDs, payloads, folders and leading zeros. Malformed storage is not silently replaced; restore validates and detects intervening changes. Raster metadata preflight is bounded to 2 MiB, compressed size to 128 MiB and dimensions to 64 MP. Unsupported headers fail closed; cancellable file worker shares local codec policy.
- Sensor catalog references are non-live; Pixel 8 profile applies only to its matching device. Vendor one-shot acquisition releases on a fresh event or five-second timeout; late callbacks cannot replace results. Camera V-Sync 2 preserves integer bit pattern. Camera2 Stream is foreground-only; Measure accepts a new result and closes. Pause/background/close clears preview. Pair image and metadata by exact timestamp. Y and Bayer/gain readings are not calibrated optical measurements; unknown CFA reports parity. Native face detection exposes only supplied geometry/scores, never identity or templates. Unsupported crop/rotation/stabilization suppresses misleading overlays. Fingerprint diagnostic stops on result or 20 seconds; no raw biometric data or match confidence. Physical accuracy and optional acquisition need device checks.
