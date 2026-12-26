---
title: "Partners in a team game share one score, with no single winner"
author: Emil
date: 2026-12-26
branch: feat/hearts
id: l-1dd12a9a
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - README.md
  - games/AGENTS.md
  - package-lock.json
  - package.json
  - tests/frontend/card-table.test.js
---

## Decided
A team game reports the same score for both partners and no single winner. The session score only treats equal scores as a tie when both or neither are the winner, so naming one partner would give the other fewer points.
When somebody leaves Hearts the other team wins at once, since three people cannot finish a deal.
In the code: games/card-hearts/rules.js endIf and forfeit.

## Watch out
AI seats are only filled for a lone player, so two or three people cannot start a four-player game.
Running the test suite from a path with a dot folder in it (such as ~/.local/src) fails three page tests with 404s; the same commit passes in a normal path.
In the code: tests/transport/tv-route.test.js and the test for the Live Tables page.
