// The unicorn: long legs, a proud neck, a soft blunt horse's nose, a twisted golden horn, and a mane and a tail like flowing water.
export default c => {
  const coat = c.paint('#fff1fa', 'fur', { fade: { to: '#f7b9e0', from: [0, 0.85, 0], until: [0, 0.2, 0] } }), palm = c.paint('#fbd0ea', 'fur'), snout = c.paint('#ffb9d6', 'fur'), inner = c.paint('#ff9cc8', 'fur');
  const hoof = c.paint('#7a45c9', 'horn'), gold = c.paint('#ffc02e', 'paint'), light = c.paint('#fff0a8', 'paint');
  const pink = c.paint('#ff4fa3', 'fur'), violet = c.paint('#8f4df0', 'fur'), sea = c.paint('#2cc8e6', 'fur');
  const dark = c.paint('#7d2a6d', 'wet'), mouth = c.paint('#7a1f4a', 'mouth'), tongue = c.paint('#ff7da6', 'mouth');

  c.about({
    name: 'Unicorn', iris: '#a45cf0', lid: '#f3b4da', pupil: 0.31, irisSize: 0.62, slit: 0.95,
    moves: { stride: 0.36, lift: 0.21, tempo: 0.95, bounce: 0.065, sway: 0.045, lean: 0.17, yaw: 0.17, wag: 0.30, soft: 1.35, jump: 0.46, hang: 0.34, cheer: 1.35, toe: 0.8 },
  });
  c.skeleton({
    hips: [0, 0.57, 0], spine: [0, 0.69, 0], chest: [0, 0.82, 0], neck: [0, 0.96, 0], head: [0, 1.11, 0.01], jaw: [0, 1.18, 0.12],
    arm: [[0.155, 0.90, 0], [0.295, 0.73, -0.005], [0.395, 0.56, 0.05]], leg: [[0.095, 0.51, 0], [0.115, 0.30, 0.03], [0.12, 0.115, -0.02]],
    ear: [0.145, 1.52, -0.01], tail: [[0, 0.56, -0.12], [0, 0.60, -0.29], [0, 0.42, -0.42]],
  });

  // Body: a deep chest, a small waist
  c.limb({ points: [[0, 0.535, -0.01, 0.142], [0, 0.68, 0.0, 0.126], [0, 0.82, 0.008, 0.138], [0, 0.97, 0, 0.090], [0, 1.12, 0.0, 0.092]], bones: ['hips', 'spine', 'chest', 'neck', 'head'], paint: coat, tag: 'torso' });
  c.both(() => {
    c.limb({ of: 'leg*', r: [0.105, 0.066, 0.052], paint: coat, melt: 0.05, tag: 'leg*' });
    // Hooves under a skirt of long hair
    c.can({ at: [0.122, 0.052, 0.018], r: 0.098, r2: 0.070, h: 0.062, round: 0.018, rot: [-6, 0, 0], bone: 'foot*', paint: hoof, melt: 0.004, detail: 1.2 });
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + 0.45, s = Math.sin(a), k = Math.cos(a);
      c.limb({ points: [[0.12 + s * 0.022, 0.175, -0.008 + k * 0.022, 0.034], [0.12 + s * 0.064, 0.125, 0.0 + k * 0.064, 0.030], [0.12 + s * 0.108, 0.072, 0.008 + k * 0.108, 0.006]], bones: ['foot*', null, null], paint: coat, melt: 0.02, meltEnd: 0.003 });
    }
    c.limb({ of: 'arm*', r: [0.066, 0.052, 0.045], paint: coat, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: palm, size: 1.05, fingers: 2, long: 0.95, spread: 0.95 });
    const h = c.joint('hand*'), e = c.joint('elbow*'), d = [h[0] - e[0], h[1] - e[1], h[2] - e[2]].map(v => v / 0.203);
    c.mark(hoof, 'half', { at: [h[0] + d[0] * 0.125, h[1] + d[1] * 0.125, h[2] + d[2] * 0.125], out: d.map(v => -v), on: palm });
  });
  c.tufts({ at: [[0, 0.88, 0.105], [-0.05, 0.89, 0.09], [0.05, 0.89, 0.09]], dir: [[0, -0.8, 0.6], [-0.35, -0.8, 0.5], [0.35, -0.8, 0.5]], r: 0.042, long: 0.12, paint: coat, bone: 'chest' });

  // Head
  c.blob({ at: [0, 1.345, -0.005], size: [0.252, 0.238, 0.238], bone: 'head', paint: coat, tag: 'head', melt: 0.06, detail: 1.3 });
  c.both(() => {
    c.blob({ at: [0.125, 1.245, 0.05], size: [0.125, 0.115, 0.13], bone: 'head', paint: coat, tag: 'head', melt: 0.06, detail: 1.2 });
    c.limb({ points: [[0.140, 1.50, -0.01, 0.062], [0.190, 1.62, -0.012, 0.070], [0.225, 1.765, 0.0, 0.007]], bones: ['ear*', null, null], flat: [[0.35, 0, 1], 0.46], paint: coat, tag: 'head', melt: 0.04, meltEnd: 0.006, detail: 1.4 });
    c.carve('limb', { points: [[0.168, 1.572, 0.050, 0.036], [0.192, 1.63, 0.050, 0.048], [0.215, 1.72, 0.035, 0.005]], flat: [[0.35, 0, 1], 0.6], paint: inner, melt: 0.01, detail: 1.5 });
    c.eye({ at: [0.128, 1.372, 0.162], size: [0.088, 0.110, 0.066], look: [21, 2], roll: -5 });
  });
  // The nose: long, blunt and soft
  c.limb({ points: [[0, 1.275, 0.13, 0.135], [0, 1.225, 0.245, 0.108], [0, 1.200, 0.318, 0.100]], bone: 'head', paint: coat, melt: 0.06, detail: 2, tag: 'muzzle' });
  c.both(() => c.blob({ at: [0.052, 1.212, 0.345], size: [0.062, 0.066, 0.062], bone: 'head', paint: coat, melt: 0.03, detail: 2, tag: 'muzzle' }));
  c.mark(snout, (x, y, z) => 0.272 + 0.030 * Math.cos(x * 22) - z + (y - 1.2) * 0.35, { on: coat, tag: 'muzzle' });
  c.both(() => c.carve('blob', { at: [0.058, 1.243, 0.402], size: [0.017, 0.024, 0.026], rot: [0, 25, -28], paint: dark, melt: 0.008, detail: 2 }));
  // The lower lip melts into the cheeks; the smile is cut in after it
  c.limb({ points: [[0, 1.150, 0.10, 0.095], [0, 1.118, 0.21, 0.080], [0, 1.105, 0.290, 0.066]], bones: ['jaw', null, null], paint: coat, melt: 0.035, detail: 1.8, tag: 'chin' });
  c.carve('limb', { points: [[-0.128, 1.196, 0.225, 0.008], [-0.088, 1.146, 0.310, 0.016], [0, 1.120, 0.366, 0.022], [0.088, 1.146, 0.310, 0.016], [0.128, 1.196, 0.225, 0.008]], paint: mouth, melt: 0.006, detail: 2.2 });
  c.blob({ at: [0, 1.110, 0.332], size: [0.036, 0.012, 0.024], bone: 'jaw', paint: tongue, melt: 0.003, detail: 1.5 });
  c.mark(snout, 'half', { at: [0, 1.1, 0.245], out: [0, 0, -1], on: coat, tag: 'chin' });

  // The horn: a cone with a twist. u runs up along it, s round it.
  const base = [0, 1.535, 0.125], dir = [0, 0.905, 0.425], L = 0.36;
  const horn = (x, y, z) => {
    y -= base[1]; z -= base[2];
    const u = y * dir[1] + z * dir[2], v = y * dir[2] - z * dir[1], a = Math.atan2(v, x), k = Math.min(1, Math.max(0, u / L));
    const r = 0.055 * (1 - k) + 0.005;
    return Math.max((Math.hypot(x, v) - r * (1 + 0.16 * Math.cos(2 * a - u * 40))) * 0.8, u - L, -u - 0.04);
  };
  c.layer('horn', () => {
    c.part(horn, { bone: 'head', paint: gold, melt: 0, rigid: true, detail: 2.2 });
    c.mark(light, (x, y, z) => { const v = (y - base[1]) * dir[2] - (z - base[2]) * dir[1], u = (y - base[1]) * dir[1] + (z - base[2]) * dir[2]; return 0.35 - Math.cos(2 * Math.atan2(v, x) - u * 40); });
  }, 0.0065);

  // Mane and tail: locks that lie beside each other and end in curls. tail4 lets the ends of the mane swing.
  const lock = (paint, bones, ...points) => c.limb({ points, bones, paint, melt: 0.010, meltEnd: 0.003 });
  c.layer('tail', () => {
    const t = ['tail1', 'tail2', 'tail3', null, null];
    lock(violet, t, [0, 0.555, -0.11, 0.045], [0, 0.625, -0.27, 0.085], [0, 0.44, -0.40, 0.100], [0.0, 0.24, -0.42, 0.075], [0.0, 0.11, -0.53, 0.008]);
    lock(pink, t, [0.02, 0.565, -0.11, 0.035], [0.055, 0.640, -0.26, 0.066], [0.095, 0.45, -0.38, 0.076], [0.115, 0.29, -0.37, 0.055], [0.205, 0.20, -0.43, 0.007]);
    lock(sea, t, [-0.02, 0.565, -0.11, 0.035], [-0.055, 0.640, -0.26, 0.062], [-0.095, 0.43, -0.39, 0.074], [-0.105, 0.25, -0.40, 0.056], [-0.19, 0.14, -0.48, 0.007]);
    lock(pink, t, [0, 0.575, -0.12, 0.030], [-0.01, 0.675, -0.29, 0.052], [0.0, 0.48, -0.475, 0.060], [-0.03, 0.31, -0.50, 0.046], [-0.07, 0.24, -0.62, 0.006]);
  }, 0.0115);
  c.bone('tail4', 'head', [0, 1.33, -0.20]);
  c.layer('mane', () => {
    const b = ['head', null, 'tail4', null, null];
    lock(violet, b, [0, 1.555, -0.02, 0.070], [0.0, 1.50, -0.20, 0.090], [0, 1.27, -0.265, 0.105], [0.0, 1.05, -0.235, 0.082], [0.02, 0.86, -0.29, 0.007]);
    lock(pink, b, [0.05, 1.560, -0.02, 0.058], [0.10, 1.49, -0.165, 0.080], [0.125, 1.27, -0.215, 0.090], [0.135, 1.07, -0.17, 0.066], [0.215, 0.925, -0.215, 0.007]);
    lock(sea, b, [-0.05, 1.560, -0.02, 0.058], [-0.10, 1.49, -0.165, 0.080], [-0.125, 1.25, -0.215, 0.088], [-0.125, 1.04, -0.18, 0.068], [-0.205, 0.89, -0.21, 0.007]);
    // Forelock: parts round the horn and falls to one side
    lock(pink, ['head'], [0.02, 1.585, -0.03, 0.062], [0.075, 1.605, 0.085, 0.052], [0.165, 1.545, 0.155, 0.036], [0.238, 1.455, 0.142, 0.006]);
    lock(sea, ['head'], [-0.01, 1.585, -0.03, 0.062], [-0.065, 1.605, 0.080, 0.052], [-0.140, 1.560, 0.145, 0.034], [-0.200, 1.505, 0.150, 0.006]);
    lock(violet, ['head'], [0, 1.590, -0.05, 0.060], [0.0, 1.635, 0.03, 0.046], [0.045, 1.625, 0.115, 0.026], [0.085, 1.575, 0.165, 0.006]);
  }, 0.0115);
};
