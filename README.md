# mnml

A minimal Android app for my device.

mnml is a local-first Android app suite with a compact, monochrome-friendly interface, an embedded Python runtime and private local storage. The standalone APK does not require Termux.

## Apps

- Device — battery, memory, storage, CPU, connectivity and system diagnostics; hold a reading for an explanation.
- Instruments — Navigation, Magnetics, Level, Motion, Acoustics, Voice, Environment and Heart toolkits; Altimeter, Activity and passive sensor catalog.
- RSS — folder-based reading and subscription management, unread filtering, bookmarks and general, folder and feed-specific filter rules.
- Notes — local block editor, reminders, audio recording and offline transcription.
- Media Studio — local image, video and audio editing, filters, subtitles and media import.
- Codes — scanning, generation, visual format selection and saved cards.
- Communicator — memory-only encrypted Bluetooth chat in Instruments: Everyone, independent NFC-touched private conversations and groups, and a joined-groups-only filter. No persistent contact keys or chat storage.
- NFC — supported tag inspection, NDEF writing and read-only NDEF emulation.
- Games — Tetris projections and Chance (coins, dice, Magic 8 Ball and direction-selecting bottle spinner).
- Settings — shared appearance, English / Italian interface and app preferences.

## Current development snapshot

Version **0.97** (prerelease). [Download the signed APK](https://github.com/FabioFlorey/mnml/releases/tag/v0.97). Italian localization covers the main interfaces; some advanced explanations and native messages remain in English. ARM64, Android 10 (API 29) or later; the bundled native speech engine requires compatible CPU instructions. Network access is used for explicitly requested online features and enabled RSS refreshes. There is no analytics or cloud account requirement.

Points supports full-screen turn-and-walk guidance, fresh location fixes and Notes UUID links. Magnetics includes field, finder, AC and camera-referenced localization views. Heart includes hands-free mechanical measurements, optical pulse and filtered acoustic recording/playback. All measurement capture and analysis are local. Raw mechanical samples are released after analysis by default; optional raw JSON export and filtered WAV export require user action. Notes backups include Points and explicitly saved measurement results. See the Android build notes for hardware requirements and measurement limitations.

Communicator creates all contact identities and group keys in memory and discards them at session end. Bluetooth packets use ephemeral X25519 and padded AES-256-GCM link encryption; private and group traffic is also encrypted end to end. Everyone is open to any joining participant. NFC touch and fingerprint verification unlock private rooms. The room filter is temporary. See [Communicator setup and limitations](android/README.md#communicator-v097-development--memory-only). Pixel 8 local startup, BLE service, NFC share readiness, secure-window flag and session reset were tested; multi-device exchange and independent security audit remain outstanding.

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

The APK is written to `android/build/PEA-android.apk`. Generated binaries, model files, signing keys and personal data are not included in this repository. A fresh clone is not a self-contained offline build environment.

The former Termux/PWA documentation is retained for reference in [docs/legacy-pwa.md](docs/legacy-pwa.md). The Android guide is authoritative for the current APK.

Third-party notices are kept alongside the corresponding assets. No new project-wide license is assigned by this snapshot.
