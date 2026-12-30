// The sculpted characters: the files in public/characters, the figure made from them, and how it moves.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../../public/vendor/three/three.module.min.js';
import { Sculpt } from '../../scripts/characters/lib.mjs';
import { build } from '../../scripts/characters/mesh.mjs';

const PUBLIC = new URL('../../public/', import.meta.url), DIR = new URL('characters/', PUBLIC);
const ids = fs.readdirSync(DIR).filter(f => f.endsWith('.bin')).map(f => f.slice(0, -4));
const BODY = ['hips', 'spine', 'chest', 'neck', 'head', ...['L', 'R'].flatMap(s => ['arm', 'elbow', 'hand', 'leg', 'knee', 'foot'].map(n => n + s))];
const POSES = [{}, { ahead: 1 }, { side: -1 }, { ahead: 1, speed: 3 }, { ahead: 1, air: 1 }, { mood: 'ready', twist: 0.6 }, { mood: 'win' }, { mood: 'lose', lookY: 0.4 }, { land: 1 },
  { world: true }, { duck: 1 }, { ahead: 1, duck: 1 }, { bump: 1 }, { watch: new THREE.Vector3(2, 1, 1) }, { ahead: -1, side: 0.5, rate: 2 }, ...[0, 1, 2].flatMap(variant => [{ mood: 'win', variant }, { mood: 'lose', variant }])];
let SH, damage = null;

/** The scripts of a page, freshly loaded. */
function page() {
  const SH = {};
  const context = vm.createContext({ SH, console, Math, Object, Promise, Uint8Array, Uint16Array, Int16Array, Int8Array, Float32Array, DataView, TextDecoder, Blob, Response, DecompressionStream, setTimeout, clearTimeout,
    fetch: async path => { if (path.includes('never')) await new Promise(() => {}); const f = new URL('.' + path, PUBLIC); return fs.existsSync(f) ? new Response(damage ? damage(fs.readFileSync(f)) : fs.readFileSync(f)) : new Response('', { status: 404 }); } });
  for (const n of ['avatars', 'avatar-3d', 'toon-3d', 'character-skin', 'character-moves', 'character-3d']) vm.runInContext(fs.readFileSync(new URL(`js/${n}.js`, PUBLIC), 'utf8'), context);
  return SH;
}
beforeAll(() => { SH = page(); });
const figure = async (id, o) => (await SH.character.load(THREE, id)).create(o);
const run = (c, pose, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) c.animate({ dt: 1 / 60, ...pose }); };
const numbers = c => Array.from(c.material.uniforms.uBones.value);

describe('too many bones', () => {
  it('gives the finger bones back to the hands, also when a shape is carved', () => {
    const c = new Sculpt('test').skeleton(), paint = c.paint('#888888');
    c.both(() => {
      c.bone('fingers*', 'hand*', [0.5, 0.5, 0]);
      c.blob({ at: [0.5, 0.5, 0], size: 0.05, paint, bone: 'fingers*' });
    });
    c.carve('blob', { at: [0.5, 0.5, 0.05], size: 0.02 });
    expect(() => { for (let i = 0; i < 32; i++) c.bone('extra' + i, 'head', [0, 1, 0]); }).not.toThrow();
    expect(c.bones.length).toBeGreaterThan(32);
    expect(c.bones.filter(b => b.n.startsWith('fingers'))).toEqual([]);
    expect(c.layers[0].ops.flatMap(o => (o.joints || []).map(j => j[1]))).toEqual(['handR', 'handL']);
  });
});

describe('character files', () => {
  it.each(ids)('%s keeps to the budget of a TV and has the whole skeleton', async id => {
    const file = fs.readFileSync(new URL(id + '.bin', DIR)), head = await SH.character.unpack(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
    expect(file.length).toBeLessThan(130 * 1024);
    expect(head.meshes[0].tris).toBeLessThanOrEqual(7200);
    expect(head.meshes[1].tris).toBeLessThanOrEqual(2700);
    const names = head.bones.map(b => b[0]);
    expect(names).toEqual(expect.arrayContaining(BODY));
    expect(names.length).toBeLessThanOrEqual(SH.characterSkin.MAX_BONES);
    head.bones.forEach(([, parent], i) => expect(parent).toBeLessThan(i));
    for (const m of head.meshes) {
      expect(Math.max(...m.data.index)).toBe(m.corners - 1);
      expect(m.box[0][1]).toBeGreaterThanOrEqual(-0.005);        // stands on the ground
      expect(m.box[0][1]).toBeLessThan(0.03);
      expect(m.data.skin.every((b, i) => i % 4 > 1 || b < names.length)).toBe(true);
    }
  });

  it.each(ids)('%s has hands and feet whose skin goes with their bones', async id => {
    const c = await figure(id), names = Object.keys(c.bones), { skin, position } = c.mesh.geometry.attributes;
    for (const n of ['handR', 'handL', 'footR', 'footL']) {
      const own = [names.indexOf(n), names.indexOf(n.replace('hand', 'fingers'))], r = c.rest[n];
      let near = 0, wrong = 0;
      for (let i = 0; i < skin.count; i++) {
        if (Math.hypot(position.getX(i) - r.x, position.getY(i) - r.y, position.getZ(i) - r.z) > 0.055) continue;
        near++;
        const limb = names[skin.getX(i)] + names[skin.getY(i)];
        if (!own.includes(skin.getX(i)) && !own.includes(skin.getY(i)) && !/elbow|knee|arm|leg/.test(limb)) wrong++;
        if (/^hand/.test(n) && /leg|hips/.test(limb)) wrong++;             // clothes once pulled the hands along with the legs
      }
      expect(wrong, `${n}: ${wrong} of ${near} corners follow something else`).toBeLessThanOrEqual(near * 0.1);
    }
  });

  it('sculpts the same file every time', () => {
    const ball = () => { const c = new Sculpt('ball'), p = c.paint('#ff0000', 'fur'), q = c.paint('#00ff00', 'wet'); c.skeleton(); c.blob({ at: [0, 0.3, 0], size: 0.25, paint: p }); c.mark(q, 'half', { at: [0, 0.3, 0], out: [0, 1, 0] }); return build(c, { near: 600, far: 200 }).file; };
    expect(ball().equals(ball())).toBe(true);
  }, 60000);
});

describe('a figure', () => {
  it.each(ids)('%s moves in every pose without a broken number, and stays near the ground', async id => {
    const c = await figure(id, { rim: '#ff0000' });
    for (const pose of POSES) {
      if (pose.bump) c.animate({ dt: 1 / 60, ...pose });          // a blow lasts one frame
      run(c, { ...pose, bump: 0 }, 0.7);
      expect(numbers(c).every(Number.isFinite)).toBe(true);
      expect(c.group.position.length()).toBe(0);                 // the game decides where it stands
      const at = new THREE.Vector3().setFromMatrixPosition(c.where('head', new THREE.Matrix4()));
      expect(at.distanceTo(c.rest.head), JSON.stringify(pose)).toBeLessThan(pose.duck ? 0.95 : 0.75);          // to duck is to go far down
    }
  });

  it.each(ids)('%s keeps a foot on the ground when it runs', async id => {
    const c = await figure(id), m = new THREE.Matrix4(), low = [];
    run(c, { ahead: 1 }, 1);
    for (let i = 0; i < 600; i++) { c.animate({ dt: 1 / 60, ahead: 1 }); low.push(Math.min(...['footL', 'footR'].map(f => c.where(f, m).elements[13] - c.rest[f].y))); }
    expect(Math.min(...low)).toBeGreaterThan(-0.03);
    expect(low.filter(y => y < 0.05).length).toBeGreaterThan(low.length / 2);
  });

  // What stands on the ground stands still: centimetres that the ball or the heel moves while it is down, per step
  it.each(ids)('%s does not slide on its feet, straight on, to the side, in a turn, starting and stopping', async id => {
    const ways = { run: () => [0, 3, 0], walk: () => [0, 1, 0], side: t => [Math.sin(t * 2) > 0 ? 2.5 : -2.5, 0, 0], turn: () => [0, 2.5, 2], stops: t => [0, t % 1.6 < 0.9 ? 3 : 0, 0] };
    for (const [name, way] of Object.entries(ways)) {
      const c = await figure(id), place = new THREE.Group(), m = new THREE.Matrix4(), was = {}, dt = 1 / 60;
      place.add(c.group);
      let slide = 0, steps = 0, stretched = 0;
      for (let i = 0; i < 240; i++) {
        const [x, z, turn] = way(i * dt), a = place.rotation.y;
        place.position.x += (x * Math.cos(a) + z * Math.sin(a)) * dt; place.position.z += (z * Math.cos(a) - x * Math.sin(a)) * dt; place.rotation.y += turn * dt;
        c.animate({ dt, world: true });
        place.updateMatrixWorld(true);
        for (const S of ['L', 'R']) {
          c.where('foot' + S, m);
          const [ball, heel] = [c.moves.ball ?? 0.09, -0.05].map(f => new THREE.Vector3(0, -c.rest['foot' + S].y, f).applyMatrix4(m)), part = ball.y <= heel.y ? 'ball' : 'heel', low = part === 'ball' ? ball : heel;
          stretched = Math.min(stretched, low.y);
          if (low.y > 0.008) { was[S] = null; continue; }
          place.localToWorld(low);
          if (!was[S]) steps++; else if (was[S].part === part && i > 30) slide += Math.hypot(low.x - was[S].at.x, low.z - was[S].at.z);
          was[S] = { part, at: low };
        }
      }
      expect(steps, name).toBeGreaterThan(8);
      expect(100 * slide / steps, `${name}: cm per step`).toBeLessThan(1.5);
      expect(stretched, name).toBeGreaterThan(-0.02);              // and not into the ground
    }
  });

  it('looks at a point, opens and shuts its fist, reels from a hit and comes to rest again', async () => {
    const c = await figure('fox'), look = c.material.uniforms.uLook.value, ball = new THREE.Vector3(2, 1.4, 2);
    run(c, { watch: ball }, 1);
    expect(look.x).toBeGreaterThan(0.02); expect(c.bones.head.rotation.y).toBeGreaterThan(0.15);
    run(c, { watch: ball.set(-2, 1.4, 2) }, 1);
    expect(look.x).toBeLessThan(-0.02); expect(c.bones.head.rotation.y).toBeLessThan(-0.15);
    if (c.bones.fingersR) { run(c, { mood: 'win', variant: 1 }, 1); const shut = c.bones.fingersR.quaternion.w; run(c, { mood: 'win', variant: 0 }, 1.5); expect(shut).toBeLessThan(0.95); expect(c.bones.fingersR.quaternion.w).toBeGreaterThan(shut); }
    run(c, {}, 1.5);
    const before = c.bones.spine.rotation.x;
    c.animate({ dt: 1 / 60, bump: 1 }); run(c, {}, 0.12);
    expect(c.bones.spine.rotation.x).toBeLessThan(before - 0.05);
    run(c, {}, 3);
    expect(Math.abs(c.bones.spine.rotation.x - before)).toBeLessThan(0.08);
  });

  it.each(ids)('%s puts a hand exactly where a game wants it, and its fist round a handle', async id => {
    const c = await figure(id), m = new THREE.Matrix4(), point = new THREE.Vector3(0.45, 1.0, 0.4), turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0.3, -0.5));
    expect(c.reach('armR', point, { turn, stretch: 3 })).toBeCloseTo(0, 5);
    c.update();
    expect(new THREE.Vector3().setFromMatrixPosition(c.where('handR', m)).distanceTo(point)).toBeLessThan(0.002);
    expect(Math.abs(new THREE.Quaternion().setFromRotationMatrix(c.where('handR', m)).dot(turn))).toBeCloseTo(1, 4);
    for (const s of ['R', 'L']) expect(c.hold('arm' + s, point.set(s === 'R' ? 0.4 : -0.4, 1.0, 0.4), turn, { stretch: 3 })).toBeCloseTo(0, 5);
  });

  it('leaves the limbs alone that the game moves, holds things, and can put a bone somewhere', async () => {
    const c = await figure('fox'), racket = new THREE.Object3D(), m = new THREE.Matrix4().makeTranslation(0, 2, 0);
    c.bones.armR.rotation.x = 1;
    run(c, { ahead: 1, free: ['armR'] }, 0.2);
    expect(c.bones.armR.rotation.x).toBeCloseTo(1);
    expect(c.attach('handR', racket)).toBe(true);
    c.place('head', m); c.update();
    expect(c.where('head', new THREE.Matrix4()).elements[13]).toBe(2);
    c.place('head', null); c.update();
    expect(c.where('head', new THREE.Matrix4()).elements[13]).toBeLessThan(1.5);
    expect(new THREE.Vector3().setFromMatrixPosition(racket.parent.matrix).distanceTo(new THREE.Vector3().setFromMatrixPosition(c.where('handR', new THREE.Matrix4())))).toBeLessThan(1e-6);
    c.dispose();
  });

  it('has the light controls of the toon shader and few uniforms', async () => {
    const c = await figure('fox', { rim: '#ff0000', far: true });
    for (const u of ['uSun', 'uRim', 'uFlash']) expect(c.material.uniforms[u]).toBeDefined();
    expect(c.triangles).toBeLessThan(2700);
    expect(c.material.uniforms.uBones.value.length / 4).toBeLessThanOrEqual(96);
  });
});

describe('joy', () => {
  it.each([0, 0.2, 0.4, 0.6])('a jump and a turn that have begun are finished when the mood changes (%s s later)', async later => {
    const c = await figure('fox');
    run(c, { mood: 'win', variant: 0 }, 0.8 + later);
    const { hips } = c.bones;
    let y = hips.position.y, turn = hips.rotation.y;
    for (let i = 0; i < 90; i++) {
      c.animate({ dt: 1 / 60, mood: 'ready' });
      expect(Math.abs(hips.position.y - y)).toBeLessThan(0.09);
      expect(Math.abs(Math.atan2(Math.sin(hips.rotation.y - turn), Math.cos(hips.rotation.y - turn)))).toBeLessThan(0.45);
      y = hips.position.y; turn = hips.rotation.y;
    }
  });
});

describe('the skin', () => {
  it('takes the lines of a game into its shader, before its own', () => {
    const m = SH.characterSkin.material(THREE, { more: { fragment: { declare: 'uniform float uMine;', main: '  if (uMine > 1.0) discard;' }, uniforms: { uMine: { value: 2 } } } });
    expect(m.fragmentShader).toContain('uniform float uMine;\nvoid main() {\n  if (uMine > 1.0) discard;');
    expect(m.uniforms.uMine.value).toBe(2);
    m.dispose();
  });

  it('paints the relief ahead of time, and the same as in one go', async () => {
    const again = () => { const w = { SH: {}, Math, Object, Uint8Array, Uint16Array, Float32Array, setTimeout }; vm.runInNewContext(fs.readFileSync(new URL('js/character-skin.js', PUBLIC), 'utf8'), w); return w.SH.characterSkin; };
    const a = again(), b = again(), picture = k => k.material(THREE, {}).uniforms.uGrain.value.image.data;
    a.prepare();
    await new Promise(done => setTimeout(done, 120));
    expect(Buffer.from(picture(a)).equals(Buffer.from(picture(b)))).toBe(true);
  });

  it('has a lighter shader for a TV, one for the whole page', () => {
    const lite = () => 'LITE' in SH.characterSkin.material(THREE, {}).defines;
    expect(lite()).toBe(false);
    SH.stage3d = { lowPower: true };
    try { expect(lite()).toBe(true); } finally { delete SH.stage3d; }
  });

  it('reads one picture, has no loops, and a layer for every kind', () => {
    const m = SH.characterSkin.material(THREE, {}), layers = m.uniforms.uGrain.value.image.depth;
    expect(m.fragmentShader.match(/texture\(/g).length).toBe(1);
    expect(m.fragmentShader + m.vertexShader).not.toMatch(/\b(for|while) *\(/);
    for (const [, k] of SH.characterSkin.KINDS) expect(k.which).toBeLessThan(layers);
    m.dispose();
  });
});

describe('the AI cast', () => {
  it('a robot has one file, by its name and by its avatar', () => {
    expect(['\u{1F916}', 'bot-nova', 'Nova-7'].map(SH.character.idOf)).toEqual(['nova-7', 'nova-7', 'nova-7']);
    expect(ids.filter(id => id.startsWith('bot-'))).toEqual([]);
  });
});

describe('without a file', () => {
  it('gives the figure of today, with the same controls', async () => {
    const kind = await SH.character.load(THREE, 'nobody-has-sculpted-this'), c = kind.create({ rim: '#00ff00' });
    expect(kind.fallback).toBe(true);
    run(c, { ahead: 1 }, 0.1);
    run(c, { world: true }, 0.1);
    expect(c.reach('armR', new THREE.Vector3())).toBe(false);
    expect(c.attach('armR', new THREE.Object3D())).toBe(true);
    expect(c.group.children.length).toBeGreaterThan(0);
    c.dispose();
  });

  // Deflate has no checksum of its own: a few wrong bytes once covered the screen in torn triangles
  it.each([['a few wrong bytes in the middle', b => { for (let i = 0; i < 40; i++) b[40000 + i] ^= 0x55; return b; }], ['one wrong bit near the end', b => { b[b.length - 9] ^= 1; return b; }], ['a file cut short', b => b.subarray(0, 30000)], ['a web page', () => '<!DOCTYPE html>'], ['nothing', () => '']])('gives it for %s', async (_, how) => {
    const SH = page();
    damage = how;
    try { expect((await SH.character.load(THREE, 'koala')).fallback).toBe(true); } finally { damage = null; }
    expect((await SH.character.load(THREE, 'koala')).fallback).toBe(false);       // and tries again next time
  });

  it('does not hold a game up when a file never comes', async () => {
    expect((await SH.character.load(THREE, 'never', 30)).fallback).toBe(true);
  });
});
