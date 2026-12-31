---
title: "The statistics run beside the games as their own small program, and count without knowing who played"
author: Niklas
date: 2026-12-31
branch: feat/statistics
id: l-da740b59
scope: repo
status: active
src: agent
touches:
  - docs/statistics.md
---

## Decided
The statistics have their own image, database and version, one for dev and one for production. A game sends one record when it ends, and the games go on when the statistics are away: records wait in a file and are sent later. Only the game server talks to the statistics; they are not open to the internet.
Records hold no names, chat, addresses or Swish numbers. Games in pot rooms count, but without any amounts. Quizzes and card games that people made themselves are counted together, because their names are somebody's own words. Single games are kept two years, totals for ever.
Numbers for each person count people only, never AI players. A phone that fell asleep is not somebody who gave up.
In the code: docs/statistics.md, src/stats/, stats/, and `stats.js` in each game.

## Tried and ruled out
Statistics inside the game server's own database: heavy questions from the admin pages would slow running games.
A list of the best players: there are no accounts, and it would need names.

## Watch out
The privacy page must say what is counted before production starts to record. A game's own hook runs in the middle of a game, so an error in it switches the hook off and never stops the game.
A button that changes from "Mark as paid" to "Undo" under the finger is undone by a double click: undoing asks first. A new round in a pot room starts only from a settled one, because an old open dialog wiped the payments of the next round.
