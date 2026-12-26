// The hedgehog: short and stout, a cream face with a turned-up pointed nose, and a big coat of spikes with an apple on it.
export default c => {
  const face = c.paint('#ffe7c4', 'fur'), belly = c.paint('#ffedcf', 'fur'), limb = c.paint('#c98a56', 'fur'), paw = c.paint('#8a5232', 'fur');
  const coat = c.paint('#5a3020', 'fur'), spike = c.paint('#6b3a24', 'horn'), tip = c.paint('#ffdca0', 'horn'), inner = c.paint('#f3a48c', 'fur'), blush = c.paint('#ffb59a', 'fur');
  const nose = c.paint('#23141a', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth');
  const apple = c.paint('#e8262e', 'paint'), stalk = c.paint('#5b3a1e', 'plain'), leaf = c.paint('#58c13c', 'plain');
  const cloth = c.paint('#ffbe2a', 'cloth');

  c.about({
    name: 'Hedgehog', iris: '#a8622a', lid: '#efc99a', pupil: 0.33, irisSize: 0.62,
    moves: { stride: 0.20, lift: 0.12, tempo: 1.22, bounce: 0.045, sway: 0.10, lean: 0.26, yaw: 0.24, arms: 0.75, elbow: 1.2, soft: 0.8, jump: 0.34, idle: 0.9, hang: 0.26, cheer: 1.35 },
  });
  c.skeleton({
    hips: [0, 0.42, 0], spine: [0, 0.57, 0], chest: [0, 0.73, 0], neck: [0, 0.90, 0], head: [0, 0.99, 0.01], jaw: [0, 1.125, 0.15],
    arm: [[0.225, 0.815, 0.04], [0.360, 0.670, 0.05], [0.440, 0.525, 0.10]], leg: [[0.115, 0.36, 0.01], [0.135, 0.215, 0.035], [0.14, 0.08, 0.0]], ear: [0.215, 1.405, 0.03],
  });

  // Body
  c.limb({ points: [[0, 0.44, 0.02, 0.222], [0, 0.57, 0.035, 0.248], [0, 0.74, 0.015, 0.222], [0, 0.93, 0.01, 0.175]], bones: ['hips', 'spine', 'chest', 'neck'], paint: limb, tag: 'torso' });
  c.mark(belly, 'limb', { points: [[0, 0.50, 0.20, 0.17], [0, 0.66, 0.20, 0.185], [0, 0.86, 0.17, 0.140]], on: limb, tag: 'torso' });
  c.both(() => {
    c.limb({ of: 'leg*', r: [0.108, 0.080, 0.058], paint: limb, melt: 0.05, tag: 'leg*' });
    c.foot({ paint: paw, size: [0.080, 0.082, 0.22], toes: 3, turn: 14 });
    c.limb({ of: 'arm*', r: [0.068, 0.058, 0.050], paint: limb, melt: 0.045, tag: 'arm*' });
    c.hand({ paint: paw, size: 0.98, fingers: 3, long: 0.85 });
  });

  // Head: a wide face that runs out into the nose
  c.blob({ at: [0, 1.225, 0.015], size: [0.272, 0.232, 0.235], egg: 0.1, bone: 'head', paint: face, tag: 'head', melt: 0.05, detail: 1.3 });
  c.both(() => {
    c.blob({ at: [0.150, 1.150, 0.095], size: [0.120, 0.095, 0.105], bone: 'head', paint: face, tag: 'head', melt: 0.06, detail: 1.3 });
    c.mark(blush, 'blob', { at: [0.205, 1.155, 0.19], size: [0.045, 0.030, 0.09], tag: 'head' });
    c.eye({ at: [0.106, 1.262, 0.186], size: [0.082, 0.104, 0.064], look: [15, 2], roll: -4 });
  });
  c.limb({ points: [[0, 1.165, 0.17, 0.112], [0, 1.158, 0.275, 0.070], [0, 1.182, 0.365, 0.036]], bone: 'head', paint: face, melt: 0.07, detail: 2, tag: 'muzzle' });
  c.blob({ at: [0, 1.204, 0.398], size: [0.046, 0.040, 0.038], bone: 'head', paint: nose, melt: 0.005, rigid: true, detail: 1.8 });
  c.mouth({ skin: face, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.085, 0.150], size: [0.105, 0.062, 0.105], melt: 0.04 }, line: [[0.118, 1.142, 0.192, 0.008], [0.066, 1.098, 0.238, 0.018], [0, 1.080, 0.256, 0.024]], tongue: { at: [0, 1.067, 0.230], size: [0.038, 0.012, 0.022] } });
  c.both(() => {
    c.blob({ at: [0.232, 1.425, 0.055], size: [0.074, 0.078, 0.034], rot: [0, 30, 0], bone: 'ear*', paint: limb, melt: 0.02, detail: 1.3 });
    c.carve('blob', { at: [0.250, 1.425, 0.095], size: [0.044, 0.048, 0.026], rot: [0, 30, 0], paint: inner, melt: 0.008, detail: 1.4 });
  });

  // The coat: two humps, and spikes over them that lie backwards and down. Placed on a spiral, so they never line up.
  const tips = [];
  const hump = (at, size, n, keep, bone, sweep, long, r) => {
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996, q = Math.sqrt(1 - y * y), u = [Math.cos(a) * q, y, Math.sin(a) * q];
      const p = u.map((v, k) => at[k] + v * size[k] * 0.94);
      if (!keep(...p)) continue;
      const m = u.map((v, k) => v / size[k]), l = Math.hypot(...m), d = m.map((v, k) => v / l + sweep[k]), e = Math.hypot(...d), t = d.map(v => v / e * long);
      c.limb({ points: [[...p, r], [p[0] + t[0] * 0.55, p[1] + t[1] * 0.55, p[2] + t[2] * 0.55, r * 0.66], [p[0] + t[0], p[1] + t[1], p[2] + t[2], 0.005]], straight: true, bone: bone(p), paint: spike, detail: 0.6, melt: 0.016, meltEnd: 0.003 });
      tips.push([p, t.map(v => v / long), long]);
    }
  };
  c.layer('coat', () => {
    c.blob({ at: [0, 1.270, -0.055], size: [0.300, 0.250, 0.245], bone: 'head', paint: coat, melt: 0 });
    c.blob({ at: [0, 0.690, -0.100], size: [0.268, 0.335, 0.205], bone: 'chest', paint: coat, melt: 0.05 });
    c.blob({ at: [0, 0.520, -0.095], size: [0.255, 0.230, 0.200], bone: 'hips', paint: coat, melt: 0.10 });
    // The face looks out of it, the front stays free
    c.carve((x, y, z) => Math.max(0.055 + Math.abs(x) * 0.12 - z, y - 1.435 + x * x * 1.6), { melt: 0.02 });
    c.carve((x, y, z) => Math.max(0.005 - z, y - 1.02), { melt: 0.02 });
    hump([0, 1.270, -0.055], [0.300, 0.250, 0.245], 62, (x, y, z) => y > 1.08 && z < 0.12 && (y > 1.40 || z < 0.0), () => 'head', [0, 0.10, -0.75], 0.165, 0.044);
    hump([0, 0.660, -0.100], [0.268, 0.350, 0.205], 64, (x, y, z) => y < 0.95 && y > 0.36 && z < -0.05, p => p[1] > 0.62 ? 'chest' : 'hips', [0, -0.55, -0.35], 0.165, 0.048);
    c.mark(tip, (x, y, z) => { let m = 1; for (const [p, d, l] of tips) { const a = x - p[0], b = y - p[1], e = z - p[2], u = a * d[0] + b * d[1] + e * d[2]; m = Math.min(m, Math.max(l * 0.60 - u, Math.hypot(a - u * d[0], b - u * d[1], e - u * d[2]) - 0.03)); } return m; });
  }, 0.0115);
  // A neckerchief, tied in front
  c.layer('cloth', () => {
    c.ring({ at: [0, 0.965, 0.012], R: [0.172, 0.166], r: [0.032, 0.036], rot: [10, 0, 0], bone: 'neck', paint: cloth, melt: 0 });
    c.limb({ points: [[0, 0.945, 0.180, 0.096], [0, 0.875, 0.216, 0.064], [0, 0.780, 0.252, 0.012]], bones: ['chest', null, null], flat: [[0, 0.35, 1], 0.30], paint: cloth, melt: 0.02, meltEnd: 0.01 });
  }, 0.0105);
  c.layer('apple', () => {
    c.blob({ at: [0.085, 0.86, -0.375], size: [0.085, 0.080, 0.085], egg: -0.15, bone: 'chest', paint: apple, melt: 0, rigid: true });
    c.limb({ points: [[0.085, 0.92, -0.375, 0.011], [0.092, 0.985, -0.385, 0.009]], bone: 'chest', paint: stalk, melt: 0.004 });
    c.limb({ points: [[0.092, 0.965, -0.383, 0.010], [0.140, 0.995, -0.395, 0.032], [0.190, 0.990, -0.405, 0.005]], flat: [[0, 0.8, 0.5], 0.4], bone: 'chest', paint: leaf, melt: 0.003 });
  }, 0.0095);
};
