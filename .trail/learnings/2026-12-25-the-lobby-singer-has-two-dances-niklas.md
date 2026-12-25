---
title: "The lobby singer has two dances: the long drops use both, the other drops take turns"
author: Niklas
date: 2026-12-25
branch: feat/singer-no-lie-dance
id: l-a5f84512
scope: repo
status: active
src: agent
touches:
  - package-lock.json
  - package.json
  - public/js/lobby-singer.js
  - tests/frontend/lobby-show.test.js
---

## Decided
The singer got a second dance, low and heavy, next to the first one, which is bright and high. In the two long drops the first dance opens and the second finishes, so the drop builds. All other drops alternate. Each dance keeps its own ending. The quiet parts were left alone on purpose, so the drops still stand out.

Moves in a wide stance keep her feet planted: the body rocks over them, and she does not travel to a new spot during those bars.

## Tried and ruled out
- Hands down between the knees in the squat, as in the video. On this small character it looked wrong from the front, so her hands rest on her knees.
- A hand pointed straight at the room as the final pose. Seen from the front the arm disappears and it looks like a hand on her chest, so the arm goes out to the side as well.

## Watch out
Judge every pose from the front, at the size of the TV bar. Arms that point at the viewer do not read.

In the code: `SECOND`, `ROUTINE`, `LONG`, `STAY` and `moveOf` in `public/js/lobby-singer.js`.
