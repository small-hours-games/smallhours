// The lion: a proud showman. Broad chest on narrow hips, a mane like a sun around the face, a crown a little askew, a short cape.
export default c => {
  const coat = c.paint('#f3aa3c', 'fur', { fade: { to: '#dd8526', from: [0, 0.9, 0], until: [0, 0.2, 0] } }), cream = c.paint('#fff0d2', 'fur');
  const mane = c.paint('#b04a17', 'fur', { fade: { to: '#74260f', from: [0, 1.25, 0.10], until: [0, 1.15, -0.28] } }), dark = c.paint('#74260f', 'fur'), inner = c.paint('#ffc58a', 'fur');
  const nose = c.paint('#7a2b2b', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth');
  const gold = c.paint('#ffcf33', 'metal'), gem = c.paint('#e8305a', 'paint'), silk = c.paint('#6a35c9', 'cloth', { fade: { to: '#48208f', from: [0, 0.9, 0], until: [0, 0.5, 0] } });

  c.about({
    name: 'Lion', iris: '#58b04a', lid: '#e0952f', pupil: 0.31, irisSize: 0.60, slit: 1,
    moves: { stride: 0.31, lift: 0.15, tempo: 0.96, bounce: 0.05, sway: 0.08, yaw: 0.25, lean: 0.18, arms: 0.95, wag: 0.40, soft: 0.9, jump: 0.36, idle: 0.9, hang: 0.24, cheer: 1.4, glad: [1, 0, 2], sad: [0, 2, 1] },
  });
  c.skeleton({
    hips: [0, 0.50, 0], spine: [0, 0.64, 0], chest: [0, 0.80, 0], neck: [0, 0.96, 0], head: [0, 1.04, 0.01], jaw: [0, 1.17, 0.15],
    arm: [[0.225, 0.885, 0], [0.365, 0.715, -0.005], [0.455, 0.54, 0.05]], leg: [[0.10, 0.45, 0], [0.125, 0.26, 0.022], [0.135, 0.085, -0.02]],
    ear: [0.25, 1.50, 0.0], tail: [[0, 0.47, -0.12], [0, 0.34, -0.36], [0, 0.52, -0.58]],
  });

  // Body: a wedge
  c.limb({ points: [[0, 0.47, 0, 0.142], [0, 0.62, 0.005, 0.155], [0, 0.80, 0, 0.180], [0, 0.96, 0, 0.12]], bones: ['hips', 'spine', 'chest', 'neck'], paint: coat, tag: 'torso' });
  c.blob({ at: [0, 0.835, 0.01], size: [0.255, 0.130, 0.180], bone: 'chest', paint: coat, tag: 'torso', melt: 0.07 });
  c.both(() => {
    c.limb({ points: [[0.080, 0.50, 0, 0.115], [0.103, 0.405, 0.003, 0.118], [0.125, 0.26, 0.022, 0.082], [0.135, 0.085, -0.02, 0.064]], bones: ['hips', 'leg*', 'knee*', 'foot*'], paint: coat, melt: 0.05, tag: 'leg*' });
    c.foot({ paint: coat, size: [0.104, 0.100, 0.27], toes: 3, turn: 13 });
    c.limb({ of: 'arm*', r: [0.108, 0.076, 0.072], paint: coat, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: coat, size: 1.34, fingers: 3, long: 0.85 });
  });
  c.mark(cream, 'blob', { at: [0, 0.66, 0.18], size: [0.128, 0.225, 0.13], egg: -0.25, tag: 'torso' });

  // Tail with a brush
  c.limb({ of: 'tail', r: [0.045, 0.034, 0.034], end: [0, 0.74, -0.66, 0.034], paint: coat, melt: 0.04, tag: 'tail' });
  c.limb({ points: [[0, 0.70, -0.645, 0.05], [0, 0.81, -0.70, 0.088], [0, 0.99, -0.70, 0.008]], bone: 'tail3', paint: dark, melt: 0.02, meltEnd: 0.01 });
  c.tufts({ at: [[0.045, 0.80, -0.69], [-0.045, 0.80, -0.69], [0, 0.79, -0.73]], dir: [[0.45, 1, 0], [-0.45, 1, 0], [0, 0.9, -0.5]], r: 0.05, long: 0.15, paint: dark, bone: 'tail3', melt: 0.03 });

  // Mane: two wreaths of locks, the inner one lies over the outer
  c.blob({ at: [0, 1.29, -0.075], size: [0.335, 0.335, 0.235], bone: 'head', paint: mane, melt: 0.03, tag: 'mane' });
  const wreath = (n, off, R, z, dz, r, long) => {
    for (let i = 0; i < n; i++) {
      const a = (i + off) / n * Math.PI * 2, x = Math.sin(a), y = Math.cos(a), l = long * (1 + (y < -0.3 ? 0.25 : 0) - (y > 0.8 ? 0.15 : 0));
      const p = [x * R, 1.29 + y * R, z], q = [x * (R + l * 0.55) + 0.0, 1.29 + y * (R + l * 0.55) - l * 0.05, z + dz * 0.4], e = [x * (R + l) - y * l * 0.12, 1.29 + y * (R + l) - l * 0.16, z + dz];
      c.limb({ points: [[...p, r], [...q, r * 0.68], [...e, 0.006]], bone: 'head', paint: mane, melt: 0.025, meltEnd: 0.004, tag: 'mane', flat: [[0, 0, 1], 0.75] });
    }
  };
  wreath(13, 0.5, 0.27, 0.0, -0.05, 0.088, 0.21);
  wreath(11, 0, 0.21, -0.17, -0.07, 0.10, 0.20);
  // locks lying over each other on the back of the head
  for (const [y, xs] of [[1.46, [0, 0.13, -0.13]], [1.33, [0.075, -0.075, 0.22, -0.22]], [1.19, [0, 0.14, -0.14]]]) for (const x of xs) {
    const z = -0.075 - 0.235 * Math.sqrt(Math.max(0, 1 - (x / 0.335) ** 2 - ((y - 1.29) / 0.335) ** 2));
    c.limb({ points: [[x, y, z + 0.045, 0.070], [x * 1.08, y - 0.10, z - 0.010, 0.062], [x * 1.16, y - 0.215, z - 0.040, 0.008]], bone: 'head', paint: mane, melt: 0.018, meltEnd: 0.003, tag: 'mane' });
  }
  // down the back and onto the chest
  c.tufts({ at: [[0, 1.02, -0.17], [0.12, 1.03, -0.14], [-0.12, 1.03, -0.14]], dir: [[0, -1, -0.10], [0.2, -1, -0.05], [-0.2, -1, -0.05]], r: 0.10, long: 0.27, paint: mane, bone: 'chest', tag: 'mane' });
  c.tufts({ at: [[0, 1.0, 0.10], [0.10, 1.01, 0.08], [-0.10, 1.01, 0.08]], dir: [[0, -1, 0.32], [0.25, -1, 0.25], [-0.25, -1, 0.25]], r: 0.075, long: 0.21, paint: mane, bone: 'chest', tag: 'mane' });

  // Face
  c.blob({ at: [0, 1.295, 0.045], size: [0.248, 0.228, 0.205], egg: 0.08, bone: 'head', paint: coat, tag: 'head', melt: 0.012, detail: 1.4 });
  c.tufts({ at: [[0, 1.50, 0.07], [0.07, 1.495, 0.06], [-0.07, 1.495, 0.06]], dir: [[0.15, 0.55, 0.9], [0.7, 0.6, 0.7], [-0.6, 0.7, 0.7]], r: 0.06, long: 0.13, paint: mane, bone: 'head', melt: 0.02 });
  c.both(() => {
    c.blob({ at: [0.265, 1.505, 0.0], size: [0.082, 0.082, 0.045], rot: [0, 20, 0], bone: 'ear*', paint: coat, tag: 'ear', melt: 0.02, detail: 1.3 });
    c.carve('blob', { at: [0.275, 1.505, 0.052], size: [0.052, 0.052, 0.035], paint: inner, melt: 0.01, detail: 1.4 });
    c.limb({ points: [[0.075, 1.462, 0.205, 0.012], [0.120, 1.478, 0.185, 0.017], [0.172, 1.460, 0.150, 0.008]], bone: 'head', paint: dark, melt: 0.008, detail: 1.5 });
    c.eye({ at: [0.108, 1.335, 0.190], size: [0.078, 0.100, 0.062], look: [15, 2], roll: -5 });
  });
  // Broad nose, two round lips, a chin with a beard
  c.limb({ points: [[0, 1.345, 0.225, 0.050], [0, 1.29, 0.275, 0.056], [0, 1.255, 0.315, 0.052]], bone: 'head', paint: coat, melt: 0.04, detail: 1.8, tag: 'bridge' });
  c.both(() => c.blob({ at: [0.062, 1.205, 0.272], size: [0.084, 0.062, 0.082], bone: 'head', paint: cream, melt: 0.022, detail: 2, tag: 'lip' }));
  c.mouth({ skin: cream, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.126, 0.205], size: [0.108, 0.066, 0.108] }, line: [[0.120, 1.176, 0.262, 0.008], [0.068, 1.136, 0.300, 0.017], [0, 1.120, 0.315, 0.023]], tongue: { at: [0, 1.108, 0.288] } });
  c.limb({ points: [[0, 1.066, 0.255, 0.050], [0, 1.030, 0.268, 0.038], [0, 0.985, 0.262, 0.009]], bone: 'jaw', paint: mane, melt: 0.015, meltEnd: 0.004, detail: 1.5 });
  c.limb({ points: [[-0.036, 1.268, 0.352, 0.024], [0, 1.262, 0.362, 0.030], [0.036, 1.268, 0.352, 0.024]], bone: 'head', paint: nose, melt: 0.006, rigid: true, detail: 1.8 });
  c.limb({ points: [[0, 1.25, 0.358, 0.018], [0, 1.215, 0.345, 0.006]], bone: 'head', paint: nose, melt: 0.004, detail: 1.6 });

  // Cape
  c.layer('cape', () => {
    c.limb({ points: [[0, 0.99, -0.10, 0.15], [0, 0.80, -0.205, 0.195], [0, 0.60, -0.255, 0.235], [0, 0.44, -0.285, 0.26]], bones: ['chest', 'spine', 'hips', null], flat: [[0, 0.25, 1], 0.09], paint: silk, melt: 0 });
    // folds, and a straight hem
    for (const x of [-0.145, -0.05, 0.05, 0.145]) c.carve('limb', { points: [[x * 0.55, 0.86, -0.225, 0.004], [x * 0.9, 0.68, -0.268, 0.016], [x * 1.15, 0.46, -0.315, 0.026]], melt: 0.014 });
    c.carve((x, y) => y - 0.525 - 0.35 * x * x, { melt: 0.006 });
    c.mark(gold, (x, y) => y - 0.560 - 0.35 * x * x);
  }, 0.010);

  // Crown
  c.layer('crown', () => {
    const at = [0.07, 1.655, -0.03], tilt = -13 * Math.PI / 180;
    const P = (x, y, z) => [at[0] + x * Math.cos(tilt) - y * Math.sin(tilt), at[1] + x * Math.sin(tilt) + y * Math.cos(tilt), at[2] + z];
    c.can({ at, r: 0.098, r2: 0.112, h: 0.034, rot: [0, 0, -13], round: 0.01, bone: 'head', paint: gold, melt: 0, rigid: true });
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); c.limb({ points: [[...P(x * 0.092, 0.02, z * 0.092), 0.034], [...P(x * 0.118, 0.115, z * 0.118), 0.012]], bone: 'head', paint: gold, melt: 0.01, rigid: true }); }
    c.blob({ at: P(0, 0.0, 0.108), size: [0.024, 0.024, 0.016], bone: 'head', paint: gem, melt: 0, rigid: true });
  }, 0.009);
};
