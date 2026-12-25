// The figures on court: the strings meet the ball, the racket never cuts through the body or hangs upside
// down, feet stand still while they stand, and it all fits what the TV can draw.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from '../../public/vendor/three/three.module.min.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const window = { SH: {} };
window.window = window;
const files = readdirSync(new URL('./client/tv-lib/', import.meta.url)).filter(f => /^players?\b/.test(f)).sort();     // in the order a page loads them
runInNewContext([...['avatars', 'toon-3d', 'show-robots', 'avatar-3d'].map(f => read(`../../public/js/${f}.js`)), ...[...files, 'place-kit.js'].map(f => read(`./client/tv-lib/${f}`))].join('\n;'), window);
const { createPlayer, lookFor, LOOKS, HIT, DURATION } = window.SH_TENNIS_PLAYERS;
const { HEAD_Y, RX, TIP_Y } = window.SH_TENNIS_RACKET3D, { B } = window.SH_TENNIS_BODY;
const AVATARS = ['🦊', '🐸', '🐼', '🦋', '🐧', '🐙', '🦀', '🦩', '🦔', '🐳', '🤖'], ROBOTS = ['Nova-7', 'Glitch', 'Prof. Byte', 'Turbo'];
const F = 1 / 60, v = new THREE.Vector3(), e = new THREE.Vector3();
const boneOf = (p, name) => p.body.material.uniforms.uBones.value[B[name]];

const hold = (tip, glass) => {
  const y = new THREE.Vector3(...tip).normalize(), z = new THREE.Vector3(...glass);
  z.addScaledVector(y, -z.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z)).toArray();
};
const READING = hold([0.05, 0.85, -0.45], [0, 0.45, 0.85]);

/** How deep the racket is inside the trunk or the head, in metres. */
function inside(p, left) {
  const { pelvis, chest, headAt, size } = p.state;
  let worst = 0;
  for (const [x, y] of [[0, 0.15], [0, 0.3], [0, HEAD_Y], [RX, HEAD_Y], [-RX, HEAD_Y], [0, TIP_Y]]) {
    e.set(x, y, 0).applyMatrix4(boneOf(p, 'racket'));
    if (left) e.x = -e.x;
    const up = (e.y - pelvis.y) / (size.shoulderY - size.hipY), k = Math.max(0, Math.min(1, up));
    if (up > -0.4 && up < 1.15) {
      const dx = e.x - (pelvis.x + (chest.x - pelvis.x) * k), dz = e.z - (pelvis.z + (chest.z - pelvis.z) * k), r = Math.hypot(dx, dz) || 0.01;
      worst = Math.max(worst, Math.hypot(size.wide * dx / r, size.deep * dz / r) - r);
    }
    worst = Math.max(worst, size.headR - e.distanceTo(headAt));
  }
  return worst;
}

/** One stroke at a ball that comes to `ball` (from the player, in their own directions). */
function play({ wing, kind = 'flat', ball, phone, make = {} }) {
  const p = createPlayer(THREE, { avatar: '🦊', look: LOOKS[0], ...make }), s = make.end === 1 ? -1 : 1, out = { miss: 9, inside: 0, lowest: 1, gap: 0, fastest: 0 }, last = new THREE.Vector3(), start = phone ? 0.2 : 0;
  let n = 0;
  for (let t = -0.6; t < 1.3; t += F / DURATION) {
    const near = (t - HIT) * DURATION, at = { x: ball[0] * s, y: ball[1] + Math.max(0, near) * 2, z: (10 + ball[2] + (near < 0 ? near * 18 : -near * 24)) * s };
    p.update(F, { x: 0, z: 10 * s, pose: phone ? { q: phone } : null, swing: t >= start && t <= 1 ? { wing, kind, t, power: 0.7 } : null, ballAt: at, mood: '' });
    p.sweet(v);
    if (Math.abs(near) < 0.02) out.miss = Math.min(out.miss, v.distanceTo(e.set(at.x, at.y, at.z)));
    if (n++ > 3) out.fastest = Math.max(out.fastest, v.distanceTo(last) / F);
    last.copy(v);
    out.inside = Math.max(out.inside, inside(p, make.left));
    out.lowest = Math.min(out.lowest, boneOf(p, 'racket').elements[5]);
    const fist = new THREE.Vector3().setFromMatrixPosition(boneOf(p, 'racket'));
    out.gap = Math.max(out.gap, e.set(0, -p.state.size.fore, 0).applyMatrix4(boneOf(p, 'foreR')).distanceTo(fist));
  }
  return out;
}

const STROKES = {
  'a forehand': { wing: 'fh', ball: [0.75, 0.9, -0.4] },
  'a low forehand': { wing: 'fh', ball: [0.8, 0.3, -0.3] },
  'a stretched forehand': { wing: 'fh', ball: [1.5, 0.8, -0.4] },
  'a ball at the body': { wing: 'fh', ball: [0.2, 0.9, -0.5] },
  'a topspin from the phone': { wing: 'fh', kind: 'topspin', ball: [0.9, 0.8, -0.4], phone: READING },
  'a forehand slice': { wing: 'fh', kind: 'slice', ball: [0.8, 0.8, -0.4] },
  'a lob': { wing: 'fh', kind: 'lob', ball: [0.8, 0.6, -0.4] },
  'a backhand': { wing: 'bh', ball: [-0.7, 0.9, -0.5] },
  'a backhand from the phone': { wing: 'bh', ball: [-0.7, 0.9, -0.5], phone: READING },
  'a backhand slice': { wing: 'bh', kind: 'slice', ball: [-0.7, 0.8, -0.5] },
  'a smash': { wing: 'fh', kind: 'smash', ball: [0.3, 2.4, -0.5], phone: READING },
  'a serve': { wing: 'serve', kind: 'serve', ball: [0.35, 2.5, -0.6] },
  'a left-hander': { wing: 'fh', ball: [-0.75, 0.9, -0.4], make: { left: true } },
  'the far end': { wing: 'fh', ball: [1, 1.1, -0.5], make: { far: true, end: 1 } },
};

describe('Tennis players', () => {
  it.each(Object.keys(STROKES))('%s: the strings meet the ball, clear of the body, with the hand on the grip', name => {
    const r = play(STROKES[name]);
    expect(r.miss).toBeLessThan(0.05);
    expect(r.inside).toBeLessThan(0.03);
    expect(r.lowest).toBeGreaterThan(-0.55);
    expect(r.gap).toBeLessThan(0.02);
    expect(r.fastest).toBeLessThan(45);              // a stroke, not a jump
  });

  it.each([...AVATARS, ...ROBOTS])('%s can play both wings and is cheap enough', name => {
    const make = ROBOTS.includes(name) ? { avatar: '🤖', robot: name } : { avatar: name };
    for (const stroke of [STROKES['a forehand'], STROKES['a backhand']]) {
      const r = play({ ...stroke, make });
      expect(r.miss).toBeLessThan(0.17);             // inside the frame
      expect(r.inside).toBeLessThan(0.05);
      expect(r.gap).toBeLessThan(0.02);
    }
    expect(createPlayer(THREE, make).triangles).toBeLessThan(18000);
    expect(createPlayer(THREE, { ...make, far: true }).triangles).toBeLessThan(10500);
  });

  it('meets a forehand with the glass side and a backhand with the back', () => {
    for (const [wing, x, side] of [['fh', 0.75, -1], ['bh', -0.7, 1]]) {
      const p = createPlayer(THREE, { avatar: '🦊' });
      for (let t = 0; t < HIT; t += F / DURATION) p.update(F, { x: 0, z: 10, swing: { wing, kind: 'flat', t, power: 0.7 }, ballAt: { x, y: 0.9, z: 9.6 - (HIT - t) * 13 } });
      expect(boneOf(p, 'racket').elements[10] * side).toBeGreaterThan(0.85);       // z of the glass side: -1 looks at the net
    }
  });

  it('a stroke told only when the ball leaves still meets it where it was hit, at both ends', () => {
    for (const s of [1, -1]) {
      const p = createPlayer(THREE, { avatar: '🦊', end: s === 1 ? 0 : 1 }), at = { x: 0.8 * s, y: 0.9, z: 9.4 * s };
      for (let i = 0; i < 30; i++) p.update(F, { x: 0, z: 10 * s, pose: { q: READING }, ballAt: { x: at.x, y: 0.9, z: at.z - (30 - i) * 0.3 * s } });
      let miss = 9;
      for (let i = 0; i < 6; i++) {
        p.update(F, { x: 0, z: 10 * s, pose: { q: READING }, swing: { wing: 'fh', kind: 'flat', power: 0.8, t: 0.3 + i * F / DURATION, ball: at }, ballAt: { x: at.x, y: 1, z: at.z - i * 0.5 * s } });
        miss = Math.min(miss, p.sweet(v).distanceTo(e.set(at.x, at.y, at.z)));
      }
      expect(miss).toBeLessThan(0.1);
    }
  });

  it('follows the phone between strokes, but never hangs the racket upside down or through the body', () => {
    const p = createPlayer(THREE, { avatar: '🐻' }), q = new THREE.Quaternion(), shown = new THREE.Quaternion();
    for (let k = 0; k < 40; k++) p.update(F, { x: 0, z: 10, pose: { q: READING } });
    shown.setFromRotationMatrix(boneOf(p, 'racket'));
    expect(shown.angleTo(q.fromArray(READING))).toBeLessThan(0.02);
    let seed = 7;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
    for (let i = 0; i < 300; i++) {
      q.set(rand(), rand(), rand(), rand()).normalize();
      for (let k = 0; k < 20; k++) p.update(F, { x: 0, z: 10, pose: { q: q.toArray() } });
      expect(boneOf(p, 'racket').elements[5]).toBeGreaterThan(-0.25);
      expect(inside(p)).toBeLessThan(0.03);
    }
  });

  it('runs on feet that stand still while they stand, and faster with quicker steps', () => {
    const rate = {};
    for (const speed of [1, 5.5]) {
      const p = createPlayer(THREE, { avatar: '🦊' });
      let x = -3, steps = 0, was = [];
      p.update(F, { x, z: 10 });
      while (x < 3) {
        p.update(F, { x: x += speed * F, z: 10 });
        p.state.feet.forEach((ft, i) => {
          if (was[i] && was[i].s >= 1 && ft.s >= 1) expect(Math.hypot(ft.x - was[i].x, ft.z - was[i].z)).toBe(0);
          if (was[i] && was[i].s < 1 && ft.s >= 1) steps++;
          was[i] = { ...ft };
        });
      }
      rate[speed] = steps * speed / 6;
    }
    expect(rate[5.5]).toBeGreaterThan(rate[1]);
    expect(rate[5.5]).toBeLessThan(8);
  });

  it('makes a split step when the rival hits', () => {
    const p = createPlayer(THREE, { avatar: '🦊' });
    let high = 0;
    for (let i = 0; i < 60; i++) { p.update(F, { x: 0, z: 10, ballAt: { x: 0, y: 1, z: i < 20 ? -4 - i * 0.3 : -10 + (i - 20) * 0.3 } }); high = Math.max(high, i > 20 ? p.lift : 0); }
    expect(high).toBeGreaterThan(0.03);
    expect(p.lift).toBeLessThan(0.01);
  });

  it('never breaks, whatever comes: moods, jumps in the picture, still time, a changed hand', () => {
    const p = createPlayer(THREE, { avatar: '🦩' });
    for (let i = 0; i < 600; i++) {
      const mood = ['', 'serve', 'toss', 'win', 'lose'][Math.floor(i / 25) % 5];
      if (i % 90 === 0) p.setLeft(i % 180 === 0);
      if (i % 70 === 0) p.cut();
      p.update(i % 7 ? F : 0, { x: Math.sin(i / 9) * 3 + (i % 50 ? 0 : 4), z: 10, mood, ballAt: i % 3 ? { x: 0, y: 1, z: Math.sin(i) * 12 } : null, swing: i % 60 > 45 ? { wing: i % 2 ? 'fh' : 'bh', kind: 'smash', t: (i % 60 - 45) / 15, power: 1 } : null });
      for (const m of p.body.material.uniforms.uBones.value) for (const n of m.elements) expect(Number.isFinite(n)).toBe(true);
    }
  }, 20000);

  it('gives two players looks that are not mixed up', () => {
    for (let i = 0; i < 200; i++) {
      const a = lookFor(`p${i}`), b = lookFor(`q${i}`, [a]);
      expect(lookFor(`p${i}`)).toBe(a);
      expect(b.kin).not.toBe(a.kin);
    }
  });
});

describe('Tennis ground', () => {
  it('leaves out only what something else covers', () => {
    const kit = window.SH_TENNIS_PLACE_KIT.create(THREE, new THREE.Scene()), hole = [-9.1, -19.9, 9.1, 19.9];
    for (const [x0, z0, x1, z1, nx, nz] of [[-22, -37, 22, 36, 20, 34], [-34, -26, 12.4, 32, 24, 30], [-60, -40, 60, 110, 12, 15]]) {
      const { geometry: g } = kit.ground(x0, z0, x1, z1, nx, nz, () => [1, 1, 1], 0, -14, hole), P = g.attributes.position, I = g.index.array;
      let area = 0;
      for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [I[i], I[i + 1], I[i + 2]], cross = (P.getZ(b) - P.getZ(a)) * (P.getX(c) - P.getX(a)) - (P.getX(b) - P.getX(a)) * (P.getZ(c) - P.getZ(a));
        expect(cross).toBeGreaterThan(0);                 // it looks up
        area += cross / 2;
        const x = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, z = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3;
        expect(x > hole[0] && x < hole[2] && z > hole[1] && z < hole[3]).toBe(false);
      }
      expect(area).toBeCloseTo((x1 - x0) * (z1 - z0) - 18.2 * 39.8, 1);
    }
  });
});
