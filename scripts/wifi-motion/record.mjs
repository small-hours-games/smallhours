// Guided WiFi motion recording on a Linux laptop (issue #163): keeps the WiFi link busy
// with 20 pings/s through wlan0, samples per-packet RSSI at 20 Hz, and tells the person
// what to do (bell per step, "complete" chime to come back). Instructions go to stderr.
// usage: PLAN="still:120,walk:60,empty:60,walk:60,still:60" node record.mjs > out.csv
import { readFileSync } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
// PLAN="still:120,walk:60,empty:60,walk:60,still:60" (steps are numbered: still1, walk2, ...)
const SEG = Number(process.env.SEG_S || 60);
const PLAN = (process.env.PLAN
  ? process.env.PLAN.split(',').map(x => x.split(':')).map(([l, d]) => [l, Number(d)])
  : [['still', SEG], ['walk', SEG], ['still', SEG], ['walk', SEG]]).map(([l, d], i) => [l + (i + 1), d]);
const SAY = {
  still: 'SIT STILL (hands off the laptop)',
  walk: 'WALK back and forth between the laptop and the phone',
  empty: 'LEAVE THE ROOM (come back at the next beep)',
};
const SND = '/usr/share/sounds/freedesktop/stereo/';
const chime = file => { try { spawn('pw-play', [SND + file], { stdio: 'ignore' }).on('error', () => {}); } catch {} };
const clock = sec => new Date(t0 + sec * 1000).toLocaleTimeString('sv-SE');
const say = l => SAY[l.replace(/\d+$/, '')] || l;
const total = PLAN.reduce((s, [, d]) => s + d, 0);
function nextAt(sec) { let acc = 0; for (const [, d] of PLAN) { acc += d; if (sec < acc) return acc; } return acc; }
function segAt(sec) { let acc = 0; for (const [l, d] of PLAN) { acc += d; if (sec < acc) return l; } return null; }
process.stderr.write(`\nStarting in 5 s. Total ${total / 60} min.\n`);
await new Promise(r => setTimeout(r, 5000));
const t0 = Date.now();
console.log('t_ms,seg,kind,v1,v2');
const ping = spawn('ping', ['-I', 'wlan0', '-i', '0.05', '-W', '1', '1.1.1.1'], { stdio: ['ignore', 'pipe', 'inherit'] });
ping.stdout.on('data', d => {
  for (const m of String(d).matchAll(/icmp_seq=(\d+).*time=([\d.]+)/g)) {
    const t = Date.now() - t0; const s = segAt(t / 1000); if (s) console.log(`${t},${s},rtt,${m[2]},${m[1]}`);
  }
});
let last = null;
const start = t0;
const t0b = t0;
const tick = setInterval(() => {
  const sec = (Date.now() - start) / 1000;
  const s = segAt(sec);
  if (!s) { clearInterval(tick); clearInterval(samp); ping.kill(); process.stderr.write('\x07\nDONE. Thanks!\n'); chime('complete.oga'); return; }
  if (s !== last) { process.stderr.write(`\x07\n>>> ${say(s)}  now ${clock(sec)}, until ${clock(nextAt(sec))}\n`);
    chime(last && /^empty/.test(last) ? 'complete.oga' : 'bell.oga');
    last = s; }
}, 200);
const samp = setInterval(() => {
  const t = Date.now() - t0; const s = segAt((Date.now() - t0b) / 1000); if (!s) return;
  const m = readFileSync('/proc/net/wireless', 'utf8').match(/wlan0:\s+\S+\s+\S+\s+(-?\d+)\./);
  if (m) console.log(`${t},${s},rssi,${m[1]},`);
  execFile('iw', ['dev', 'wlan0', 'station', 'dump'], { timeout: 300 }, (e, out) => {
    if (e) return;
    const g = re => (out.match(re) || [])[1] ?? '';
    console.log(`${Date.now() - t0},${s},sta,${g(/beacon signal avg:\s+(-?\d+)/)},${g(/tx retries:\s+(\d+)/)}`);
  });
}, 50);
