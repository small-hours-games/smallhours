---
title: "Lobby show lyrics are timed from a word-level transcription of the song, and the singer only mouths while she has a line"
author: Niklas
date: 2026-11-29
branch: dev
cost: { minutes: 15, tokens: 291016 }
id: l-3bc5ab29
scope: repo
status: active
src: agent
touches:
  - ".playwright-mcp/show-lyrics.js"
  - public/js/topbar-show.js
  - tests/frontend/topbar-show.test.js
---

## Decided
- The song lines in the lobby show (Looks Good To Me) are timed from word timestamps of the track itself, not from beats. Before this the first verse came in 5.5 s late ("Hey team" is sung at 20.5 s, just after the drop at 20.07 s), and verse 2, the end of chorus 1 and the post-crash bridge were 2–4 s off.
- The singer raises the mic and opens her mouth only while a line of hers (or 'all') is showing; otherwise the mouth rests. So line lengths now matter: a gap between two lines closes her mouth.
- Her first post-crash lines ("It's a bug…") are sung at 219–222 s, inside the Board Crash (207–223.4 s), so singer lines may overlap the crash; robot lines still may not.

## Tried and ruled out
- Whisper through HyperFrames: needs cmake to build whisper.cpp, which this machine lacks. Parakeet (hyperframes models install parakeet, ~640 MB, local) worked and is the better engine for sung vocals.
- Aligning lines automatically by fuzzy word match: it went wrong where the transcription garbles the words (choruses, bridge 1, verse 2). The final table was set by hand from the word timings; where the transcript has no words (mid-chorus lines, the end of chorus 3), the old times stay.

## Watch out
- Parakeet mishears sung words (e.g. "toss" for "tests", "box" for "bot"), so match by position and rhythm, not exact text.
- Another agent (Antigravity) worked on the same file at the same time; check git diff for changes you did not make before writing.

In the code: public/js/topbar-show.js (TBS_SONG_LINES, tbsPose third argument `singing`), tests/frontend/topbar-show.test.js. Re-transcribe with: npx hyperframes transcribe song.mp3 --engine parakeet --json (word list in transcript.json). Browser check: .playwright-mcp/show-lyrics.js.
