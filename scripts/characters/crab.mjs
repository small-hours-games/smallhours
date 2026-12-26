// The crab: wide and low, a boxer. A broad spiked shell that is also its face, eyes on stalks, big claws held high, two strong legs and four small ones.
export default c => {
  const shell = c.paint('#f04028', 'shell', { fade: { to: '#c81f3a', from: [0, 0.95, 0], until: [0, 0.45, 0] } }), limb = c.paint('#ff6a3c', 'shell', { fade: { to: '#d92f35', from: [0, 0.75, 0], until: [0, 0.2, 0] } });
  const claw = c.paint('#f2432b', 'shell'), tip = c.paint('#fff0d6', 'horn'), belly = c.paint('#ffd7a3', 'shell'), line = c.paint('#eda56b', 'shell'), spot = c.paint('#ff8f4d', 'shell');
  const mouth = c.paint('#6d1630', 'mouth'), tongue = c.paint('#ff8a92', 'mouth'), brow = c.paint('#a3172f', 'shell');

  c.about({
    name: 'Crab', iris: '#ffc93a', lid: '#e23a2b', pupil: 0.32, irisSize: 0.60, slit: 0.8,
    moves: { stride: 0.17, lift: 0.10, tempo: 1.22, bounce: 0.045, sway: 0.09, lean: 0.12, yaw: 0.16, arms: 0.30, elbow: 0.35, hang: 0.02, soft: 0.45, jump: 0.34, idle: 1.35, toe: 0.4, cheer: 0.18, head: 0.6 },
  });
  c.skeleton({
    hips: [0, 0.52, 0], spine: [0, 0.58, 0], chest: [0, 0.66, 0], neck: [0, 0.71, 0], head: [0, 0.76, 0],
    arm: [[0.360, 0.68, 0.13], [0.555, 0.57, 0.17], [0.605, 0.77, 0.24]], leg: [[0.165, 0.52, 0.03], [0.260, 0.31, 0.09], [0.235, 0.075, 0.02]],
  });
  c.both(() => { c.bone('stalk*', 'head', [0.135, 0.98, 0.13]); c.bone('fingers*', 'hand*', [0.565, 0.945, 0.283]); });
  const legs = { 1: [[0.285, 0.55, -0.05], [0.475, 0.44, -0.09]], 2: [[0.235, 0.54, -0.15], [0.375, 0.42, -0.27]] };
  c.both(() => { for (const i of [1, 2]) legs[i].forEach((p, j) => c.bone(`side${i}*${j + 1}`, j ? `side${i}*1` : 'hips', p)); });

  // Belly below, shell above: a wide shield with a rim
  c.blob({ at: [0, 0.62, 0.0], size: [0.340, 0.165, 0.250], bone: 'chest', paint: belly, tag: 'belly', melt: 0.03 });
  c.blob({ at: [0, 0.53, 0.0], size: [0.230, 0.090, 0.180], bone: 'hips', paint: belly, tag: 'belly', melt: 0.06 });
  c.blob({ at: [0, 0.845, 0.0], size: [0.460, 0.235, 0.315], bone: 'head', paint: shell, tag: 'shell', melt: 0.03, detail: 1.2 });
  c.limb({ points: [[-0.375, 0.835, 0.0, 0.085], [0, 0.80, 0.03, 0.10], [0.375, 0.835, 0.0, 0.085]], bone: 'head', paint: shell, tag: 'shell', melt: 0.06 });
  c.both(() => {
    for (const [x, y, z, dx, dz, l] of [[0.405, 0.900, 0.070, 1, 0.25, 0.095], [0.420, 0.880, -0.045, 1, -0.2, 0.105], [0.365, 0.880, -0.150, 0.85, -0.6, 0.090]]) { const k = Math.hypot(dx, dz, 0.55) / l; c.limb({ points: [[x, y, z, 0.044], [x + dx / k, y + 0.55 / k, z + dz / k, 0.007]], bone: 'head', paint: shell, tag: 'shell', melt: 0.03, meltEnd: 0.003 }); }
    // Eyes on stalks
    c.limb({ points: [[0.135, 0.96, 0.125, 0.056], [0.148, 1.085, 0.145, 0.047], [0.163, 1.18, 0.150, 0.062]], bones: ['stalk*', null, null], paint: limb, tag: 'stalk', melt: 0.05, meltEnd: 0.03, detail: 1.1 });
  });
  for (const [k, S] of [[1, 'R'], [-1, 'L']]) {
    c.blob({ at: [0.168 * k, 1.275, 0.135], size: [0.124, 0.128, 0.114], bone: 'stalk' + S, paint: limb, tag: 'stalk', melt: 0.03, detail: 1.3 });
    c.side = k; c.eye({ at: [0.174, 1.282, 0.180], size: [0.106, 0.118, 0.086], look: [11, 0], bone: 'stalk' + S }); c.side = 0;
    c.limb({ points: [[0.090 * k, 1.392, 0.190, 0.014], [0.165 * k, 1.412, 0.172, 0.022], [0.245 * k, 1.372, 0.130, 0.012]], bone: 'stalk' + S, paint: brow, melt: 0.010, detail: 1.2 });
  }

  // Face: a big lopsided grin across the front of the shell
  c.carve('limb', { points: [[-0.235, 0.870, 0.262, 0.008], [-0.160, 0.812, 0.299, 0.023], [0, 0.782, 0.328, 0.040], [0.160, 0.812, 0.299, 0.023], [0.235, 0.870, 0.262, 0.008]], paint: mouth, melt: 0.010, detail: 1.9 });
  c.blob({ at: [0.02, 0.757, 0.283], size: [0.080, 0.022, 0.030], bone: 'head', paint: tongue, melt: 0.004, detail: 1.5 });
  c.both(() => c.mark(spot, 'blob', { at: [0.285, 0.838, 0.24], size: [0.045, 0.030, 0.08], tag: 'shell' }));

  // Colours of the shell: a pale lip along its lower edge, spots, a pattern on the back
  c.mark(belly, (x, y, z) => y - 0.722 - x * x * 0.42 - Math.max(0, -z) * 0.05, { tag: 'shell' });
  c.mark(line, (x, y) => Math.min(Math.abs(y - 0.585 - x * x * 0.5), Math.abs(y - 0.515 - x * x * 0.5)) - 0.007, { on: belly, tag: 'belly' });
  for (const [x, y, z, r] of [[0, 1.05, -0.09, 0.058], [0.15, 1.02, -0.13, 0.040], [-0.15, 1.02, -0.13, 0.040], [0.27, 0.985, -0.06, 0.046], [-0.27, 0.985, -0.06, 0.046], [0.09, 0.93, -0.275, 0.042], [-0.09, 0.93, -0.275, 0.042], [0.22, 0.90, -0.255, 0.032], [-0.22, 0.90, -0.255, 0.032], [0, 0.835, -0.31, 0.034]]) c.mark(spot, 'blob', { at: [x, y, z], size: r, tag: 'shell' });

  c.both(() => {
    // Arms, held up like a boxer's, and claws
    c.limb({ of: 'arm*', r: [0.070, 0.068, 0.056], paint: limb, melt: 0.04, tag: 'arm*' });
    c.blob({ at: [0.562, 0.572, 0.172], size: 0.078, bone: 'elbow*', paint: claw, melt: 0.02, tag: 'arm*' });
    c.blob({ at: [0.630, 0.895, 0.275], size: [0.128, 0.130, 0.098], rot: [0, 0, -8], bone: 'hand*', paint: claw, melt: 0.02, tag: 'claw*', detail: 1.2 });
    c.limb({ points: [[0.690, 0.950, 0.280, 0.082], [0.735, 1.075, 0.290, 0.060], [0.690, 1.175, 0.300, 0.036], [0.625, 1.215, 0.305, 0.010]], bone: 'hand*', flat: [[0, 0, 1], 0.88], paint: claw, melt: 0.04, meltEnd: 0.004, tag: 'claw*', detail: 1.3 });
    c.limb({ points: [[0.560, 0.950, 0.285, 0.060], [0.520, 1.050, 0.298, 0.042], [0.530, 1.120, 0.303, 0.026], [0.567, 1.160, 0.306, 0.009]], bones: ['hand*', 'fingers*', null, null], bend: 0.7, flat: [[0, 0, 1], 0.88], paint: claw, melt: 0.03, meltEnd: 0.004, tag: 'claw*', detail: 1.3 });
    c.mark(tip, (x, y) => 1.105 - y - Math.max(0, x - 0.6) * -0.25, { tag: 'claw*' });
    c.mark(spot, 'blob', { at: [0.655, 0.895, 0.185], size: 0.040, tag: 'claw*' }); c.mark(spot, 'blob', { at: [0.655, 0.880, 0.375], size: 0.036, tag: 'claw*' });
    c.grip({ at: [0.622, 1.045, 0.292], thumb: [0, 0.1, 1], fingers: [0.05, 1, 0.1] });
    // The two that carry it
    c.limb({ of: 'leg*', r: [0.088, 0.074, 0.050], paint: limb, melt: 0.04, tag: 'leg*' });
    c.blob({ at: [0.262, 0.312, 0.095], size: 0.080, bone: 'knee*', paint: claw, melt: 0.02, tag: 'leg*' });
    c.limb({ points: [[0.235, 0.078, 0.02, 0.056], [0.240, 0.048, 0.085, 0.052], [0.250, 0.026, 0.165, 0.022]], bones: ['foot*', null, null], paint: limb, melt: 0.04, meltEnd: 0.02, tag: 'leg*' });
    c.mark(tip, (x, y, z) => Math.max(0.112 - z, y - 0.10), { tag: 'leg*' });
    // The four at the side
    for (const i of [1, 2]) {
      const [p, q] = legs[i], end = i === 1 ? [0.560, 0.19, -0.115] : [0.440, 0.17, -0.375];
      c.limb({ points: [[...p, 0.056], [...q, 0.050], [...end, 0.012]], bones: [`side${i}*1`, `side${i}*2`, null], paint: limb, melt: 0.04, meltEnd: 0.004, tag: 'side*', straight: true });
    }
    c.mark(tip, (x, y) => y - 0.255, { tag: 'side*' });
  });
};
