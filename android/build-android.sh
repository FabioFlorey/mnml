#!/usr/bin/env bash
# Build the embedded-backend Android package without modifying the running PWA.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
SDK=${ANDROID_HOME:-"$HOME/.local/share/pea-android-sdk"}
export ANDROID_HOME="$SDK"
export PEA_BUILD_PYTHON=${PEA_BUILD_PYTHON:-"$SDK/python313/bin/python3.13"}
GRADLE=${PEA_GRADLE:-"$SDK/gradle-8.13/bin/gradle"}
test -x "$GRADLE" && test -x "$PEA_BUILD_PYTHON"
for name in pea_ffmpeg pea_ffprobe pea_qjs pea_raw pea_whisper avcodec_pea avfilter_pea avformat_pea avutil_pea swresample_pea swscale_pea; do
    if [ ! -s "android/native-libs/arm64-v8a/lib$name.so" ]; then
        echo "Missing lib$name.so. Run android/build-native.sh all." >&2
        exit 1
    fi
done
python3 android/kokoro_assets.py
android/build-python-wheels.sh
python3 android/stage.py
"$GRADLE" -Dorg.gradle.jvmargs=-Xmx2g -p android --no-daemon --console=plain lintDebug assembleDebug
APK=android/build/outputs/apk/debug/PEA-Android-debug.apk
if [ ! -f "$APK" ]; then APK=android/build/outputs/apk/debug/android-debug.apk; fi
test -f "$APK"
"$SDK/build-tools/36.0.0/apksigner" verify --verbose "$APK"
"$SDK/build-tools/36.0.0/zipalign" -c -P 16 4 "$APK"
python3 android/tests/apk_native_api_audit.py "$APK" "$SDK/android-ndk-r28c/toolchains/llvm/prebuilt/linux-x86_64" --api 29
# Verify the actual publication bytes and install the APK last as the completion signal.
CANDIDATE=$(mktemp -d android/build/candidate.XXXXXXXX)
trap 'rm -rf -- "$CANDIDATE"' EXIT
cp "$APK" "$CANDIDATE/mnml.apk"
python3 android/build-inputs.py "$CANDIDATE/mnml.apk" "$CANDIDATE"
(
    cd "$CANDIDATE"
    sha256sum --check mnml.apk.sha256
    python3 -c 'import json,pathlib,sys
report=json.loads(pathlib.Path("build-inputs.json").read_text())["apk"]
if (report["sha256"] != pathlib.Path("mnml.apk.sha256").read_text().split()[0]
        or report["bytes"] != pathlib.Path("mnml.apk").stat().st_size):
    sys.exit("APK manifest mismatch")'
)
for output in build-inputs.json mnml.apk.sha256 mnml.apk; do
    mv -f "$CANDIDATE/$output" "android/build/$output"
done
(cd android/build && sha256sum --check mnml.apk.sha256)
ls -lh android/build/mnml.apk
