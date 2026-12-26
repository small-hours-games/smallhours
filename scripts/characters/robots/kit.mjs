// What all robots are made of: ball joints in sockets, tubes with cuffs, hands, boots, and a face of light on glass.
// Not a character of its own (build.mjs only looks in the folder above).
//
// Joints lie in the body layer, hard parts in the layer 'plates' and what sits on those in 'bits' (one layer for all
// makes ragged edges where parts meet), so nothing hard is ever bent: a tube's end is
// cut hollow round its ball and slides on it, however far the elbow turns.
//
// The face is made of small lamps, one bone each. SH.robotMoves (public/js/avatar-3d.js) shows the ones the mood
// asks for and folds the rest away; without it they would all shine at once.
import { V } from '../lib.mjs';

/**
 * A plate standing up, seen from the front: size [half width, half height, half thickness], round: its corners seen from the
 * front, edge: how soft its rim is, tilt: degrees, low: how much narrower the bottom is (0.2: a fifth), bulge: how far its
 * front swells forward (metres). Use it as c.part(plate({...}), { bone, paint, ... }).
 */
export function plate({ at: [x0, y0, z0], size: [w, h, t], round = 0.03, edge = 0.006, tilt = 0, low = 0, bulge = 0 }) {
  const a = tilt * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), r = Math.min(round, w, h);
  return (x, y, z) => {
    const ux = x - x0, uy = y - y0, v = -ux * sa + uy * ca, k = 1 - low * (0.5 - Math.max(-1, Math.min(1, v / h)) * 0.5), u = ux * ca + uy * sa, uz = z - z0 + bulge * ((u / w) ** 2 + (v / h) ** 2) * 0.5;
    const qx = Math.abs(u) - w * k + r, qy = Math.abs(v) - h + r, e = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r + edge, f = Math.abs(uz) - t + edge;
    return Math.hypot(Math.max(e, 0), Math.max(f, 0)) + Math.min(Math.max(e, f), 0) - edge;
  };
}
const along = (a, b, k) => V.add(a, V.mul(V.norm(V.sub(b, a)), k));

/** Adds the bones of the face; call after skeleton(). at: middle of the face on the glass; dx: from there to an eye. */
export function faceBones(c, { at: [x, y, z], dx, mouth, eyeZ = z }) {
  c.both(() => c.bone('eye*', 'head', [dx, y, eyeZ]));
  c.bone('glad', 'head', [x, y, eyeZ]);
  for (const n of ['smile', 'frown', 'oh']) c.bone(n, 'head', [x, mouth, z]);
}

/**
 * The lamps themselves. eye: half sizes [w, h]; round: corners (as big as the half size: a round eye); wide: half the mouth;
 * curve: how far its corners go up; line: half the thickness; light, core: paints; bars: a mouth of so many short bars.
 */
export function face(c, { at: [, y, z], dx, mouth, eyeZ = z, eye: [w, h], round, wide, curve, line = 0.009, light, core, bars = 0, zig = 0, glint = 0.45, tilt = 0 }) {
  const cell = 0.0042, flat = 0.0055;
  c.layer('eyes', () => c.both(() => {
    c.part(plate({ at: [dx, y, eyeZ], size: [w, h, flat], round, edge: 0.003, tilt }), { bone: 'eye*', paint: light, melt: 0, detail: 2.2, rigid: true, tag: 'eye*' });
    if (core !== undefined) c.mark(core, 'blob', { at: [dx - w * 0.30 * c.side, y + h * 0.34, eyeZ], size: [w * glint, h * glint, 0.05], tag: 'eye*' });
  }), cell);
  const o = { paint: light, melt: 0.002, rigid: true, detail: 2.3, flat: [[0, 0, 1], Math.min(1, 0.0068 / line)] };   // flat: a lamp thicker than 9 mm would hide the ones behind it
  c.layer('glad', () => c.both(() => c.limb({ ...o, points: [[dx - w * 1.02, y - h * 0.45, eyeZ, line * 1.05], [dx - w * 0.55, y + h * 0.42, eyeZ, line * 1.25], [dx + w * 0.55, y + h * 0.42, eyeZ, line * 1.25], [dx + w * 1.02, y - h * 0.45, eyeZ, line * 1.05]], bone: 'glad' })), cell);
  const bend = k => {
    if (bars) return () => { for (let i = 0; i < bars; i++) { const u = (i / (bars - 1) - 0.5) * 2, t = curve * (0.62 - 0.4 * Math.abs(u)); const at = mouth + k * curve * (u * u - 0.45); c.limb({ ...o, straight: true, points: [[u * wide, at - t, z, line], [u * wide, at + t, z, line]], bone: k > 0 ? 'smile' : 'frown' }); } };
    if (zig && k > 0) return () => { const P = [[-1, 0.35], [-0.62, 0.35], [-0.62, -1], [-0.22, -1], [-0.22, -0.2], [0.22, -0.2], [0.22, -1], [0.62, -1], [0.62, 0.35], [1, 0.35]]; c.limb({ ...o, straight: true, points: P.map(([u, v]) => [u * wide, mouth + v * zig, z, line]), bone: 'smile' }); };
    return () => c.limb({ ...o, points: [-1, -0.6, 0, 0.6, 1].map(u => [u * wide * (k < 0 ? 0.72 : 1), mouth + k * curve * (u * u - 0.5), z, line * (1.15 - 0.3 * u * u)]), bone: k > 0 ? 'smile' : 'frown' });
  };
  c.layer('smile', bend(1), cell);
  c.layer('frown', bend(-1), cell);
  c.layer('oh', () => c.ring({ paint: light, melt: 0, rigid: true, detail: 2, at: [0, mouth, z], R: [wide * 0.30, wide * 0.38], r: [line, 0.0065], rot: [90, 0, 0], bone: 'oh' }), cell);
}

/** Balls of the joints, hands: into the body layer. r: { shoulder, elbow, wrist, hip, knee, ankle } */
export function joints(c, { r, ball, hinge = ball, hand, size = 0.95, fingers = 3, long = 0.95 }) {
  c.both(() => {
    const put = (n, k, paint, detail = 1) => k && c.blob({ at: c.joint(n), size: k, bone: n, paint, melt: 0, rigid: true, detail });
    put('arm*', r.shoulder, ball); put('elbow*', r.elbow, hinge); put('leg*', r.hip, hinge); put('knee*', r.knee, ball); put('foot*', r.ankle, hinge, 0.8);
    c.hand({ paint: hand, size, fingers, long, spread: 1.04, melt: 0.007 });
  });
}

/** Tubes between the balls: into 'plates'. arm, leg: [r at the top, r at the bottom] of the upper and lower part. */
export function tubes(c, { r, upperArm, foreArm, thigh, shin, paint, low = paint, cuff, cuffPaint, straightEnd = 0.012 }) {
  c.both(() => {
    const J = n => c.joint(n), tube = (a, b, [r0, r1], bone, p, from, to) => c.limb({ straight: true, points: [[...along(J(a), J(b), from), r0], [...along(J(b), J(a), to), r1]], bone, paint: p, melt: 0, rigid: true });
    tube('arm*', 'elbow*', upperArm, 'arm*', paint, r.shoulder * 0.7, r.elbow * 0.7);
    tube('elbow*', 'hand*', foreArm, 'elbow*', low, r.elbow * 0.7, 0.02);
    tube('leg*', 'knee*', thigh, 'leg*', paint, r.hip * 0.7, r.knee * 0.7);
    tube('knee*', 'foot*', shin, 'knee*', low, r.knee * 0.7, 0.02);
    if (cuff) { const h = J('hand*'), e = J('elbow*'); c.limb({ straight: true, points: [[...along(h, e, 0.052), cuff * 0.93], [...along(h, e, straightEnd), cuff]], bone: 'elbow*', paint: cuffPaint, melt: 0.004, rigid: true, tag: 'cuff*' }); }
    for (const [n, k] of [['arm*', r.shoulder], ['elbow*', r.elbow], ['leg*', r.hip], ['knee*', r.knee]]) c.carve('blob', { at: J(n), size: k - 0.004, melt: 0.004 });
  });
}

/** A boot: half width, height, length; sole: a paint for the lowest 3 cm. */
export function boot(c, { size: [w, h, l], paint, sole, turn = 6, round = 0.035, tag = 'boot*', toe = 0.6 }) {
  c.both(() => {
    const [x, , z] = c.joint('foot*');
    c.box({ at: [x, h * 0.5 - 0.02, z + l * 0.16], size: [w, h * 0.5 + 0.02, l * 0.5], round, rot: [0, turn, 0], bone: 'foot*', paint, melt: 0, rigid: true, tag });
    c.blob({ at: [x + 0.01, h * 0.40, z + l * toe], size: [w * 0.98, h * 0.42, l * 0.24], bone: 'foot*', paint, melt: 0.03, rigid: true, tag });
    if (sole !== undefined) c.mark(sole, (px, y) => y - 0.028, { tag });
  });
}

/** A screw head on a front (rot: which way it looks). */
export const screw = (c, at, paint, bone, r = 0.013, rot = [90, 0, 0]) => c.can({ at, r, h: 0.008, round: 0.003, rot, bone, paint, melt: 0, rigid: true, detail: 0.6 });
/** Distance to a line of corners, flat in x and y: for letters and signs cut into the paint. */
export const stroke = (pts, r) => (x, y) => { let d = 9; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], bx = pts[i][0] - ax, by = pts[i][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by))); d = Math.min(d, Math.hypot(x - ax - bx * t, y - ay - by * t)); } return d - r; };

/** Signed distance to a closed outline [[u, v], ...]. */
function outline(P) {
  return (u, v) => {
    let d = 1e9, inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [ax, ay] = P[j], [bx, by] = P[i], ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey)));
      d = Math.min(d, Math.hypot(u - ax - ex * t, v - ay - ey * t));
      if (ay > v !== by > v && u < ax + (v - ay) / (by - ay) * ex) inside = !inside;
    }
    return inside ? -d : d;
  };
}
/** Something turned on a lathe round the y axis: pts [[radius, y], ...] from the bottom up; round: soft edges. */
export function lathe(pts, round = 0.008) {
  const d = outline([[-0.3, pts[0][1]], ...pts, [-0.3, pts.at(-1)[1]]].map(([r, y], i, l) => [Math.max(r - round, -0.3), y + (i < 2 ? round : i > l.length - 3 ? -round : 0)]));
  return (x, y, z) => d(Math.hypot(x, z), y) - round;
}
/** A flat fin standing out from the y axis: pts [[outwards, y], ...], half its thickness, and which way it points (degrees from the front, outwards). */
export function fin(pts, thick, way) {
  const d = outline(pts), s = Math.sin(way * Math.PI / 180), k = Math.cos(way * Math.PI / 180), e = 0.006;
  return (x, y, z) => { const a = d(x * s + z * k, y) + e, b = Math.abs(x * k - z * s) - thick + e; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - e; };
}

/** Lets the part added last bend upwards from bone to bone, between the heights [from, to]: a sleeve wider than it is long. */
export function bellows(c, bones, [from, to]) {
  const op = c.layerNow.ops.at(-1), n = bones.length - 1;
  op.along = (x, y) => 0.5 + (y - from) / (to - from) * n;
  op.joints = bones.map((b, i) => [i, b]); op.zone = bones.map(() => 0.5); op.last = n;
}
