---
title: "Doodle Dash: the server guesses the drawings with a small model in plain JS, trained from the game's own rasteriser"
author: Niklas
date: 2026-12-26
branch: feat/doodle-dash
id: l-a9d9757a
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - README.md
  - games/README.md
  - package-lock.json
  - package.json
---

## Decided
- Phones send strokes only; the rules rasterise them to 28x28 and run the recogniser on the server after every stroke batch. A phone can then not claim "the AI got it", and no ML library is needed in the browser or in Node (about 6 ms a guess, 149 KB of int8 weights).
- Training reads the Quick, Draw! simplified stroke files and rasterises them with the game's own raster.js, not Google's ready-made 28x28 bitmaps, so the model sees the same pixels in play as in training. Half of the training drawings are cut off part-way, because the game guesses while you draw.
- The AI calls a drawing when the word is its first guess at 0.4 or more: 80 % of held-out finished drawings pass at 0.4, 75 % at 0.5. The model is right on 84.8 % of finished drawings (top three 95 %) and 48 % of half-done ones.
- The TV gets every whole drawing as hex text on each update, not deltas: a state view has no memory, so a delta would break a TV that reconnects. With caps of 800 points and 60 strokes a 3-round, 2-player game sent the TV 35-67 KB in all.
- Each player draws the same word, so nothing is private; the game is its own (Doodle Dash), not a copy of Google's "Quick, Draw!", and the dataset (CC BY 4.0) is credited on the TV and in games/README.md.

## Tried and ruled out
- Training with 8 threads on the workstation while other sessions were running: about 200 drawings a second and no result after 34 minutes. Fewer threads were faster (2 threads: 1150/s, 8 threads: 213/s under load). Train on a quiet machine, with DOODLE_THREADS set, and never pipe the log through tail: it hides the progress.
- Building in /opt/small-hours: that checkout was 123 commits behind dev (2.56.0 against 2.90.1) with old uncommitted edits. New work starts in a worktree of origin/dev.

## Watch out
- Changing words.js or raster.js means training again; model.test.js compares the JS answers with PyTorch's (model-checks.json).
- A ladder or a triangle is recognised after two strokes, and the drawing is locked from then on; tests must not expect the whole drawing to arrive.
- A hidden game is browser-tested on a throwaway copy with its own data/admin/lobby-visibility.json; the game starts by both phones sending SUGGEST_GAME (START_MINI_GAME no longer exists).

In the code: games/party-doodle-dash (rules.js SURE and caps, raster.js, model.js, words.js), scripts/doodle-prep.mjs, scripts/doodle-train.py, scripts/doodle-fixtures.mjs, tests/integration/doodle-dash.test.js.
