---
title: "Snowy Peak gets life on the empty mountain, and measuring showed the far pines were the heavy part"
author: Niklas
date: 2026-12-29
branch: feat/sculta-racing
id: l-64005771
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-racing/client/lib/5-map-city.js
  - games/arcade-racing/client/lib/5-map-snow.js
  - games/arcade-racing/client/models/racing.bin
  - games/arcade-racing/map-snow.test.js
  - games/arcade-racing/models.test.js
  - package-lock.json
  - package.json
  - scripts/models/build.mjs
---

## Decided
Snowy Peak got the same treatment as the coast and the city. The village has chalets, a timber start arch, grandstands and market stalls. The empty stretches of mountain got most of it: huts, igloos with penguins, snow groomers, a ski jump, an ice palace by the lake and hot-air balloons.

Houses lose the sides that face away from the road, and the back row of the village stays simple even close by.

In the city, cinemas and diners now belong to the piece of street they stand in. As objects of their own they took the TV to 57 draw calls, and the limit is 55.

## Tried and ruled out
- Every chalet in full detail: 53,000 triangles in one picture at the start, the limit is 45,000.
- Making snowmen simpler and switching to simple shapes sooner: that saved only about 200 triangles. Measuring what each part costs showed that the land and its hundreds of far pines weigh most, so those lost their hidden trunks.

## Watch out
Count what each named mesh draws before cutting anything; guesses were wrong here. The draw calls on a TV were up to five more than on a computer, so aim for 50 there.

In the code: `games/arcade-racing/client/lib/5-map-snow.js` (`SIGHTS`, `sights`, `chalet`, `model`), `games/arcade-racing/client/lib/5-map-city.js` (`shows`).
