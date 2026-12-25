---
title: "The ping pong racket reads its speed from how the phone turns, not from the accelerometer"
author: Niklas
date: 2026-12-25
branch: feat/ping-pong
id: l-4102ab22
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - public/css/light-lobby.css
---

## Decided
The ping pong racket gets its speed and direction from how fast the phone turns (an arm of 0.45 m from the elbow to the blade), not from the accelerometer. A stroke is reported when that speed has just peaked, and a much faster stroke within 0.15 s replaces a wind-up that touched the ball first.

## Tried and ruled out
Adding up the accelerometer to get the racket's speed. On the ten recorded Tennis swings it gave 6 to 32 m/s pointing towards the player in nearly every swing, because during a swing the sensor mostly feels the pull towards the body. With the rule that drops backswings, almost no swing counted.

## Watch out
Tuned on recorded Tennis swings and made-up movements only; real ping pong strokes are smaller and need tuning with a real phone. A small lift (the toss of a serve) still comes from the accelerometer, because lifting turns nothing.

In the code: games/arcade-ping-pong/client/lib/1-racket.js (createRacket), games/arcade-ping-pong/client/lib/3-practice.js (TAKEOVER_S), games/arcade-ping-pong/racket.test.js
