// The fox: slim and quick, big ears, a sharp face with white cheeks, black socks and gloves, a tail as big as itself.
export default c => {
  const coat = c.paint('#f26a1b', 'fur', { fade: { to: '#d9480f', from: [0, 0.9, 0], until: [0, 0.35, 0] } });
  const white = c.paint('#fff3e2', 'fur'), sock = c.paint('#3a2029', 'fur'), dark = c.paint('#3a2029', 'fur'), inner = c.paint('#ffc9a3', 'fur');
  const nose = c.paint('#1d1420', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth');
  const scarf = c.paint('#22a7e8', 'knit'), scarfEdge = c.paint('#facc15', 'knit');

  c.about({
    name: 'Fox', iris: '#c8741a', lid: '#e2600f', pupil: 0.31, irisSize: 0.60, slit: 1.15,
    moves: { stride: 0.32, lift: 0.17, tempo: 1.04, bounce: 0.05, sway: 0.05, wag: 0.32, soft: 1.15, jump: 0.42, idle: 1.15, hang: 0.34, cheer: 1.35 },
  });
  c.skeleton({
    hips: [0, 0.50, 0], spine: [0, 0.63, 0], chest: [0, 0.77, 0], neck: [0, 0.93, 0.005], head: [0, 1.02, 0.01], jaw: [0, 1.17, 0.14],
    arm: [[0.165, 0.86, 0], [0.30, 0.69, -0.005], [0.40, 0.52, 0.05]], leg: [[0.095, 0.45, 0], [0.115, 0.26, 0.02], [0.12, 0.085, -0.02]],
    ear: [0.17, 1.50, -0.02], tail: [[0, 0.46, -0.12], [0, 0.40, -0.36], [0, 0.56, -0.60]],
  });

  // Body
  c.limb({ points: [[0, 0.47, -0.005, 0.145], [0, 0.62, 0.005, 0.15], [0, 0.78, 0, 0.142], [0, 0.95, 0.0, 0.088]], bones: ['hips', 'spine', 'chest', 'neck'], paint: coat, tag: 'torso' });
  c.both(() => {
    c.limb({ of: 'leg*', r: [0.105, 0.074, 0.052], paint: coat, melt: 0.05, tag: 'leg*' });
    c.foot({ paint: sock, size: [0.074, 0.08, 0.23], toes: 3, turn: 10 });
    c.limb({ of: 'arm*', r: [0.068, 0.056, 0.05], paint: coat, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: sock, size: 1.0, fingers: 3 });
    c.mark(sock, 'half', { at: [0.115, 0.215, 0], out: [0.05, 1, 0.15], tag: 'leg*' });
    c.mark(sock, 'half', { at: [0.335, 0.635, 0.02], out: [-0.62, 0.78, -0.2], tag: 'arm*' });
  });
  // Chest: a white bib with tufts
  c.mark(white, 'blob', { at: [0, 0.70, 0.16], size: [0.105, 0.24, 0.12], on: coat });
  c.tufts({ at: [[0, 0.84, 0.10], [-0.05, 0.86, 0.085], [0.05, 0.86, 0.085]], dir: [[0, -0.7, 0.75], [-0.35, -0.7, 0.6], [0.35, -0.7, 0.6]], r: 0.045, long: 0.12, paint: white, bone: 'chest' });

  // Tail
  c.limb({ of: 'tail', r: [0.055, 0.135, 0.165], end: [0, 0.90, -0.66, 0.012], paint: coat, melt: 0.05, meltEnd: 0.01, tag: 'tail' });
  c.tufts({ at: [[0.07, 0.62, -0.62], [-0.07, 0.62, -0.62], [0, 0.60, -0.70]], dir: [[0.3, 1, -0.1], [-0.3, 1, -0.1], [0, 1, -0.55]], r: 0.085, long: 0.24, paint: coat, bone: 'tail3', melt: 0.05, tag: 'tail' });
  c.mark(white, (x, y, z) => 0.655 + 0.03 * Math.cos(Math.atan2(x, z + 0.62) * 5) - y, { tag: 'tail' });

  // Head
  c.blob({ at: [0, 1.30, 0], size: [0.285, 0.255, 0.25], egg: 0.1, bone: 'head', paint: coat, tag: 'head', melt: 0.05, detail: 1.3 });
  c.both(() => {
    c.limb({ points: [[0.13, 1.225, 0.07, 0.118], [0.25, 1.175, 0.03, 0.082], [0.395, 1.085, -0.02, 0.006]], bone: 'head', paint: coat, tag: 'head', melt: 0.07, meltEnd: 0.01, detail: 1.3 });
    c.limb({ points: [[0.20, 1.28, 0.02, 0.08], [0.29, 1.255, 0.0, 0.05], [0.385, 1.205, -0.04, 0.005]], bone: 'head', paint: coat, tag: 'head', melt: 0.05, meltEnd: 0.01 });
    // Ears
    c.limb({ points: [[0.155, 1.47, -0.02, 0.115], [0.205, 1.64, -0.035, 0.082], [0.245, 1.82, -0.045, 0.01]], bones: ['ear*', null, null], flat: [[0.25, 0, 1], 0.42], paint: coat, tag: 'head', melt: 0.05, meltEnd: 0.01, detail: 1.4 });
    c.carve('limb', { points: [[0.162, 1.50, 0.055, 0.072], [0.205, 1.63, 0.035, 0.05], [0.238, 1.755, 0.015, 0.008]], flat: [[0.25, 0, 1], 0.6], paint: inner, melt: 0.012, detail: 1.6 });
    c.mark(dark, 'half', { at: [0.23, 1.70, 0], out: [-0.25, -1, 0], on: [coat] });
    // Brows
    c.limb({ points: [[0.085, 1.480, 0.184, 0.010], [0.125, 1.494, 0.158, 0.015], [0.172, 1.482, 0.120, 0.007]], bone: 'head', paint: dark, melt: 0.008, detail: 1.5 });
    c.eye({ at: [0.108, 1.332, 0.180], size: [0.084, 0.108, 0.066], look: [15, 2], roll: -5 });
  });
  // Muzzle
  c.limb({ points: [[0, 1.215, 0.17, 0.115], [0, 1.202, 0.275, 0.078], [0, 1.21, 0.355, 0.050]], bone: 'head', paint: white, melt: 0.06, detail: 2, tag: 'muzzle' });
  c.mouth({ skin: white, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.128, 0.165], size: [0.108, 0.064, 0.112], melt: 0.04 }, line: [[0.124, 1.196, 0.196, 0.008], [0.072, 1.146, 0.246, 0.018], [0, 1.126, 0.268, 0.024]], tongue: { at: [0, 1.113, 0.242] } });
  c.blob({ at: [0, 1.246, 0.392], size: [0.048, 0.036, 0.032], bone: 'head', paint: nose, melt: 0.006, rigid: true, detail: 1.8 });
  // The mask: white cheeks up to the eyes, orange down the nose
  c.both(() => c.mark(white, (x, y, z) => { const top = 1.20 + Math.max(0, x - 0.16) * 0.35; return Math.max(y - top, 0.02 - z - x * 0.35, 0.0 - x); }, { tag: 'head', on: coat }));
  c.mark(coat, (x, y, z) => Math.max(1.232 + Math.abs(x) * 0.55 - y - (z - 0.2) * 0.05, z - 0.40), { on: white, tag: 'muzzle' });

  // A scarf
  c.layer('scarf', () => {
    c.ring({ at: [0, 0.960, 0.005], R: [0.112, 0.108], r: [0.044, 0.05], rot: [8, 0, 0], bone: 'neck', paint: scarf, melt: 0 });
    c.ring({ at: [0, 0.90, 0.012], R: [0.128, 0.122], r: [0.038, 0.04], rot: [10, 0, 6], bone: 'chest', paint: scarf, melt: 0.02 });
    c.limb({ points: [[0.09, 0.90, 0.12, 0.034], [0.125, 0.80, 0.165, 0.044], [0.135, 0.68, 0.175, 0.05]], bones: ['chest', null, null], flat: [[0.3, 0.1, 1], 0.42], paint: scarf, melt: 0.02 });
    c.mark(scarfEdge, (x, y) => Math.abs(y - 0.70) - 0.014);
  }, 0.010);
};
