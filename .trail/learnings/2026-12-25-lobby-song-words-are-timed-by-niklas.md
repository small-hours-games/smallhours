---
title: "Lobby song words are timed by finding the known lyrics in the vocals, and checked line by line"
author: Niklas
date: 2026-12-25
branch: feat/ping-pong
id: l-e11af7c4
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - README.md
  - games/AGENTS.md
  - games/arcade-ping-pong/index.js
  - package-lock.json
  - package.json
  - public/css/light-lobby.css
  - public/shows/looks-good-to-me.lyrics.json
  - tests/frontend/lobby-show.test.js
  - tests/transport/game-plugins.test.js
---

## Decided
The words of "Looks Good To Me" are timed by looking for the known words in the separated vocals (forced alignment), not by reading times off a free transcription. The transcription had misheard the last chorus, and the gap was filled by hand two seconds too early (4:14 to 4:25), while the average over the whole song still looked fine. Check line by line, never by the average.
What was written as "L-L-L-G-T-M" is most likely "And the board's on their feet" sung again: two recognisers hear that in both choruses. The last chorus has no such line.

## Tried and ruled out
- Judging the timing by one average offset between words and loudness: it hid a two second error in eight lines.
- A test that wanted "nobody … Friday" equally long in all three choruses: the last one has "on earth" in it and is longer, so the test asked for the wrong times. Now it measures from "ship" to "feet".

## Watch out
A missing or wrong word in the lyrics drags its neighbours along, so look at every word with low confidence. Comparing the sound of two choruses gives a check without words: chorus 3 is chorus 2, 85.8 s later. The L-G-T-M chant at 4:28 could not be recognised; its four words are placed evenly on the beat and are the least certain times.

In the code: scripts/song-align.py, public/shows/looks-good-to-me.lyrics.json, tests/frontend/lobby-show.test.js
