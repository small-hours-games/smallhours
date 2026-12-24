---
title: "Full-screen TV games keep running through the winner moment, and must ignore a repeated end message"
author: Niklas
date: 2026-12-24
branch: feat/immersive-arcade
id: l-e88af356
scope: repo
status: active
src: agent
touches:
  - public/host.html
  - games/arcade-tennis/client/tv.js
  - tests/frontend/toon-3d.test.js
  - tests/frontend/immersive-shell.test.js
---

## Decided
A full-screen (immersive) game is stopped after the 4-second finish, not when the game ends, so it can show its own winner celebration. Other games are still stopped at once. If a new game starts or the room returns to the lobby first, the waiting cleanup runs immediately.

## Tried and ruled out
Only delaying the cleanup: the winner scene still froze. The shell's end-of-game step ran again for the same game, and the second run did the cleanup. Ignoring a repeat while a cleanup is waiting fixed it. The repeat was inferred from the freeze and the fix, not logged.

## Watch out
- One-time finish effects (sound, crowd, camera) must run only on the first finished message.
- When checking that merged 3D characters keep their size, use exact bounds. Three.js's default bounds are too large for rotated parts and gave false failures.

In the code: `returnToLobby`, `pendingLeave` and `flushPendingLeave` in `public/host.html`; `justFinished` in `games/arcade-tennis/client/tv.js`; `Box3.setFromObject(obj, true)` in `tests/frontend/toon-3d.test.js`; covered by `tests/frontend/immersive-shell.test.js`.
