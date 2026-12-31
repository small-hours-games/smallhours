// Small Hours - The question in an address (?game=tennis&people=1) as a checked filter and as SQL.
// Everything unknown or badly written is an error (400): a filter that is silently ignored gives wrong numbers.

import { ENDINGS, LEVELS } from '../src/stats/record.js';
import { isDay } from './time.js';

export class BadRequest extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const oneOf = (...list) => v => (list.includes(v) ? v : undefined);
const number = (min, max) => v => (/^\d{1,9}$/.test(v) && Number(v) >= min && Number(v) <= max ? Number(v) : undefined);
const text = max => v => (v.length > 0 && v.length <= max ? v : undefined);
const matches = pattern => v => (pattern.test(v) ? v : undefined);
const day = v => (isDay(v) ? v : undefined);

/** name: read (undefined is a bad value), sql (text, or a function of the value) and arg (what `?` is, when it
 *  is not the value itself).
 *  Filters with `single` need the single games: the totals of older days do not know the answer. */
const FILTERS = {
  from: { read: day, sql: 'g.day >= ?' },
  to: { read: day, sql: 'g.day <= ?' },
  // One day ('2026-12-31') or a day of the week, 1 (Monday) to 7 (Sunday)
  day: { read: v => day(v) ?? number(1, 7)(v), sql: v => (typeof v === 'number' ? 'g.weekday = ?' : 'g.day = ?') },
  game: { read: matches(/^[a-z0-9][a-z0-9_-]{0,63}$/i), sql: 'g.game = ?' },
  gameVersion: { read: matches(/^[0-9A-Za-z.+-]{1,40}$/), sql: 'g.game_version = ?' },
  // A + that was not escaped in the address arrives as a space
  people: { read: v => ({ 1: 1, 2: 2, '3+': 3, '3 ': 3 })[v], sql: v => (v === 3 ? 'g.people >= ?' : 'g.people = ?') },
  level: { read: oneOf(...LEVELS), sql: 'g.level = ?' },
  end: { read: oneOf(...ENDINGS, 'abandoned'), sql: v => (v === 'abandoned' ? 'g.ending <> ?' : 'g.ending = ?'), arg: v => (v === 'abandoned' ? 'finished' : v) },
  robot: { single: true, read: text(40), sql: 'EXISTS (SELECT 1 FROM seats s WHERE s.game_n = g.n AND s.robot = ?)' },
  result: { single: true, read: oneOf('won', 'lost', 'gave-up'), sql: 'g.result = ?' },
  pot: { single: true, read: number(0, 1), sql: 'g.pot = ?' },
  language: { single: true, read: matches(/^[a-z]{2}$/), sql: 'g.language = ?' },
  hour: { single: true, read: number(0, 23), sql: 'g.hour = ?' },
};

const LIST = { limit: number(1, 200), offset: number(0, 1e9), dir: oneOf('asc', 'desc') };
/** Every table can be had as a file. */
export const FORMAT = { format: oneOf('json', 'csv') };
export const QUESTION_FILTERS = { topic: text(80), q: text(200), min: number(0, 1e9), nobody: oneOf('1') };

/** Reads the address. `filters: false` allows none, `sorts` makes it a list, `extra` adds names of its own.
 *  Gives { parts, where, args, single, limit, offset, dir, sort, csv, ...the values themselves }. */
export function readQuery(params, { filters = true, sorts = null, extra = {} } = {}) {
  const found = {}, options = {}, parts = [];
  for (const [name, raw] of params) {
    const option = filters && name.startsWith('option.') ? name.slice(7) : null;
    const own = Object.hasOwn(FILTERS, name) && filters ? FILTERS[name].read
      : Object.hasOwn(extra, name) ? extra[name]
      : !sorts ? null
      : name === 'sort' ? oneOf(...sorts) : Object.hasOwn(LIST, name) ? LIST[name] : null;
    if (option !== null) {
      if (!/^[a-z][a-zA-Z0-9]{0,39}$/.test(option)) throw new BadRequest(`Unknown filter: ${name}`);
      if (!text(40)(raw)) throw new BadRequest(`Bad value for ${name}`);
      if (Object.hasOwn(options, option)) throw new BadRequest(`${name} is given twice`);
      options[option] = raw;
      continue;
    }
    if (!own) throw new BadRequest(`Unknown filter: ${name}`);
    if (Object.hasOwn(found, name)) throw new BadRequest(`${name} is given twice`);
    const value = own(raw);
    if (value === undefined) throw new BadRequest(`Bad value for ${name}: ${raw.slice(0, 60)}`);
    found[name] = value;
  }
  if (found.from && found.to && found.from > found.to) throw new BadRequest('from is after to');

  for (const [name, f] of Object.entries(FILTERS)) {
    if (!Object.hasOwn(found, name)) continue;
    const v = found[name];
    parts.push({ name, single: !!f.single, sql: typeof f.sql === 'function' ? f.sql(v) : f.sql, args: [f.arg ? f.arg(v) : v] });
  }
  for (const [key, value] of Object.entries(options)) {
    parts.push({ name: `option.${key}`, single: true, sql: 'EXISTS (SELECT 1 FROM options o WHERE o.game_n = g.n AND o.key = ? AND o.value = ?)', args: [key, value] });
  }
  return {
    ...found, parts, ...whereOf(parts),
    single: parts.some(p => p.single),
    limit: found.limit ?? 50, offset: found.offset ?? 0, dir: found.dir ?? 'desc', sort: found.sort ?? sorts?.[0], csv: found.format === 'csv',
  };
}

/** The filters as SQL about a row `g` of games (or of totals, when none is `single`). */
export function whereOf(parts) {
  return { where: parts.map(p => p.sql).join(' AND ') || '1', args: parts.flatMap(p => p.args) };
}
