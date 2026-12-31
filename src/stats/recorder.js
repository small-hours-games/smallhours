// Small Hours - Makes one record of every game that is played (docs/statistics.md)
//
// The room and the transport call the functions below; all of them are safe to call at any time and never throw.
// A game is followed from gameStarted to the first gameEnded. Whoever knows why a game ends says so before
// the room lets go of it; Room.endGame and RoomManager.removeRoom call as well, so that no way out is missed, and
// then find nothing left to record. Between start and end only the latest state and the game's own memo are kept.

import { randomUUID } from 'node:crypto';
import { AI_PERSONAS } from '../engine/bots/personas.js';
import { BUILD_INFO } from '../version.js';
import { chosenOptions } from './options.js';
import { checkRecord, LEVELS, LIMITS, RECORD_VERSION } from './record.js';

const SLOW_MS = 5;
const PLAYER_ID = /player_\d/;               // ids from Room.addPlayer
const CHOICE = /^[a-z0-9][a-z0-9 .+-]*$/i;   // a fixed word such as "gin" or "Prof. Byte"

let sink = null;
const running = new WeakMap();   // room -> the game that is followed
const closed = new WeakSet();    // rooms that are gone: a quiz that was still being prepared there is not a game
const complained = new WeakMap();   // a game's stats -> the complaints already logged

/** Where finished records go: a function, or null to record nothing. */
export function recordTo(fn) {
  sink = fn;
}

/** A failure in the statistics may never disturb a game. */
const safely = fn => (...args) => {
  try {
    fn(...args);
  } catch (err) {
    console.error('[stats]', err);
  }
};

const isPlain = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const numberOf = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The game in this room started. seatIds: who plays, people and robots. */
export const gameStarted = safely((room, seatIds) => {
  // The developer API can start a game on top of another.
  gameEnded(room, 'stopped');
  if (!sink || closed.has(room)) return;
  const { definition, state } = room.game;
  const robots = new Map((room.bots || []).map(b => [b.playerId, b.username]));
  const rec = {
    definition,
    state,
    seats: seatIds.map(id => ({ id, robot: robots.get(id) ?? null })),
    startedAt: Date.now(),
    language: room.language,
    pot: Boolean(room.pot),
    options: {},
    memo: undefined,
    hookWorks: true,
    quit: new Set(),      // gave up, or taken out of the game by its rules because the phone was gone
    byForfeit: false,     // the last step was somebody leaving
  };
  running.set(room, rec);
  // Last, so that a mistake in a game's options costs the options and not the record.
  rec.options = chosenOptions(definition, room.gameConfig, seatIds.length - robots.size);
});

/** One action or timer step was played; room.game is already the new one. */
export const gameStep = safely((room, before, action, events) => {
  const rec = running.get(room);
  if (!rec) return;
  const after = room.game.state;
  rec.state = after;
  rec.byForfeit = action.type === 'forfeit';
  // A game that ignores it (a pot quiz) lets the player keep their place.
  if (rec.byForfeit && after !== before) rec.quit.add(action.playerId);
  if (rec.definition.stats?.follow) {
    callHook(rec, 'follow', stats => (rec.memo = stats.follow(rec.memo, { before, after, action, events, at: Date.now() })));
  }
});

/** Somebody pressed "give up". The game may go on without them. */
export const playerGaveUp = safely((room, playerId) => {
  running.get(room)?.quit.add(playerId);
});

/** The game is over. The first call counts; `result` is what the game's endIf (or a surrender) says. */
export const gameEnded = safely((room, end, result = null) => {
  const rec = running.get(room);
  if (!rec) return;
  running.delete(room);
  if (!sink) return;
  // Won because the others left: that match was not played to its end.
  const why = end === 'finished' && (result?.surrenderedBy || rec.byForfeit) ? 'gave-up' : end;
  const record = buildRecord(room, rec, why, result);
  const problem = checkRecord(record);
  if (problem) console.error(`[stats] a game of ${rec.definition.id} is not recorded: ${problem}`);
  else sink(record);
});

/** The room is gone, whatever happened in it. */
export const roomClosed = safely(room => {
  gameEnded(room, 'left');
  closed.add(room);
});

// --- The game's own hook ---

function complain(definition, kind, text) {
  const seen = complained.get(definition.stats) || new Set();
  if (seen.has(kind)) return;
  complained.set(definition.stats, seen.add(kind));
  console.warn(`[stats] ${definition.id} ${definition.version || ''}: ${text}`);
}

/** Run follow or collect. After an error the hook is left alone for the rest of this game: its memo may be wrong. */
function callHook(rec, name, call) {
  const { stats } = rec.definition;
  if (!rec.hookWorks) return;
  const start = performance.now();
  try {
    const value = call(stats);
    if (typeof value?.then === 'function') {
      value.then(null, () => {});   // its own failure would be nobody's to catch
      throw new Error('it returns a promise');
    }
  } catch (err) {
    rec.hookWorks = false;
    rec.memo = undefined;
    complain(rec.definition, `${name} fails`, `stats.${name} failed, so its games lack their own numbers: ${err?.stack || err}`);
  }
  const ms = performance.now() - start;
  if (ms > SLOW_MS) complain(rec.definition, `${name} is slow`, `stats.${name} took ${ms.toFixed(1)} ms`);
}

/** Only facts the game has declared, of the declared kind. One bad value does not cost the others. */
function cleanFacts(values, declared, of) {
  const out = {};
  if (!isPlain(values)) return out;
  for (const [key, fact] of Object.entries(declared || {})) {
    const value = Object.hasOwn(values, key) ? values[key] : undefined;
    const fits = fact.kind === 'number' ? numberOf(value) !== null
      : fact.kind === 'yesno' ? typeof value === 'boolean'
        : typeof value === 'string' && value.length <= LIMITS.value && CHOICE.test(value) && !PLAYER_ID.test(value);
    if ((fact.of || 'game') === of && fits) out[key] = value;
  }
  return out;
}

/** The questions that can be kept, each checked on its own. */
function cleanQuestions(list, record, ownTexts) {
  if (!Array.isArray(list)) return [];
  const text = value => (ownTexts ? null : value ?? null);
  return list.slice(0, LIMITS.questions).filter(isPlain).map(q => ({
    key: q.key, text: text(q.text), topic: text(q.topic), difficulty: text(q.difficulty), right: text(q.right),
    answers: (Array.isArray(q.answers) ? q.answers : []).filter(isPlain).slice(0, LIMITS.answers)
      .map(a => ({ choice: text(a.choice), right: a.right, ms: Math.max(0, Math.round(a.ms)) })),
    missed: q.missed ?? 0,
  })).filter(q => !PLAYER_ID.test(JSON.stringify(q)) && checkRecord({ ...record, questions: [q] }) === null);
}

// --- The record ---

/** Somebody's own quiz or card game may be called after a person, so all of them are counted as one game. */
export const publicId = game => (!game.isCustom ? game.id : game.kind === 'quiz' ? 'own-quiz' : 'own-card-game');

function buildRecord(room, rec, end, result) {
  const { definition, state } = rec;
  const seats = allSeats(rec, result);
  const quit = new Set([...rec.quit, ...(room.surrendered || []), ...(Array.isArray(result?.out) ? result.out : []), result?.surrenderedBy]);
  // A phone that sleeps for a moment when a game is played to its end has not left it.
  const gone = id => quit.has(id) || (end === 'finished' ? !room.players.has(id) : !room.players.get(id)?.connected);
  const left = new Set(seats.filter(s => s.robot === null && gone(s.id)).map(s => s.id));
  const pointsDecide = definition.category === 'quiz' || definition.kind === 'quiz';
  const standing = result ? standings(seats, quit, result, pointsDecide) : gaveUpAlone(seats, quit, left, end);
  const hasRobot = seats.some(s => s.robot !== null) || Boolean(definition.robots);

  let own = {};
  if (definition.stats?.collect) {
    callHook(rec, 'collect', stats => (own = stats.collect(state, rec.memo, { end, result })));
    if (!isPlain(own)) own = {};
  }
  const declared = definition.stats?.facts;

  const record = {
    v: RECORD_VERSION,
    id: randomUUID(),
    game: publicId(definition),
    gameVersion: definition.version || '0.0.0',   // games made over the API have none
    serverVersion: BUILD_INFO.version,
    startedAt: new Date(rec.startedAt).toISOString(),
    ms: Math.min(LIMITS.ms, Math.max(0, Date.now() - rec.startedAt)),
    end,
    language: rec.language,
    pot: rec.pot,
    level: hasRobot ? [own.level, state?.level].find(level => LEVELS.includes(level)) ?? null : null,
    options: rec.options,
    facts: cleanFacts(own.facts, declared, 'game'),
    seats: seats.map(({ id, robot }) => ({
      robot,
      score: numberOf(result?.scores?.[id]) ?? numberOf(state?.scores?.[id]),
      place: standing.get(id)?.place ?? null,
      won: standing.get(id)?.won ?? null,
      left: left.has(id),
      facts: cleanFacts(isPlain(own.seats) ? own.seats[id] : null, declared, 'seat'),
    })),
    questions: [],
  };
  // A quiz made over the API holds somebody's own texts.
  record.questions = cleanQuestions(own.questions, record, Boolean(definition.isCustom));
  return record;
}

/** Those who started, and those who joined during a quiz and got a score. Never somebody who only watched. */
function allSeats(rec, result) {
  const { state } = rec;
  const seated = new Set(rec.seats.map(s => s.id));
  const late = Object.keys({ ...state?.scores, ...result?.scores }).filter(id => !seated.has(id) && id.startsWith('player_'));
  const people = [...rec.seats.filter(s => s.robot === null), ...late.map(id => ({ id, robot: null }))];
  let robots = rec.seats.filter(s => s.robot !== null);
  // Tennis and Ping Pong draw their opponent themselves and keep its name in state.rival.
  if (robots.length === 1 && AI_PERSONAS.some(p => p.name === state?.rival)) robots = [{ ...robots[0], robot: state.rival }];
  return [...people.slice(0, LIMITS.seats - robots.length), ...robots];
}

/** Places and winners of a game with a result, in the order of session/scoring.js. Map of id -> { place, won }. */
function standings(seats, quit, result, pointsDecide) {
  const scores = isPlain(result.scores) && Object.keys(result.scores).length ? result.scores : null;
  // A quiz names the first of those with equal points as its winner; here they share the place.
  const winner = scores && pointsDecide ? null : result.winner;
  const list = seats.map(({ id }) => {
    const last = quit.has(id);
    const score = scores ? Number(scores[id]) || 0 : Number(id === winner);
    return { id, score: last ? -Infinity : score, winner: !last && id === winner, last: last || id === result.loser };
  });
  const named = list.some(s => s.winner);
  if (!scores && !named) return new Map();
  const ahead = (a, b) => (a.last !== b.last ? b.last : a.score !== b.score ? a.score > b.score : a.winner && !b.winner);
  const allEqual = list.every(s => s.score === list[0].score);
  return new Map(list.map(s => {
    const place = 1 + list.filter(other => ahead(other, s)).length;
    // Hearts names no winner: both partners have the best score.
    const won = list.length < 2 || (!named && allEqual) ? null : named ? s.winner : place === 1;
    return [s.id, { place, won }];
  }));
}

/** Stopped halfway: nobody has a place. A surrender loses to whoever was still playing; the only one left has won. */
function gaveUpAlone(seats, quit, left, end) {
  const others = seats.filter(s => !left.has(s.id));
  if (end !== 'gave-up' || !others.length) return new Map();
  return new Map(seats.map(({ id }) => [id, { place: null, won: quit.has(id) ? false : others.length === 1 && others[0].id === id ? true : null }]));
}
