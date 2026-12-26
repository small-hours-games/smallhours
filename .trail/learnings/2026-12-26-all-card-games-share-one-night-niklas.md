---
title: "All card games share one night-blue table: the pile in the middle, the score at each seat"
author: Niklas
date: 2026-12-26
branch: feat/card-table
id: l-67d75db2
scope: repo
status: active
src: agent
touches:
  - games/card-palace/client/phone.html
  - games/card-palace/client/phone.js
  - games/card-palace/client/style.css
  - games/card-palace/client/tv.js
  - games/card-palace/index.js
  - games/card-sjuan/index.js
  - public/css/table-cards.css
  - public/host.html
  - public/js/table-cards-phone.js
  - public/js/table-cards.js
---

## Decided
- The owner wants the card games to follow one line: one full-screen night-blue table, the game's lobby colour on its edge, the pile exactly in the middle, players evenly around it and no score column. Card backs, card faces and the logo stay as they are.
- Palace goes first. The other four move over only after the owner has said yes to the look.
- On the phone the hand gets the space, the main button always sits in the same place, and cards that cannot be played are shaded but never see-through.
- The table keeps its elements between messages instead of being rebuilt, so a card in flight or a talking robot is not cut off.
- Words, the pile's count and the turn light wait until the card has landed.
- Sjuan has no round countdown: its round number counts moves, so "Get Ready" covered the TV after every card.

## Tried and ruled out
- Centring the whole row of deck, pile and history: the pile then slid sideways after most moves.

## Watch out
- Gains in speed from giving the cloth its own layer could not be shown on a PC. Not measured on a TV when this was written.
- The end of a game is sent twice, the second time without players.

In the code: SH.cardTable in public/js/card-table*.js, public/css/card-table.css, public/css/card-phone.css, tcPhone* helpers in public/js/table-cards-phone.js; games/card-palace/client is the example.
