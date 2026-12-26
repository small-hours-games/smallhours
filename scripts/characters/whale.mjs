import { smax } from './lib.mjs';

// The whale: enormous and gentle. All head, a pale throat with grooves, a wide quiet smile, a fountain on top, a big fluke held up behind. It walks heavily.
export default c => {
  const back = c.paint('#3a63d8', 'wet', { fade: { to: '#2a3fa6', from: [0, 1.1, 0], until: [0, 0.25, 0] } }), pale = c.paint('#eaf1ff', 'wet'), groove = c.paint('#a9bdf0', 'wet'), spot = c.paint('#7fa4f7', 'wet');
  const mouth = c.paint('#4c1b4a', 'mouth'), water = c.paint('#bdf0ff', 'glass'), hole = c.paint('#1c2a78', 'plain'), pink = c.paint('#ff9fb8', 'wet');

  c.about({
    name: 'Whale', iris: '#86f0e2', lid: '#345ccb', pupil: 0.33, irisSize: 0.62, slit: 0.85,
    moves: { stride: 0.17, lift: 0.09, tempo: 0.80, bounce: 0.055, sway: 0.17, lean: 0.10, yaw: 0.26, arms: 0.45, elbow: 0.45, hang: 0.10, flap: 0.25, wag: 0.20, soft: 0.8, jump: 0.24, idle: 0.8, toe: 0.6, cheer: 1.25, head: 0.6 },
  });
  c.skeleton({
    hips: [0, 0.40, 0], spine: [0, 0.54, 0], chest: [0, 0.70, 0], neck: [0, 0.82, 0], head: [0, 0.90, 0],
    arm: [[0.345, 0.76, 0.02], [0.500, 0.61, 0.03], [0.590, 0.45, 0.07]], leg: [[0.140, 0.30, 0.0], [0.150, 0.185, 0.03], [0.155, 0.075, 0.0]],
    ear: [0.02, 1.47, -0.03], tail: [[0, 0.35, -0.25], [0, 0.31, -0.48], [0, 0.37, -0.65]],
  });

  c.both(() => c.bone('fingers*', 'hand*', [0.595, 0.435, 0.07]));

  // One mighty drop: widest at the face
  c.limb({ points: [[0, 0.40, 0.01, 0.270], [0, 0.55, 0.03, 0.330], [0, 0.72, 0.03, 0.365], [0, 0.88, 0.01, 0.37]], bones: ['hips', 'spine', 'chest', 'neck'], bend: 0.8, paint: back, tag: 'body' });
  c.blob({ at: [0, 1.055, 0.0], size: [0.450, 0.385, 0.400], egg: 0.10, bone: 'head', paint: back, tag: 'head', melt: 0.12, detail: 1.2 });
  c.both(() => {
    c.eye({ at: [0.245, 1.105, 0.300], size: [0.100, 0.120, 0.074], look: [27, 1], roll: -3 });
    c.limb({ points: [[0.185, 1.268, 0.318, 0.010], [0.250, 1.290, 0.276, 0.017], [0.315, 1.262, 0.226, 0.009]], bone: 'head', paint: groove, melt: 0.010, detail: 1.3 });
    c.mark(pink, 'blob', { at: [0.345, 0.965, 0.235], size: [0.050, 0.030, 0.09], rot: [0, 45, 0], tag: 'head' });
  });
  // Mouth: long and quiet, corners up under the eyes
  c.carve('limb', { points: [[-0.284, 0.996, 0.305, 0.012], [-0.190, 0.945, 0.360, 0.014], [0, 0.915, 0.402, 0.022], [0.190, 0.945, 0.360, 0.014], [0.284, 0.996, 0.305, 0.012]], paint: mouth, melt: 0.010, detail: 2.2 });

  // The throat, with grooves
  const throat = (x, y, z) => smax(0.10 - Math.max(0, 0.95 - y) * 0.16 + Math.abs(x) * 0.12 - z, y - 0.925 - x * x * 0.95, 0.14);
  for (const tag of ['body', 'head']) {
    c.mark(pale, throat, { tag, on: back });
    // Five long lines with round ends: they begin under the smile and end on one curve
    c.mark(groove, (x, y, z) => { let d = 1; for (const X of [0, 0.078, 0.156]) d = Math.min(d, z < 0 ? 1 : Math.hypot(Math.abs(x) - X * (0.86 + 0.14 * (y - 0.4) / 0.4), y - Math.min(0.845 + X * X * 0.9, Math.max(0.490 + X * X * 4.2, y))) - 0.0125); return d; }, { tag, on: pale });
  }
  for (const [x, y, z, r] of [[0.13, 1.37, 0.16, 0.040], [0.21, 1.33, 0.08, 0.026], [-0.17, 1.36, 0.10, 0.030], [-0.30, 1.23, -0.22, 0.060], [0.24, 1.10, -0.35, 0.070], [0.10, 1.24, -0.34, 0.036], [-0.12, 0.93, -0.40, 0.055], [-0.41, 1.02, -0.14, 0.036]]) c.mark(spot, 'blob', { at: [x, y, z], size: r, tag: 'head' });

  // The fountain: two curls of water, each on an ear's spring
  c.ring({ at: [0, 1.428, -0.03], R: 0.055, r: 0.022, bone: 'head', paint: back, melt: 0.03 });
  c.blob({ at: [0, 1.445, -0.03], size: [0.044, 0.02, 0.044], bone: 'head', paint: hole, melt: 0.003 });
  c.layer('water', () => {
    c.limb({ points: [[0, 1.42, -0.03, 0.030], [0, 1.52, -0.03, 0.034], [0, 1.60, -0.03, 0.040]], bone: 'head', paint: water, detail: 1.5, melt: 0 });
    c.both(() => {
      c.limb({ points: [[0.0, 1.56, -0.03, 0.036], [0.045, 1.665, -0.03, 0.040], [0.125, 1.700, -0.03, 0.040], [0.185, 1.640, -0.03, 0.034], [0.180, 1.585, -0.03, 0.016]], bones: ['ear*', null, null, null, null], paint: water, detail: 1.5, melt: 0.03, meltEnd: 0.005 });
      c.blob({ at: [0.225, 1.545, -0.03], size: [0.026, 0.036, 0.026], bone: 'ear*', paint: water, melt: 0, detail: 1.4 });
    });
    c.blob({ at: [0, 1.755, -0.03], size: [0.032, 0.042, 0.032], bone: 'head', paint: water, melt: 0, detail: 1.4 });
  });

  // Tail: low behind it, with a wide notched fluke, so that from behind the round back is seen first
  c.limb({ of: 'tail', r: [0.150, 0.100, 0.066], end: [0, 0.445, -0.725, 0.046], paint: back, melt: 0.12, tag: 'tail' });
  c.both(() => c.limb({ points: [[0.0, 0.420, -0.700, 0.080], [0.20, 0.520, -0.775, 0.108], [0.470, 0.585, -0.750, 0.014]], bone: 'tail3', flat: [[0, 0.62, 0.78], 0.34], paint: back, melt: 0.04, meltEnd: 0.006, tag: 'fluke', detail: 1.1 }));

  c.both(() => {
    // Broad flippers with three blunt fingers
    c.limb({ of: 'arm*', r: [0.112, 0.106, 0.082], flat: [[0.78, 0.60, 0], 0.58], paint: back, melt: 0.06, tag: 'wing*', detail: 1.1 });
    for (const [z, l] of [[0.045, 0.92], [0.0, 1], [-0.045, 0.88]]) c.limb({ points: [[0.590, 0.450, 0.07 + z, 0.052], [0.590 + 0.045 * l, 0.450 - 0.100 * l, 0.075 + z * 1.35, 0.047], [0.590 + 0.060 * l, 0.450 - 0.165 * l, 0.08 + z * 1.45, 0.030]], bones: ['hand*', 'fingers*', null], flat: [[0.85, 0.45, 0], 0.62], paint: back, melt: 0.03, meltEnd: 0.008, tag: 'wing*' });
    c.limb({ points: [[0.550, 0.520, 0.11, 0.036], [0.560, 0.455, 0.172, 0.038], [0.565, 0.405, 0.190, 0.024]], bones: ['hand*', null, null], paint: back, melt: 0.03, meltEnd: 0.008, tag: 'wing*' });
    c.mark(pale, (x, y) => (x - 0.345) * 0.78 + (y - 0.76) * 0.60 + 0.012 + Math.max(0, 0.46 - y) * 0.30 + Math.max(0, y - 0.60) * 2, { tag: 'wing*' });
    c.grip({ at: [0.555, 0.415, 0.115], thumb: [-0.1, 0.25, 1], fingers: [0.4, -0.9, 0.1] });
    // Short heavy legs with round toes
    c.limb({ of: 'leg*', r: [0.150, 0.120, 0.092], paint: back, melt: 0.06, tag: 'leg*' });
    c.blob({ at: [0.165, 0.058, 0.055], size: [0.118, 0.072, 0.150], rot: [0, 10, 0], bone: 'foot*', paint: back, melt: 0.05, tag: 'leg*', detail: 1.2 });
    for (const [x, z] of [[0.095, 0.180], [0.180, 0.200], [0.255, 0.165]]) c.blob({ at: [x, 0.046, z], size: [0.043, 0.036, 0.034], bone: 'foot*', paint: pale, melt: 0.008, detail: 1.2 });
  });
};
