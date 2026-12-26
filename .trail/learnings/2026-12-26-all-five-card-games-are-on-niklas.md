---
title: "All five card games are on the shared table; the screens changed, the rules did not"
author: Niklas
date: 2026-12-26
branch: feat/card-table
id: l-f1448606
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/README.md
  - games/_template/client/phone.html
  - games/_template/client/phone.js
  - games/_template/client/tv.js
  - games/card-blackjack/client/phone.html
  - games/card-blackjack/client/phone.js
  - games/card-blackjack/client/style.css
  - games/card-blackjack/client/tv.js
  - games/card-blackjack/rules.js
---

## Decided
- The owner approved Palace's look, so Gin Rummy, Sjuan, Blackjack and Hold'em follow it on TV and phone. How they are dealt, played and scored is unchanged.
- Big moments, dealing, collecting, robots' reactions and endings are made by the shared table, so a game never makes its own.
- After a tap the phone is locked until the server answers. A second tap used to make the next move too: in Hold'em it could pay chips, in Gin it took the open card of the new hand.
- In Sjuan the TV and phones only learn that a card was drawn. Before, everybody's messages said which one.
- Sjuan's starting 7s are outlines, not cards: the real 7 can still be in a hand and may be played on a 6 or an 8.
- Sounds are made by a script with fixed seeds, no samples from others.

## Watch out
- Not measured on the TV and not heard by anybody when this was written.
- Open questions for the owner: two decks for Palace with 6 players, a time limit for bets in Blackjack, and that a tie for first place goes to the first seat in Blackjack, Hold'em and a stuck Sjuan game.
- Card games made over the API still use the old table styles, so those must stay.

In the code: SH.cardTable (public/js/card-table*.js), tcPhone* and tcMoveLock in public/js/table-cards-phone.js, scripts/card-sounds.py, src/games/api-card-client.
