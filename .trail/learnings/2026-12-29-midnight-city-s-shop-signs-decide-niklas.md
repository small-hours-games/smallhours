---
title: "Midnight City's shop signs decide what stands on the roofs, and far things get a simple version"
author: Niklas
date: 2026-12-29
branch: feat/sculta-racing
id: l-3d1cd3ca
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-racing/client/lib/5-map-city.js
  - games/arcade-racing/client/models/racing.bin
  - games/arcade-racing/map-city.test.js
  - games/arcade-racing/models.test.js
  - package-lock.json
  - package.json
---

## Decided
The city got the same treatment as the coast, and its shop signs decided what to build: a noodle bowl, a cocoa mug, an owl, an arcade stick and a milkshake stand on the roofs of the shops with those names. Those houses are kept low, so the driver sees the roof. Cinemas, diners and grandstands get a reserved place before the houses are laid out.

The city had no simple version for things far away: everything within reach was drawn in full. Now each piece of the lap holds a near and a far version in one mesh, and one of them is drawn, so it costs no extra draw calls.

## Tried and ruled out
- Adding the new things in full everywhere: 57,340 triangles in one picture, the limit is 45,000.
- Grandstands after the start line: the drivers waiting at the start could not see them. They stand beside the waiting cars now.

## Watch out
A TV showed up to 2,500 triangles more than the same place on a computer, so stay well under the limit there. The city's speed on a TV was not measured when this was saved.

In the code: `games/arcade-racing/client/lib/5-map-city.js` (`SHOWS`, `showAt`, `near` and `far` in `pieces`, `levels`, `simple`).
