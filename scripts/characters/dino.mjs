// The dinosaur: a small T-rex. A big square jaw with a few teeth, a heavy tail that balances it, thick legs, short strong arms, orange plates down the back.
export default c => {
  const skin = c.paint('#14b39a', 'rubber', { fade: { to: '#0b7f86', from: [0, 1.0, 0], until: [0, 0.2, 0] } }), belly = c.paint('#ffe7a6', 'rubber'), line = c.paint('#f0c472', 'rubber');
  const stripe = c.paint('#0a5f78', 'rubber'), plate = c.paint('#ff7a1f', 'horn', { fade: { to: '#ffc23a', from: [0, 0, 0], until: [0, 1.9, 0] } }), claw = c.paint('#fff4dc', 'horn');
  const mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth'), hole = c.paint('#075063', 'plain');

  c.about({
    name: 'Dino', iris: '#ffc21f', lid: '#10a08d', pupil: 0.32, irisSize: 0.60, slit: 1.25,
    moves: { stride: 0.30, lift: 0.16, tempo: 0.90, bounce: 0.055, sway: 0.10, lean: 0.34, yaw: 0.26, arms: 0.55, elbow: 0.9, hang: 0.10, wag: 0.30, soft: 0.75, jump: 0.34, idle: 0.9, toe: 0.9, cheer: 1.25, crouch: 0.01 },
  });
  c.skeleton({
    hips: [0, 0.50, -0.03], spine: [0, 0.64, -0.01], chest: [0, 0.80, 0.02], neck: [0, 0.96, 0.03], head: [0, 1.06, 0.03], jaw: [0, 1.185, 0.05],
    arm: [[0.165, 0.84, 0.06], [0.325, 0.69, 0.06], [0.425, 0.53, 0.135]], leg: [[0.125, 0.47, -0.03], [0.165, 0.28, 0.045], [0.155, 0.095, -0.03]],
    tail: [[0, 0.45, -0.16], [0.06, 0.32, -0.40], [0.22, 0.29, -0.58]],
  });

  // Body and tail: one heavy line
  c.limb({ points: [[0, 0.50, -0.03, 0.180], [0, 0.63, 0.0, 0.192], [0, 0.80, 0.02, 0.158], [0, 0.98, 0.02, 0.125]], bones: ['hips', 'spine', 'chest', 'neck'], paint: skin, tag: 'torso' });
  c.limb({ of: 'tail', r: [0.155, 0.100, 0.062], end: [0.43, 0.46, -0.66, 0.014], paint: skin, melt: 0.09, meltEnd: 0.01, tag: 'tail' });

  // Head: a skull, a long square snout, brow bones, a jaw that opens
  c.blob({ at: [0, 1.335, -0.015], size: [0.285, 0.258, 0.258], egg: 0.15, bone: 'head', paint: skin, tag: 'head', melt: 0.06, detail: 1.3 });
  c.box({ at: [0, 1.265, 0.225], size: [0.205, 0.092, 0.190], round: 0.086, rot: [4, 0, 0], bone: 'head', paint: skin, tag: 'head', melt: 0.08, detail: 1.6 });
  c.both(() => {
    c.blob({ at: [0.100, 1.330, 0.345], size: [0.066, 0.045, 0.055], bone: 'head', paint: skin, tag: 'head', melt: 0.04, detail: 1.6 });
    c.carve('blob', { at: [0.105, 1.350, 0.394], size: [0.018, 0.014, 0.022], paint: hole, melt: 0.006, detail: 2 });
    c.limb({ points: [[0.080, 1.525, 0.150, 0.018], [0.145, 1.545, 0.130, 0.030], [0.215, 1.505, 0.080, 0.018]], bone: 'head', paint: skin, tag: 'head', melt: 0.04, detail: 1.3 });
    c.eye({ at: [0.130, 1.412, 0.164], size: [0.094, 0.112, 0.072], look: [17, 2], roll: -4 });
  });
  // Mouth: the gap between snout and jaw, wider at the front
  c.carve('box', { at: [0, 1.163, 0.275], size: [0.32, 0.017, 0.225], round: 0.015, rot: [9, 0, 0], paint: mouth, melt: 0.008, detail: 1.7 });
  c.blob({ at: [0, 1.112, 0.160], size: [0.200, 0.066, 0.225], rot: [9, 0, 0], bone: 'jaw', paint: belly, tag: 'jaw', melt: 0.03, detail: 1.6 });
  c.blob({ at: [0, 1.150, 0.225], size: [0.100, 0.020, 0.125], rot: [9, 0, 0], bone: 'jaw', paint: tongue, melt: 0.004, detail: 1.5 });
  c.both(() => {
    for (const [x, z, y] of [[0.060, 0.392, 1.180], [0.145, 0.358, 1.182], [0.182, 0.270, 1.194]]) c.limb({ points: [[x, y + 0.012, z, 0.021], [x, y - 0.026, z + 0.004, 0.006]], bone: 'head', paint: claw, melt: 0.003, detail: 1.6 });
  });

  // Colours: a scaled belly, stripes over back and tail
  c.mark(belly, 'limb', { points: [[0, 0.40, 0.14, 0.105], [0, 0.60, 0.17, 0.140], [0, 0.82, 0.16, 0.112], [0, 1.02, 0.14, 0.12]], on: skin, tag: 'torso' });
  c.mark(line, (x, y) => Math.min(...[0.44, 0.535, 0.63, 0.725, 0.82, 0.905].map(h => Math.abs(y - h - x * x * 1.5) - 0.0075)), { on: belly, tag: 'torso' });
  c.mark(belly, (x, y, z) => y - (0.335 - (z + 0.42) * -0.10 - 0.045) + Math.abs(x) * 0.1, { on: skin, tag: 'tail' });
  c.mark(stripe, (x, y, z) => Math.max(Math.abs(z + 0.385 + Math.abs(x) * 0.6) - 0.026 + Math.max(0, 0.36 - y) * 0.28, 0.30 - y), { on: skin, tag: 'tail' });
  c.mark(stripe, (x, y, z) => Math.max(Math.abs(z + 0.555 + Math.abs(x) * 0.6) - 0.024, 0.255 - y), { on: skin, tag: 'tail' });
  c.mark(stripe, (x, y, z) => Math.max(Math.abs(z + 0.705 + Math.abs(x) * 0.6) - 0.020, 0.265 - y), { on: skin, tag: 'tail' });
  for (const h of [0.60, 0.74, 0.88]) c.mark(stripe, (x, y, z) => Math.max(Math.abs(y - h + Math.abs(x) * 0.55) - 0.024 + Math.max(0, Math.abs(x) - 0.06) * 0.14, z + 0.015), { on: skin, tag: 'torso' });

  for (const [y, z] of [[1.47, 0], [1.37, 0]]) c.mark(stripe, (x, y0, z0) => Math.max(Math.abs(y0 - y + Math.abs(x) * 0.35) - 0.026 + Math.max(0, 0.24 - Math.abs(x)) * 0.0 + Math.max(0, z0 + 0.14) * 0.18, z0 + 0.02, 0.07 - Math.abs(x)), { on: skin, tag: 'head' });

  // Plates along the back: from the crown to the tail
  const plates = [['head', 0, 1.565, -0.045, 0.2, 1, 0.115, 0.070], ['head', 0, 1.515, -0.185, -0.45, 0.85, 0.150, 0.082], ['head', 0, 1.360, -0.265, -0.9, 0.42, 0.125, 0.072], ['chest', 0, 0.905, -0.13, -1, 0.42, 0.135, 0.070], ['spine', 0, 0.725, -0.185, -1, 0.42, 0.155, 0.078], ['hips', 0, 0.565, -0.225, -0.85, 0.7, 0.135, 0.072], ['tail1', 0.030, 0.468, -0.340, -0.5, 1, 0.115, 0.062], ['tail2', 0.105, 0.400, -0.480, -0.35, 1, 0.095, 0.052], ['tail3', 0.235, 0.355, -0.590, -0.3, 1, 0.075, 0.042]];
  for (const [bone, x, y, z, dz, dy, long, r] of plates) {
    const l = Math.hypot(dz, dy), a = dz / l * long, b = dy / l * long;
    c.limb({ points: [[x, y - b * 0.2, z - a * 0.2, r], [x, y + b * 0.55, z + a * 0.55, r * 0.62], [x, y + b, z + a, 0.008]], bone, flat: [[1, 0, bone.startsWith('tail') ? 0.5 : 0], 0.42], paint: plate, detail: 1.25, melt: 0.010, meltEnd: 0.003 });
  }

  c.both(() => {
    // Short strong arms with two fat fingers and a thumb
    c.limb({ of: 'arm*', r: [0.082, 0.064, 0.054], paint: skin, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: skin, size: 1.02, fingers: 2, long: 0.85, spread: 1.0, claw });
    // Thick thighs, big three-toed feet
    c.limb({ points: [[...c.joint('leg*'), 0.145], [0.155, 0.375, 0.015, 0.128], [...c.joint('knee*'), 0.092], [...c.joint('foot*'), 0.070]], bones: ['leg*', null, 'knee*', 'foot*'], paint: skin, melt: 0.06, tag: 'leg*' });
    c.foot({ paint: skin, size: [0.105, 0.10, 0.255], toes: 3, turn: 10, claw });
    c.mark(stripe, (x, y, z) => Math.max(Math.abs(y - 0.40 + z * 0.3) - 0.020 + Math.max(0, z + 0.02) * 0.20, 0.17 - x), { tag: 'leg*' });
    c.mark(stripe, (x, y, z) => Math.max(Math.abs(y - 0.325 + z * 0.3) - 0.016 + Math.max(0, z + 0.02) * 0.20, 0.17 - x), { tag: 'leg*' });
  });
};
