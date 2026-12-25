---
title: "The lobby show is one full-screen 3D scene, and its words are timed from the separated vocals"
author: Niklas
date: 2026-12-25
branch: feat/lobby-stage
id: l-4eaebffd
scope: repo
status: active
replaces: l-8a5f2f84
src: agent
touches:
  - AGENTS.md
  - README.md
  - public/css/light-lobby.css
  - public/css/lobby-show.css
  - public/host.html
  - public/js/admin.js
  - public/js/ai-robots.js
  - public/js/avatar-3d.js
  - public/js/lobby-lyrics.js
---

## Decided
- The show moved out of the top bar into one full-screen scene behind the lobby, built like Tennis and Runner. The singer is a 3D character now. In the same slowed-down laptop test (4x, ?tv=1) the main thread went from about 86 % to 44-68 % over six samples, with about one layout a second instead of twenty. Not measured on a TV yet.
- The robots never have to be drawn in front of the page: the game board is a shelf below the stage, so the Board Crash only moves the game cards.
- Words come from the vocals alone: separated with demucs, transcribed with Parakeet, then corrected by hand. That gave 512 timed words, against long gaps when the whole mix was transcribed. Misheard choruses were placed by comparing the three choruses, which share their timing.

## Tried and ruled out
- Making the old singer cheaper (every other frame): she was still an SVG that dirtied its whole tree each time.
- "The velocity's vertical on slide 45": in the lyrics file, but not sung. The voice goes straight from "mocked" to "And nobody knows".

## Watch out
- Closing a stage fires the same "context lost" event as a TV taking the graphics away. Reacting to both left the show without a stage after muting once.
- Do not compare frame rates while other browsers or tests run: it fell from 60 to 18 fps for that reason alone.

In the code: `public/js/lobby-show.js`, `public/js/lobby-stage.js`, `public/js/lobby-lyrics.js`, `public/js/show-robots.js`, `public/css/lobby-show.css`, `public/shows/looks-good-to-me.lyrics.json`, `tests/frontend/lobby-show.test.js`.
