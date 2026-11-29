---
title: Check phone game screens in headless Chromium by joining with a name in the link and starting against an AI seat
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 1, tokens: 1648 }
id: l-9e8782ba
scope: repo
status: active
src: agent
touches:
  - games/card-gin-rummy/client/phone.html
  - games/card-gin-rummy/client/phone.js
  - games/card-gin-rummy/client/style.css
  - package-lock.json
  - package.json
  - public/player.html
  - src/server.js
---

## Decided
When the Chrome extension is not connected, drive the phone client with headless Chromium over the DevTools protocol (Node 22's built-in WebSocket, no extra dependency) against a throwaway server on another port. Emulate a phone (390x844 and 360x640, mobile + touch) and read state and button visibility from the page, then screenshot each turn phase.

## Tried and ruled out
- Filling and submitting the name form: it reloads the page with ?name= in the link, so the script lost its place. Open the player link with ?name=<name> directly instead.
- Assuming a second phone is needed for 2-player card games: start with config.bots so an AI takes the other seat.

## Watch out
- The "Your profile" sheet opens on first join and covers the table; click its "Looks good" button before taking screenshots.
- Room codes can contain digits, so parse them with [A-Z0-9].
- In zsh, `set -- $var` does not split words; a viewport passed that way became NaN and gave a wide, short window.
- navigator.vibrate errors in the log are Chromium blocking haptics before a user tap, not bugs.
- Kill the throwaway server afterwards; it keeps the port.

In the code: POST /api/rooms returns {code}; open /player/<CODE>?name=Tester (public/player.html init reads the name param); then in the page call send({ type: 'START_MINI_GAME', gameType: 'card-gin-rummy', config: { bots: 1 } }) (the first player is admin). Gin Rummy phone state is in state.grLastMsg. Start the server with PORT=3999 DISCORD_WEBHOOK_URL= node src/server.js so no Discord webhook fires.
