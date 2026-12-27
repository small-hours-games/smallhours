---
title: "The Ping Pong racket must stay at the ball while it swings, or it is drawn far from the ball it hits"
author: Niklas
date: 2026-12-27
branch: fix/ping-pong-forehand
cost: { minutes: 2, tokens: 28317 }
id: l-4b50d46d
scope: repo
status: active
src: agent
touches:
  - games/arcade-ping-pong/client/lib/3-hand.js
  - games/arcade-ping-pong/hand.test.js
---

## Decided
- "The racket is too off" meant where it is on the TV. The swing's own turning and pushing were added on top of the place the racket had glided to, so at the hit the blade was 20 to 60 cm from the ball in the owner's recorded strokes. With a ball on its way that throw is now at most 10 cm; after the hit the racket swings out freely.

## Tried and ruled out
- 14 and 20 cm: backhands were still drawn up to 27 cm beside the ball.

## Watch out
- Measured from recordings, not looked at on a TV when this was saved. The hit itself never depended on the drawn place, so scoring tests cannot see this fault.
- The computer's arm reaches for the ball by itself and must not be limited.

In the code: `games/arcade-ping-pong/client/lib/3-hand.js` (CLOSE, FREE), `games/arcade-ping-pong/hand.test.js`.
