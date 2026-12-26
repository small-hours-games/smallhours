// The otter: long as a noodle on short legs, a neck as wide as its head, whisker cheeks, a thick tail and swimming goggles.
export default c => {
  const coat = c.paint('#8a4b24', 'fur', { fade: { to: '#66331c', from: [0, 0.9, 0], until: [0, 0.15, 0] } }), cream = c.paint('#ffe2b4', 'fur'), paw = c.paint('#4b2618', 'fur'), inner = c.paint('#d98f6a', 'fur');
  const nose = c.paint('#2a171b', 'wet'), mouth = c.paint('#7a1f33', 'mouth'), tongue = c.paint('#ff7d8c', 'mouth'), dark = c.paint('#4b2618', 'fur'), sand = c.paint('#c98748', 'fur');
  const strap = c.paint('#12b5a6', 'rubber'), frame = c.paint('#ffcf2e', 'rubber'), lens = c.paint('#4fd0ff', 'glass'), cord = c.paint('#12b5a6', 'cloth'), shell = c.paint('#ff8f7a', 'shell');

  c.about({
    name: 'Otter', iris: '#b8752e', lid: '#7a4020', pupil: 0.33, irisSize: 0.62,
    moves: { stride: 0.20, lift: 0.11, tempo: 1.12, bounce: 0.05, sway: 0.13, lean: 0.34, yaw: 0.34, arms: 0.8, elbow: 1.15, soft: 1.1, wag: 0.42, jump: 0.42, idle: 1.4, hang: 0.30, cheer: 1.40 },
  });
  c.skeleton({
    hips: [0, 0.37, 0], spine: [0, 0.56, 0], chest: [0, 0.76, 0], neck: [0, 0.96, 0], head: [0, 1.09, 0.01], jaw: [0, 1.20, 0.13],
    arm: [[0.180, 0.86, 0.01], [0.315, 0.715, 0.015], [0.405, 0.57, 0.07]], leg: [[0.105, 0.32, 0.0], [0.130, 0.195, 0.035], [0.135, 0.075, 0.0]],
    ear: [0.25, 1.385, -0.01], tail: [[0.02, 0.31, -0.13], [0.13, 0.20, -0.35], [0.29, 0.215, -0.54]],
  });

  // One long line from the head to the tip of the tail
  c.limb({ points: [[0, 0.37, -0.005, 0.212], [0, 0.54, 0.018, 0.208], [0, 0.76, 0.004, 0.156], [0, 0.95, 0.0, 0.146], [0, 1.10, 0.0, 0.172]], bones: ['hips', 'spine', 'chest', 'neck', 'head'], paint: coat, tag: 'torso' });
  c.limb({ of: 'tail', r: [0.138, 0.128, 0.104], end: [0.50, 0.36, -0.70, 0.040], paint: coat, melt: 0.09, meltEnd: 0.01, tag: 'tail' });
  c.both(() => {
    c.limb({ of: 'leg*', r: [0.112, 0.084, 0.058], paint: coat, melt: 0.05, tag: 'leg*' });
    c.foot({ paint: paw, size: [0.098, 0.066, 0.26], toes: 3, turn: 16, melt: 0.045 });
    c.limb({ of: 'arm*', r: [0.068, 0.056, 0.050], paint: coat, melt: 0.05, tag: 'arm*' });
    c.hand({ paint: paw, size: 1.0, fingers: 3, long: 0.9 });
    c.mark(paw, 'half', { at: [0.375, 0.62, 0.05], out: [-0.50, 0.83, -0.25], tag: 'arm*' });
  });
  c.mark(cream, 'limb', { points: [[0, 0.40, 0.19, 0.105], [0, 0.60, 0.20, 0.120], [0, 0.82, 0.17, 0.110], [0, 1.02, 0.15, 0.140], [0, 1.12, 0.14, 0.18]], on: coat, tag: 'torso' });

  // A lighter tail: from behind it is what one sees first
  c.mark(sand, (x, y, z) => 0.30 - x * 0.75 + z * 0.35 + 0.009 * Math.sin(y * 60), { tag: 'tail' });

  // Head: wide and flat, small round ears far down
  c.blob({ at: [0, 1.295, 0], size: [0.296, 0.214, 0.242], bone: 'head', paint: coat, tag: 'head', melt: 0.07, detail: 1.3 });
  c.both(() => {
    c.blob({ at: [0.192, 1.212, 0.065], size: [0.140, 0.104, 0.122], bone: 'head', paint: coat, tag: 'head', melt: 0.06, detail: 1.3 });
    c.blob({ at: [0.268, 1.398, -0.015], size: [0.058, 0.058, 0.030], rot: [0, 25, -15], bone: 'ear*', paint: coat, melt: 0.02, detail: 1.3 });
    c.carve('blob', { at: [0.280, 1.400, 0.018], size: [0.033, 0.033, 0.022], rot: [0, 25, -15], paint: inner, melt: 0.008, detail: 1.4 });
    c.eye({ at: [0.118, 1.326, 0.184], size: [0.084, 0.102, 0.066], look: [16, 2], roll: -4 });
    // Whisker cheeks
    c.blob({ at: [0.074, 1.205, 0.228], size: [0.106, 0.070, 0.086], rot: [0, 18, 0], bone: 'head', paint: cream, tag: 'muzzle', melt: 0.022, detail: 2 });
    for (const [x, y, z] of [[0.112, 1.225, 0.300], [0.138, 1.198, 0.280], [0.098, 1.190, 0.310]]) c.mark(dark, 'blob', { at: [x, y, z], size: 0.011, on: cream, tag: 'muzzle' });
    c.mark(cream, (x, y, z) => Math.max(y - 1.232 + Math.max(0, 0.13 - z) * 1.25, -0.08 - z, -x), { on: coat, tag: 'head' });
  });
  c.blob({ at: [0, 1.255, 0.255], size: [0.062, 0.040, 0.060], bone: 'head', paint: cream, tag: 'muzzle', melt: 0.03, detail: 1.8 });
  c.blob({ at: [0, 1.268, 0.302], size: [0.062, 0.040, 0.032], egg: -0.35, bone: 'head', paint: nose, melt: 0.006, rigid: true, detail: 1.8 });
  // An open grin
  c.mouth({ skin: cream, paint: mouth, tonguePaint: tongue, chin: { at: [0, 1.128, 0.165], size: [0.128, 0.072, 0.108] }, line: [[0.122, 1.172, 0.225, 0.008], [0.068, 1.134, 0.262, 0.017], [0, 1.118, 0.276, 0.023]], tongue: { at: [0, 1.106, 0.248] } });

  // Goggles pushed up on the forehead
  c.layer('goggles', () => {
    c.ring({ at: [0, 1.428, -0.030], R: [0.226, 0.194], r: [0.024, 0.038], rot: [-16, 0, 0], bone: 'head', paint: strap, melt: 0 });
    c.both(() => {
      c.can({ at: [0.080, 1.500, 0.130], r: 0.066, h: 0.030, round: 0.016, rot: [50, 18, 0], bone: 'head', paint: frame, melt: 0.01, rigid: true, detail: 1.3 });
      c.mark(lens, 'limb', { points: [[0.080, 1.500, 0.130, 0.045], [0.103, 1.564, 0.203, 0.045]], on: frame });
    });
  }, 0.0095);
  // A shell on a string
  c.layer('string', () => {
    c.ring({ at: [0, 0.965, 0.008], R: [0.168, 0.166], r: [0.024, 0.025], rot: [12, 0, 0], bone: 'neck', paint: cord, melt: 0 });
    c.blob({ at: [0, 0.902, 0.188], size: [0.052, 0.048, 0.022], rot: [-8, 0, 0], egg: -0.5, bone: 'neck', paint: shell, melt: 0.004, rigid: true });
  }, 0.0095);
};
