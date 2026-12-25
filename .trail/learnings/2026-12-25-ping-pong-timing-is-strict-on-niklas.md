---
title: Ping pong timing is strict on the direct connection and forgiving only over WebSocket
author: Niklas
date: 2026-12-25
branch: feat/ping-pong
id: l-29f989b2
scope: repo
status: active
src: agent
touches:
  - games/arcade-ping-pong/client/lib/4-practice.js
  - games/arcade-ping-pong/client/lib/5-match.js
  - games/arcade-ping-pong/client/tv.js
  - games/arcade-ping-pong/match.test.js
  - games/arcade-ping-pong/racket.test.js
  - package-lock.json
  - package.json
---

## Decided
After playing on a real phone the user felt the ball could be hit before it was on their side. The direct phone connection runs at 60 Hz with next to no delay, so the user wants it trusted, with an exception for WebSocket. A swing counts only from about 0.13 s before the best moment (less in fast rallies) and the ball is struck at the racket, never further out; earlier swings miss and the TV says "Too early". On the direct line a player's usual delay is forgiven up to 0.05 s, for the TV picture; a swing that came round by the server gets 0.13 s and a longer late side. It is decided swing by swing, by which copy arrives first, so one lost packet is forgiven too.

## Tried and ruled out
- Holding on to an early swing until the ball came within reach: a swing 0.34 s ahead struck the ball right after its bounce, far out over the table.
- The same forgiveness for every connection: it hid good timing on the direct line.

In the code: DIRECT, RELAYED, EARLY_S and NEAR_M in games/arcade-ping-pong/client/lib/5-match.js, `relayed` in client/tv.js, HIT_FROM in 4-practice.js.
