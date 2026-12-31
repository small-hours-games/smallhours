// How a pretend phone plays an arcade game: simple input, again and again, so that the TV has something to draw.
// It is no good player. A game of your own can bring pilot.js in its folder, with a default export like these:
//   { every: ms, tick(phone), signal(sig, phone) }   phone: { action(type, payload), signal(sig), state, seconds, n }
const once = (() => { let n = 0; return () => `cli-${process.pid}-${++n}`; })();
const pick = list => list[Math.floor(Math.random() * list.length)];

/** Tennis and Ping Pong: the racket sways, and swings about every second and a half. */
const racket = (input, point, pose, pace) => ({
  every: 100,
  tick(p) {
    const s = Math.sin(p.seconds * 3) * 0.08;
    p.signal({ [input]: { type: 'racket', q: pose, p: [s, 0, 0], v: [0, 0, 0], w: [0, 0, 0], t: p.seconds, a: 1 } });
    if (p.n === 5 || p.n % 100 === 0) p.signal({ [input]: { type: 'skip' }, iid: once() });      // the warm-up, or a replay
    if (p.n % 15 === 10) p.signal({ [input]: { type: 'stroke', v: [(Math.random() - 0.5) * pace * 0.5, pace * 0.45, -pace * 0.8], q: pose, speed: pace }, iid: once() });
  },
  signal(sig, p) { if (sig[point]) p.action('reportPoint', sig[point]); },
});

export const PILOTS = {
  runner: {
    every: 700,
    tick(p) { p.signal({ rnCmd: p.n < 4 ? 'jump' : pick(['left', 'right', 'jump', 'jump']), iid: once() }); },
  },
  tennis: racket('tnIn', 'tnPoint', [0, 1, 0, 0], 9),
  pingpong: racket('ppIn', 'ppPoint', [0, 0.7071, -0.7071, 0], 6),
  // Steering blindly ends at a wall. The game itself drives a car whose phone has gone quiet, and drives it well.
  'arcade-racing': {
    every: 100,
    tick(p) { if (p.seconds < 3) p.signal({ rcIn: { type: 'drive', s: 0, w: 0, g: 0, b: 0, a: 1, c: '' } }); },
    signal(sig, p) { if (sig.rcResult) p.action('reportRace', sig.rcResult); },
  },
  'tilt-ball': {
    every: 120,
    tick(p) { p.signal({ tbTilt: { x: Math.sin(p.seconds * 1.7) * 0.5, y: Math.cos(p.seconds * 1.3) * 0.5, boost: p.n % 40 === 0 ? 1 : 0, ts: Date.now() } }); },
    signal(sig, p) {
      if (sig.tbRoundEnd) p.action('finishRound', sig.tbRoundEnd);
      if (sig.tbNextRound) p.action('nextRound');
    },
  },
  freeze: { every: 600, tick(p) { if (p.state.phase === 'dance') p.action('dance', { energy: 0.6 }); } },
  // Its AI never deals the next hand: a person does.
  'card-gin-rummy': { every: 1500, tick(p) { if (p.state.phase === 'scoring') p.action('nextHand'); } },
};
