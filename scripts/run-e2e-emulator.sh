#!/usr/bin/env bash
set -e

export PATH="$HOME/.maestro/bin:$PATH"

echo "Waiting for Android emulator to finish booting..."
adb wait-for-device
while [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != "1" ]; do
  echo "Waiting for sys.boot_completed=1..."
  sleep 2
done

while [ "$(adb shell getprop init.svc.bootanim 2>/dev/null | tr -d '\r')" = "running" ]; do
  echo "Waiting for boot animation to stop..."
  sleep 1
done
echo "Android Emulator is online and ready!"

# Dismiss keyguard, disable animations, and clear system dialogs
adb shell input keyevent 82 2>/dev/null || true
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS 2>/dev/null || true

# Create test artifacts directory
mkdir -p test-artifacts

# Start background logcat capture
echo "Starting adb logcat capture..."
adb logcat -v time > test-artifacts/emulator-logcat.log 2>&1 &
LOGCAT_PID=$!

# Locate APK
APK_FILE=$(find android/app/build/outputs/apk/release -name "*.apk" | head -n 1)
if [ -z "$APK_FILE" ]; then
  echo "ERROR: Release APK not found in android/app/build/outputs/apk/release/"
  exit 1
fi

echo "Installing APK onto Emulator: $APK_FILE"
adb install -r "$APK_FILE"

# Pre-warm app
echo "Pre-warming application..."
adb shell am start -n com.rently.android/.MainActivity
sleep 5
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS 2>/dev/null || true

# Execute Maestro E2E Test Suite across every click
echo "Executing Maestro E2E Test Suite..."
set +e
maestro test --format junit --output test-artifacts/report.xml .maestro/suite.yaml
TEST_EXIT=$?
set -e

# Stop logcat capture
echo "Stopping logcat capture (PID: $LOGCAT_PID)..."
kill $LOGCAT_PID 2>/dev/null || true

# Copy Maestro screenshots to test-artifacts
mkdir -p test-artifacts/maestro-screenshots
find . -maxdepth 2 -name "*.png" -exec cp {} test-artifacts/maestro-screenshots/ \; 2>/dev/null || true
if [ -d "$HOME/.maestro/tests" ]; then
  cp -r "$HOME/.maestro/tests"/* test-artifacts/maestro-screenshots/ 2>/dev/null || true
fi

if [ "$TEST_EXIT" -ne 0 ]; then
  echo "=========================================================="
  echo "  CRASH OR TEST FAILURE DETECTED - EXTRACTING CRASH DUMP"
  echo "=========================================================="
  grep -E -C 5 "FATAL|AndroidRuntime|ReactNative|com.rently.android" test-artifacts/emulator-logcat.log | tail -n 120 || true
  exit $TEST_EXIT
fi

echo "All Maestro E2E Clicks Verified Successfully on Cloud Emulator!"
