import { V } from './lib.mjs';

// The flamingo: all legs and neck, a bent beak, a fluffy tail and striped leg warmers. A dancer who takes long, slow steps.
export default c => {
  const blush = c.paint('#ff4f8f', 'feather'), pink = c.paint('#ff6fa8', 'feather', { fade: { to: '#f0447f', from: [0, 1.12, 0], until: [0, 0.69, -0.1] } }), light = c.paint('#ffc4d8', 'feather'), deep = c.paint('#d92b6c', 'feather');
  const beak = c.paint('#ffe3d6', 'horn'), black = c.paint('#2b1a2c', 'horn'), leg = c.paint('#f2557f', 'rubber'), mouth = c.paint('#7a1f33', 'mouth');
  const wool = c.paint('#17b8b0', 'knit'), stripe = c.paint('#fff3cf', 'knit');

  c.about({
    name: 'Flamingo', iris: '#f2b01e', lid: '#ff8db8', pupil: 0.30, irisSize: 0.60,
    moves: { stride: 0.40, lift: 0.24, tempo: 0.82, bounce: 0.06, sway: 0.07, yaw: 0.24, lean: 0.20, arms: 0.55, elbow: 0.8, hang: 0.26, flap: 0.35, jump: 0.34, soft: 1.2, wag: 0.4, head: 1.4, toe: 0.9, cheer: 1.5, crouch: 0.008, glad: [2, 0, 1] },
  });
  c.skeleton({
    hips: [0, 0.81, -0.03], spine: [0, 0.9, 0], chest: [0, 0.99, 0.03], neck: [0, 1.09, 0.09], head: [0, 1.455, 0.0], jaw: [0, 1.52, 0.16],
    arm: [[0.130, 1.01, 0.0], [0.285, 0.865, -0.02], [0.40, 0.715, 0.04]], leg: [[0.080, 0.76, -0.02], [0.106, 0.42, 0.02], [0.120, 0.075, -0.02]],
    tail: [[0, 0.86, -0.20], [0, 0.92, -0.32]],
  });

  c.bone('plume', 'head', [0, 1.775, -0.03]);
  c.both(() => c.bone('fingers*', 'hand*', [0.435, 0.655, 0.05]));

  // Body: an egg that lies down, the neck an S on top of it, to the front and a little to the side
  c.limb({ points: [[0, 0.905, -0.205, 0.100], [0, 0.872, -0.095, 0.166], [0, 0.888, 0.020, 0.178], [0, 0.985, 0.075, 0.138], [0, 1.08, 0.115, 0.088]], bones: ['hips', null, 'spine', 'chest', 'neck'], paint: pink, tag: 'body', detail: 1.15 });
  c.limb({ points: [[0, 1.06, 0.110, 0.090], [0.030, 1.16, 0.150, 0.062], [0.040, 1.26, 0.112, 0.049], [-0.004, 1.36, 0.020, 0.047], [-0.022, 1.45, -0.016, 0.058], [0, 1.54, 0.01, 0.09]], bones: ['chest', 'neck', null, null, 'head', null], bend: 1.6, paint: pink, melt: 0.05, meltEnd: 0.05, tag: 'neck' });
  // Tail: a bunch of soft feathers
  for (const [x, up, long, r, paint] of [[0, 0.95, 0.29, 0.072, deep], [0.085, 0.62, 0.25, 0.066, light], [-0.085, 0.62, 0.25, 0.066, light], [0.045, 0.22, 0.22, 0.062, deep], [-0.045, 0.22, 0.22, 0.062, deep]])
    c.limb({ points: [[x * 0.7, 0.88, -0.17, 0.085], [x * 1.3, 0.885 + up * long * 0.45, -0.17 - long * 0.6, r], [x * 1.8, 0.89 + up * long * 1.1, -0.17 - long * 0.95, 0.022]], bones: ['tail1', 'tail2', null], paint, melt: 0.03, meltEnd: 0.006, tag: 'tail' });

  // Head
  c.blob({ at: [0, 1.605, 0.0], size: [0.205, 0.190, 0.195], egg: 0.08, bone: 'head', paint: pink, melt: 0.05, detail: 1.3, tag: 'head' });
  c.both(() => c.blob({ at: [0.095, 1.545, 0.085], size: [0.098, 0.08, 0.085], bone: 'head', paint: pink, melt: 0.05, detail: 1.4, tag: 'head' }));
  // Plume
  for (const [x, y, z, r] of [[0, 1.925, -0.13, 0.046], [0.085, 1.875, -0.19, 0.040], [-0.08, 1.885, -0.05, 0.040], [0.0, 1.80, -0.255, 0.036]])
    c.limb({ points: [[x * 0.3, 1.765, -0.03, 0.036], [x * 0.75, 1.835, -0.03 + z * 0.25, r], [x, y, z, 0.012]], bones: ['head', 'plume', null], paint: deep, melt: 0.014, meltEnd: 0.003, detail: 1.2 });
  // Face: a light mask the beak grows out of
  c.mark(light, 'blob', { at: [0, 1.57, 0.18], size: [0.165, 0.115, 0.13], on: pink, tag: 'head' });
  c.both(() => c.mark(light, 'blob', { at: [0.092, 1.625, 0.17], size: [0.104, 0.130, 0.12], on: pink, tag: 'head' }));
  c.both(() => c.mark(blush, 'blob', { at: [0.158, 1.512, 0.12], size: [0.045, 0.030, 0.08], on: [pink, light], tag: 'head' }));
  // The beak: thick, straight out, then down
  c.limb({ points: [[0, 1.55, 0.165, 0.074], [0, 1.55, 0.265, 0.060], [0, 1.51, 0.350, 0.046], [0, 1.42, 0.385, 0.012]], bone: 'head', paint: beak, melt: 0.016, meltEnd: 0.004, detail: 2, tag: 'beak' });
  c.blob({ at: [0, 1.478, 0.215], size: [0.046, 0.026, 0.075], rot: [12, 0, 0], bone: 'head', paint: mouth, melt: 0.004, detail: 1.4 });
  c.limb({ points: [[0, 1.460, 0.160, 0.045], [0, 1.437, 0.240, 0.036], [0, 1.400, 0.295, 0.026], [0, 1.376, 0.318, 0.010]], bone: 'jaw', paint: beak, melt: 0.006, meltEnd: 0.003, detail: 2, tag: 'beak' });
  c.mark(black, 'half', { at: [0, 1.47, 0.335], out: [0, 0.75, -0.66], on: beak });
  c.both(() => c.eye({ at: [0.096, 1.63, 0.140], size: [0.078, 0.102, 0.060], look: [20, 2], roll: -4 }));

  c.both(() => {
    // Wings: a thin arm in a broad folded wing whose edge comes down in three steps; three feathers and a thumb that hold things
    c.limb({ of: 'arm*', r: [0.056, 0.046, 0.038], paint: pink, melt: 0.045, tag: 'wing*', detail: 1.1 });
    const [a, e, h] = [c.joint('arm*'), c.joint('elbow*'), c.joint('hand*')], on = t => (t < 1 ? V.mix(a, e, t) : V.mix(e, h, t - 1));
    for (const [t, long, r, bone, paint] of [[0.62, 0.150, 0.066, 'arm*', pink], [1.08, 0.215, 0.066, 'elbow*', blush], [1.62, 0.200, 0.056, 'elbow*', deep]]) {
      const p = on(t);
      c.limb({ points: [[p[0], p[1] + 0.005, p[2] - 0.015, r * 0.9], [p[0] + 0.012, p[1] - long * 0.50, p[2] - 0.050, r], [p[0] + 0.020, p[1] - long, p[2] - 0.095, r * 0.42]], bone, flat: [[0.62, 0.10, 0.78], 0.42], paint, melt: 0.030, meltEnd: 0.006, tag: 'wing*' });
    }
    for (const [z, long] of [[0.040, 0.88], [0.0, 1], [-0.040, 0.9]])
      c.limb({ points: [[0.402, 0.715, 0.04 + z * 0.7, 0.036], [0.446, 0.715 - 0.075 * long, 0.052 + z * 1.15, 0.031], [0.456, 0.715 - 0.150 * long, 0.080 + z * 1.4, 0.019]], bones: ['hand*', 'fingers*', null], paint: pink, melt: 0.022, meltEnd: 0.004, tag: 'finger*', detail: 1.3 });
    c.limb({ points: [[0.385, 0.725, 0.075, 0.028], [0.385, 0.675, 0.125, 0.027], [0.400, 0.63, 0.140, 0.019]], bones: ['hand*', null, null], paint: pink, melt: 0.025, meltEnd: 0.004, tag: 'finger*', detail: 1.3 });
    c.grip({ at: [0.405, 0.635, 0.075], thumb: [0, 0.2, 1], fingers: [0.35, -0.9, 0.1] });

    // Legs: a soft thigh, a knob for a knee, thin as a stick below
    c.limb({ points: [[...c.joint('leg*'), 0.066], [0.094, 0.61, 0.0, 0.033], [...c.joint('knee*'), 0.045], [0.113, 0.26, 0.0, 0.025], [...c.joint('foot*'), 0.031]], bones: ['leg*', null, 'knee*', null, 'foot*'], paint: leg, melt: 0.05, tag: 'leg*' });
    c.mark(pink, 'blob', { at: [0, 0.865, -0.055], size: [0.215, 0.200, 0.270], rot: [-14, 0, 0], tag: 'leg*' });
    for (const [a, long] of [[-20, 0.88], [10, 1.06], [40, 0.92]]) {
      const s = Math.sin(a * Math.PI / 180) * long, k = Math.cos(a * Math.PI / 180) * long;
      c.limb({ points: [[0.120, 0.045, -0.015, 0.040], [0.120 + s * 0.10, 0.034, k * 0.11, 0.032], [0.120 + s * 0.18, 0.032, k * 0.20, 0.032]], bones: ['foot*', null, null], paint: leg, melt: 0.045, meltEnd: 0.03, detail: 1.2 });
    }
    c.limb({ points: [[0.120, 0.04, -0.02, 0.028], [0.116, 0.026, -0.085, 0.020]], bone: 'foot*', paint: leg, melt: 0.03 });
  });
  // Leg warmers
  c.layer('warmers', () => {
    c.both(() => {
      c.limb({ points: [[0.112, 0.275, 0.002, 0.052], [0.115, 0.21, -0.005, 0.054], [0.118, 0.135, -0.014, 0.070]], bone: 'knee*', paint: wool, melt: 0 });
      c.ring({ at: [0.111, 0.292, 0.004], R: 0.043, r: [0.020, 0.022], bone: 'knee*', paint: stripe, melt: 0.004 });
    });
    c.mark(stripe, (x, y) => Math.abs(y - 0.215) - 0.018, { on: wool });
    c.mark(stripe, (x, y) => Math.abs(y - 0.135) - 0.018, { on: wool });
  }, 0.0105);
};
