---
title: "The lobby singer dances a K-pop routine that hits on the beat, instead of jumping on every beat of a drop"
author: Niklas
date: 2026-12-25
branch: feat/singer-golden-dance
id: l-7a1bdb98
scope: repo
status: active
src: agent
touches:
  - package-lock.json
  - package.json
  - public/js/lobby-show.js
  - public/js/lobby-singer.js
  - public/js/lobby-stage.js
  - tests/frontend/lobby-show.test.js
---

## Decided
- Niklas asked for a dance like the "Golden" dance cover, so most of the jumps, kicks and spins went. Each move is four poses, one per beat: struck on the beat, held for a moment, then flowing into the next. Only a jump into a drop and the flip are left of the acrobatics.
- A long drop runs the routine from the top and always ends with the floor drop and the flip. The drops in the song are 1 to 15 bars long, so a plain eight-bar loop would have been cut off before its finale.
- In the drops the robots copy her arms half a beat later. Elsewhere they keep their own steps.

## Tried and ruled out
- Hands meeting above her head, as in the video: her head is too big for her arms to reach over it. They go straight up beside it instead.

## Watch out
- After a flip her rotation is a full turn. Blend it into the next pose without resetting it and she spins backwards.
- This replaces only the "jumps on nearly every beat" part of the earlier decision about the lobby show; the rest of that one still holds.

In the code: strike, moveOf and ARM in public/js/lobby-singer.js, follow in public/js/lobby-stage.js.
