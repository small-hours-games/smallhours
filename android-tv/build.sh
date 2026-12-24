#!/usr/bin/env bash
# Build the Smallhours TV APK with the plain Android SDK tools (no Gradle).
#
#   ./build.sh                       -> dist/smallhours-tv.apk
#   TV_URL=https://host/tv ./build.sh   point the app at another server
#   VERSION_CODE=3 VERSION_NAME=1.2 ./build.sh   bump the version for an update
#   PUBLISH=1 ./build.sh             also copy the APK to ../public/download/ (served by the web app)
#   REQUIRE_KEYSTORE=1 ./build.sh    fail instead of creating a new signing key (CI)
#   FLAVOR=dev ./build.sh            separate "Smallhours TV Dev" app for dev.smallhours.se:
#                                    own package, DEV logo, own key -> dist/smallhours-tv-dev.apk
#
# First run downloads JDK 17 + Android command-line tools (~750 MB) into
# $SMALLHOURS_ANDROID_TOOLS (default ~/.cache/smallhours-android), outside the repo.
set -euo pipefail
cd "$(dirname "$0")"

TOOLS=${SMALLHOURS_ANDROID_TOOLS:-$HOME/.cache/smallhours-android}
FLAVOR=${FLAVOR:-prod}
case "$FLAVOR" in
  prod) DEFAULT_URL=https://smallhours.se/tv; APP_ID=se.aldervall.smallhours.tv; KEY=smallhours-tv; APK=smallhours-tv.apk ;;
  dev)  DEFAULT_URL=https://dev.smallhours.se/tv; APP_ID=se.aldervall.smallhours.tv.dev; KEY=smallhours-tv-dev; APK=smallhours-tv-dev.apk ;;
  *) echo "FLAVOR must be prod or dev" >&2; exit 1 ;;
esac
TV_URL=${TV_URL:-$DEFAULT_URL}
# Production stays on 1.3 until the Radar Lab TV test passes; only the dev app carries the
# WiFi permission and the SHRadar bridge (issue #163).
if [ "$FLAVOR" = dev ]; then DEF_CODE=6; DEF_NAME=1.5; RADAR=true; DEBUG=true; else DEF_CODE=4; DEF_NAME=1.3; RADAR=false; DEBUG=false; fi
VERSION_CODE=${VERSION_CODE:-$DEF_CODE}
VERSION_NAME=${VERSION_NAME:-$DEF_NAME}
BUILD_TOOLS_VERSION=34.0.0
PLATFORM_VERSION=android-34

# --- Toolchain (downloaded once) ---
mkdir -p "$TOOLS"
# GitHub's build machines come with JDK 17; use it, so a build does not depend on a download site.
if [ ! -e "$TOOLS/jdk" ] && [ -x "${JAVA_HOME_17_X64:-}/bin/javac" ]; then ln -s "$JAVA_HOME_17_X64" "$TOOLS/jdk"; fi
if [ ! -x "$TOOLS/jdk/bin/java" ]; then
  echo "Downloading JDK 17..."
  curl -fsSL -o "$TOOLS/jdk.tgz" "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse"
  mkdir -p "$TOOLS/jdk" && tar -xzf "$TOOLS/jdk.tgz" -C "$TOOLS/jdk" --strip-components=1 && rm "$TOOLS/jdk.tgz"
fi
export JAVA_HOME="$TOOLS/jdk" PATH="$TOOLS/jdk/bin:$PATH"

SDKMANAGER="$TOOLS/sdk/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$SDKMANAGER" ]; then
  echo "Downloading Android command-line tools..."
  curl -fsSL -o "$TOOLS/cmdline-tools.zip" https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  mkdir -p "$TOOLS/sdk/cmdline-tools"
  unzip -q "$TOOLS/cmdline-tools.zip" -d "$TOOLS/sdk/cmdline-tools"
  mv "$TOOLS/sdk/cmdline-tools/cmdline-tools" "$TOOLS/sdk/cmdline-tools/latest"
  rm "$TOOLS/cmdline-tools.zip"
fi
BT="$TOOLS/sdk/build-tools/$BUILD_TOOLS_VERSION"
ANDROID_JAR="$TOOLS/sdk/platforms/$PLATFORM_VERSION/android.jar"
if [ ! -x "$BT/aapt2" ] || [ ! -f "$ANDROID_JAR" ]; then
  echo "Installing Android platform + build tools..."
  yes | "$SDKMANAGER" --sdk_root="$TOOLS/sdk" --licenses >/dev/null || true
  "$SDKMANAGER" --sdk_root="$TOOLS/sdk" "platforms;$PLATFORM_VERSION" "build-tools;$BUILD_TOOLS_VERSION" >/dev/null
fi

# --- Build ---
rm -rf build && mkdir -p build/res build/gen build/classes build/art dist
cp -R res/. build/res/
cat > build/res/values/config.xml <<EOF
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="tv_url" translatable="false">${TV_URL}</string>
    <bool name="radar_bridge">${RADAR}</bool>
    <bool name="web_debug">${DEBUG}</bool>
</resources>
EOF
cp AndroidManifest.xml build/AndroidManifest.xml
if [ "$RADAR" != true ]; then
  sed -i '/Radar Lab:/d; /ACCESS_WIFI_STATE/d' build/AndroidManifest.xml
fi
if [ "$FLAVOR" = dev ]; then
  sed -i 's#<string name="app_name">Smallhours TV</string>#<string name="app_name">Smallhours TV Dev</string>#' build/res/values/strings.xml
fi

echo "Preparing branded icon + banner..."
javac -d build/art tools/GenArt.java
java -Djava.awt.headless=true -cp build/art GenArt build/res ../public/images "$FLAVOR"

echo "Linking resources..."
"$BT/aapt2" compile --dir build/res -o build/res.zip
"$BT/aapt2" link -o build/app.unsigned.apk -I "$ANDROID_JAR" \
  --manifest build/AndroidManifest.xml --java build/gen \
  --min-sdk-version 21 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --rename-manifest-package "$APP_ID" --custom-package se.aldervall.smallhours.tv \
  build/res.zip

echo "Compiling..."
javac -Xlint:all -Xlint:-options -Werror --release 8 -classpath "$ANDROID_JAR" -d build/classes \
  $(find src build/gen -name '*.java')
"$BT/d8" --release --min-api 21 --lib "$ANDROID_JAR" --output build $(find build/classes -name '*.class')

python3 - <<'EOF'
import zipfile
with zipfile.ZipFile('build/app.unsigned.apk', 'a', zipfile.ZIP_DEFLATED) as apk:
    apk.write('build/classes.dex', 'classes.dex')
EOF
"$BT/zipalign" -p -f 4 build/app.unsigned.apk build/app.aligned.apk

# --- Sign (key is created once; keep keystore/ safe — updates must use the same key) ---
mkdir -p keystore
if [ ! -f "keystore/$KEY.jks" ] && [ "${REQUIRE_KEYSTORE:-0}" = "1" ]; then
  echo "android-tv/keystore/$KEY.jks is missing and REQUIRE_KEYSTORE=1; refusing to create a new key." >&2
  exit 1
fi
PASS=keystore/password
[ "$FLAVOR" = dev ] && PASS=keystore/password-dev
if [ ! -f "keystore/$KEY.jks" ]; then
  echo "Creating signing key keystore/$KEY.jks (back it up!)..."
  head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$PASS"
  chmod 600 "$PASS"
  keytool -genkeypair -keystore "keystore/$KEY.jks" -alias smallhours -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass:file "$PASS" -keypass:file "$PASS" \
    -dname "CN=Smallhours TV, O=Small Hours Games" >/dev/null
fi
"$BT/apksigner" sign --ks "keystore/$KEY.jks" --ks-key-alias smallhours \
  --ks-pass "file:$PASS" \
  --out "dist/$APK" build/app.aligned.apk
"$BT/apksigner" verify "dist/$APK"
rm -f "dist/$APK.idsig"

if [ "${PUBLISH:-0}" = "1" ] && [ "$FLAVOR" = prod ]; then
  mkdir -p ../public/download
  cp dist/smallhours-tv.apk ../public/download/smallhours-tv.apk
  echo "Published to public/download/smallhours-tv.apk"
fi

echo "Built dist/$APK ($(du -h "dist/$APK" | cut -f1), $APP_ID) -> $TV_URL"
