---
title: "Test the TV lobby with software 3D on, or the live show silently falls back to words only"
author: Niklas
date: 2026-12-25
branch: feat/arcade-lobby
id: l-051efbf5
scope: repo
status: active
src: agent
touches:
  - public/css/arcade-lobby.css
  - public/js/lobby-show.js
---

## Decided
- The TV lobby scales every size from one unit tied to its own box, so the same layout holds from 960x540 to 1080p and shrinks when the live show makes the top bar taller. Plain px or rem sizes break that.
- Games own their tile art and tagline, so the lobby page never names a single game.
- Tiles keep catalog order while votes come in; a design choice, so tiles do not jump around under people who are choosing (not tested with players).

## Tried and ruled out
- Checking the live show in plain headless Chromium: it has no WebGL, so the show drops to captions with no error, and the Board Crash never runs. It looks like a pass.
- Ending a game in a test by sending RETURN_TO_LOBBY: no page sends it and the TV stays in the game. Use SURRENDER or play to the end.

## Watch out
- Fetch and compare with dev before starting lobby work. This was built 51 commits behind, and the live show had been rewritten meanwhile.
- The show looks up the vote panel, the vote list and the game tiles by name; renaming them stops the crash without an error.
- Not yet measured on a real TV.

In the code: Chromium flags --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist; public/css/arcade-lobby.css (--u), public/js/lobby-show.js (.vote-panel, #hostVotes, .lobby-game-option), client/tile.svg and tagline per game; the crash is at 207 s in Looks-good-to-me-remix.mp3.
