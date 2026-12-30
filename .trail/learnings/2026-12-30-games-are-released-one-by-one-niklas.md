---
title: "Games are released one by one as GitHub releases that the server installs itself, and the games in the server image stay as fallback"
author: Niklas
date: 2026-12-30
branch: feat/game-plugins-7-packages
id: l-c624666a
scope: repo
status: active
src: agent
touches:
  - src/games/packages.js
  - scripts/game-package.mjs
  - ".github/workflows/games.yml"
---

## Decided
- Each changed game is published as its own package, and an admin installs, pins or rolls it back without a restart. The server's own copy is the fallback when a release does not load.
- An installed release never runs during live development: it would replace the files being edited.

## Tried and ruled out
- A games checkout mounted next to the server: one commit for all games, so no version or rollback per game, and it needs changes on the host.
- npm or container packages: a registry client and perhaps credentials, for the same files.

## Watch out
- Whoever can publish releases in the repo can run code on the servers. The checksum comes from the same place as the package, and there is no signature.
- Skipping the server image build for game-only pushes must wait until a real release has worked; before that, game fixes would stop reaching production.
- The workflow and real GitHub downloads had not run when this was written.

In the code: src/games/packages.js, installed.js, package-file.js, scripts/game-package.mjs, .github/workflows/games.yml, GAMES_AUTO_INSTALL.
