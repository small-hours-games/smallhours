// Small Hours - Recordings from the Phone Check in Sensor Lab: how the motion sensors of real phones
// behave, to tune the motion games with. Only a room that has Sensor Lab open can send one, and that game
// is hidden until /admin turns it on. A file has no name, room code or address in it.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import { rateLimit } from './rate-limit.js';

const DEFAULT_DIR = fileURLToPath(new URL('../../data/phone-checks/', import.meta.url));
const MAX_FILES = 1000, MAX_ROWS = 12000, MAX_COLUMNS = 14, MAX_FACTS = 400;

const num = v => (Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, Math.round(v * 100) / 100)) : null);   // null: no such sensor
const words = v => (typeof v === 'string' ? v.replace(/[^\w ,.()-]/g, '').slice(0, 60) : '');

/** What a test found out: numbers, yes or no and short words, at most four deep. */
function cleanFacts(value, left = { n: MAX_FACTS }, deep = 0) {
  if (typeof value === 'boolean' || value === null) return value;
  if (typeof value === 'number') return num(value);
  if (typeof value === 'string') return words(value);
  if (typeof value !== 'object' || deep > 3) return null;
  const inside = v => (left.n-- > 0 ? cleanFacts(v, left, deep + 1) : null);
  if (Array.isArray(value)) return value.slice(0, 40).map(inside);
  return Object.fromEntries(Object.entries(value).slice(0, 60).filter(([k]) => /^[a-z]{1,32}$/i.test(k)).map(([k, v]) => [k, inside(v)]));
}

/** Only what a recording holds, whatever was sent. Null when it is none. */
export function cleanPhoneCheck(body) {
  if (!body || typeof body !== 'object') return null;
  const test = typeof body.test === 'string' && /^[a-z]{2,16}$/.test(body.test) ? body.test : null;   // null: the first Phone Check
  if (!test && !Array.isArray(body.rows)) return null;
  // Each row: one small letter for its kind, the time in ms, then numbers.
  const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, MAX_ROWS)
    .filter(r => Array.isArray(r) && (test ? /^[a-z]$/.test(r[0]) : r[0] === 'o' || r[0] === 'm'))
    .map(r => [r[0], ...r.slice(1, MAX_COLUMNS).map(num)]);
  if (!test && rows.length < 50) return null;
  const steps = (Array.isArray(body.steps) ? body.steps : []).slice(0, 40).map(s => ({ id: words(s?.id), from: num(s?.from) }));
  const result = Object.fromEntries(Object.entries(body.result && typeof body.result === 'object' ? body.result : {}).slice(0, 24)
    .filter(([k]) => /^[a-z]{1,16}$/.test(k)).map(([k, v]) => [k, typeof v === 'boolean' ? v : typeof v === 'string' ? words(v) : num(v)]));
  return { ...(test ? { test } : {}), phone: words(body.phone), steps, result, ...(test ? { facts: cleanFacts(body.facts ?? {}) } : {}), rows };
}

const isCheck = name => /^\d{4}-\d\d-\d\d-[0-9a-f]{8}\.json$/.test(name);

export async function listPhoneChecks(dir = DEFAULT_DIR) {
  try { return (await readdir(dir)).filter(isCheck).sort(); } catch { return []; }   // nothing recorded yet
}

/** One recording, or null. */
export async function readPhoneCheck(name, dir = DEFAULT_DIR) {
  const file = (await listPhoneChecks(dir)).find(f => f === name);   // the folder's own name, never the one that was sent
  if (!file) return null;
  try { return JSON.parse(await readFile(path.join(dir, file), 'utf8')); } catch { return null; }
}

export function setupPhoneCheckRoutes(app, manager, { dir = DEFAULT_DIR } = {}) {
  // Sent as text: the server's own JSON reader stops at 100 kB.
  app.post('/api/phone-check/:code', rateLimit({ max: 12 }), express.text({ type: 'text/plain', limit: '1200kb' }), async (req, res) => {
    const room = manager.getRoom(String(req.params.code || '').toUpperCase());
    if (room?.gameType !== 'sensor-lab') return res.status(404).json({ error: 'No Sensor Lab in this room' });
    let check = null;
    try { check = cleanPhoneCheck(JSON.parse(req.body)); } catch { /* not JSON */ }
    if (!check) return res.status(400).json({ error: 'Not a phone check' });
    try {
      await mkdir(dir, { recursive: true });
      if ((await readdir(dir)).length >= MAX_FILES) return res.status(507).json({ error: 'Enough phone checks are saved' });
      const day = new Date().toISOString().slice(0, 10);
      await writeFile(path.join(dir, `${day}-${randomBytes(4).toString('hex')}.json`), JSON.stringify({ day, ...check }), { flag: 'wx' });
      res.json({ ok: true });
    } catch (err) {
      console.error('Phone check not saved:', err.message);
      res.status(500).json({ error: 'Could not save it' });
    }
  });
}
