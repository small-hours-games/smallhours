// The sculpted player behind a Ping Pong racket: the fist is on the handle wherever the game puts the racket.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../../public/vendor/three/three.module.min.js';

const PUBLIC = new URL('../../public/', import.meta.url), GAME = new URL('../../games/arcade-ping-pong/client/', import.meta.url);
const ids = fs.readdirSync(new URL('characters/', PUBLIC)).filter(f => f.endsWith('.bin') && !f.startsWith('bot-')).map(f => f.slice(0, -4));
const GRIP_UP = 0.062;
let SH, win;

beforeAll(() => {
  SH = {};
  win = { SH };
  const context = vm.createContext({ SH, window: win, console, Math, Object, Promise, Uint8Array, Uint16Array, Int16Array, Int8Array, Float32Array, DataView, TextDecoder, Blob, Response, DecompressionStream, setTimeout, clearTimeout,
    fetch: async path => { const f = new URL('.' + path, PUBLIC); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); } });
  const run = url => vm.runInContext(fs.readFileSync(url, 'utf8'), context);
  for (const n of ['avatars', 'avatar-3d', 'toon-3d', 'character-skin', 'character-moves', 'character-3d', 'character-arms']) run(new URL(`js/${n}.js`, PUBLIC));
  for (const n of ['lib/1-racket', 'lib/2-ball', 'lib/3-hand', 'tv-lib/figure']) run(new URL(`${n}.js`, GAME));
});

/** A player of one end with a racket that swings from side to side, far out and close in. Calls back with every frame. */
async function play(id, end, left, frame) {
  const kind = await SH.character.load(THREE, id), f = win.SH_PONG_FIGURE.createFigure(THREE, kind, { color: '#38bdf8', left }), root = new THREE.Group(), ball = new THREE.Vector3(), s = left ? -1 : 1;
  root.rotation.y = end ? Math.PI : 0;
  root.add(f.group);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), r = { at: [0, 0, 0], q: [0, 0, 0, 1], body: 0, twist: 0, blade: 0 };
  for (let i = 0; i < 300; i++) {
    const t = i / 60;
    r.at = [s * (0.25 + Math.sin(t * 5) * 0.5), 0.8 + Math.sin(t * 3.1) * 0.3, 1.65 + Math.sin(t * 4.3) * 0.45];
    q.setFromEuler(e.set(Math.sin(t * 7) * 0.9, Math.sin(t * 5) * 1.2, Math.sin(t * 4) * 0.9)).toArray(r.q);
    r.blade = r.at[0]; r.body = r.at[0] * 0.8 - s * 0.36; r.twist = Math.sin(t * 5) * -0.5 * s;
    ball.set(Math.sin(t * 2) * 0.6, 1, Math.cos(t * 2) * 1.4);
    const before = JSON.stringify(r);
    f.step(1 / 60, r, i < 180 ? 'ready' : i < 240 ? 'win' : 'lose', i % 90 < 80 ? ball : null);
    expect(JSON.stringify(r)).toBe(before);              // the racket is the game's
    frame(f, r, i);
  }
  return f;
}

describe('the player behind the racket', () => {
  it.each(ids)('%s holds the handle in every pose, at both ends and with both hands', async id => {
    const grip = new THREE.Vector3(), hand = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (const [end, left] of [[0, false], [1, true]]) {
      let worst = 0;
      const f = await play(id, end, left, (fig, r) => {
        const c = fig.character, side = left ? 'R' : 'L', g = c.grip.at, k = left ? 1 : -1;
        c.group.updateWorldMatrix(true, false);
        grip.set(g[0] * k, g[1], g[2]).applyMatrix4(c.where('hand' + side, hand)).applyMatrix4(c.group.matrixWorld);
        if (end) grip.set(-grip.x, grip.y, -grip.z);     // seen from its own end again
        const h = new THREE.Vector3(0, GRIP_UP, 0).applyQuaternion(q.fromArray(r.q));
        worst = Math.max(worst, Math.hypot(grip.x - r.at[0] - h.x, grip.y - r.at[1] - h.y, grip.z - r.at[2] - h.z));
        expect(Array.from(c.material.uniforms.uBones.value).every(Number.isFinite)).toBe(true);
      });
      expect(worst).toBeLessThan(0.02);
      f.character.dispose();
    }
  });

  it('keeps out of the table and never more than an arm behind the racket', async () => {
    await play('bear', 0, false, (f, r) => {
      expect(f.group.position.z).toBeGreaterThan(1.7);
      expect(f.group.position.z).toBeLessThan(2.8);       // 2.57 by itself, the rest for a racket that would be in its face
      expect(Math.abs(f.group.position.x - r.at[0])).toBeLessThan(1.1);
    });
  });

  it('carries the ball in the free hand before a serve', async () => {
    const kind = await SH.character.load(THREE, 'fox'), f = win.SH_PONG_FIGURE.createFigure(THREE, kind, { color: '#fff' }), root = new THREE.Group(), ball = new THREE.Vector3(-0.04, 1.02, 1.56), m = new THREE.Matrix4();
    root.add(f.group);
    for (let i = 0; i < 90; i++) f.step(1 / 60, { at: [0.2, 0.71, 1.72], q: [0, 0, 0, 1], body: -0.2, twist: 0, blade: 0.2 }, 'ready', ball);
    const c = f.character, palm = new THREE.Vector3(...c.grip.at).applyMatrix4(c.where('handR', m)).applyMatrix4(c.group.matrixWorld);
    expect(Math.hypot(palm.x - ball.x, palm.z - ball.z)).toBeLessThan(0.03);
    expect(ball.y - palm.y).toBeGreaterThan(0.02);
    expect(ball.y - palm.y).toBeLessThan(0.06);
  });

  // A real match, recorded: how two people swing cannot be made up with a few sines.
  const TRACK = JSON.parse(fs.readFileSync(new URL('./fixtures/ping-pong-track.json', import.meta.url)));
  it.each([...ids, 'nova-7-knit', 'glitch', 'prof-byte', 'turbo-blue', 'echo'])('%s plays a real match: no racket in its body, no elbow that jumps, no pirouette', async id => {
    const kind = await SH.character.load(THREE, id), p = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), ball = new THREE.Vector3();
    for (const end of [0, 1]) {
      const left = TRACK.lefts.includes(end), f = win.SH_PONG_FIGURE.createFigure(THREE, kind, { color: '#fff', left }), c = f.character, S = left ? 'R' : 'L', solid = SH.characterArm(THREE, c), size = f.group.scale.x;
      let inside = 0, jumps = 0, longest = 1, elbow = null, hand = null;
      const place = name => p.setFromMatrixPosition(c.where(name + S, m)).multiplyScalar(size).applyQuaternion(f.group.quaternion).add(f.group.position).clone();
      for (const [b, ...ends] of TRACK.frames) {
        const k = ends[end], r = { at: k.slice(0, 3), q: k.slice(3, 7), body: k[7], twist: k[8], blade: k[9] };
        f.step(1 / 60, r, k[10], b ? ball.fromArray(b) : null);
        expect(c.life.spins).toBe(false);
        solid.look();
        q.fromArray(r.q);
        if ([0.1, 0.16, 0.22, 0.29].some(y => { p.set(0, y, 0).applyQuaternion(q); return solid.depth(p.set((f.group.position.x - p.x - r.at[0]) / size, (p.y + r.at[1]) / size, (f.group.position.z - p.z - r.at[2]) / size)) * size > 0.03; })) inside++;
        const e = place('elbow'), h = place('hand');
        if (elbow && e.distanceTo(elbow) > 0.08 && h.distanceTo(hand) < e.distanceTo(elbow) / 2) jumps++;
        elbow = e; hand = h;
        longest = Math.max(longest, c.bones['elbow' + S].position.length() / c.length['arm' + S]);
      }
      expect(inside / TRACK.frames.length, `end ${end}: racket in the body`).toBeLessThan(0.02);
      expect(jumps / TRACK.frames.length, `end ${end}: elbow jumps`).toBeLessThan(0.02);
      expect(longest, `end ${end}: longest arm`).toBeLessThan(2);
      c.dispose();
    }
  });
});
