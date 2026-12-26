import { smax } from './lib.mjs';

// The dolphin: sleek and quick, a surfer. A round forehead, a long smiling beak, a fin on the back, a tail with a wide fluke, coral shorts.
export default c => {
  const back = c.paint('#1c9be0', 'wet', { fade: { to: '#1269b8', from: [0, 1.0, 0], until: [0, 0.3, 0] } }), pale = c.paint('#f2fbff', 'wet'), mid = c.paint('#8fd6f7', 'wet');
  const mouth = c.paint('#7a1f43', 'mouth'), hole = c.paint('#0e4f8c', 'plain');
  const cloth = c.paint('#ff5d4a', 'cloth'), band = c.paint('#fff1d0', 'cloth'), flower = c.paint('#ffd23f', 'cloth');

  c.about({
    name: 'Dolphin', iris: '#6fdcff', lid: '#1a8ccf', pupil: 0.30, irisSize: 0.64, slit: 0.95,
    moves: { stride: 0.28, lift: 0.15, tempo: 1.08, bounce: 0.06, sway: 0.07, lean: 0.26, yaw: 0.24, arms: 0.75, elbow: 0.9, hang: 0.26, wag: 0.18, soft: 1.25, jump: 0.50, idle: 1.2, toe: 0.8, cheer: 1.5 },
  });
  c.skeleton({
    hips: [0, 0.48, -0.01], spine: [0, 0.64, 0], chest: [0, 0.82, 0.01], neck: [0, 1.0, 0.0], head: [0, 1.10, 0.0], jaw: [0, 1.215, 0.17],
    arm: [[0.205, 0.90, 0.02], [0.350, 0.73, 0.01], [0.445, 0.56, 0.06]], leg: [[0.10, 0.44, 0], [0.12, 0.26, 0.025], [0.125, 0.085, -0.01]],
    tail: [[0, 0.44, -0.13], [0, 0.34, -0.32], [0, 0.385, -0.49]],
  });

  c.bone('fin', 'chest', [0, 0.92, -0.16]);
  c.both(() => c.bone('fingers*', 'hand*', [0.450, 0.545, 0.05]));

  // One sleek line from the head down
  c.limb({ points: [[0, 0.47, -0.01, 0.140], [0, 0.62, 0.005, 0.172], [0, 0.82, 0.015, 0.206], [0, 1.0, 0.0, 0.205]], bones: ['hips', 'spine', 'chest', 'neck'], paint: back, tag: 'body' });
  c.blob({ at: [0, 1.32, -0.015], size: [0.282, 0.262, 0.275], bone: 'head', paint: back, tag: 'head', melt: 0.12, detail: 1.3 });
  c.blob({ at: [0, 1.392, 0.165], size: [0.080, 0.125, 0.122], bone: 'head', paint: back, tag: 'head', melt: 0.07, detail: 1.3 });       // the melon
  // Beak: long and smiling. The chin melts into it, and the smile is cut in after it: round the tip and up into the cheeks
  c.limb({ points: [[0, 1.255, 0.18, 0.130], [0, 1.218, 0.32, 0.100], [0, 1.190, 0.465, 0.074]], bone: 'head', flat: [[0, 1, 0], 0.78], paint: back, melt: 0.06, meltEnd: 0.03, detail: 1.9, tag: 'beak' });
  c.limb({ points: [[0, 1.166, 0.16, 0.096], [0, 1.146, 0.30, 0.082], [0, 1.128, 0.430, 0.058]], bone: 'jaw', flat: [[0, 1, 0], 0.62], paint: pale, melt: 0.035, meltEnd: 0.02, detail: 1.9, tag: 'jaw' });
  c.carve('limb', { points: [[-0.164, 1.256, 0.186, 0.0125], [-0.134, 1.216, 0.240, 0.014], [-0.098, 1.180, 0.330, 0.014], [-0.066, 1.156, 0.450, 0.014], [0, 1.146, 0.520, 0.014], [0.066, 1.156, 0.450, 0.014], [0.098, 1.180, 0.330, 0.014], [0.134, 1.216, 0.240, 0.014], [0.164, 1.256, 0.186, 0.0125]], paint: mouth, melt: 0.007, detail: 2.8 });
  c.both(() => c.eye({ at: [0.137, 1.378, 0.186], size: [0.090, 0.112, 0.070], look: [18, 1], roll: -3 }));
  c.carve('blob', { at: [0, 1.590, -0.06], size: [0.030, 0.02, 0.016], paint: hole, melt: 0.008, detail: 1.4 });

  // White belly, a lighter band beside it that runs up behind the eye
  const front = (x, y, z) => smax(0.045 + Math.abs(x) * 0.30 - z, y - 1.225 - z * 0.05, 0.10);
  for (const tag of ['body', 'head']) {
    c.mark(mid, (x, y, z) => front(x, y, z) - 0.038, { tag });
    c.mark(pale, front, { tag });
  }
  c.mark(pale, (x, y, z) => y - 1.215 + Math.max(0, z - 0.20) * 0.24, { tag: 'beak' });

  // Fin on the back, swept
  c.limb({ points: [[0, 0.90, -0.13, 0.135], [0, 1.08, -0.300, 0.090], [0, 1.23, -0.440, 0.012]], bones: ['chest', 'fin', null], flat: [[1, 0, 0], 0.36], paint: back, melt: 0.05, meltEnd: 0.006, tag: 'fin' });
  // Tail with a fluke
  c.limb({ of: 'tail', r: [0.110, 0.074, 0.048], end: [0, 0.46, -0.565, 0.032], paint: back, melt: 0.07, tag: 'tail' });
  c.both(() => c.limb({ points: [[0.0, 0.420, -0.525, 0.060], [0.20, 0.530, -0.600, 0.092], [0.440, 0.585, -0.600, 0.013]], bone: 'tail3', flat: [[0, 0.62, 0.78], 0.36], paint: back, melt: 0.035, meltEnd: 0.006, tag: 'fluke', detail: 1.2 }));
  c.mark(pale, (x, y, z) => y - 0.315 + Math.abs(z + 0.34) * -0.5 + Math.abs(x) * 0.6, { tag: 'tail' });

  c.both(() => {
    // Flippers: a thin arm that widens, with three soft fingers and a thumb
    c.limb({ of: 'arm*', r: [0.082, 0.104, 0.086], flat: [[0.30, 0.18, 0.93], 0.46], paint: back, melt: 0.05, tag: 'wing*', detail: 1.1 });
    c.limb({ points: [[0.445, 0.560, 0.09, 0.044], [0.490, 0.465, 0.13, 0.036], [0.495, 0.405, 0.135, 0.021]], bones: ['hand*', 'fingers*', null], flat: [[0.85, 0.45, 0], 0.66], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.limb({ points: [[0.450, 0.550, 0.05, 0.050], [0.505, 0.435, 0.06, 0.042], [0.518, 0.355, 0.06, 0.022]], bones: ['hand*', 'fingers*', null], flat: [[0.85, 0.45, 0], 0.66], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.limb({ points: [[0.450, 0.560, 0.01, 0.044], [0.500, 0.470, -0.015, 0.036], [0.510, 0.410, -0.025, 0.021]], bones: ['hand*', 'fingers*', null], flat: [[0.85, 0.45, 0], 0.66], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.limb({ points: [[0.410, 0.625, 0.10, 0.030], [0.415, 0.560, 0.155, 0.032], [0.420, 0.505, 0.172, 0.019]], bones: ['hand*', null, null], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.mark(mid, (x, y, z) => Math.max(front(x, y, z) - 0.038, 0.76 - y), { tag: 'wing*' }); c.mark(pale, (x, y, z) => Math.max(front(x, y, z), 0.76 - y), { tag: 'wing*' });
    c.mark(pale, (x, y) => (x - 0.195) * 0.80 + (y - 0.90) * 0.55 + 0.002 + Math.max(0, 0.58 - y) * 0.24 + Math.max(0, y - 0.70), { tag: 'wing*' });       // light on the inside
    c.grip({ at: [0.415, 0.525, 0.10], thumb: [-0.1, 0.25, 1], fingers: [0.4, -0.9, 0.1] });
    // Legs that end in half a fluke each
    c.limb({ points: [[0.085, 0.500, 0, 0.100], [0.102, 0.410, 0.004, 0.096], [...c.joint('knee*'), 0.072], [...c.joint('foot*'), 0.056]], bones: ['hips', 'leg*', 'knee*', 'foot*'], paint: back, melt: 0.05, tag: 'leg*' });       // begins in the hips: the seat of the shorts stays when a knee goes up
    c.limb({ points: [[0.125, 0.060, -0.03, 0.058], [0.130, 0.045, 0.08, 0.058], [0.115, 0.036, 0.215, 0.030]], bones: ['foot*', null, null], paint: back, melt: 0.04, meltEnd: 0.03, tag: 'leg*', detail: 1.2 });
    c.limb({ points: [[0.130, 0.055, -0.02, 0.055], [0.185, 0.045, 0.09, 0.055], [0.250, 0.034, 0.190, 0.026]], bones: ['foot*', null, null], paint: back, melt: 0.04, meltEnd: 0.03, tag: 'leg*', detail: 1.2 });
    c.mark(pale, (x, y) => y - 0.030, { tag: 'leg*' });
  });

  // Shorts with a white waistband and a stripe down the side
  c.wear('shorts', { paint: cloth, thick: 0.020, inside: [['half', { at: [0, 0.545, 0], out: [0, 1, 0.08] }], ['half', { at: [0, 0.270, 0], out: [0, -1, 0] }], ['half', { at: [0, 0.40, -0.215], out: [0, -0.35, -1] }]], only: ['body', 'legR', 'legL', 'tail'], round: 0.014, detail: 1.1 }, () => {
    c.mark(band, (x, y, z) => Math.min(0.505 - y - z * 0.08, z + 0.182 + (y - 0.40) * 0.35));
    c.both(() => c.mark(band, (x, y, z) => Math.max(Math.abs(z - 0.01) - 0.022, 0.10 - x)));
    for (const [x, y, z] of [[0.115, 0.40, 0.12], [-0.10, 0.36, 0.12], [-0.05, 0.455, 0.15], [0.10, 0.42, -0.14], [-0.11, 0.35, -0.10]]) c.mark(flower, 'blob', { at: [x, y, z], size: 0.036 });
  });
};
