---
title: "Ping Pong's racket must be tuned on soft strokes too, not only on hard ones"
author: Niklas
date: 2026-12-25
branch: feat/ping-pong-racket
id: l-36d3f73e
scope: repo
status: active
src: agent
touches:
  - games/arcade-ping-pong/client/lib/1-racket.js
  - games/arcade-ping-pong/client/lib/2-ball.js
  - games/arcade-ping-pong/racket.test.js
  - package-lock.json
  - package.json
---

## Decided
- Niklas recorded his strokes a second time, played at ease: about 60 % as fast. The racket tuned on the first, hard recording read 45 of 54 of them right, with 18 false strokes; now 53, with 5. Soft topspins still come out as drives, because he held the glass up. That is probably why the forehand still felt only "a bit better". Both recordings are now tests; any change to the reading must pass both.
- At ease the arm drops forward before a forehand. That looks like a chop a tenth of a second too early, so a steep drop with an open face only counts when it is fast.
- After a soft stroke the arm comes back at up to half its speed within 0.9 s. That is not a stroke: no ball is back that soon.

## Tried and ruled out
- Fine-tuning the limits by random search on half of the strokes: up to 38 % better on that half, no better or worse on the other. Round values that several searches agreed on were kept.
- Counting nothing under 2.6 m/s: loses real soft touches at a quarter of the speed.

## Watch out
- A chop now has to be swung firmly (10 m/s). No chops have been recorded yet, nor a left hand or an iPhone.

In the code: `client/lib/1-racket.js` FALL, HOME_SHARE, NO_LOOK; `tests/frontend/fixtures/ping-pong-strokes/`.
