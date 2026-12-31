// Small Hours - The stats service (image smallhours-stats). See docs/statistics.md.
//
// The game server posts one record for each game that has ended, and the admin pages ask about them.
// Plain node:http and no packages. It is never open to the internet, and still asks for a token.

import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFacts } from '../src/stats/record.js';
import { getBuildInfo } from '../src/version.js';
import { toCsv } from './csv.js';
import { BadRequest, FORMAT, QUESTION_FILTERS, readQuery } from './filters.js';
import * as ask from './queries.js';
import { StatsStore } from './store.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILD = getBuildInfo({ root: HERE });
const MAX_RECORDS = 100;
const MAX_BODY = 5 * 1024 * 1024;   // a hundred long quizzes are about 1 MB
const TYPES = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

const isPlain = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const digest = text => createHash('sha256').update(text).digest();

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

/** The answer as JSON, or its table (`rows`) as a file. */
function sendTable(res, f, name, columns, answer, rows = answer.rows) {
  if (!f.csv) return send(res, 200, answer);
  send(res, 200, toCsv(columns, rows), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` });
}

async function readJson(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw new BadRequest('The body is too large', 413);
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new BadRequest('The body is not JSON');
  }
}

/** Only the fields that are agreed on, or an error. */
function readCatalog(body) {
  if (!isPlain(body?.games)) throw new BadRequest('games is missing');
  const out = {};
  for (const [id, g] of Object.entries(body.games)) {
    const short = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id) || !isPlain(g) || !short(g.label, 80)) throw new BadRequest(`games.${id.slice(0, 64)}: name or label is wrong`);
    for (const k of ['category', 'color']) if (g[k] != null && !short(g[k], 40)) throw new BadRequest(`games.${id}: ${k} is wrong`);
    const problem = checkFacts(g.facts ?? {});
    if (problem) throw new BadRequest(`games.${id}: ${problem}`);
    out[id] = { label: g.label, category: g.category ?? null, color: g.color ?? null, facts: g.facts ?? {} };
  }
  return out;
}

/** A file from stats/public, and nothing outside it: links are followed before the check. */
async function sendFile(res, root, name) {
  let file = null;
  try {
    const base = await fs.promises.realpath(root);
    const real = await fs.promises.realpath(path.join(base, name));
    const type = TYPES[path.extname(real)];
    const inside = path.relative(base, real);
    if (type && inside && !inside.split(path.sep).some(p => p.startsWith('.'))) file = { type, data: await fs.promises.readFile(real) };
  } catch { /* no such file */ }
  if (!file) return send(res, 404, { error: 'No such file' });
  send(res, 200, file.data, { 'Content-Type': file.type, 'Cache-Control': 'no-cache' });
}

export function createStatsServer({ store, token, keepDays = 730, publicDir = path.join(HERE, 'public') }) {
  if (!token) throw new Error('STATS_TOKEN is missing');
  const secret = digest(`Bearer ${token}`);

  const read = {
    summary: (res, q) => {
      const f = readQuery(q, { extra: FORMAT }), answer = ask.summary(store, f);
      sendTable(res, f, 'summary', ask.SUMMARY_COLUMNS, answer, answer.byGame);
    },
    games: (res, q) => {
      const f = readQuery(q, { sorts: ask.GAME_SORTS, extra: FORMAT });
      sendTable(res, f, 'games', ask.GAME_COLUMNS, ask.games(store, f));
    },
    questions: (res, q) => {
      const f = readQuery(q, { sorts: ask.QUESTION_SORTS, extra: { ...QUESTION_FILTERS, ...FORMAT } });
      sendTable(res, f, 'questions', ask.QUESTION_COLUMNS, ask.questions(store, f));
    },
    computer: (res, q) => {
      const f = readQuery(q, { extra: FORMAT }), answer = ask.computer(store, f);
      sendTable(res, f, 'computer', ask.COMPUTER_COLUMNS, answer, f.csv ? ask.computerRows(answer) : null);
    },
    facts: (res, q) => {
      const f = readQuery(q, { extra: { ...FORMAT, by: ask.readBy } });
      if (!f.game) throw new BadRequest('game is missing');
      const answer = ask.facts(store, f);
      sendTable(res, f, 'facts', ask.FACT_COLUMNS, answer, f.csv ? ask.factRows(answer) : null);
    },
    catalog: (res, q) => { readQuery(q, { filters: false }); send(res, 200, ask.catalog(store)); },
    status: (res, q) => { readQuery(q, { filters: false }); send(res, 200, { version: BUILD.version, ...store.status(), keepDays }); },
  };

  async function answer(req, res) {
    const url = new URL(req.url, 'http://stats');
    let parts;
    try { parts = url.pathname.split('/').slice(1).map(decodeURIComponent); } catch { throw new BadRequest('Bad address'); }
    if (parts.some(p => p.includes('\0'))) throw new BadRequest('Bad address');
    const isRead = req.method === 'GET' || req.method === 'HEAD';

    // No `rooms` here: the updater on the server then knows that it never has to wait for players.
    if (isRead && url.pathname === '/health') {
      return send(res, 200, { status: 'ok', version: BUILD.version, commit: BUILD.commit, builtAt: BUILD.builtAt, uptime: process.uptime(), records: store.count() });
    }
    if (isRead && parts[0] === 'ui') return sendFile(res, publicDir, parts.slice(1).join('/'));

    // Compared as digests: equal length, and no hint in the time it takes.
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), secret)) return send(res, 401, { error: 'The token is missing or wrong' }, { 'WWW-Authenticate': 'Bearer' });

    const [v1, what, id, more] = parts;
    if (v1 !== 'v1' || more !== undefined) return send(res, 404, { error: 'No such address' });
    if (id === undefined) {
      if (isRead && Object.hasOwn(read, what)) return read[what](res, url.searchParams);
      if (req.method === 'POST' && what === 'records') {
        const { records } = (await readJson(req)) ?? {};
        if (!Array.isArray(records)) throw new BadRequest('records is missing');
        if (records.length > MAX_RECORDS) throw new BadRequest(`At most ${MAX_RECORDS} records at a time`);
        return send(res, 200, store.add(records));
      }
      if (req.method === 'PUT' && what === 'catalog') {
        const games = readCatalog(await readJson(req));
        store.saveCatalog(games);
        return send(res, 200, { saved: Object.keys(games).length });
      }
    } else if (isRead && what === 'games') {
      readQuery(url.searchParams, { filters: false });
      const record = store.record(id);
      return record ? send(res, 200, record) : send(res, 404, { error: 'No such game' });
    } else if (isRead && what === 'questions') {
      const found = ask.question(store, id, readQuery(url.searchParams));
      return found ? send(res, 200, found) : send(res, 404, { error: 'No such question' });
    }
    return send(res, 404, { error: 'No such address' });
  }

  return http.createServer((req, res) => {
    answer(req, res).catch(err => {
      if (!(err instanceof BadRequest)) console.error('%s %s:', req.method, req.url.split('?')[0], err);
      if (res.headersSent) return res.destroy();
      // The rest of a body that is too large is not read, so this connection cannot be used again.
      send(res, err.status ?? 500, { error: err instanceof BadRequest ? err.message : 'The service failed' }, req.complete ? {} : { Connection: 'close' });
    });
  });
}

/** Moves days older than keepDays into the totals, a day at a time so that questions are answered in between. */
export async function purge(store, keepDays, stopped = () => false) {
  let days = 0;
  for (const day of store.oldDays(keepDays)) {
    if (stopped()) break;
    store.purgeDay(day);
    days++;
    await new Promise(setImmediate);
  }
  if (days) console.log(`Moved ${days} days into the totals`);
  return days;
}

function main() {
  const { STATS_TOKEN, STATS_DB, KEEP_DAYS = '730', PORT = '3006', HOST } = process.env;
  const fail = why => { console.error(why); process.exit(1); };
  if (!STATS_TOKEN?.trim()) fail('STATS_TOKEN is missing. The service does not start without it.');
  // A mistake here would throw away single games, so nothing is guessed.
  if (!/^\d+$/.test(KEEP_DAYS) || Number(KEEP_DAYS) < 1) fail(`KEEP_DAYS must be a number of days, not "${KEEP_DAYS}"`);
  const keepDays = Number(KEEP_DAYS);
  const store = StatsStore.open(STATS_DB || path.join(HERE, 'data', 'stats.db'));
  const server = createStatsServer({ store, token: STATS_TOKEN.trim(), keepDays });

  let stopping = false;
  const tidy = () => purge(store, keepDays, () => stopping).catch(err => console.error('Purge failed:', err));
  server.listen(Number(PORT), HOST, () => {
    console.log(`Smallhours stats v${BUILD.version} on port ${server.address().port}, ${store.count()} games`);
    tidy();
  });
  setInterval(tidy, 24 * 3600 * 1000).unref();

  const stop = () => {
    if (stopping) return;
    stopping = true;
    const end = () => { store.close(); process.exit(0); };
    // A batch is stored in one go, so it is either not begun or done. Requests get 3 s to arrive in full.
    server.close(end);
    server.closeIdleConnections();
    setTimeout(end, 3000).unref();
  };
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, stop);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
