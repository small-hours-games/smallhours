---
title: "Racing scenery shows full detail only in the half of a block that is close by, and small pictures use half the distance"
author: Niklas
date: 2026-12-29
branch: feat/sculta-racing
id: l-926a806e
scope: repo
status: active
src: agent
touches:
  - games/arcade-racing/client/lib/5-map-snow.js
---

## Decided
With three or four players each picture is half as high, so scenery, road and the other cars turn plain at about half the distance. The player's own car always stays detailed.

A block of scenery is cut in two, and only the half near the camera is drawn in full. The list of corners repeats a few parts at its end, so every combination is still one unbroken range and costs no extra draw call.

The cut goes where corners times reach is smallest, not where both halves weigh the same.

## Tried and ruled out
- Only shortening the distance on the snow map: a block is 160 m wide and turned detailed as a whole, so it saved little.
- Cutting a block in two halves of equal weight: one thing at the far end landed in the near half, which then reached across the whole block and was drawn in full almost always. A test with two groups 100 m apart caught it.
- Smaller blocks: more draw calls, and those are near their limit too.

## Watch out
- Triangles are not what slows the snow map with four players: about 10 % fewer, and still 56.4 frames a second against 58.5 with the old look (three races each, in turns, on the owner's TV). The cause is not found; the coast did get within one frame.
- The first race after the TV app starts measured low both times. Let one race go by before counting, and race new and old in turns.

In the code: `halves` and `geometry` in `games/arcade-racing/client/lib/5-map-snow.js`, `range` in `5-map-coast.js`, `FAR_SMALL` in `road.js`, `FAR` in `cars.js`; tests in `map-snow.test.js` and `map-coast.test.js`.
