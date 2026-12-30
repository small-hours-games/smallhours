---
title: "In both quizzes every chosen category gets an equal part of the questions, however many votes it has"
author: Niklas
date: 2026-12-30
branch: feat/quiz-category-mix
cost: { minutes: 7, tokens: 34407 }
id: l-846436fe
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/README.md
  - games/arcade-freeze/client/lib/options.js
  - games/arcade-freeze/client/lib/texts-sv.js
  - games/arcade-freeze/client/phone.html
  - games/arcade-freeze/client/phone.js
  - games/arcade-freeze/client/style.css
  - games/arcade-freeze/game.json
  - games/arcade-freeze/index.js
  - games/arcade-freeze/rules.test.js
---

## Decided
- Music Quiz has a category vote like Quiz: its playlists plus Mix. Niklas asked for this, and that players who choose differently share the questions 50/50.
- The number of chosen categories decides, not the votes. The most voted only gets a question left over; a tie is drawn once, when the vote opens, so the split on the screens is the split in the game.
- Mix counts as one category and is filled with playlists nobody chose.
- A category that is short or cannot be loaded hands its questions to the others.

## Tried and ruled out
- One winning topic with a random draw at a tie (the old way): the other voters got nothing they chose.

## Watch out
- Redrawing all the tiles on every lobby update replays their entrance, so they are updated in place.
- Switching from one quiz to the other during the category vote must close it, because the categories belong to one game.

In the code: shareQuestions and takeTurns in games/_sdk/index.js, chosenCategories and openCategories in src/session/room.js, songSource in games/quiz-music/rules.js, shDrawTopics in public/js/games.js.
