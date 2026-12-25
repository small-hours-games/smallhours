---
title: "Game tiles in the lobby are action pictures with the name beside them, and game names carry no brand"
author: Niklas
date: 2026-12-25
branch: feat/lobby-action-tiles
id: l-dbd2e2f5
scope: repo
status: active
src: agent
touches:
  - public/css/arcade-lobby.css
  - public/js/games.js
  - games/arcade-racing/client/lib/cars.js
  - games/arcade-racing/cars.test.js
  - games/arcade-racing/client/lib/4-wheel.js
---

## Decided
- Niklas asked (Dec 25) for every game tile to be a picture of the game being played instead of a plain colour, for Card games to be the last section, and for game names without the brand: Racing, Tennis, Ping Pong, and Midnight Runner in place of After Hours Runner.
- Only the name changes. The brand logo stays wherever it was shown (phone headers, boards, cars). Niklas corrected this when the logo was removed from two phone headers.
- The name is not part of the picture: it is laid beside the picture on a row tile and under it on a poster, so the same picture works at every tile size on TV and phone.
- On the racing cars the logo is painted straight on the paint, without a plate behind it: along both sides, and on the roof or wing where there is room. Navy logo on light paint, white on dark.

## Tried and ruled out
- The name on top of a full-width picture: on a row tile of about 270 x 77 the words covered the action and could not be read.
- Logo decals four cells wide: over the triangle limit of the six cars. A decal that reaches over something that sticks out (a mirror, a wing end plate, a wheel arch) is pushed out as a whole and makes the car wider than the size test allows, or loses the cells with nothing under them.

## Watch out
- A picture must keep its action right of the middle and in the middle band: a row tile shows about half its height, a phone poster about half its width.
- The pedal fix of the same day (a second touch on a pedal no longer overrides the thumb) was a likely cause found in the code; it was not confirmed on a real phone when this was written.
- A local file with lobby visibility overrides changes which games the lobby tests see.

In the code:
- games/<game>/client/tile.svg (400 x 200), `.has-picture` in public/css/arcade-lobby.css, `shLobbyTile` and `SH_SECTIONS` in public/js/games.js
- `word`, `wordTop`, `wordOn`, `WORD`, `WORD_NAVY` in games/arcade-racing/client/lib/cars.js; limits in games/arcade-racing/cars.test.js
- `pedals` in games/arcade-racing/client/lib/4-wheel.js
- data/admin/lobby-visibility.json
