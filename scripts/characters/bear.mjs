// The bear: a mountain. Shoulders wider than anyone's, a hump, paws with claws, small ears, a long broad snout, a red vest.

export default c => {
  const coat = c.paint('#8a4f2a', 'fur', { fade: { to: '#663619', from: [0, 1.1, 0], until: [0, 0.2, 0] } }), tan = c.paint('#e3b27a', 'fur'), claw = c.paint('#f3e3c4', 'horn'), inner = c.paint('#d39a6a', 'fur');
  const nose = c.paint('#1f1518', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth'), brow = c.paint('#4a2412', 'fur');
  const vest = c.paint('#d8342e', 'cloth'), trim = c.paint('#ffd166', 'knit');

  c.about({
    name: 'Bear', iris: '#e0a04c', lid: '#7c4524', pupil: 0.34, irisSize: 0.62,
    moves: { stride: 0.25, lift: 0.11, tempo: 0.84, bounce: 0.065, sway: 0.15, yaw: 0.28, lean: 0.20, arms: 0.75, elbow: 1.0, wag: 0.2, soft: 0.6, jump: 0.24, idle: 0.8, hang: 0.20, toe: 0.8, cheer: 1.35, glad: [2, 1, 0], sad: [0, 1, 2] },
  });
  c.skeleton({
    hips: [0, 0.46, 0], spine: [0, 0.62, 0], chest: [0, 0.82, 0], neck: [0, 1.00, 0.02], head: [0, 1.07, 0.04], jaw: [0, 1.19, 0.19],
    arm: [[0.295, 0.915, 0], [0.455, 0.705, 0], [0.535, 0.49, 0.06]], leg: [[0.140, 0.40, 0], [0.165, 0.24, 0.025], [0.175, 0.09, -0.01]],
    ear: [0.205, 1.49, 0.0], tail: [[0, 0.45, -0.22], [0, 0.45, -0.28]],
  });

  c.limb({ points: [[0, 0.46, 0, 0.225], [0, 0.61, 0.025, 0.248], [0, 0.82, 0.0, 0.232], [0, 1.00, 0.01, 0.165]], bones: ['hips', 'spine', 'chest', 'neck'], paint: coat, tag: 'torso' });
  c.blob({ at: [0, 0.89, -0.03], size: [0.345, 0.150, 0.215], bone: 'chest', paint: coat, tag: 'torso', melt: 0.09 });
  c.blob({ at: [0, 0.985, -0.115], size: [0.20, 0.135, 0.135], bone: 'chest', paint: coat, tag: 'torso', melt: 0.07 });
  c.limb({ of: 'tail', r: [0.06, 0.062], paint: coat, melt: 0.03 });
  c.both(() => {
    c.limb({ points: [[0.105, 0.485, 0, 0.150], [0.143, 0.355, 0.004, 0.148], [0.165, 0.235, 0.025, 0.117], [0.175, 0.09, -0.01, 0.092]], bones: ['hips', 'leg*', 'knee*', 'foot*'], paint: coat, melt: 0.05, tag: 'leg*' });
    c.foot({ paint: coat, size: [0.115, 0.10, 0.28], toes: 3, turn: 14, claw });
    c.limb({ of: 'arm*', r: [0.125, 0.100, 0.088], paint: coat, melt: 0.06, tag: 'arm*' });
    c.hand({ paint: coat, size: 1.42, fingers: 3, long: 0.8, claw });
  });
  c.mark(tan, 'blob', { at: [0, 0.62, 0.24], size: [0.165, 0.23, 0.14], tag: 'torso' });

  // Head: lower and longer than the others
  c.blob({ at: [0, 1.315, 0.03], size: [0.278, 0.232, 0.240], egg: 0.14, bone: 'head', paint: coat, tag: 'head', melt: 0.06, detail: 1.3 });
  c.both(() => {
    c.limb({ points: [[0.15, 1.24, 0.07, 0.135], [0.205, 1.175, 0.03, 0.115], [0.215, 1.130, 0.0, 0.075]], bone: 'head', paint: coat, tag: 'head', melt: 0.07, meltEnd: 0.05, detail: 1.2 });
    c.blob({ at: [0.205, 1.515, 0.0], size: [0.078, 0.080, 0.050], rot: [0, 18, 0], bone: 'ear*', paint: coat, tag: 'ear', melt: 0.03, detail: 1.3 });
    c.carve('blob', { at: [0.215, 1.518, 0.056], size: [0.048, 0.050, 0.036], paint: inner, melt: 0.01, detail: 1.4 });
    c.limb({ points: [[0.080, 1.478, 0.226, 0.012], [0.124, 1.486, 0.203, 0.017], [0.176, 1.462, 0.166, 0.008]], bone: 'head', paint: brow, melt: 0.008, detail: 1.5 });
    c.eye({ at: [0.110, 1.352, 0.220], size: [0.074, 0.092, 0.060], look: [15, 2], roll: -4 });
  });
  c.limb({ points: [[0, 1.245, 0.20, 0.128], [0, 1.235, 0.31, 0.100], [0, 1.240, 0.375, 0.074]], bone: 'head', paint: tan, melt: 0.05, detail: 1.9, tag: 'muzzle' });
  c.mouth({ skin: tan, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.140, 0.215], size: [0.118, 0.070, 0.128], melt: 0.04 }, line: [[0.128, 1.212, 0.250, 0.008], [0.074, 1.156, 0.312, 0.019], [0, 1.134, 0.338, 0.026]], tongue: { at: [0, 1.120, 0.312], size: [0.044, 0.013, 0.024] } });
  c.blob({ at: [0, 1.292, 0.425], size: [0.064, 0.044, 0.040], bone: 'head', paint: nose, melt: 0.006, rigid: true, detail: 1.7 });

  // Vest, open in front
  const open = (x, y, z) => (z < 0 ? -1 : 0.085 + Math.max(0, 0.80 - y) * 0.30 + Math.max(0, y - 0.86) * 0.5 - Math.abs(x));
  // Armholes: away from the line of the arm, so that the shoulder's own skin stays and can stretch
  const hole = (x, y, z) => { const a = Math.abs(x) - 0.31, b = y - 0.895, t = Math.max(-0.02, a * 0.61 - b * 0.79); return 0.150 - Math.hypot(a - t * 0.61, b + t * 0.79, z); };
  c.sew({ paint: vest, thick: 0.024, on: 'torso', round: 0.014, clips: [['half', { at: [0, 1.10, 0], out: [0, 1, 0] }], ['half', { at: [0, 0.545, 0], out: [0, -1, 0] }], [open, {}], [hole, {}], [(x, y, z) => 0.205 - Math.hypot(x, (y - 1.12) * 0.9, z), {}]] });
  c.mark(trim, (x, y) => y - 0.577, { on: vest });
  c.mark(trim, (x, y, z) => Math.min(-open(x, y, z) - 0.030, Math.hypot(x, (y - 1.12) * 0.9, z) - 0.237, -hole(x, y, z) - 0.024), { on: vest });
};
