---
title: "All six Racing cars get sculpted bodies, but only the nearest one is drawn in full"
author: Niklas
date: 2026-12-29
branch: feat/sculta-racing
id: l-663a6c2e
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-racing/client/lib/5-map-coast.js
  - games/arcade-racing/client/lib/5-map-snow.js
  - games/arcade-racing/client/lib/cars.js
  - games/arcade-racing/client/models/racing.bin
  - games/arcade-racing/client/tv-lib/models.js
  - games/arcade-racing/models.test.js
  - package-lock.json
  - package.json
  - scripts/models/build.mjs
---

## Decided
The five other cars got sculpted bodies like the Comet, at the size of the old ones, so driving and walls stay the same. Only the car nearest the camera is drawn with it. The model file stores steps between numbers instead of the numbers, which made it a third smaller without losing anything, so the promise of 300 kB for all models holds.

## Tried and ruled out
- Full detail for every car close by: at the start and in a pack two or more cars counted at once and the snow map went over 45,000 triangles.
- Raising the 300 kB limit: the file was 351 kB, but only because of how it was packed.
- Simple cars from 28 m: a car 30 m away should keep its normal shape (a test says so), so it is 31 m.

## Watch out
- Measure a map with the Comet in front: it has the most triangles. Earlier numbers were taken behind the van and looked about 1,000 too good.
- The snow map, the city after its last change and these cars were not measured on a real TV when this was saved.
- Pictures taken in the first second show empty logo panels: the logo loads a moment later.

In the code: `eachView`, `FAR`, `DRESS` in `games/arcade-racing/client/lib/cars.js`; `SHM2` in `scripts/models/build.mjs` and `client/tv-lib/models.js`.
