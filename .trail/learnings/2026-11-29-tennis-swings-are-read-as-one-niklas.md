---
title: "Tennis swings are read as one movement each, from real recorded phone swings: wing from the screen facing at the hit, shot from the racket's world-velocity dir…"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 50, tokens: 199369 }
id: l-6c48c935
scope: repo
status: active
replaces: l-e1357813
src: agent
touches:
  - package-lock.json
  - package.json
  - games/arcade-tennis/client/phone.html
  - games/arcade-tennis/client/phone.js
  - games/arcade-tennis/client/style.css
  - games/arcade-tennis/client/tv.js
  - tests/frontend/arcade-controllers.test.js
  - tests/frontend/tennis-physics.test.js
  - public/js/avatar-3d.js
  - ".playwright-mcp/tennis-robots.js"
---

## Decided
- Thresholds come from 16 real swings recorded with a Swing Lab trace (Android, ~60 Hz), now kept as fixtures. A human swing lasts 230-550 ms with several peaks; peaks reach ~70 m/s² (soft) to ~230 (hard). One movement = one swing: start at 25 m/s², fire just after the main peak (below 70 % of it), then lock until the racket is calm (<15 m/s² for 150 ms). Speed maps 60 → 220 m/s² onto 0.6 → 1.85x.
- Wing: screen facing at the peak (hit), not at swing start — players start every swing screen-up and turn the wrist during it. Real forehands read +0.49…+0.88, backhands +0.22…-0.97, so the line is 0.35.
- Shot: integrate racket acceleration in the world frame (alpha/beta/gamma) and take the direction at top speed. Down (< -0.3) is slice, or smash when the peak is ≥190 m/s² or speed ≥10.5 m/s; up > 0.5 with a peak under 120 is a lob; up > 0.3 is topspin; else flat.
- Serve toss floats (gravity -11.5, from 1.5 m at 6 m/s): people need ~0.8 s from toss to hit. A hard swing while waiting to serve tosses and hits at once; a dropped toss says "TOSS AGAIN".
- The TV accepts a swing for a ball that was in reach during the last ~0.2 s ("LATE"), for sensing plus network delay.

## Tried and ruled out
- A 28 ms peak window with a 190 ms cooldown: one real swing fired 8-12 swings, and every swing saturated at 1.85x because the scale ended at 40 m/s².
- Reading the wing at swing onset: every recorded swing started screen-up, so everything was a forehand.
- The old full-gravity toss: the ball left the hitting zone after 0.68 s, so normal serves were silently ignored.

## Watch out
- Exact {0,0,0} acceleration is treated as "no linear acceleration" and skipped; synthetic tests must add a little noise for rest samples.
- Recorded only on one Android phone with Firefox; check an iPhone the same way before tightening thresholds.

In the code: SWING_* constants, classifySwing, finalizeCapturedSwing, onDeviceMotion in games/arcade-tennis/client/phone.js; TOSS_*, SERVE_*, ballWasInReach, tossHeight in games/arcade-tennis/client/tv.js; fixtures in tests/frontend/fixtures/tennis-swings/.
