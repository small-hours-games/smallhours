// The parrot: a loud green clown with a red forehead, a hooked beak, wings in three colours, a long tail and flying goggles.
export default c => {
  const green = c.paint('#22b04c', 'feather', { fade: { to: '#0f8a45', from: [0, 0.95, 0], until: [0, 0.35, 0] } }), lime = c.paint('#ffd935', 'feather', { fade: { to: '#8fdc3c', from: [0, 0.93, 0], until: [0, 0.55, 0] } });
  const red = c.paint('#f0352f', 'feather'), yellow = c.paint('#ffd02e', 'feather'), blue = c.paint('#1f6fe5', 'feather'), white = c.paint('#fff8ea', 'feather'), plume = c.paint('#ff5a2c', 'feather');
  const beak = c.paint('#ffb52e', 'horn', { fade: { to: '#ff8a1c', from: [0, 1.25, 0.3], until: [0, 1.10, 0.38] } }), under = c.paint('#5b3a2c', 'horn'), feet = c.paint('#8a7f8f', 'rubber'), claw = c.paint('#35303c', 'horn'), mouth = c.paint('#6d1a2c', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth');
  const strap = c.paint('#6b3f24', 'cloth'), brass = c.paint('#e8b44a', 'metal'), glass = c.paint('#7fe3ff', 'glass');

  c.about({
    name: 'Parrot', iris: '#ff9d1f', lid: '#f5ecd9', pupil: 0.27, irisSize: 0.58,
    moves: { stride: 0.22, lift: 0.13, tempo: 1.18, bounce: 0.07, sway: 0.13, yaw: 0.30, lean: 0.20, arms: 0.5, elbow: 0.6, hang: 0.24, flap: 0.8, jump: 0.42, idle: 1.5, soft: 1.1, wag: 0.35, head: 1.6, toe: 0.8, cheer: 1.5, glad: [0, 2, 1] },
  });
  c.skeleton({
    hips: [0, 0.46, -0.01], spine: [0, 0.60, 0.0], chest: [0, 0.78, 0.01], neck: [0, 0.95, 0.01], head: [0, 1.03, 0.01], jaw: [0, 1.155, 0.17],
    arm: [[0.235, 0.88, 0.0], [0.40, 0.73, -0.03], [0.505, 0.57, 0.03]], leg: [[0.115, 0.40, -0.01], [0.135, 0.235, 0.035], [0.14, 0.085, -0.01]],
    tail: [[0, 0.42, -0.19], [0, 0.29, -0.36], [0, 0.17, -0.53]],
  });

  c.bone('crest', 'head', [0, 1.48, -0.05]);
  c.both(() => c.bone('fingers*', 'hand*', [0.548, 0.505, 0.04]));

  // Body: a proud chest, narrow behind
  c.limb({ points: [[0, 0.44, -0.04, 0.172], [0, 0.60, 0.025, 0.236], [0, 0.79, 0.045, 0.216], [0, 0.97, 0.015, 0.175]], bones: ['hips', 'spine', 'chest', 'neck'], bend: 0.9, paint: green, tag: 'body' });
  c.blob({ at: [0, 1.255, 0.0], size: [0.262, 0.250, 0.245], bone: 'head', paint: green, melt: 0.10, detail: 1.3, tag: 'head' });
  c.both(() => c.blob({ at: [0.13, 1.165, 0.09], size: [0.125, 0.10, 0.10], bone: 'head', paint: green, melt: 0.06, detail: 1.4, tag: 'head' }));
  // Front: lime with a scalloped edge; the forehead red; round white cheeks
  c.mark(lime, (x, y, z) => Math.hypot(x / 0.185, (y - 0.72) / 0.33) - 1 + 0.03 * Math.cos(Math.atan2(x, y - 0.72) * 16) + (z < 0.04 ? 9 : 0), { on: green, tag: 'body' });
  c.mark(blue, (x, y, z) => y - 0.66 - 0.022 * Math.cos(x * 62) - Math.abs(x) * 0.35 + (z > -0.02 ? 9 : 0), { on: green, tag: 'body' });
  c.mark(red, (x, y, z) => 1.375 + Math.abs(x) * 0.2 - (z < 0 ? z * 0.55 : 0) - y, { on: green, tag: 'head' });
  c.both(() => c.mark(white, 'blob', { at: [0.125, 1.235, 0.17], size: [0.128, 0.150, 0.13], rot: [0, 0, -14], on: [green, red], tag: 'head' }));
  // Crest
  for (const [x, y, z, r, p] of [[0, 1.775, -0.15, 0.052, plume], [0.075, 1.70, -0.20, 0.046, yellow], [-0.07, 1.72, -0.10, 0.046, yellow], [0, 1.60, -0.30, 0.044, plume]])
    c.limb({ points: [[x * 0.4, 1.46, -0.05, 0.045], [x * 0.9, 1.56, -0.05 + z * 0.35, r], [x, y, z, 0.012]], bones: ['head', 'crest', null], paint: p, melt: 0.02, meltEnd: 0.004, detail: 1.2 });

  // Beak: a big hook, a short dark one under it
  c.limb({ points: [[0, 1.250, 0.195, 0.082], [0, 1.235, 0.295, 0.072], [0, 1.170, 0.362, 0.046], [0, 1.085, 0.368, 0.010]], bone: 'head', paint: beak, melt: 0.012, meltEnd: 0.003, detail: 2, tag: 'beak' });
  c.blob({ at: [0, 1.150, 0.215], size: [0.048, 0.030, 0.07], bone: 'head', paint: mouth, melt: 0.004, detail: 1.4 });
  c.blob({ at: [0, 1.105, 0.232], size: [0.072, 0.038, 0.082], rot: [-10, 0, 0], bone: 'jaw', paint: under, melt: 0.012, detail: 2 });
  c.blob({ at: [0, 1.137, 0.252], size: [0.036, 0.013, 0.045], rot: [-10, 0, 0], bone: 'jaw', paint: tongue, melt: 0.004, detail: 1.5 });
  c.both(() => c.eye({ at: [0.125, 1.285, 0.172], size: [0.080, 0.102, 0.062], look: [20, 1], roll: -5 }));

  // Tail: long feathers, blue and red
  for (const [x, long, p, dy] of [[0, 1, red, 0.02], [0.06, 0.86, blue, 0], [-0.06, 0.86, blue, 0], [0.10, 0.66, yellow, -0.01], [-0.10, 0.66, yellow, -0.01]])
    c.limb({ points: [[x * 0.5, 0.43 + dy, -0.13, 0.07], [x * 0.9, 0.43 + dy - 0.13 * long, -0.17 - 0.18 * long, 0.052], [x * 1.4, 0.43 + dy - 0.25 * long, -0.17 - 0.36 * long, 0.050], [x * 1.8, 0.43 + dy - 0.35 * long, -0.17 - 0.53 * long, 0.018]], bones: ['tail1', 'tail2', 'tail3', null], flat: [[0, 0.8, -0.55], 0.62], paint: p, melt: 0.018, meltEnd: 0.004, tag: 'tail' });

  c.both(() => {
    // Wings: green, a yellow band, blue feathers; three of them and a thumb are the hand
    c.limb({ of: 'arm*', r: [0.088, 0.078, 0.058], paint: green, melt: 0.05, tag: 'wing*', detail: 1.1 });
    const e = c.joint('elbow*'), h = c.joint('hand*');
    c.mark(red, (x, y, z) => 0.795 + 0.012 * Math.cos(z * 90) - y, { tag: 'wing*' });
    c.mark(yellow, (x, y, z) => 0.745 + 0.012 * Math.cos(z * 90) - y, { on: green, tag: 'wing*' });
    [[-0.15, 0.17, yellow], [0.22, 0.23, red], [0.58, 0.245, blue], [0.92, 0.21, blue]].forEach(([t, k, paint]) => {
      const p = e.map((v, i) => v + (h[i] - v) * t);
      c.limb({ points: [[p[0], p[1], p[2] - 0.025, 0.055], [p[0] + 0.03, p[1] - k * 0.45, p[2] - k * 0.6, 0.042], [p[0] + 0.05, p[1] - k * 0.95, p[2] - k * 0.92, 0.016]], bone: 'elbow*', flat: [[0.85, 0.5, 0], 0.55], paint, melt: 0.016, meltEnd: 0.004, tag: 'blade*' });
    });
    for (const [z, long] of [[0.052, 0.86], [0.0, 1], [-0.052, 0.88]])
      c.limb({ points: [[0.507, 0.57, 0.03 + z * 0.7, 0.048], [0.580, 0.57 - 0.115 * long, 0.045 + z * 1.25, 0.044], [0.605, 0.57 - 0.230 * long, 0.085 + z * 1.7, 0.018]], bones: ['hand*', 'fingers*', null], paint: blue, melt: 0.018, meltEnd: 0.004, tag: 'finger*', detail: 1.3 });
    c.limb({ points: [[0.487, 0.585, 0.070, 0.038], [0.487, 0.530, 0.128, 0.035], [0.505, 0.475, 0.146, 0.016]], bones: ['hand*', null, null], paint: blue, melt: 0.025, meltEnd: 0.004, tag: 'finger*', detail: 1.3 });
    c.grip({ at: [0.515, 0.480, 0.072], thumb: [0, 0.2, 1], fingers: [0.35, -0.9, 0.1] });

    // Legs: fluffy green trousers, grey feet with two toes in front and claws
    c.limb({ of: 'leg*', r: [0.115, 0.078, 0.042], paint: green, melt: 0.05, tag: 'leg*' });
    c.mark(feet, 'half', { at: [0, 0.165, 0], out: [0, 1, 0], tag: 'leg*' });
    for (const [a, long] of [[-16, 1], [30, 1]]) {
      const s = Math.sin(a * Math.PI / 180) * long, k = Math.cos(a * Math.PI / 180) * long, P = (f, y, r) => [0.14 + s * f, y, k * f, r];
      c.limb({ points: [P(0, 0.052, 0.046), P(0.11, 0.046, 0.044), P(0.185, 0.040, 0.036)], bones: ['foot*', null, null], paint: feet, melt: 0.035, meltEnd: 0.02, detail: 1.2 });
      c.limb({ points: [P(0.195, 0.046, 0.022), P(0.235, 0.034, 0.014), P(0.255, 0.014, 0.005)], bone: 'foot*', paint: claw, melt: 0.004 });
    }
    c.limb({ points: [[0.14, 0.05, -0.01, 0.036], [0.145, 0.034, -0.095, 0.026]], bone: 'foot*', paint: feet, melt: 0.03 });
  });

  // Flying goggles, pushed up on the forehead
  c.wear('strap', { paint: strap, thick: 0.015, inside: [(x, y, z) => Math.abs((y - 1.342) * 0.91 - z * 0.415) - 0.026, {}], only: ['head'], round: 0.008 });
  c.layer('goggles', () => c.both(() => {
    c.can({ at: [0.082, 1.448, 0.172], r: 0.070, h: 0.028, round: 0.014, rot: [48, 14, 0], bone: 'head', paint: brass, melt: 0.01, rigid: true, detail: 1.6 });
    c.mark(glass, 'can', { at: [0.090, 1.472, 0.198], r: 0.050, h: 0.05, rot: [48, 14, 0], on: brass });
  }), 0.009);
};
