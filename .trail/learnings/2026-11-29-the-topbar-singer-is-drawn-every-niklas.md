---
title: "The topbar singer is drawn every other frame on a TV, because her SVG relayouts on every draw"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 7, tokens: 49761 }
id: l-8a5f2f84
scope: repo
status: active
replaces: l-702334e6
src: agent
touches:
  - public/js/topbar-show.js
---

## Decided
- On a TV (low power or a lowered show tier) drawSinger runs every other frame, like the board shake; the skipped time is added to the next draw so her hair swings at full speed.
- Why: tracing layout invalidations during the show showed the per-frame layouts come from her SVG: drawSinger rewrites the root group's transform and the limb paths (setD) every frame, which dirties her whole SVG tree (~500 elements/s). Hiding her cut the main thread by ~14 points.
- Measured (Playwright, ?tv=1, CPU throttled 4x, three 6 s samples per run): without the change 83/81/80 % main thread (avg 81 %), with it 84/69/63 and 80/77/75 % (avg ~75 %): about 6 points.

## Tried and ruled out
- Drawing on demand for the show (robot poses change before every render, css() already skips unchanged writes) and showQuality=lite (86 → 80 %).

## Watch out
- Single show measurements swing by up to 20 points; compare several samples per variant before trusting a difference.
- Layout itself is only 3-5 % of the main thread during the show; the big costs are JavaScript (~25 %), style recalculation (~18 %) and paint/canvas (~35 %). Moving her whole-body transform from SVG attributes to a CSS transform on the svg element is the next, bigger step (hair math uses the same matrix).

In the code: singerDt / singerHalfRate around the drawSinger call in createTopbarShow frame(), drawSinger and setD in public/js/topbar-show.js.
