#!/usr/bin/env bash
# Build the Smallhours TV APK with the plain Android SDK tools (no Gradle).
#
#   ./build.sh                       -> dist/smallhours-tv.apk, and dist/smallhours-tv.aab for Google Play
#   TV_URL=https://host/tv ./build.sh   point the app at another server
#   VERSION_CODE=3 VERSION_NAME=1.2 ./build.sh   bump the version for an update
#   PUBLISH=1 ./build.sh             also copy the APK and its version (smallhours-tv.json) to
#                                    ../public/download/ (served by the web app)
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
  prod) DEFAULT_URL=https://smallhours.se/tv; APP_ID=se.aldervall.smallhours.tv; KEY=smallhours-tv; OUT=smallhours-tv ;;
  dev)  DEFAULT_URL=https://dev.smallhours.se/tv; APP_ID=se.aldervall.smallhours.tv.dev; KEY=smallhours-tv-dev; OUT=smallhours-tv-dev ;;
  *) echo "FLAVOR must be prod or dev" >&2; exit 1 ;;
esac
TV_URL=${TV_URL:-$DEFAULT_URL}
APK=$OUT.apk
AAB=$OUT.aab
# Only the dev app carries the WiFi permission and the SHRadar bridge (issue #163).
if [ "$FLAVOR" = dev ]; then RADAR=true; DEBUG=true; else RADAR=false; DEBUG=false; fi
# Google Play refuses a version code it has seen before: raise it for every release.
DEF_CODE=22
DEF_NAME=2.0.2
VERSION_CODE=${VERSION_CODE:-$DEF_CODE}
VERSION_NAME=${VERSION_NAME:-$DEF_NAME}
BUILD_TOOLS_VERSION=36.0.0
PLATFORM_VERSION=android-36
TARGET_SDK=36
MIN_SDK=24   # Google Play's automatic protection needs 24; older web engines can't show the lobby anyway
BUNDLETOOL_VERSION=1.18.3
BUNDLETOOL_SHA256=a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29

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
BUNDLETOOL="$TOOLS/bundletool-$BUNDLETOOL_VERSION.jar"
if [ ! -f "$BUNDLETOOL" ]; then
  echo "Downloading bundletool..."
  curl -fsSL -o "$BUNDLETOOL.part" "https://github.com/google/bundletool/releases/download/$BUNDLETOOL_VERSION/bundletool-all-$BUNDLETOOL_VERSION.jar"
  echo "$BUNDLETOOL_SHA256  $BUNDLETOOL.part" | sha256sum -c - >/dev/null
  mv "$BUNDLETOOL.part" "$BUNDLETOOL"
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
# Testing against a server on the local network (TV_URL=http://…): the dev app only.
case "$FLAVOR:$TV_URL" in dev:http://*) sed -i 's/usesCleartextTraffic="false"/usesCleartextTraffic="true"/' build/AndroidManifest.xml ;; esac
if [ "$FLAVOR" = dev ]; then
  sed -i 's#<string name="app_name">Smallhours TV</string>#<string name="app_name">Smallhours TV Dev</string>#' build/res/values/strings.xml
fi

echo "Preparing branded icon + banner..."
javac -d build/art tools/GenArt.java
java -Djava.awt.headless=true -cp build/art GenArt build/res ../public/images "$FLAVOR"

echo "Linking resources..."
"$BT/aapt2" compile --dir build/res -o build/res.zip
link() { # the same app twice: binary resources for the APK, protobuf ones for the bundle
  "$BT/aapt2" link -I "$ANDROID_JAR" \
    --manifest build/AndroidManifest.xml --java build/gen \
    --min-sdk-version "$MIN_SDK" --target-sdk-version "$TARGET_SDK" \
    --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    --rename-manifest-package "$APP_ID" --custom-package se.aldervall.smallhours.tv \
    "$@" build/res.zip
}
link -o build/app.unsigned.apk
link --proto-format -o build/app.proto.apk

echo "Compiling..."
javac -Xlint:all -Xlint:-options -Werror --release 8 -classpath "$ANDROID_JAR" -d build/classes \
  $(find src build/gen -name '*.java')
"$BT/d8" --release --min-api "$MIN_SDK" --lib "$ANDROID_JAR" --output build $(find build/classes -name '*.class')

python3 - <<'EOF'
import zipfile
with zipfile.ZipFile('build/app.unsigned.apk', 'a', zipfile.ZIP_DEFLATED) as apk:
    apk.write('build/classes.dex', 'classes.dex')
# A bundle's base module: the same files in the folders bundletool expects.
with zipfile.ZipFile('build/app.proto.apk') as src, \
     zipfile.ZipFile('build/base.zip', 'w', zipfile.ZIP_DEFLATED) as base:
    for name in src.namelist():
        base.writestr('manifest/' + name if name == 'AndroidManifest.xml' else name, src.read(name))
    base.write('build/classes.dex', 'dex/classes.dex')
EOF
rm -f "dist/$AAB"
java -jar "$BUNDLETOOL" build-bundle --modules=build/base.zip --output="dist/$AAB"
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
# Google Play takes a bundle signed with the same key (jarsigner: apksigner only does APKs).
jarsigner -keystore "keystore/$KEY.jks" -storepass:file "$PASS" -keypass:file "$PASS" \
  "dist/$AAB" smallhours >/dev/null
jarsigner -verify "dist/$AAB" >/dev/null

if [ "${PUBLISH:-0}" = "1" ] && [ "$FLAVOR" = prod ]; then
  mkdir -p ../public/download
  cp dist/smallhours-tv.apk ../public/download/smallhours-tv.apk
  # The TV page compares this with the installed app (public/js/tv-app.js).
  printf '{"versionCode":%d,"versionName":"%s"}\n' "$VERSION_CODE" "$VERSION_NAME" > ../public/download/smallhours-tv.json
  echo "Published to public/download/smallhours-tv.apk"
fi

echo "Built dist/$AAB ($(du -h "dist/$AAB" | cut -f1)) for Google Play"
echo "Built dist/$APK ($(du -h "dist/$APK" | cut -f1), $APP_ID) -> $TV_URL"
