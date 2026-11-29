---
title: "Drawing on demand does not help the lobby's live topbar show; its cost is per-frame layout and canvas work"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 5, tokens: 47349 }
id: l-702334e6
scope: repo
status: active
src: agent
touches:
  - games/arcade-tennis/client/tv.js
  - ".playwright-mcp/show-measure.js"
  - public/js/topbar-show.js
  - public/css/topbar-show.css
---

## Decided
- No render-on-demand for the topbar show. Measured in Playwright (?tv=1, CPU throttled 4x, show song playing): the robots are already drawn at most one per frame on a TV (~8-10 renders/s) and their pose changed before 100 % of those renders, and css() already skips unchanged style writes. There is nothing still to skip.

## Tried and ruled out
- Skipping robot renders when the pose is unchanged (it never is) and the lite quality (showQuality=lite): 86 % → 80 % main thread only.

## Watch out
- Where the time goes during the show: main thread 86 % (lobby without the show 16 %), of which JavaScript 25 %, style recalculation 21 % (~36/s), layout 5 % (~20/s) and ~35 % paint/canvas. A trace shows 425 of 429 layouts are not forced by JS: some style or animation change dirties layout every frame. Find that property (an animated top/left/width or a toggled class) before optimising anything else; the board shake (applyShake on every vote option and panel) and the fire/equalizer canvases are the other big per-frame costs.

In the code: createTopbarShow frame(), applyShake, drawFire and the eq canvas in public/js/topbar-show.js; createTopbarBotStage3d / renderActor; public/css/topbar-show.css.
