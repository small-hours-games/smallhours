---
title: "On a TV, page parts that move over the 3D scene must not create new layers"
author: Niklas
date: 2026-12-25
branch: feat/lobby-stage
id: l-aac26f4a
scope: repo
status: active
src: agent
touches:
  - public/css/lobby-show.css
  - public/js/lobby-show.js
  - public/js/lobby-stage.js
  - public/js/stage-3d.js
---

## Decided
- Measured on the test TV (1280x720 page), same three parts of the song: the old top-bar show ran at 25-31 fps, the full-screen 3D one at 49 (chorus), 56 (verse) and 40 (Board Crash, with freezes of up to half a second).
- The freezes came from new graphics memory: a trace showed 71 allocations in 4.5 s, many of 44 ms. Cards falling below the screen made the page grow, and cards crossing the panels made the browser regroup its layers 65 times. The cards are now clipped to the screen and drawn above the panels, and the words and bubbles have their own layers: 4 changes. That count is from a laptop; the TV has not been measured again after the fix.
- The lobby scene starts at 1.25 megapixels, where this TV settled by itself, instead of at 2.08.

## Tried and ruled out
- Only giving each card its own layer: the freezes stayed.
- Hiding the cards, the bubbles, the words or the robots' stunt, one at a time: no difference, because the hidden cards still moved and still made the page grow.

## Watch out
- A laptop shows 60 fps either way. Count layer changes with the browser's LayerTree domain while something moves; it should stay at a handful.
- The dev TV app refuses plain http pages. To test local files on it, open the dev site and replace its files through the browser's debugging connection.

In the code: `public/css/lobby-show.css` (last block), `public/js/lobby-show.js` (crashBoard), `public/js/lobby-stage.js`, `public/js/stage-3d.js` (createFrameGovernor).
