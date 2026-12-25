---
title: "Racing draws its moving map and speed inside the 3D picture, and phones send steering from the sensor"
author: Niklas
date: 2026-12-25
branch: feat/racing
id: l-bfa7503b
scope: repo
status: active
src: agent
touches:
  - games/arcade-racing/client/lib/dials.js
---

## Decided
- The track map, speed rings and speed numbers are drawn into the 3D picture. As page elements moving over it they were the main cost with four players on the test TV: about 46 frames a second before, about 58 after this together with lower sharpness for more players.
- Phones send steering whenever the sensor reports, not once per screen redraw. Some phones redraw only about 24 times a second, and that felt like delay.
- The owner has approved how the car drives. Ask before changing the car physics or the phone's steering.
- All cars drive the same; they differ in looks and engine sound only.

## Tried and ruled out
- Only removing the endless style transitions from the display: style work dropped, but the frame rate on the TV stayed low.
- An unseen practice race of computer cars before the start, to warm up the browser: the first seven seconds or so still dropped a few frames.
- Blaming delay for sluggish steering: the car itself also turned too slowly (29 degrees a second at 108 km/h, now 57). Measure turning before hunting delay.

## Watch out
- A laptop shows 60 frames a second whatever you do; measure on the TV. Results differ along the lap, so switch between variants in turns instead of measuring one after the other.
- Full throttle along the walls is still faster than careful driving. Changing that would be felt in the driving, so it waits for the owner.
- The new maps were tested with simulated phones only, not with people.

In the code: games/arcade-racing/client/lib/dials.js, view.js (sharpness per split in resize), 1-car.js and 4-wheel.js (approved), client/phone.js (sending), 3-race.js (walls).
