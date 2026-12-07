#!/usr/bin/env bash
# Compatibility entry point for the standalone Android build.
set -euo pipefail
exec bash "$(dirname "$0")/build-android.sh" "$@"
