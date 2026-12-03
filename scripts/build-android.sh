#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Installing temporary Capacitor 8 build tools"
npm install --no-save --package-lock=false \
  @capacitor/core@^8 \
  @capacitor/cli@^8 \
  @capacitor/android@^8

echo "==> Building ReadSpeed web assets"
npm run build

if [[ ! -d android ]]; then
  echo "==> Creating Android project"
  npx cap add android
fi

echo "==> Syncing web assets with Android"
npx cap sync android

echo "==> Building debug APK"
(
  cd android
  ./gradlew assembleDebug
)

APK_PATH="$ROOT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
if [[ ! -f "$APK_PATH" ]]; then
  echo "APK was not generated at: $APK_PATH" >&2
  exit 1
fi

echo
echo "APK ready: $APK_PATH"
