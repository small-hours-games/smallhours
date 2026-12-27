---
title: "Ping Pong forehands are steered from their own usual line, and each side has its own timing delay"
author: Niklas
date: 2026-12-27
branch: fix/ping-pong-forehand
cost: { minutes: 7, tokens: 112312 }
id: l-d17d484a
scope: repo
status: active
src: agent
touches:
  - games/arcade-runner/client/phone.js
  - games/arcade-runner/client/style.css
  - package-lock.json
  - package.json
  - tests/frontend/arcade-controllers.test.js
  - games/arcade-ping-pong/client/lib/2-ball.js
  - games/arcade-ping-pong/client/lib/5-match.js
---

## Decided
- The owner found good forehands hard and backhands easier. His recordings show that a forehand always swings and faces across the body, so nearly every one went to the same side of the table. Its usual line is now taken out, mirrored for left-handers, and only what differs from it steers the ball.
- A soft forehand is read about 5 ms after its hardest turning, a soft backhand about 50 ms. One learned delay for both fitted neither. Each side now learns its own.

## Tried and ruled out
- Ending the time to hit by each side's own delay: missed soft forehands went from 5 to 9.5 %, because the quicker side got less time. Whether a swing counts goes by the slower side, how clean it is by its own.
- More topspin for forehands, and steering them more sharply: no difference beyond the noise in simulated matches.

## Watch out
- Players win more points in simulation than before (normal: 69 to 75 % with hard strokes, 56 to 67 % with soft ones), so the levels may need to be harder. Not tried on a real phone when this was saved.
- Tests with only the hard recording hid this: compare both sides with both recordings.

In the code: `games/arcade-ping-pong/client/lib/2-ball.js` (FH_ACROSS), `games/arcade-ping-pong/client/lib/5-match.js` (lags, slowest).
