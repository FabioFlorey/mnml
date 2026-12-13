# mnml

Local-first Android application suite: Device, Tools, Planner, RSS, Media,
Codes, NFC and Games. Shared appearance and English/Italian localization.
The Android APK includes its own Python runtime and runs without Termux.
The browser version serves seven apps (NFC uses native Android facilities).

## Run and build

Install the pinned template and RSS matching dependencies with `python3 -m pip install -r requirements.txt` (use a virtual environment where required).
The browser development server is `python3 server.py` at
`http://127.0.0.1:8000`. It uses local databases under `data/`; use a
disposable checkout for tests. The Android package uses its own private storage.

Android installation requirements: ARM64, Android 10/API 29 or later,
a compatible Android System WebView. See [Android build guide](android/README.md)
for toolchain, native dependencies, build inputs, signing and verification.

```sh
./android/build-native.sh all
./android/build-android.sh
```

A successful production wrapper writes `android/build/mnml.apk` and its build-inputs manifest. Verify the actual APK hash against the new manifest; an earlier artifact may remain after failure. Building does not install or publish a release.

## Verify

```sh
npm ci --prefix tests/documentation --ignore-scripts
python3 tests/verify.py --out /tmp/mnml-tests --jobs 3
```

The full host suite also requires Pillow, Chromium, Node.js and JDK 21. See [Android verification](android/README.md#verification) for the Java fixture dependencies.

The runner checks documentation contracts, then copies source into disposable storage, runs Python, JavaScript and
browser suites plus standalone Java fixtures, and writes exit codes and logs to the chosen output directory.
Use `--tier documentation`, `--tier python`, `--tier js`, `--tier browser` or `--tier java` for focused checks.
The Android build performs lint, assembly, signature, ZIP and ELF checks.
Staged runtime and Android instrumentation checks are separate release gates.

## Documentation

- [Mandatory code documentation standard](docs/CODE%20DOCUMENTATION.md): language conventions, docstring contracts and automated debt gate.

- [Architecture](docs/ARCHITECTURE.md): ownership, boundaries and lifecycle.
- [Behavior](docs/BEHAVIOR.md): current product contracts.
- [Components and decision rules](docs/COMPONENTS.md): the reusable UI catalog and semantic selection rules.
- [Visual rules](docs/VISUAL%20RULES.md) and [3D wireframe](docs/3D%20WIREFRAME.md):
  shared design requirements. Historical reviews are evidence, not current requirements.
- [Release gates](docs/RELEASE_GATES.md): remaining verification requirements.

Keep user data, local signing material, native archives, models, generated
build outputs and diagnostics outside version control. Local research,
hardware evidence, retired experiments and working audit notes are not
part of the source distribution. Active regression tests and third-party
license notices are included. Preserve accepted
behavior and existing storage formats. Record measured evidence separately
from requirements; update the current contract instead of accumulating
contradictory historical instructions.
