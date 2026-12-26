// The elf: the only person. A round freckle-cheeked face, long ears, copper hair in a high tail, a leaf-edged tunic and soft boots.
export default c => {
  const skin = c.paint('#f0b083', 'plain'), pink = c.paint('#f29a7e', 'plain'), lip = c.paint('#8c2436', 'mouth'), teeth = c.paint('#fffaf0', 'plain'), tongue = c.paint('#ff7d8c', 'mouth');
  const hair = c.paint('#c4431d', 'fur', { fade: { to: '#e8782c', from: [0, 1.35, 0], until: [0, 0.9, -0.3] } }), brow = c.paint('#8f2e17', 'fur');
  const tunic = c.paint('#0fa396', 'cloth', { fade: { to: '#0b7a7c', from: [0, 0.9, 0], until: [0, 0.4, 0] } }), trim = c.paint('#ffd35a', 'cloth'), under = c.paint('#f6ead2', 'cloth'), leggings = c.paint('#4a3a68', 'cloth');
  const boot = c.paint('#8a4b2a', 'rubber'), cuff = c.paint('#d99a5b', 'cloth'), belt = c.paint('#5e3020', 'rubber'), gold = c.paint('#ffc93a', 'metal');

  c.about({
    name: 'Elf', iris: '#35b56f', lid: '#e39c70', pupil: 0.32, irisSize: 0.60,
    moves: { stride: 0.31, lift: 0.16, tempo: 1.06, bounce: 0.05, sway: 0.04, lean: 0.22, arms: 0.95, elbow: 1.5, soft: 0.9, wag: 0.12, jump: 0.42, idle: 1.05, hang: 0.36, cheer: 1.45 },
  });
  c.skeleton({
    hips: [0, 0.54, 0], spine: [0, 0.67, 0], chest: [0, 0.80, 0], neck: [0, 0.955, 0], head: [0, 1.055, 0.01],
    arm: [[0.165, 0.875, 0], [0.295, 0.70, -0.005], [0.385, 0.53, 0.05]], leg: [[0.088, 0.49, 0], [0.108, 0.28, 0.025], [0.112, 0.09, -0.015]], ear: [0.235, 1.285, -0.01],
  });

  // Body in its clothes
  c.limb({ points: [[0, 0.51, 0, 0.128], [0, 0.66, 0.003, 0.120], [0, 0.81, 0, 0.132], [0, 0.915, -0.002, 0.082]], bones: ['hips', 'spine', 'chest', null], paint: tunic, tag: 'torso' });
  c.limb({ points: [[0, 0.93, 0, 0.056], [0, 1.09, 0.005, 0.060]], bones: ['neck', 'head'], paint: skin, melt: 0.015, tag: 'neck' });
  c.both(() => {
    c.limb({ of: 'leg*', r: [0.094, 0.070, 0.056], paint: leggings, melt: 0.04, tag: 'leg*' });
    c.limb({ of: 'arm*', r: [0.072, 0.056, 0.046], paint: tunic, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: skin, size: 0.92, fingers: 4, long: 0.95, spread: 1.1 });
    // Boots: a folded top, a toe that points up a little
    c.limb({ points: [[0.110, 0.235, 0.018, 0.076], [0.112, 0.09, -0.012, 0.070]], bones: ['knee*', 'foot*'], paint: boot, melt: 0.012, tag: 'boot*' });
    c.limb({ points: [[0.110, 0.055, -0.035, 0.068], [0.126, 0.058, 0.075, 0.078], [0.138, 0.062, 0.160, 0.058], [0.146, 0.112, 0.225, 0.014]], bones: ['foot*', null, null, null], paint: boot, melt: 0.03, meltEnd: 0.02, tag: 'boot*', detail: 1.2 });
  });
  c.layer('bits', () => {
    c.both(() => {
      c.ring({ at: [0.110, 0.245, 0.020], R: 0.070, r: [0.024, 0.040], rot: [5, 0, 3], bone: 'knee*', paint: cuff, melt: 0 });
      const h = c.joint('hand*'), e = c.joint('elbow*');
      const at = k => e.map((v, i) => v + (h[i] - v) * k);
      c.limb({ points: [[...at(0.72), 0.058], [...at(0.95), 0.064]], bone: 'elbow*', paint: trim, melt: 0, straight: true });
    });
    c.ring({ at: [0, 0.605, 0.002], R: [0.142, 0.134], r: [0.022, 0.030], bone: 'spine', paint: belt, melt: 0 });
    c.box({ at: [0, 0.605, 0.158], size: [0.042, 0.038, 0.014], round: 0.012, bone: 'spine', paint: gold, melt: 0, rigid: true });
    c.ring({ at: [0, 0.932, 0.004], R: [0.082, 0.080], r: [0.030, 0.032], rot: [10, 0, 0], bone: 'chest', paint: under, melt: 0 });
  }, 0.010);
  // The skirt goes with the legs; its edge is cut like leaves
  c.layer('skirt', () => {
    c.both(() => c.limb({ points: [[0.035, 0.60, 0, 0.105], [0.062, 0.50, 0.0, 0.130], [0.094, 0.36, 0.010, 0.144]], bones: ['hips', 'leg*', null], paint: tunic, melt: 0.09, meltEnd: 0.09 }));
    const hem = (x, y, z) => y - 0.405 - 0.030 * Math.cos(Math.atan2(x, z) * 7);
    c.mark(trim, (x, y, z) => hem(x, y, z) - 0.024);
    c.carve(hem, { melt: 0.004, paint: trim });
  });

  // Head
  c.blob({ at: [0, 1.315, 0], size: [0.262, 0.250, 0.240], egg: -0.10, bone: 'head', paint: skin, tag: 'head', melt: 0.03, detail: 1.3 });
  c.blob({ at: [0, 1.150, 0.115], size: [0.095, 0.068, 0.085], bone: 'head', paint: skin, tag: 'head', melt: 0.08, detail: 1.5 });
  c.both(() => {
    c.blob({ at: [0.130, 1.215, 0.120], size: [0.100, 0.085, 0.085], bone: 'head', paint: skin, tag: 'head', melt: 0.06, detail: 1.4 });
    c.mark(pink, 'blob', { at: [0.170, 1.208, 0.20], size: [0.042, 0.026, 0.08], tag: 'head' });
    c.limb({ points: [[0.225, 1.275, -0.01, 0.055], [0.335, 1.325, -0.035, 0.058], [0.420, 1.385, -0.060, 0.034], [0.505, 1.465, -0.085, 0.005]], bones: ['ear*', null, null, null], flat: [[-0.25, 0.1, 1], 0.42], paint: skin, tag: 'ear', melt: 0.03, meltEnd: 0.006, detail: 1.3 });
    c.carve('limb', { points: [[0.270, 1.290, 0.026, 0.026], [0.345, 1.330, 0.010, 0.034], [0.440, 1.402, -0.030, 0.005]], flat: [[-0.25, 0.1, 1], 0.6], paint: pink, melt: 0.01, detail: 1.4 });
    c.limb({ points: [[0.058, 1.460, 0.218, 0.010], [0.110, 1.474, 0.200, 0.016], [0.166, 1.454, 0.164, 0.008]], bone: 'head', paint: brow, melt: 0.006, detail: 1.5 });
    c.eye({ at: [0.102, 1.325, 0.183], size: [0.080, 0.104, 0.062], look: [14, 1], roll: -4 });
  });
  c.blob({ at: [0, 1.248, 0.246], size: [0.032, 0.028, 0.034], bone: 'head', paint: skin, tag: 'head', melt: 0.03, detail: 2 });
  c.carve('limb', { points: [[-0.078, 1.196, 0.205, 0.006], [-0.045, 1.170, 0.222, 0.014], [0, 1.160, 0.230, 0.020], [0.045, 1.170, 0.222, 0.014], [0.078, 1.196, 0.205, 0.006]], paint: lip, melt: 0.006, detail: 2.4 });
  c.limb({ points: [[-0.048, 1.193, 0.200, 0.013], [0, 1.184, 0.208, 0.015], [0.048, 1.193, 0.200, 0.013]], bone: 'head', paint: teeth, melt: 0.002, detail: 1.6 });
  c.blob({ at: [0, 1.146, 0.184], size: [0.032, 0.010, 0.018], bone: 'head', paint: tongue, melt: 0.003, detail: 1.4 });

  // Hair: a cap that leaves the face free, a fringe swept to one side, a high tail that swings (tail1..3 on the head)
  c.bone('tail1', 'head', [0, 1.50, -0.20]); c.bone('tail2', 'tail1', [0, 1.42, -0.36]); c.bone('tail3', 'tail2', [0, 1.20, -0.42]);
  c.layer('hair', () => {
    const lock = (r, ...points) => c.limb({ points, bone: 'head', paint: hair, melt: r, meltEnd: 0.004 });
    c.blob({ at: [0, 1.350, -0.035], size: [0.288, 0.262, 0.245], bone: 'head', paint: hair, melt: 0 });
    c.carve((x, y, z) => Math.max(0.045 + Math.abs(x) * 0.10 - z, y - 1.492 + x * x * 1.3), { melt: 0.02 });
    c.carve('half', { at: [0, 1.16, -0.08], out: [0, 1, 0.45], melt: 0.03 });
    lock(0.03, [-0.10, 1.560, 0.03, 0.060], [0.03, 1.555, 0.165, 0.052], [0.155, 1.480, 0.175, 0.038], [0.238, 1.375, 0.135, 0.006]);
    lock(0.03, [-0.10, 1.565, 0.0, 0.060], [0.05, 1.590, 0.095, 0.055], [0.190, 1.510, 0.095, 0.045], [0.275, 1.385, 0.070, 0.006]);
    lock(0.03, [-0.09, 1.560, 0.05, 0.055], [-0.165, 1.510, 0.140, 0.042], [-0.232, 1.420, 0.130, 0.032], [-0.255, 1.325, 0.115, 0.006]);
    c.both(() => { lock(0.03, [0.245, 1.40, 0.03, 0.045], [0.262, 1.27, 0.070, 0.030], [0.240, 1.150, 0.095, 0.005]); lock(0.04, [0.17, 1.25, -0.13, 0.07], [0.15, 1.13, -0.13, 0.045], [0.17, 1.03, -0.15, 0.006]); });
    lock(0.04, [0, 1.25, -0.18, 0.08], [0, 1.12, -0.165, 0.05], [0.0, 1.0, -0.18, 0.006]);
    const t = ['tail1', 'tail2', 'tail3', null, null];
    c.limb({ points: [[0, 1.50, -0.20, 0.050], [0, 1.45, -0.345, 0.088], [0, 1.24, -0.420, 0.092], [0, 1.04, -0.385, 0.062], [0, 0.88, -0.45, 0.006]], bones: t, paint: hair, melt: 0.02, meltEnd: 0.004 });
    c.limb({ points: [[0.02, 1.50, -0.20, 0.040], [0.05, 1.45, -0.335, 0.062], [0.06, 1.25, -0.395, 0.066], [0.07, 1.09, -0.35, 0.044], [0.13, 0.98, -0.375, 0.006]], bones: t, paint: hair, melt: 0.012, meltEnd: 0.004 });
  }, 0.0105);
  c.layer('tie', () => c.ring({ at: [0, 1.497, -0.232], R: 0.044, r: [0.022, 0.024], rot: [-68, 0, 0], bone: 'tail1', paint: trim, melt: 0 }), 0.0095);
};
