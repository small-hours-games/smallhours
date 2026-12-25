---
title: "The small robot show opens at the drop, and only the lobby moves when it does"
author: Niklas
date: 2026-12-25
branch: fix/robots-appear-at-drop
id: l-1720d1be
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - package-lock.json
  - package.json
  - public/css/arcade-lobby.css
  - public/css/lobby-show.css
  - public/js/lobby-show.js
  - public/js/lobby-stage.js
  - public/js/mascot-duel.js
  - public/js/robot-dance.js
  - tests/frontend/lobby-show.test.js
---

## Decided
The robots are not there from the start of the song: they appear on the first bass hit, at 17 seconds. The quiet start is used to build the 3D stage in small steps that nobody sees, once a running card duel has finished.

When the bar opens, the lobby below shrinks a little and the logo slides. The 3D picture itself stays where it is and is simply there, dark, and then its lights go on.

## Tried and ruled out
- Building everything and opening the bar when the song starts: the test TV stopped for 0.8 seconds and stuttered for another half.
- Sliding and fading the 3D picture in: every frame came late for as long as it moved (30 to 100 ms each), with nothing else moving. Shrinking the whole lobby cost nothing.
- Changing the height of the lobby, even in one step: it is laid out and painted again, which takes the TV about half a second.

## Watch out
Measure on a TV. None of this shows on a computer. The dev app takes no plain http page, so load the dev site there and swap in the changed files through the browser's debugging connection.

In the code: `prepare` and `duelOver` in `public/js/lobby-show.js`, `steps` in `public/js/lobby-stage.js`, `lobby-small-ready` in `public/css/lobby-show.css`.
