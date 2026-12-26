// The robots' own part of the characters: a face of lamps that shows the mood, and one robot for every AI persona.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../../public/vendor/three/three.module.min.js';
import { AI_PERSONAS } from '../../src/engine/bots/personas.js';

const PUBLIC = new URL('../../public/', import.meta.url);
let SH, dressed;

beforeAll(() => {
  SH = {};
  const context = vm.createContext({ SH, window: {}, console, Math, Object, Promise, Uint8Array, Uint16Array, Int16Array, Int8Array, Float32Array, DataView, TextDecoder, Blob, Response, DecompressionStream, setTimeout, clearTimeout,
    fetch: async path => { const f = new URL('.' + path, PUBLIC); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); } });
  const load = url => vm.runInContext(fs.readFileSync(url, 'utf8'), context);
  for (const n of ['avatars', 'avatar-3d', 'toon-3d', 'character-skin', 'character-moves', 'character-3d']) load(new URL(`js/${n}.js`, PUBLIC));
  load(new URL('../../games/arcade-ping-pong/client/tv-lib/sweater.js', import.meta.url));
  dressed = context.window.SH_PONG_SWEATER.dressed;
});
const figure = async who => { const kind = await SH.character.load(THREE, who); expect(kind.fallback, who).toBe(false); return kind.create({ rim: '#ffffff' }); };
const play = (c, pose, seconds = 1.5) => { for (let t = 0; t < seconds; t += 1 / 60) c.animate({ dt: 1 / 60, ...pose }); };
const on = c => ['eyeL', 'glad', 'smile', 'frown', 'oh'].filter(n => c.bones[n].scale.x > 0.5).sort().join(' ');

describe('robots', () => {
  it('every AI persona has a sculpted robot, by name, by avatar and in Ping Pong', async () => {
    for (const p of AI_PERSONAS) {
      const byName = await figure(p.name), byAvatar = await figure(p.avatar);
      expect(byAvatar.name).toBe(byName.name);
      expect((await figure(dressed(p.name))).name).toBe(byName.name);
    }
    expect(dressed('Nova-7')).toBe('nova-7-knit');
    expect(dressed('Turbo')).toBe('turbo-blue');
  }, 30000);

  it.each(['Nova-7', 'Glitch', 'Turbo', 'Echo', 'nova-7-knit', 'turbo-blue'])('%s shows one face at a time: calm, glad, sad, surprised', async name => {
    const c = await figure(name);
    play(c, {}); expect(on(c)).toBe('eyeL smile');
    play(c, { mood: 'win' }); expect(on(c)).toBe('glad smile');
    play(c, { mood: 'lose' }, 3); expect(on(c)).toBe('eyeL frown');
    play(c, {}, 3); c.flash(0.5); play(c, {}, 0.5); expect(on(c)).toBe('eyeL oh');
    c.flash(0); play(c, {}); expect(on(c)).toBe('eyeL smile');
    let least = 9;
    for (let i = 0; i < 600; i++) { play(c, {}, 1 / 60); least = Math.min(least, c.bones.eyeL.scale.y); }
    expect(least).toBeLessThan(0.45);                        // it blinks
    expect(Array.from(c.material.uniforms.uBones.value).every(Number.isFinite)).toBe(true);
  });

  it('Turbo has fire only in the air', async () => {
    const c = await figure('Turbo');
    play(c, { ahead: 1 }); expect(c.bones.flame.scale.x).toBe(0);
    play(c, { ahead: 1, air: 1 }); expect(c.bones.flame.scale.x).toBeGreaterThan(0.7);
  });
});
