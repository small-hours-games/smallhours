# Statistics: the agreement

Three parts work together. Change this file first when they need something new.

1. **The game server** (`src/stats/`) follows each game in memory and makes **one record when it ends**. It sends records to the stats service, and keeps a limited queue while the service is away. A failure here may never disturb a game.
2. **The stats service** (`stats/`, image `smallhours-stats`) checks and stores records in SQLite and answers questions about them. Dev and production have one each. It is never open to the internet.
3. **The admin pages**: the shell is `public/admin.html` and `public/js/admin/`. The Statistics pages are `stats/public/`, served by the stats service through the game server, so they can be changed without a restart of the games.

Never kept: names, avatars, chat, room codes, IP addresses, devices, Swish numbers, stakes and payouts. A seat is only a seat in one game: nothing links a person's games.

## A record
`src/stats/record.js` is the exact list, and `checkRecord` refuses everything else.

| Field | Meaning |
| --- | --- |
| `v`, `id` | `1`, and a random UUID. The same id twice is stored once |
| `game`, `gameVersion`, `serverVersion` | the game's `id`, its version in `game.json`, the server's version |
| `startedAt`, `ms` | when it started (UTC) and how long it lasted |
| `end` | `finished`, `gave-up`, `stopped` (TV remote), `left` (room closed), `error`, `restart` |
| `language`, `pot` | the room's language; played for money or not (never an amount) |
| `level` | the computer's level `easy`, `normal`, `hard`, only when a robot plays and the game has levels; else `null` |
| `options` | the lobby options, numbers, yes/no and short fixed words only |
| `facts` | the game's own numbers about the whole game |
| `seats[]` | `robot` (its name, or `null` for a person), `score`, `place`, `won` (`null`: nobody won or lost), `left` (gave up, or was gone when the game ended early), `facts` |
| `questions[]` | `key`, `text`, `topic`, `difficulty`, `right`, `answers[]` (`choice`, `right`, `ms`), `missed` (people who did not answer) |

For a pot game the answers and numbers are kept as for any other. Questions from a custom quiz keep `key` only: their texts are somebody's own. So are the names of custom games: they are all counted as `own-quiz` or `own-card-game`.

## What a game adds
Optional, in its manifest. It never sees names, and what it returns is checked. An older server ignores it.

```js
stats: {
  facts: {
    rounds: { label: 'Rounds', kind: 'number', of: 'game' },
    burns: { label: 'Piles burned', kind: 'number', of: 'seat', help: 'Tens and four of a kind.' },
    ended: { label: 'Ended by', kind: 'choice', of: 'game' },
  },
  // Optional. Called after every action and timer step. Returns the memo for the next call; must be fast
  // (well under a millisecond) and must not change the states. `at` is the time in ms.
  follow(memo, { before, after, action, events, at }) { return memo; },
  // Called once at the end, also when the game was stopped halfway. memo is undefined if follow never ran.
  // seats is { [playerId]: { ...facts } }. Leave out what you do not know; never guess.
  collect(state, memo, { end, result }) { return { facts: {}, seats: {}, level: null, questions: [] }; },
}
```

`kind`: `number` (average, spread), `choice` (how often each), `yesno` (how often yes). `unit`: `ms`, `%`, `points`. Labels are English, short, and understood by somebody who has not read the code. A choice must be a short fixed word, never something a player typed.

## The service
Plain JSON over HTTP. Everything except `GET /health` and `GET /ui/*` needs `Authorization: Bearer <STATS_TOKEN>`.

| Address | Does |
| --- | --- |
| `POST /v1/records` `{ records: [...] }` | stores up to 100. Answers `{ saved, known, refused: [{ id, why }] }`, status 200 also when some are refused |
| `PUT /v1/catalog` `{ games: { [id]: { label, category, color, facts } } }` | what the games are called; games missing from the list are kept |
| `GET /v1/catalog` | the same list, plus `versions` and `options` seen for each game |
| `GET /v1/summary` | `{ games, ms, people, abandoned, days: [{ day, games }], hours: [24 numbers], weekdays: [7 numbers, Monday first], week: [7 lists of 24 hours], ends: { end: n }, languages: { sv: n }, byGame: [{ game, games, ms, people, abandoned }], before: { games, abandoned } }`. `ms` and `people` are totals; `before` is the same length of time just before |
| `GET /v1/games` | `{ total, rows: [...] }`: `id, game, gameVersion, startedAt, ms, end, people, robots, level, pot, result` (`won`, `lost`, `gave-up`, `null`: people against robots). `sort`: `startedAt`, `ms`, `people` |
| `GET /v1/games/:id` | the whole record |
| `GET /v1/questions` | `{ total, rows }`: `key, game, text, topic, difficulty, shown, answers, wrong, missed, medianMs, topWrong, topWrongCount, lastShown`. Extra filters `topic`, `q` (search), `min` (answers), `nobody=1`. `sort`: `wrongShare`, `medianMs`, `answers`, `shown`, `lastShown` |
| `GET /v1/questions/:key` | one question: the row, plus `choices: [{ choice, right, count, medianMs }]` and `days` |
| `GET /v1/computer` | `{ levels: [{ game, level, games, won, lost, gaveUp }], robots: [{ game, robot, games, won, lost, gaveUp }] }`. One person (or team) against robots only. `robots`: a game with three robots counts for each |
| `GET /v1/facts?game=` | `{ games, facts: [{ key, label, kind, unit, of, help, count, average, median, p10, p90, yes, choices: [{ value, count }] }], options: [{ key, values: [{ value, games, abandoned, ms }] }] }`. Numbers `of: 'seat'` are those of people; a robot's are only in its single game. `by=gameVersion`, `level`, `people` or `option:<key>` adds `groups: [{ value, games, facts }]` |
| `GET /v1/status` | `{ version, records, firstDay, lastRecordAt, bytes, refused, keepDays }` |
| `GET /ui/*` | the Statistics pages, no data in them |

**Filters**, the same everywhere: `from`, `to` (days, `2026-12-31`, both included), `game`, `gameVersion`, `people` (`1`, `2`, `3+`), `level`, `robot`, `end` (or `abandoned` for all but `finished`), `result`, `pot` (`0`, `1`), `language`, `day`, `hour`, `option.<key>=<value>`. An unknown filter or a bad value is a 400 with `{ error }`: never silently ignored. Days and hours are Swedish time. Lists take `sort`, `dir` (`asc`, `desc`), `limit` (at most 200), `offset`; `format=csv` gives the whole table (at most 50,000 rows), with cells that begin with `=`, `+`, `-` or `@` made harmless.

**Abandoned** is every ending but `finished`. A finished game with a robot where the person lost is `lost`; one that a person ended is `gave-up`, so that giving up never looks like winning.

**Kept for** 730 days (`KEEP_DAYS`). Before single games are removed, each day's totals (per game, version, people, level, ending) are added to a table that is kept for ever, and summaries use both. Pages say so when a filter reaches back further than the single games.

## Through the game server
`GET /admin/api/stats/<path>` needs an admin login and goes to `/v1/<path>`; `/admin/stats-ui/<file>` goes to `/ui/<file>`. `GET /api/v1/stats/<path>` gives programs the same as `/v1/<path>`, with an API key that has the permission `stats:read` (a box to tick when an admin makes the key, never a default); `smallhours stats` in the terminal uses it. Only GET, a 10 s limit, and 502 with `{ error }` when the service is away. Settings: `STATS_URL` (such as `http://127.0.0.1:3006`) and `STATS_TOKEN`; without `STATS_URL` nothing is recorded and the page says that statistics are off.

## The admin shell
`public/js/admin/shell.js` gives pages `SHAdmin.page({ id, title, order, show(box, params), hide() })`, with addresses `/admin/<id>/<rest>?<query>`; `SHAdmin.go(address)`; `SHAdmin.api(path, options)` (JSON, errors as `Error` with a readable text, login again on 401); `SHAdmin.esc(text)`; `SHAdmin.ask({ title, text, yes })` (a dialog, a promise of true or false); `SHAdmin.toast(text, bad)`. Styles in `public/css/admin.css`. The Statistics pages register `statistics` the same way from `/admin/stats-ui/stats.js` and use `/admin/stats-ui/stats.css`. All text from games, people and the database goes through `esc` or `textContent`.
