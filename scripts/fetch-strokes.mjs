// Fetches a Stroke Lab recording while its room is still open:
//   node scripts/fetch-strokes.mjs <server> <room code> <output folder>
// e.g. node scripts/fetch-strokes.mjs wss://dev.smallhours.se ABCD /tmp/strokes
// Writes one JSON file per player who is done, with no names in it.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

const [server, code, folder] = process.argv.slice(2);
if (!folder) { console.error('usage: node scripts/fetch-strokes.mjs <server> <room code> <output folder>'); process.exit(2); }
const ws = new WebSocket(`${server}/ws/host/${code.toUpperCase()}`);
const giveUp = setTimeout(() => { console.error('No recording: is the room open, and has the player finished?'); process.exit(1); }, 10_000);
ws.on('error', e => { console.error(e.message); process.exit(1); });
ws.on('message', data => {
  const msg = JSON.parse(data);
  const people = Object.values(msg.recordings || {});
  if (!people.length) return;
  clearTimeout(giveUp);
  mkdirSync(folder, { recursive: true });
  people.forEach((p, i) => {
    const file = path.join(folder, `${code.toLowerCase()}-${i + 1}.json`);
    writeFileSync(file, JSON.stringify(p));
    console.log(file, p.hand, p.phone, `${p.takes.length} strokes`, `${p.takes.reduce((n, t) => n + t.rows.length, 0)} readings`);
  });
  ws.close();
  process.exit(0);
});
