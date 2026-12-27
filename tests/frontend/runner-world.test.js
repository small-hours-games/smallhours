import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
import * as THREE from '../../public/vendor/three/three.module.min.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

function world() {
  const ctx2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 20 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : t[k] ?? (() => {})), set: (t, k, v) => { t[k] = v; return true; } });
  const context = {
    SH: {}, location: { search: '?tv=1' }, navigator: { userAgent: '' }, URLSearchParams, devicePixelRatio: 1, console,
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) },
    Image: class { set src(v) { setTimeout(() => this.onload?.(), 0); } },
    setTimeout,
  };
  context.window = context;
  runInNewContext(['public/js/avatars.js', 'public/js/avatar-3d.js', 'public/js/stage-3d.js', 'public/js/toon-3d.js', 'games/arcade-runner/client/lib/race.js', 'games/arcade-runner/client/lib/world.js'].map(read).join('\n'), context);
  const scene = new THREE.Scene();
  const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, domElement: { height: 1080 } };
  return { scene, w: context.SH_RUNNER_WORLD.createRunnerWorld(THREE, { scene, renderer, laneW: 2.2 }) };
}

const KINDS = ['barrier', 'truck', 'ramp', 'wall', 'slider', 'barrel', 'trampoline', 'gem', 'letter', 'finish'];

describe('Runner world', () => {
  it('draws the whole road, city and sky in few draw calls', () => {
    // Only what is drawn counts: obstacles, pickups, the gate, point pops, name plates and the
    // results board are all made before the race and wait hidden (see the pool test below).
    const { scene } = world();
    let meshes = 0;
    scene.traverseVisible(o => { if (o.isMesh || o.isPoints) meshes += 1; });
    expect(meshes).toBeLessThan(20);
  });

  it('has as many of each thing ready as a race puts on the road at once', () => {
    const { scene, w } = world();
    const count = scene.children.length, taken = [];
    for (const kind of KINDS) {
      expect(w.POOL[kind], kind).toBeGreaterThan(0);
      for (let i = 0; i < w.POOL[kind]; i++) taken.push([kind, w.take(kind, i % 5)]);
    }
    expect(scene.children.length).toBe(count);
    expect(new Set(taken.map(t => t[1])).size).toBe(taken.length);
    // The five letters are five different pictures, all of them on the chip before the race.
    const { scene: fresh } = world(), letters = new Set();
    fresh.traverse(o => { if (o.isMesh && !o.visible && o.geometry.attributes.uv && o.geometry.attributes.position.count === 4) letters.add(o.geometry); });
    expect(letters.size).toBeGreaterThanOrEqual(5);
    // One more than the pool holds is made on the spot rather than refused.
    expect(w.take('gem', 0).isMesh).toBe(true);
    expect(scene.children.length).toBe(count + 1);
  });

  it('shows everything hidden for the warm-up frame, and hides it again', () => {
    const { scene, w } = world();
    w.addName('p1', 'Zoë 🦊');
    const seen = () => { let n = 0; scene.traverseVisible(o => { if (o.isMesh) n += 1; }); return n; };
    const before = seen();
    w.warm(true);
    const total = Object.values(w.POOL).reduce((a, b) => a + b, 0);
    expect(seen()).toBeGreaterThan(before + total);
    w.warm(false);
    expect(seen()).toBe(before);
  });

  it('reuses barriers, gems and letters instead of making new ones', () => {
    const { scene, w } = world();
    for (const kind of KINDS) {
      const first = w.take(kind, 0);
      const count = scene.children.length;
      w.give(kind, first);
      expect(first.visible).toBe(false);
      expect(w.take(kind, 3)).toBe(first);
      expect(scene.children.length).toBe(count);
    }
  });

  it('has every material in the scene before the race, so that no shader is made during it', () => {
    const { scene, w } = world(), before = new Set();
    scene.traverse(o => o.material && before.add(o.material));
    for (const kind of KINDS) {
      w.take(kind, 0).traverse(o => { if (o.material) expect(before.has(o.material), kind).toBe(true); });
    }
  });

  it('shows lives, gems and letters above a runner, and hides an empty letter row', () => {
    const badge = world().w.createBadge();
    const red = i => badge.group.children[0].geometry.attributes.tint.getX(i * 4);
    badge.set(2, 5, 0);
    expect(red(0)).toBeGreaterThan(red(2));
    expect(red(4)).toBe(-1);
    badge.set(2, 5, 1);
    expect(red(4)).toBeGreaterThanOrEqual(0);
  });

  it('lights the letters of the mask, not the first so many', () => {
    const badge = world().w.createBadge();
    const tint = badge.group.children[0].geometry.attributes.tint;
    const cell = i => [tint.getX((4 + i) * 4), tint.getY((4 + i) * 4), tint.getZ((4 + i) * 4)].join();
    badge.set(3, 0, 4);                       // only U, the third letter
    const off = cell(0);
    expect(cell(1)).toBe(off);
    expect(cell(3)).toBe(off);
    expect(cell(4)).toBe(off);
    expect(cell(2)).not.toBe(off);
    badge.set(3, 0, 31);
    for (let i = 0; i < 5; i++) expect(cell(i), `letter ${i}`).not.toBe(off);
  });

  it('writes calls, scores, places and the results board without a real screen', () => {
    const { w } = world();
    const players = [{ id: 'a', name: 'Åsa', face: null, color: '#fff', out: false }, { id: 'bot_1', name: 'Nova-7', face: null, color: '#0ff', out: false }];
    w.setPlayers(players);
    w.addName('a', 'Åsa');
    w.setScore(0, 1200); w.setScore(0, 1200); w.setPlace(0, 1); w.setPlace(1, 2);
    w.setNote('Starts in 3 s'); w.setSpeed(120, 800); w.setSpeed(120, 800); w.setProgress(0.5);
    w.call('is down', '#fb7185', 0, false, 'a');
    w.call('Go!', '#4ade80', 0.8, true);
    w.champion('a', 0, 3, 0);
    w.pop(0, 2, 0, '+50', '#38bdf8');
    players[1].out = true;
    w.setPlayers(players);
    w.showBoard([
      { id: 'a', name: 'Åsa', color: '#fff', score: 15200, gems: 61, words: 1, kos: 0, best: 14, bot: false, win: true, out: false },
      { id: 'bot_1', name: 'Nova-7', color: '#0ff', score: 9000, gems: 40, words: 0, kos: 2, best: 6, bot: true, win: false, out: true },
    ], 'You ran 2400 m');
    for (let i = 0; i < 90; i++) w.update(1 / 60, 0.5, 0.5);
    w.dispose();
  });

  it('takes the standings sign away when the results board comes, so only one set of numbers is read', () => {
    const { scene, w } = world();
    const seen = () => { const all = new Set(); scene.traverseVisible(o => { if (o.isMesh) all.add(o); }); return all; };
    const road = seen();
    w.setPlayers([{ id: 'a', name: 'Ada', face: null, color: '#fff', out: false }, { id: 'b', name: 'Bo', face: null, color: '#0ff', out: false }]);
    w.setScore(0, 5756); w.setPlace(0, 1); w.setSpeed(120, 800);
    const sign = [...seen()].filter(m => !road.has(m));
    expect(sign.length).toBe(10);             // plate, back, two legs, bar and fill, a score and a place each
    w.showBoard([{ id: 'a', name: 'Ada', color: '#fff', score: 5756, gems: 3, words: 0, kos: 0, best: 2, bot: false, win: true, out: false }], '');
    w.setScore(0, 5800); w.setPlace(0, 2); w.setNote('Race over');   // the last numbers still come in
    const after = seen();
    for (const m of sign) expect(after.has(m)).toBe(false);
    expect([...after].filter(m => !road.has(m))).toHaveLength(1);     // the board
    expect([...road].filter(m => !after.has(m))).toHaveLength(1);     // and the line under the sign went with it
  });
});
