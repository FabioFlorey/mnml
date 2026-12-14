# Android build and verification

The production application ID is `app.mnml` (formerly `local.pea.preview`), version 1.0.3 (code 113).
Gradle defines the authoritative version, minSdk 29, target/compileSdk 36
and ARM64 packaging. The app embeds CPython 3.13 (Chaquopy 17.2), SQLite,
native media engines and the shared local web UI. The existing signing
identity supports in-place upgrades; private signing material stays outside Git.

## Build inputs

Use SDK 36, build-tools 36.0.0, NDK r28c, Gradle 8.13, JDK 21 and host
Python 3.13. The local SDK defaults to `~/.local/share/pea-android-sdk`;
`ANDROID_HOME`, `PEA_GRADLE` and `PEA_BUILD_PYTHON` configure the build.
Native archives and the x264 checkout live in the SDK downloads directory.
Versions, archive hashes and compiler settings are in `build-native.sh`.
Supply the following offline speech models in `native-models/`:

- small-q8_0.bin: 49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f
  (multilingual Whisper Small Q8_0, from ggerganov/whisper.cpp on Hugging Face,
  revision 5359861c739e955e79d9a303bcbc70fb988958b1)
- vad.bin: 2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987

```sh
./android/build-native.sh all
./android/build-android.sh
```

The first command builds the native engines from supplied source archives.
The second builds the pinned Android FreeType wheel, stages tracked app/shared
sources, checks model hashes, generates Java contracts and variant manifests,
runs lint and assembles the signed production APK. It verifies the signature,
16 KiB ZIP alignment and API-29/16 KiB ELF compatibility, including embedded
Python extension libraries. The wrapper verifies the candidate against both `build-inputs.json` and
`mnml.apk.sha256` before publishing `android/build/mnml.apk` locally.
Run `sha256sum --check mnml.apk.sha256` inside `android/build` to check
the result. A failed build can leave an earlier APK in place.
`android/build/build-inputs.json` records SHA-256 digests of actual source,
native/model/wheel inputs and the APK inventory. It is not proof of a
bit-reproducible build or a full transitive dependency lock.

The wrapper is the supported production build entry. Direct Gradle tasks
consume an explicitly staged tree (install the root `requirements.txt` in the host Python environment before staging): run `python3 android/stage.py` after
editing inputs (use `--variant profile` for the profiling shell). Build tasks reject
missing, stale or mismatched stage evidence before consuming generated
sources. The stage record includes actual input and generated-file digests;
the wrapper checks it again before recording the verified APK.

A normal local build can reuse Gradle caches and built native libraries.
For a clean-build check, use a separate source checkout and supplied pinned
native inputs. A full native-from-source rebuild and dependency provenance
audit are additional distribution gates.

## Offline narration for Notes and RSS

The build wrapper runs `python3 android/kokoro_assets.py` before staging.
For a first direct staging or Gradle build, run that command manually.
It fetches Kokoro v1.0 multilingual FP32, sherpa-onnx 1.13.4 for Android
and the associated notices. The build host needs network access on first
use. Subsequent builds reuse matching files in the ignored
`android/native-models/kokoro/` directory. SHA-256 pins cover the source
archive, AAR and each extracted input. Stage verification rejects extra
or mismatched files. The APK embeds model weights and voices and includes
English and Italian phonemizer data. There is no runtime download.

KokoroVoice uses CPU inference, reading model assets directly from the
package. Only the eSpeak dictionaries and phoneme data need filesystem
paths. OfflineNarration synthesizes bounded phrases on one worker and
streams 24 kHz mono samples to AudioTrack on another. It starts with a
short reserve and limits queued speech by sample and phrase count.
The shared web reader scores words and character trigrams from bundled
translations before choosing one voice per document. No network request
or additional model is needed for language selection. The bundled engine increases the APK by about 345 MiB.
Review the Kokoro, sherpa-onnx, ONNX Runtime and eSpeak NG licensing,
including applicable source distribution obligations, before publication.
The packaged notices are under `assets/kokoro/`.

## Verification

Run `python3 tests/verify.py --out /path/to/verification` from the repository
root. The default tier includes Python, JS, Chromium and the standalone Java
fixtures; `--tier java` selects the latter independently. Gradle's empty
unit-test task is not a substitute. Use JDK 21, Pillow, a Node release with
WebSocket support and Chromium. Install the root `requirements.txt` to include the regex engine
required by the RSS rule tests.
The Java tier uses Bouncy Castle 1.87 from Gradle's cache, or an explicitly
supplied `PEA_JAVA_TEST_CLASSPATH`. Then run
`python3 android/tests/test_runtime.py` after staging. Compile the Android
instrumentation suite using Gradle `assembleDebugAndroidTest`. Before
synthetic-device tests, stage the verification variant with
`python3 android/stage.py --variant verification` and build with
`-PmnmlVariant=verification` (the legacy `-PmnmlVerification=true` also selects it):
it has its own package, storage and port 18765 and uses the embedded production
runtime. It is not a replacement for the user's installed production APK.
For RAW, QuickJS, Whisper and media-stress instrumentation, generate the
synthetic/public test fixtures before assembling the test APK:
`python3 android/tests/prepare_media_stress_fixtures.py`. This requires
the public Whisper sample from the verified native source tree and host FFmpeg.
The fixture files are test-only build output, not production APK inputs.
Run hardware tests on an available, unlocked test handset; do not clear
production data to prepare fixtures. The API-29 and 16 KiB static audits
complement, rather than replace, tests on those actual device configurations.

`android/variants.json` owns the build variant configuration. Stage and
build with the same variant name. The retained experiment selectors are
`profile`, `runtime-pilot`, `runtime-retire` and `optimized`; the
legacy Gradle flags select the same variants. The optimization experiment
has its own package and port rather than replacing production. The native
worker guard is packaged only in the runtime pilot/retirement APKs.
Pilot and retirement are install-replace configurations of the same
synthetic package. They and verification deliberately preserve loopback
port 18765 for existing origin-storage upgrade fixtures: stop the other
isolated package before running either. Production uses 18764, optimized
18766 and profile 18767. Never deploy a test or experiment APK over production.
The experiment retirement decision and physical acceptance remain open.

## Distribution

Original bundled third-party notices are retained under the shared license
directories. FFmpeg is built with GPL/version-3 options and x264; verify
applicable source distribution, notices and license compatibility before
redistributing binaries. A local signed APK is not a declaration of full
distribution compliance. Model provenance and transitive dependency notices
also require review. See [release gates](../docs/RELEASE_GATES.md).

## Release source boundary

A clean candidate revision includes intended Android sources, resources and test inputs. Record source status and native/model/toolchain digests. Hardened rehearsal adoption requires owner-approved source inclusion and credential setup. Preserve the existing signing identity for in-place upgrades. Record exact candidate and test-APK hashes for nativeLauncher, stability, lifecycleRecovery and launcherAccessibility.

## Production package identity

The production Android application ID is `app.mnml`. The Java namespace
`local.pea.preview` and isolated test/experiment package IDs intentionally
remain compatible with existing native and Python integration contracts.
Use `./android/build-upgrade.sh` for in-place production updates and launch.
