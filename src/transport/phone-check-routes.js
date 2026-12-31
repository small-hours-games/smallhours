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
const MAX_FILES = 200, MAX_ROWS = 8000, MAX_COLUMNS = 11;

const num = v => (Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, Math.round(v * 100) / 100)) : null);   // null: no such sensor
const words = v => (typeof v === 'string' ? v.replace(/[^\w ,.()-]/g, '').slice(0, 60) : '');

/** Only what a recording holds, whatever was sent. Null when it is none. */
export function cleanPhoneCheck(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.rows)) return null;
  const rows = body.rows.slice(0, MAX_ROWS)
    .filter(r => Array.isArray(r) && (r[0] === 'o' || r[0] === 'm'))
    .map(r => [r[0], ...r.slice(1, MAX_COLUMNS).map(num)]);
  if (rows.length < 50) return null;
  const steps = (Array.isArray(body.steps) ? body.steps : []).slice(0, 10).map(s => ({ id: words(s?.id), from: num(s?.from) }));
  const result = Object.fromEntries(Object.entries(body.result && typeof body.result === 'object' ? body.result : {}).slice(0, 16)
    .filter(([k]) => /^[a-z]{1,16}$/.test(k)).map(([k, v]) => [k, typeof v === 'boolean' ? v : typeof v === 'string' ? words(v) : num(v)]));
  return { phone: words(body.phone), steps, result, rows };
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
  app.post('/api/phone-check/:code', rateLimit({ max: 12 }), express.text({ type: 'text/plain', limit: '900kb' }), async (req, res) => {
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
