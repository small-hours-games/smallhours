// Small Hours - Sends records to the stats service (docs/statistics.md)
//
// One request at a time. While the service is away the records wait in memory, and what is left when the
// server stops waits in a file. The same record sent twice is stored once, so when in doubt it is sent again.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { checkRecord } from './record.js';

export const MAX_WAITING = 500;
const BATCH = 50;             // the service takes 100; a quiz with many players is a big record
const SOON_MS = 1_000;        // a few games may end together, such as when the server updates
const RETRY_MS = 2_000;       // doubled after every failure, up to:
const MAX_RETRY_MS = 60_000;
const TIMEOUT_MS = 10_000;

/** catalog() gives the games' names and numbers, sent at start and again after catalogChanged(). */
export function createSender({ url, token, file, catalog = () => ({}), soonMs = SOON_MS, retryMs = RETRY_MS, timeoutMs = TIMEOUT_MS }) {
  const base = url.replace(/\/+$/, '');
  const stopping = new AbortController();
  let waiting = readWaiting(file);
  let lost = 0;
  let batchSize = BATCH;
  let failures = 0;
  let timer = null;
  let sending = null;
  let sentCatalog = null;
  let catalogDue = true;
  let closing = null;

  function limit() {
    const over = waiting.length - MAX_WAITING;
    if (over <= 0) return;
    waiting.splice(0, over);
    if (!lost) console.warn(`[stats] ${MAX_WAITING} games are waiting to be sent; the oldest are now lost`);
    lost += over;
  }

  function plan(ms) {
    if (timer || closing) return;
    timer = setTimeout(() => { timer = null; run(); }, ms);
    timer.unref?.();
  }

  /** The service's answer. Throws when it gave none that is worth reading. */
  async function request(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      redirect: 'error',   // the token is for this address only
      signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), stopping.signal]),
    });
    const text = await res.text();
    if (!res.ok) throw Object.assign(new Error(`${path} answered ${res.status} ${text.slice(0, 200)}`), { status: res.status });
    return text ? JSON.parse(text) : {};
  }

  async function sendCatalog() {
    catalogDue = false;
    const games = catalog();
    const text = JSON.stringify(games);
    if (text === sentCatalog) return;
    try {
      await request('PUT', '/v1/catalog', { games });
      sentCatalog = text;
    } catch (err) {
      // Refused: sending the same again does not help, and records do not need it.
      if (err.status === 400 || err.status === 413) console.error('[stats] the list of games was refused:', err.message);
      else { catalogDue = true; throw err; }
    }
  }

  async function sendBatch() {
    const batch = waiting.slice(0, batchSize);
    let refused = [];
    try {
      ({ refused = [] } = await request('POST', '/v1/records', { records: batch }));
    } catch (err) {
      if (err.status !== 400 && err.status !== 413) throw err;
      // Something in this batch cannot be read, or it is too big: find it by halving, and let only that one go.
      if (batch.length > 1) { batchSize = Math.ceil(batch.length / 2); return; }
      refused = [{ id: batch[0].id, why: err.message }];
      batchSize = BATCH;
    }
    // By id: the queue may have lost its oldest meanwhile.
    const done = new Set(batch.map(r => r.id));
    waiting = waiting.filter(r => !done.has(r.id));
    for (const r of refused) console.error(`[stats] record ${r.id} was refused: ${r.why}`);
  }

  async function sendAll() {
    while (waiting.length) await sendBatch();
    batchSize = BATCH;
    save();   // an old file is no longer needed
    if (catalogDue) await sendCatalog();   // last: trouble with it must not hold up records
  }

  function run() {
    sending ??= sendAll().then(() => {
      if (failures) console.log(`[stats] the service is back${lost ? `; ${lost} games were lost` : ''}`);
      failures = lost = 0;
    }, err => {
      if (!failures && !closing) console.warn('[stats] the service is away, records wait:', err.cause?.message || err.message);
      failures += 1;
    }).finally(() => {
      sending = null;
      if (failures) plan(Math.min(MAX_RETRY_MS, retryMs * 2 ** (failures - 1)));
      else if (waiting.length || catalogDue) plan(soonMs);
    });
    return sending;
  }

  function save() {
    if (!file) return;
    try {
      if (!waiting.length) return rmSync(file, { force: true });
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file + '.tmp', JSON.stringify(waiting));
      renameSync(file + '.tmp', file);
    } catch (err) {
      console.error('[stats] could not keep the waiting records:', err.message);
    }
  }

  plan(soonMs);

  return {
    add(record) {
      waiting.push(record);
      limit();
      if (!sending) plan(soonMs);
    },
    catalogChanged() {
      catalogDue = true;
      if (!sending) plan(soonMs);
    },
    waiting: () => waiting.length,
    /** The server stops: keep what is left in the file first, then try once more to send it, for at most `ms`. */
    close(ms = 2_000) {
      return closing ??= (async () => {
        clearTimeout(timer);
        save();
        if (!waiting.length) return;
        const giveUp = setTimeout(() => stopping.abort(), ms);
        // A request may be on its way already; what came in after it needs one more.
        await sending;
        if (waiting.length && !stopping.signal.aborted) await run();
        clearTimeout(giveUp);
        save();
      })();
    },
  };
}

function readWaiting(file) {
  if (!file) return [];
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[stats] could not read the waiting records:', err.message);
    return [];
  }
  try {
    return JSON.parse(text).filter(r => checkRecord(r) === null).slice(-MAX_WAITING);
  } catch (err) {
    console.error('[stats] the file with waiting records is damaged:', err.message);
    return [];
  }
}
