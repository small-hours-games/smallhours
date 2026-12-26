// Nova-7: white helmet with sunglasses, a blue heart with a 7, blue boots, a yellow lamp on its head. Cool and exact.
// knit: true is the one from Ping Pong: the ball is white there, so it wears a dark sweater the ball shows against.
import { plate, face, faceBones, joints, tubes, boot, screw, stroke } from './kit.mjs';

export default ({ knit = false } = {}) => c => {
  const hull = c.paint('#eef2fa', 'paint'), shade = c.paint('#b9c5d9', 'paint'), navy = c.paint('#101c40', 'paint'), blue = c.paint('#1ea2f2', 'paint'), steel = c.paint('#8794ab', 'metal'), chrome = c.paint('#dfe7f2', 'metal');
  const rubber = c.paint('#26304f', 'rubber'), glass = c.paint('#0a1330', 'glass'), lens = c.paint('#132a5e', 'glass'), frame = c.paint('#070a16', 'paint'), gold = c.paint('#ffc83a', 'metal');
  const light = c.paint('#38c6ff', 'glow'), core = c.paint('#d6f4ff', 'glow'), heart = c.paint('#2397f0', 'glow'), lamp = c.paint('#ffd92e', 'glow'), ink = c.paint('#0b1836', 'plain');

  c.about({ name: 'Nova-7', iris: '#38bdf8', lid: '#0a1330', moves: { stride: 0.27, lift: 0.13, bounce: 0.035, sway: 0.035, lean: 0.20, yaw: 0.16, arms: 0.8, hang: 0.24, soft: 0.9, idle: 0.8, jump: 0.34, cheer: 1.7 } });
  c.skeleton({
    hips: [0, 0.465, 0], spine: [0, 0.55, 0], chest: [0, 0.66, 0], neck: [0, 0.90, 0], head: [0, 1.03, 0],
    arm: [[0.275, 0.80, 0], [0.385, 0.625, -0.005], [0.45, 0.455, 0.045]], leg: [[0.115, 0.435, 0], [0.128, 0.262, 0.022], [0.132, 0.10, -0.01]],
  });
  c.bone('ant1', 'head', [0, 1.55, 0]); c.bone('ant2', 'ant1', [0, 1.65, 0]);
  const F = { at: [0, 1.325, 0.248], eyeZ: 0.2865, dx: 0.117, mouth: 1.187 };
  faceBones(c, F);

  const r = { shoulder: 0.078, elbow: 0.054, hip: 0.056, knee: 0.062, ankle: 0.045 };
  // Joints: hips, a waist of rubber rings, neck
  c.box({ at: [0, 0.465, 0], size: [0.155, 0.055, 0.100], round: 0.035, bone: 'hips', paint: navy, melt: 0, rigid: true });
  c.limb({ points: [[0, 0.50, 0, 0.078], [0, 0.55, 0, 0.074], [0, 0.61, 0, 0.078]], bones: ['hips', 'spine', 'chest'], paint: rubber, melt: 0 });
  c.ring({ at: [0, 0.545, 0], R: 0.080, r: 0.015, bone: 'spine', paint: steel, melt: 0.003 });
  c.can({ at: [0, 0.905, 0], r: 0.105, r2: 0.088, h: 0.025, bone: 'chest', paint: navy, melt: 0, rigid: true });
  c.limb({ points: [[0, 0.90, 0, 0.060], [0, 0.98, 0, 0.056], [0, 1.07, 0, 0.062]], bones: ['neck', null, 'head'], paint: rubber, melt: 0 });
  c.ring({ at: [0, 0.955, 0], R: 0.062, r: [0.016, 0.013], bone: 'neck', paint: chrome, melt: 0.002 });
  c.ring({ at: [0, 1.005, 0], R: 0.058, r: [0.016, 0.013], bone: 'neck', paint: chrome, melt: 0.002 });
  joints(c, { r, ball: hull, hand: hull });

  c.layer('plates', () => {
    c.box({ at: [0, 0.765, 0], size: [0.222, 0.115, 0.135], round: 0.065, bone: 'chest', paint: hull, melt: 0, rigid: true, tag: 'chest' });
    c.box({ at: [0, 0.675, 0], size: [0.180, 0.085, 0.122], round: 0.060, bone: 'chest', paint: hull, melt: 0.05, rigid: true, tag: 'chest' });
    tubes(c, { r, upperArm: [0.041, 0.038], foreArm: [0.037, 0.046], thigh: [0.046, 0.044], shin: [0.044, 0.054], paint: steel, cuff: 0.060, cuffPaint: hull });
    boot(c, { size: [0.082, 0.125, 0.20], paint: blue, sole: navy });
    // Helmet
    c.box({ at: [0, 1.31, 0], size: [0.318, 0.226, 0.215], round: 0.125, bone: 'head', paint: hull, melt: 0, rigid: true, tag: 'helmet', detail: 1.1 });
  });
  c.layer('bits', () => {
    c.both(() => {
      c.can({ at: [0.348, 0.805, 0], r: 0.038, h: 0.010, round: 0.004, rot: [0, 0, 90], bone: 'arm*', paint: light, melt: 0, rigid: true, detail: 1.6 });
      const k = c.joint('knee*'); c.can({ at: [k[0], k[1], k[2] + 0.058], r: 0.024, h: 0.010, round: 0.004, rot: [90, 0, 0], bone: 'knee*', paint: light, melt: 0, rigid: true });
    });
    c.box({ at: [0, 1.528, -0.02], size: [0.105, 0.022, 0.140], round: 0.018, bone: 'head', paint: shade, melt: 0.004, rigid: true });
    c.both(() => {
      c.can({ at: [0.322, 1.30, 0], r: 0.085, h: 0.022, rot: [0, 0, 90], bone: 'head', paint: navy, melt: 0, rigid: true });
      c.box({ at: [0.350, 1.30, 0], size: [0.034, 0.092, 0.066], round: 0.028, bone: 'head', paint: blue, melt: 0, rigid: true });
    });
    c.part(plate({ at: [0, 1.315, -0.212], size: [0.150, 0.100, 0.012], round: 0.045, edge: 0.006 }), { bone: 'head', paint: shade, melt: 0, rigid: true, tag: 'hatch' });
    c.mark(navy, (x, y, z) => Math.max(z, Math.abs(x) - 0.095, Math.min(...[1.35, 1.315, 1.28].map(Y => Math.abs(y - Y))) - 0.0085), { tag: 'hatch' });
    if (!knit) {
      c.box({ at: [0, 0.745, -0.135], size: [0.130, 0.105, 0.040], round: 0.028, bone: 'chest', paint: shade, melt: 0, rigid: true });
      c.box({ at: [0, 0.745, -0.176], size: [0.024, 0.066, 0.008], round: 0.006, bone: 'chest', paint: light, melt: 0, rigid: true });
      c.can({ at: [0, 0.770, 0.132], r: 0.098, h: 0.016, round: 0.007, rot: [90, 0, 0], bone: 'chest', paint: navy, melt: 0, rigid: true });
      c.box({ at: [0, 0.632, 0.121], size: [0.092, 0.014, 0.010], round: 0.008, bone: 'chest', paint: light, melt: 0, rigid: true });
      c.mark(shade, (x, y, z) => Math.max(Math.abs(Math.abs(z + 0.02) - 0.004) - 0.0015, 0.60 - y), { tag: 'chest' });
    }
  });
  if (!knit) c.layer('heart', () => {
    c.both(() => screw(c, [0.160, 0.832, 0.133], steel, 'chest', 0.017));
    c.can({ at: [0, 0.770, 0.146], r: 0.079, h: 0.010, round: 0.004, rot: [90, 0, 0], bone: 'chest', paint: heart, melt: 0, rigid: true });
    c.mark(ink, stroke([[-0.032, 0.807], [0.034, 0.807], [-0.006, 0.728]], 0.0115));
  }, 0.0065);

  const hard = { bone: 'head', melt: 0.003, rigid: true };
  c.layer('visor', () => {
    c.part(plate({ at: [0, 1.300, 0.200], size: [0.264, 0.170, 0.038], round: 0.095, edge: 0.014 }), { ...hard, paint: navy, detail: 1.1 });
    c.part(plate({ at: [0, 1.298, 0.226], size: [0.240, 0.147, 0.020], round: 0.078, edge: 0.006 }), { ...hard, paint: glass, detail: 1.1 });
  });
  c.layer('shades', () => {
    c.both(() => {
      c.part(plate({ at: [0.121, 1.330, 0.254], size: [0.117, 0.085, 0.018], round: 0.050, edge: 0.008, tilt: 4, low: 0.10 }), { ...hard, paint: frame, tag: 'frame', detail: 1.2 });
      c.box({ at: [0.128, 1.396, 0.256], size: [0.130, 0.019, 0.021], round: 0.012, rot: [0, 0, 4], ...hard, melt: 0.008, paint: frame, tag: 'frame' });
      c.box({ at: [0.262, 1.396, 0.150], size: [0.012, 0.018, 0.120], round: 0.009, rot: [0, 10, 0], ...hard, paint: frame, tag: 'frame' });
      c.mark(gold, 'box', { at: [0.222, 1.403, 0.28], size: [0.017, 0.009, 0.02], round: 0.002, tag: 'frame' });
    });
    c.box({ at: [0, 1.375, 0.252], size: [0.04, 0.014, 0.018], round: 0.010, bone: 'head', paint: frame, melt: 0.006, rigid: true, tag: 'frame' });
  }, 0.0075);
  c.layer('lenses', () => c.both(() => c.part(plate({ at: [0.120, 1.322, 0.268], size: [0.099, 0.066, 0.013], round: 0.042, edge: 0.004, tilt: 3, low: 0.10 }), { ...hard, paint: lens, detail: 1.2 })), 0.0075);
  c.layer('lamp', () => {
    c.can({ at: [0, 1.553, 0], r: 0.042, r2: 0.030, h: 0.018, round: 0.006, bone: 'head', paint: navy, melt: 0, rigid: true });
    c.limb({ points: [[0, 1.56, 0, 0.017], [0, 1.65, 0, 0.014], [0, 1.73, 0, 0.012]], bones: ['ant1', 'ant2', null], paint: steel, melt: 0 });
    c.blob({ at: [0, 1.65, 0], size: 0.021, bone: 'ant2', paint: chrome, melt: 0.002, rigid: true });
    c.blob({ at: [0, 1.765, 0], size: 0.050, bone: 'ant2', paint: lamp, melt: 0, rigid: true, detail: 2.4 });
  }, 0.0085);
  face(c, { ...F, eye: [0.058, 0.037], round: 0.018, tilt: -5, wide: 0.084, curve: 0.028, line: 0.0095, bars: 7, light, core, glint: 0.34 });

  if (knit) sweater(c);
};

function sweater(c) {
  const yarn = c.paint('#5b27b8', 'knit'), stripe = c.paint('#ec4a3c', 'knit'), hem = c.paint('#372a94', 'knit'), white = c.paint('#fff3da', 'knit');
  c.layer('sweater', () => {
    c.limb({ points: [[0, 0.585, 0, 0.150], [0, 0.66, 0, 0.178], [0, 0.78, 0, 0.180], [0, 0.875, 0, 0.115]], bones: ['spine', 'chest', null, null], paint: yarn, melt: 0, tag: 'knit' });
    c.box({ at: [0, 0.750, 0], size: [0.238, 0.140, 0.155], round: 0.085, bone: 'chest', paint: yarn, melt: 0.05, tag: 'knit' });
    c.box({ at: [0, 0.605, 0], size: [0.196, 0.055, 0.142], round: 0.050, bone: 'spine', paint: yarn, melt: 0.03, tag: 'knit' });
    c.ring({ at: [0, 0.566, 0], R: [0.170, 0.116], r: [0.026, 0.030], bone: 'spine', paint: hem, melt: 0.010, tag: 'knit' });
    c.mark(hem, (x, y) => y - 0.598, { tag: 'knit' });
    c.ring({ at: [0, 0.910, 0], R: 0.084, r: [0.034, 0.030], bone: 'chest', paint: yarn, melt: 0.012, tag: 'roll' });
    c.ring({ at: [0, 0.948, 0], R: 0.078, r: [0.032, 0.027], bone: 'neck', paint: yarn, melt: 0.006, tag: 'roll' });
    c.both(() => {
      const a = c.joint('arm*'), e = c.joint('elbow*'), h = c.joint('hand*'), w = h.map((v, i) => v + (e[i] - v) * 0.34);
      c.limb({ points: [[...a, 0.094], [...e, 0.074], [...w, 0.069]], bones: ['arm*', 'elbow*', null], paint: yarn, melt: 0.03, meltEnd: 0.01, tag: 'sleeve*', detail: 1.1 });
      const d = e.map((v, i) => v - h[i]), l = Math.hypot(...d);
      c.limb({ points: [[...w.map((v, i) => v + d[i] / l * 0.004), 0.074], [...h.map((v, i) => v + d[i] / l * 0.042), 0.070]], bone: 'elbow*', paint: hem, melt: 0.004 });
      const u = a.map((v, i) => v + (e[i] - v) * 0.62), n = e.map((v, i) => v - a[i]), m = Math.hypot(...n);
      c.mark(stripe, (x, y, z) => Math.abs(((x - u[0]) * n[0] + (y - u[1]) * n[1] + (z - u[2]) * n[2]) / m) - 0.021, { tag: 'sleeve*' });
    });
    for (const y of [0.668, 0.842]) c.mark(stripe, (x, Y) => Math.abs(Y - y) - 0.017, { tag: 'knit' });
    c.mark(white, (x, y, z) => (z < 0 ? 1 : stroke([[-0.040, 0.798], [0.042, 0.798], [-0.008, 0.712]], 0.0145)(x, y)), { tag: 'knit' });
  }, 0.0105);
}
