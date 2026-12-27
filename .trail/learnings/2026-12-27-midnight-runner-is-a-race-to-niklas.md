---
title: "Midnight Runner is a race to a finish line that the TV reports itself, and nobody is eliminated"
author: Niklas
date: 2026-12-27
branch: feat/runner-overhaul
id: l-9884837a
scope: repo
status: active
src: agent
touches:
  - games/arcade-runner/index.js
  - src/transport/handlers/game.js
  - games/arcade-runner/rules.js
  - games/arcade-runner/race.test.js
  - tests/transport/host-actions.test.js
---

## Decided
- The TV, which runs the race, tells the server the result and a checkpoint every 2 s. Before, the result went TV to phone to server: a race hung when every phone slept, and any phone could send its own result. A game now names the actions only the shared screen may send; phones are refused them and the screen is refused everything else.
- The race ends at a finish line (Sprint, Classic, Marathon) and the highest score wins. This replaces "the race is over when every person is out or one runner is left": at 0 lives a runner is knocked down for 2.5 s and returns with 2 lives, so nobody sits out. Somebody who surrenders or leaves is taken out at once.
- The server works out the winner from the reported scores (ties: fewer knock-downs, fewer hits, more gems, seat order); the TV's opinion of the winner is not used.
- The checkpoints give live scores on the server, let a reloaded TV resume the race with a 3 s countdown, and let the server end a race whose TV died (race time + 90 s).

## Tried and ruled out
- An overhaul built on an old copy of the game (2.56.0, "After Hours Runner") in a checkout 138 commits behind main: it replaced tv.js, phone.js and the rules wholesale and could not be merged with the trucks, raise-to-jump and bumping that main already had. Its ideas were ported one by one instead.
- A duck move with overhead beams from that overhaul: left out, because the duck pose is not good enough (earlier learning).
- A precomputed, seeded course: not needed for resume; the road after a TV reload is simply new, with 45 m clear and safety through the countdown plus 2 s.

## Watch out
- After a surrender the server finishes from the last checkpoint, up to 2 s old. In a 1v1 the TV sends each phone one last state so the numbers agree; with three or more people a loser's phone can still show the winner's older score.
- A phone on WebSocket only gets score and gems up to 2 s late; the TV's idle state interval must stay under the phone's quiet limit or the phone keeps saying hello.
- The AI tests play many whole races and need a long timeout, or the full suite fails in CI and no image is built.
- Checked on the test TV with a headless phone using the buttons; raise-to-jump, haptics and sound were not checked on real devices.

In the code:
- manifest `hostActions: ['raceProgress', 'reportRaceEnd']` in games/arcade-runner/index.js; the check is in `handleGameAction`, src/transport/handlers/game.js
- games/arcade-runner/rules.js (`raceProgress`, `reportRaceEnd`, `phaseDurations`), client/lib/race.js (`restore`, knock-down, Rush), client/tv-lib/wire.js, client/tv.js (`WS_IDLE_S = 2.0`), client/phone.js (`HELLO_QUIET_MS = 2500`)
- games/arcade-runner/race.test.js (`LONG` timeout), tests/transport/host-actions.test.js
