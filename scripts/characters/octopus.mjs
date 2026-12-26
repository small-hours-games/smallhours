// The octopus: a big soft head, huge eyes, eight arms. Two of them play, two stand and run, four hang around like a skirt.
export default c => {
  const skin = c.paint('#f0325f', 'wet', { fade: { to: '#b81d6b', from: [0, 0.85, 0], until: [0, 0.15, 0] } }), pale = c.paint('#ffc2c9', 'wet'), cup = c.paint('#ffe3dc', 'wet');
  const spot = c.paint('#ff7b8f', 'wet'), mouth = c.paint('#6d1638', 'mouth'), tongue = c.paint('#ff93a0', 'mouth');

  c.about({
    name: 'Octopus', iris: '#e0a018', lid: '#d8265a', pupil: 0.32, irisSize: 0.62, slit: 0.72,
    moves: { squat: 0.35, stride: 0.26, lift: 0.16, tempo: 0.95, bounce: 0.07, sway: 0.09, yaw: 0.30, lean: 0.2, arms: 0.7, elbow: 0.9, hang: 0.12, jump: 0.40, idle: 1.3, soft: 1.3, toe: 0.3, cheer: 0.95 },
  });
  c.skeleton({
    hips: [0, 0.58, 0], spine: [0, 0.68, 0], chest: [0, 0.78, 0], neck: [0, 0.90, 0], head: [0, 0.99, 0],
    arm: [[0.16, 0.70, 0.02], [0.36, 0.63, 0.04], [0.52, 0.52, 0.10]], leg: [[0.11, 0.52, 0.0], [0.17, 0.29, 0.05], [0.17, 0.07, 0.0]],
  });
  const arms = { 1: [[0.09, 0.56, 0.13], [0.17, 0.40, 0.25], [0.22, 0.24, 0.33]], 2: [[0.13, 0.57, -0.11], [0.25, 0.40, -0.23], [0.33, 0.24, -0.33]] };
  c.both(() => { for (const i of [1, 2]) arms[i].forEach((p, j) => c.bone(`arm${i}*${j + 1}`, j ? `arm${i}*${j}` : 'hips', p)); });

  // Head and body: a bulb that leans back a little, a waist, a skirt where the arms begin
  c.limb({ points: [[0, 0.56, 0, 0.165], [0, 0.70, 0, 0.145], [0, 0.82, 0.01, 0.15], [0, 0.97, 0.02, 0.215]], bones: ['hips', 'spine', 'chest', 'neck'], paint: skin, tag: 'body' });
  c.blob({ at: [0, 1.17, 0.015], size: [0.335, 0.235, 0.29], bone: 'head', paint: skin, melt: 0.09, detail: 1.2, tag: 'head' });
  c.limb({ points: [[0, 1.29, -0.05, 0.325], [0, 1.38, -0.10, 0.30]], bone: 'head', paint: skin, melt: 0.10, tag: 'head' });
  c.both(() => {
    c.blob({ at: [0.140, 1.215, 0.205], size: [0.135, 0.14, 0.10], rot: [0, 18, 0], bone: 'head', paint: skin, melt: 0.05, detail: 1.5, tag: 'head' });       // eye bumps
    c.eye({ at: [0.142, 1.226, 0.243], size: [0.112, 0.128, 0.082], look: [15, 1] });
    c.blob({ at: [0.20, 1.085, 0.165], size: [0.075, 0.05, 0.05], rot: [0, 40, 0], bone: 'head', paint: skin, melt: 0.05, tag: 'head' });
    c.mark(spot, 'blob', { at: [0.215, 1.092, 0.21], size: [0.052, 0.034, 0.09], rot: [0, 42, 0], tag: 'head' });
  });
  // Spots on the crown
  for (const [x, y, z, r] of [[0.15, 1.60, 0.04, 0.07], [-0.19, 1.57, 0.0, 0.055], [0.0, 1.67, -0.04, 0.045], [0.28, 1.45, -0.02, 0.05], [-0.04, 1.555, 0.165, 0.034], [-0.24, 1.42, -0.27, 0.085], [0.13, 1.50, -0.34, 0.085], [-0.03, 1.28, -0.38, 0.055], [0.28, 1.28, -0.22, 0.06], [-0.33, 1.30, -0.05, 0.05]]) c.mark(spot, 'blob', { at: [x, y, z], size: r, tag: 'head' });
  // Mouth
  c.carve('limb', { points: [[-0.085, 1.075, 0.268, 0.010], [-0.045, 1.040, 0.280, 0.026], [0, 1.030, 0.284, 0.032], [0.045, 1.040, 0.280, 0.026], [0.085, 1.075, 0.268, 0.010]], paint: mouth, melt: 0.01, detail: 2.2 });
  c.blob({ at: [0, 1.016, 0.222], size: [0.030, 0.013, 0.022], bone: 'head', paint: tongue, melt: 0.004, detail: 1.6 });

  /** Suckers in two rows along the pale side of an arm. */
  const cups = (points, bones, side, n, from = 0.15) => {
    const at = u => { const s = u * (points.length - 1), i = Math.min(points.length - 2, Math.floor(s)), t = s - i; return points[i].map((v, k) => v + (points[i + 1][k] - v) * t); };
    for (let i = 0; i < n; i++) {
      const u = from + (1 - from) * (i + 0.5) / n, p = at(u), r = p[3], k = r * 0.36;
      c.blob({ at: [p[0] + side[0] * r * 0.93, p[1] + side[1] * r * 0.93, p[2] + side[2] * r * 0.93], size: k, bone: bones[Math.min(bones.length - 1, Math.floor(u * (points.length - 1)))], paint: cup, melt: 0.006, detail: 1.2 });
    }
  };
  c.both(() => {
    // The two that play: a curl at the end that holds things
    const a = ['arm*', 'elbow*', 'hand*'].map(n => c.joint(n)), curl = [[0.60, 0.46, 0.15, 0.040], [0.665, 0.475, 0.19, 0.033], [0.68, 0.545, 0.205, 0.026], [0.635, 0.575, 0.195, 0.016]];
    const arm = [[...a[0], 0.085], [...a[1], 0.066], [...a[2], 0.052], ...curl];
    c.limb({ points: arm, bones: ['arm*', 'elbow*', 'hand*', null, null, null, null], paint: skin, melt: 0.06, meltEnd: 0.004, detail: 1.2, tag: 'arm' });
    cups(arm.slice(1, 5), ['elbow*', 'hand*', 'hand*'], [0.1, -0.55, 0.83], 6, 0);
    c.grip({ at: [0.625, 0.515, 0.18], thumb: [-0.2, 0.3, 1], fingers: [0.8, -0.4, 0.3] });
    // The two that stand
    const leg = [[...c.joint('leg*'), 0.098], [...c.joint('knee*'), 0.082], [0.17, 0.072, 0.0, 0.070], [0.20, 0.046, 0.12, 0.046], [0.245, 0.062, 0.205, 0.034], [0.275, 0.118, 0.215, 0.024], [0.262, 0.150, 0.175, 0.013]];
    c.limb({ points: leg, bones: ['leg*', 'knee*', 'foot*', null, null, null, null], paint: skin, melt: 0.06, meltEnd: 0.004, detail: 1.2, tag: 'arm' });
    // The four that hang
    for (const i of [1, 2]) {
      const z = i === 1 ? 1 : -1, [p, q, r] = arms[i], end = [[r[0] + 0.055, r[1] - 0.095, r[2] + z * 0.075, 0.032], [r[0] + 0.12, r[1] - 0.075, r[2] + z * 0.12, 0.025], [r[0] + 0.125, r[1] - 0.01, r[2] + z * 0.115, 0.014]];
      const list = [[...p, 0.085], [...q, 0.066], [...r, 0.048], ...end];
      c.limb({ points: list, bones: [`arm${i}*1`, `arm${i}*2`, `arm${i}*3`, null, null, null], paint: skin, melt: 0.06, meltEnd: 0.004, tag: 'arm' });
    }
  });
};
