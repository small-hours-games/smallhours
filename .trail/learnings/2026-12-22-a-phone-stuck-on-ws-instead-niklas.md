---
title: "A phone stuck on WS instead of P2P is usually Chrome's local-network setting, and motion games start their sensors without a button"
author: Niklas
date: 2026-12-22
id: l-66e09ca6
scope: repo
status: active
src: agent
touches:
  - games/arcade-freeze/client/phone.html
  - games/arcade-freeze/client/phone.js
  - games/arcade-tennis/client/phone.html
  - games/arcade-tennis/client/phone.js
  - games/arcade-tennis/client/style.css
  - games/arcade-tilt-ball/client/phone.html
  - games/arcade-tilt-ball/client/phone.js
  - games/arcade-tilt-ball/client/style.css
  - games/dev-radar-lab/client/phone.html
  - games/dev-radar-lab/client/phone.js
---

## Decided
- Motion games have no "enable sensors" or "recenter racket" button (Niklas asked for this on 2026-12-23). Sensors start by themselves. A phone that insists on a touch (iPhone) is asked on the first touch anywhere on the page.
- Arriving sensor data counts as permission, not the browser's answer: headless Chrome 159 also has the permission function and answers "prompt", which the old code treated as "wait for a tap".
- Tennis takes a new straight-ahead once per point, when the racket has been still for half a second. This replaces the recenter button.

## Tried and ruled out
- Blaming the TV, the WiFi or the new link code when P2P failed on a real Android phone. The TV linked to a laptop in 0.4 s, UDP and ping reached the phone, and Sensor Lab's older, untouched P2P code failed too. The phone's browser sent its addresses but answered no connection checks. Changing the Chrome setting on the phone fixed it.

## Watch out
- With that block there is no error: the phone just stays on WS and the racket does not follow the hand between swings. Check Android's Nearby devices permission for Chrome and the site's Local network permission first.
- Ask for motion and orientation in the same breath; after an await the iPhone no longer counts it as a touch.
- Tested with emulated phones only for the iPhone path, not on a real iPhone.

In the code: `public/js/motion-access.js` (`SH.motionAccess`), `recenterAtRest` in `games/arcade-tennis/client/phone.js`, tests in `tests/frontend/motion-access.test.js`.
