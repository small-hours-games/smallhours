---
title: "A drift boost in Racing needs the throttle, and rewards the good drifter most"
author: Niklas
date: 2026-12-27
branch: feat/swedish-card-action-games
id: l-d7198f4e
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-racing/audio.test.js
  - games/arcade-racing/client/lib/1-car.js
  - games/arcade-racing/client/lib/audio.js
  - games/arcade-racing/client/lib/hud.js
  - games/arcade-racing/driving.test.js
  - package-lock.json
  - package.json
---

## Decided
- The owner wants a good drifter to be faster than a driver on the perfect clean line. The boost now pushes harder at each level and the higher levels come sooner. Measured with the best drift in every bend, a perfect drifter gains about 1 to 3 seconds a lap (before: 0.2 to 0.7).
- Level 1 stays mild, because beginners get it by accident.
- The boost only pushes with the throttle down and off the brake, and fades at top speed.

## Tried and ruled out
- Only making the boost last longer: hardly any gain.
- A strong push that ignores the pedals: careless drivers hit walls. With the throttle deciding, the wall hits went away.
- Judging by the computer's own drifting driver: it makes many short, slow drifts and loses to the clean driver whatever the boost is.

## Watch out
- The numbers come from simulation, not from people with phones.
- The test that guards the approved driving runs with the old boost values on purpose, so it still catches any other change.

In the code: DRIFT in games/arcade-racing/client/lib/1-car.js, games/arcade-racing/driving.test.js; the lengths of the boost sounds in audio.js follow DRIFT.gives.
