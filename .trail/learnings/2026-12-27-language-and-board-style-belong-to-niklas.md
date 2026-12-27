---
title: "Language and board style belong to the room, anyone can change them, and the quiz questions are translated once and kept"
author: Niklas
date: 2026-12-27
branch: feat/settings-language
id: l-4fe42a4d
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - games/README.md
  - games/_sdk/index.js
  - games/arcade-freeze/index.js
  - games/arcade-ping-pong/index.js
  - games/arcade-racing/index.js
  - games/arcade-runner/index.js
  - games/arcade-tennis/index.js
  - games/arcade-tilt-ball/index.js
  - games/card-blackjack/index.js
---

## Decided
The cogwheel changes the whole room, not one screen: the TV and the phones show the same questions, and nobody has a special role. The TV remembers the choice for its next room, but never over a choice somebody made in that room.
Quiz questions are translated by Gemini and kept on disk, all of them in the background the first time a room picks Swedish. A question that only works in English, or any failure, stays in English and is read aloud in English.
The English text is the key for every translation, so a text without Swedish shows in English and never as a code.

## Tried and ruled out
Sending a language code to ElevenLabs: its documentation contradicts itself for the v4 model, which takes the language from the text anyway, and it would have changed the address of every clip already paid for.
Letting each phone pick its own language: the questions and the answers are one shared text.
Translating words as pieces of a sentence: Swedish order and endings differ, so whole sentences with gaps are the unit.

## Watch out
ElevenLabs only speaks lines the server prepared, so the TV must ask for exactly the same sentence, in both languages; a test compares them.
Doodle Dash keeps its English words on the server, because the drawing model answers with them; only the screens translate.
The live Swedish translation and voice were not tried before the first release: there was no Gemini key on the development machine.

In the code: public/js/i18n.js, lang-sv.js, settings.js, src/session/room-settings.js, src/fetcher/question-translations.js.
