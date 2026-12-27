---
title: "In Midnight Runner the arrows lie at the bottom of the phone and jump above them, because dodges kept turning into jumps"
author: Niklas
date: 2026-12-27
branch: main
cost: { minutes: 3, tokens: 103709 }
id: l-393d987f
scope: repo
status: active
src: agent
touches:
  - games/arcade-runner/client/phone.js
  - games/arcade-runner/client/style.css
---

## Decided
- Players often jumped when they meant to change lane. The arrows were a thin row between the big jump button and the tap-to-jump pad, so any near miss was a jump. The arrows are now the tallest buttons, at the bottom where the thumbs rest, with a gap that does nothing below the jump button.
- When a swipe is unclear, the lane change wins: a swipe jumps only when it is clearly upwards, and a short sideways flick is a lane change.
- Raising the phone does not count for 0.3 s after a lane change, because the press or swipe jolts the phone.

## Tried and ruled out
- Waiting to see whether a touch on the jump button becomes a swipe: it would delay every jump. It jumps at once, and a sideways slide then also changes lane.

## Watch out
- Checked with simulated touches and still pictures only, not on a real phone yet.

In the code: `games/arcade-runner/client/phone.js` (swipeOf, DODGE_QUIET_MS), `games/arcade-runner/client/style.css` (.rn-dpad-row).
