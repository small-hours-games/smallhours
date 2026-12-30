---
title: "One game is updated inside the running server from a copy of its folder, not with a container or process per game"
author: Niklas
date: 2026-12-30
branch: feat/game-plugins-6-live
id: l-276a6b8a
scope: repo
status: active
src: agent
touches:
  - src/games/loader.js
  - public/js/page-version.js
---

## Decided
- Each game has its own version and can be replaced while the server and all other rooms go on. The new version is copied to a new folder and loaded from there, because Node never loads the same path twice. Rooms finish on the version they started with.
- A new version is loaded in a throwaway worker first, so an endless loop or a throw at load cannot stop the server.
- Open TVs and phones reload by themselves, but only in an idle lobby. A vote counts as busy: a phone that is away for a second changes who has voted, which can start or stop the countdown.

## Tried and ruled out
- One Docker image per game: clunky as the library grows (Niklas agreed), and the server has no Docker access on purpose.
- One process or worker per game: the delay is small (0.2 ms a move), but all room code would have to become asynchronous.
- A version in the import address (?v=): only the first file is new, the files it imports stay old.
- fs.watch on Node 22 to notice edits: it loses a file after an editor saved it by renaming. Polling all files takes about 2 ms.
- Loading a game's screens only when it starts: 14 screen scripts fail when they run twice in one page.

## Watch out
- Every swap keeps 0.2 to 1 MB in memory until the server restarts.
- A browser test must close the avatar picker first; a phone with it open does not reload, on purpose.
- Not tried on real phones or a real TV when this was written.

In the code: src/games/loader.js, registry.js (swapGame), live.js, public/js/page-version.js, npm run dev.
