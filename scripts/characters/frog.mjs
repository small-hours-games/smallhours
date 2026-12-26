// The frog: a tree frog, all mouth and legs. Eyes on top of a wide flat head, round orange finger tips, long folded legs. It hops a little.
export default c => {
  const green = c.paint('#5cc82f', 'wet', { fade: { to: '#2f9a35', from: [0, 1.0, 0], until: [0, 0.2, 0] } }), pale = c.paint('#f1f7bd', 'wet'), dark = c.paint('#2b8a3a', 'wet');
  const side = c.paint('#2f9fe8', 'wet'), pad = c.paint('#ff8a1f', 'wet'), mouth = c.paint('#7d1c3c', 'mouth'), hole = c.paint('#1f6b2f', 'plain');

  c.about({
    name: 'Frog', iris: '#ff6a2a', lid: '#4db52c', pupil: 0.33, irisSize: 0.64, slit: 0.8,
    moves: { stride: 0.30, lift: 0.20, tempo: 0.86, bounce: 0.10, sway: 0.04, hop: 0.35, lean: 0.30, arms: 0.7, elbow: 1.1, hang: 0.22, jump: 0.58, idle: 1.2, crouch: 0.012, toe: 0.8, cheer: 1.45 },
  });
  c.skeleton({
    hips: [0, 0.50, -0.02], spine: [0, 0.62, 0], chest: [0, 0.75, 0.01], neck: [0, 0.90, 0.01], head: [0, 0.98, 0.01],
    arm: [[0.165, 0.83, 0.01], [0.32, 0.66, -0.01], [0.42, 0.50, 0.06]], leg: [[0.115, 0.47, -0.02], [0.225, 0.29, 0.075], [0.175, 0.075, -0.05]],
  });
  c.both(() => c.bone('fingers*', 'hand*', [0.447, 0.445, 0.07]));
  const HEAD = { at: [0, 1.215, 0.0], size: [0.395, 0.222, 0.285] };
  /** The skin of the head in front, at x and y. */
  const front = (x, y, out = 0) => [x, y, HEAD.at[2] + out + HEAD.size[2] * Math.sqrt(Math.max(0, 1 - (x / HEAD.size[0]) ** 2 - ((y - HEAD.at[1]) / HEAD.size[1]) ** 2))];

  // Body: a small pear, belly forward
  c.limb({ points: [[0, 0.50, -0.02, 0.160], [0, 0.60, 0.02, 0.188], [0, 0.77, 0.01, 0.148], [0, 0.93, 0.01, 0.128]], bones: ['hips', 'spine', 'chest', 'neck'], paint: green, tag: 'torso' });

  // Head
  c.blob({ ...HEAD, bone: 'head', paint: green, tag: 'head', melt: 0.07, detail: 1.3 });
  c.both(s => {
    c.blob({ at: [0.185, 1.40, 0.035], size: [0.135, 0.135, 0.125], bone: 'head', paint: green, tag: 'head', melt: 0.07, detail: 1.4 });
    c.eye({ at: [0.196, 1.424, 0.098], size: [0.106, 0.118, 0.082], look: [14, 2], roll: 0 });
    c.mark(hole, 'blob', { at: front(0.036, 1.285), size: [0.012, 0.017, 0.04], rot: [0, 0, 20], tag: 'head' });
  });
  // The mouth: from ear to ear
  const lip = [[-0.315, 1.215, 0.006], [-0.245, 1.160, 0.012], [-0.12, 1.123, 0.023], [0, 1.108, 0.034], [0.12, 1.123, 0.023], [0.245, 1.160, 0.012], [0.315, 1.215, 0.006]];
  c.carve('limb', { points: lip.map(([x, y, r]) => [...front(x, y), r]), paint: mouth, melt: 0.008, detail: 2 });

  // Pale from the lips down the belly, blue sides between
  c.mark(pale, (x, y, z) => Math.max(y - (1.122 + 0.92 * x * x), y - (1.09 + z * 1.15)), { tag: 'head', on: green });
  c.mark(pale, 'limb', { points: [[0, 0.44, 0.17, 0.085], [0, 0.61, 0.22, 0.150], [0, 0.82, 0.17, 0.125], [0, 1.0, 0.15, 0.16]], on: green, tag: 'torso' });
  // Dark spots over the back
  for (const [x, y, z, r] of [[0, 1.43, -0.10, 0.05], [0.12, 1.34, -0.22, 0.055], [-0.13, 1.30, -0.24, 0.045], [0.02, 1.18, -0.27, 0.05], [0.25, 1.22, -0.18, 0.04], [-0.27, 1.19, -0.16, 0.045]]) c.mark(dark, 'blob', { at: [x, y, z], size: r, tag: 'head' });
  for (const [x, y, z, r] of [[0.06, 0.80, -0.14, 0.045], [-0.07, 0.68, -0.15, 0.05], [0.05, 0.56, -0.17, 0.045]]) c.mark(dark, 'blob', { at: [x, y, z], size: r, tag: 'torso' });

  c.both(() => {
    // Arms: thin, with three long fingers and a thumb, each with a round tip
    c.limb({ of: 'arm*', r: [0.058, 0.044, 0.040], paint: green, melt: 0.05, tag: 'arm*', detail: 1.1 });
    c.blob({ at: [0.437, 0.473, 0.068], size: [0.050, 0.060, 0.058], rot: [0, 0, 30], bone: 'hand*', paint: green, melt: 0.03, tag: 'arm*' });
    for (const [n, p] of [[[0.440, 0.440, 0.10], [0.462, 0.375, 0.135], [0.452, 0.330, 0.140]], [[0.452, 0.435, 0.07], [0.490, 0.360, 0.080], [0.484, 0.308, 0.082]], [[0.452, 0.440, 0.04], [0.490, 0.380, 0.020], [0.490, 0.330, 0.012]], [[0.415, 0.480, 0.10], [0.405, 0.455, 0.155], [0.398, 0.420, 0.180]]].entries()) {
      const bone = n < 3 ? 'fingers*' : 'hand*';
      c.limb({ points: p.map((q, i) => [...q, [0.028, 0.023, 0.020][i]]), bones: [bone, null, null], paint: green, melt: 0.025, meltEnd: 0.004, detail: 1.4 });
      c.blob({ at: p[2], size: 0.036, bone, paint: pad, melt: 0.008, detail: 1.4 });
    }
    c.grip({ at: [0.415, 0.415, 0.10], thumb: [-0.05, 0.1, 1], fingers: [0.35, -0.93, 0.1] });
    // Legs: a strong thigh out to the side, a thin shin back in, a long foot
    c.limb({ points: [[...c.joint('leg*'), 0.112], [0.18, 0.38, 0.035, 0.105], [...c.joint('knee*'), 0.066], [0.205, 0.18, 0.005, 0.052], [...c.joint('foot*'), 0.040]], bones: ['leg*', null, 'knee*', null, 'foot*'], paint: green, melt: 0.05, tag: 'leg*' });
    c.mark(dark, (x, y, z) => Math.min(Math.abs(y - 0.40 + z * 0.35) - 0.018, Math.abs(y - 0.31 + z * 0.35) - 0.014, Math.abs(y - 0.18) - 0.013, 1), { tag: 'leg*' });
    for (const [a, long] of [[-24, 0.86], [8, 1], [42, 0.90]]) {
      const x = Math.sin(a * Math.PI / 180) * long, z = Math.cos(a * Math.PI / 180) * long, at = (k, y, r) => [0.175 + x * k, y, -0.05 + z * k, r];
      c.limb({ points: [at(0, 0.05, 0.044), at(0.14, 0.040, 0.030), at(0.27, 0.030, 0.026)], bones: ['foot*', null, null], paint: green, melt: 0.045, meltEnd: 0.03, detail: 1.2 });
      c.blob({ at: at(0.285, 0.036, 0).slice(0, 3), size: [0.044, 0.036, 0.044], bone: 'foot*', paint: pad, melt: 0.008, detail: 1.2 });
    }
    c.blob({ at: [0.20, 0.020, 0.075], size: [0.100, 0.016, 0.105], rot: [0, 8, 0], bone: 'foot*', paint: pale, melt: 0.02 });       // the web
  });
  c.both(() => c.mark(side, 'limb', { points: [[0.150, 0.80, 0.045, 0.030], [0.190, 0.65, 0.065, 0.046], [0.170, 0.52, 0.055, 0.030]], on: green, tag: 'torso' }));
};
