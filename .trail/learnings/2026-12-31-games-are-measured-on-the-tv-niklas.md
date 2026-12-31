---
title: "Games are measured on the TV with local files by letting the TV app's debugger answer its requests"
author: Niklas
date: 2026-12-31
branch: feat/cli-game-dev
id: l-7719c7fb
scope: repo
status: active
src: agent
touches:
  - cli/src/bridge.js
  - cli/src/bench.js
  - cli/src/pilots.js
  - cli/src/phone.js
  - scripts/runner/tv.mjs
---

## Decided
The command line tool shows a clone's games on the test TV without a deploy. The TV app only opens the dev site over HTTPS, so its debugger answers every request, and carries the live connection, from a server on the developer's computer. The app itself did not have to change.
In Racing a pretend phone gets in the car and then goes quiet: the game drives such a car itself.
Raw motion data of real phones is recorded on the dev site, because phones give motion data only over HTTPS.
In the code: `cli/src/bridge.js`, `cli/src/bench.js`, `cli/src/pilots.js`, `cli/src/phone.js`.

## Tried and ruled out
Simple steering input in Racing: the car ended at a wall, so the picture measured was not a race.
Leaving the development server's "Restart game" button on the page while measuring: it lies over the picture, which can cost a TV frames, so it is left out.
Running the test suite as three parts at once on the 8-core computer: each part uses every core, and 23 tests failed, nearly all by timeout. One normal run passed everything in about 100 seconds.

## Watch out
On 2026-12-31 this was only tried in a browser on a computer. Whether the debugger changes the frame rate on the real TV is not yet known: compare Runner with `scripts/runner/tv.mjs` before trusting the numbers.
Pretend phones only take their seats in games without an AI or a `pilot.js`, so those numbers show a waiting game.
