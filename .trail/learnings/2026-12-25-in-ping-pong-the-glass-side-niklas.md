---
title: In Ping Pong the glass side of the phone is the forehand and the back is the backhand
author: Niklas
date: 2026-12-25
branch: feat/ping-pong-racket
id: l-1cb95e24
scope: repo
status: active
src: agent
touches:
  - games/arcade-ping-pong/client/lib/1-racket.js
  - scripts/fetch-strokes.mjs
---

## Decided
- The owner's rule: glass side is forehand, back of the phone is backhand, starting from holding the phone as if reading it. The same for left-handers.
- Real table tennis strokes are recorded before the racket is changed. It was tuned on Tennis swings only.
- Recordings stay in the room and are fetched with the room code, so the server needs no new open upload.

## Tried and ruled out
- Judging the side by which face points at the table at the hit: from the reading position the back faces the TV, so nearly everything counts as a backhand.

## Watch out
- A sideways wind-up is often read as a stroke, and the real one right after it is then ignored. Seen in simulation, for backhands too; not yet confirmed with real table tennis strokes.
- The racket tests look only at the hardest stroke in each recording, so they miss false strokes before it.

In the code: games/arcade-ping-pong/client/lib/1-racket.js (only movement towards the player, z, counts as drawing back; LOCK_S 0.45), games/dev-stroke-lab, scripts/fetch-strokes.mjs.
