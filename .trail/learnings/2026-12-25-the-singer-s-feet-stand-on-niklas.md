---
title: "The singer's feet stand on the floor and her legs follow her hips, so her body can move in a wave"
author: Niklas
date: 2026-12-25
branch: feat/singer-hips-and-chest
id: l-d2d6fbe8
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - package-lock.json
  - package.json
  - public/js/lobby-singer.js
  - tests/frontend/lobby-show.test.js
---

## Decided
Niklas wanted her legs and torso as fluent as in the "No Lie" dance. In that video the hips slide over feet that stand still, the chest answers a moment later, and a foot leaves the ground only to go somewhere. So in a dance the feet now have their own place on the stage and the legs are bent to reach them. Her waist is a separate part. The hips are ahead of the beat, the chest is behind it, and only the arms are right on it.

## Tried and ruled out
- Legs that hang from the hips, as before: every sway of the hips swung the feet along, so the sway had to stay small and she looked stiff.
- Letting the feet wait at their old spot on a long way: she ended up in the splits. They now keep up with her.

## Watch out
Jumps, the flip and the riser still use plain joint angles. The place of the feet has to be filled in there too, or her legs tilt for a moment when the dance starts or stops.

In the code: `wave` and `feet` (pure) and `stand` in `public/js/lobby-singer.js`.
