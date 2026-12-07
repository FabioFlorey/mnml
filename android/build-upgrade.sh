#!/usr/bin/env bash
# Build the current working tree and upgrade mnml on a USB-connected device.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

# Preserve the real Git index while including current application sources.
index=$(git rev-parse --git-path index)
export GIT_INDEX_FILE=$(mktemp)
trap 'rm -f -- "$GIT_INDEX_FILE" "$GIT_INDEX_FILE.lock"' EXIT
cp "$index" "$GIT_INDEX_FILE"
git add -A -- apps shared server.py manifest.webmanifest sw.js

# Build and verify the newly generated APK; never install a stale artifact.
./android/build-android.sh
python3 - <<'PY'
import hashlib
import json
from pathlib import Path

apk = Path("android/build/mnml.apk")
manifest = json.loads(Path("android/build/build-inputs.json").read_text())
with apk.open("rb") as stream:
    digest = hashlib.file_digest(stream, "sha256").hexdigest()
if digest != manifest["apk"]["sha256"]:
    raise SystemExit("APK digest does not match the build manifest")
print("Verified APK SHA-256:", digest)
PY

# Install in place without clearing existing application data.
adb -d install -r android/build/mnml.apk
adb -d shell am start -n app.mnml/local.pea.preview.MainActivity
