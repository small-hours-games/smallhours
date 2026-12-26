// The butterfly: a small dreamy fluff ball in dark boots, with a cream ruff, curled feelers, a flower, and wings larger than itself.
import { SHAPES, V, clamp } from './lib.mjs';

/** Points of a closed line -> the soft curve through them. */
const soft = pts => pts.flatMap((b, i) => {
  const n = pts.length, a = pts[(i + n - 1) % n], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
  return [0, 0.25, 0.5, 0.75].map(t => [0, 1].map(k => b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])))));
});
/** Distance to a closed line, below 0 inside. */
const outline = line => (u, v) => {
  let best = 1e9, inside = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, ay] = line[i], [bx, by] = line[j], ex = bx - ax, ey = by - ay, wx = u - ax, wy = v - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), dx = wx - ex * t, dy = wy - ey * t;
    best = Math.min(best, dx * dx + dy * dy);
    if ((ay > v) !== (by > v) && u < (bx - ax) * (v - ay) / (by - ay) + ax) inside = !inside;
  }
  return Math.sqrt(best) * (inside ? -1 : 1);
};
/**
 * A wing: a thin plate with an outline. root: where it grows; back: degrees it is swept back; cup: how much it is hollow.
 * on(x, y, z) gives [u outwards, v up, w through] for a point of the +x side, also used by the patterns.
 */
const plate = (root, back, cup, line) => {
  const a = back * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), edge = outline(soft(line));
  const on = (x, y, z) => { x -= root[0]; z -= root[2]; const u = x * ca - z * sa; return [u, y - root[1], x * sa + z * ca - cup * u * Math.max(0, u)]; };
  return { on, edge, at: (u, v) => { const w = cup * u * Math.max(0, u); return [root[0] + u * ca + w * sa, root[1] + v, root[2] - u * sa + w * ca]; } };
};
// The brush: c.part('wing', { of: a plate, thick, points: where its two bones are }), bent softly between them
SHAPES.wing = ({ of, thick, joints, side }) => {
  const f = 1 / Math.hypot(1, 0.35);
  return {
    d: (x, y, z) => { const [u, v, w] = of.on(side < 0 ? -x : x, y, z), e = of.edge(u, v) + thick, h = thick + 0.012 * clamp(1 - Math.hypot(u, v) / 0.2, 0, 1); return (e > 0 ? Math.hypot(e, Math.max(0, Math.abs(w) - (h - thick))) - thick : Math.max(Math.abs(w) - h, e - thick)) * f; },
    along: (x, y, z) => { const [u, v] = of.on(side < 0 ? -x : x, y, z); return clamp(Math.hypot(u, v) / joints, 0, 2); },
    points: [[0, 0, 0, 0.1], [0, joints, 0, 0.16], [0, joints * 2, 0, 0.1]],
  };
};

export default c => {
  const fluff = c.paint('#8b4df0', 'fur', { fade: { to: '#6a2fd0', from: [0, 0.95, 0], until: [0, 0.40, 0] } }), face = c.paint('#e9d8ff', 'fur'), cream = c.paint('#fff4dc', 'fur'), dark = c.paint('#3c1d86', 'fur');
  const blush = c.paint('#ff9fce', 'fur'), nose = c.paint('#ff6aa9', 'wet'), mouth = c.paint('#7a1f4a', 'mouth'), tongue = c.paint('#ff8fb0', 'mouth');
  const fore = c.paint('#ff9be0', 'plain', { fade: { to: '#a65cff', from: [0, 0.90, 0], until: [0, 1.36, 0] } }), hind = c.paint('#ff86c8', 'plain', { fade: { to: '#ffb347', from: [0, 0.72, 0], until: [0, 0.38, 0] } });
  const edge = c.paint('#4a25a8', 'plain'), dot = c.paint('#fff2c9', 'plain'), gold = c.paint('#ffcf3f', 'plain'), blue = c.paint('#45d0f5', 'plain'), petal = c.paint('#ffffff', 'plain');

  c.about({
    name: 'Butterfly', iris: '#22c3b0', lid: '#c9a8fb', pupil: 0.31, irisSize: 0.62,
    moves: { stride: 0.25, lift: 0.15, tempo: 1.08, bounce: 0.085, sway: 0.08, yaw: 0.24, lean: 0.18, arms: 0.7, elbow: 1.1, hang: 0.24, jump: 0.50, idle: 1.3, soft: 1.5, wag: 0.3, toe: 1.1, cheer: 1.35, glad: [0, 2, 1], wings: 0.72 },
  });
  c.skeleton({
    hips: [0, 0.47, 0], spine: [0, 0.59, 0], chest: [0, 0.73, 0], neck: [0, 0.89, 0.005], head: [0, 0.97, 0.01],
    arm: [[0.145, 0.815, 0.01], [0.275, 0.66, 0.0], [0.375, 0.505, 0.055]], leg: [[0.08, 0.42, 0], [0.098, 0.25, 0.022], [0.105, 0.085, -0.015]],
    tail: [[0, 0.46, -0.10], [0, 0.40, -0.235]],
  });
  const F = plate([0.035, 0.775, -0.125], 20, -0.10, [[-0.01, -0.03], [0.03, 0.11], [0.15, 0.32], [0.31, 0.50], [0.48, 0.60], [0.60, 0.59], [0.625, 0.48], [0.575, 0.34], [0.53, 0.20], [0.44, 0.075], [0.29, 0.0], [0.13, -0.035]]);
  const H = plate([0.035, 0.755, -0.105], 26, -0.10, [[-0.01, 0.03], [0.13, 0.055], [0.29, 0.045], [0.41, -0.03], [0.46, -0.15], [0.42, -0.28], [0.345, -0.36], [0.335, -0.46], [0.285, -0.50], [0.245, -0.40], [0.17, -0.31], [0.08, -0.16]]);
  c.both(() => { c.bone('wing*1', 'chest', F.at(0, 0)); c.bone('wing*2', 'wing*1', F.at(0.25, 0.23)); c.bone('wing*3', 'chest', H.at(0, 0)); c.bone('antenna*', 'head', [0.085, 1.49, 0.045]); });

  // Body
  c.limb({ points: [[0, 0.45, -0.005, 0.120], [0, 0.59, 0.005, 0.128], [0, 0.74, 0.0, 0.122], [0, 0.90, 0.005, 0.078]], bones: ['hips', 'spine', 'chest', 'neck'], paint: fluff, tag: 'body' });
  c.limb({ of: 'tail', r: [0.080, 0.088], end: [0, 0.30, -0.36, 0.022], paint: fluff, melt: 0.04, meltEnd: 0.01, tag: 'tail' });
  c.mark(gold, (x, y, z) => { const s = z * 0.85 + y * 0.53; return Math.min(Math.abs(s + 0.022) - 0.016, Math.abs(s + 0.085) - 0.015, s + 0.135); }, { tag: 'tail' });
  c.mark(face, 'blob', { at: [0, 0.60, 0.15], size: [0.088, 0.185, 0.12], on: fluff, tag: 'body' });
  // Ruff: tufts all the way round
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2, s = Math.sin(a), k = Math.cos(a);
    c.limb({ points: [[s * 0.055, 0.895, k * 0.055, 0.052], [s * 0.125, 0.862, k * 0.118, 0.050], [s * 0.185, 0.795, k * 0.172, 0.010]], bones: ['neck', 'chest', null], paint: cream, melt: 0.022, meltEnd: 0.004 });
  }
  c.both(() => {
    c.limb({ of: 'leg*', r: [0.088, 0.062, 0.050], paint: fluff, melt: 0.045, tag: 'leg*' });
    c.foot({ paint: dark, size: [0.072, 0.085, 0.205], toes: 1, turn: 12 });
    c.mark(dark, 'half', { at: [0, 0.205, 0], out: [0, 1, 0.1], tag: 'leg*' });
    c.ring({ at: [0.101, 0.212, 0.014], R: 0.050, r: [0.021, 0.024], bone: 'knee*', paint: cream, melt: 0.008 });
    c.limb({ of: 'arm*', r: [0.058, 0.048, 0.044], paint: fluff, melt: 0.04, tag: 'arm*' });
    c.hand({ paint: dark, size: 0.95, fingers: 3 });
    c.mark(dark, 'half', { at: [0.335, 0.565, 0.03], out: [-0.54, 0.80, -0.25], tag: 'arm*' });
  });

  // Head
  c.blob({ at: [0, 1.255, 0.0], size: [0.285, 0.262, 0.258], egg: 0.14, bone: 'head', paint: fluff, melt: 0.05, detail: 1.3, tag: 'head' });
  c.both(() => c.blob({ at: [0.145, 1.155, 0.085], size: [0.125, 0.095, 0.105], bone: 'head', paint: fluff, melt: 0.06, detail: 1.4, tag: 'head' }));
  c.tufts({ at: [[0, 1.49, 0.07], [0.05, 1.49, 0.03], [-0.05, 1.485, 0.04]], dir: [[0.1, 0.7, 0.7], [0.6, 0.9, 0.3], [-0.6, 0.9, 0.3]], r: 0.045, long: 0.12, paint: fluff, bone: 'head', tag: 'head' });
  c.both(() => {
    c.mark(face, 'blob', { at: [0.105, 1.245, 0.22], size: [0.150, 0.165, 0.17], rot: [0, 0, -14], on: fluff, tag: 'head' });
    c.mark(blush, 'blob', { at: [0.198, 1.140, 0.18], size: [0.048, 0.032, 0.09], on: face, tag: 'head' });
    c.eye({ at: [0.118, 1.265, 0.196], size: [0.092, 0.116, 0.066], look: [16, 1], roll: -5 });
    // Feelers: they curl outwards, a ball at the end
    c.limb({ points: [[0.080, 1.475, 0.045, 0.024], [0.100, 1.60, 0.05, 0.017], [0.150, 1.72, 0.055, 0.016], [0.225, 1.775, 0.06, 0.017]], bones: ['antenna*', null, null, null], paint: dark, melt: 0.014, meltEnd: 0.004 });
    c.blob({ at: [0.250, 1.772, 0.062], size: 0.042, bone: 'antenna*', paint: gold, melt: 0.006, detail: 2 });
  });
  c.mark(face, 'blob', { at: [0, 1.13, 0.22], size: [0.15, 0.10, 0.17], on: fluff, tag: 'head' });
  c.blob({ at: [0, 1.182, 0.256], size: [0.026, 0.018, 0.018], bone: 'head', paint: nose, melt: 0.004, detail: 1.6, rigid: true });
  c.carve('limb', { points: [[-0.082, 1.142, 0.226, 0.008], [-0.045, 1.113, 0.226, 0.020], [0, 1.103, 0.226, 0.026], [0.045, 1.113, 0.226, 0.020], [0.082, 1.142, 0.226, 0.008]], paint: mouth, melt: 0.007, detail: 2 });
  c.blob({ at: [0, 1.092, 0.194], size: [0.028, 0.012, 0.018], bone: 'head', paint: tongue, melt: 0.003, detail: 1.5 });
  // A daisy at one feeler
  c.layer('flower', () => {
    const at = [-0.165, 1.452, 0.115], n = V.norm([-0.42, 0.62, 0.62]), a = V.norm(V.cross([0, 1, 0], n)), b = V.cross(n, a);
    for (let i = 0; i < 5; i++) { const w = i / 5 * Math.PI * 2, d = V.add(V.mul(a, Math.sin(w)), V.mul(b, Math.cos(w))), p = V.add(at, V.mul(d, 0.026)), q = V.add(at, V.mul(d, 0.056)); c.limb({ points: [[...p, 0.020], [...V.add(q, V.mul(n, 0.006)), 0.027]], flat: [n, 0.6], bone: 'head', paint: petal, melt: 0.004 }); }
    c.blob({ at: V.add(at, V.mul(n, 0.016)), size: 0.026, bone: 'head', paint: gold, melt: 0.002 });
  }, 0.010);

  // Wings: dark edges with light dots, two dark veins, an eye on each hind wing
  c.layer('wings', () => c.both(side => {
    const vein = (P, u, v, r = 0.0085) => { const l = Math.hypot(u, v); return (x, y, z) => { const [a, b] = P.on(x, y, z), t = (a * u + b * v) / l; return t < 0.1 ? 1 : Math.abs(a * v - b * u) / l - r; }; };
    const spot = (P, u, v, r) => (x, y, z) => { const [a, b] = P.on(x, y, z); return Math.hypot(a - u, b - v) - r; };
    c.part('wing', { of: H, thick: 0.012, joints: 0.3, side, bone: 'wing*3', paint: hind, tag: 'hind*', melt: 0.004 });
    c.part('wing', { of: F, thick: 0.012, joints: 0.34, side, bones: ['wing*1', 'wing*2', null], paint: fore, tag: 'fore*', melt: 0.004 });
    c.mark(edge, vein(F, 0.40, 0.44), { tag: 'fore*' }); c.mark(edge, vein(F, 0.54, 0.24), { tag: 'fore*' });
    c.mark(edge, vein(H, 0.42, -0.10), { tag: 'hind*' });
    c.mark(edge, (x, y, z) => { const [u, v] = F.on(x, y, z); return -F.edge(u, v) - 0.020 - 0.045 * clamp((u - 0.15) / 0.3, 0, 1); }, { tag: 'fore*' });
    c.mark(edge, (x, y, z) => { const [u, v] = H.on(x, y, z); return -H.edge(u, v) - 0.018 - 0.022 * clamp((u - 0.1) / 0.2, 0, 1); }, { tag: 'hind*' });
    for (const [u, v, r] of [[0.555, 0.545, 0.026], [0.578, 0.440, 0.020], [0.533, 0.325, 0.018], [0.485, 0.205, 0.016]]) c.mark(dot, spot(F, u, v, r), { tag: 'fore*' });
    c.mark(gold, spot(H, 0.305, -0.235, 0.070), { tag: 'hind*' }); c.mark(edge, spot(H, 0.305, -0.235, 0.046), { tag: 'hind*' }); c.mark(blue, spot(H, 0.312, -0.228, 0.026), { tag: 'hind*' });
  }), 0.0115);
};
