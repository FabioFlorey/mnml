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
android/build-python-wheels.sh
python3 android/stage.py
"$GRADLE" -Dorg.gradle.jvmargs=-Xmx2g -p android --no-daemon --console=plain lintDebug assembleDebug
APK=android/build/outputs/apk/debug/PEA-Android-debug.apk
if [ ! -f "$APK" ]; then APK=android/build/outputs/apk/debug/android-debug.apk; fi
test -f "$APK"
"$SDK/build-tools/36.0.0/apksigner" verify --verbose "$APK"
"$SDK/build-tools/36.0.0/zipalign" -c -P 16 4 "$APK"
python3 android/tests/apk_native_api_audit.py "$APK" "$SDK/android-ndk-r28c/toolchains/llvm/prebuilt/linux-x86_64" --api 29
python3 android/build-inputs.py "$APK"
cp "$APK" android/build/mnml.apk.tmp
mv android/build/mnml.apk.tmp android/build/mnml.apk
ls -lh android/build/mnml.apk
