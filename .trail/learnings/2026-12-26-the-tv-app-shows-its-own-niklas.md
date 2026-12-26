---
title: "The TV app shows its own screen when the server or the web engine fails, and Google Play needs our signing key"
author: Niklas
date: 2026-12-26
branch: feat/characters
id: l-c4275518
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/docker.yml"
  - AGENTS.md
  - android-tv/AndroidManifest.xml
  - android-tv/README.md
  - android-tv/build.sh
  - android-tv/res/values/strings.xml
  - android-tv/src/se/aldervall/smallhours/tv/MainActivity.java
  - android-tv/store/README.md
  - android-tv/store/SOUNDS.md
  - android-tv/store/graphics/feature-1024x500.png
---

## Decided
The Android TV app covers the page with its own message when the server answers with an error, when the web engine crashes (same room again, a new room after three crashes in a minute) and when the engine is older than Chromium 105, which the lobby's sizing needs.
The remote opens a small menu on the page (sound, end the game, privacy policy). Ending a game from the TV is open to whoever holds the remote, so nobody becomes a host; never in a pot room.
## Tried and ruled out
Clearing the "load failed" mark when a page starts: Android reports a server error before it reports the page start, so the raw 502 page was shown. The mark is cleared when the app itself starts a load.
Only muting the music on Home: the song kept running silently in the background. It is stopped.
## Watch out
Google Play made its own signing key for the app. A TV with the download from the website cannot be updated by the Play version unless Play is given our key, and that is only possible before the first open test or production release.
Rooms with money stay out of the app because of Google Play's rules.
In the code: android-tv/src/se/aldervall/smallhours/tv/MainActivity.java, android-tv/build.sh, android-tv/store/README.md, public/js/tv-app.js, public/privacy.html
