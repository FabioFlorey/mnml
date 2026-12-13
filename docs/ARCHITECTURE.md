# Architecture and ownership

## Runtime

The normal Android build is a native Java activity with a native cold launcher
and a single WebView for active app routes. The WebView and embedded Python
runtime start lazily on entry to a web destination. The loopback server binds
to 127.0.0.1:18764; Android requires a per-process session cookie. Trusted
resources and navigation are restricted to local routes. External links
use an explicit confirmed browser handoff. The standalone development server
has its own loopback origin and data directory. Experimental runtime isolation
uses separate package identities; the verification and runtime-pilot variants
share their historical upgrade-test origin and must not run concurrently.

## Authoritative contracts

| Responsibility | Owner |
|---|---|
| Routes, page authorization, launcher destinations, offline shell assets | shared/routes.py; generated RouteTable.java |
| Shared collection and help markup | allowlisted fragments rendered by server.py |
| Web and staged Android launcher markup | apps/launcher/index.html; shared/routes.py |
| Appearance, localization, icons, controls | shared/base.css, theme.js, i18n.js, icons.js, ui.js; generated ThemeContract.java |
| JSON client, timeout and error handling | AppUI.request; domain adapters |
| Common DOM element creation and numeric formatting | AppUI.element; AppUI.formatNumber |
| HTTP request framing, size limits and range streaming | server.py |
| Backing control state, revision and modal ownership | AppUI shared control/choice helpers |
| Volatile share admission and safe recreation | CaptureAdmission, MainActivity, RendererRecoveryPlan |
| Browser fixture lifecycle and Android launcher rendering | tests/browser-fixture.mjs |
| Reminder schema and native scheduling queries | shared/schedule_contract.py; generated ScheduleContract.java |
| Reminder recurrence and durable delivery state | Notes backend and ReminderDispatch |
| Public HTTP downloads | shared/public_http.py; shared/network_policy.py and generated NetworkPolicy.java for native streams |
| Bounded native subprocess jobs | shared/native.py |
| Recording spool schema and transactions | apps/planner/recording-store.js |
| Planner fingerprint prompts and foreground grants | PlannerFingerprint and AndroidSystem |
| Planner fingerprint policy, inheritance and filtering | apps/planner/privacy.py and the embedded runtime native callback |
| APK staging, native inputs, variants, build evidence | android/stage.py, variants.json, build scripts, build.gradle |
| Active communication room state and volatile identity | MeshRooms; MeshProtocol.SessionIdentity; shared protocol primitives |

A change to a contract belongs in its owner and relevant tests. Generated
Java tables, manifests and the selected runtime origin are build output.
Direct Gradle builds require a matching digest-verified stage. The request
client preserves HTTP status and retry metadata independently of body encoding;
it does not automatically retry mutations. Media3 streaming, session-based
transcription and specialized hardware acquisition retain their distinct
protocol and lifecycle implementations.

## Storage

SQLite stores committed Notes, RSS and explicitly saved Points. Instrument
measurements are temporary: keep only the bounded working set required by
the active measurement, release raw samples, traces, workers and media URLs
when no longer needed, and never maintain a measurement archive. Existing
legacy measurement tables are inert and are omitted from new backups; old
backups can restore other data without restoring measurement records.
Explicit user exports are external documents, not in-app archives.
The browser maintains a cache of committed notes, explicit offline deletion
intents, bounded recording chunks, appearance and local app preferences.
Media editing uses bounded temporary storage; native exports use a scoped
document picker and private temporary files. Android backup is disabled.
Existing IDs, schema compatibility and deletion markers remain meaningful.
User databases and diagnostic dumps are excluded from source staging.

## Ownership and cleanup

MainActivity admits native bridge operations only for the current trusted
WebView and authorized route. Posted operations recheck WebView generation and lifecycle epoch. Foreground-only operations also require a resumed activity and the authorized route. Navigation, backgrounding and renderer destruction
stop foreground acquisitions; each controller owns its session-specific
resources and rejects stale callbacks. Export preparation and file chooser
results belong to the initiating document generation. A launched system
picker or accepted export copy has its own completion/cancellation path.
Renderer recovery and ordinary Activity recreation restore safe navigation without reopening an unsaved note or a volatile communication session. Ordinary recreation strips queries and fragments. An unconsumed share survives ordinary recreation in a single memory-only slot; consumption is atomic and cannot replay from a saved Intent. Startup bind/cookie failures expose themed Retry and Home; retry reconnects the current attempt, and Home abandons the failed route/share.

Native cold scheduling reads known schema data without starting Python when
sufficient; due work, unknown schema and active runtime reconciliation use
the backend. Reminder delivery is admitted through bounded dispatch with
retry and durable delivery state. RSS refresh jobs follow saved constraints
and Android scheduling permissions.

## Research and evidence

The sensor registry and measurement catalog are research assets, not an
extra application or automatic production dependency. Hardware capability
claims cite actual acquisition evidence, with unavailable and unverified
capabilities distinguished. Test fixtures use synthetic data, separate
storage and explicit package identities. Release claims require the checks
in RELEASE_GATES.md; static compatibility does not establish physical
runtime behavior.

## Consolidation boundaries
Android staging and browser audits render the same launcher template and route contract. Shared browser fixtures own server, temporary database and browser cleanup. Stage generators parse canonical theme/icon data independently of JSON line layout. MeshRooms owns active session state; MeshProtocol supplies shared wire primitives. The legacy state implementation remains a historical fixture dependency until paired-radio interoperability and migration evidence justify removal. Variant aliases and experimental package identities remain until retirement is approved.


## Source module ownership and formatting

Keep entry scripts as composition owners. Tools uses ordered classic scripts
because its existing Android callback names and VM measurement fixtures
share the page's global lexical environment. The sensor type/value/model,
vector/physical rendering and controller files own the inspector; the
instrument catalog, model, gauges, readings, session, updates, traces and
graphics files own their respective responsibilities. Distance model and
view own temporary waypoint calculation and presentation. tools.js owns
catalog initialization, navigation and help wiring. This is file-level
decomposition, not a claim of independent ES module encapsulation.

Planner uses explicit local factories: controls, editors, task and project
views, record host and calendar. planner.js composes them and retains the
existing Planner public API and shared revision/refresh coordination.
The Python planner facade retains storage and dispatch; record_model,
project_forecast and planner_calendar own validation, graph and calendar
calculations. Calendar receives the record loader explicitly rather than
adding a circular module import.

AppUI composes transfer, interaction, dialog, backing-control and
navigation-position services. Keep its public method and callback contract.
New local scripts require an ordered HTML entry, canonical route registration,
paired-laptop allowlist where used, and Android profile staging if shared.
The offline asset list derives from the route registry. Tests verify the
load order and paired transport.

Use readable authored source (80-column target for JS/Python, Google Java
format for Java). This pass used Prettier 3.6.2, Black 25.1.0 and
google-java-format 1.24.0 outside the project. Preserve generated theme
regions, string literals, SVG geometry, CSS order, and avoid formatting
vendored or generated artifacts. Do not use splitting or formatting as
a reason to duplicate state, add runtime dependencies or weaken lifecycle
guards. MainActivity still owns the native bridge and lifecycle; stateless
NFC inspection and key-reading helpers are delegated. Further native
decomposition must keep ownership explicit and test lifecycle transitions.


### Additional submodule ownership

RSS page scripts under `apps/rss/ui/` separate shared state, help,
article cards, collection/reader navigation, article playback, subscriptions,
settings and feed/settings bindings. The entry script owns startup and
foreground lifecycle. Classic script ordering is explicit, rather than a
claim that the former shared page state has been encapsulated.

Media timeline transport owns snapshot copying, processing requests and
validation. Its filmstrip owns decoder/tile lifecycle. Editor, edits,
importer and audio-effects modules share the editor-owned revision,
operation cancellation and media state through explicit accessors. The
timeline entry owns audio/video composition and link import.

Planner record_store owns transaction boundaries, schema, revision checks,
record views and collection metadata. planner_backup owns restore validation;
planner.py remains the stable action facade. Native IntentRoutes,
NotesSelection, NativeDialogStyle, InstrumentSensorPlan and MotionBridge
delegate independent responsibilities; MainActivity retains the page,
WebView generation and permission admission authority.

Keep current source, build scripts, active regression fixtures, design and
architecture contracts and third-party notices under source control. Local
research, hardware evidence, historical retired-library tests and private
working notes are excluded by the repository ignore rules. Native build
artifacts and user databases remain local.


### Runtime lease and retirement ownership

RuntimeLeaseController owns the foreground runtime binding, ordered state
and admission work, and embedded startup. MainActivity retains the
WebView generation, route/permission admission, connection recovery
presentation and final snapshot commit. LauncherSessionSnapshot owns the
bounded allowlisted navigation metadata codec. RuntimeService uses one
pending retirement callback with bounded backoff and cancels it on a
replacement service; admitted Binder, HTTP, RSS and native workers must
drain before process retirement. No forced renderer kill in production.

The earlier opt-in runtime-retire package passed physical native launcher,
scheduler, explicit-save recovery and mixed-workload tests. Those results
do not establish physical acceptance of the current candidate.

RuntimeLaptopSession owns the isolated Python TLS listener and its pairing
state. LaptopRuntimeLease gives the native LaptopSession foreground service
a distinct binding, session-specific typed control and a revocable same-UID
network gate. LaptopAccess retains the native fingerprint challenge flow.
The network gate checks original Wi-Fi identity/address, notification
availability and active service admission; a dead or revoked capability
fails closed. Runtime retirement waits for listener shutdown as well as
admitted IPC, HTTP and native work. UI lease release does not terminate an
independent laptop session. Production remains embedded until the current
candidate passes the paired-device gate in RELEASE_GATES.md.

NfcController owns the NFC reader/HCE epoch and mesh exchange timeout.
RssPlaybackController owns streaming players and their document-bound
callbacks. MediaAccessController owns chooser and permission requests plus
the one-shot document-generation-bound capture admission. SensorBridge
owns sensor catalog/instrument dispatch and permission routing; MotionBridge
retains card motion and haptic admission. MainActivity retains the
authoritative WebView, lifecycle, permission result routing and bridge
entry points; additional specialized capture/mesh/heart orchestration
remains in the Activity.

The appearance contract generates the shared browser layout tokens and
native LayoutContract alongside palette assets. Primary app heading rows
consume the same section origin, target and title scale. CardMotion owns
bounded spring integration independently of the card scene and scan canvas.


### View composition

All route documents inherit `shared/templates/base.html`. The shared
header, primary heading, route navigation, dialog heading and binary switch
macros live beside the base. App-local components under
`apps/<app>/components/` own semantic panels, dialogs and ordered script
bundles. Domain behavior and state stay in the application modules; Jinja
never receives user content as template source. `shared/views.py` is the
single renderer for browser HTTP, laptop HTTPS and APK staging. Staging
renders all application pages (including NFC and laptop) to ordinary HTML,
so Android does not import Jinja at runtime. Only explicit route assets
are served. Source templates are not network endpoints.

The decision-to-component mapping lives in [COMPONENTS.md](COMPONENTS.md).
The native launcher uses the generated LayoutContract from the same
appearance contract. MeasurementBridge now owns optical/acoustic tool
admission and permission routing; the Activity still owns foreground
lifecycle and the shared keep-awake state.


## Source documentation ownership

The mandatory [code documentation standard](CODE%20DOCUMENTATION.md)
requires function-level contracts and links to the actual component and
behavior rules. Generated artifacts are documented at their generators.
The host-only documentation gate reports unchanged historical debt and
rejects new/changed undocumented declarations. Code reviewers remain
responsible for semantic accuracy and native/embedded-script documentation.
