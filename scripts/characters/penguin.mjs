// The penguin: a warm egg on big feet, no neck, flippers, a knitted hat. It waddles.
export default c => {
  const back = c.paint('#22335f', 'feather', { fade: { to: '#16213f', from: [0, 1.0, 0], until: [0, 0.3, 0] } }), white = c.paint('#fbfaf5', 'feather'), sun = c.paint('#ffb62e', 'feather', { fade: { to: '#ffe9a8', from: [0, 1.05, 0.2], until: [0, 0.86, 0.25] } });
  const beak = c.paint('#ff9d1f', 'horn'), under = c.paint('#e87410', 'horn'), feet = c.paint('#ff9421', 'rubber'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth');
  const wool = c.paint('#12a594', 'knit'), rib = c.paint('#c8fff0', 'knit'), pom = c.paint('#ffd23f', 'knit');

  c.about({
    name: 'Penguin', iris: '#3f97e6', lid: '#dfe6f5', pupil: 0.34, irisSize: 0.60,
    moves: { hide: 0.08, stride: 0.13, lift: 0.085, tempo: 1.12, bounce: 0.045, sway: 0.24, yaw: 0.34, lean: 0.12, arms: 0.35, elbow: 0.25, hang: 0.18, flap: 0.55, jump: 0.30, wag: 0.4, soft: 0.8, toe: 0.7, cheer: 1.55 },
  });
  c.skeleton({
    hips: [0, 0.36, 0], spine: [0, 0.54, 0], chest: [0, 0.78, 0], neck: [0, 1.0, 0], head: [0, 1.08, 0.01], jaw: [0, 1.185, 0.20],
    arm: [[0.25, 0.94, 0], [0.42, 0.76, 0.0], [0.52, 0.58, 0.03]], leg: [[0.125, 0.27, 0.0], [0.135, 0.17, 0.03], [0.14, 0.075, 0.0]],
    tail: [[0, 0.24, -0.22], [0, 0.17, -0.33]],
  });

  // Body: one pear from the feet to the crown
  c.limb({ points: [[0, 0.42, 0.01, 0.300], [0, 0.56, 0.035, 0.338], [0, 0.80, 0.01, 0.262], [0, 1.0, 0.0, 0.215]], bones: ['hips', 'spine', 'chest', 'neck'], bend: 0.8, paint: back, tag: 'body' });
  c.blob({ at: [0, 1.29, 0.005], size: [0.305, 0.258, 0.268], egg: 0.12, bone: 'head', paint: back, tag: 'head', melt: 0.10, detail: 1.3 });
  c.both(() => c.blob({ at: [0.115, 1.215, 0.115], size: [0.13, 0.11, 0.10], bone: 'head', paint: back, tag: 'head', melt: 0.06, detail: 1.4 }));       // cheeks
  c.limb({ of: 'tail', r: [0.095, 0.05], end: [0, 0.145, -0.42, 0.012], flat: [[0, 1, -0.3], 0.5], paint: back });

  // White front, in the face two arches over the eyes that meet in a point
  c.mark(white, 'limb', { points: [[0, 0.38, 0.30, 0.245], [0, 0.60, 0.33, 0.268], [0, 0.86, 0.25, 0.195], [0, 1.02, 0.23, 0.135], [0, 1.12, 0.25, 0.15]], on: back });
  c.both(() => c.mark(white, 'blob', { at: [0.098, 1.285, 0.22], size: [0.122, 0.150, 0.16], rot: [0, 0, -8], on: back }));
  c.mark(white, 'blob', { at: [0, 1.10, 0.24], size: [0.15, 0.13, 0.14], on: back });
  c.mark(sun, 'limb', { points: [[-0.17, 1.03, 0.19, 0.03], [0, 0.955, 0.24, 0.062], [0.17, 1.03, 0.19, 0.03]], on: white });

  // Beak
  c.limb({ points: [[0, 1.232, 0.215, 0.062], [0, 1.222, 0.30, 0.045], [0, 1.196, 0.385, 0.012]], bone: 'head', flat: [[0, 1, 0.12], 0.72], paint: beak, melt: 0.014, meltEnd: 0.004, detail: 2 });
  c.carve('blob', { at: [0, 1.186, 0.27], size: [0.040, 0.012, 0.085], rot: [6, 0, 0], paint: mouth, melt: 0.006, detail: 2 });
  c.limb({ points: [[0, 1.180, 0.205, 0.044], [0, 1.166, 0.27, 0.028], [0, 1.166, 0.315, 0.008]], bone: 'jaw', flat: [[0, 1, 0], 0.55], paint: under, melt: 0.008, meltEnd: 0.004, detail: 2 });
  c.blob({ at: [0, 1.182, 0.262], size: [0.024, 0.008, 0.04], bone: 'jaw', paint: tongue, melt: 0.003, detail: 1.4 });
  c.both(() => c.eye({ at: [0.110, 1.302, 0.208], size: [0.086, 0.106, 0.062], look: [16, 1], roll: -4 }));

  c.both(() => {
    // Flippers: flat, with three blunt feathers that can hold something
    c.limb({ of: 'arm*', r: [0.082, 0.098, 0.078], flat: [[0.80, 0.55, 0], 0.46], paint: back, melt: 0.05, tag: 'wing*', detail: 1.2 });
    c.limb({ points: [[0.520, 0.580, 0.055, 0.044], [0.565, 0.490, 0.085, 0.036], [0.585, 0.430, 0.095, 0.022]], bones: ['hand*', null, null], flat: [[0.85, 0.45, 0], 0.62], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.limb({ points: [[0.525, 0.570, 0.02, 0.048], [0.580, 0.460, 0.025, 0.04], [0.605, 0.385, 0.03, 0.022]], bones: ['hand*', null, null], flat: [[0.85, 0.45, 0], 0.62], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.limb({ points: [[0.520, 0.580, -0.02, 0.044], [0.565, 0.495, -0.035, 0.036], [0.585, 0.435, -0.04, 0.022]], bones: ['hand*', null, null], flat: [[0.85, 0.45, 0], 0.62], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.limb({ points: [[0.470, 0.670, 0.07, 0.03], [0.490, 0.605, 0.125, 0.032], [0.510, 0.560, 0.145, 0.02]], bones: ['hand*', null, null], paint: back, melt: 0.03, meltEnd: 0.006, tag: 'wing*' });
    c.mark(white, (x, y, z) => (x - 0.245) * 0.80 + (y - 0.93) * 0.55 + 0.034 + Math.max(0, 0.80 - y) * 0.03, { tag: 'wing*' });       // light on the inside
    c.grip({ at: [0.49, 0.555, 0.085], thumb: [-0.1, 0.25, 1], fingers: [0.4, -0.9, 0.1] });
    // Legs and feet
    c.limb({ of: 'leg*', r: [0.12, 0.075, 0.048], paint: back, melt: 0.05, tag: 'leg*' });
    c.mark(feet, 'half', { at: [0, 0.125, 0], out: [0, 1, 0], tag: 'leg*' });
    for (const [a, long] of [[-20, 0.90], [8, 1], [36, 0.90]]) {
      const s = Math.sin(a * Math.PI / 180) * long, k = Math.cos(a * Math.PI / 180) * long;
      c.limb({ points: [[0.14, 0.05, 0.0, 0.052], [0.14 + s * 0.11, 0.042, k * 0.12, 0.044], [0.14 + s * 0.20, 0.040, k * 0.225, 0.040]], bones: ['foot*', null, null], paint: feet, melt: 0.05, meltEnd: 0.03, detail: 1.2 });
    }
    c.limb({ points: [[0.14, 0.045, 0.0, 0.03], [0.135, 0.03, -0.075, 0.022]], bone: 'foot*', paint: feet, melt: 0.03 });
  });

  // Hat
  c.wear('hat', { paint: wool, thick: 0.026, inside: ['half', { at: [0, 1.435, -0.03], out: [0, -1, 0.28] }], only: ['head'], round: 0.02 });
  c.layer('brim', () => {
    c.ring({ at: [0, 1.432, -0.018], R: [0.258, 0.236], r: [0.032, 0.042], rot: [-15.5, 0, 0], bone: 'head', paint: rib, melt: 0 });
    c.limb({ points: [[0, 1.57, -0.05, 0.09], [0.0, 1.61, -0.07, 0.05]], bone: 'head', paint: wool, melt: 0.02 });
    c.blob({ at: [0.0, 1.665, -0.09], size: 0.07, bone: 'head', paint: pom, melt: 0.01 });
  });
};
