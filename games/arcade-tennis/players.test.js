// The figures on court: the strings meet the ball, the racket never cuts through the body or hangs upside
// down, feet stand still while they stand, and it all fits what the TV can draw.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from '../../public/vendor/three/three.module.min.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const PUBLIC = new URL('../../public/', import.meta.url);
// Chance is always the same here: two players start with the same clock and blink together.
const fair = Object.create(Math, { ...Object.getOwnPropertyDescriptors(Math), random: { value: () => 0.5 } });
const window = { SH: {}, Math: fair, Blob, Response, DecompressionStream, setTimeout, clearTimeout, TextDecoder, fetch: async path => { const f = new URL('.' + path, PUBLIC); return existsSync(f) ? new Response(readFileSync(f)) : new Response('', { status: 404 }); } };
window.window = window;
const files = readdirSync(new URL('./client/tv-lib/', import.meta.url)).filter(f => /^players?\b/.test(f)).sort();     // in the order a page loads them
runInNewContext([...['avatars', 'toon-3d', 'show-robots', 'avatar-3d', 'character-skin', 'character-moves', 'character-3d', 'character-arms'].map(f => read(`../../public/js/${f}.js`)), ...[...files, 'place-kit.js'].map(f => read(`./client/tv-lib/${f}`))].join('\n;'), window);
const { createPlayer, lookFor, LOOKS, HIT, DURATION } = window.SH_TENNIS_PLAYERS;
const { HEAD_Y, RX, TIP_Y } = window.SH_TENNIS_RACKET3D, { B } = window.SH_TENNIS_BODY;
const AVATARS = ['🦊', '🐸', '🐼', '🦋', '🐧', '🐙', '🦀', '🦩', '🦔', '🐳', '🤖'], ROBOTS = ['Nova-7', 'Glitch', 'Prof. Byte', 'Turbo'];
const F = 1 / 60, v = new THREE.Vector3(), e = new THREE.Vector3();
const boneOf = (p, name) => p.body.bones[B[name]];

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
      for (const m of p.body.bones) for (const n of m.elements) expect(Number.isFinite(n)).toBe(true);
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

// The sculpted characters play the same strokes: the racket goes where the old figure's went.
describe('Tennis characters', () => {
  const RIVALS = { 'Nova-7': '🤖', Glitch: '👾', 'Prof. Byte': '🧠', Turbo: '🚀', Echo: '🛰️' };
  const POOL = ['🦊', '🐸', '🐼', '🦁', '🐯', '🦋', '🐨', '🐧', '🦄', '🐙', '🦖', '🐻', '🦀', '🦩', '🐬', '🧝', '🦔', '🦦', '🦜', '🐳'], ALL = [...POOL, ...Object.keys(RIVALS)];
  const makeOf = name => (RIVALS[name] ? { avatar: RIVALS[name], robot: name } : { avatar: name });
  const kindOf = name => window.SH.character.load(THREE, name);

  it.each(ALL)('%s: racket and ball hand go exactly where they went, and the hand is on the grip', async name => {
    const kind = await kindOf(name), at = new THREE.Vector3(), hand = new THREE.Vector3();
    expect(kind.fallback).toBe(false);
    for (const far of [false, true]) {
      const make = { ...makeOf(name), far }, old = createPlayer(THREE, make), p = createPlayer(THREE, { ...make, kind }), s = far ? -1 : 1;
      for (const key of Object.keys(old.state.size)) if (typeof old.state.size[key] === 'number' && key in p.state.size) expect(p.state.size[key], key).toBeCloseTo(old.state.size[key], 4);
      const same = o => {
        old.update(F, o); p.update(F, o);
        const a = old.racket.matrix.elements, b = p.racket.matrix.elements;
        for (let i = 0; i < 16; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
        ball = Math.max(ball, old.tossHand(at).distanceTo(p.tossHand(hand)));
        short = Math.max(short, p.body.short); long = Math.max(long, p.body.long);
        for (const n of p.body.material.uniforms.uBones.value) if (!Number.isFinite(n)) broken++;
      };
      let worst = 0, ball = 0, short = 0, long = 0, broken = 0;
      for (const left of [false, true]) {
        old.setLeft(left); p.setLeft(left);
        for (const { wing, kind: how = 'flat', ball: b } of [STROKES['a forehand'], STROKES['a backhand slice'], STROKES['a stretched forehand'], STROKES['a smash'], STROKES['a serve']]) {
          for (let t = -0.4; t < 1.2; t += F / DURATION) {
            const near = (t - HIT) * DURATION, x = Math.sin(t * 2);
            same({ x: x * s, z: 11 * s, pose: { q: READING }, swing: t >= 0 && t <= 1 ? { wing, kind: how, t, power: 0.8 } : null, ballAt: { x: (x + b[0] * (left ? -1 : 1)) * s, y: b[1] + Math.max(0, near) * 2, z: (11 + b[2] + (near < 0 ? near * 18 : -near * 24)) * s }, mood: '', side: wing === 'bh' ? 'bh' : 'fh' });
          }
        }
        for (const mood of ['serve', 'toss', '']) for (let i = 0; i < 25; i++) same({ x: 0, z: 11 * s, pose: { q: READING }, mood });
      }
      expect(worst).toBeLessThan(0.0005);
      expect(ball).toBeLessThan(0.0005);
      expect(short).toBeLessThan(0.005);
      expect(long).toBeLessThan(1.75);                // arms do not become rubber: the body goes along
      expect(broken).toBe(0);
      p.dispose();
    }
  }, 30000);

  it.each(['🐳', 'Turbo', '🦀', '🐼'])('%s: the arm goes round a wide body on a backhand, and no elbow jumps', async name => {
    const bot = ROBOTS.includes(name), kind = await window.SH.character.load(THREE, name), m = new THREE.Matrix4(), el = new THREE.Vector3(), ha = new THREE.Vector3(), was = [new THREE.Vector3(), new THREE.Vector3()], at = new THREE.Vector3();
    for (const [stroke, ball] of [['flat', [-0.75, 0.95, -0.5]], ['slice', [-0.7, 0.8, -0.5]]]) {
      const p = createPlayer(THREE, { avatar: bot ? '🤖' : name, robot: bot ? name : null, kind }), c = p.body.character, solid = window.SH.characterArm(THREE, c);
      let deep = 0, n = 0, jumps = 0, k = 0;
      for (let t = -1.2; t < 1.3; t += F / DURATION) {
        const near = (t - HIT) * DURATION;
        p.update(F, { x: 0, z: 12, pose: null, side: 'bh', swing: t >= 0 && t <= 1 ? { wing: 'bh', kind: stroke, t, power: 0.8 } : null, ballAt: { x: ball[0], y: ball[1], z: 12 + ball[2] + near * (near < 0 ? 18 : -24) }, mood: '' });
        solid.look();
        el.setFromMatrixPosition(c.where('elbowL', m)); ha.setFromMatrixPosition(c.where('handL', m));       // it looks the other way: its left is the player's right
        if (t > -0.3) { n++; if ([0.4, 0.7, 1].some(q => solid.depth(at.lerpVectors(el, ha, q)) > 0.05)) deep++; }
        if (k++ > 5 && el.distanceTo(was[0]) - ha.distanceTo(was[1]) > 0.12) jumps++;
        was[0].copy(el); was[1].copy(ha);
      }
      expect(deep / n, `${stroke}: forearm in the body`).toBeLessThan(0.3);
      expect(jumps, `${stroke}: elbow jumps`).toBeLessThan(3);
    }
  });

  it('is light enough, and one mesh with racket, sweatbands and shoes', async () => {
    for (const name of ALL) {
      const kind = await kindOf(name), p = createPlayer(THREE, { ...makeOf(name), kind }), far = createPlayer(THREE, { ...makeOf(name), kind, far: true });
      expect(p.triangles, name).toBeLessThan(9700);
      expect(far.triangles, name).toBeLessThan(4000);
      let meshes = 0;
      p.figure.traverse(o => { if (o.isMesh) meshes++; });
      expect(meshes).toBe(2);                          // the figure and the strings
    }
  });

  it('is drawn with fewer triangles where it is small', async () => {
    const p = createPlayer(THREE, { avatar: '🦊', kind: await kindOf('🦊') }), camera = new THREE.PerspectiveCamera(43, 1.78, 0.1, 160), count = () => p.body.mesh.geometry.index.count;
    p.update(F, { x: 0, z: 12 });
    camera.position.set(0, 4, 18.6); camera.updateMatrixWorld(); p.detail(camera);
    const near = count();
    camera.position.set(0, 4, -18.6); camera.updateMatrixWorld(); p.detail(camera);
    expect(count()).toBeLessThan(near / 2);
  });

  it('is glad and sad with the racket in its hand', async () => {
    for (const name of ['🦊', '🦀', 'Turbo']) {
      const p = createPlayer(THREE, { ...makeOf(name), kind: await kindOf(name) }), fist = new THREE.Vector3();
      for (const mood of ['win', '', 'lose', '']) for (let i = 0; i < 60; i++) {
        p.update(F, { x: 0, z: 10, mood });
        expect(p.body.short).toBeLessThan(0.02);
        expect(p.body.long).toBeLessThan(1.6);
        expect(fist.setFromMatrixPosition(p.racket.matrix).length()).toBeLessThan(3);
      }
    }
  });

  it('falls back to the old figure when the script for the arms did not load', async () => {
    const SH = window.SH, kind = await SH.character.load(THREE, '🐳'), arm = SH.characterArm;
    delete SH.characterArm;
    try { expect(createPlayer(THREE, { avatar: '🐳', kind }).body.character).toBeUndefined(); } finally { SH.characterArm = arm; }
  });

  it('falls back to the old figure when there is no file', async () => {
    const kind = await kindOf('🎾');
    expect(kind.fallback).toBe(true);
    expect(createPlayer(THREE, { avatar: '🎾', kind }).body.follow).toBeUndefined();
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
