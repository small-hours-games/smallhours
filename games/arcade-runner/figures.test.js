import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'fs';

// The runners' bodies with the real characters, without a screen.
const read = f => readFileSync(new URL('../../public/' + f, import.meta.url));
const window = {}, SH = {};
let THREE;

beforeAll(async () => {
  THREE = await import('../../public/vendor/three/three.module.min.js');
  const get = async url => ({ ok: true, arrayBuffer: async () => new Uint8Array(read(url.slice(1))).buffer });
  for (const n of ['avatars', 'character-skin', 'character-moves', 'character-3d']) {
    new Function('window', 'SH', 'fetch', 'document', 'location', read(`js/${n}.js`).toString())(window, SH, get, { addEventListener() {} }, { search: '' });
  }
  new Function('window', 'SH', readFileSync(new URL('./client/tv-lib/figures.js', import.meta.url), 'utf8'))(window, SH);
});

const at = over => ({ x: 0, y: 0, z: 0, up: 0, vx: 0, pace: 1, rate: 1.3, mood: '', jumping: false, ...over });

describe('the runners of Midnight Runner', () => {
  it('stand exactly where the race puts them, whatever they do', async () => {
    const cast = [{ avatar: '\u{1F98A}', persona: null }, { avatar: '\u{1F916}', persona: 'Nova-7' }];
    const kinds = await window.SH_RUNNER_FIGURES.load(THREE, cast);
    cast.forEach((o, i) => {
      const f = window.SH_RUNNER_FIGURES.create(THREE, o, kinds[i], '#ffffff');
      expect(f.fresh).toBe(true);
      f.jolt(1, 0);
      for (let k = 0; k < 90; k++) {
        const m = at({ x: k * 0.02, y: k % 40 ? 1 : 0, up: k % 40 ? 1 : 0, vx: k < 30 ? 2 : -2, jumping: k % 40 > 0 }), was = { ...m };
        f.move(1 / 60, m);
        expect(m).toEqual(was);
        expect(f.group.position.toArray()).toEqual([m.x, m.y, m.z]);
      }
      f.win();
      f.move(1 / 60, at({ pace: 0, mood: 'win' }));
      const shown = [];
      f.group.traverseVisible(x => { if (x.isMesh) shown.push(x); });
      expect(shown.length).toBe(1);
      f.dispose();
    });
  });

  it('get up again after a knock-down, exactly where the race puts them', async () => {
    const cast = [{ avatar: '\u{1F98A}', persona: null }];
    const [kind] = await window.SH_RUNNER_FIGURES.load(THREE, cast);
    const f = window.SH_RUNNER_FIGURES.create(THREE, cast[0], kind, '#ffffff'), turn = f.group.children[0];
    for (let k = 0; k < 80; k++) f.fall(1 / 60, k / 60, 2.2, 0, false);
    expect(f.group.visible).toBe(false);          // tumbled out of the picture
    expect(turn.position.y).not.toBe(0);
    f.rise();
    const m = at({ x: -2.2, y: 2, z: 9 });
    f.move(1 / 60, m);
    expect(f.group.position.toArray()).toEqual([m.x, m.y, m.z]);
    expect(f.group.rotation.x).toBe(0);
    expect(turn.position.y).toBe(0);
    expect(f.group.visible).toBe(true);
    // And a second fall starts from the beginning: it is seen again before it is gone.
    f.fall(1 / 60, 0.1, 0, 0, false);
    expect(f.group.visible).toBe(true);
    f.rise();
    f.dispose();
  });

  it('face the camera beside the winner', async () => {
    const cast = [{ avatar: '\u{1F98A}', persona: null }];
    const [kind] = await window.SH_RUNNER_FIGURES.load(THREE, cast);
    const f = window.SH_RUNNER_FIGURES.create(THREE, cast[0], kind, '#ffffff'), turn = f.group.children[0];
    f.move(1 / 60, at());
    expect(turn.rotation.y).toBeCloseTo(Math.PI, 5);
    for (let k = 0; k < 120; k++) f.move(1 / 60, at({ pace: 0, mood: 'ready', front: true, vx: 3 }));
    expect(Math.abs(turn.rotation.y)).toBeLessThan(0.01);
    expect(Math.abs(f.group.rotation.z)).toBe(0);
    f.dispose();
  });
});
