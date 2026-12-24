import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from '../../public/vendor/three/three.module.min.js';
import { AVATAR_POOL } from '../../src/session/room.js';

const read = file => readFileSync(new URL('../../public/js/' + file, import.meta.url), 'utf8');
const context = { SH: {} };
runInNewContext(['avatars.js', 'avatar-3d.js', 'toon-3d.js'].map(read).join('\n'), context);
const { SH } = context;

const triangles = root => {
  let n = 0;
  root.traverse(o => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return n;
};
const meshes = root => { let n = 0; root.traverse(o => { if (o.isMesh) n += 1; }); return n; };

describe('SH.toon characters', () => {
  for (const avatar of AVATAR_POOL) {
    it(`bakes ${avatar} into a few parts without losing or moving anything`, () => {
      const rig = SH.avatarRig(THREE, avatar, { smooth: true });
      const before = new THREE.Box3().setFromObject(rig.group, true);
      const tris = triangles(rig.group);
      const body = SH.toon.bake(THREE, rig);
      const after = new THREE.Box3().setFromObject(body.group, true);
      expect(meshes(body.group)).toBeLessThanOrEqual(12);
      expect(triangles(body.group)).toBeGreaterThanOrEqual(tris);
      expect(triangles(body.group)).toBeLessThan(22000);
      expect(before.min.distanceTo(after.min)).toBeLessThan(0.05);
      expect(before.max.distanceTo(after.max)).toBeLessThan(0.05);
      expect(meshes(body.eyes)).toBeGreaterThan(0);
    });
  }

  it('moves without ever producing a broken pose', () => {
    const body = SH.toon.bake(THREE, SH.avatarRig(THREE, AVATAR_POOL[0], { smooth: true }));
    for (const mood of ['ready', '', 'win', 'lose']) {
      for (let i = 0; i < 200; i++) SH.toon.animate(body, { dt: 1 / 60, side: Math.sin(i), ahead: 0, mood, twist: 0.4, lookX: 0.1, lookY: -0.3 });
      body.group.traverse(o => o.position.toArray().concat(o.rotation.x, o.rotation.y, o.rotation.z, o.scale.x, o.scale.y)
        .forEach(v => expect(Number.isFinite(v)).toBe(true)));
    }
  });
});
