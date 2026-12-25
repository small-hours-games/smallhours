---
title: "Motion games learn how you hold the phone from a second of stillness, and ask which hand"
author: Niklas
date: 2026-12-25
branch: feat/ping-pong
id: l-4330d6b2
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/arcade-ping-pong/client/lib/1-racket.js
  - games/arcade-ping-pong/client/lib/3-hand.js
  - games/arcade-ping-pong/client/lib/4-practice.js
  - games/arcade-ping-pong/client/lib/5-match.js
  - games/arcade-ping-pong/client/phone.html
  - games/arcade-ping-pong/client/phone.js
  - games/arcade-ping-pong/client/style.css
  - games/arcade-ping-pong/client/tv.js
  - games/arcade-ping-pong/match.test.js
---

## Decided
Before Ping Pong, Tennis and Tilt-Ball every player holds the phone as if reading it. A second of stillness gives straight ahead and that person's normal angle, without a tap. The hand is asked and remembered, because no sensor can tell it. It ends by itself (13 s on the phone, 15 s on the TV), so one lost phone or a phone without motion never stops the others. Runner and Freeze do not have the step: they do not depend on a direction.

In Tennis "screen up is forehand" holds for both hands. What differs for a left-hander is the side of the body the ball must be on, sideways pushes and swipes, and the drawn figure.

## Tried and ruled out
- Mirroring the Tennis figure for left-handers only: the figure had been drawn with the racket in the left hand for everybody, so right-handers and AI players are the ones that must be mirrored.
- Resetting a game on every "game starting" message: the server sends the same message after a short loss of connection, and the running match would have started over.

## Watch out
- Straight ahead must come from the back of the phone alone when somebody lies down with the screen facing the floor; the top edge then points backwards.
- A phone in a stand sends one reading and then nothing, so stillness is counted by time and not by readings.
- Tested with simulated phones and recorded right-handed swings only. No real left-handed swings and no iPhone.

In the code: public/js/get-ready.js, public/css/get-ready.css, `mirror()` and `wingFor` in games/arcade-tennis/client/tv.js, `headingOf` in games/arcade-ping-pong/client/lib/1-racket.js, MINI_GAME_STARTING with `resume` in public/host.html and public/player.html.
