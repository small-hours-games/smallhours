---
title: "3D props for Racing can be written as short Sculta scripts, but only as a tool on the developer's machine"
author: Niklas
date: 2026-12-29
branch: feat/sculta-racing
id: l-661eaab2
scope: repo
status: active
src: agent
touches:
  - games/arcade-racing/client/tv-lib/models.js
---

## Decided
Sculta (an outside modelling tool, young, one author) is pinned to one version whose code was read, and used only to make a file. Nothing of it runs on the server, the TV or a phone. The game reads our own small packed file, and draws the old shapes when that file is missing or damaged. It is an experiment on dev: the owner compares old and new, and the loser is removed.

Detailed wheels are drawn only for cars near a camera, as one extra mesh per car; landmarks go into the maps' existing meshes and cost no extra draw call.

## Tried and ruled out
- A shadow value per corner on buildings: cut shapes leave long thin triangles, so flat walls got dark streaks. One value per flat wall works; wheels keep it per corner.
- Trusting the unit tests for a new shader: 187 tests passed while the wheels were invisible in a real browser, because a value shared by both shader halves had two precisions.
- Judging a landmark with a camera placed by hand: the scenery follows the cars, so far places are empty. Drive the race there first.

## Watch out
Closing a revolved profile in Sculta fills an open rim; use its pipe shape for rings. The snow start is the fullest picture (about 42,000 of 45,000 triangles). Speed on a real TV was not measured when this was saved.

In the code: `scripts/models/`, `npm run models`, `games/arcade-racing/client/tv-lib/models.js` and `wheels.js`, `?models=old` on the TV page.
