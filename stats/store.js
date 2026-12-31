// Small Hours - Where the statistics are kept: SQLite (Node's built-in node:sqlite) in data/stats.db.
//
// A record is stored whole (compressed, table bodies) and spread over tables that can be asked:
//   games      one row for each game, with the Swedish day, hour and weekday worked out once
//   seats      who sat where: a person or a robot, score, place
//   facts      every number of a game (seat -1) or of a seat, one row each
//   options    the lobby options
//   questions  one row for each question that exists; asked: each time it was shown; answers: each answer
//   totals     days whose single games are gone (see purge)
// The names of games and facts are in catalog, the count of refused records in counters.

import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { checkRecord } from '../src/stats/record.js';
import { addDays, localTime } from './time.js';

/** One entry for each version of the database. Never change an entry that has been released: add one. */
const MIGRATIONS = [`
  CREATE TABLE games (
    n INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    game TEXT NOT NULL,
    game_version TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    day TEXT NOT NULL,
    hour INTEGER NOT NULL,
    weekday INTEGER NOT NULL,
    ms INTEGER NOT NULL,
    ending TEXT NOT NULL,
    language TEXT NOT NULL,
    pot INTEGER NOT NULL,
    level TEXT,
    people INTEGER NOT NULL,
    robots INTEGER NOT NULL,
    result TEXT,
    versus INTEGER NOT NULL,
    received_at INTEGER NOT NULL
  );
  CREATE INDEX games_day ON games (day);
  CREATE INDEX games_game_day ON games (game, day);
  CREATE INDEX games_started ON games (started_at);
  CREATE TABLE bodies (game_n INTEGER PRIMARY KEY, body BLOB NOT NULL);
  CREATE TABLE seats (
    game_n INTEGER NOT NULL, seat INTEGER NOT NULL,
    robot TEXT, score REAL, place INTEGER, won INTEGER, gone INTEGER NOT NULL,
    PRIMARY KEY (game_n, seat)
  ) WITHOUT ROWID;
  CREATE TABLE facts (
    game_n INTEGER NOT NULL, seat INTEGER NOT NULL, key TEXT NOT NULL,
    num REAL, word TEXT, yes INTEGER,
    PRIMARY KEY (game_n, seat, key)
  ) WITHOUT ROWID;
  CREATE TABLE options (
    game_n INTEGER NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
    PRIMARY KEY (game_n, key)
  ) WITHOUT ROWID;
  CREATE TABLE questions (
    q INTEGER PRIMARY KEY,
    game TEXT NOT NULL, key TEXT NOT NULL,
    text TEXT, topic TEXT, difficulty TEXT, right_answer TEXT,
    search TEXT NOT NULL,
    seen_at INTEGER NOT NULL,
    UNIQUE (game, key)
  );
  CREATE INDEX questions_key ON questions (key);
  CREATE TABLE asked (
    a INTEGER PRIMARY KEY,
    game_n INTEGER NOT NULL, q INTEGER NOT NULL,
    answers INTEGER NOT NULL, wrong INTEGER NOT NULL, missed INTEGER NOT NULL,
    times TEXT  -- the ms of each answer, '4200,2900': medians are far slower from single rows
  );
  CREATE INDEX asked_game ON asked (game_n);
  CREATE INDEX asked_q ON asked (q);
  CREATE TABLE answers (
    a INTEGER NOT NULL, i INTEGER NOT NULL,
    choice TEXT, is_right INTEGER NOT NULL, ms INTEGER NOT NULL,
    PRIMARY KEY (a, i)
  ) WITHOUT ROWID;
  CREATE TABLE totals (
    day TEXT NOT NULL, weekday INTEGER NOT NULL,
    game TEXT NOT NULL, game_version TEXT NOT NULL,
    people INTEGER NOT NULL, level TEXT NOT NULL, ending TEXT NOT NULL,
    games INTEGER NOT NULL, ms INTEGER NOT NULL,
    PRIMARY KEY (day, game, game_version, people, level, ending)
  ) WITHOUT ROWID;
  CREATE TABLE catalog (game TEXT PRIMARY KEY, body TEXT NOT NULL);
  CREATE TABLE counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
`];

let DatabaseSync = null;
function loadSqlite() {
  if (DatabaseSync) return DatabaseSync;
  // node:sqlite prints an ExperimentalWarning on Node 22; hide that one line.
  const emit = process.emitWarning;
  process.emitWarning = (w, ...rest) => (String(w?.message ?? w).includes('SQLite') ? undefined : emit.call(process, w, ...rest));
  try {
    ({ DatabaseSync } = process.getBuiltinModule('node:sqlite'));
  } finally {
    process.emitWarning = emit;
  }
  return DatabaseSync;
}

/** What people did against robots: won, lost, gave-up, or null when that cannot be said (no robot, a draw,
 *  one person won and another lost, an error). It comes from the people's own seats, because a robot can be
 *  a person's partner. */
export function resultOf(r) {
  const people = r.seats.filter(s => s.robot === null);
  if (!people.length || people.length === r.seats.length) return null;
  if (['gave-up', 'stopped', 'left'].includes(r.end)) return 'gave-up';
  if (r.end !== 'finished') return null;
  // Somebody who left is never counted as a winner, whatever the game says.
  const each = new Set(people.map(s => (s.won === null ? null : !s.won ? 'lost' : s.left ? 'gave-up' : 'won')));
  return each.size === 1 ? [...each][0] : null;
}

/** One person against robots, or several who ended as one team: the same place and score. */
function isVersus(r) {
  const people = r.seats.filter(s => s.robot === null);
  if (!people.length || people.length === r.seats.length) return false;
  const [one] = people;
  return people.length === 1 || (one.place !== null && r.end === 'finished'
    && people.every(s => s.place === one.place && s.score === one.score && s.won === one.won));
}

const bit = b => (b === null ? null : Number(b));

export class StatsStore {
  constructor(db, { now = Date.now } = {}) {
    this.db = db;
    this.now = now;
    this.prepared = new Map();
    this.migrate();
  }

  static open(file, options) {
    const Database = loadSqlite();
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new Database(file);
    // The container's disk is read-only outside the data folder, so SQLite sorts in memory.
    db.exec('PRAGMA journal_mode = WAL; PRAGMA temp_store = MEMORY; PRAGMA busy_timeout = 3000;');
    return new StatsStore(db, options);
  }

  close() {
    this.db.close();
  }

  migrate() {
    const { user_version: have } = this.db.prepare('PRAGMA user_version').get();
    if (have > MIGRATIONS.length) throw new Error(`The database has version ${have}, newer than this service knows (${MIGRATIONS.length})`);
    for (let v = have; v < MIGRATIONS.length; v++) {
      this.transaction(() => this.db.exec(`${MIGRATIONS[v]}; PRAGMA user_version = ${v + 1};`));
    }
  }

  transaction(work) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = work();
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      // A full disk can make SQLite roll back by itself; the first error is the one to report.
      try { this.db.exec('ROLLBACK'); } catch { /* already done */ }
      throw err;
    }
  }

  /** Prepared once: only for the fixed statements of this file. */
  sql(text) {
    let s = this.prepared.get(text);
    if (!s) this.prepared.set(text, s = this.db.prepare(text));
    return s;
  }

  /** Stores a batch, all or nothing. Records that break the agreement are refused one by one. */
  add(records) {
    return this.transaction(() => {
      const out = { saved: 0, known: 0, refused: [] };
      for (const r of records) {
        const why = checkRecord(r);
        if (why) out.refused.push({ id: typeof r?.id === 'string' ? r.id.slice(0, 80) : null, why });
        else if (this.insert(r)) out.saved++;
        else out.known++;
      }
      if (out.refused.length) {
        this.sql("INSERT INTO counters VALUES ('refused', ?) ON CONFLICT (name) DO UPDATE SET value = value + excluded.value").run(out.refused.length);
      }
      return out;
    });
  }

  insert(r) {
    const startedAt = Date.parse(r.startedAt);
    const { day, hour, weekday } = localTime(startedAt);
    const people = r.seats.filter(s => s.robot === null).length;
    const done = this.sql(`INSERT INTO games (id, game, game_version, started_at, day, hour, weekday, ms, ending, language, pot, level, people, robots, result, versus, received_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`)
      .run(r.id, r.game, r.gameVersion, startedAt, day, hour, weekday, r.ms, r.end, r.language, bit(r.pot), r.level,
        people, r.seats.length - people, resultOf(r), bit(isVersus(r)), this.now());
    if (!done.changes) return false;
    const n = Number(done.lastInsertRowid);
    this.sql('INSERT INTO bodies VALUES (?, ?)').run(n, deflateRawSync(JSON.stringify(r)));
    this.insertFacts(n, -1, r.facts);
    r.seats.forEach((s, i) => {
      this.sql('INSERT INTO seats VALUES (?, ?, ?, ?, ?, ?, ?)').run(n, i, s.robot, s.score, s.place, bit(s.won), bit(s.left));
      this.insertFacts(n, i, s.facts);
    });
    for (const [key, value] of Object.entries(r.options)) this.sql('INSERT INTO options VALUES (?, ?, ?)').run(n, key, String(value));
    for (const q of r.questions) this.insertQuestion(n, r.game, startedAt, q);
    return true;
  }

  insertFacts(n, seat, facts) {
    for (const [key, v] of Object.entries(facts)) {
      this.sql('INSERT INTO facts VALUES (?, ?, ?, ?, ?, ?)').run(n, seat, key,
        typeof v === 'number' ? v : null, typeof v === 'string' ? v : null, typeof v === 'boolean' ? bit(v) : null);
    }
  }

  insertQuestion(n, game, startedAt, q) {
    const search = [q.text, q.right, q.key].filter(Boolean).join('\n').toLowerCase();
    // The words of the game played last count: a corrected question shows its new text.
    const { q: id } = this.sql(`INSERT INTO questions (game, key, text, topic, difficulty, right_answer, search, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (game, key) DO UPDATE SET
        text = iif(excluded.seen_at >= seen_at, excluded.text, text),
        topic = iif(excluded.seen_at >= seen_at, excluded.topic, topic),
        difficulty = iif(excluded.seen_at >= seen_at, excluded.difficulty, difficulty),
        right_answer = iif(excluded.seen_at >= seen_at, excluded.right_answer, right_answer),
        search = iif(excluded.seen_at >= seen_at, excluded.search, search),
        seen_at = max(excluded.seen_at, seen_at)
      RETURNING q`).get(game, q.key, q.text, q.topic, q.difficulty, q.right, search, startedAt);
    const wrong = q.answers.filter(a => !a.right).length;
    const a = this.sql('INSERT INTO asked (game_n, q, answers, wrong, missed, times) VALUES (?, ?, ?, ?, ?, ?)')
      .run(n, id, q.answers.length, wrong, q.missed, q.answers.map(x => x.ms).join() || null).lastInsertRowid;
    q.answers.forEach((x, i) => this.sql('INSERT INTO answers VALUES (?, ?, ?, ?, ?)').run(a, i, x.choice, bit(x.right), x.ms));
  }

  /** The whole record, or null. */
  record(id) {
    const row = this.sql('SELECT body FROM bodies JOIN games ON n = game_n WHERE id = ?').get(id);
    return row ? JSON.parse(inflateRawSync(row.body).toString('utf8')) : null;
  }

  saveCatalog(games) {
    this.transaction(() => {
      for (const [game, body] of Object.entries(games)) {
        this.sql('INSERT INTO catalog VALUES (?, ?) ON CONFLICT (game) DO UPDATE SET body = excluded.body').run(game, JSON.stringify(body));
      }
    });
  }

  catalogOf(game) {
    const row = this.sql('SELECT body FROM catalog WHERE game = ?').get(game);
    return row ? JSON.parse(row.body) : null;
  }

  count() {
    return this.sql('SELECT count(*) c FROM games').get().c;
  }

  /** The first day that still has single games, or null. */
  firstDay() {
    return this.sql('SELECT min(day) d FROM games').get().d;
  }

  status() {
    const { size } = this.sql('SELECT page_count * page_size size FROM pragma_page_count, pragma_page_size').get();
    const last = this.sql('SELECT max(received_at) t FROM games').get().t;
    return {
      records: this.count(), firstDay: this.firstDay(), lastRecordAt: last === null ? null : new Date(last).toISOString(), bytes: size,
      refused: this.sql("SELECT value FROM counters WHERE name = 'refused'").get()?.value ?? 0,
    };
  }

  /** Days with single games that are older than `keepDays`. */
  oldDays(keepDays) {
    const cutoff = addDays(localTime(this.now()).day, -keepDays);
    return this.db.prepare('SELECT DISTINCT day FROM games WHERE day < ? ORDER BY day').all(cutoff).map(r => r.day);
  }

  /** Adds one day to the totals and removes its single games, in one transaction: if the process dies halfway
   *  the day is still whole, and it can never be counted twice. A game that comes in later is added on top. */
  purgeDay(day) {
    this.transaction(() => {
      this.sql(`INSERT INTO totals
        SELECT day, weekday, game, game_version, people, ifnull(level, ''), ending, count(*), sum(ms) FROM games WHERE day = ?
        GROUP BY game, game_version, people, ifnull(level, ''), ending
        ON CONFLICT DO UPDATE SET games = games + excluded.games, ms = ms + excluded.ms`).run(day);
      this.sql('DELETE FROM answers WHERE a IN (SELECT a FROM asked JOIN games ON n = game_n WHERE day = ?)').run(day);
      for (const table of ['asked', 'facts', 'options', 'seats', 'bodies']) {
        this.sql(`DELETE FROM ${table} WHERE game_n IN (SELECT n FROM games WHERE day = ?)`).run(day);
      }
      this.sql('DELETE FROM games WHERE day = ?').run(day);
      this.sql('DELETE FROM questions WHERE NOT EXISTS (SELECT 1 FROM asked WHERE asked.q = questions.q)').run();
    });
  }
}
