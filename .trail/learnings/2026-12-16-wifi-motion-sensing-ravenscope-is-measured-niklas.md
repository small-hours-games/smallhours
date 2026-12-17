---
title: "WiFi motion sensing (RavenScope) is measured in Radar Lab before any game uses it; Freeze uses the phone's own motion instead"
author: Niklas
date: 2026-12-16
branch: feat/issue-163-radar-lab
cost: { minutes: 108, tokens: 756465 }
id: l-ca0b4ed3
scope: repo
status: active
src: agent
touches:
  - games/dev-radar-lab/client/lib/radar-dsp.js
  - games/dev-radar-lab/radar-dsp.test.js
  - games/dev-radar-lab/client/phone.html
  - games/dev-radar-lab/client/phone.js
  - games/dev-radar-lab/client/lib/radar-gates.js
  - games/dev-radar-lab/client/tv.js
  - android-tv/README.md
  - android-tv/build.sh
  - android-tv/tools/GenArt.java
  - package-lock.json
---

## Decided
- Issue #163 (sense people moving through WiFi with only the TV and phones) is handled as "measure, then pivot". Claude Opus 5.5 and two Gemini 4 models (via agy) agreed that both zero-hardware paths are likely to fail, so nothing ships on WiFi sensing until the Radar Lab gates pass on real living rooms.
- Gates per source: RTT >= 10 echoes/s with < 5 % lost, or TV RSSI >= 2 new values/s; median raw energy walking >= 3x empty and >= 2x empty-with-another-device-streaming; <= 1 false MOTION per 10 min in an empty room. The TV scores them live; numbers go on #163.
- Freeze (dance / freeze) uses each phone's own accelerometer, judged on the phone, with a touch pad for phones without sensors. The empty-lobby music etiquette uses lobby activity, not radio. Both work whatever the gates show.
- First real measurement for issue #163 (Dec 16, laptop with an Intel AX201, Android phone hotspot 3 m away, one person). Per-packet RSSI from the laptop's driver, with steady traffic on the link: the spread over 4 s windows reads 2.8x higher while walking than while sitting still (80 % of walking windows caught, 0 % false on the still minute). Over 2 s windows: 1.4x, 61 % caught.
- That is a best case: only a laptop driver gives per-packet RSSI. It is too slow for Freeze (needs about 0.25 s), so games use the phone's own motion sensor.
- Card games whose rules run on a developer's own server (card-remote) are called only on public addresses. The address is checked when the connection opens, so DNS tricks can't get past it, and redirects are never followed. Before this, anyone with an API key could make the dev server send requests into the LAN (10.10.0.x, the Docker host, 169.254.169.254).
- The `smallhours` developer CLI (npm and AUR package `smallhours-dev`) sits in `cli/` in this repo, so its tests run against the real /api/v1. It has no dependencies (Node 22). Rooms it opens pass { notify: false }, so they don't post to Discord.
- `play` only opens a room and prints the TV and phone links; the first phone starts the game. Starting through POST /api/v1/rooms/:code/start replaces the game without telling the connected phones.

## Tried and ruled out
- Reading RSSI fast on Android TV: AOSP refreshes WifiInfo RSSI about every 3 s in 1 dBm steps from one access point (multi-AP scans: 4 per 2 min and need location). Link-layer stats are system-only. Expected to fail the rate gate; the bridge exists only to measure it.
- getStats currentRoundTripTime for jitter: it refreshes too slowly, so the lab pings over its own DataChannel at 30 Hz.
- The RavenScope pipeline as ported (2.15x, never reaches MOTION on one link), the driver's beacon-signal average (1.00x) and ping timing through the hotspot to the internet (0.98x, cellular jitter). The phone hotspot also drops most pings to itself, so RavenScope's ping mode does not work there.
- Checking the webhook with fetch: Node's built-in fetch (undici) can't take a custom DNS lookup without adding undici as a dependency. node:http/https `request` takes a `lookup` option, so the guard needs no dependency.

## Watch out
- RavenScope's state machine can never return to EMPTY (it steps down against the lower level's threshold, and EMPTY's is 0). The JS port uses normal hysteresis instead; keep that if you re-port.
- A phone that is held measures its holder, not the room: lab phones must lie flat (the TV shows "not flat"), and the screen must stay on (Wake Lock), or the phone drops off WiFi.
- Recent desktop Chromium also has DeviceMotionEvent.requestPermission, so headless tests must click "Enable motion sensor" before synthetic DeviceMotionEvents count.
- One 8 m/s² jolt keeps a 250 ms RMS high across two checks; Freeze also needs 3 samples over the threshold so a table knock is not a move.

In the code: games/dev-radar-lab (client/lib/radar-dsp.js port, client/lib/radar-gates.js), android-tv MainActivity RadarBridge (window.SHRadar, ACCESS_WIFI_STATE), games/arcade-freeze (client/lib/freeze-motion.js), src/music/lobby-idle.js + public/js/lobby-idle.js (off by default, /admin Lobby Music).
- RSSI refreshes per received packet: an idle link gave 0.13 new values/s, while a busy link (20 pings/s) gave 6-8/s.
- Whole-dB RSSI can sit at one value, giving a still energy of 0 and absurd ratios: the gate floors the baseline at 0.3 dB.
- Calibrate on a truly still minute: one run where the person was not actually still spoiled the baseline. The numbers above are optimistic (one clean still minute, threshold chosen on the same data); a longer still/empty run with a held-out threshold is still to do.

In the code: games/dev-radar-lab/client/lib/radar-gates.js (BASELINE_FLOOR); the measuring scripts were throwaway (iw station dump + /proc/net/wireless at 20 Hz while pinging through wlan0).
- The repo has no license, so the CLI is UNLICENSED and its PKGBUILD says LicenseRef-unknown until one is chosen. Both npm names (smallhours, smallhours-dev) were free on 2026-12-17.
- Local development with a webhook on localhost needs CARD_WEBHOOK_ALLOW_PRIVATE=1. Never set it on dev or production.

In the code: src/cards/webhook-guard.js (isPrivateAddress, checkWebhookUrl, guardedLookup, postJson), used by validateRemoteSpec and dispatchRemoteWebhook in src/cards/remote-runtime.js; GET /api/v1/me and { notify: false } on POST /api/v1/rooms in src/transport/api-v1.js; CLI in cli/ (src/main.js commands, aur/PKGBUILD), tests in tests/cli and tests/cards/webhook-guard.test.js.
