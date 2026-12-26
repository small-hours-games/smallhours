// The tiger: a sprinter. Long legs, narrow waist, sharp stripes everywhere, a headband with ends that fly, blue shorts.
const near = (list, v, w) => { let d = 1e3; for (const y of list) d = Math.min(d, Math.abs(v - y) - w); return d; };

export default c => {
  const coat = c.paint('#ff8a1f', 'fur', { fade: { to: '#ee6a10', from: [0, 1.0, 0], until: [0, 0.3, 0] } }), white = c.paint('#fff6ea', 'fur'), stripe = c.paint('#2a1a2b', 'fur'), inner = c.paint('#ffd0b0', 'fur');
  const nose = c.paint('#e8607a', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth');
  const band = c.paint('#13b8a6', 'cloth'), shorts = c.paint('#2456d6', 'cloth'), trim = c.paint('#f7f9ff', 'cloth');

  c.about({
    name: 'Tiger', iris: '#f2c12e', lid: '#f58322', pupil: 0.29, irisSize: 0.60, slit: 1.15,
    moves: { squat: 0.35, stride: 0.36, lift: 0.20, tempo: 1.08, bounce: 0.055, sway: 0.045, yaw: 0.24, lean: 0.32, arms: 1.0, elbow: 1.5, wag: 0.30, soft: 1.1, jump: 0.46, idle: 1.2, hang: 0.30, cheer: 1.5, glad: [0, 1, 2], sad: [2, 0, 1] },
  });
  c.skeleton({
    hips: [0, 0.57, 0], spine: [0, 0.69, 0], chest: [0, 0.84, 0], neck: [0, 0.99, 0], head: [0, 1.07, 0.01], jaw: [0, 1.19, 0.14],
    arm: [[0.195, 0.92, 0], [0.33, 0.745, -0.005], [0.425, 0.57, 0.05]], leg: [[0.098, 0.52, 0], [0.12, 0.30, 0.025], [0.128, 0.085, -0.02]],
    ear: [0.19, 1.54, -0.01], tail: [[0, 0.56, -0.11], [0, 0.42, -0.34], [0, 0.62, -0.55]],
  });

  c.limb({ points: [[0, 0.55, 0, 0.128], [0, 0.68, 0.005, 0.118], [0, 0.84, 0, 0.152], [0, 1.0, 0, 0.112]], bones: ['hips', 'spine', 'chest', 'neck'], paint: coat, tag: 'torso' });
  c.blob({ at: [0, 0.875, 0.005], size: [0.215, 0.105, 0.140], bone: 'chest', paint: coat, tag: 'torso', melt: 0.06 });
  c.both(() => {
    // the top of the leg still belongs to the hips: the seat does not fold when a knee comes up
    c.limb({ points: [[0.080, 0.565, 0, 0.098], [0.100, 0.465, 0.003, 0.106], [0.12, 0.30, 0.025, 0.076], [0.128, 0.085, -0.02, 0.054]], bones: ['hips', 'leg*', 'knee*', 'foot*'], paint: coat, melt: 0.04, tag: 'leg*' });
    c.blob({ at: [0.125, 0.225, -0.012], size: [0.066, 0.085, 0.068], bone: 'knee*', paint: coat, melt: 0.04, tag: 'leg*' });
    c.foot({ paint: white, size: [0.080, 0.082, 0.25], toes: 3, turn: 9 });
    c.limb({ of: 'arm*', r: [0.088, 0.064, 0.050], paint: coat, melt: 0.045, tag: 'arm*' });
    c.hand({ paint: white, size: 1.06, fingers: 3 });
    // Stripes: wedges from outside inwards
    c.mark(stripe, (x, y, z) => { const t = (x - 0.195) * 0.61 - (y - 0.92) * 0.79, side = (x - 0.33) * 0.79 + (y - 0.745) * 0.61; return near([0.085, 0.165, 0.245, 0.315], t - z * 0.10, 0.016 * Math.min(1, 0.95 + side * 11)); }, { tag: 'arm*' });
    c.mark(stripe, (x, y, z) => near([0.165, 0.245, 0.325], y + z * 0.12, 0.017 * Math.min(1, 0.75 + (x - 0.12) * 11 - z * 5)), { tag: 'leg*' });
  });
  c.mark(white, 'blob', { at: [0, 0.76, 0.14], size: [0.098, 0.21, 0.12], tag: 'torso' });
  c.mark(stripe, (x, y, z) => near([0.73, 0.81, 0.89], y - Math.abs(x) * 0.25 + (z < 0 ? 0.02 : 0), 0.018 * Math.min(1, 0.75 - z * 7)), { on: coat, tag: 'torso' });

  c.limb({ of: 'tail', r: [0.052, 0.046, 0.048], end: [0, 0.92, -0.56, 0.040], paint: coat, melt: 0.04, meltEnd: 0.03, tag: 'tail' });
  c.mark(stripe, (x, y, z) => { const a = Math.atan2(y - 0.68, -z - 0.28); return a > 1.02 ? -1 : near([-2.0, -1.5, -1.0, -0.5, 0.0, 0.45], a, 0.10); }, { tag: 'tail' });

  // Head: broad, flat on top, cheeks with whiskers of fur
  c.blob({ at: [0, 1.325, 0], size: [0.292, 0.246, 0.250], egg: 0.12, bone: 'head', paint: coat, tag: 'head', melt: 0.04, detail: 1.3 });
  c.both(() => {
    c.limb({ points: [[0.16, 1.225, 0.06, 0.125], [0.235, 1.165, 0.03, 0.080], [0.275, 1.070, 0.01, 0.008]], bone: 'head', paint: coat, tag: 'head', melt: 0.06, meltEnd: 0.008, detail: 1.3 });
    c.limb({ points: [[0.20, 1.27, 0.01, 0.105], [0.285, 1.225, -0.01, 0.062], [0.335, 1.140, -0.03, 0.007]], bone: 'head', paint: coat, tag: 'head', melt: 0.05, meltEnd: 0.008 });
    c.limb({ points: [[0.185, 1.485, -0.015, 0.090], [0.222, 1.555, -0.02, 0.082], [0.232, 1.580, -0.02, 0.074]], bones: ['ear*', null, null], flat: [[0.25, 0, 1], 0.5], paint: coat, tag: 'ear*', melt: 0.035, meltEnd: 0.03, detail: 1.3 });
    c.carve('blob', { at: [0.230, 1.562, 0.052], size: [0.055, 0.056, 0.040], rot: [0, 14, -14], paint: inner, melt: 0.01, detail: 1.4 });
    c.mark(stripe, (x, y, z) => Math.max(z + 0.005, 1.545 - y), { tag: 'ear*' });
    c.eye({ at: [0.110, 1.345, 0.180], size: [0.080, 0.098, 0.062], look: [16, 2], roll: -9 });
    // White over the eyes and on the cheeks
    c.mark(white, 'blob', { at: [0.118, 1.415, 0.18], size: [0.072, 0.052, 0.10], rot: [0, 0, 12], tag: 'head' });
    c.mark(white, (x, y, z) => Math.max(y - 1.225 - Math.max(0, x - 0.17) * 0.35 + Math.max(0, 0.13 - z) * 1.05, -x), { tag: 'head', on: coat });
    // Three stripes round the side of the head: from a point behind, up over the side and down to a point on the cheek
    c.mark(stripe, (x, y, z) => { const a = Math.atan2(x, -z); let d = 1; [[1.125, 2.02], [1.215, 2.16], [1.305, 1.96]].forEach(([v, end]) => { d = Math.min(d, Math.abs(y - v - 0.075 * Math.sin(a)) - 0.022 * Math.min(1, (a - 0.16) * 2.2, (end - a) * 1.7)); }); return d; }, { tag: 'head' });
    // Forehead, over the band
    c.mark(stripe, (x, y, z) => Math.max(-0.06 - z, 1.50 - y, Math.abs(x - 0.075) - Math.min(0.017, (1.60 - y) * 0.3, (z + 0.06) * 0.2)), { tag: 'head' });
  });
  c.mark(stripe, (x, y, z) => Math.max(-0.10 - z, 1.50 - y, Math.abs(x) - Math.min(0.019, (z + 0.10) * 0.2)), { tag: 'head' });
  c.limb({ points: [[0, 1.36, 0.215, 0.045], [0, 1.30, 0.27, 0.058], [0, 1.262, 0.318, 0.052]], bone: 'head', paint: coat, melt: 0.04, detail: 1.8, tag: 'bridge' });
  c.both(() => c.blob({ at: [0.056, 1.222, 0.262], size: [0.090, 0.066, 0.082], bone: 'head', paint: white, melt: 0.022, detail: 2, tag: 'lip' }));
  c.mouth({ skin: white, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.144, 0.192], size: [0.116, 0.068, 0.108] }, line: [[0.120, 1.192, 0.252, 0.008], [0.067, 1.152, 0.290, 0.017], [0, 1.136, 0.304, 0.023]], tongue: { at: [0, 1.124, 0.276] } });
  c.limb({ points: [[-0.028, 1.272, 0.342, 0.021], [0, 1.264, 0.352, 0.026], [0.028, 1.272, 0.342, 0.021]], bone: 'head', paint: nose, melt: 0.006, rigid: true, detail: 1.8 });

  // Headband, knotted behind
  c.layer('band', () => {
    c.ring({ at: [0, 1.497, 0.020], R: [0.208, 0.180], r: [0.016, 0.030], rot: [9, 0, 0], bone: 'head', paint: band, melt: 0, detail: 1.2 });
    c.blob({ at: [0, 1.524, -0.170], size: [0.044, 0.036, 0.030], bone: 'head', paint: band, melt: 0.012 });
    for (const [x, l] of [[0.07, 1], [-0.06, 0.85]]) c.limb({ points: [[0, 1.522, -0.172, 0.024], [x * 0.6, 1.475, -0.240, 0.034], [x * 1.3, 1.36 + (1 - l) * 0.2, -0.300, 0.030]], bone: 'head', flat: [[0, 0.5, 1], 0.4], paint: band, melt: 0.01 });
  }, 0.009);
  // Shorts
  const cut = [['half', { at: [0, 0.660, 0], out: [0, 1, 0] }], ['half', { at: [0, 0.375, 0], out: [0, -1, 0] }]];
  c.sew({ paint: shorts, thick: 0.022, on: 'torso', clips: cut });
  c.both(() => c.sew({ paint: shorts, thick: 0.024, on: 'leg*', clips: cut, melt: 0.035 }));
  c.mark(trim, (x, y) => Math.min(0.632 - y, y - 0.398), { on: shorts });
};
