import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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

describe('Runner world', () => {
  it('draws the whole road, city and sky in few draw calls', () => {
    const { scene } = world();
    let meshes = 0;
    scene.traverse(o => { if (o.isMesh || o.isPoints) meshes += 1; });
    expect(meshes).toBeLessThan(20);
  });

  it('reuses barriers, gems and letters instead of making new ones', () => {
    const { scene, w } = world();
    for (const kind of ['barrier', 'truck', 'ramp', 'wall', 'slider', 'barrel', 'trampoline', 'gem', 'letter']) {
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
    for (const kind of ['barrier', 'truck', 'ramp', 'wall', 'slider', 'barrel', 'trampoline', 'gem', 'letter']) {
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
});
