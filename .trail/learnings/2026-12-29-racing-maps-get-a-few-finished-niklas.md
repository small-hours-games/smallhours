---
title: "Racing maps get a few finished things close to the road instead of detail everywhere, Sunny Coast first"
author: Niklas
date: 2026-12-29
branch: feat/sculta-racing
id: l-db746f72
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-racing/client/lib/5-map-coast.js
  - games/arcade-racing/client/models/racing.bin
  - games/arcade-racing/client/tv-lib/models.js
  - games/arcade-racing/models.test.js
  - package-lock.json
  - package.json
  - scripts/models/build.mjs
---

## Decided
The owner found that the new car mostly looked better because time had been spent on it, and chose better surroundings before the other five cars, Sunny Coast first. A few finished things close to the road do more than many detailed houses far away. Sculta makes the standout objects; the map's own code places them, repaints them and adds crowds, flags and planks.

The start arch, grandstands, villas, beach bars, harbour and chapel are drawn together with the rest of the map, so they cost almost no extra draw calls (the turning Ferris wheel costs two). Without the model file the old houses and huts come back.

## Tried and ruled out
- Full detail on every villa and dense crowds: a picture reached 52,800 triangles, the limit is 45,000. Now every other villa stays simple, crowds are thinner and the edges of windows are left out.
- Counting triangles at twenty places on a lap: the fullest places were missed. Count all along the lap.
- Dark violet shade on walls: villas seen from the road are mostly in shade and looked muddy, so the shade is lighter now.

## Watch out
The fullest picture is at about 44,500 triangles, so something new near the first beach must replace something else. Speed on a real TV was not measured when this was saved.

In the code: `games/arcade-racing/client/lib/5-map-coast.js` (`nice`, `keep`, `villa`, `stand`, `bunting`, `buildFerris`), `scripts/models/`, `?models=old` on the TV page. The model file is zipped now (`DecompressionStream`).
