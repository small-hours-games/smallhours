---
title: "In Gin Rummy on the phone you take a card with green buttons under the piles, not by a yellow glow on the piles"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 30, tokens: 164128 }
id: l-afc03724
scope: repo
status: active
src: agent
touches:
  - games/card-gin-rummy/client/phone.html
---

## Decided
On your turn to draw, the phone shows a green "Take card" button under Stock and a green "Take <card>" button (e.g. "Take K♠") under Discard. On the first turn only the Discard button shows, because only the upcard can be taken. These buttons replace the yellow border and "Tap to draw" / "Tap to take" hints the owner found unclear. Tapping the piles themselves still works.

## Tried and ruled out
The yellow outline around the takeable piles (tc-well-active + stack highlight) as the only cue for drawing. The owner asked for explicit green buttons instead.

## Watch out
- A button that cannot be used is hidden with visibility, not display, so the piles do not jump when the turn changes. Between hands the buttons are removed entirely.
- Both piles must stay the same height, or the two buttons end up on different lines: the Discard well is taller than Stock.
- The yellow ring is still used in one place: on Discard as the drop target once a card is selected in the discard phase.
- Palace shares tc-well-active; do not change the shared CSS for this.
- In a short landscape viewport the hand fan can cover the buttons; not tuned yet.

In the code: games/card-gin-rummy/client/phone.html (gr-well-col, grTakeStockBtn, grTakeDiscardBtn), phone.js renderGinRummyState (gr-take-off, gr-take-none), new games/card-gin-rummy/client/style.css (.gr-well-col > .tc-well { flex: 1 }).
