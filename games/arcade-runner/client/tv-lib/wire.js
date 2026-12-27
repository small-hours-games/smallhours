// Midnight Runner: what the TV tells the phones, as plain objects. No page, no picture, no clock.
//
// Two messages. "st" says how a runner stands right now; the phone shows it. "ev" says that
// something just happened to it; the phone buzzes. Both go over the fast channel as they are and
// over the WebSocket as { type: 'RTC_SIGNAL', toPlayerId, signal: { rnTv: <object> } } (tv.js).
//
//   stateOf(race, r, run, v, into)   the "st" of runner r; `into` is an object to fill again (optional)
//   fastChanged(a, b)                does anything a phone shows differ?
//   slowChanged(a, b)                does anything worth a WebSocket message differ?
//   eventOf(run, id, kind, extra)    an "ev"; kinds: count go ready hit stumble bump shove bounce down up gem letter word
//                                    power {what: 'shield' | 'jet' | 'magnet'} shieldBreak near powerEnd smash finish
//   orderFrom(msg, localOrder)       who stands where when the race is over
(function () {
  'use strict';

  // Key order is part of the contract: the phone's tests compare whole objects.
  const KEYS = ['type', 'run', 'v', 'phase', 'n', 'left', 'ready', 'readyN', 'total', 'alive', 'down', 'lives', 'gems',
    'letters', 'score', 'combo', 'power', 'lane', 'place', 'of', 'pct', 'shield', 'jet', 'pull'];
  const FAST = KEYS.slice(3);
  const SLOW = ['phase', 'n', 'ready', 'readyN', 'total', 'alive', 'down', 'lives', 'letters', 'lane', 'place', 'of', 'shield'];
  const RUNS_DOWN = ['power', 'jet', 'pull'];   // seconds: worth a message when they begin and end
  const MAX_SCORE = 99999;

  const whole = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  const ceil = (v, hi) => Math.max(0, Math.min(hi, Math.ceil(Number(v) || 0)));

  function stateOf(race, r, run, v, into) {
    const s = into || {}, list = race.list;
    let readyN = 0, total = 0, of = 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o.alive) continue;
      of += 1;
      if (o.isBot) continue;
      total += 1;
      if (o.ready) readyN += 1;
    }
    s.type = 'st';
    s.run = run;
    s.v = v;
    s.phase = race.phase;
    s.n = race.phase === 'count' ? Math.max(1, ceil(race.count, 3)) : 0;
    s.left = race.phase === 'ready' ? ceil(race.left, 99) : 0;
    s.ready = !!r.ready;
    s.readyN = readyN;
    s.total = total;
    s.alive = r.alive !== false;
    s.down = ceil(r.down, 3);
    s.lives = whole(r.lives, 0, 3);
    s.gems = whole(r.gems, 0, 999);
    s.letters = whole(r.letters, 0, 31);
    s.score = whole(r.score, 0, MAX_SCORE);
    s.combo = whole(r.combo, 0, 20);
    s.power = ceil(r.power, 6);
    s.lane = whole(r.lane, -2, 2);
    s.place = whole(r.place, 1, 99);
    s.of = of;
    s.pct = Math.floor(100 * Math.min(1, Math.max(0, race.distance / (race.length || 1))));
    s.shield = r.shield ? 1 : 0;
    s.jet = ceil(r.jet, 5);
    s.pull = ceil(r.pull, 7);
    return s;
  }

  function differs(a, b, keys) {
    if (!a || !b) return a !== b;
    for (let i = 0; i < keys.length; i++) if (a[keys[i]] !== b[keys[i]]) return true;
    return false;
  }

  const fastChanged = (a, b) => differs(a, b, FAST);
  function slowChanged(a, b) {
    if (differs(a, b, SLOW)) return true;
    for (let i = 0; i < RUNS_DOWN.length; i++) if ((a[RUNS_DOWN[i]] > 0) !== (b[RUNS_DOWN[i]] > 0)) return true;
    return false;
  }

  /** Copies one "st" into another without making anything. */
  function copy(from, into) {
    for (let i = 0; i < KEYS.length; i++) into[KEYS[i]] = from[KEYS[i]];
    return into;
  }

  function eventOf(run, id, kind, extra) {
    return Object.assign({ type: 'ev', run, id, kind }, extra);
  }

  /**
   * The server's ranking when it sent one; else its winner first and the rest as the TV saw them;
   * else what the TV saw. Always a new array without repeats.
   */
  function orderFrom(msg, localOrder) {
    const local = Array.isArray(localOrder) ? localOrder : [], m = msg || {};
    const first = Array.isArray(m.ranking) && m.ranking.length ? m.ranking : m.winner != null ? [m.winner] : [];
    const out = [];
    for (const id of first) if (!out.includes(id)) out.push(id);
    for (const id of local) if (!out.includes(id)) out.push(id);
    return out;
  }

  window.SH_RUNNER_WIRE = { stateOf, fastChanged, slowChanged, copy, eventOf, orderFrom, KEYS, SLOW };
})();
