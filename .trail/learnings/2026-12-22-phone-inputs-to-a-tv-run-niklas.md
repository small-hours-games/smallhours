---
title: "Phone inputs to a TV-run game go over the WebRTC channel and the WebSocket at once, because the fast channel silently loses them"
author: Niklas
date: 2026-12-22
branch: perf/controller-latency
id: l-9490a94c
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/README.md
  - games/arcade-runner/client/phone.js
  - games/arcade-runner/client/tv.js
  - games/arcade-tennis/client/phone.js
  - games/arcade-tennis/client/tv.js
  - games/arcade-tilt-ball/client/phone.js
  - games/arcade-tilt-ball/client/tv.js
  - public/host.html
  - public/player.html
---

## Decided
- A one-off input (tennis swing or toss, Runner left/right/jump) is sent on both lines with one id, and the TV plays the first copy. Measured with real browsers in a network namespace with emulated Wi-Fi: with 4 % packet loss about 6 % of swings and taps were lost before and none after; with P2P traffic blocked, 40 of 40 were lost before and none after. Streams (racket pose) stay on the channel alone.
- The network was not the slow part. On a healthy LAN a touch reaches a TV frame in about 15 ms; reading a swing takes about 50 ms after its peak. The swing now fires at 80 % of its peak instead of 70 % (mean 60 to 49 ms on the ten recorded swings).
- Tilt-Ball tilts go straight to the TV instead of as game actions, which made the server send the whole state to every phone for each tilt.
- The phone and TV pages join only after the game scripts have run. Before, a reloaded phone could get the game state first and sit in the lobby with a dead controller (seen in 1 of 5 parallel Runner reloads).

## Tried and ruled out
- Firing swings at 85 % or 90 % of the peak: the clean recordings pass, but with added noise 4 % and 10 % of swings fire before the real peak and some come out weaker.

## Watch out
- A data channel still reads "open" after its line has died; look at the connection state too.
- Benchmarks need the real GPU (ANGLE gl-egl): software rendering drops the TV to a few frames per second and hides everything else.
- Not measured on real phones, iPhone/Safari or a real TV.

In the code: public/js/input-link.js (SH.phoneLink, SH.tvLink), FIRE_BELOW_PEAK in games/arcade-tennis/client/phone.js, takeTilt in games/arcade-tilt-ball/client/tv.js, tests/frontend/input-link.test.js.
