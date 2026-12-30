---
title: "The Ping Pong racket learns between points how each player rests with the phone, and has its natural place there"
author: Niklas
date: 2026-12-30
branch: feat/ping-pong-feel
id: l-1cdb5d8f
scope: repo
status: active
src: agent
touches:
  - games/arcade-ping-pong/client/lib/3-hand.js
  - games/arcade-ping-pong/client/lib/5-match.js
  - games/arcade-ping-pong/hand.test.js
  - package-lock.json
  - package.json
---

## Decided
- Niklas played a whole match on the TV with the new racket and ball: the feeling and the hits are good, but the racket's place was not always right. The recorded match showed why: between points he holds the phone flat and turned out to the right, not as if reading it, so the racket waited about 37 cm from its place, too far right and down at the table.
- While a point is over and the phone is still, that pose slowly becomes the player's own ready pose. On his recorded match the distance fell to 15 cm. The racket's angle and the hits are not touched.

## Tried and ruled out
- Learning all the time: a pose held on purpose would slide home again, which was the first complaint.
- Blaming the TV or the Wi-Fi: the TV ran at 59 frames a second and the phone's poses came every 17 ms.

## Watch out
- He played 46 forehands and 6 backhands against the computer, so backhands are hardly tested.
- A match can be recorded from the TV's dev app without changing the game: its page can be inspected over adb.

In the code: `games/arcade-ping-pong/client/lib/3-hand.js` (rest, REST_S, MOST_REST), `client/lib/5-match.js` (advance), `hand.test.js`; `window.__pong` in `client/tv.js` is what a recorder reads.
