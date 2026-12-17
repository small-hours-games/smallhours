// Held-out analysis of the 6-minute run: pick the threshold on still1 + walk2,
// score it on empty3, walk4, still5. Skips the first SKIP_S seconds of every step.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const ctx = {}; runInNewContext(readFileSync(new URL('../../games/dev-radar-lab/client/lib/radar-dsp.js', import.meta.url), 'utf8'), ctx);
const D = ctx.RadarDsp;
const SKIP = Number(process.env.SKIP_S || 10);
const rows = readFileSync(process.argv[2] || 'wifi-motion.csv', 'utf8').trim().split('\n').slice(1).map(l => l.split(','))
  .filter(r => r[2] === 'rssi').map(r => ({ t: Number(r[0]) / 1000, seg: r[1], v: Number(r[3]) }));
const steps = [...new Set(rows.map(r => r.seg))];
const byStep = {};
for (const s of steps) {
  const pts = rows.filter(r => r.seg === s);
  const t0 = pts[0].t;
  byStep[s] = pts.filter(p => p.t - t0 >= SKIP).map(p => ({ t: p.t - t0, v: p.v }));
}
const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const wins = (pts, W) => { const out = []; if (!pts.length) return out; const end = pts.at(-1).t; for (let t = pts[0].t; t + W <= end; t += 0.5) { const v = pts.filter(p => p.t >= t && p.t < t + W).map(p => p.v); if (v.length > 3) out.push(sd(v)); } return out; };
const find = pre => steps.find(s => s.startsWith(pre) && Number(s.match(/\d+$/)[0]) === pre.n);
const step = (name, n) => steps.find(s => s === name + n);
console.log(`steps: ${steps.join(', ')} (first ${SKIP} s of each skipped)`);
console.log('\nRSSI level per step (does the room being empty change the mean?):');
for (const s of steps) { const v = byStep[s].map(p => p.v); console.log(`  ${s.padEnd(7)} mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} dBm  sd ${sd(v).toFixed(2)}  samples ${v.length}`); }

console.log('\nSimple detector, threshold chosen on still1 + walk2 only, scored on the later steps:');
for (const W of [2, 3, 4]) {
  const trainQ = wins(byStep[step('still', 1)] || [], W), trainW = wins(byStep[step('walk', 2)] || [], W);
  let best = null;
  for (let th = 0.3; th <= 2.5; th += 0.05) {
    const fp = trainQ.filter(x => x > th).length / trainQ.length, tp = trainW.filter(x => x > th).length / trainW.length;
    if (!best || tp - fp > best.tp - best.fp) best = { th, fp, tp };
  }
  const rate = (s) => { const w = wins(byStep[s] || [], W); return w.length ? w.filter(x => x > best.th).length / w.length : NaN; };
  const pc = x => `${(100 * x).toFixed(0)} %`;
  console.log(`  ${W} s windows, threshold ${best.th.toFixed(2)} dB (train: catches ${pc(best.tp)}, false ${pc(best.fp)})`);
  console.log(`     held out -> walk4 caught ${pc(rate(step('walk', 4)))} | false on empty3 ${pc(rate(step('empty', 3)))} | false on still5 ${pc(rate(step('still', 5)))}`);
  const q = [...wins(byStep[step('empty', 3)] || [], W), ...wins(byStep[step('still', 5)] || [], W)];
  console.log(`     median spread: quiet (held out) ${med(q).toFixed(2)} dB, walk4 ${med(wins(byStep[step('walk', 4)] || [], W)).toFixed(2)} dB -> ${(med(wins(byStep[step('walk', 4)] || [], W)) / Math.max(med(q), 0.3)).toFixed(2)}x (gate >= 3x)`);
}

// RavenScope pipeline in real order, calibrated on the first 30 s of still1
const radar = D.createRadar({ calibrateSec: 30 });
radar.addLink('rssi', { rateHz: 20 });
const all = rows.slice().sort((a, b) => a.t - b.t);
let next = all[0].t; const st = {}; const alarms = {}; const raw = {};
for (const p of all) {
  radar.push('rssi', p.v, p.t);
  while (next <= p.t) {
    const k = radar.tick(next); next += D.TICK_S;
    if (k.calibrating) continue;
    (raw[p.seg] ||= []).push(k.raw);
    (st[p.seg] ||= {})[k.state] = (st[p.seg][k.state] || 0) + 1;
    if (k.transition && /->(MOTION|ACTIVE)$/.test(k.transition) && !/^(MOTION|ACTIVE)/.test(k.transition)) alarms[p.seg] = (alarms[p.seg] || 0) + 1;
  }
}
console.log('\nRavenScope pipeline (as ported), per step:');
for (const s of steps) {
  const tot = Object.values(st[s] || {}).reduce((a, b) => a + b, 0) || 1;
  console.log(`  ${s.padEnd(7)} median raw ${med(raw[s] || [0]).toFixed(3)}  in MOTION/ACTIVE ${(100 * (((st[s] || {}).MOTION || 0) + ((st[s] || {}).ACTIVE || 0)) / tot).toFixed(0)} %  entries ${alarms[s] || 0}`);
}
