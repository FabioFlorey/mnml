# mnml

A minimal Android app for my device.

mnml is a local-first Android app suite with a compact, monochrome-friendly interface, an embedded Python runtime and private local storage. The standalone APK does not require Termux.

## Apps

- Device — battery, memory, storage, CPU, connectivity and system diagnostics; hold a reading for an explanation.
- Tools — Navigation, Magnetics, Level, Motion, Acoustics, Voice, Environment and Heart toolkits; Altimeter, Activity and passive sensor catalog.
- RSS — folder-based reading and subscription management, unread filtering, bookmarks and general, folder and feed-specific filter rules.
- Notes — local block editor, reminders, audio recording and offline transcription.
- Media Studio — local image, video and audio editing, filters, subtitles and media import.
- Codes — scanning, generation, visual format selection and saved cards.
- Comms (within Tools) — memory-only encrypted Bluetooth chat: Everyone, independent NFC-touched private conversations and groups, and a joined-groups-only filter. No persistent contact keys or chat storage. Morse sends and receives light or selectable 18, 19 or 20 kHz audio signals.
- NFC — supported tag inspection, NDEF writing and read-only NDEF emulation.
- Games — Tetris projections and Chance (coins, dice, Magic 8 Ball and direction-selecting bottle spinner).
- Settings — shared appearance, English / Italian interface and app preferences.

## Version 1.00

[Download mnml.apk](https://github.com/FabioFlorey/mnml/releases/tag/v1.00). ARM64, Android 10 (API 29) or later. The standard APK is non-debuggable and retains the existing signing certificate and application ID, allowing in-place updates without clearing local data. The embedded Python runtime and offline speech models require no Termux installation or cloud account.

### Changes in v1.00

- Unified minimalist workspace and collection rules across Device, Tools, Sensors, RSS, Notes, Codes, Chance and Settings, with contextual hold explanations and responsive stages.
- Notes: explicit manual saves, a compact save indicator, two- and three-column layouts with text, images and tables, lossless layout conversion, and undo/redo.
- Codes: a Chance-style format selector, generated and saved 3D cards with restrained tilt response, whole-card presentation and centered quarter-turn rotation, plus validated card-library backup and restore.
- Chance: free-standing bottle with signed push torque, momentum and friction.
- Device: battery and storage visualizations, expanding RAM and CPU graphs, grouped system information, and separate connection, latency and history views.
- Tools: shared instrument workspace, focused sensor inspector, actual native event frequency alongside nominal hardware capability, and clear physical/derived/vendor measurement classifications.
- Comms: dedicated NFC pairing identifier, clearer pairing roles and Bluetooth exchange state, and handshake reliability improvements. Both phones should use v1.00 for NFC contact pairing.
- General Settings: separate language, theme gallery and wallpaper sections. Native launcher and memory-management improvements retain the existing default runtime; isolated runtime experiments are opt-in.

### Validation and limitations

The signed Android build, Android lint, 118 Python tests (2 skipped), and relevant JavaScript unit and browser regression suites passed. Browser tests use synthetic telemetry and communication fixtures. Pixel 8 installation and application launch are checked separately. Two-device Bluetooth/NFC exchanges, physical measurement calibration, external barcode scanning and other handset/OS combinations still need real-world validation. The app is a personal local-first tool suite, not a certified measuring instrument. English and Italian are supported; some advanced technical messages may remain in English.

The latest Notes block format is not supported by older releases. Back up important local data before upgrading; do not assume that downgrading to an older APK is safe. Network access is used for explicitly requested online features and enabled RSS refreshes. Latency probes contact the displayed target only when enabled and the Latency view is active.

Design reference: [Visual rules](docs/VISUAL%20RULES.md) and [3D wireframe standard](docs/3D%20WIREFRAME.md).

## Build from source

See [Android build instructions](android/README.md) for SDK, NDK, Python, Gradle, native dependencies and model requirements. The build scripts use locally prepared, checksum-pinned dependency archives. For a fresh development signing key, create the expected local keystore (do not reuse or distribute another developer’s key):

```sh
mkdir -p ~/.local/share/pea-android-signing
keytool -genkeypair -keystore ~/.local/share/pea-android-signing/preview.jks \
  -alias pea-preview -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass android -keypass android -dname "CN=mnml development"
```

These are development-only signing defaults. A differently signed build cannot update an existing installation signed with another key.

With the required local inputs in place:

```sh
android/build-native.sh all
android/build-android.sh
```

The APK is written to `android/build/mnml.apk`. Generated binaries, model files, signing keys and personal data are not included in this repository. A fresh clone is not a self-contained offline build environment.

The former Termux/PWA documentation is retained for reference in [docs/legacy-pwa.md](docs/legacy-pwa.md). The Android guide is authoritative for the current APK.

Third-party notices are kept alongside the corresponding assets. No new project-wide license is assigned by this snapshot.
