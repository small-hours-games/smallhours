---
title: Tennis on the TV draws only when something on court moves
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 5, tokens: 36725 }
id: l-8164f68d
scope: repo
status: active
src: agent
touches:
  - package-lock.json
  - package.json
  - public/css/light-lobby.css
  - public/host.html
  - public/js/branded-qr.js
  - ".playwright-mcp/render-measure.js"
  - games/arcade-tennis/client/tv.js
---

## Decided
- The tennis TV loop still steps the simulation every frame but only calls renderer.render when something visible changed: ball in play (rally, serve toss), a swing or live racket pose, a player moving, an arm or racket still settling, the camera moving, the ball trail, or sparks/bounce rings (markBusy keeps drawing while they fade). A resize, a point award and the point reset force one redraw; a still court is redrawn once a second as a safety net.
- Measured in Playwright (?tv=1, CPU throttled 4x): waiting to serve went from 60 frames/s, ~8,650 draw calls/s and 65 % main thread to 1 frame/s, ~140 draw calls/s and 11 %. Rallies are unchanged (~56 frames/s); each frame is ~145 draw calls.

## Tried and ruled out
- The other TV loops (Runner, Tilt-Ball, the topbar show) are in motion the whole time they run, so drawing on demand would save little there.

## Watch out
- Anything new that changes the 3D scene without moving the ball or a player (a new idle animation, an effect, a teleport) must mark the frame: call markBusy(seconds) or set threeApp.forceRender, or it shows up to a second late.

In the code: needsRender, markBusy, IDLE_REDRAW_MS and the forceRender sets in resetForNextPoint, awardPoint and the resize handler, games/arcade-tennis/client/tv.js.
