---
title: "In Tennis the screen facing decides forehand or backhand, the swing's world-vertical direction decides the shot, and the TV solves each arc to a target depth"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 16, tokens: 179272 }
id: l-e1357813
scope: repo
status: active
src: agent
touches:
  - package-lock.json
  - package.json
  - GEMINI.md
  - AGENTS.md
  - tests/frontend/tennis-physics.test.js
  - tests/frontend/arcade-controllers.test.js
  - ".playwright-mcp/tennis-flow.js"
  - games/arcade-tennis/client/phone.js
  - games/arcade-tennis/client/tv.js
---

## Decided
- Forehand/backhand comes from which way the phone screen faces at the start of the swing (screen to the sky = forehand, to the ground = backhand), read from the absolute deviceorientation pose, not the recentered one. The face is sampled at swing onset because the wrist rolls through contact. Side-on phones fall back to the old sideways-push rule.
- The shot type comes from the swing direction in the world frame (racket acceleration projected on world up from beta/gamma, or on the gravity estimate when there is no orientation): steeply up = lob, up = topspin, level = flat, down = slice, hard and steeply down = smash. "Auto" is the default; the shot buttons override the type but lift and spin still travel to the TV.
- The TV no longer uses fixed launch heights. shotVelocity and serveVelocity solve the arc in closed form to land at a target depth under gravity plus spin; a clean hit is always lifted over the net, a mishit sprays long when swung hard and short when soft. Serves aim at the diagonal service box and carry more topspin the harder they are hit.
- Using the wrong wing for the side the ball is on still returns it, but slower, without the sweet spot and pulled to the middle ("LATE BACKHAND").
- The AI decides once per incoming shot whether it misses (8 % on easy balls, up to ~45 % on fast spun ones), so rallies can end on a good shot.

## Tried and ruled out
- Fixed vy per shot type (the old model): every soft shot (0.8x) and soft serve fell into the net, and full-power serves landed 15 m out, so most points ended on NET! regardless of the player.
- Reading forehand/backhand from the sign of sideways acceleration: it depends on how the phone is held and swapped sides for many grips.

## Watch out
- Thresholds (FACE_SIDE_THRESHOLD 0.25, vertRatio cut-offs 0.9 / 0.2 / -0.25 / -0.8, smash speed 1.3) are tuned on synthetic sensor data only; check them on real Android and iPhone swings.
- Desktop Chromium exposes DeviceMotionEvent.requestPermission, so the phone page waits for a real tap on "Tap to Activate Racket" before sensors attach; automated tests must click it.
- The server reads each game's phone.html at startup; restart it after editing the markup.

In the code: upVector, sideFromFace, classifySwing, finalizeCapturedSwing in games/arcade-tennis/client/phone.js (window.SH_TENNIS_SENSOR); wingFor, shotVelocity, serveVelocity, botMissChance, stepBall, bounceBall in games/arcade-tennis/client/tv.js (window.SH_TENNIS_PHYSICS); tests in tests/frontend/tennis-physics.test.js and tests/frontend/arcade-controllers.test.js.
