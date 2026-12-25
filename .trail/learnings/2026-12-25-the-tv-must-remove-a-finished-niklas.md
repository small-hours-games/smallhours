---
title: "The TV must remove a finished game's picture, or the same game cannot be played again"
author: Niklas
date: 2026-12-25
branch: feat/lobby-stage
id: l-38de52b0
scope: repo
status: active
src: agent
touches:
  - games/arcade-runner/client/tv.js
  - public/host.html
---

## Decided
- The TV page empties the game area when a game leaves the screen, and a new game cancels the four-second way back to the lobby. This sits in the shared page, not in each game, because Runner and Tennis both had the fault.
- A Runner race ends as soon as every person is out. AI runners dodge so well that they could race each other for ever.
- The TV sends the race result again every 1.5 s, to the next person's phone each time, until the server has it.

## Tried and ruled out
- Ending the race only when one runner is left: with two or more AI runners it did not end in 75 s.
- Sending the result once through the first player's phone: a phone that misses it leaves the TV on a race that never closes.

## Watch out
- Test a game twice in a row in the same room. One race worked every time; the second never started, because the winner's picture was still on the page and the game took it for its own.
- Tilt-Ball still sends its round result once, through one phone.

In the code: `public/host.html` (clearGameScreen, returnToLobby), `games/arcade-runner/client/tv.js` (raceOver, sendResult), `tests/frontend/host-replay.test.js`, `games/arcade-runner/race-over.test.js`.
