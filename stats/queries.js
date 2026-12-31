// Small Hours - The answers of the stats service. Every function takes the store and a filter from readQuery.
//
// Only values are put into SQL as arguments; the few names (sort columns, groups) come from fixed lists here.
// Days older than KEEP_DAYS are only known as totals. summary() adds them; everything else is about single
// games. `partial: true` in a reply means: there were more games in this period, before `firstDay`.

import { ENDINGS, LEVELS } from '../src/stats/record.js';
import { whereOf } from './filters.js';
import { addDays, daysBetween, localTime, weekdayOf } from './time.js';

export const CSV_ROWS = 50_000;
export const GAME_SORTS = ['startedAt', 'ms', 'people'];
export const QUESTION_SORTS = ['wrongShare', 'medianMs', 'answers', 'shown', 'lastShown'];
const MAX_EMPTY_DAYS = 3700;

const iso = ms => new Date(ms).toISOString();
const byText = new Intl.Collator('en', { numeric: true }).compare;

/** The value below which a share p of the sorted list lies, between two values when it falls there. */
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const at = (sorted.length - 1) * p, low = Math.floor(at), high = Math.ceil(at);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}
const sortNumbers = list => Float64Array.from(list).sort();
export const median = list => percentile(sortNumbers(list), 0.5);

/** Did the filter also mean games of which only totals are left? */
function reach(store, f) {
  const { where, args } = whereOf(f.parts.filter(p => !p.single));
  return { partial: !!store.db.prepare(`SELECT 1 FROM totals g WHERE ${where} LIMIT 1`).get(...args), firstDay: store.firstDay() };
}

/** Games counted per day, game and ending, from the single games and, when they can answer, the totals. */
function tally(store, parts) {
  const { where, args } = whereOf(parts);
  const rows = store.db.prepare(`SELECT day, game, ending, count(*) games, sum(ms) ms, sum(people) people
    FROM games g WHERE ${where} GROUP BY day, game, ending`).all(...args);
  if (parts.some(p => p.single)) return rows;
  return rows.concat(store.db.prepare(`SELECT day, game, ending, sum(games) games, sum(ms) ms, sum(people * games) people
    FROM totals g WHERE ${where} GROUP BY day, game, ending`).all(...args));
}

export function summary(store, f) {
  const out = {
    games: 0, ms: 0, people: 0, abandoned: 0, days: [], hours: Array(24).fill(0), weekdays: Array(7).fill(0), week: Array.from({ length: 7 }, () => Array(24).fill(0)),
    ends: Object.fromEntries(ENDINGS.map(e => [e, 0])), languages: {}, byGame: [], before: { games: 0, abandoned: 0 },
  };
  const games = new Map(), days = new Map();
  for (const r of tally(store, f.parts)) {
    const abandoned = r.ending === 'finished' ? 0 : r.games;
    if (!games.has(r.game)) games.set(r.game, { game: r.game, games: 0, ms: 0, people: 0, abandoned: 0 });
    for (const sum of [out, games.get(r.game)]) {
      sum.games += r.games;
      sum.ms += r.ms;
      sum.people += r.people;
      sum.abandoned += abandoned;
    }
    out.ends[r.ending] += r.games;
    out.weekdays[weekdayOf(r.day) - 1] += r.games;
    days.set(r.day, (days.get(r.day) || 0) + r.games);
  }
  out.byGame = [...games.values()].sort((a, b) => b.games - a.games || byText(a.game, b.game));
  out.days = everyDay(days, f, localTime(store.now()).day);

  const ask = column => store.db.prepare(`SELECT ${column} value, count(*) games FROM games g WHERE ${f.where} GROUP BY ${column} ORDER BY games DESC, value`).all(...f.args);
  for (const r of store.db.prepare(`SELECT weekday, hour, count(*) games FROM games g WHERE ${f.where} GROUP BY weekday, hour`).all(...f.args)) {
    out.hours[r.hour] += r.games;
    out.week[r.weekday - 1][r.hour] = r.games;
  }
  for (const r of ask('language')) out.languages[r.value] = r.games;

  const before = partsBefore(f, localTime(store.now()).day);
  for (const r of before ? tally(store, before) : []) {
    out.before.games += r.games;
    if (r.ending !== 'finished') out.before.abandoned += r.games;
  }
  const { partial: older, firstDay } = reach(store, f);
  // The totals do not know hours and languages, so those two leave the older games out.
  return { ...out, partial: older && f.single, firstDay, singleOnly: older && !f.single ? ['hours', 'week', 'languages'] : [] };
}

/** Days without a game are in the list too, so that a chart has no holes. */
function everyDay(days, f, today) {
  const known = [...days.keys()].sort();
  const one = typeof f.day === 'string' ? f.day : null;
  const wanted = f.to ?? one ?? today;
  const last = [wanted < today ? wanted : today, known.at(-1) ?? ''].sort().at(-1);
  let first = f.from ?? one ?? known[0];
  if (!first || first > last) return [];
  if (daysBetween(first, last) > MAX_EMPTY_DAYS) first = known[0] ?? last;
  const list = [];
  for (let day = first; day <= last; day = addDays(day, 1)) list.push({ day, games: days.get(day) || 0 });
  return list;
}

/** The same filter for the same number of days just before, or null without a first day. */
function partsBefore(f, today) {
  const one = typeof f.day === 'string' ? f.day : null;
  const from = one ?? f.from, to = one ?? f.to ?? today;
  if (!from || from > to) return null;
  const rest = f.parts.filter(p => !['from', 'to'].includes(p.name) && !(one && p.name === 'day'));
  return [...rest, { sql: 'g.day BETWEEN ? AND ?', args: [addDays(from, -daysBetween(from, to) - 1), addDays(from, -1)] }];
}

export const GAME_COLUMNS = ['id', 'game', 'gameVersion', 'startedAt', 'ms', 'end', 'people', 'robots', 'level', 'pot', 'result'];

export function games(store, f) {
  const column = { startedAt: 'started_at', ms: 'ms', people: 'people' }[f.sort];
  const dir = f.dir === 'asc' ? 'ASC' : 'DESC';
  const rows = store.db.prepare(`SELECT id, game, game_version gameVersion, started_at startedAt, ms, ending "end", people, robots, level, pot, result
    FROM games g WHERE ${f.where} ORDER BY ${column} ${dir}, started_at DESC, n DESC LIMIT ? OFFSET ?`)
    .all(...f.args, f.csv ? CSV_ROWS : f.limit, f.csv ? 0 : f.offset);
  const { total } = store.db.prepare(`SELECT count(*) total FROM games g WHERE ${f.where}`).get(...f.args);
  return { total, rows: rows.map(r => ({ ...r, startedAt: iso(r.startedAt), pot: !!r.pot })), ...reach(store, f) };
}

export const QUESTION_COLUMNS = ['key', 'game', 'text', 'topic', 'difficulty', 'shown', 'answers', 'wrong', 'missed', 'medianMs', 'topWrong', 'topWrongCount', 'lastShown'];

const questionRow = r => ({
  key: r.key, game: r.game, text: r.text, topic: r.topic, difficulty: r.difficulty, shown: r.shown, answers: r.answers, wrong: r.wrong,
  missed: r.missed, medianMs: null, topWrong: null, topWrongCount: 0, lastShown: r.last === null ? null : iso(r.last),
});

export function questions(store, f) {
  const extra = [], args = [];
  if (f.topic !== undefined) { extra.push('topic = ?'); args.push(f.topic); }
  if (f.q !== undefined) { extra.push('instr(search, ?) > 0'); args.push(f.q.toLowerCase()); }
  if (f.min !== undefined) { extra.push('answers >= ?'); args.push(f.min); }
  if (f.nobody) extra.push('answers > 0 AND wrong = answers');
  const found = store.db.prepare(`
    WITH s AS (SELECT q, count(*) shown, sum(answers) answers, sum(wrong) wrong, sum(missed) missed, max(g.started_at) last
      FROM asked JOIN games g ON g.n = game_n WHERE ${f.where} GROUP BY q)
    SELECT questions.q, key, game, text, topic, difficulty, shown, answers, wrong, missed, last
    FROM s JOIN questions USING (q) WHERE ${extra.join(' AND ') || '1'}`).all(...f.args, ...args);

  const medians = f.sort === 'medianMs' ? mediansOf(store, f) : null;
  const value = {
    wrongShare: r => (r.answers ? r.wrong / r.answers : null), medianMs: r => medians.get(r.q) ?? null,
    answers: r => r.answers, shown: r => r.shown, lastShown: r => r.last,
  }[f.sort];
  const sign = f.dir === 'asc' ? 1 : -1;
  const sorted = found.map(r => ({ r, v: value(r) })).sort((a, b) =>
    (a.v === null) - (b.v === null)               // without a value: last, in both directions
    || sign * ((a.v ?? 0) - (b.v ?? 0))
    || b.r.answers - a.r.answers || byText(a.r.key, b.r.key) || byText(a.r.game, b.r.game)).map(x => x.r);
  const page = f.csv ? sorted.slice(0, CSV_ROWS) : sorted.slice(f.offset, f.offset + f.limit);
  const ids = f.csv ? null : page.map(r => r.q);
  const middle = medians ?? mediansOf(store, f, ids), top = topWrongOf(store, f, ids);
  const rows = page.map(r => ({ ...questionRow(r), medianMs: middle.get(r.q) ?? null, topWrong: top.get(r.q)?.choice ?? null, topWrongCount: top.get(r.q)?.count ?? 0 }));
  return { total: found.length, rows, ...reach(store, f) };
}

/** The part of a WHERE for these questions (at most a page), or for all. */
const only = ids => (ids ? `q IN (${ids.map(() => '?').join()})` : '1');

function mediansOf(store, f, ids = null) {
  const rows = store.db.prepare(`SELECT q, group_concat(times) times FROM games g JOIN asked ON game_n = g.n WHERE ${only(ids)} AND ${f.where} GROUP BY q`).all(...ids ?? [], ...f.args);
  return new Map(rows.map(r => [r.q, r.times === null ? null : median(r.times.split(',').map(Number))]));
}

/** Map of question to the wrong answer that was picked most. */
function topWrongOf(store, f, ids) {
  const top = new Map();
  for (const r of store.db.prepare(`SELECT q, choice, count(*) count FROM games g JOIN asked ON game_n = g.n JOIN answers USING (a)
    WHERE ${only(ids)} AND ${f.where} AND is_right = 0 AND choice IS NOT NULL GROUP BY q, choice`).all(...ids ?? [], ...f.args)) {
    const best = top.get(r.q);
    if (!best || r.count > best.count || (r.count === best.count && byText(r.choice, best.choice) < 0)) top.set(r.q, r);
  }
  return top;
}

function choicesOf(answers) {
  const found = new Map();
  for (const a of answers) {
    const id = JSON.stringify([a.choice, a.is_right]);
    if (!found.has(id)) found.set(id, { choice: a.choice, right: !!a.is_right, count: 0, times: [] });
    const c = found.get(id);
    c.count++;
    c.times.push(a.ms);
  }
  const choices = [...found.values()].map(({ times, ...c }) => ({ ...c, medianMs: median(times) }))
    .sort((a, b) => b.count - a.count || byText(a.choice ?? '', b.choice ?? ''));
  const top = choices.find(c => !c.right && c.choice !== null);
  return { choices, about: { medianMs: median(answers.map(a => a.ms)), topWrong: top?.choice ?? null, topWrongCount: top?.count ?? 0 } };
}

/** One question. Two games can use the same key; without a game in the filter it is the one played last. */
export function question(store, key, f) {
  const row = store.db.prepare(`SELECT * FROM questions WHERE key = ? ${f.game ? 'AND game = ?' : ''} ORDER BY seen_at DESC, q DESC LIMIT 1`).get(...[key, f.game].filter(Boolean));
  if (!row) return null;
  const days = store.db.prepare(`SELECT day, count(*) shown, sum(answers) answers, sum(wrong) wrong, sum(missed) missed, max(g.started_at) last
    FROM asked JOIN games g ON g.n = game_n WHERE q = ? AND ${f.where} GROUP BY day ORDER BY day`).all(row.q, ...f.args);
  const sum = { shown: 0, answers: 0, wrong: 0, missed: 0, last: null };
  for (const d of days) {
    for (const k of ['shown', 'answers', 'wrong', 'missed']) sum[k] += d[k];
    sum.last = Math.max(sum.last, d.last);
  }
  const { choices, about } = choicesOf(store.db.prepare(`SELECT choice, is_right, answers.ms FROM asked JOIN games g ON g.n = game_n JOIN answers USING (a)
    WHERE q = ? AND ${f.where}`).all(row.q, ...f.args));
  return {
    ...questionRow({ ...row, ...sum }), right: row.right_answer, ...about, choices,
    days: days.map(d => ({ day: d.day, shown: d.shown, answers: d.answers, wrong: d.wrong })), ...reach(store, f),
  };
}

/** People against robots. A game that broke or was cut off by a restart says nothing about the computer. */
export function computer(store, f) {
  const counts = "count(*) games, sum(result IS 'won') won, sum(result IS 'lost') lost, sum(result IS 'gave-up') gaveUp";
  const where = `versus = 1 AND ending NOT IN ('error', 'restart') AND ${f.where}`;
  const levels = store.db.prepare(`SELECT game, level, ${counts} FROM games g WHERE ${where} GROUP BY game, level`).all(...f.args);
  const robots = store.db.prepare(`SELECT game, r.robot, ${counts} FROM games g
    JOIN (SELECT DISTINCT game_n, robot FROM seats WHERE robot IS NOT NULL) r ON r.game_n = g.n
    WHERE ${where} GROUP BY game, r.robot`).all(...f.args);
  levels.sort((a, b) => byText(a.game, b.game) || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  robots.sort((a, b) => byText(a.game, b.game) || b.games - a.games || byText(a.robot, b.robot));
  return { levels, robots, ...reach(store, f) };
}

/** What `by=` can be: how a group is read from a row of games. An option has its key as an argument. */
const GROUPS = {
  gameVersion: 'g.game_version', level: 'g.level', people: "CASE WHEN g.people >= 3 THEN '3+' ELSE CAST(g.people AS TEXT) END",
};
export function readBy(v) {
  if (Object.hasOwn(GROUPS, v)) return { sql: GROUPS[v], args: [], level: v === 'level', newest: v === 'gameVersion' };
  const key = /^option:([a-z][a-zA-Z0-9]{0,39})$/.exec(v)?.[1];
  return key ? { sql: '(SELECT o.value FROM options o WHERE o.game_n = g.n AND o.key = ?)', args: [key] } : undefined;
}

export function facts(store, f) {
  const { by } = f;
  // People only: with robots in it, a number in a solo game would mostly tell how robots play.
  // One row for each game with its numbers as one JSON text: half the time of a row for each number.
  const rows = store.db.prepare(`SELECT ${by ? by.sql : 'NULL'} value, (SELECT json_group_array(json_array(seat >= 0, key, num, word, yes)) FROM facts LEFT JOIN seats USING (game_n, seat) WHERE game_n = g.n AND robot IS NULL) facts
    FROM games g WHERE ${f.where}`).all(...by?.args ?? [], ...f.args);
  const all = { games: 0, values: new Map() }, groups = new Map();
  for (const r of rows) {
    if (by && !groups.has(r.value)) groups.set(r.value, { games: 0, values: new Map() });
    const to = by ? [all, groups.get(r.value)] : [all];
    for (const t of to) t.games++;
    for (const [seat, key, num, word, yes] of JSON.parse(r.facts)) {
      const id = `${seat ? 'seat' : 'game'} ${key}`, value = num ?? word ?? Boolean(yes);
      for (const { values } of to) {
        if (values.has(id)) values.get(id).push(value); else values.set(id, [value]);
      }
    }
  }
  const options = new Map();
  for (const { key, ...value } of store.db.prepare(`SELECT o.key, o.value, count(*) games, sum(g.ending <> 'finished') abandoned, sum(g.ms) ms
    FROM games g JOIN options o ON o.game_n = g.n WHERE ${f.where} GROUP BY o.key, o.value`).all(...f.args)) {
    if (!options.has(key)) options.set(key, []);
    options.get(key).push(value);
  }
  const list = factList(store.catalogOf(f.game)?.facts ?? {}, all.values);
  const out = {
    games: all.games,
    facts: list.map(fact => describe(fact, all.values)),
    options: [...options].map(([key, values]) => ({ key, values: values.sort((a, b) => byText(a.value, b.value)) })),
    ...reach(store, f),
  };
  if (by) {
    const order = by.level ? (a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b) : by.newest ? (a, b) => byText(b, a) : byText;
    out.groups = [...groups].sort(([a], [b]) => (a === null) - (b === null) || order(a ?? '', b ?? ''))
      .map(([value, g]) => ({ value, games: g.games, facts: list.map(fact => describe(fact, g.values)) }));
  }
  return out;
}

/** The game's own list first, then numbers that were sent but are not (or no longer) in it. */
function factList(known, values) {
  const list = Object.entries(known).map(([key, k]) => ({ key, label: k.label, kind: k.kind, unit: k.unit ?? '', of: k.of ?? 'game', help: k.help ?? '' }));
  const have = new Set(Object.keys(known));
  for (const [id, [first]] of [...values].sort((a, b) => byText(a[0], b[0]))) {
    const [of, key] = id.split(' ');
    if (have.has(key)) continue;
    have.add(key);
    list.push({ key, label: key, kind: { number: 'number', string: 'choice', boolean: 'yesno' }[typeof first], unit: '', of, help: '' });
  }
  return list;
}

function describe(fact, values) {
  const mine = values.get(`${fact.of} ${fact.key}`) ?? [];
  const out = { ...fact, count: 0, average: null, median: null, p10: null, p90: null, yes: null, choices: [] };
  if (fact.kind === 'number') {
    const sorted = sortNumbers(mine.filter(v => typeof v === 'number'));
    out.count = sorted.length;
    if (out.count) out.average = sorted.reduce((a, b) => a + b, 0) / out.count;
    [out.p10, out.median, out.p90] = [0.1, 0.5, 0.9].map(p => percentile(sorted, p));
  } else if (fact.kind === 'yesno') {
    const known = mine.filter(v => typeof v === 'boolean');
    out.count = known.length;
    out.yes = known.filter(Boolean).length;
  } else {
    const counts = new Map();
    for (const v of mine) {
      const value = typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v);
      counts.set(value, (counts.get(value) || 0) + 1);
    }
    out.count = mine.length;
    out.choices = [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || byText(a.value, b.value));
  }
  return out;
}

// The tables of the replies that are not one list, for format=csv
export const SUMMARY_COLUMNS = ['game', 'games', 'ms', 'people', 'abandoned'];
export const COMPUTER_COLUMNS = ['game', 'level', 'robot', 'games', 'won', 'lost', 'gaveUp'];
export const FACT_COLUMNS = ['group', 'games', 'key', 'label', 'kind', 'unit', 'of', 'count', 'average', 'median', 'p10', 'p90', 'yes', 'choice', 'choiceCount'];

/** Levels first, then robots. */
export const computerRows = r => [...r.levels, ...r.robots];

/** One row for each fact, or for each word of a choice. The group `all` is everything together; with `by` the
 *  groups follow, `none` for games without that value. */
export function factRows(r) {
  const rows = [];
  for (const { value, games, facts: list } of [{ value: 'all', games: r.games, facts: r.facts }, ...r.groups ?? []]) {
    for (const { choices, ...fact } of list) {
      const words = choices.length ? choices.map(c => ({ choice: c.value, choiceCount: c.count })) : [{}];
      for (const w of words) rows.push({ ...fact, group: value ?? 'none', games, ...w });
    }
  }
  return rows;
}

export function catalog(store) {
  const games = new Map(store.db.prepare('SELECT game, body FROM catalog').all().map(r => [r.game, { ...JSON.parse(r.body), versions: [], options: {} }]));
  // A game can have been played without being in the list, for example one that is no longer installed.
  for (const r of store.db.prepare('SELECT DISTINCT game, game_version v FROM games UNION SELECT DISTINCT game, game_version FROM totals').all()) {
    if (!games.has(r.game)) games.set(r.game, { label: r.game, category: null, color: null, facts: {}, versions: [], options: {} });
    games.get(r.game).versions.push(r.v);
  }
  for (const r of store.db.prepare('SELECT DISTINCT game, key, value FROM options JOIN games ON n = game_n').all()) {
    const { options } = games.get(r.game);
    (Object.hasOwn(options, r.key) ? options[r.key] : options[r.key] = []).push(r.value);
  }
  for (const g of games.values()) {
    g.versions.sort((a, b) => byText(b, a));
    for (const values of Object.values(g.options)) values.sort(byText);
  }
  return { games: Object.fromEntries([...games].sort((a, b) => byText(a[0], b[0]))) };
}
