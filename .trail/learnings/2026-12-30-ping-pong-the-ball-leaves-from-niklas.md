---
title: "Ping Pong: the ball leaves from the blade, and strokes are judged against the player's own usual line"
author: Niklas
date: 2026-12-30
branch: feat/pp-ball
id: l-9cba763a
scope: repo
status: active
src: agent
touches:
  - games/arcade-ping-pong/client/lib/1-racket.js
  - games/arcade-ping-pong/client/lib/2-ball.js
  - games/arcade-ping-pong/client/lib/5-match.js
  - games/arcade-ping-pong/client/lib/rivals.js
---

## Decided
- After the best moment the racket follows a late ball back (0.4 m) and goes out to one that a swing already waits for; the hit happens when they meet. A serve waits up to 0.1 s for the racket, so it never starts in empty air.
- One flight model (drag, spin that pushes with the speed, friction along the way the ball flies) for the ball and for everything that plans it. Too fast for the net is resolved by a smooth limit and by topspin on hard low strokes.
- Aim is the direction of swing and face together, as an angle off the player's usual line. The match finds that line in the first twelve strokes of each side and then hardly moves it. A little off the line does nearly nothing, 20 degrees and more goes to the side.
- Real gravity is only approached on hard (6.8); easy and normal keep 5.2.

## Tried and ruled out
- Learning the line at one speed all match: after ten strokes aimed at one corner the aim was gone.
- A strong answer close to the line: four of five ordinary strokes left the middle. No setting gives both calm ordinary strokes and sure corners at 20 degrees, because one person's strokes differ about that much from each other.
- Judging a finger's swipe by the rule for a held phone: a swipe down lost its backspin. Strokes without a side have their own rule.
- Guessing the phone's pose less far to stop the racket trembling: it cost all that was won in accuracy. It nearly waits instead when the next pose is a little behind the picture.
- A usual line fitted on two recordings: on the other two, half of the strokes went to one side line.
- Telling backhand chops from soft backhand topspins by the direction across the body: breaks as soon as the hand is not known. How much the face slides along its own plane tells them apart.
- A fixed slip for the AI after the wider aim: players won 78 % on normal. It needs quicker feet and fewer slips, and mistakes that grow with the rally, or matches get too long.

## Watch out
- Backhand chops were recorded only six times; the rule for them has not been checked on other strokes of that kind. Three of six forehand chops still do not look like chops when they are read.
- The levels are tuned with simulated people, not on a phone. Compare them at several spreads of timing: one spread hid that good players had become much weaker.
- A block must look at the distance towards the player too, or the ball leaves from half a metre away.
- A serve is searched for within one frame, so its cost shows as a dropped frame on a TV.

In the code: `2-ball.js` (fly, aimAt, spinOf, offLine, chase), `5-match.js` (follow, reachForServe, strokeShot, block), `1-racket.js` (createFollower).
