---
title: "The front page shows the games the lobby offers right now, never a hand-written list"
author: Niklas
date: 2026-12-27
branch: feat/homepage-games
id: l-0848750a
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/README.md
  - games/arcade-freeze/index.js
  - games/arcade-ping-pong/index.js
  - games/arcade-racing/index.js
  - games/arcade-runner/index.js
  - games/arcade-tennis/index.js
  - games/arcade-tilt-ball/index.js
  - games/card-blackjack/index.js
  - games/card-gin-rummy/index.js
---

## Decided
The front page draws its games from the live list, so switching a game on or off in the admin page changes the front page too. Each game carries its own short text for it. The old page named four games by hand and had fallen far behind.

## Tried and ruled out
Listing the games by their default setting in the code: production differs. On Dec 27 Racing, Doodle Dash, Secret Agent and Bluff Quiz were on there although hidden by default, and Sjuan and Tilt-Ball were off.

## Watch out
Robots only join when exactly one person is in the room, so never promise that they fill empty seats. The fixed feature texts name Tennis, Ping Pong and Midnight Runner; change them if one of those is switched off.

In the code: drawGames in public/index.html, `about` in games/*/index.js, publicGames in src/games/registry.js, tests/frontend/home-page.test.js.
