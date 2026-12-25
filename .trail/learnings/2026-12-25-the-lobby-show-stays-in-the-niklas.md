---
title: "The lobby show stays in the top bar, with words in bubbles on whoever sings and lips moved by the real voice"
author: Niklas
date: 2026-12-25
branch: feat/lobby-stage
id: l-c022901a
scope: repo
status: active
replaces: l-9be87be5
src: agent
touches:
  - AGENTS.md
  - public/css/lobby-show.css
  - public/js/lobby-lyrics.js
  - public/js/lobby-show.js
  - public/js/lobby-singer.js
  - public/js/lobby-stage.js
  - public/shows/looks-good-to-me.lyrics.json
  - tests/frontend/lobby-show.test.js
---

## Decided
- Niklas tried the full-screen show and found it too big: the show stays in the top bar (18 % of the height) and the lobby below looks as usual. Measured on the test TV: 58-60 fps, against 25-31 for the old show (before the bubbles and the flight below were added).
- The singer is the focus: a jointed model that jumps on nearly every beat of a drop, and a camera that closes in on her in the quiet parts, where only she grows.
- The words hang in a bubble on whoever sings, as Niklas asked. The bubble follows sideways but not up and down, so it can be read while she jumps.
- Her lips follow the loudness and colour of the separated voice, 30 times a second, and run 0.07 s ahead of the clock.
- In the Board Crash Turbo flies out of the bar and through the game board, as a picture of the 3D model moved over the page.

## Tried and ruled out
- Words in one fixed place beside the performers: easy to read, but not what Niklas wanted.
- Lips from the word times: the times were right to 0.02 s on average, but guessing the shape inside a word looked out of sync, and smoothing added a lag. The first words of 22 lines were also up to 0.28 s late.
- Drawing the 3D scene once in advance to stop the small stutters when she lands: no real difference on the TV. Their cause is unknown.

## Watch out
- The bar is ten times wider than high: use a very long lens (6 degrees), or the ends bend.
- The foot height is worked out from the leg angles; set the body height only for jumps.
- Anything that crosses the bar needs the bar itself on its own layer, or the page regroups on every crossing.

In the code: `public/js/lobby-singer.js`, `public/js/lobby-stage.js` (film, portrait), `public/js/lobby-show.js` (hang, fly, rocketAt), `public/js/lobby-lyrics.js` (lipsAt), `scripts/song-mouth.py`, `public/css/lobby-show.css`.
