---
title: "Runner's race runs without a picture, always leaves one clear lane, and a raised phone is read by its speed"
author: Niklas
date: 2026-12-25
branch: feat/runner-obstacles
id: l-d25dad57
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - README.md
  - games/arcade-runner/client/lib/audio.js
  - games/arcade-runner/client/lib/world.js
  - games/arcade-runner/client/phone.html
  - games/arcade-runner/client/phone.js
  - games/arcade-runner/client/style.css
  - games/arcade-runner/client/tv.js
  - games/arcade-runner/index.js
  - games/arcade-runner/race-over.test.js
---

## Decided
- The race (road, obstacles, lives, bumping, AI, countdown) is one file without any drawing, so tests can play hundreds of races in seconds. The TV script only draws what the race reports.
- Every row leaves one clear lane, at most one step from the last one. A barrel rolls towards the runners and arrives early, so it may not start in the lane that was clear a moment ago either.
- Hitting the front of a truck costs a life and throws the runner up on its roof: a solid truck would otherwise hold a runner inside it.
- The race waits until every person has jumped once, but at most 15 seconds, so no phone and no host can hold it up.
- AI runners miss more the longer the race lasts: half are out after about 50 seconds, all within about two minutes.
- Raising the phone counts by its speed upwards (0.75 m/s), not by the jolt. A tap jolts the phone without moving it, and lowering it ends in an upward jolt too.

## Tried and ruled out
- A short memory for gravity (0.8 s) on phones that cannot tell it apart from movement: weak raises were missed and a very hard lowering counted as a jump. 1.5 s fixed both.

## Watch out
- The raise is tuned on made-up movements only, not on a real phone yet.
- Anything tall must get out of the way once it is behind the runners, or it stands right in front of the camera.

In the code: `games/arcade-runner/client/lib/race.js`, `games/arcade-runner/client/tv.js` (onRace, placeItem), `games/arcade-runner/client/phone.js` (liftDetector), `games/arcade-runner/race.test.js`.
