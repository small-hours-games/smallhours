---
title: "Tennis is played from behind your own player, with the same racket rule as Ping Pong"
author: Niklas
date: 2026-12-25
branch: feat/tennis-big-lift
id: l-f8ee0909
scope: repo
status: active
replaces: l-e1357813
src: agent
touches:
  - AGENTS.md
  - README.md
  - games/arcade-runner/client/lib/world.js
  - games/arcade-tennis/client/lib/arena.js
  - games/arcade-tennis/client/lib/audio.js
  - games/arcade-tennis/client/lib/character.js
  - games/arcade-tennis/client/phone.html
  - games/arcade-tennis/client/phone.js
  - games/arcade-tennis/client/style.css
  - games/arcade-tennis/client/tv.js
---

## Decided
- The glass side is forehand and the back of the phone is backhand, as in Ping Pong. Before, a forehand meant the screen facing the sky.
- The camera stands behind your own player instead of at the side of the court, so left and right on the TV are your own. Two people get split screen.
- Timing places the ball (early goes across, late goes down the line) and the shape of the swing gives topspin, slice or a lob.
- Hitting with the wrong side is not a miss: the ball floats short and the computer attacks it. In simulated matches always using the wrong side costs 14 to 17 points in a hundred; always forehand costs only 2 to 3.
- A slow stroke early in the serve toss waits a moment, because the wind-up of a hard serve looked like the serve itself.
- Against the computer the match waits while the only phone is away. It used to go on serving and win the game.
- The score fades while the ball is behind it. A lob was hidden for up to 56 frames before.

## Tried and ruled out
- Letting the real swing take over a serve already hit by the wind-up: the ball would have turned in the air several metres away.
- Making the wrong side cost nothing in a match: critics found that glass or back then made no difference.

## Watch out
- Tuned on one right-handed player's recordings (Android) and simulated timing. Not played by a person, on a phone or on a TV, when this was written.
- The far side of the court needs only small models, but the city with two players is the heaviest picture: measure that one first.
- Dev and main can hold the same content under different commits; merge both before pushing.

In the code: games/arcade-tennis/client/lib/1-racket.js, 2-ball.js, 3-match.js (gift, WINDUP), client/tv-lib/stage.js and board.js (ballAt), racket.test.js, match.test.js.
