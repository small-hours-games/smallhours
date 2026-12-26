// The panda: a ball that would rather sit. Wide cheeks, belly out, stubby legs, a stalk of bamboo in the corner of the mouth.
export default c => {
  const white = c.paint('#fbf8f1', 'fur'), black = c.paint('#2b2a3a', 'fur'), inner = c.paint('#55506a', 'fur');
  const nose = c.paint('#1b1822', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth'), cheek = c.paint('#ffd3d3', 'fur');
  const stalk = c.paint('#7cc33f', 'plain'), leaf = c.paint('#3f9f3a', 'plain');

  c.about({
    name: 'Panda', iris: '#c08a4e', lid: '#2b2a3a', pupil: 0.36, irisSize: 0.62,
    moves: { squat: 0.35, sleepy: 0.35, stride: 0.17, lift: 0.08, tempo: 0.94, bounce: 0.05, sway: 0.21, yaw: 0.30, lean: 0.10, arms: 0.55, elbow: 0.7, wag: 0.3, soft: 0.8, jump: 0.20, idle: 0.65, hang: 0.16, toe: 0.7, cheer: 1.3, glad: [2, 0, 1], sad: [0, 1, 2] },
  });
  c.skeleton({
    hips: [0, 0.38, 0], spine: [0, 0.54, 0], chest: [0, 0.77, 0], neck: [0, 0.95, 0], head: [0, 1.02, 0.01], jaw: [0, 1.15, 0.17],
    arm: [[0.255, 0.85, 0.01], [0.445, 0.69, 0.01], [0.545, 0.52, 0.06]], leg: [[0.155, 0.30, 0.01], [0.185, 0.195, 0.04], [0.19, 0.085, 0.0]],
    ear: [0.245, 1.49, -0.02], tail: [[0, 0.33, -0.28], [0, 0.33, -0.34]],
  });

  c.limb({ points: [[0, 0.41, 0.0, 0.300], [0, 0.53, 0.030, 0.348], [0, 0.78, 0.0, 0.262], [0, 0.95, 0, 0.215]], bones: ['hips', 'spine', 'chest', 'neck'], bend: 0.8, paint: white, tag: 'torso' });
  c.blob({ at: [0, 0.50, 0.12], size: [0.270, 0.225, 0.270], bone: 'spine', paint: white, tag: 'torso', melt: 0.08 });
  c.blob({ at: [0, 0.33, -0.31], size: 0.07, bone: 'tail1', paint: white, melt: 0.03 });
  // The black yoke: over shoulders and back, narrow in front
  c.mark(black, (x, y, z) => Math.max(y - 1.02, 0.745 + (z > 0 ? 0.055 : -0.02) + Math.abs(x) * -0.10 - Math.max(0, Math.abs(x) - 0.17) * 0.5 - y), { tag: 'torso' });
  c.both(() => {
    c.limb({ of: 'leg*', r: [0.150, 0.125, 0.100], paint: black, melt: 0.03, tag: 'leg*' });
    c.foot({ paint: black, size: [0.112, 0.115, 0.25], toes: 3, turn: 20 });
    c.limb({ of: 'arm*', r: [0.110, 0.098, 0.086], paint: black, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: black, size: 1.28, fingers: 3, long: 0.7 });
  });

  // Head: wider than high, on a ruff of fur instead of a neck
  c.blob({ at: [0, 1.065, 0.0], size: [0.255, 0.105, 0.232], bone: 'neck', paint: white, tag: 'head', melt: 0.09 });
  c.blob({ at: [0, 1.285, 0], size: [0.325, 0.262, 0.265], egg: 0.10, bone: 'head', paint: white, tag: 'head', melt: 0.06, detail: 1.3 });
  c.both(() => {
    c.blob({ at: [0.185, 1.190, 0.075], size: [0.165, 0.130, 0.145], bone: 'head', paint: white, tag: 'head', melt: 0.06, detail: 1.3 });
    c.blob({ at: [0.240, 1.515, -0.02], size: [0.096, 0.098, 0.060], rot: [0, 20, 0], bone: 'ear*', paint: black, tag: 'ear', melt: 0.02, detail: 1.3 });
    c.carve('blob', { at: [0.256, 1.518, 0.047], size: [0.058, 0.060, 0.038], paint: inner, melt: 0.012, detail: 1.3 });
    c.mark(black, 'blob', { at: [0.128, 1.285, 0.22], size: [0.098, 0.138, 0.16], rot: [0, 0, 28], tag: 'head' });
    c.mark(cheek, 'blob', { at: [0.262, 1.165, 0.18], size: [0.048, 0.034, 0.08], tag: 'head', on: white });
    c.eye({ at: [0.110, 1.315, 0.202], size: [0.074, 0.092, 0.062], look: [15, 2], roll: 6 });
  });
  c.limb({ points: [[0, 1.215, 0.20, 0.098], [0, 1.205, 0.285, 0.066]], bone: 'head', paint: white, melt: 0.045, detail: 2, tag: 'muzzle' });
  c.mouth({ skin: white, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.120, 0.185], size: [0.098, 0.056, 0.098] }, line: [[0.104, 1.176, 0.212, 0.007], [0.058, 1.140, 0.258, 0.015], [0, 1.126, 0.276, 0.020]], tongue: { at: [0, 1.115, 0.254], size: [0.034, 0.010, 0.020] } });
  c.blob({ at: [0, 1.246, 0.340], size: [0.046, 0.030, 0.028], bone: 'head', paint: nose, melt: 0.006, rigid: true, detail: 1.8 });

  c.layer('bamboo', () => {
    c.limb({ points: [[-0.03, 1.142, 0.235, 0.014], [-0.12, 1.128, 0.345, 0.015], [-0.235, 1.150, 0.44, 0.012]], bone: 'head', straight: true, paint: stalk, melt: 0, rigid: true });
    c.limb({ points: [[-0.225, 1.148, 0.43, 0.010], [-0.285, 1.215, 0.455, 0.040], [-0.330, 1.300, 0.455, 0.003]], bone: 'head', flat: [[0.3, 0, 1], 0.3], paint: leaf, melt: 0.004 });
    c.limb({ points: [[-0.225, 1.148, 0.43, 0.010], [-0.305, 1.135, 0.480, 0.036], [-0.385, 1.090, 0.505, 0.003]], bone: 'head', flat: [[0, 1, 0.4], 0.3], paint: leaf, melt: 0.004 });
  }, 0.0085);
};
