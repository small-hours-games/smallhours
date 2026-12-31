---
title: "Measuring games on the TV through the app's debugger gives the same numbers as the old Runner script"
author: Niklas
date: 2026-12-31
branch: feat/cli-game-dev
id: l-0af6e172
scope: repo
status: active
replaces: l-7719c7fb
src: agent
touches:
  - cli/README.md
  - cli/src/bench.js
  - cli/src/completion.js
  - cli/src/main.js
  - tests/cli/gamedev.test.js
  - cli/src/bridge.js
  - cli/src/pilots.js
  - cli/src/phone.js
---

## Decided
The command line tool shows a clone's games on the test TV without a deploy: the TV app only opens the dev site over HTTPS, so its debugger answers every request, and carries the live connection, from a server on the developer's computer. The app did not have to change.
Proven on the TV on 2026-12-31. Runner at normal size and full HD: 60 fps with both tools. Made too heavy on purpose (2560x1440), both counters on the same race: 51.3 and about 51 fps.
The TV goes from the loading cards straight to the game; Niklas asked why the lobby had to be seen. The long test still passes through the lobby between games, because leftovers of the last game show there.
In Racing a pretend phone gets in the car and then goes quiet: the game drives such a car itself.
Motion data of real phones is recorded on the dev site, because phones give it only over HTTPS.
In the code: `cli/src/bridge.js`, `cli/src/bench.js`, `cli/src/pilots.js`, `cli/src/phone.js`.

## Tried and ruled out
Comparing the two tools on their own races when the game is slow: 54.6 against about 50 fps, only because the script's race is heavier to draw. Compare a game only with an earlier measurement by the same tool.
Simple steering input in Racing: the car ended at a wall.
Running the test suite as three parts at once on 8 cores: 23 tests failed, nearly all by timeout. One normal run passes in about 100 seconds.

## Watch out
A game that is slow from start to finish shows no slowdown, so the long test also fails anything under 55 fps.
First numbers: Runner, Tennis, Ping Pong and Racing hold 60 fps with one player. Palace had freezes up to half a second, and Tilt-Ball with eight players ran at 19 to 28 fps. Causes not looked into.
Do not edit files while a measurement runs: the next run would use them.
Pretend phones only take their seats in games without an AI or a `pilot.js`.
