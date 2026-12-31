// smallhours phone: raw motion data of real phones, for calibration. The phones play Sensor Lab in a room on
// the server; its TV line carries their live readings (about 15 a second), and its Phone Check saves a full recording.
import { request } from './api.js';

/** Turns what the TV line says into rows for the file. Players get a number, never their name. */
export function createReader(row) {
  const phones = new Map(), seen = new Map();
  return {
    phones,
    read(msg) {
      if (msg.type !== 'GAME_STATE') return;
      for (const [id, s] of Object.entries(msg.sensors || {})) {
        if (!s || seen.get(id) === s.seq) continue;
        seen.set(id, s.seq);
        if (!phones.has(id)) phones.set(id, { n: phones.size + 1, readings: 0 });
        const p = phones.get(id);
        p.readings += 1;
        p.hz = s.hz;
        p.permission = s.permission;
        row({ type: 'live', phone: p.n, ...s });
      }
    },
  };
}

export async function recordPhones(flags, io, { server, apiKey }) {
  if (!server.startsWith('https://')) io.err('Note: phones give no motion data to a page without HTTPS.');
  const file = typeof flags.save === 'string' ? flags.save : `phones-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.jsonl`;
  const seconds = flags.seconds === undefined ? Infinity : Number(flags.seconds);
  if (!(seconds > 0)) { io.err('--seconds must be a number above 0.'); return 2; }
  const ask = (path, o = {}) => request(server, path, { apiKey, fetchImpl: io.fetch, ...o });
  const known = new Set((await ask('/api/v1/phone-checks')).checks);
  const { games } = await request(server, '/api/games', { fetchImpl: io.fetch });
  if (!games.some(g => g.type === 'sensor-lab')) throw new Error(`Sensor Lab is hidden on ${server}. Turn it on in ${server}/admin (Lobby Visibility) first.`);
  await io.writeNew(file, '');
  const { code } = await ask('/api/v1/rooms', { method: 'POST', body: { notify: false } }), link = `${server}/player/${code}`;
  io.out(`Join with the real phones:\n\n  ${link}\n`);
  const qr = await io.qr(link);
  if (qr) io.out(qr);
  io.out('On each phone: choose Sensor Lab, and Start if you are alone. Live readings are saved from then on.');
  io.out('For calibration, also run the Phone Check on the phone: it records every reading the phone gives.');
  io.out(`Stop with Ctrl+C. Everything goes to ${file}.\n`);

  let rows = [], checks = 0, writing = Promise.resolve();
  const flush = () => { if (rows.length) { const text = rows.map(r => JSON.stringify(r) + '\n').join(''); rows = []; writing = writing.then(() => io.append(file, text)); } return writing; };
  const reader = createReader(r => rows.push(r)), stop = new AbortController(), off = io.onStop(() => stop.abort());
  const Socket = io.WebSocket || globalThis.WebSocket, ws = new Socket(`${server.replace(/^http/, 'ws')}/ws/host/${code}`);
  let lost = false, told = 0;
  let other = null;
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.type === 'MINI_GAME_STARTING' && msg.gameType !== other) {
      other = msg.gameType;
      if (other !== 'sensor-lab') io.err(`That is "${other}", not Sensor Lab: nothing is saved. End it on the phone and choose Sensor Lab.`);
    }
    reader.read(msg);
  });
  for (const what of ['close', 'error']) ws.addEventListener(what, () => { lost = true; });
  const collect = async () => {
    for (const name of (await ask('/api/v1/phone-checks')).checks) {
      if (known.has(name)) continue;
      const check = await ask(`/api/v1/phone-checks/${encodeURIComponent(name)}`);
      known.add(name);
      checks += 1;
      rows.push({ type: 'check', ...check });
      const found = Object.entries(check.result || {}).filter(([k]) => k !== 'saved').map(([k, v]) => `${k} ${v === true ? 'yes' : v === false ? 'no' : v}`).join(', ');
      io.out(check.test ? `Test "${check.test}" of ${check.phone || 'a phone'}: ${found}.` : `Phone Check of ${check.phone || 'a phone'}: ${check.rows.length} readings, ${check.result?.verdict || 'no verdict'}.`);
    }
  };
  try {
    const end = Date.now() + seconds * 1000;
    for (let i = 1; !stop.signal.aborted && !lost && Date.now() < end; i++) {
      await io.sleep(Math.min(1000, Math.max(0, end - Date.now())));
      if (reader.phones.size > told) { told = reader.phones.size; io.out(`Phone ${told} sends readings.`); }
      if (i % 5 === 0) await collect().catch(err => io.err(err.message));
      await flush();
    }
    await collect().catch(err => io.err(err.message));
  } finally { off(); await flush(); ws.close(); }
  if (lost) io.err('The connection to the room was lost.');
  for (const p of reader.phones.values()) io.out(`Phone ${p.n}: ${p.readings} live readings, ${p.hz} a second on the phone itself, sensors ${p.permission}.`);
  io.out(`${reader.phones.size || checks ? 'Saved' : 'No phone sent anything. Empty file:'} ${file}${checks ? ` (${checks} Phone ${checks === 1 ? 'Check' : 'Checks'})` : ''}`);
  return lost || (!reader.phones.size && !checks) ? 1 : 0;
}
