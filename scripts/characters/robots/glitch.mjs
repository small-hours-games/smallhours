// Glitch: an old television on short legs, a mouth like a broken signal, an antenna with a kink. Wild, and proud of it.
import { plate, face, faceBones, joints, tubes, boot, screw } from './kit.mjs';

export default () => c => {
  const lilac = c.paint('#a585ff', 'paint'), violet = c.paint('#6a25dc', 'paint'), deep = c.paint('#4a17a8', 'paint'), dark = c.paint('#333d5c', 'paint'), silver = c.paint('#ccd6e8', 'metal'), rubber = c.paint('#232a45', 'rubber');
  const glass = c.paint('#071124', 'glass'), panel = c.paint('#0b1530', 'glass'), light = c.paint('#2bf09b', 'glow'), core = c.paint('#e2fff2', 'glow'), yellow = c.paint('#ffd22e', 'glow'), cyan = c.paint('#46c3ff', 'glow'), green = c.paint('#17c98a', 'paint');

  c.about({ name: 'Glitch', iris: '#34d399', lid: '#071124', moves: { stride: 0.24, lift: 0.15, tempo: 1.08, bounce: 0.055, sway: 0.09, lean: 0.24, yaw: 0.26, arms: 1.0, hang: 0.22, soft: 1.3, idle: 1.4, jump: 0.38, cheer: 1.55 } });
  c.skeleton({
    hips: [0, 0.475, 0], spine: [0, 0.545, 0], chest: [0, 0.63, 0], neck: [0, 0.85, 0], head: [0, 0.93, 0],
    arm: [[0.285, 0.775, 0], [0.405, 0.605, -0.005], [0.47, 0.44, 0.045]], leg: [[0.125, 0.43, 0], [0.138, 0.262, 0.022], [0.142, 0.11, -0.01]],
  });
  c.bone('ant1', 'head', [0, 1.49, 0]); c.bone('ant2', 'ant1', [0.03, 1.62, 0]);
  const F = { at: [0, 1.245, 0.262], dx: 0.128, mouth: 1.075 };
  faceBones(c, F);

  const r = { shoulder: 0.076, elbow: 0.056, hip: 0.056, knee: 0.062, ankle: 0.045 };
  c.box({ at: [0, 0.485, 0], size: [0.185, 0.058, 0.118], round: 0.030, bone: 'hips', paint: dark, melt: 0, rigid: true });
  c.limb({ points: [[0, 0.50, 0, 0.09], [0, 0.55, 0, 0.085], [0, 0.62, 0, 0.09]], bones: ['hips', 'spine', 'chest'], paint: rubber, melt: 0 });
  c.limb({ points: [[0, 0.80, 0, 0.085], [0, 0.87, 0, 0.072], [0, 0.96, 0, 0.085]], bones: ['chest', 'neck', 'head'], paint: rubber, melt: 0 });
  for (const y of [0.845, 0.880]) c.ring({ at: [0, y, 0], R: 0.076, r: [0.013, 0.010], bone: 'neck', paint: dark, melt: 0.002 });
  joints(c, { r, ball: silver, hand: green, fingers: 3 });

  c.layer('plates', () => {
    c.part(plate({ at: [0, 0.695, 0], size: [0.215, 0.118, 0.140], round: 0.048, edge: 0.030 }), { bone: 'chest', paint: violet, melt: 0, rigid: true });
    tubes(c, { r, upperArm: [0.043, 0.040], foreArm: [0.040, 0.050], thigh: [0.050, 0.046], shin: [0.044, 0.050], paint: lilac, low: violet, cuff: 0.061, cuffPaint: silver });
    boot(c, { size: [0.088, 0.118, 0.21], paint: dark, sole: rubber });
    // The set: a deep frame in front, the tube's hump behind
    c.part(plate({ at: [0, 1.190, 0.055], size: [0.382, 0.292, 0.170], round: 0.080, edge: 0.040 }), { bone: 'head', paint: lilac, melt: 0, rigid: true, tag: 'set', detail: 1.1 });
    c.box({ at: [0, 1.200, -0.150], size: [0.290, 0.215, 0.110], round: 0.070, bone: 'head', paint: violet, melt: 0.012, rigid: true, tag: 'back' });
  });
  c.layer('bits', () => {
    c.part(plate({ at: [0, 0.700, 0.138], size: [0.150, 0.066, 0.012], round: 0.022, edge: 0.005 }), { bone: 'chest', paint: panel, melt: 0, rigid: true });
    c.part(plate({ at: [0, 0.700, -0.140], size: [0.120, 0.070, 0.022], round: 0.022, edge: 0.010 }), { bone: 'chest', paint: dark, melt: 0, rigid: true });
    c.both(() => {
      const [x, y, z] = c.joint('foot*');
      c.box({ at: [x, 0.118, z + 0.02], size: [0.076, 0.020, 0.075], round: 0.014, bone: 'foot*', paint: lilac, melt: 0, rigid: true });
      c.part(plate({ at: [x + 0.016, 0.064, z + 0.170], size: [0.046, 0.016, 0.012], round: 0.012 }), { bone: 'foot*', paint: light, melt: 0, rigid: true });
      for (const w of [-0.05, 0.075]) {                      // two wheels on the outside of each shoe
        c.can({ at: [x + 0.098, 0.048, z + w], r: 0.048, h: 0.018, round: 0.008, rot: [0, 0, 90], bone: 'foot*', paint: rubber, melt: 0, rigid: true });
        c.can({ at: [x + 0.117, 0.048, z + w], r: 0.024, h: 0.007, round: 0.003, rot: [0, 0, 90], bone: 'foot*', paint: silver, melt: 0, rigid: true });
      }
      const k = c.joint('knee*'); c.can({ at: [k[0], k[1], k[2] + 0.058], r: 0.024, h: 0.010, round: 0.004, rot: [90, 0, 0], bone: 'knee*', paint: light, melt: 0, rigid: true });
    });
    c.part(plate({ at: [0, 1.215, -0.262], size: [0.150, 0.110, 0.012], round: 0.035, edge: 0.005 }), { bone: 'head', paint: deep, melt: 0, rigid: true, tag: 'hatch' });
    c.mark(light, (x, y, z) => Math.max(z, Math.abs(x) + Math.abs(y - 1.215) * 0.85 - 0.062), { tag: 'hatch' });
    c.both(() => { screw(c, [0.215, 1.355, -0.255], silver, 'head', 0.018); screw(c, [0.215, 1.060, -0.255], silver, 'head', 0.018); });
    // Two knobs on the side
    for (const [y, k] of [[1.27, 0.040], [1.16, 0.030]]) c.can({ at: [0.392, y, 0.07], r: k, h: 0.022, round: 0.007, rot: [0, 0, 90], bone: 'head', paint: silver, melt: 0, rigid: true });
  });
  c.layer('buttons', () => {
    const o = { bone: 'chest', melt: 0, rigid: true, detail: 1.4 };
    c.can({ ...o, at: [-0.088, 0.700, 0.152], r: 0.023, h: 0.007, round: 0.003, rot: [90, 0, 0], paint: light });
    c.can({ ...o, at: [-0.026, 0.700, 0.152], r: 0.023, h: 0.007, round: 0.003, rot: [90, 0, 0], paint: yellow });
    c.part(plate({ at: [0.066, 0.700, 0.152], size: [0.044, 0.018, 0.007], round: 0.010, edge: 0.003 }), { ...o, paint: cyan });
  }, 0.0065);
  c.layer('screen', () => {
    c.part(plate({ at: [0, 1.185, 0.212], size: [0.315, 0.228, 0.030], round: 0.060, edge: 0.012 }), { bone: 'head', paint: deep, melt: 0, rigid: true, detail: 1.1 });
    c.part(plate({ at: [0, 1.185, 0.236], size: [0.290, 0.203, 0.024], round: 0.050, edge: 0.006 }), { bone: 'head', paint: glass, melt: 0, rigid: true, detail: 1.1 });
  });
  c.layer('lamp', () => {
    c.can({ at: [0, 1.488, 0.01], r: 0.055, r2: 0.036, h: 0.016, round: 0.006, bone: 'head', paint: deep, melt: 0, rigid: true });
    c.limb({ straight: true, points: [[0, 1.49, 0, 0.016], [-0.050, 1.565, 0, 0.016], [0.048, 1.615, 0, 0.016], [0.010, 1.69, 0, 0.015]], bones: ['ant1', null, 'ant2', null], paint: lilac, melt: 0 });
    c.box({ at: [0.008, 1.735, 0], size: [0.054, 0.048, 0.048], round: 0.010, rot: [0, 12, -5], bone: 'ant2', paint: light, melt: 0, rigid: true });
  }, 0.0085);
  face(c, { ...F, eye: [0.052, 0.052], round: 0.010, wide: 0.150, curve: 0.045, line: 0.0130, zig: 0.032, light, core, glint: 0.38 });
};
