---
title: "On the TV every card on the table keeps its own layer, or each move stops the picture"
author: Niklas
date: 2026-12-26
branch: feat/card-table
id: l-3e2eed5d
scope: repo
status: active
src: agent
touches:
  - public/css/card-table.css
  - tests/frontend/card-table.test.js
---

## Decided
- Cards on the shared table have a permanent layer of their own and a hard shadow edge. Measured on the test TV by replaying recorded Palace games: 4 players went from 28-35 to 59 frames a second, 6 players from 45 to 60, a game against robots from 20 to 57.

## Tried and ruled out
- Only removing the soft shadows (45 a second) or only the card pictures (50): both help, but the layers matter most.
- Looking for slow scripts: a move costs about 30 ms there. The time went to the graphics chip, which redrew every card near one that started or landed.

## Watch out
- A PC does not show this, not even slowed down four times. Measure a new card game on the TV.
- The first seconds of a game, while the table is built behind "Get Ready", still drop frames.

In the code: .ct-card in public/css/card-table.css (will-change: transform).
