---
title: "A changed picture needs a new address, because the TV app keeps the old file"
author: Niklas
date: 2026-12-25
branch: feat/lobby-action-tiles
id: l-041ded8e
scope: repo
status: active
src: agent
touches:
  - src/games/registry.js
---

## Decided
- The test TV showed the old small game icons blown up inside the new picture tiles, although the page and its styles were new. The TV app had kept the old pictures under the same address. Tile pictures now carry the release version in their address, so every release is fetched fresh.

## Tried and ruled out
- Looking for a scaling fault in the styles: a desktop browser at the TV's size and zoom showed the tiles correctly, so the fault could not be seen there at all. Only a screenshot from the TV itself showed it.

## Watch out
- Any other picture that is changed in place under the same address (not only tiles) can stay old on a TV in the same way.
- Production updates itself only when no room is open, and a TV sitting in the lobby is an open room: leave the app on the TV, wait for the new version, then open it again.

In the code:
- `tile` in `publicGames`, src/games/registry.js: `/games/<id>/tile.svg?v=<version>`
- check: adb screenshot of 10.10.0.57; `https://smallhours.se/health` for version and rooms
