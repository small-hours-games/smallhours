// The koala: all ears and nose on a small body with long arms for climbing. Dreamy, with a yellow rucksack.
export default c => {
  const coat = c.paint('#8d9bb5', 'fur', { fade: { to: '#74819e', from: [0, 1.0, 0], until: [0, 0.2, 0] } }), white = c.paint('#f6f4f6', 'fur'), pink = c.paint('#f6bccb', 'fur'), claw = c.paint('#3d4258', 'horn');
  const nose = c.paint('#2a2536', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth'), brow = c.paint('#5b6681', 'fur');
  const bag = c.paint('#ffc72e', 'cloth'), flap = c.paint('#f28a1a', 'cloth'), strap = c.paint('#a4542a', 'rubber');

  c.about({
    name: 'Koala', iris: '#c98a45', lid: '#8391ab', pupil: 0.36, irisSize: 0.62,
    moves: { sleepy: 0.15, stride: 0.21, lift: 0.11, tempo: 1.05, bounce: 0.05, sway: 0.12, yaw: 0.26, lean: 0.17, arms: 0.8, elbow: 1.1, soft: 1.35, jump: 0.30, idle: 0.8, hang: 0.22, cheer: 1.2, glad: [0, 2, 1], sad: [1, 0, 2] },
  });
  c.skeleton({
    hips: [0, 0.43, 0], spine: [0, 0.55, 0], chest: [0, 0.71, 0], neck: [0, 0.87, 0], head: [0, 0.94, 0.01], jaw: [0, 1.08, 0.15],
    arm: [[0.180, 0.79, 0], [0.345, 0.61, 0], [0.450, 0.42, 0.06]], leg: [[0.100, 0.37, 0], [0.130, 0.225, 0.03], [0.138, 0.085, -0.01]],
    ear: [0.265, 1.35, -0.02],
  });

  c.limb({ points: [[0, 0.42, 0.0, 0.185], [0, 0.53, 0.025, 0.198], [0, 0.71, 0, 0.165], [0, 0.88, 0, 0.145]], bones: ['hips', 'spine', 'chest', 'neck'], paint: coat, tag: 'torso' });
  c.both(() => {
    c.limb({ points: [[0.080, 0.43, 0, 0.115], [0.103, 0.335, 0.004, 0.114], [0.130, 0.215, 0.03, 0.090], [0.138, 0.085, -0.01, 0.070]], bones: ['hips', 'leg*', 'knee*', 'foot*'], paint: coat, melt: 0.05, tag: 'leg*' });
    c.foot({ paint: coat, size: [0.088, 0.088, 0.21], toes: 3, turn: 16, claw });
    c.limb({ of: 'arm*', r: [0.084, 0.076, 0.070], paint: coat, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: coat, size: 1.12, fingers: 3, claw });
  });
  c.mark(white, 'blob', { at: [0, 0.60, 0.16], size: [0.135, 0.25, 0.13], tag: 'torso' });

  // Head
  c.blob({ at: [0, 1.215, 0], size: [0.305, 0.260, 0.250], egg: 0.12, bone: 'head', paint: coat, tag: 'head', melt: 0.05, detail: 1.3 });
  c.both(() => {
    c.blob({ at: [0.135, 1.125, 0.085], size: [0.145, 0.110, 0.130], bone: 'head', paint: coat, tag: 'head', melt: 0.05, detail: 1.3 });
    // Ears: great soft discs with a fringe
    c.blob({ at: [0.365, 1.385, -0.03], size: [0.178, 0.170, 0.066], rot: [0, 16, 0], bone: 'ear*', paint: coat, tag: 'ear*', melt: 0.05, detail: 1.2 });
    c.carve('blob', { at: [0.385, 1.375, 0.050], size: [0.118, 0.110, 0.052], rot: [0, 16, 0], paint: pink, melt: 0.015, detail: 1.2 });
    for (const [a, l] of [[40, 0.07], [66, 0.09], [92, 0.10], [118, 0.11], [146, 0.10]]) {
      const s = Math.sin(a * Math.PI / 180), k = Math.cos(a * Math.PI / 180);
      c.limb({ points: [[0.372 + s * 0.135, 1.38 + k * 0.128, -0.048, 0.052], [0.372 + s * (0.125 + l * 0.6), 1.38 + k * (0.12 + l * 0.6) - 0.01, -0.045, 0.044], [0.372 + s * (0.13 + l), 1.38 + k * (0.125 + l) - 0.03, -0.05, 0.005]], bone: 'ear*', paint: white, melt: 0.02, meltEnd: 0.004 });
    }
    c.limb({ points: [[0.088, 1.382, 0.196, 0.010], [0.128, 1.398, 0.172, 0.015], [0.172, 1.384, 0.138, 0.007]], bone: 'head', paint: brow, melt: 0.008, detail: 1.5 });
    c.eye({ at: [0.125, 1.255, 0.183], size: [0.074, 0.092, 0.060], look: [18, 1], roll: 2 });
  });
  // A white ruff under the chin
  c.tufts({ at: [[0, 0.90, 0.09], [0.075, 0.905, 0.075], [-0.075, 0.905, 0.075]], dir: [[0, -0.8, 0.6], [0.35, -0.8, 0.5], [-0.35, -0.8, 0.5]], r: 0.075, long: 0.16, paint: white, bone: 'chest', melt: 0.03 });
  c.mark(white, 'blob', { at: [0, 1.06, 0.20], size: [0.150, 0.085, 0.16], tag: 'head' });
  c.blob({ at: [0, 1.135, 0.205], size: [0.108, 0.075, 0.075], bone: 'head', paint: white, melt: 0.04, detail: 1.8, tag: 'muzzle' });
  c.mouth({ skin: white, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.044, 0.170], size: [0.100, 0.058, 0.098] }, line: [[0.106, 1.104, 0.208, 0.007], [0.060, 1.066, 0.250, 0.015], [0, 1.050, 0.266, 0.021]], tongue: { at: [0, 1.039, 0.244], size: [0.034, 0.010, 0.020] } });
  // The nose
  c.limb({ points: [[0, 1.245, 0.243, 0.040], [0, 1.185, 0.278, 0.058], [0, 1.145, 0.285, 0.050]], bone: 'head', paint: nose, melt: 0.008, rigid: true, detail: 1.7 });

  // Rucksack
  c.layer('bag', () => {
    c.box({ at: [0, 0.655, -0.212], size: [0.130, 0.150, 0.085], round: 0.06, bone: 'chest', paint: bag, melt: 0 });
    c.box({ at: [0, 0.575, -0.305], size: [0.082, 0.055, 0.035], round: 0.03, bone: 'chest', paint: bag, melt: 0.008 });
    c.mark(flap, (x, y, z) => 0.715 + Math.abs(x) * 0.25 - y);
    c.can({ at: [0, 0.835, -0.200], r: 0.052, h: 0.150, rot: [0, 0, 90], round: 0.04, bone: 'chest', paint: flap, melt: 0 });
  });
  c.both(() => c.layer('strap*', () => c.limb({ points: [[0.150, 0.56, 0.105, 0.030], [0.135, 0.70, 0.112, 0.032], [0.120, 0.83, 0.082, 0.034], [0.115, 0.885, 0.0, 0.034], [0.115, 0.80, -0.115, 0.032]], bones: ['spine', 'chest', null, null, null], paint: strap, melt: 0 }), 0.010));
};
