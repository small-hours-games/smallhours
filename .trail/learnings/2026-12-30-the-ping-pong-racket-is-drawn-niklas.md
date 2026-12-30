---
title: "The Ping Pong racket is drawn exactly as the phone is held, and its place comes from an arm worked out from the phone's angle"
author: Niklas
date: 2026-12-30
branch: feat/ping-pong-feel
id: l-fd0da52b
scope: repo
status: active
src: agent
touches:
  - games/arcade-ping-pong/client/lib/3-hand.js
---

## Decided
- Niklas found the racket "pretty off" although his strokes were read well (48 of 48 on a new recording). The fault was the picture: an added lean and a rule that never let the tip sink drew the racket typically 11 to 14 degrees away from the phone, over 40 in the worst tenth, and a racket held out to the side slid back to the middle within half a second. Niklas approved changing the files that were locked for feel.
- The racket now has the phone's own angle. A phone cannot feel its place, so the place comes from an arm (elbow at the body, forearm along the phone) that depends only on the angle: a held pose stays, and the ready pose is always home. His recorded held poses (right, left, high, low) go the right way.
- Only a tip that points back at the camera is lifted, because there the blade is a thin line or looks upside down.
- The TV predicts by the phone's own clock and turning rate, not by when a message arrived.

## Tried and ruled out
- The smallest possible lift: in the browser the blade was then seen exactly edge-on.
- Letting the camera follow the player's own arm: it takes back about a third of what the racket does on the picture.

## Watch out
- A tip that really points down to the side is now drawn that way. Niklas once complained about an upside-down racket, so ask him about this one.
- Without a direct line the racket still trails far behind in fast swings.
- Measured from recordings and looked at in a browser with held poses; not tried on a real TV when this was saved.

In the code: `games/arcade-ping-pong/client/lib/3-hand.js` (armOf, lifted, SEEN), `client/lib/1-racket.js` (createFollower, AHEAD_S), `client/phone.js` (`w` in the pose), `hand.test.js`, `racket.test.js`; recordings in `tests/frontend/fixtures/ping-pong-strokes/`.
