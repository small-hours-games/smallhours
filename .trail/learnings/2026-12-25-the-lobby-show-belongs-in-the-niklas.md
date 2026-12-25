---
title: "The lobby show belongs in the top bar, with the singer as the star"
author: Niklas
date: 2026-12-25
branch: feat/lobby-stage
id: l-9be87be5
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - public/css/lobby-show.css
  - public/host.html
  - public/js/lobby-show.js
  - public/js/lobby-stage.js
  - public/js/mascot-duel.js
  - public/js/stage-3d.js
  - tests/frontend/lobby-show.test.js
---

## Decided
- Niklas tried the full-screen show and found it too big: the show stays in the top bar (18 % of the height) and the lobby below looks as usual.
- The singer is the focus: her own jointed model with elbows and knees, a jump on nearly every beat of a drop, a flip every eighth bar, and a camera that closes in on her in the quiet parts. The robots keep their size and place then, so only she grows.
- The words stand beside the performers, in a fixed place, so they never cover her.

## Tried and ruled out
- Full-screen stage behind the lobby with the games on a shelf: ran well, but took over the lobby.
- Letting the robots grow with the close-up: they covered the logo and the words.

## Watch out
- The bar is about ten times wider than high. The camera needs a very long lens (6 degrees), or the ends bend.
- The foot height is worked out from the leg angles, so a new move only has to set angles; do not set the body height by hand except for jumps.

In the code: `public/js/lobby-singer.js`, `public/js/lobby-stage.js` (film), `public/css/lobby-show.css`, `tests/frontend/lobby-show.test.js`.
