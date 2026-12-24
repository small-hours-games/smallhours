---
title: "Fast TV games stay in JavaScript: the page around the game drops the frames, not the language"
author: Niklas
date: 2026-12-24
branch: perf/tv-language-bench
id: l-ea24eab0
scope: repo
status: active
src: agent
touches:
  - android-tv/build.sh
  - android-tv/src/se/aldervall/smallhours/tv/MainActivity.java
  - public/css/host.css
  - public/css/smallhours.css
---

## Decided
- Tennis, Runner and Tilt-Ball stay JavaScript + Three.js/canvas on the TV. Measured on the living room TV (TCL, Mali-G52, 4x A73 1.39 GHz, 60 Hz, WebView 159): normal page 49 / 40 / 47.5 fps; the same games at full resolution with every page element except the game canvas hidden and its effects removed: 59.6 / 60 / 60 fps.
- Next fix is a light page during fast games on a TV (no blur, few overlapping layers and shadows), not a rewrite.

## Tried and ruled out
- Kotlin + OpenGL ES drawing the same Tennis frame: 60 fps, also with twice the drawing, but without scoreboard, sound or game logic. Not needed once the web page is light.
- Antialiasing off (+1 fps), low-latency canvas (-2 fps), quick mesh merging (-3 fps although script time fell by a third); 70 % resolution gave 54 fps but a softer picture.

## Watch out
- Which page effect costs the frames is not isolated yet; background blur on the panels is only the first suspect.
- Total swing-to-screen delay was not measured: no real phone swing and no slow-motion film, so only software stages are known (network about 7 ms, arrival to drawn about 15 ms).
- One TV only. A throttled laptop did not predict these results (merging looked good there).
- A game hidden in the admin page can still be started by message and leaves the TV blank.

In the code: backdrop-filter in public/css/host.css and public/css/smallhours.css; WebView debugging is on in the dev TV app only (web_debug in android-tv/build.sh); bench scripts in .playwright-mcp/tv-bench (gitignored, local).
