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
  for (const n of ['figures', 'view']) new Function('window', 'SH', readFileSync(new URL(`./client/tv-lib/${n}.js`, import.meta.url), 'utf8'))(window, SH);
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
    const f = window.SH_RUNNER_FIGURES.create(THREE, cast[0], kind, '#ffffff'), pivot = f.group.children[0], turn = pivot.children[0];
    for (let k = 0; k < 80; k++) f.fall(1 / 60, k / 60, 2.2, 0, false);
    expect(f.group.visible).toBe(false);          // tumbled out of the picture
    expect(pivot.rotation.x).not.toBe(0);
    f.rise();
    const m = at({ x: -2.2, y: 2, z: 9 });
    f.move(1 / 60, m);
    expect(f.group.position.toArray()).toEqual([m.x, m.y, m.z]);
    expect(f.group.rotation.x).toBe(0);
    expect(Math.abs(pivot.rotation.x)).toBeLessThan(0.5);     // upright, but leaning into the run
    expect(pivot.position.y + turn.position.y).toBeCloseTo(0, 1);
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
    const f = window.SH_RUNNER_FIGURES.create(THREE, cast[0], kind, '#ffffff'), pivot = f.group.children[0], turn = pivot.children[0];
    f.move(1 / 60, at());
    expect(turn.rotation.y).toBeCloseTo(Math.PI, 5);
    for (let k = 0; k < 120; k++) f.move(1 / 60, at({ pace: 0, mood: 'ready', front: true, vx: 3 }));
    expect(Math.abs(turn.rotation.y)).toBeLessThan(0.01);
    expect(Math.abs(f.group.rotation.z)).toBe(0);
    f.dispose();
  });

  it('wait with their faces to the camera and turn to the road when the count begins', async () => {
    const cast = [{ avatar: '\u{1F98A}', persona: null }], [kind] = await window.SH_RUNNER_FIGURES.load(THREE, cast);
    const f = window.SH_RUNNER_FIGURES.create(THREE, cast[0], kind, '#ffffff'), turn = f.group.children[0].children[0];
    const shown = () => { const out = []; f.group.traverseVisible(x => { if (x.isMesh) out.push(x); }); return out; };
    for (let k = 0; k < 60; k++) f.move(1 / 60, at({ pace: 0, greet: true }));
    expect(Math.abs(turn.rotation.y)).toBeLessThan(0.05);
    f.on('ready');
    for (let k = 0; k < 60; k++) f.move(1 / 60, at({ pace: 0, greet: true, mood: 'ready' }));
    expect(Math.abs(turn.rotation.y)).toBeLessThan(0.05);
    for (let k = 0; k < 60; k++) f.move(1 / 60, at({ pace: 0, mood: 'ready' }));
    expect(turn.rotation.y).toBeCloseTo(Math.PI, 1);
    // After "Go!" the light mesh takes over, and no frame does the work of many
    const fine = shown()[0], moves = SH.characterMoves, real = moves.animate;
    let most = 0, n = 0;
    moves.animate = (...a) => { n += 1; return real(...a); };
    f.on('go');
    for (let k = 0; k < 60; k++) { n = 0; f.move(1 / 60, at()); most = Math.max(most, n); }
    moves.animate = real;
    expect(shown()).not.toContain(fine);
    expect(most).toBeLessThanOrEqual(2);
    f.dispose();
  });

  /** How far up and down the picture of it reaches, without what gives way (tail, ears, antenna, arms). */
  function reach(f) {
    let mesh;
    f.group.traverseVisible(o => { if (o.isMesh && o.geometry.attributes.skin) mesh = o; });
    f.group.updateMatrixWorld(true);
    const p = mesh.geometry.attributes.position, s = mesh.geometry.attributes.skin, rows = mesh.material.uniforms, v = new THREE.Vector3();
    const b = Object.values(rows).map(u => u.value).find(x => x instanceof Float32Array);
    let lo = 99, hi = -99;
    for (let i = 0; i < p.count; i++) {
      const q = [0, 0, 0], w = s.getZ(i) / 255;
      if (!f.firm[s.getX(i)] || !f.firm[s.getY(i)]) continue;
      for (const [k, part] of [[s.getX(i), w], [s.getY(i), 1 - w]]) for (let r = 0; r < 3; r++) q[r] += part * (b[k * 12 + r * 4] * p.getX(i) + b[k * 12 + r * 4 + 1] * p.getY(i) + b[k * 12 + r * 4 + 2] * p.getZ(i) + b[k * 12 + r * 4 + 3]);
      v.set(...q).applyMatrix4(mesh.matrixWorld);
      lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
    }
    return [lo, hi];
  }

  it('slide on the road and under a beam, whatever their shape, and are up again after it', async () => {
    for (const id of ['fox', 'penguin', 'whale', 'crab', 'flamingo', 'octopus', 'Glitch', 'Prof. Byte', 'Turbo', 'Echo']) {
      const o = { avatar: id, persona: id }, [kind] = await window.SH_RUNNER_FIGURES.load(THREE, [o]);
      const f = window.SH_RUNNER_FIGURES.create(THREE, o, kind, '#ffffff');
      expect(f.fresh, id).toBe(true);
      // The steps start anywhere and the body bobs: the highest point of a whole stride counts
      const running = () => { let top = 0; for (let k = 0; k < 80; k++) { f.move(1 / 60, at()); if (k > 40) top = Math.max(top, reach(f)[1]); } return top; };
      const tall = running();
      for (let k = 0; k < 34; k++) {
        f.move(1 / 60, at({ slide: 0.7 - k / 60 }));
        if (k < 9) continue;
        const [lo, hi] = reach(f);
        expect(hi, id).toBeLessThan(1.3);            // where a beam hangs
        expect(hi, id).toBeLessThan(tall);
        expect(lo, id).toBeGreaterThan(-0.12);
        expect(lo, id).toBeLessThan(0.15);
      }
      expect(Math.abs(running() - tall), id).toBeLessThan(0.3);
      f.dispose();
    }
  });

  it('come out of a flip on a trampoline the right way up, also when a roof comes early', async () => {
    const cast = [{ avatar: '\u{1F98A}', persona: null }], [kind] = await window.SH_RUNNER_FIGURES.load(THREE, cast);
    for (const end of [1.2, 0.5]) {
      const f = window.SH_RUNNER_FIGURES.create(THREE, cast[0], kind, '#ffffff'), pivot = f.group.children[0];
      for (let k = 0; k < 30; k++) f.move(1 / 60, at());
      let most = 0;
      for (let t = 0; t < end; t += 1 / 60) {
        const y = 17.5 * t - 14.5 * t * t;
        f.move(1 / 60, at({ y, up: y, vy: 17.5 - 29 * t, jumping: true }));
        most = Math.max(most, Math.abs(pivot.rotation.x));
      }
      expect(most).toBeGreaterThan(2);
      for (let k = 0; k < 40; k++) f.move(1 / 60, at());
      expect(Math.abs(pivot.rotation.x)).toBeLessThan(0.3);
      f.dispose();
    }
  });

  it('wear the jet pack only while they fly', async () => {
    const cast = [{ avatar: '\u{1F98A}', persona: null }], [kind] = await window.SH_RUNNER_FIGURES.load(THREE, cast);
    const f = window.SH_RUNNER_FIGURES.create(THREE, cast[0], kind, '#ffffff');
    const shown = () => { let n = 0; f.group.traverseVisible(x => { if (x.isMesh) n++; }); return n; };
    for (let k = 0; k < 60; k++) f.move(1 / 60, at());
    expect(shown()).toBe(1);
    for (let k = 0; k < 60; k++) f.move(1 / 60, at({ y: 4.6, up: 4.6, jumping: true, jet: 3 }));
    expect(shown()).toBe(3);                       // the body, the pack and its fire
    for (let k = 0; k < 60; k++) f.move(1 / 60, at());
    expect(shown()).toBe(1);
    f.dispose();
  });
});

describe('the camera of Midnight Runner', () => {
  const runner = o => ({ isBot: false, alive: true, down: 0, x: 0, y: 0, floor: 0, backZ: 0, sideX: 0, power: 0, jet: 0, ...o });
  function film(people, phase = 'run') {
    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.5, 260), view = window.SH_RUNNER_VIEW.create(THREE, camera);
    const sim = { list: people, people, clock: 0, podium: false, won: null, race: { phase, distance: phase === 'run' ? 500 : 0, count: 3 } };
    const go = (s, fast) => { for (let t = 0; t < s; t += 1 / 60) { sim.clock += 1 / 60; view.update(1 / 60, sim, fast); } camera.updateMatrixWorld(); };
    return { camera, view, sim, go, at: (x, y, z) => new THREE.Vector3(x, y, z).project(camera) };
  }
  it('sees all five lanes, the runners from top to toe and 60 m ahead, at any speed', () => {
    for (const fast of [0, 1]) for (const xs of [[-4.4, 4.4], [4.4], [-4.4, -4.4, 4.4, 4.4]]) for (const floor of [0, 2]) {
      const f = film(xs.map(x => runner({ x, floor, y: floor })));
      f.go(4, fast);
      for (const x of [-4.4, 4.4]) for (const y of [floor, floor + 2.6]) {
        const p = f.at(x, y, 0);
        expect(Math.abs(p.x), `${x} ${xs}`).toBeLessThan(0.95);
        expect(Math.abs(p.y)).toBeLessThan(0.98);
      }
      expect(f.at(0, 0, -60).y).toBeLessThan(0.6);
    }
  });
  it('holds every runner in the picture from the first moment, and looks along the road all the time', () => {
    for (const xs of [[0], [-2.2, 2.2], [-4.4, 4.4], [-2.2, 0, 2.2], [-4.4, -2.2, 2.2, 4.4], [2.2, 4.4]]) {
      const f = film(xs.map(x => runner({ x })), 'ready'), ahead = new THREE.Vector3();
      for (let t = 0; t < 15; t += 0.25) {
        f.go(t ? 0.25 : 1 / 60, 0);
        for (const x of xs) for (const [dx, y] of [[-0.9, 0], [0.9, 0], [-0.9, 2.6], [0.9, 2.6]]) {
          const p = f.at(x + dx, y, 0);
          expect(Math.abs(p.x), `${x} of ${xs}, ${t} s`).toBeLessThan(0.98);
          expect(p.y).toBeLessThan(0.72);            // under the standings
          expect(p.y).toBeGreaterThan(-0.9);
        }
        expect(f.camera.position.y).toBeLessThan(3); // eye to eye, not from above
        expect(f.camera.getWorldDirection(ahead).z).toBeLessThan(-0.95);
      }
    }
  });
  it('is behind the runners and still well before "Go!"', () => {
    const f = film([runner({ x: -4.4 }), runner({ x: 4.4 })], 'ready');
    f.go(1.2, 0);
    f.sim.race.phase = 'count';
    let z = 0, y = 0;
    for (let t = 3; t > 0.5; t -= 1 / 60) {
      f.sim.race.count = t;
      f.go(1 / 60, 0);
      expect(Math.abs(f.camera.position.x)).toBeLessThan(1);          // straight up, not round them
      if (t > 1.8) { z = f.camera.position.z; y = f.camera.position.y; }
    }
    expect(z).toBeGreaterThan(8);
    expect(y).toBeGreaterThan(4.5);
    f.go(0.2, 0);
    expect(Math.abs(f.camera.position.z - z)).toBeLessThan(0.4);
    expect(Math.abs(f.camera.position.y - y)).toBeLessThan(0.4);
  });
});
