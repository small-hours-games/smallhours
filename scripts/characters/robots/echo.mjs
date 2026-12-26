// Echo: a small satellite that came home. Gold foil round the belly, two solar wings on the back, a dish on the head.
import { plate, face, faceBones, joints, tubes, boot, lathe, screw } from './kit.mjs';

export default () => c => {
  const teal = c.paint('#14b8a6', 'paint'), deep = c.paint('#0b7d78', 'paint'), white = c.paint('#eef4fa', 'paint'), gold = c.paint('#ffb52b', 'metal'), crease = c.paint('#d9860f', 'metal'), steel = c.paint('#8a99b3', 'metal'), rubber = c.paint('#1d2a48', 'rubber');
  const cell = c.paint('#1c46c9', 'glass'), glass = c.paint('#071a2c', 'glass'), light = c.paint('#5cffd8', 'glow'), core = c.paint('#f0fffb', 'glow'), lamp = c.paint('#ff5b6e', 'glow');

  c.about({ name: 'Echo', iris: '#5eead4', lid: '#071a2c', moves: { stride: 0.24, lift: 0.12, tempo: 0.98, bounce: 0.05, sway: 0.07, lean: 0.18, yaw: 0.18, arms: 0.75, hang: 0.22, idle: 1.2, jump: 0.40, cheer: 1.6 } });
  c.skeleton({
    hips: [0, 0.455, 0], spine: [0, 0.545, 0], chest: [0, 0.65, 0], neck: [0, 0.885, 0], head: [0, 0.975, 0],
    arm: [[0.292, 0.785, 0], [0.405, 0.615, -0.005], [0.470, 0.445, 0.045]], leg: [[0.118, 0.425, 0], [0.130, 0.258, 0.022], [0.134, 0.10, -0.01]],
  });
  c.both(() => c.bone('wing*', 'chest', [0.130, 0.800, -0.215])); c.bone('dish', 'head', [0, 1.540, 0]);
  const F = { at: [0, 1.255, 0.336], dx: 0.108, mouth: 1.140 };
  faceBones(c, F);

  const r = { shoulder: 0.076, elbow: 0.055, hip: 0.056, knee: 0.062, ankle: 0.045 };
  c.box({ at: [0, 0.462, 0], size: [0.158, 0.052, 0.108], round: 0.040, bone: 'hips', paint: deep, melt: 0, rigid: true });
  c.limb({ points: [[0, 0.49, 0, 0.09], [0, 0.545, 0, 0.082], [0, 0.61, 0, 0.09]], bones: ['hips', 'spine', 'chest'], paint: rubber, melt: 0 });
  c.limb({ points: [[0, 0.86, 0, 0.082], [0, 0.93, 0, 0.070], [0, 1.02, 0, 0.082]], bones: ['chest', 'neck', 'head'], paint: rubber, melt: 0 });
  c.ring({ at: [0, 0.925, 0], R: 0.074, r: [0.016, 0.012], bone: 'neck', paint: steel, melt: 0.002 });
  joints(c, { r, ball: white, hinge: steel, hand: white });

  c.layer('plates', () => {
    c.part(lathe([[0.150, 0.590], [0.205, 0.625], [0.236, 0.700], [0.238, 0.780], [0.206, 0.850], [0.120, 0.890]], 0.014), { bone: 'chest', paint: gold, melt: 0, rigid: true, tag: 'foil', detail: 1.1 });
    c.mark(crease, (x, y, z) => { const a = Math.atan2(x, z) * 4 / Math.PI, k = a + y * 7, m = a - y * 7; return Math.min(Math.abs(k - Math.round(k)), Math.abs(m - Math.round(m))) * 0.17 - 0.0075; }, { tag: 'foil' });
    c.mark(white, (x, y) => 0.822 - y, { tag: 'foil' });
    c.mark(teal, (x, y) => Math.abs(y - 0.822) - 0.014, { tag: 'foil' });
    tubes(c, { r, upperArm: [0.042, 0.039], foreArm: [0.039, 0.049], thigh: [0.048, 0.045], shin: [0.044, 0.054], paint: teal, cuff: 0.060, cuffPaint: white });
    boot(c, { size: [0.084, 0.122, 0.205], paint: white, sole: teal });
    // Head: a round drum with a visor all the way to the ears
    c.part(lathe([[0.170, 1.020], [0.255, 1.055], [0.298, 1.130], [0.308, 1.235], [0.298, 1.340], [0.252, 1.425], [0.160, 1.470], [0.060, 1.482]], 0.016), { bone: 'head', paint: teal, melt: 0, rigid: true, tag: 'drum', detail: 1.1 });
    c.mark(white, (x, y) => 1.392 - y, { tag: 'drum' });
    c.mark(white, (x, y) => y - 1.082, { tag: 'drum' });
  });
  c.layer('bits', () => {
    c.can({ at: [0, 0.735, 0.232], r: 0.068, h: 0.018, round: 0.007, rot: [90, 0, 0], bone: 'chest', paint: white, melt: 0, rigid: true });
    c.can({ at: [0, 0.735, 0.246], r: 0.046, h: 0.012, round: 0.005, rot: [90, 0, 0], bone: 'chest', paint: light, melt: 0, rigid: true, tag: 'signal', detail: 1.3 });
    c.mark(glass, (x, y) => { const q = Math.hypot(x, y - 0.735); return Math.min(q - 0.013, Math.abs(q - 0.031) - 0.006); }, { tag: 'signal' });
    c.box({ at: [0, 0.755, -0.205], size: [0.110, 0.105, 0.050], round: 0.030, bone: 'chest', paint: white, melt: 0, rigid: true });
    c.part(plate({ at: [0, 0.755, -0.256], size: [0.030, 0.060, 0.008], round: 0.012 }), { bone: 'chest', paint: light, melt: 0, rigid: true });
    c.both(() => { c.can({ at: [0.308, 1.235, 0], r: 0.078, h: 0.026, rot: [0, 0, 90], bone: 'head', paint: white, melt: 0, rigid: true }); c.can({ at: [0.332, 1.235, 0], r: 0.040, h: 0.014, round: 0.005, rot: [0, 0, 90], bone: 'head', paint: gold, melt: 0, rigid: true }); });
    c.part(plate({ at: [0, 1.235, -0.300], size: [0.105, 0.085, 0.018], round: 0.030, edge: 0.006 }), { bone: 'head', paint: white, melt: 0, rigid: true, tag: 'hatch' });
    c.mark(deep, (x, y, z) => Math.max(z, Math.abs(x) - 0.066, Math.min(...[1.265, 1.235, 1.205].map(Y => Math.abs(y - Y))) - 0.0085), { tag: 'hatch' });
    c.both(() => screw(c, [0.118, 0.800, 0.196], steel, 'chest', 0.014, [90, 0, 0]));
  });
  c.layer('visor', () => {
    c.part(plate({ at: [0, 1.225, 0.276], size: [0.222, 0.150, 0.046], round: 0.105, edge: 0.012 }), { bone: 'head', paint: white, melt: 0, rigid: true, detail: 1.1 });
    c.part(plate({ at: [0, 1.225, 0.306], size: [0.198, 0.126, 0.026], round: 0.090, edge: 0.007, bulge: 0.008 }), { bone: 'head', paint: glass, melt: 0, rigid: true, detail: 1.1 });
  });
  // Wings: an arm, a frame and four cells each
  c.layer('wings', () => c.both(() => {
    const o = { bone: 'wing*', melt: 0, rigid: true };
    c.limb({ ...o, straight: true, points: [[0.100, 0.80, -0.215, 0.018], [0.265, 0.855, -0.225, 0.016]], paint: steel });
    c.part(plate({ at: [0.435, 0.905, -0.228], size: [0.185, 0.118, 0.013], round: 0.016, edge: 0.005, tilt: 17 }), { ...o, paint: white, tag: 'wing*' });
    const a = 17 * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), u = (x, y) => (x - 0.435) * ca + (y - 0.905) * sa, v = (x, y) => -(x - 0.435) * sa + (y - 0.905) * ca;
    c.mark(cell, (x, y) => { const p = u(x, y), q = v(x, y); return Math.max(Math.abs(Math.abs(p) - 0.085) - 0.075, Math.abs(Math.abs(q) - 0.051) - 0.044); }, { tag: 'wing*' });
  }), 0.0105);
  c.layer('dish', () => {
    const o = { bone: 'dish', melt: 0.003, rigid: true };
    c.can({ at: [0, 1.485, 0], r: 0.066, r2: 0.040, h: 0.018, round: 0.006, bone: 'head', paint: deep, melt: 0, rigid: true });
    c.limb({ ...o, straight: true, points: [[0, 1.49, 0, 0.019], [0, 1.555, 0, 0.019]], paint: steel });
    c.blob({ ...o, at: [0, 1.665, 0.012], size: [0.165, 0.165, 0.085], rot: [-38, 0, 0], paint: white, tag: 'dish', detail: 1.2 });
    c.carve('blob', { at: [0, 1.716, 0.078], size: [0.168, 0.168, 0.100], rot: [-38, 0, 0], paint: teal, melt: 0.006 });
    c.limb({ ...o, straight: true, points: [[0, 1.655, 0.02, 0.012], [0, 1.735, 0.122, 0.010]], paint: steel });
    c.blob({ ...o, at: [0, 1.742, 0.130], size: 0.026, paint: lamp, detail: 1.6 });
  }, 0.0085);
  face(c, { ...F, eye: [0.040, 0.050], round: 0.040, wide: 0.062, curve: 0.030, line: 0.0105, light, core, glint: 0.36 });
};
