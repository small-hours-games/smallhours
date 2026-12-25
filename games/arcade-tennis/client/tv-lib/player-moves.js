// Small Hours Tennis: the strokes as movements. Pure numbers, no picture: tested in Node.
//
//   const m = SH_TENNIS_MOVES.at(out, { wing: 'fh'|'bh'|'serve', kind, power }, t)
//     t 0..1; the ball is met at t = HIT. out (made by blank()) gets
//     hand, off   where the racket hand and the other hand are, from the middle of the shoulders, in arm lengths
//     tip, glass  where the racket points and where its glass side (red) looks
//     turn        the shoulders: above 0 the racket shoulder is back; lean > 0 forward; tilt > 0 towards the racket side
//     sink, hop   knees and jump, in metres; two: 0..1, the other hand holds the racket too
//
// All of it for a right-hander in the player's own space: x right, y up, the net at -z.
// The glass side meets the ball in a forehand, the back in a backhand.
(function () {
  'use strict';

  const HIT = 0.35;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  //       t     hand                 tip                   glass                 off                  turn lean tilt sink hop two
  const DRIVE_FH = [
    [0.00, [0.92, 0.10, 0.62], [0.42, 0.80, 0.42], [0.75, -0.20, -0.55], [-0.10, 0.02, -0.98], 0.95, 0.06, 0.05, 0.08, 0, 0],
    [0.18, [1.10, -0.50, 0.42], [0.62, -0.12, 0.80], [0.72, -0.45, -0.45], [-0.30, 0.00, -0.95], 0.72, 0.10, 0.12, 0.12, 0, 0],
    [0.35, [1.02, -0.42, -0.55], [0.96, 0.10, -0.16], [-0.10, -0.06, -1.0], [-0.72, -0.08, -0.55], 0.05, 0.12, 0.08, 0.06, 0, 0],
    [0.50, [0.42, 0.16, -0.98], [0.28, 0.58, -0.76], [-0.90, -0.12, -0.36], [-0.75, -0.25, -0.30], -0.48, 0.08, -0.02, 0.0, 0.03, 0],
    [0.70, [-0.52, 0.42, -0.62], [-0.80, 0.42, 0.34], [0.20, -0.45, 0.85], [-0.62, -0.10, -0.52], -0.85, 0.02, -0.08, 0.02, 0, 0],
    [1.00, [0.05, -0.25, -0.86], [-0.42, 0.84, -0.22], [0.28, 0.25, 0.92], [-0.50, -0.20, -0.72], -0.25, 0.08, 0, 0.07, 0, 0],
  ];
  const DRIVE_BH = [
    [0.00, [-0.60, 0.00, 0.10], [-0.50, 0.74, 0.44], [0.62, 0.05, 0.72], [-0.75, 0.10, 0.10], -1.05, 0.06, -0.05, 0.08, 0, 1],
    [0.18, [-0.78, -0.52, -0.02], [-0.66, -0.10, 0.74], [0.72, 0.30, 0.55], [-0.85, -0.40, 0.10], -0.92, 0.10, -0.12, 0.12, 0, 1],
    [0.35, [-0.62, -0.42, -0.76], [-0.96, 0.10, -0.14], [-0.10, 0.06, 1.0], [-0.75, -0.40, -0.75], -0.35, 0.12, -0.08, 0.06, 0, 1],
    [0.50, [0.05, 0.10, -1.05], [-0.25, 0.60, -0.74], [-0.90, 0.14, 0.38], [-0.10, 0.10, -1.0], 0.20, 0.08, 0.02, 0.0, 0.03, 1],
    [0.70, [0.82, 0.40, -0.55], [0.74, 0.55, 0.26], [-0.10, 0.50, -0.85], [0.55, 0.50, -0.65], 0.62, 0.02, 0.08, 0.02, 0, 0.9],
    [1.00, [0.55, -0.22, -0.82], [0.10, 0.92, -0.25], [0.05, 0.25, 0.96], [-0.30, -0.20, -0.75], 0.10, 0.08, 0, 0.07, 0, 0],
  ];
  // The backhand slice: one hand, from high to low, the other arm stays behind as a counterweight.
  const SLICE_BH = [
    [0.00, [-0.52, 0.30, 0.06], [-0.42, 0.80, 0.40], [0.60, 0.10, 0.75], [-0.70, 0.25, 0.20], -1.10, 0.06, -0.05, 0.05, 0, 0.8],
    [0.18, [-0.66, 0.14, -0.20], [-0.72, 0.55, 0.38], [0.45, -0.25, 0.80], [-0.85, 0.05, 0.25], -0.95, 0.10, -0.08, 0.08, 0, 0],
    [0.35, [-0.46, -0.32, -0.88], [-0.92, 0.26, -0.18], [-0.08, -0.38, 0.95], [-0.92, -0.10, 0.45], -0.62, 0.16, -0.08, 0.12, 0, 0],
    [0.50, [0.06, -0.56, -1.06], [-0.45, 0.28, -0.85], [-0.60, -0.50, 0.55], [-0.92, -0.10, 0.60], -0.35, 0.16, -0.02, 0.12, 0, 0],
    [0.70, [0.62, -0.38, -0.88], [0.42, 0.50, -0.70], [-0.75, -0.35, 0.45], [-0.95, -0.12, 0.45], 0.00, 0.10, 0.02, 0.09, 0, 0],
    [1.00, [0.55, -0.22, -0.82], [0.10, 0.92, -0.25], [0.05, 0.25, 0.96], [-0.50, -0.20, -0.72], 0.05, 0.08, 0, 0.07, 0, 0],
  ];
  // Overhead: from the trophy pose, the racket falls behind the shoulder, up to the ball, out and down to the other side.
  const OVER = [
    [0.00, [0.98, 0.34, 0.36], [-0.10, 0.94, 0.30], [-0.55, -0.20, -0.80], [-0.42, 1.12, -0.42], 0.85, -0.16, -0.10, 0.12, 0, 0],
    [0.18, [0.98, 0.62, 0.28], [0.56, -0.06, 0.82], [0.80, 0.10, -0.50], [-0.52, 0.62, -0.62], 0.50, -0.12, -0.16, 0.05, 0.04, 0],
    [0.35, [0.50, 1.10, -0.28], [0.06, 0.96, -0.26], [0.0, -0.26, -0.96], [-0.45, -0.10, -0.55], -0.12, 0.14, -0.16, -0.02, 0.13, 0],
    [0.50, [0.20, 0.12, -1.10], [-0.22, -0.06, -0.97], [-0.30, -0.94, 0.12], [-0.40, -0.30, -0.40], -0.55, 0.32, -0.05, 0.03, 0.06, 0],
    [0.70, [-0.62, -0.50, -0.72], [-0.82, -0.18, -0.30], [-0.35, -0.50, 0.75], [-0.55, -0.10, -0.10], -0.80, 0.28, 0, 0.10, 0, 0],
    [1.00, [0.15, -0.25, -0.86], [-0.30, 0.90, -0.25], [0.20, 0.25, 0.94], [-0.50, -0.20, -0.72], -0.15, 0.10, 0, 0.07, 0, 0],
  ];
  const flat = keys => keys.map(k => [k[0], ...k.slice(1).flat()]);
  const TABLES = { fh: flat(DRIVE_FH), bh: flat(DRIVE_BH), slice: flat(SLICE_BH), over: flat(OVER) };
  const HAND = 1, TIP = 4, GLASS = 7, OFF = 10, REST = 13, N = 19;

  /** How a kind of shot differs from the plain drive: lower before, higher after, how open the face is, how big. */
  const KINDS = {
    flat: { low: 0, high: 0, open: 0, size: 1 },
    topspin: { low: -0.16, high: 0.16, open: -0.14, size: 1 },
    slice: { low: 0.62, high: -0.62, open: 0.36, size: 0.92 },
    lob: { low: -0.24, high: 0.42, open: 0.5, size: 0.9 },
    drop: { low: 0.3, high: -0.35, open: 0.45, size: 0.6 },
  };

  const blank = () => ({ hand: [0, 0, 0], off: [0, 0, 0], tip: [0, 1, 0], glass: [0, 0, 1], turn: 0, lean: 0, tilt: 0, sink: 0, hop: 0, two: 0 });
  const v = new Float64Array(N);

  /** Smooth through all the keys: no corners in the path of a racket. */
  function curve(keys, t) {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], p = keys[i - 1], n = keys[i + 2], span = b[0] - a[0], s = clamp((t - a[0]) / span, 0, 1);
    const s2 = s * s, s3 = s2 * s, h1 = 2 * s3 - 3 * s2 + 1, h2 = s3 - 2 * s2 + s, h3 = 3 * s2 - 2 * s3, h4 = s3 - s2;
    for (let c = 1; c < N; c++) {
      const m = p ? (b[c] - p[c]) / (b[0] - p[0]) * span : 0, k = n ? (n[c] - a[c]) / (n[0] - a[0]) * span : 0;
      v[c] = h1 * a[c] + h2 * m + h3 * b[c] + h4 * k;
    }
  }

  function isOver(s) { return s.wing === 'serve' || s.kind === 'smash' || s.kind === 'serve'; }

  function at(out, swing, t) {
    const over = isOver(swing), bh = swing.wing === 'bh', cut = swing.kind === 'slice' || swing.kind === 'drop';
    curve(over ? TABLES.over : bh ? (cut ? TABLES.slice : TABLES.bh) : TABLES.fh, clamp(t, 0, 1));
    const k = KINDS[swing.kind] || KINDS.flat, power = clamp(swing.power ?? 0.6, 0, 1), size = (0.8 + 0.24 * power) * k.size;
    // Before and after the ball, not at it.
    const before = t < HIT ? Math.sin(Math.PI * clamp(t / HIT, 0, 1)) : 0, after = t > HIT ? Math.sin(Math.PI * clamp((t - HIT) / 0.65, 0, 1)) : 0;
    for (let c = 0; c < 3; c++) {
      out.hand[c] = v[HAND + c];
      out.tip[c] = v[TIP + c];
      out.glass[c] = v[GLASS + c];
      out.off[c] = v[OFF + c];
    }
    if (!over) {
      if (!(bh && cut)) out.hand[1] += k.low * before + k.high * after;
      if (!(bh && cut)) out.glass[1] += k.open * (bh ? -1 : 1) * clamp(1 - Math.abs(t - HIT) / 0.35, 0, 1);
    }
    out.turn = v[REST] * size;
    out.lean = v[REST + 1];
    out.tilt = v[REST + 2];
    out.sink = v[REST + 3];
    out.hop = Math.max(0, v[REST + 4]) * (0.4 + power * (over ? 0.8 : 0.6));
    out.two = clamp(v[REST + 5], 0, 1);
    return out;
  }

  window.SH_TENNIS_MOVES = { HIT, KINDS, blank, at, isOver };
})();
