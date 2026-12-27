# Smallhours TV (Android TV app)

A tiny Android app that shows **only the TV host screen** of Smallhours. It opens
`https://smallhours.se/tv`, which creates a room and shows `/host/CODE?tv=1`:
the room code, QR and live game screens. Players join from their phones as usual.

- Fullscreen, screen stays on, music and sound play without pressing anything.
- Locked to the host screen: any other page (landing, player, external links) is refused.
- If the room disappears (for example after a server restart), the app creates a new room by itself.
- If the server can't be reached, or answers with an error while it is being updated, it shows a
  message and retries every 5 seconds. After 10 minutes without contact the TV may go to sleep.
- If the TV's web engine crashes, the app starts it again and goes back to the room. An engine that is
  missing or older than Chromium 105 gets a screen that points to its Google Play page.
- A wrong certificate is never accepted; the message asks for the TV's date and time.
- The remote: arrows, OK or **Menu** open a small menu (sound, end the game), play/pause switches the sound,
  **Back** closes the menu, and **Back** twice exits. The menu is part of the page: `public/js/tv-app.js`.
- The screen stays on during games. An empty lobby lets the TV sleep after 10 minutes, one with players
  after 30 quiet minutes.
- Rooms with Swish stakes never open in the app.

The page talks to the app through `window.SHTv` (`info()`, `keepAwake(on)`, `ready()`: the page is drawn, so the loading screen can go) and the app asks the page
`SH.tvBack()` on Back and tells it `SH.tvMenu()` on Menu (a web page never hears that key). Installed apps are updated later than the page, so the page must work without
any of it.

## Install on the TV

The APK is served at **https://smallhours.se/download/smallhours-tv.apk**.

1. On the TV, install the **Downloader** app (by AFTVnews) from the Play Store.
2. Allow it to install unknown apps: *Settings → Apps → Security & restrictions → Unknown sources → Downloader*
   (the menu names vary a little by TV brand).
3. In Downloader, enter `https://smallhours.se/download/smallhours-tv.apk` and install.
4. **Smallhours TV** shows up on the home screen's apps row.

Alternatives: copy the APK to a USB stick and open it with a file manager, or use
`adb connect <tv-ip>` then `adb install -r smallhours-tv.apk`.

## Build

```bash
./build.sh              # -> dist/smallhours-tv.apk and dist/smallhours-tv.aab (Google Play)
PUBLISH=1 ./build.sh    # also copy to ../public/download/ (local testing only)
TV_URL=https://other.host/tv ./build.sh   # point at another server
VERSION_CODE=3 VERSION_NAME=1.2 ./build.sh   # bump the version for an update
FLAVOR=dev ./build.sh   # -> dist/smallhours-tv-dev.apk, see below
```

### Dev app

`FLAVOR=dev ./build.sh` builds **Smallhours TV Dev**, a separate app for https://dev.smallhours.se:
its own package (`se.aldervall.smallhours.tv.dev`), so it installs next to the production
app, a gold DEV pill on its icon, banner and splash, and its own signing key
(`keystore/smallhours-tv-dev.jks`, created on first build). Install it with
`adb install -r dist/smallhours-tv-dev.apk`. It is never published; if its key is lost,
uninstall the dev app once and reinstall. The dev app also takes a plain local server:
`FLAVOR=dev TV_URL=http://<your-ip>:3001/tv ./build.sh`.

There's no Gradle. The script uses the plain SDK tools (aapt2, javac, d8, zipalign,
apksigner) and Google's bundletool. The first run downloads JDK 17 and the Android tools (~750 MB)
into `~/.cache/smallhours-android/`. Launcher icons, adaptive foregrounds, the splash wordmark,
and the Night-Navy TV banner are generated from the canonical SVG brand art in
`../public/images/` by `tools/GenArt.java` at build time.

## Signing key — back it up

The first build creates `keystore/smallhours-tv.jks` and its `keystore/password`
(both gitignored). **Every future update must be signed with this same key.**
Otherwise Android refuses to install it over the old version, and the old app has to
be uninstalled first. Keep a copy somewhere safe.

## Google Play

Store texts, form answers and the release steps are in [`store/README.md`](store/README.md). Two things to know:

- Google Play takes the **bundle** (`.aab`), not the APK. Every "Docker image" run on `main` keeps one
  as the artifact `smallhours-tv-aab`. It refuses a `VERSION_CODE` it has seen before.
- An app can only be updated by one signed with the same key. The download is signed with our key. If
  Google Play signs with a key Google made, the two cannot replace each other: the TV's owner has to
  uninstall one first. See "The signing key" in the store guide.

## Publishing (CI)

The served APK is built by GitHub Actions, not on the server: `.github/workflows/docker.yml`
runs `REQUIRE_KEYSTORE=1 PUBLISH=1 ./build.sh` before building the Docker image, so every
image on GHCR carries the current app at `/download/smallhours-tv.apk`, and its version at
`/download/smallhours-tv.json`: the TV page tells a downloaded app when it is behind. Updating the TV app
is: change `android-tv/`, bump `VERSION_CODE`/`VERSION_NAME` in `build.sh`, push to main,
then `docker compose pull && docker compose up -d` on the server.

It needs two repository secrets:

- `ANDROID_KEYSTORE_BASE64`: `base64 -w0 keystore/smallhours-tv.jks`
- `ANDROID_KEYSTORE_PASSWORD`: the contents of `keystore/password`

Without them CI warns and the image ships without the APK. `REQUIRE_KEYSTORE=1` makes the
build fail rather than create a new key, which would break updates for installed TVs.
