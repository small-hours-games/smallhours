---
title: The lobby join QR fills the invite panel so phones can scan it from the sofa
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 7, tokens: 63118 }
id: l-0bb681b1
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - package-lock.json
  - package.json
  - games/_sdk/index.js
  - games/quiz-trivia/client/phone.js
  - games/quiz-trivia/client/tv.js
  - games/quiz-trivia/rules.js
  - games/quiz-trivia/rules.test.js
  - src/fetcher/cached-fetcher.js
  - src/fetcher/cached-question-images.js
---

## Decided
- The join QR is sized to the invite panel's width (square, up to 340 layout px) instead of a fixed 180 px box. Measured with Playwright: about 29-34 % of the screen height in desktop and TV mode (was 15-17 %; the TV lobby zoom of ~0.56-0.69 shrank the old box to ~105 px on a 720p TV). All sizes still decode with zbarimg, centre emblem included.
- The QR stays at ECC level H with the branded centre mark; size, not a lower ECC level, buys the distance.

## Watch out
- Figma's HTML capture (generate_figma_design) does not apply CSS zoom, so lobby captures in TV mode come out cropped; use them as a layout reference, not as pixel truth.

In the code: #qrContainer in public/host.html, .qr-stage-frame / #qrContainer rules in public/css/light-lobby.css, the bitmap fallback size in renderBrandedQr (public/js/branded-qr.js).
