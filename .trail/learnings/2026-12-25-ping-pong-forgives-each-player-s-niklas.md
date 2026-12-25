---
title: "Ping pong forgives each player's usual delay, and rallies get faster so that they end"
author: Niklas
date: 2026-12-25
branch: feat/ping-pong
id: l-c330636e
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-ping-pong/client/lib/2-ball.js
  - games/arcade-ping-pong/client/lib/4-practice.js
  - games/arcade-ping-pong/client/lib/audio.js
  - games/arcade-ping-pong/client/phone.js
  - games/arcade-ping-pong/client/style.css
  - games/arcade-ping-pong/client/tv.js
---

## Decided
Ping pong learns how late each player's swings usually are and forgives that much (at most 0.11 s), because the TV picture, Wi-Fi and reflexes make everybody late by about the same time. A racket that is only held out sends back soft, plain balls; fast or spinning balls fly off it, so holding still loses. Rallies speed up and the time to hit gets shorter with every stroke, so two good players do not rally forever. Two people get left and right halves, one person against the AI the whole TV (the user's wish).

## Tried and ruled out
- Fixed time to hit, without the rally getting faster: two steady players rallied over a thousand strokes and a match never ended.
- An AI that errs a little more with every stroke of a rally (2 % each): every simulated player beat it, even one whose swings were 0.12 s off. Now it errs less while it is behind.
- Letting a held-out racket return every ball: holding still won 74 % of the matches.

## Watch out
Strengths come from simulated players, not from people. Events that happen between two steps (a stroke, a toss) must be handed over by the next step: emptying the list at the start of a step lost the serve's sound and buzz.

In the code: games/arcade-ping-pong/client/lib/5-match.js (createMatch, LAG_MOST_S, haste, calm, plan, block), games/arcade-ping-pong/match.test.js
