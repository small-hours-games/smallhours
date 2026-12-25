---
title: "Ping Pong forehands failed because they were read as chops, not because the sides were mixed up"
author: Niklas
date: 2026-12-25
branch: feat/ping-pong-racket
id: l-ad65ddcc
scope: repo
status: active
replaces: l-1cb95e24
src: agent
touches:
  - games/arcade-ping-pong/client/lib/1-racket.js
  - games/arcade-ping-pong/client/lib/2-ball.js
  - games/arcade-ping-pong/client/lib/3-hand.js
  - games/arcade-ping-pong/client/lib/4-practice.js
  - games/arcade-ping-pong/client/lib/5-match.js
  - games/arcade-ping-pong/client/phone.js
  - games/arcade-ping-pong/client/style.css
  - games/arcade-ping-pong/client/tv.js
  - games/arcade-ping-pong/match.test.js
  - games/arcade-ping-pong/racket.test.js
---

## Decided
- The owner's rule: glass side is forehand, back of the phone is backhand, starting from holding the phone as if reading it. Mirrored for left-handers.
- 59 real strokes from the owner showed the cause: 12 of 13 normal forehands and 5 of 6 smashes were read as chops, because an open racket face counted as cutting under the ball. In the reading grip the face is always open in a forehand. Now only an open face that also moves down is a chop.
- A stroke is judged by its shape over the way the blade travels, not by speed alone. Wind-ups and the way back to ready are then left out, and soft strokes look like hard ones.
- "Too early" is only said when the ball is lost, because the real stroke may still come.

## Tried and ruled out
- "The game mixes up the glass side and the back": believed from reading the code, wrong. The old racket had the right side in every recorded stroke.
- Four readers were built on half the recording and judged on the other half. Gyro first was hardly faster; a state machine lost very soft strokes.
- A stricter check of the way back from a forehand removed more false backhands but cost up to 7 of 54 real strokes when the aim was 25 degrees off.

## Watch out
- One right-handed person, one Android phone, only hard strokes. Soft strokes, left hand and iPhone are calculated from these.
- Swinging straight back for a second forehand can still be read as a weak backhand. Chops were never recorded.

In the code: games/arcade-ping-pong/client/lib/1-racket.js and 2-ball.js, tests/frontend/fixtures/ping-pong-strokes, games/dev-stroke-lab and scripts/fetch-strokes.mjs to record more.
