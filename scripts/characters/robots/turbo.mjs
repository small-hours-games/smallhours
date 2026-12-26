// Turbo: a rocket with legs. The nose and the porthole are its head and turn on the blue ring; the tail is its body.
// blue: true is the one from Ping Pong, where a white rocket would hide a white ball.
import { plate, face, faceBones, joints, tubes, boot, lathe, fin, bellows } from './kit.mjs';

export default ({ blue = false } = {}) => c => {
  const hull = c.paint(blue ? '#3553cf' : '#eef2fa', 'paint'), arm = c.paint(blue ? '#4a68dd' : '#cbd5e6', blue ? 'paint' : 'metal'), red = c.paint('#e81f4b', 'paint'), ring = c.paint(blue ? '#22d0ff' : '#129cf0', 'paint'), low = c.paint(blue ? '#0fa0e6' : '#0673bd', 'paint');
  const steel = c.paint('#66738c', 'metal'), rubber = c.paint('#242c47', 'rubber'), navy = c.paint('#0d1735', 'paint'), glass = c.paint('#0a1128', 'glass'), light = c.paint('#ffcf1f', 'glow'), core = c.paint('#fffbe0', 'glow'), fire = c.paint('#ff7a1f', 'glow');

  c.about({ name: 'Turbo', iris: '#facc15', lid: '#0a1128', moves: { stride: 0.30, lift: 0.15, tempo: 1.12, bounce: 0.05, sway: 0.05, lean: 0.24, yaw: 0.22, arms: 0.95, hang: 0.20, idle: 1.1, jump: 0.42, cheer: 1.6 } });
  c.skeleton({
    hips: [0, 0.475, 0], spine: [0, 0.56, 0], chest: [0, 0.68, 0], neck: [0, 0.90, 0], head: [0, 0.95, 0],
    arm: [[0.352, 0.800, 0], [0.465, 0.630, -0.005], [0.525, 0.460, 0.045]], leg: [[0.130, 0.430, 0], [0.142, 0.262, 0.022], [0.146, 0.10, -0.01]],
  });
  c.bone('flame', 'hips', [0, 0.45, -0.02]);
  const F = { at: [0, 1.195, 0.366], dx: 0.074, mouth: 1.108 };
  faceBones(c, F);

  const r = { shoulder: 0.074, elbow: 0.056, hip: 0.058, knee: 0.064, ankle: 0.045 };
  c.part(lathe([[0.120, 0.425], [0.205, 0.440], [0.232, 0.475], [0.240, 0.560]], 0.010), { bone: 'hips', paint: steel, melt: 0, rigid: true });
  c.part(lathe([[0.205, 0.545], [0.205, 0.600]], 0.004), { bone: 'spine', paint: rubber, melt: 0 });
  // The neck is as wide as the hull: a rubber sleeve just inside it (under 9 mm, or it would be taken away as hidden)
  c.part(lathe([[0.324, 0.850], [0.330, 0.985]], 0.004), { bone: 'chest', paint: rubber, melt: 0 });
  bellows(c, ['chest', 'neck', 'head'], [0.888, 0.942]);
  joints(c, { r, ball: red, hinge: steel, hand: ring });

  c.layer('plates', () => {
    c.part(lathe([[0.240, 0.572], [0.268, 0.600], [0.300, 0.700], [0.322, 0.800], [0.332, 0.888]], 0.012), { bone: 'chest', paint: hull, melt: 0, rigid: true, tag: 'tail', detail: 1.1 });
    c.mark(ring, (x, y) => Math.abs(y - 0.735) - 0.020, { tag: 'tail' });
    c.mark(low, (x, y) => Math.abs(y - 0.655) - 0.014, { tag: 'tail' });
    tubes(c, { r, upperArm: [0.043, 0.040], foreArm: [0.039, 0.048], thigh: [0.050, 0.046], shin: [0.044, 0.056], paint: arm, cuff: 0.060, cuffPaint: red });
    boot(c, { size: [0.086, 0.128, 0.215], paint: red, sole: ring });
    c.both(() => {
      // Fins: beside the back, so that the arms swing free
      c.part(fin([[0.200, 0.800], [0.330, 0.740], [0.585, 0.475], [0.600, 0.395], [0.400, 0.470], [0.200, 0.570]], 0.017, 117), { bone: 'chest', paint: red, melt: 0.006, rigid: true, tag: 'fin' });
    });
    c.part(fin([[0.200, 0.800], [0.330, 0.740], [0.540, 0.480], [0.555, 0.400], [0.400, 0.470], [0.200, 0.570]], 0.017, 180), { bone: 'chest', paint: red, melt: 0.006, rigid: true, tag: 'fin' });
    // Head: from the ring to the nose
    const nose = [[0.336, 0.930], [0.345, 1.000], [0.347, 1.100], [0.342, 1.200], [0.326, 1.300], [0.300, 1.390], [0.262, 1.480], [0.212, 1.570], [0.146, 1.655], [0.070, 1.725], [0.028, 1.750]];
    c.part(lathe(nose, 0.012), { bone: 'head', paint: hull, melt: 0, rigid: true, tag: 'nose', detail: 1.15 });
    c.mark(red, (x, y) => 1.395 - y, { tag: 'nose' });
    c.mark(ring, (x, y) => Math.abs(y - 1.395) - 0.012, { tag: 'nose' });
  });
  c.layer('bits', () => {
    c.both(() => {
      const [x] = c.joint('foot*');
      c.part(fin([[0.02, 0.05], [0.150, 0.075], [0.165, 0.150], [0.05, 0.120]].map(([u, v]) => [u + Math.hypot(x, 0), v]), 0.011, 90), { bone: 'foot*', paint: ring, melt: 0, rigid: true });
    });
    c.ring({ at: [0, 0.944, 0], R: 0.350, r: [0.018, 0.024], bone: 'head', paint: ring, melt: 0, rigid: true, detail: 1.2 });
    c.can({ at: [0, 1.190, -0.330], r: 0.128, h: 0.030, round: 0.008, rot: [90, 0, 0], bone: 'head', paint: steel, melt: 0, rigid: true });
    c.can({ at: [0, 1.190, -0.350], r: 0.082, h: 0.022, round: 0.006, rot: [90, 0, 0], bone: 'head', paint: ring, melt: 0, rigid: true, tag: 'hatch' });
    c.mark(core, (x, y, z) => { if (z > -0.3) return 1; const v = y - 1.190; return v > 0.01 ? Math.abs(x) - 0.030 * (0.062 - v) / 0.052 : Math.hypot(x, v + 0.018) - 0.036; }, { tag: 'hatch' });
  });
  c.layer('port', () => {
    const o = { bone: 'head', melt: 0, rigid: true, rot: [90, 0, 0], detail: 1.2 };
    c.can({ ...o, at: [0, 1.180, 0.299], r: 0.212, h: 0.052, round: 0.010, paint: navy });
    c.ring({ ...o, at: [0, 1.180, 0.349], R: 0.186, r: [0.027, 0.026], paint: ring });
    c.can({ ...o, at: [0, 1.180, 0.324], r: 0.168, h: 0.036, round: 0.008, paint: glass });
  }, 0.0105);
  c.layer('flame', () => {
    const o = { bone: 'flame', melt: 0.02, rigid: true };
    c.limb({ ...o, points: [[0, 0.44, -0.02, 0.085], [0, 0.36, -0.02, 0.095], [0, 0.22, -0.02, 0.050], [0, 0.11, -0.02, 0.006]], paint: fire });
    c.mark(light, (x, y, z) => Math.hypot(x, z + 0.02) > 1 ? 1 : 0.32 - y + 0.03 * Math.sin(Math.atan2(x, z + 0.02) * 5));
  });
  face(c, { ...F, eye: [0.043, 0.036], round: 0.010, tilt: 9, wide: 0.066, curve: 0.030, line: 0.0105, light, core, glint: 0.36 });
};
