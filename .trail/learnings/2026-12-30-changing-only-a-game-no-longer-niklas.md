---
title: "Changing only a game no longer rebuilds or restarts the server, and the server's version stays the same then"
author: Niklas
date: 2026-12-30
branch: feat/game-plugins-8-no-restart
id: l-1362e73e
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/docker-dev.yml"
  - ".github/workflows/docker.yml"
  - ".github/workflows/version-check.yml"
  - AGENTS.md
  - games/README.md
  - public/js/admin.js
---

## Decided
- A push with only games in it is released per game and builds no server. The server's version number is not raised for it: raising it would trigger the build again.
- In the admin page, choosing the newest version of a game does not pin it. Niklas clicked "Use" on the newest version, which pinned it without him noticing, and the next version then never installed by itself.

## Watch out
- On production a new game version waits for a click, but the next server update brings the games as they are in the repo at that moment, clicked or not. Pin a game to hold it back.
- "Update Server" in the admin page restarts at once and closes every room, also during a test on dev. Use "Game Versions" for a game.

In the code: paths-ignore in .github/workflows/docker.yml and docker-dev.yml, version-check.yml, versionChoices in public/js/admin.js.
