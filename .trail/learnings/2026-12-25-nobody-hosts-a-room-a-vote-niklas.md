---
title: "Nobody hosts a room: a vote means ready, and the game starts by itself"
author: Niklas
date: 2026-12-25
branch: feat/issue-163-radar-lab
cost: { minutes: 13, tokens: 313961 }
id: l-74fa23b3
scope: repo
status: active
src: agent
touches:
  - src/session/room.js
---

## Decided
- The first player no longer has a special role. The winner starts 5 seconds after every connected player has voted, or 30 seconds after more than half have, because waiting for everyone would let one idle phone block the room.
- Ties are drawn at random, replacing the host's casting vote.
- Pot rooms have no majority rule because real money is involved: every paid player, at least 4, taps Ready.
- Game options are shared through the server; anyone who voted for the leading game can set them.

## Watch out
- A failed start must clear the votes, or the countdown would retry forever.
- Disconnected players don't count, so a phone that drops off can set off the 5-second countdown for the rest.

In the code: src/transport/auto-start.js (check, updateLobby), voteStatus, drawTie and setGameOptions in src/session/room.js. Call updateLobby after anything that changes players or votes.
