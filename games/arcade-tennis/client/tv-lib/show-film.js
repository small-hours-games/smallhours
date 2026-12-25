// Small Hours Tennis: the film of the last half minute, for show.js. Keeps what was on the court, picks what
// is worth seeing again and reads it back at any speed. Pure numbers, no picture: tested in Node.
//
//   const film = SH_TENNIS_FILM.createFilm();
//   film.mark(event)                      the match's own events, before record() in the same frame
//   film.record(dt, { ball: { x, y, z, spin }, shown, players: [{ x, z, pose, mood, side }, ..] })    metres on the court
//   film.rallyStarts()   film.rallyEnds(winner, length, why)
//   film.plan() -> shots   film.pace()    one or two: { kind: 'stroke' | 'bounce' | 'net', from, to, slowAt, slow, by, at, long }
//   film.seek(t); film.read(t) -> state   the fields of record(), swings with them, and marks: what happened on the way
//
// A person's stroke is known only when it hits, so in the match the arm starts half way through. The film knows
// what comes: here every stroke has its whole backswing and meets the ball on the strings. All buffers are fixed.
(function () {
  'use strict';

  const N = 1800, W = 21, MARKS = 160;                 // 30 s at 60 pictures a second, and numbers for each
  const PLAY_S = 3.4, LONG = 8;                        // with both wipes no more than 4 s
  const SERVE_Y = 2.62;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function createFilm() {
    const data = new Float32Array(N * W), times = new Float64Array(N), moods = new Array(N * 2).fill('');
    const markAt = new Int32Array(MARKS), markOf = new Array(MARKS).fill(null);
    let n = 0, clock = 0, first = 0, marks = 0, marksFrom = 0, over = null, filmFrom = 0, filmMarks = 0, filmEnd = 0, filmLast = 0;

    // --- Recording
    function record(dt, s) {
      clock += dt;
      const i = n % N, o = i * W, was = ((n + N - 1) % N) * W, b = s.ball;
      times[i] = clock;
      data[o] = b.x; data[o + 1] = b.y; data[o + 2] = b.z; data[o + 3] = b.spin || 0; data[o + 4] = s.shown === false ? 0 : 1;
      for (let k = 0; k < 2; k++) {
        const r = s.players[k], p = o + 5 + k * 8, w = was + 5 + k * 8, q = r.pose && r.pose.q;
        data[p] = r.x; data[p + 1] = r.z;
        // A turn and its opposite numbers mean the same: always the one nearer to the last, so they can be mixed.
        const flip = q && n && q[0] * data[w + 2] + q[1] * data[w + 3] + q[2] * data[w + 4] + q[3] * data[w + 5] < 0 ? -1 : 1;
        for (let a = 0; a < 4; a++) data[p + 2 + a] = q ? q[a] * flip : 0;
        data[p + 6] = q ? 1 : 0;
        data[p + 7] = r.side === 'fh' ? 1 : r.side === 'bh' ? -1 : 0;
        moods[i * 2 + k] = r.mood || '';
      }
      n += 1;
    }
    function mark(e) {
      if (e.type === 'hit' && e.again) {               // the real swing after a wind-up that touched the ball: one stroke
        for (let m = marks - 1; m >= Math.max(marksFrom, marks - MARKS); m--) if (is(m, 'hit')) { markOf[m % MARKS] = e; return; }
      }
      markAt[marks % MARKS] = n;
      markOf[marks % MARKS] = e;
      marks += 1;
    }
    const timeOf = i => times[((i % N) + N) % N], event = m => markOf[m % MARKS];
    const is = (m, type) => !!event(m) && event(m).type === type;
    /** The time an event belongs to. Something happened between two pictures: the ball's path shows when. */
    const timeOfMark = m => cornerOf(markAt[m % MARKS] - 1);

    // --- Reading: the state between two pictures
    const player = () => ({ x: 0, z: 0, pose: null, held: { q: [0, 0, 0, 1] }, swing: null, stroke: { wing: 'fh', kind: 'flat', t: 0, power: 0.6 }, ballAt: null, mood: '', side: 'fh' });
    const state = { ball: { x: 0, y: 0, z: 0, spin: 0 }, shown: true, players: [player(), player()], marks: [], now: 0, dt: 0, speed: 1, prime: false, cut: false, jump: false };
    let cursor = 0, turned = false, nextMark = 0;
    /** The ball between picture i and i + 1. Where it was struck or bounced, both straight ways meet in a corner. */
    function ballAt(i, t) {
      const a = ((i - 1 + N) % N) * W, b = (i % N) * W, c = ((i + 1) % N) * W, d = ((i + 2) % N) * W;
      const h = Math.max(1e-4, timeOf(i + 1) - timeOf(i)), ha = Math.max(1e-4, timeOf(i) - timeOf(i - 1)), hd = Math.max(1e-4, timeOf(i + 2) - timeOf(i + 1)), x = clamp(t - timeOf(i), 0, h);
      let vv = 0, gap = 0;
      for (let k = 0; k < 3; k++) {
        const v0 = (data[b + k] - data[a + k]) / ha, v1 = (data[d + k] - data[c + k]) / hd, dv = v0 - v1;
        vv += dv * dv;
        gap -= (data[b + k] - data[c + k] + v1 * h) * dv;
      }
      const corner = vv > 1.5 ? clamp(gap / vv, 0, h) : -1, ball = state.ball;
      turned = corner >= 0 && x >= corner;
      const go = k => (corner < 0 ? data[b + k] + (data[c + k] - data[b + k]) * x / h : x < corner ? data[b + k] + (data[b + k] - data[a + k]) / ha * x : data[c + k] - (data[d + k] - data[c + k]) / hd * (h - x));
      ball.x = go(0); ball.y = go(1); ball.z = go(2);
      ball.spin = data[(turned ? c : b) + 3];
      state.shown = data[b + 4] > 0;
    }
    /** When between two pictures the ball turned round. */
    function cornerOf(i) {
      const from = timeOf(i), h = timeOf(i + 1) - from;
      for (let k = 0; k <= 8; k++) { ballAt(i, from + h * k / 8); if (turned) return from + h * k / 8; }
      return from + h;
    }
    function playersAt(i, t) {
      const h = Math.max(1e-4, timeOf(i + 1) - timeOf(i)), x = clamp((t - timeOf(i)) / h, 0, 1), B = (i % N) * W, C = ((i + 1) % N) * W;
      for (let k = 0; k < 2; k++) {
        const r = state.players[k], p = 5 + k * 8, q = r.held.q, mix = j => data[B + j] + (data[C + j] - data[B + j]) * x;
        r.x = mix(p);
        r.z = mix(p + 1);
        r.pose = data[B + p + 6] && data[C + p + 6] ? r.held : null;
        if (r.pose) { let l = 0; for (let a = 0; a < 4; a++) { q[a] = mix(p + 2 + a); l += q[a] * q[a]; } l = Math.sqrt(l) || 1; for (let a = 0; a < 4; a++) q[a] /= l; }
        r.side = data[B + p + 7] > 0 ? 'fh' : data[B + p + 7] < 0 ? 'bh' : '';
        r.mood = moods[(i % N) * 2 + k];
        r.ballAt = state.shown ? state.ball : null;
        r.swing = null;
      }
    }
    // The strokes of the film, each from its first backswing on
    const strokes = Array.from({ length: 8 }, () => ({ t: 0, by: 0, wing: 'fh', kind: 'flat', power: 0.6, high: 0 }));
    let struck = 0;
    function swingsAt(t) {
      const P = window.SH_TENNIS_PLAYERS || {}, HIT = P.HIT || 0.35, D = P.DURATION || 0.72;
      for (let k = 0; k < struck; k++) {
        const s = strokes[k], u = HIT + (t - s.t) / D, r = state.players[s.by];
        if (u < 0 || u > 1) continue;
        r.swing = r.stroke;
        r.stroke.wing = s.wing; r.stroke.kind = s.kind; r.stroke.power = s.power; r.stroke.t = u;
        r.mood = '';
        // A serve is tossed as high as it is easy to hit on a phone. Here the arm can reach it.
        if (s.high > 0) { const k = clamp(1 - Math.abs(t - s.t) / 0.32, 0, 1); state.ball.y -= s.high * k * k * (3 - 2 * k); }
      }
    }
    const at = t => { let i = Math.max(filmFrom + 1, n - N + 2); let j = n - 3; while (i < j) { const m = (i + j + 1) >> 1; if (timeOf(m) <= t) i = m; else j = m - 1; } return i; };
    function seek(t) {
      cursor = at(t);
      nextMark = Math.max(filmMarks, filmLast - MARKS);
      while (nextMark < filmLast && markAt[nextMark % MARKS] <= cursor) nextMark += 1;
    }
    function read(t) {
      while (cursor < n - 3 && timeOf(cursor + 1) <= t) cursor += 1;
      ballAt(cursor, t);
      playersAt(cursor, t);
      swingsAt(t);
      state.marks.length = 0;
      while (nextMark < filmLast && (markAt[nextMark % MARKS] <= cursor || (turned && markAt[nextMark % MARKS] === cursor + 1))) state.marks.push(event(nextMark++));
      state.now = t;
      return state;
    }

    // --- What to show
    const shot = () => ({ kind: 'stroke', from: 0, to: 0, slowAt: 0, slow: 0.2, by: 0, at: { x: 0, y: 0, z: 0 }, base: 0.6, long: 0 });
    const pair = [shot(), shot()], shots = [];
    const NEAR_S = { stroke: 0.2, bounce: 0.22, net: 0.2 };
    /** Slow round the moment that counts, quicker before and after, with a soft change between. */
    function speedAt(s, t) { const k = clamp(1 - Math.abs(t - s.slowAt) / NEAR_S[s.kind], 0, 1); return s.base + (s.slow - s.base) * k * k * (3 - 2 * k); }
    function lengthOf(s) {
      let sum = 0;
      for (let t = s.from; t < s.to; t += 0.005) sum += 0.005 / speedAt(s, t);
      return sum;
    }
    function add(kind, m, before, after, slow) {
      const s = pair[shots.length], t = timeOfMark(m), e = event(m);
      s.kind = kind;
      s.slowAt = t + (kind === 'stroke' ? 0.02 : 0);
      s.slow = slow;
      s.from = Math.max(t - before, timeOf(Math.max(filmFrom, n - N + 4)) + 0.02);
      s.to = Math.min(t + after, timeOf(filmEnd));
      ballAt(at(t), t);
      s.at.x = state.ball.x; s.at.y = state.ball.y; s.at.z = state.ball.z;
      s.by = kind === 'stroke' ? e.by : s.at.z > 0 ? 0 : 1;             // the player in the picture
      shots.push(s);
      return s;
    }
    const lastOf = (test, m = filmLast) => { for (m -= 1; m >= Math.max(filmMarks, filmLast - MARKS); m--) if (event(m) && test(event(m))) return m; return -1; };
    /** The stroke that decided the point, then what came of it. */
    function plan() {
      filmFrom = first; filmMarks = marksFrom; filmEnd = n - 3; filmLast = marks;
      shots.length = struck = 0;
      const end = lastOf(e => e.type === 'hit'), good = lastOf(e => e.type === 'hit' && e.by === over.winner);
      const key = good < 0 ? end : good, close = lastOf(e => e.type === 'point');
      for (let m = Math.max(filmMarks, filmLast - MARKS); m < filmLast; m++) {
        const e = event(m);
        if (e.type !== 'hit' && e.type !== 'miss') continue;
        const s = strokes[struck < strokes.length ? struck++ : (strokes.push(strokes.shift()), struck - 1)];
        s.t = timeOfMark(m); s.by = e.by; s.wing = e.serve ? 'serve' : e.wing || 'fh'; s.kind = e.serve ? 'serve' : e.kind || 'flat'; s.power = e.power ?? 0.55;
        ballAt(at(s.t), s.t);
        s.high = e.serve ? clamp(state.ball.y - SERVE_Y, 0, 0.6) : 0;
      }
      const a = add('stroke', key, 0.27, 0.2, 0.16), net = lastOf(e => e.type === 'net');
      // Its first bounce, or if it came back and failed, where that ended
      const land = net > key ? net : (() => { for (let m = Math.max(key, end) + 1; m < filmLast; m++) if (is(m, 'bounce')) return m; return -1; })();
      if (land >= 0) {
        const s = add(net > key ? 'net' : 'bounce', land, 0.42, 0.62, net > key ? 0.34 : 0.3);
        // A mistake is seen from the stroke on, if there is time for it
        if (end !== key) { const t = timeOfMark(end); if (s.slowAt - t < 0.75) s.from = t - 0.2; }
        s.from = Math.max(s.from, a.to);
        if (s.to - s.from < 0.25) shots.pop();
      }
      if (shots.length < 2) a.to = Math.min(a.slowAt + 0.9, close >= 0 ? timeOfMark(close) + 0.1 : 1e9, timeOf(filmEnd));
      pace();
      return shots;
    }
    /** As slow as the time allows. */
    function pace() {
      for (let base = 0.42; base < 1.6; base += 0.04) {
        let sum = 0;
        for (const s of shots) { s.base = base; sum += s.long = lengthOf(s); }
        if (sum <= PLAY_S) break;
      }
    }

    return {
      record, mark, plan, pace, seek, read, speedAt, state,
      /** Where everything is at a time, without moving the film on: for finding a place for the camera. */
      peek(t) { const i = at(t); ballAt(i, t); playersAt(i, t); return state; },
      rallyStarts() { first = n; marksFrom = marks; over = null; },
      rallyEnds(winner, length, why) { over = { winner, length, why }; },
      /** Winners, aces and long rallies, and only when somebody hit a ball. */
      worth: () => !!over && (over.why === 'winner' || over.why === 'ace' || over.length >= LONG) && over.why !== 'double' && (() => { for (let m = marks - 1; m >= Math.max(marksFrom, marks - MARKS); m--) if (is(m, 'hit')) return true; return false; })(),
      get time() { return clock; },
    };
  }

  window.SH_TENNIS_FILM = { createFilm, PLAY_S, LONG };
})();
