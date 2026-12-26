---
title: "On a TV the characters are lit per corner, and see-through car windows are drawn apart from the car"
author: Niklas
date: 2026-12-26
branch: feat/characters
id: l-23bccff8
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-racing/client/lib/cars.js
  - games/arcade-racing/client/tv-lib/drivers.js
  - public/js/character-skin.js
  - scripts/characters/look.mjs
---

## Decided
Measured on the test TV, the new characters cost 4 to 8 frames a second in Tennis, Ping Pong and Racing. The bodies, bones and triangles were free; the per-pixel skin was the whole cost. A TV now gets a second skin that works out light, rim and mirror per corner and keeps only relief, shine and eyes per pixel. Close up it looks almost the same. Tennis and Ping Pong are back at 58 to 60.

Racing's windows are a small part of their own. With three or four players only drivers close by are drawn and all are posed less often.

## Tried and ruled out
- Skipping only the shine on a TV: too little, Tennis with two views stayed at 52 to 55.
- Making the whole car see-through for the sake of its windows: the TV then paints the road and the sky behind the car first, and a one-player race fell from 59 to 45.

## Watch out
- Racing with four players runs at 47 to 50 in the crowded first ten seconds, as it did before the characters.
- Find a cost by switching one part off at a time on the TV, back and forth: the first seconds of a match are always slower, so two runs after each other mislead.

In the code: `public/js/character-skin.js`, `games/arcade-racing/client/lib/cars.js`, `games/arcade-racing/client/tv-lib/drivers.js`.
