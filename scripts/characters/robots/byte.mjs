// Prof. Byte: a green professor with gold glasses, a white moustache, a bow tie, and his brain under a glass dome.
// The dome is a frame of steel with light on it: the characters have no see-through skin, and the brain is the fun of it.
import { V } from '../lib.mjs';
import { plate, joints, tubes, boot } from './kit.mjs';

export default () => c => {
  const green = c.paint('#12b886', 'paint'), coat = c.paint('#0b9a70', 'cloth'), dark = c.paint('#04634a', 'cloth'), steel = c.paint('#b4bfd2', 'metal'), rubber = c.paint('#1d2947', 'rubber'), navy = c.paint('#141d3c', 'paint');
  const gold = c.paint('#ff9d1c', 'metal'), white = c.paint('#f7f8ff', 'paint'), hair = c.paint('#ffffff', 'plain'), red = c.paint('#f0284e', 'cloth'), knot = c.paint('#b8153a', 'cloth'), glint = c.paint('#e6f6ff', 'glow'), rib = c.paint('#bcdcf5', 'glass'), cyan = c.paint('#46c3ff', 'glow');
  const brain = c.paint('#ff93b4', 'wet'), fold = c.paint('#e0467e', 'wet'), shirt = c.paint('#f3f5ff', 'cloth'), patch = c.paint('#a55a1f', 'cloth'), socket = c.paint('#0b1836', 'glass');

  c.about({ name: 'Prof. Byte', iris: '#2fc4ff', lid: '#0fa377', pupil: 0.27, irisSize: 0.60, moves: { stride: 0.21, lift: 0.10, tempo: 0.95, bounce: 0.03, sway: 0.08, lean: 0.12, yaw: 0.20, arms: 0.7, hang: 0.24, soft: 1, idle: 0.9, jump: 0.24, cheer: 1.5 } });
  c.skeleton({
    hips: [0, 0.44, 0], spine: [0, 0.52, 0], chest: [0, 0.62, 0], neck: [0, 0.82, 0], head: [0, 0.89, 0],
    arm: [[0.330, 0.745, 0], [0.445, 0.580, -0.005], [0.505, 0.415, 0.045]], leg: [[0.125, 0.405, 0], [0.135, 0.248, 0.022], [0.138, 0.105, -0.01]],
  });
  c.bone('brain', 'head', [0, 1.36, 0]); c.both(() => c.bone('whisker*', 'head', [0.012, 1.005, 0.262]));

  const r = { shoulder: 0.080, elbow: 0.057, hip: 0.055, knee: 0.060, ankle: 0.044 };
  c.limb({ points: [[0, 0.78, 0, 0.13], [0, 0.85, 0, 0.115], [0, 0.93, 0, 0.13]], bones: ['chest', 'neck', 'head'], paint: rubber, melt: 0 });
  c.ring({ at: [0, 0.842, 0], R: 0.118, r: [0.016, 0.012], bone: 'neck', paint: steel, melt: 0.002 });
  joints(c, { r, ball: steel, hand: white });

  // The coat bends a little in the waist and ends in a skirt over the hips
  c.layer('coat', () => {
    c.limb({ points: [[0, 0.60, 0, 0.21], [0, 0.72, 0, 0.21]], bone: 'chest', paint: coat, melt: 0, tag: 'coat' });
    c.box({ at: [0, 0.690, 0], size: [0.282, 0.130, 0.212], round: 0.100, bone: 'chest', paint: coat, melt: 0.02, tag: 'coat', detail: 0.8 });
    c.box({ at: [0, 0.515, 0], size: [0.262, 0.090, 0.202], round: 0.075, bone: 'hips', paint: coat, melt: 0.07, tag: 'coat' });
    c.carve('blob', { at: [0, 0.40, 0], size: [0.215, 0.06, 0.155], paint: dark, melt: 0.012 });
    const V1 = (w, y0, y1) => (x, y, z) => (z < 0.05 ? 1 : Math.max(Math.abs(x) - w * (y - y0) / (y1 - y0), y0 - y));
    c.mark(dark, V1(0.150, 0.560, 0.80), { tag: 'coat' });
    c.mark(shirt, V1(0.108, 0.590, 0.80), { tag: 'coat' });
    c.mark(dark, (x, y, z) => (z < 0.05 || y > 0.565 ? 1 : Math.abs(x) - 0.006), { tag: 'coat' });
    c.mark(dark, (x, y, z) => (z > -0.05 || y > 0.60 ? 1 : Math.abs(x) - 0.008), { tag: 'coat' });
    c.part(plate({ at: [0, 0.625, -0.214], size: [0.105, 0.020, 0.010], round: 0.012 }), { bone: 'chest', paint: dark, melt: 0, rigid: true });
    c.blob({ at: [0.070, 0.500, 0.200], size: 0.017, bone: 'hips', paint: gold, melt: 0 });
  });
  c.layer('bow', () => {
    const o = { bone: 'chest', paint: red, melt: 0.004, rigid: true, detail: 1.2 };
    c.both(() => c.limb({ ...o, points: [[0.010, 0.755, 0.222, 0.016], [0.050, 0.762, 0.228, 0.034], [0.088, 0.764, 0.222, 0.045]], flat: [[0, 0, 1], 0.5] }));
    c.blob({ ...o, at: [0, 0.755, 0.230], size: [0.024, 0.026, 0.022], paint: knot });
    c.part(plate({ at: [-0.175, 0.680, 0.208], size: [0.048, 0.036, 0.012], round: 0.012, tilt: 3 }), { bone: 'chest', paint: dark, melt: 0, rigid: true });
    c.limb({ straight: true, points: [[-0.195, 0.69, 0.208, 0.009], [-0.195, 0.742, 0.208, 0.009]], bone: 'chest', paint: cyan, melt: 0, rigid: true });
    c.limb({ straight: true, points: [[-0.163, 0.69, 0.208, 0.009], [-0.163, 0.735, 0.208, 0.009]], bone: 'chest', paint: gold, melt: 0, rigid: true });
  }, 0.0085);

  c.layer('plates', () => {
    tubes(c, { r, upperArm: [0.055, 0.050], foreArm: [0.049, 0.056], thigh: [0.055, 0.050], shin: [0.040, 0.044], paint: coat, low: steel, cuff: 0.062, cuffPaint: white });
    boot(c, { size: [0.076, 0.095, 0.20], paint: navy, sole: rubber });
    c.both(() => {
      const e = c.joint('elbow*'), h = c.joint('hand*'), at = k => V.mix(e, h, k);
      c.limb({ straight: true, points: [[...at(0.30), 0.050], [...at(0.62), 0.056]], bone: 'elbow*', paint: coat, melt: 0, rigid: true });
      c.blob({ at: [e[0], e[1], e[2] - 0.028], size: [0.036, 0.042, 0.036], bone: 'elbow*', paint: patch, melt: 0, rigid: true });
      const f = c.joint('foot*'); c.part(plate({ at: [f[0] + 0.014, 0.094, f[2] + 0.075], size: [0.036, 0.018, 0.022], round: 0.008 }), { bone: 'foot*', paint: gold, melt: 0, rigid: true });
    });
    // Head
    c.box({ at: [0, 1.070, 0], size: [0.345, 0.198, 0.232], round: 0.105, bone: 'head', paint: green, melt: 0, rigid: true, tag: 'head', detail: 1.1 });
  });
  c.layer('bits', () => {
    c.both(() => { c.can({ at: [0.345, 1.08, 0], r: 0.066, h: 0.020, rot: [0, 0, 90], bone: 'head', paint: steel, melt: 0, rigid: true }); c.can({ at: [0.364, 1.08, 0], r: 0.030, h: 0.010, round: 0.004, rot: [0, 0, 90], bone: 'head', paint: gold, melt: 0, rigid: true }); });
    c.part(plate({ at: [0, 1.075, -0.230], size: [0.150, 0.088, 0.012], round: 0.030, edge: 0.005 }), { bone: 'head', paint: steel, melt: 0, rigid: true, tag: 'hatch' });
    c.mark(navy, (x, y, z) => Math.max(z, Math.abs(y - 1.075) - 0.050, Math.min(...[-0.08, -0.027, 0.027, 0.08].map(X => Math.abs(x - X))) - 0.009), { tag: 'hatch' });
    c.can({ at: [0, 1.292, 0], r: 0.312, r2: 0.300, h: 0.040, round: 0.012, bone: 'head', paint: steel, melt: 0, rigid: true, tag: 'collar', detail: 1.4 });
  });
  // Brain: two halves of coils
  c.layer('brain', () => {
    const o = { bone: 'brain', paint: brain, rigid: true, melt: 0.012, detail: 1.7 };
    c.both(() => {
      c.blob({ ...o, paint: fold, at: [0.090, 1.462, -0.005], size: [0.118, 0.142, 0.208], melt: 0.004 });
      for (const [a, b, e] of [
        [[0.045, 1.595, 0.03], [0.115, 1.565, 0.045], [0.170, 1.505, 0.0]], [[0.048, 1.555, 0.135], [0.125, 1.520, 0.120], [0.180, 1.440, 0.070]], [[0.052, 1.460, 0.185], [0.115, 1.430, 0.160], [0.160, 1.370, 0.110]],
        [[0.045, 1.570, -0.09], [0.125, 1.530, -0.085], [0.185, 1.450, -0.035]], [[0.150, 1.560, -0.045], [0.186, 1.500, 0.015], [0.190, 1.415, 0.030]],
        [[0.055, 1.480, -0.170], [0.130, 1.430, -0.135], [0.178, 1.375, -0.050]],
      ]) c.limb({ ...o, points: [[...a, 0.040], [...b, 0.045], [...e, 0.036]] });
    });
  }, 0.0095);
  // The dome: ribs, a knob, and light on the glass
  c.layer('dome', () => {
    const on = (a, t, k = 1) => [Math.sin(a) * Math.cos(t) * 0.292 * k, 1.325 + Math.sin(t) * 0.362 * k, Math.cos(a) * Math.cos(t) * 0.292 * k], T = [0, 0.32, 0.64, 0.96, 1.28, 1.5];
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; c.limb({ points: T.map(t => [...on(a, t), 0.0088]), bone: 'head', paint: rib, melt: 0.004, rigid: true, detail: 1.1 }); }
    c.can({ at: [0, 1.690, 0], r: 0.040, r2: 0.028, h: 0.014, round: 0.006, bone: 'head', paint: gold, melt: 0, rigid: true });
    c.blob({ at: [0, 1.718, 0], size: 0.022, bone: 'head', paint: gold, melt: 0.004, rigid: true });
    c.ring({ at: [0, 1.336, 0], R: 0.293, r: [0.010, 0.013], bone: 'head', paint: rib, melt: 0.004, rigid: true });
    // One long curved light on the glass, and a small one across from it
    for (const [a, t0, t1, k] of [[-0.52, 0.26, 1.20, 0.027], [2.6, 0.45, 1.10, 0.018]]) c.limb({ points: [0, 0.3, 0.7, 1].map((u, i) => [...on(a, t0 + (t1 - t0) * u, 0.975), k * [0.40, 1, 0.8, 0.30][i]]), flat: [[Math.sin(a) * 0.86, 0.5, Math.cos(a) * 0.86], 0.45], bone: 'head', paint: glint, melt: 0, rigid: true, detail: 2.2 });
  }, 0.0085);

  // Glasses, eyes, moustache
  c.layer('glasses', () => {
    for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10 * Math.PI * 2; c.blob({ at: [Math.sin(a) * 0.308, 1.292, Math.cos(a) * 0.308], size: 0.019, bone: 'head', paint: gold, melt: 0, rigid: true, detail: 0.7 }); }
    const o = { bone: 'head', paint: gold, melt: 0.004, rigid: true, detail: 1.9 };
    c.both(() => {
      c.ring({ ...o, at: [0.128, 1.128, 0.246], R: 0.112, r: [0.017, 0.016], rot: [90, 0, 0] });
      c.can({ ...o, at: [0.128, 1.128, 0.222], r: 0.108, h: 0.012, round: 0.004, rot: [90, 0, 0], paint: socket });
      c.limb({ ...o, points: [[0.236, 1.152, 0.244, 0.011], [0.312, 1.152, 0.226, 0.011], [0.356, 1.150, 0.150, 0.011], [0.366, 1.140, 0.02, 0.011]] });
    });
    c.limb({ ...o, points: [[-0.028, 1.150, 0.250, 0.012], [0, 1.162, 0.256, 0.012], [0.028, 1.150, 0.250, 0.012]] });
  }, 0.008);
  c.both(() => c.eye({ at: [0.128, 1.128, 0.222], size: [0.099, 0.099, 0.050], look: [4, 0] }));
  c.layer('moustache', () => c.both(() => {
    c.limb({ points: [[0.004, 1.000, 0.268, 0.030], [0.070, 0.988, 0.278, 0.046], [0.150, 0.958, 0.274, 0.040], [0.222, 0.966, 0.258, 0.022], [0.266, 1.014, 0.240, 0.005]], bone: 'whisker*', paint: hair, melt: 0.010, rigid: true, tag: 'hair', flat: [[0, 0, 1], 0.8] });
  }), 0.009);
};
