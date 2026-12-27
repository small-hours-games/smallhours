# AGENTS.md

Project guidance for coding agents working in this repository. Read this first, then inspect the code and tests relevant to the task. Keep this file current when commands, architecture, or workflows change.

## Product and stack

Small Hours Games is a real-time multiplayer party game platform. A shared TV or monitor displays the game; players join from phones with a room code. An Android TV app wraps the host experience.

- Node.js 22+, JavaScript ESM, Express 5, and `ws`.
- Vanilla browser JavaScript and HTML, with shared CSS and Tailwind loaded from a CDN. No frontend build step or framework.
- Vitest with explicit imports (`describe`, `it`, `expect`); test globals are disabled.
- Rooms and player identities are in memory. Reconnection tokens support reclaiming a session; there are no persistent user accounts.
- Prefer small changes, existing patterns, and dependencies justified by a concrete need.

## Start here

```bash
npm install                    # install dependencies if needed
npm start                      # server on port 3001, or PORT from environment
npm run dev                    # server with Node watch mode
npm test                       # all tests, single run
npx vitest run tests/engine/quiz.test.js  # one test file
npm run test:watch             # interactive test watch mode
curl -fsS http://localhost:3001/health
```

The server loads `.env` using Node's built-in support. See `.env.example` for example settings. Do not print secrets or assume an integration is configured from an old note.

Before editing, inspect `git status` and the relevant diff. Preserve existing uncommitted work. Do not reset, overwrite, or commit unrelated changes. Report what changed and what was verified, including any checks that could not run.

## Code map

| Location | Responsibility |
| --- | --- |
| `src/server.js` | Express/HTTP/WebSocket wiring, startup cache warming, shutdown |
| `src/transport/http.js` | Health, room API, audio/music routes, static files and page routing |
| `src/transport/ws-adapter.js` | Connections, dispatch, broadcasts, heartbeat, rate limits, phase timers |
| `src/transport/auto-start.js` | The countdown that starts the voted game; `updateLobby` rechecks it and broadcasts the lobby |
| `src/transport/handlers/` | Lobby, game lifecycle/actions, chat, and voting handlers |
| `src/session/manager.js` | Room creation, lookup, and cleanup |
| `src/session/room.js` | Players, reconnect identity, votes, lobby, scores, game registry and startup |
| `src/engine/engine.js` | `createGame`, `processAction`, `getView`, `checkEnd` |
| `games/<category>-<name>/` | Standalone game repo structure (`card-*`, `quiz-*`, `arcade-*`, `dev-*`, plus `_sdk/` and `_template/`): `index.js` (`defineGame(sdk)`), `rules.js`, optional `bot.js`, tests, and `client/` (`phone.js`, `tv.js`, `phone.html`, `style.css`, `lib/`) |
| `src/games/registry.js`, `client.js`, `sdk.js`, `paths.js`, `visibility.js` | Discover and validate games from `GAMES_DIR` (or `./games`), inject the platform SDK (`src/games/sdk.js`), enforce `/admin` lobby visibility guardrails, and mount their scripts, styles, and phone sections into the pages |
| `public/js/game-api.js` | The contract between the pages and a game's client code |
| `public/js/input-link.js` | The phone-to-TV input line for games whose simulation runs on the TV (Tennis, Runner): `SH.phoneLink` / `SH.tvLink` |
| `public/js/motion-access.js` | Motion sensors without an "enable" button: `SH.motionAccess({ onReady, onState })`. Starts by itself; an iPhone is asked on the first touch anywhere |
| `public/js/i18n.js`, `lang-sv.js`, `settings.js` | The room's language and board style: `tr('English text {n}', { n })`, the Swedish texts, and the cogwheel dialog on the TV and the phones |
| `src/session/room-settings.js`, `src/transport/handlers/settings.js` | What the cogwheel may set, and the `SET_ROOM_SETTINGS` message |
| `public/js/card-loader.js` | The TV's loading screen, the four cards as a moving fan: `SH.cardLoader(box, { title, text, bar })` for a game that builds something on the TV, `SH.loadingCover` over the whole page. Styles in `public/css/card-loader.css` |
| `public/js/get-ready.js` | The "get ready" step before motion games (Ping Pong, Tennis, Tilt-Ball): `SH.getReady` on the phone (still for a second in the reading position gives straight ahead and the normal angle; asks for the hand; ends by itself), `SH.waitForReady` on the TV (who is ready, 15 s limit). Styles in `public/css/get-ready.css` |
| `src/fetcher/` | Trivia, disk caches, Gemini TTS narration, Deezer/music playlists |
| `src/notifications/discord.js` | Room-created webhook |
| `src/pot/` | Pot rooms (play for money): payout math, encrypted Swish-number store (SQLite), room rules |
| `public/index.html` | Front page: join, create a room, pot rooms, the TV app, features. Its game list is drawn from `/api/games` (what `/admin` shows in the lobby) with each manifest's `about` text and `client/tile.svg`; never list games there by hand. `/sv` is the same file in Swedish: `src/home/swedish.js` holds the texts, so a new or changed text needs its translation there |
| `public/host.html` | Shared display shell: lobby, scoreboard, music, story |
| `public/player.html` | Phone shell: joining, voting, chat, reconnect |
| `public/tv.html` | TV room creation and recovery entry point |
| `public/js/`, `public/css/` | Shared browser helpers, game metadata, audio, styles |
| `android-tv/` | Android WebView app; read its README before building |
| `tests/` | Engine, session, transport, integration, fetcher, and frontend tests |
| `README.md` | Project overview, game catalog, setup and development guide |
| `public/images/` | Current brand assets |

## Architecture and contracts

The flow is **transport → session → engine**. Game rules and state transitions belong in the engine; network and filesystem work belong outside it. Keep game state and action payloads JSON-compatible. Use event-driven updates; timers feed synthetic actions into the engine rather than adding a polling tick loop.

Game definitions are plain objects, not subclasses:

```js
export default {
  setup({ players, config }) { /* return initial state */ },
  actions: {
    move(state, { playerId, ...payload }) { /* return { state, events } */ },
  },
  view(state, playerId) { /* return the state this viewer may see */ },
  endIf(state) { /* return null, or the end result such as { winner, scores } */ },
};
```

`processAction` returns `{ game, events }`; an action handler returns `{ state, events }`. Preserve immutable state updates. Use `games/_template/` as a small reference, then inspect a game with similar rules.

- Clients connect to `/ws/host/:code` or `/ws/player/:code`.
- Actions use `{ type: 'GAME_ACTION', action: { type: '<action-name>', ...payload } }`.
- Treat socket identity as authoritative; inspect existing authorization and validation before adding handlers.
- A game whose TV runs the simulation lists the actions only the shared screen may report in its manifest as `hostActions` (Runner: `raceProgress` checkpoints and `reportRaceEnd`). `handleGameAction` lets a host socket send those and nothing else, and refuses them from phones.
- Preserve private information in per-player views: hands, answers, and hidden roles must only reach their intended viewers. Host/TV sockets get `getHostView` (`src/transport/host-view.js`): a game's optional `hostView(state)`, or the first player's view minus `my*` and `isMyTurn` and the manifest's `privateKeys`. Name new private fields `my*` or list them in the manifest as `privateKeys`.
- Keep game scores, session scores, and the shared scoreboard consistent. Inspect the scoreboard tests when changing result shapes.
- No player has a special role. A vote means "ready": the winner starts 5 s after every connected player has voted, or 30 s after more than half have (`src/transport/auto-start.js`); ties are drawn at random. Pot rooms have no majority rule: every paid player (at least 4) taps Ready. After anything that changes players or votes, call `updateLobby(room, ctx)` instead of broadcasting `LOBBY_UPDATE` yourself.
- A game's lobby options are shared: `lobbyOptions(config)` draws them, `setGameOption({ ... })` sends them, and `setup` gets them in `config`.
- The TV owns the room's life: 20 s after its last TV/host socket closes (`tvLeft` in `ws-adapter.js`) the room closes and every phone goes to the front page. A refresh or a short Wi-Fi drop fits in that time. Pot rooms, and rooms that never had a TV, stay open. Home on the remote: the page sends `TV_HIDDEN`, and the server closes its socket (4005) after 60 s; the server counts because Android freezes a hidden app.
- Preserve reconnect, disconnect grace, identity reclaim, and timer cancellation behavior when changing lifecycle code.

## Adding or changing a game

See `games/README.md` and `games/AGENTS.md`.

1. Make a category-prefixed folder `games/<category>-<name>/` (e.g. `games/card-mygame/`), implement the rules using `../_sdk/index.js` (never import from `../../src/` or `../../tests/`), and cover legal moves, invalid moves, private views, and end conditions.
2. Export `export default function defineGame(sdk) { ... }` from `games/<folder>/index.js`. The server discovers games from `GAMES_DIR` (comma-separated paths if multiple) or `./games`; `hidden: true`, `status: 'dev'`, `dev-*` folders, or `GAMES_DEFAULT_HIDDEN=1` keep in-development games out of the TV lobby until enabled in `/admin`.
3. Add `client/phone.js`, `client/tv.js` and `client/phone.html` and call `SH.registerGame` (see `public/js/game-api.js`). Do not edit the shell pages for one game. Both screens need usable states and controls.
4. If the game needs fetched content, use `sdk.content` or prepare it in the session/transport flow. Phase timers go in the manifest as `phases`; see `games/quiz-trivia/`.
5. Check lobby selection, start, actions, scoring, end, and return to lobby. Update affected integration tests.

## Frontend conventions

Browser helpers are loaded by plain `<script>` tags and expose globals. Check script order and existing helpers before adding another module or dependency. For UI changes, verify the shared display and phone layout, including reconnect and finished-game states when affected.

A lone player can play Gin Rummy and Palace against AI seats: games with `ai` in their manifest, `room.bots` (`bot_N` ids, never in `room.players`, so they get no session score), and `scheduleBotTurn` in `ws-adapter.js`, which plays each AI move after a short pause through the same `applyGameAction` path as people. Keep bot moves legal: `tests/engine/bots.test.js` plays full bot games and fails on any engine error.

The five card games (Palace, Gin Rummy, Sjuan, Blackjack, Texas Hold'em) share one table. On the TV `SH.cardTable` (`public/js/card-table.js` with `card-table-seats`, `-cards`, `-motion`, `-light`, `-robots` and `-end.js`, `public/css/card-table.css`) draws a full-screen night-blue table with the game's colour on its edge, places for cards in the middle and 1 to 8 seats around it; the game is `immersive: true` and each seat shows its own score. It keeps its elements between messages, so change it through its functions and never with `innerHTML`; the guide is at the top of `card-table.js`. The same call does the same thing in every game: `t.start(from)` shuffles, deals and seats the robots, `t.collect` sweeps a finished hand away, `t.flip` turns cards over, `t.moment(kind, text, where)` is a big moment with its sound (burn, gin, knock, blackjack, allin, bust, win), `t.robotsReact(kind, id, game)` lets the AI robots answer, `t.finish` is the ending with its sound, and `SH.cardTableName`, `SH.cardTableNth` and `SH.cardTableLeave` are the name, the place and the `onLeave`. Go on after a movement with `t.due`, which also runs when the next message comes early (`t.later` does not). A game that needs longer than 4 seconds for its ending sets `endMs`. No hidden card may reach the TV: each game has a test for it in `tests/frontend/card-table-screens.test.js`. Card backs, faces, the logo and the gestures on the phone stay as they are (owner's decision).

Hearts (`games/card-hearts/`, hidden until tried on real phones) uses the same table for four players in two teams: seats 1 and 3 against 2 and 4, so partners sit opposite each other. It needs four people, or one person with three AI players. `endIf` gives both partners the same score and no `winner`, because a single winner would split the session points between them.

The phone layout is `public/css/card-phone.css` (guide at its top) with the `tcPhone*` helpers and `tcMoveLock` (one move at a time) in `public/js/table-cards-phone.js`. `games/_template/client/` is the smallest example of both screens, `games/card-palace/client/` a full one. The older `.tc-tv` table with `tvSeatHtml`, `tvFanHtml` and `tcFitTv` (`public/js/table-cards-tv.js`) is only for the card games made over the API (`src/games/api-card-client/`).

Card games use `src/cards/deck.js` on the server and the card kit `public/js/table-cards.js` + `public/css/table-cards.css` (vector cards, stacks, rack/fan, tap / swipe-up / drag gestures, hand ordering), shared by phone and TV. The phone hand lifts and enlarges the card under the thumb (press and slide, let go to pick), and a big Palace hand stacks same ranks with a ×N count. Four-colour suits (clubs blue, diamonds orange) are on by default on the TV and a toggle on the phone (`tcSetFourColour`); the A–10 art for them lives in `public/cards/faces-4c/`, made by `node scripts/four-colour-faces.js`. Card sounds are played with `audio.play(name)` (`public/js/card-sounds.js`; a missing name is silent) and made by `scripts/card-sounds.py`; SVGs and audio are under `public/cards/`. Engine suits are `h`, `d`, `c`, `s`; ranks are numeric. Shithead's Ace-high rank 14 maps to the same card image as rank 1. Reuse the renderer and existing audio helpers.

The TV plays music from `music/`: `music/lobby/` is served by `/api/lobby-music` for the lobby and join screen, and `music/quiz-card/` by `/api/game-music` for games with `music: true` in their manifest. Both use `createLobbyMusic` (`public/js/lobby-music.js`, volume, fades, rotation); `setDucked` lowers the game music while the quiz narrator or a game story speaks. Lobby music order, enable/disable toggles, and chunked uploads are managed from `/admin` (`src/music/lobby-store.js`), persisting config in `data/admin/lobby-music.json` and uploaded tracks in `data/music/lobby/` (served at `/music/lobby/uploads/*`), and syncing updates live to TVs via `LOBBY_MUSIC_UPDATED`.

A lobby song with a beat map gets a live show in the TV's top bar, which opens up to 18 % of the screen height; the lobby below stays the normal lobby (a full-screen version was tried and was too big). `public/js/lobby-show.js` starts and ends it (song clock, Board Crash cards), `lobby-singer.js` is the singer (jointed model, choreography, ponytail; `pose` is pure: `curve` runs her through a pose on every half-beat of a drop and every beat elsewhere, and `between` makes the off-beat poses a move does not write itself; `wave` lets her hips lead the beat and her chest follow, `feet` says where each foot stands, and `stand` bends the legs to reach it, so a dance pose never moves a planted foot), `lobby-stage.js` the Three.js scene with the four robots from `show-robots.js` behind her (`pose` and `crash` are pure; same joint angles as `robot-dance.js`, and Prof. Byte's glass stays level). Both shows are built in `steps` while the bar is shut, after any card duel, and only then opened, `lobby-lyrics.js` the words in a bubble on whoever sings, each lit as it is sung, and `public/css/lobby-show.css` the layout (`body.lobby-live`). The singer is the star: the camera closes in on her in the quiet parts, and the robots stay on their spots on the floor behind her. Songs are listed in `LOBBY_SHOWS` (keep `LIVE_SHOW_TRACKS` in `src/music/lobby-store.js` in step). `scripts/song-align.py` finds when each word of the lyrics is sung in the separated vocals. `public/shows/<song>.json` lists every beat (songs drift in tempo, so there is no fixed BPM), the drop, and each bar as d/g/b (drop, groove, break); make one with `python3 scripts/song-beatmap.py <mp3> --drop <seconds>` (needs librosa). `<song>.lyrics.json` has a time for every word: separate the vocals with demucs, transcribe them with `npx hyperframes transcribe vocals.wav --engine parakeet --json`, correct the words by hand (sung words are misheard, their times are right) and check by ear. Then `python3 scripts/song-mouth.py vocals.wav public/shows/<song>.lyrics.json` adds the mouth track (open and wide, 30 times a second, from the voice itself) that moves the singer's lips. In the Board Crash Turbo leaves the canvas: `rocketAt` flies a picture of it (`stage.portrait`) over the page and through the game board. A TV whose sound lags the picture is set with the up/down keys during the show or `?showDelay=150` (ms), remembered per TV. Lobby MP3s need a Xing header (`ffmpeg -i in.mp3 -c copy -write_xing 1 out.mp3`), or browsers report the wrong length and the music fades out early.

`LGTM-remix.mp3` has a small show instead: Nova-7, Glitch and Turbo pop up next to the logo when the music drops (17 s) and dance to the end. The stage is built in `steps` during the quiet start (`body.lobby-small-ready`); opening the bar (`body.lobby-live-small`) then only slides and scales the lobby: a new layout, or moving or fading the 3D canvas, stutters on a TV. `public/js/robot-dance.js` has the moves (`pose` is pure): eight poses a bar, joined by one smooth curve that passes each on its half-beat, a groove where the bass is out, and a jump on each of the `drops` in `public/shows/lgtm-remix.json`. That map is made by `scripts/steady-beatmap.py` (songs with a nearly steady tempo; numpy and ffmpeg). The knees, feet and elbows of the robots are separate parts only in the two shows (`SH.toon.bake(..., { joints: true })`); the games keep the lighter model.

Games with `immersive: true` in `SH.registerGame` (such as Tennis and Runner) fill the whole TV: `body.game-immersive` hides the top bar, side scoreboard, chat and timer (a lost connection still shows), the game shows score, calls and winner inside its own picture, and `onLeave` comes after the 4-second finish instead of at once. `public/js/toon-3d.js` (`SH.toon`) gives such games one toon shader, the old avatar figures baked into a few moving parts (`bake`, `animate`), baked light for scenery (`lightOnce`) and changing text in the world (`textSign`). `SH.stage3d.createFrameGovernor` starts at 1080p and lowers the resolution, never below 1 megapixel, when a TV misses frames. On a TV chip the pixels cost, not the triangles: colour large areas (floor, sky, stands) per vertex, keep per-pixel shaders on small things, and never use `backdrop-filter` near a running game (it took old Tennis from 59 to 48 fps). Measure on a real TV; a laptop shows 60 fps either way.

Tennis (`games/arcade-tennis/`) is built like Ping Pong: the phone is the racket, glass is forehand and the back is backhand (the owner's rule), and the camera stands behind your own player, one view against the AI and two side by side for two people. `client/lib` runs without a page and is tested in Node: `1-racket.js` reads strokes from the phone, `2-ball.js` flight, bounce per surface, shots and serves, `3-match.js` running, timing, faults and the AI, `4-practice.js` the warm-up, `rivals.js` the five playing styles and the levels. `racket.test.js` replays the owner's recorded strokes (hard, soft and tennis swings) and `match.test.js` whole matches: run both after any change to the numbers. What only the TV draws is in `client/tv-lib/`: `arena.js` (court and net) with the places `place-stadium.js`, `place-seaside.js` and `place-city.js` (shared parts in `place-kit.js`), `players.js` and `player-*.js` (figures, footwork, racket), `fx.js`, `board.js` (score and words inside the 3D picture; it fades while the ball is behind it), `show*.js` (opening, replay, ending) and `stage.js`. Lobby options: `level`, `place` and `length`. The server knows points and games only; faults and second serves live on the TV. Nobody serves while a phone is away.

A `MINI_GAME_STARTING` without `resume` resets a game that was stopped halfway, on both pages; with `resume` (a short loss of connection) the running match goes on.

Ping Pong (`games/arcade-ping-pong/`) uses the phone as the racket. The numbered files in `client/lib` run without a page and are tested in Node (`racket.test.js` with the recorded Tennis swings, `match.test.js` with whole matches); the numbers set the load order, because `client/lib` loads by name: `1-racket.js` turns orientation events into the racket's pose and strokes, `2-ball.js` flight, shots and serves, `3-hand.js` how the racket glides to the ball, `4-practice.js` the warm-up, `5-match.js` a point and the AI. The owner has approved how strokes feel (`1-racket.js`, `2-ball.js`, `3-hand.js`: glass is forehand, the back is backhand, the player stands with the forehand side open): ask before changing it. `rivals.js` holds the computer players and the levels. What only the TV draws is in `client/tv-lib/`, which phones do not load: `arena.js` (table and net) with the places `place-hall.js`, `place-rooftop.js` and `place-beach.js`, `fx.js` (ball, trail, hits), `paddles.js`, `board.js` (score, tips and big words, drawn inside the 3D picture because moving page elements over it cost frames on a TV), `show.js` (opening, replay, ending) and `stage.js`, which builds it all in steps. `tv.js` runs the match: one view for a player against the AI, two side by side for two people (the scene is drawn twice, so watch the draw calls). Lobby options: `level` and `place`. A hidden game's files are not sent to the pages until it is turned on in `/admin`.

Tennis, Ping Pong, Runner and Racing draw a Three.js stage on the TV (`public/vendor/three/`, loaded on demand by `SH.loadThree`). `public/js/avatars.js` knows the avatars: colours (`SH.avatarMeta`) and faces (`SH.avatarSvg`: the drawn badge, replaced by the character's portrait when that has loaded). The players themselves are the characters described below; `public/js/stage-3d.js` (`SH.stage3d`) gives them the brand palette, canvas textures with the logo, the mark and the logo's cards, pooled sparks and `dispose`. Runner's race is `games/arcade-runner/client/lib/race.js`: no picture, no page, so `race.test.js` plays it in Node (ready and countdown, trucks to run on, ramps, walls, barrels, trampolines, bumping, AI). It runs to a finish line, with the length a lobby option (`length`: 1500, 2400 or 3600 m), and the highest score wins: a runner out of lives is knocked down for 2.5 s instead of leaving the race, every pickup in a row raises the combo that multiplies distance points, and spelling H-O-U-R-S gives a Rush (obstacles smash, points double). `tv.js` only draws what it reports through `on(what, runner, item)`, and `tv-lib/wire.js` holds the messages it sends to the phones. The TV sends the server a `raceProgress` checkpoint every 2 s, so a reloaded TV picks the race up there (`restore`) and somebody who leaves or surrenders is taken out at once (`retire`); the server works out the winner itself (`rankPlayers` in `rules.js`) and its own clock ends a race whose TV has gone (`phaseDurations`: race time + 90 s). Every row leaves one clear lane, at most one step from the last (`race.path`); a new obstacle must keep the test that drives along it. On the phone a fast raise is a jump (`liftDetector` in `phone.js`, tuned with `LIFT_SPEED`). Both must run on an Android TV chip: `SH.stage3d.fit` caps the rendered pixels (about 720p with `?tv=1` or on Android, unless a game passes its own budget), there are no shadow maps there, materials are Lambert, Basic or small custom shaders, everything that spawns during play comes from a pool, and `dispose` frees the WebGL context when the game ends (the last frame stays as a still). Do not put blur or endless CSS animations around the canvas. Use `smallhours-logo.svg` (white wordmark) on dark surfaces; `smallhours-logo-light.svg` has a navy wordmark for light ones. On the TV a game title that starts with "Small Hours" shows the logo in place of those words.

Every avatar and AI robot is a sculpted 3D character with a skeleton, the same in all four 3D games. It is made offline by one file per species in `scripts/characters/` (read its `README.md` before changing one; `npm run characters -- fox` builds, `look.mjs`, `strip.mjs` and `portraits.mjs` in the same folder draw it) and stored in `public/characters/<id>.bin` (about 7,000 triangles near, 2,400 far, one draw call, 1.9 MB for all with portraits). Rebuild the `.bin` in the same change as its species file. In the page: `public/js/character-3d.js` (`SH.character.load(THREE, who, wait)` then `kind.create({ rim, far })`; its header lists all calls), `character-moves.js` (how they move: `c.animate({ dt, side, ahead, mood, ... })`, own movements per species in `OWN`) and `character-skin.js` (the one shader; a game adds its own lines with `create({ more })`, never a copy). `load` never fails: without the file, or after 6 seconds, it gives the old figure of `public/js/avatar-3d.js` (`SH.avatarRig`; `tests/frontend/avatar-rig.test.js` fails when an avatar has none), so keep that one. A `.bin` carries a checksum, so a damaged file gives the old figure too. `public/js/character-arms.js` (`SH.characterArm`) holds a racket without elbow jumps and keeps the arms outside the body; Tennis and Ping Pong use it. The skin has two shaders in `character-skin.js`: a TV gets the one that works light, rim and mirror out per corner (`VERT_TV`, `FRAG_TV`; `look.mjs ... tv` draws it), so a change of the look goes into both. A game that shows characters sets `figures: '3d'` in its TV `SH.registerGame` (`'portraits'` if it only shows faces) and the TV fetches the files during the lobby countdown; phones never load them. What each game does with them: `games/arcade-runner/client/tv-lib/figures.js`; `games/arcade-ping-pong/client/tv-lib/figure.js` (the racket leads and the body follows, and the figure is cut away where it would hide the ball); `games/arcade-tennis/client/tv-lib/player-figure.js` (strokes are decided on the old figures' measures in `STANDS`, so a character's looks never change the play); `games/arcade-racing/client/tv-lib/drivers.js` (`SEATS` per car). The lobby show keeps its own robots (`show-robots.js`).

Games simulated on the TV get their input over `public/js/input-link.js`. Send a one-off input (a swing, a jump) with `link.input`: it goes over the WebRTC channel and the WebSocket with one id, and the TV plays the first copy (`link.accept`), because the channel never resends and can look open long after it died. Use `link.stream` only where the newest value replaces the last (a racket pose). Tilt-Ball has its own line for its tilt stream. Show local feedback in the input handler itself, not in `requestAnimationFrame`.

Small Hours Racing (`games/arcade-racing/`) drives on the TV: `client/lib/1-car.js` is the car (four tyres, fixed steps of 1/120 s, its driving aids in `AID`), `2-track.js` the road, `3-race.js` walls, bumps, laps and computer drivers, `4-wheel.js` the phone as a steering wheel. `engine.js` plays recorded engines from `client/sounds/` (`engines.json` lists each file with four loops: start, length, note); without that folder a made-up engine plays. The recordings are the project owner's own. None of them draws, so `driving.test.js` plays whole races; change a number there only with those tests green, and try it on a phone. `?fps=1` on the TV page shows the frame rate. The driving in `1-car.js` and `4-wheel.js` is approved by the owner: do not change it without asking. The boost after a drift (`DRIFT` in `1-car.js`) is meant to make a good drifter faster than the perfect clean line; `driving.test.js` checks that on three maps. The picture is split by file: `view.js` (split screen, camera, loading in steps), `5-map-<id>.js` (one per map: the line in `SH_RACE_TRACK.MAPS`, the scenery in `SH_RACE_SCENES`), `road.js` (road, barriers, logo boards; its style keys are at the top), `cars.js` (six looks, all drive the same; `thumb(id)` is the picture for the phone), `fx.js`, `hud.js` (texts), `dials.js` (map and speed, drawn into the 3D picture: as moving page elements over the canvas they cost a TV about ten frames a second), `dash.js` (phone), `audio.js`. Budget for the TV chip, per player's picture: 55 draw calls and 45,000 triangles; big surfaces get cheap `mediump` shaders with one texture read, and there are no shadow maps or see-through layers over much of the screen. Keep new fields off the car objects in `3-race.js` (above about 66 fields V8 makes every step slower; use `car.more`).

Language and board style belong to the room (`room.language`, `room.simpleTiles`, in every `LOBBY_UPDATE`) and anyone in it may change them with the cogwheel. The TV remembers them and brings them to its next room with `restore: true`, which never overrules a choice made there. Every text people read goes through `tr()`, with the English text as the key; fixed text in the HTML is translated without markup, and `SH.say(el, text)` is for a text set once that must follow a later change. Never build a sentence from translated pieces, and never pass names or chat to `tr()`. Shared texts are in `public/js/lang-sv.js`, a game's in its `client/lib/texts-sv.js` (all share one dictionary, so one English text has one translation); `tests/frontend/i18n.test.js` fails when one is missing. All games are translated (add a new one to `TRANSLATED` in that test); each must have its texts in `lang-sv.js` or its own file, never only in another game's, because a hidden game's files are not sent. A word that needs two translations gets a note after `##`, which is never shown (`tr('Draw##card')`, `tr('Draw##tie')`); a table that is made when the script loads marks its texts with `trKey('...')` and calls `tr()` where they are shown, so `i18n.js` loads before every script with texts. Words written by a stylesheet (`content:`) get a second rule with `:lang(sv)`. Refusals from a game's `rules.js` stay in English there and are translated on the phone (`SH.trMessage`); poker hands in words come from the server in the room's language (`hand-eval.js`). A game gets the language in `config.language`, set by the server. Quiz questions are translated by Gemini (`src/fetcher/question-translations.js`, kept in `data/question-translations-sv.json`, all stored questions in the background the first time a room picks Swedish); one that cannot be translated stays in English and is read in English. The quiz host's lines are in `cached-narration.js` and again in `quiz-narrator.js`, and must match to the letter, because ElevenLabs only speaks lines the server prepared. The simple board (`is-plain`, `body.simple-tiles`) draws tiles in one colour without picture or icon.

The lobby is styled in `public/css/arcade-lobby.css`: a join panel, one cabinet per game section, players and chat. Sections come from each manifest's `category` (`SH_SECTIONS` and `shSections` in `public/js/games.js`; `party-*` games get "Party games", an unknown category lands in "More games"). A game brings its own tile: `client/tile.svg`, a 400×200 action picture that fills the tile (`.has-picture`; the `icon` emoji on the game's colour without it), `tagline` for the text, `theme.color` for the edge. Game names carry no brand: "Racing", not "Small Hours Racing". Every size is `calc(N * var(--u))`, where `--u` is one pixel of the 1600×900 design and follows the lobby's own box, so do not add plain px or rem sizes there. The live show and the card duel measure `.vote-panel`, `#hostVotes`, `.lobby-game-option`, `.invite-panel` and `#qrContainer`, so keep those names. The phones show the same cabinets, tiles, topics and seats, stacked: both pages draw them with `shCabinets`, `shTopics` and `shSeats` in `public/js/games.js`, so change a tile there and not in one page. On a phone `--u` is 1px and the phone sizes are at the end of the stylesheet.

Doodle Dash (`games/party-doodle-dash/`, hidden until tried on real phones) has everyone draw the same word while an AI guesses. Phones send strokes only (`stroke`, `undo`, `clear`; coordinates 0–255); the rules rasterise the drawing to 28×28 (`raster.js`) and run a small CNN in plain JS (`model.js`, int8 weights in `model-weights.js`, about 5 ms a guess), so the score cannot be faked and there is no dependency. The model is trained offline on the Quick, Draw! dataset (CC BY 4.0, credited on the TV): `node scripts/doodle-prep.mjs <dir>` downloads and rasterises with the game's own rasteriser, `scripts/doodle-train.py <dir>` (PyTorch in a throwaway `uv` venv; run it on a quiet machine) writes the weights and `model-checks.json`, and `node scripts/doodle-fixtures.mjs <dir>` writes `test-drawings.json`. Changing `words.js` or `raster.js` means training again; the tests fail when the JS and PyTorch answers differ or accuracy drops under 80 %. The TV gets every drawing as text on each update, so keep the caps in `rules.js` (800 points, 60 strokes) when changing the phone's sampling.

The TV shows one loading screen everywhere, the four cards opening and closing like a fan: in the app (`CardFan.java`), on `/tv`, over the lobby until it is drawn, while the server prepares a game for more than 0.4 s (`syncCover` in `host.html`), and in Tennis, Ping Pong, Runner and Racing while they build their world. Its movement follows the clock (2.2 s), so one hands over to the next without a jump: change `card-loader.css` and `CardFan.java` together. Only `transform` moves, because the browser keeps that going while the page is busy. Heavy scripts of `host.html` come after the cover, not in the head, or the fan freezes for seconds. The page calls `SHTv.ready()` when it is drawn, and the app then takes its own screen away (after 8 s without it).

A screen opened with `?tv=1` (the Android TV app) gets `public/js/tv-app.js`: the remote-control menu (arrows/OK; sound and "End the game", which sends `END_GAME`, accepted from TV sockets only and never in a pot room), silence when the app is left, the sleep rule, and the note about a newer download. It finds the app through `window.SHTv`, which apps before 2.0 and plain browsers lack. Pot rooms are sent away from the app, because of Google Play's rules on real money. Say what is stored or sent to others in `public/privacy.html` (`/privacy`) when that changes: Google Play links to it.

Shared styling lives in `public/css/`; brand images live in `public/images/`.

## Verification

Run focused tests for the behavior changed, then `npm test` for changes spanning shared rules, transport, or lifecycle. Documentation-only edits need path/command checks rather than a server restart.

- `tests/engine/game-harness.js`: `createTestGame`, `act`, `actChain`, `viewFor`, `isOver`, `playUntilEnd`. `act` returns `{ game, events }`; `isOver` returns the end result or `null`.
- Game tests live next to the game in `games/<id>/`; other tests are under `tests/`.
- Frontend tests exercise browser code with lightweight test setups. Inspect the affected test's environment; do not assume every frontend test uses JSDOM.
- For UI changes, report whether browser/phone/TV behavior was actually checked. A passing unit test does not establish visual correctness.
- `/health` reports status, version, commit, build time, uptime, room count, and player count. `/api/version` returns the same build info for the front-page footer; see `src/version.js`.

## Runtime data and integrations

Preserve `.env`, `data/`, local music, generated APKs, and Android signing keys. `data/` holds runtime caches and is mounted into the container. Inspect fetcher code/tests before changing cache formats or fallback behavior. Quiz plays from easy-only buckets (`data/questions/{category}_easy.json`, filled at startup) and uses the mixed `{category}.json` buckets when they run out. `src/fetcher/question-harvest.js` then fills those buckets with everything Open Trivia DB has for the six topics (slowly in the background, topped up weekly, progress in `data/question-harvest.json`; buckets only grow). `src/fetcher/question-history.js` keeps one queue for all rooms (`data/question-history.json`): a shown question goes to the back and comes again only when the rest of its topic has had a turn; questions a stopped game never showed keep their place. The reveal picture must fit the question (`articleFitsQuestion` in `cached-question-images.js`), otherwise there is none; it gets a caption when it shows something other than the answer. The quiz engine lives twice, in `src/games/quiz-engine.js` and `games/_sdk/index.js`: change both. It deals a random answer order per game, and `roundResults` at the reveal explains each right answer's points (500 plus up to 500 for speed).

Pot rooms (`src/pot/`, admin page `/admin/pots`): an admin creates a Quiz or Music Quiz room with a stake; players register a Swish number from their phone and pay in with Swish; the admin ticks off payments and pays out 50/30/15 % (bank share 0–5 %, default 5). Money never passes through the server. Swish numbers live in `data/pot/pot.db`, encrypted with AES-256-GCM (key from `POT_SECRET`, or `data/pot/secret.key` made on first use), looked up by a hash of a random key stored on the phone. Never put a full number in `getState()`, a broadcast or a log: phones see `•• 45` for their own number only, and only `/admin/api/pots` shows full numbers. `POT_SWISH_NUMBER` pre-fills the pay-in number on the admin page. A phone in a pot room sees only the pay step until it has paid; the game starts when every paid player (at least 4) has tapped Ready, and the rest watch (`isPotSpectator` refuses their moves). With a Swish Handel certificate (`SWISH_CERT_PATH`, `SWISH_CERT_PASSPHRASE`, `SWISH_PAYEE`, `PUBLIC_URL`, optional `SWISH_CA_PATH`, `SWISH_ENV=mss` for the simulator) `src/pot/swish.js` creates real payment requests: the phone switches to Swish and back to `/player/CODE?pot=<id>`, and `/api/swish/callback` plus a status lookup over mutual TLS let the player in. Without it the link only pre-fills the payment and the admin confirms it. Anyone can also open a pot room from the landing page (`POST /api/pots`, `src/transport/pot-routes.js`, rate-limited, at most 30 open): the stakes go to the host's own Swish number, and the host gets a key, once, that runs the room from `/pot/CODE` (`public/pot-host.html`, the same `pots.js` in host mode; the key travels in the link's #fragment and is kept in the host's localStorage; the server keeps only its hash). In those rooms the bank share is the site's: `POT_HOST_BANK_PCT` (default 5) of each pot, which the host pays to `POT_SWISH_NUMBER` after the game and marks paid before a new round; without `POT_SWISH_NUMBER` there is no bank share. Host rooms never use Swish Handel.

The quiz and Music Quiz host speaks with ElevenLabs (`src/fetcher/elevenlabs-tts.js`, model `eleven_v4`) when `ELEVENLABS_API_KEY` is set; `ELEVENLABS_VOICE_ID` picks the voice. It costs credits per character and `/api/tts` is public, so it only speaks lines that `warmQuizNarration` prepared, and it rests for 30 minutes when the credits run out or the key is refused. Every other text, and every refusal, goes to Gemini TTS (`GEMINI_API_KEY`). When Google refuses for quota (429) or used-up prepaid credit (402), the quiz uses a basic Google voice until it works again; `/admin` shows which voice is in use and can test it. Room creation can send a Discord webhook when `DISCORD_WEBHOOK_URL` is set. Tests and manual room creation should account for that external effect. Discord payloads must include both `content` and `embeds` so push notifications contain text.

## Deployment

Production runs on `10.10.0.21` (reach it with `ssh root@10.10.0.21`, key auth). The development workstation (`10.10.0.87`, this checkout) has no Docker daemon and is not the production host; confirm the executor/target before applying operational commands.

Production is **image-based**: `/opt/small-hours` on the server holds only `docker-compose.yml`, `.env` and `data/` (no source, no `.git`), and the `small-hours` container (host network, port 3001) runs `ghcr.io/small-hours-games/small-hours:${IMAGE_TAG:-latest}`. `.github/workflows/docker.yml` tests and publishes that image on every push to `main` (and `:dev` from `dev`, run by the separate `small-hours-dev` container in `/opt/smallhours-dev`, port 3002). To deploy completed and verified **application changes**:

1. Push to `main` and wait until the "Docker image" workflow for that commit succeeds (`gh run list --branch main`).
2. Check live rooms first; restarting interrupts in-memory rooms: `ssh root@10.10.0.21 'docker exec small-hours wget -qO- http://127.0.0.1:3001/health'`.
3. Pull and restart: `ssh root@10.10.0.21 'cd /opt/small-hours && docker compose pull && docker compose up -d'`.
4. Wait for the container to report `healthy` and confirm `/health` (or `https://smallhours.se/api/version`) shows the new version and commit.

**Automatic updates (since 2026-12-17):** both containers update themselves. On 10.10.0.21, `smallhours-auto-update-prod.timer` and `-dev.timer` run `/usr/local/sbin/smallhours-auto-update` every 5 minutes: it pulls the image and restarts only when the image changed and no rooms are open (`/health`), so **a push to `main` reaches production within minutes once nobody is playing**; a push to `dev` reaches dev the same way. "Update Server" in `/admin` and `smallhours update` (CLI, needs an API key with the `server:update` permission) update at once: they write `data/admin/update-request.json`, which `smallhours-auto-update-{prod,dev}.path` picks up; the host writes `data/admin/update-status.json` back. Both warn when people are playing, because they then close every room and kick everyone at once (`updateNow` in `src/admin/server-update.js`), and new rooms are refused with a 503 until the restart, for 10 minutes at most, or until the host reports a failure: a TV whose room closes asks for a new one at once. The image knows its channel (`BUILD_CHANNEL=dev` in `docker-dev.yml`, else `main`) and `/admin` compares its commit with GitHub's newest successful image build. Logs: `journalctl -u smallhours-auto-update-prod`. Stop with `systemctl disable --now smallhours-auto-update-prod.timer smallhours-auto-update-prod.path`. The manual steps above still work.

**Test environment:** https://dev.smallhours.se is the `small-hours-dev` container on the same server (`/opt/smallhours-dev`, image `:dev`, port 3002, its own data volume `small-hours-dev-data`, except the voice clips: `/app/data/audio` is production's `/opt/small-hours/data/audio`, so each ElevenLabs line is paid for once, and deleting a clip on dev deletes it for production; settings go in `.env.dev`). Use it to try changes on real phones and the TV app (it has HTTPS, so motion sensors work) and to toggle hidden or dev games in `/admin` without touching production data. CI publishes `:dev` on every push to `dev`, and the container updates itself within minutes when no rooms are open (see Automatic updates); to update now: `/admin` "Update Server", `smallhours update --server-login dev.smallhours.se`, or `ssh root@10.10.0.21 'cd /opt/smallhours-dev && docker compose pull && docker compose up -d'`, then check `https://dev.smallhours.se/api/version`. Prefer it over a local test server.

The server's disk is shared with every other service on it: if a pull fails with "no space left on device", report it and ask before pruning Docker images or caches.

`docker compose build` only applies to a checkout with source (for example a local test build); it does not deploy anything to production. Every image is also tagged `sha-<7-char commit>` (semver tags only exist for pushed `v*` git tags), so roll back by setting `IMAGE_TAG=sha-<earlier commit>` in the server's `.env`, then `docker compose pull && docker compose up -d`; remove it again to return to `latest`. Documentation-only changes need no deploy. `./update.sh [tag]` expects a Git checkout next to the compose file, which the production directory does not have; inspect it before using it there.

Versioning: `package.json` `version` is the release number shown on the front page and in `/health`; the commit comes from `GIT_SHA` (CI) or the checkout's `.git` refs, which `.dockerignore` keeps for local builds. **Every push of commits raises the version** in that same push: `npm version patch --no-git-tag-version` for fixes, docs and chores, `minor` for features (`major` only when asked). Bump once per push, in the last commit before pushing; it updates `package.json` and `package-lock.json`. The version is shown in the TV/host header and on the front page, so each deploy is identifiable. `.github/workflows/version-check.yml` fails a PR whose version is not higher than `main`'s. Tags are optional: `npm version <level>` (commit plus `vX.Y.Z` tag) and `git push --follow-tags` also publish a semver image; CI fails a tag that does not match `package.json`.

Environment-only changes require container recreation rather than an image rebuild. Read `docker-compose.yml` for the actual mounts, image, and health check. Restarting the server interrupts in-memory rooms.

<!-- trail:start -->
## Trail — repo context graph

This repo is indexed in `.trail/cache/`: small linked markdown nodes that explain each
system and carry exact file:line spans, kept in sync with the code through git.

For ANY task here — understanding how something works, finding where code lives,
or scoping a change — get context from the graph before grepping or opening
source files. Re-ask freely (it's cheap) and reuse literal identifiers you
already have (symbol, error string, file name) as the query. New to this repo?
Run `trail map` first — a token-budgeted orientation (dir clusters, hubs,
hotspots), no LLM, no key.

- Run `trail ask "<your question>" --source` → ranked nodes with the relevant
  code spans inlined (each hit's ≤8-line crux by default; `--full` for whole
  definitions when the crux isn't enough). Match the tool to the task shape:
  for understanding or editing, the top node IS the answer — cite its
  `covers:` file:line spans and edit straight from `--source`. For
  exhaustive tasks ("every occurrence / every caller of this pattern"), ranked
  results are top-N, not complete — run `trail grep "<literal>"` instead
  (exhaustive over indexed files, grouped by enclosing symbol), falling back
  to raw `grep -rn` only for unindexed files.
- `trail skeleton <file>` → every definition's signature + span, ~10× cheaper
  than reading the file; use it to skim an API surface.
- `trail callers <symbol>` gives precomputed, exact edges — who calls this.
  Add `--direction out` for what it calls, or `--depth N` to walk
  transitively for the full blast radius. For structural questions, skip
  ranking and use this directly.
- Or browse: `.trail/cache/INDEX.md` lists every node; follow the links.
- Monorepos and folders of multiple repos rank fairly across sub-projects —
  hits carry `[scope/]` labels naming which one they're from. Narrow with
  `trail ask "<task>" --in <scope>/` once you know where you're working.

If a returned span is truncated ("+N more lines"), open the file at that exact
range before finalizing. Only open source files when a node genuinely lacks a
needed detail, and then at the exact file:line the node points to — never
re-read whole files.

After big code changes, refresh the graph with `trail build` (deterministic,
no API key, $0).
<!-- trail:end -->

## Agent tooling (Claude Code, Antigravity and others)

What works for testing and design here, whichever agent you are. Details and measured numbers are in the Trail learning "Which Claude Code plugins, skills and tools work for Small Hours".

- **Trail Hub workspace:** this repo's workspace is `small-hours`. If your `trail-hub` MCP server defaults to another workspace (Antigravity's is set to `incident-hub` on this machine), pass `workspace: "small-hours"` on every `get_context`, `search_learnings`, `check_diff` and `save_learning` call. Save repo learnings with `trail note` and share them with `trail workspace add`; do not also save them through the hub, which creates duplicates.
- **Browser checks:** Claude Code uses the Playwright MCP plugin; Antigravity uses its `browse` plugin, or a Node script with `npx playwright`. Patterns that worked: one browser context per player, `?tv=1` plus 4x CPU throttling to approximate a TV, real `DeviceMotionEvent`/`DeviceOrientationEvent` events for phones, Chrome DevTools Protocol `Performance.getMetrics` and tracing with `disabled-by-default-devtools.timeline.invalidationTracking` for performance work. Keep outputs in `.playwright-mcp/` (gitignored). Performance samples of the lobby show swing by up to 20 points; compare several per variant.
- **Real phones and the TV app:** use https://dev.smallhours.se (HTTPS, so motion sensors work; own data). See Deployment for updating it.
- **Figma:** the lobby design lives in the Figma file "Small Hours – TV Lobby" (both agents have a Figma plugin). Captured pages ignore CSS zoom, so TV-mode captures are cropped.
- **QR checks:** `zbarimg` decodes QR codes from screenshots.
- **Performance skill:** `performance-optimization` (installed for Claude Code, Gemini CLI and Antigravity) fits as a measure, diagnose, fix, verify loop; its pnpm/React commands do not apply. The `web3d-integration-patterns` skill was evaluated and does not fit (React/R3F/GSAP stack, missing resources).
- **Version bump:** commit helpers do not know that every push raises the version; bump `package.json` and `package-lock.json` yourself (`npm version patch|minor --no-git-tag-version`).

## Project Memory & Brand (Trail Hub)

This repository belongs to workspace `small-hours` on `https://trail.aldervall.se`.

- Before exploring or deciding anything non-trivial, call `get_context` with your task (and optional `files`).
- Always follow rules returned with `always_follow: true`.
- Before committing or opening a PR, run `check_diff` with your diff or changed files against the team's learnings and guardrails.
- When you discover an important architectural decision, root cause, or rule worth remembering across machines, offer to save it with `save_learning` (use `scope: "personal"` for machine-specific preferences).
- Before creating marketing copy, docs, or slide decks, call `get_brand` and `make_collateral`. You can save or update decks directly via `save_deck`.
