---
title: "Hi-Lo and Uno stay hidden because they have no screens, and hidden games are tested on a throwaway server"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 21, tokens: 60475 }
id: l-0652bacc
scope: repo
status: active
src: agent
touches:
  - ".playwright-mcp/card-flow.js"
  - games/card-uno/index.js
  - games/card-hilow/index.js
  - src/games/registry.js
  - src/games/visibility.js
  - public/js/games.js
  - src/games/client.js
  - games/card-sjuan/client/phone.js
---

## Decided
- Hi-Lo and Uno have rules and tests but no phone or TV client, so they stay hidden in the lobby. Turning them on in /admin is not enough to play them: phones get the countdown and then stay on the lobby, because the generic card client only serves custom API games, not these folders.
- To flow-test a hidden game, run a throwaway server from a git worktree with its own data/admin/lobby-visibility.json ({"overrides":{"card-uno":true}}). Never edit the real file in data/, which is live runtime state.

## Watch out
- A game started while hidden is missing from the phone catalog, so the countdown shows the raw id ("CARD-HILOW — Get Ready") and the phone assumes the game has no UI. Only a direct START_MINI_GAME can do this; the lobby never offers hidden games.
- Sjuan: with a card selected that cannot be played, the button reads "That card can't go there" and hides Draw/Pass until the card is deselected.

In the code: hidden: true in games/card-uno/index.js and games/card-hilow/index.js; catalog filter isGameVisibleInLobby in src/games/registry.js; overrides in src/games/visibility.js (data/admin/lobby-visibility.json); fallback label in shGame, public/js/games.js; generic client src/games/api-card-client and its mapping in src/games/client.js; sjCtaState in games/card-sjuan/client/phone.js.
