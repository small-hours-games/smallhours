---
title: "Ping Pong players stand with the forehand side open, and big TV parts stay off the phones"
author: Niklas
date: 2026-12-25
branch: feat/ping-pong-racket
id: l-3a82fa46
scope: repo
status: active
src: agent
touches:
  - src/games/client.js
---

## Decided
- A player stands a little towards the backhand corner, like a real table tennis player, and the own serve is held on the forehand side. Niklas, right-handed, played mostly backhands because the balls came there: only 39 % came to the right of the racket and the own serve was on the wrong side. Now about 70 % come to the forehand, for both hands.
- Niklas tried it and said the forehand feels a bit better, then asked for the big lift. How strokes are read is locked since then: ask before changing it.
- Scripts only the TV needs are kept apart from the ones phones load. Every phone loads the scripts of every game when it joins, so 3D scenes there make joining slower for everybody.
- Text and score that change during play are drawn inside the 3D picture, not as page elements over it.

## Tried and ruled out
- Balls spread evenly over the table with the player in the middle: feels like a left-handed character, because from the reading grip a backhand needs less turning than a forehand.
- A computer that sends 73 to 98 % of the balls to the forehand: far too easy (75 % of the points on normal).
- A softer block on easy so that weak players get more balls back: somebody who only held the phone still beat one rival in 42 of 60 matches.

## Watch out
- The levels are tuned with simulated people: recorded strokes with 40 to 90 ms of timing scatter. Real players may need other numbers.
- The time limit for an early swing is 0.15 s since the new stroke reading, not 0.13 s as in the first version.

In the code: `client/lib/3-hand.js` BODY_X and HOME, `client/lib/5-match.js` OPEN_SIDE and EARLY_S, `client/lib/rivals.js`, `client/tv-lib/`, `src/games/client.js` scriptsFor.
