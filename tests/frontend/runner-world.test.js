import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
import * as THREE from '../../public/vendor/three/three.module.min.js';

// The whole picture of Midnight Runner without a screen: every file the TV loads, a real race, and what it asks of the picture.
// The folder is listed, not named file by file: a new file in tv-lib is in these tests by itself.
const CLIENT = 'games/arcade-runner/client';
const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const folder = dir => readdirSync(new URL(`../../${CLIENT}/${dir}/`, import.meta.url)).filter(f => f.endsWith('.js')).sort().map(f => `${CLIENT}/${dir}/${f}`);
const SHARED = ['avatars', 'avatar-3d', 'stage-3d', 'toon-3d', 'character-skin', 'character-moves', 'character-3d'].map(n => `public/js/${n}.js`);
const LONG = 60000;

/** A drawing context that takes every call, and answers those that must give something back. */
function pen(canvas) {
  const gives = {
    canvas,
    measureText: text => ({ width: String(text).length * 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  for (const name of ['createLinearGradient', 'createRadialGradient', 'createConicGradient']) gives[name] = () => ({ addColorStop() {} });
  return new Proxy(gives, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}

function picture({ length = 2400, tv = true } = {}) {
  const canvas = () => { const c = { width: 0, height: 0, style: {}, toDataURL: () => 'data:,' }; const ctx = pen(c); c.getContext = () => ctx; return c; };
  const context = {
    SH: {}, location: { search: tv ? '?tv=1' : '' }, navigator: { userAgent: '' }, URLSearchParams, devicePixelRatio: 1, console, performance,
    document: { createElement: canvas, fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]) } },
    Image: class { set src(v) { setTimeout(() => this.onload?.(), 0); } },
    Path2D: class { constructor() { return new Proxy(this, { get: () => () => {} }); } },
    setTimeout, clearTimeout,
  };
  context.window = context;
  runInNewContext([...SHARED, `${CLIENT}/lib/race.js`, ...folder('tv-lib')].map(read).join('\n;'), context);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 400);
  scene.add(camera);
  const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, domElement: { width: 1920, height: 1080 } };
  const R = context.SH_RUNNER_RACE;
  const world = context.SH_RUNNER_WORLD.createRunnerWorld(THREE, { scene, renderer, camera, laneW: R.LANE_W, length });
  return { context, R, scene, camera, world, things: world.things, view: context.SH_RUNNER_VIEW.create(THREE, camera) };
}

const seeded = n => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };

/** A race with the picture attached, as tv.js does it, without the figures. */
function racing(p, ids, seed = 5, length = 2400) {
  const { R, world, things } = p;
  const race = R.createRace(ids, {
    rand: seeded(seed), length,
    on(what, r, it) {
      if (what === 'spawn') { it.mesh = things.take(it); things.place(it, R.zOf(race, it), 0, 0); return; }
      if (what === 'gone') { if (it.mesh) { things.give(it.type, it.mesh); it.mesh = null; } return; }
      world.on(what, r, it);
      p.view.on(what, r, it);
    },
  });
  for (const r of race.list) { r.sideX = r.backZ = 0; r.stack = 0; r.fall = 0; r.rig = { color: '#38bdf8' }; }
  const sim = { race, list: race.list, runners: race.runners, people: race.list.filter(r => !r.isBot), clock: 0, dz: 0, podium: false, won: null, ticking: true };
  const step = dt => {
    const me = sim.people[0], next = race.path.find(q => q.at > race.distance - 1.2);
    if (me && race.phase === 'run' && next && next.lane !== me.lane) R.command(race, me.id, next.lane < me.lane ? 'left' : 'right');
    if (me && Math.floor(race.time / 2.3) !== Math.floor((race.time - dt) / 2.3)) R.command(race, me.id, race.rows % 2 ? 'jump' : 'slide');
    sim.clock += dt;
    R.tick(race, dt);
    for (const it of race.items) if (it.mesh) things.place(it, R.zOf(race, it), sim.clock, dt);
    sim.dz = race.dz;
    world.update(dt, race.dz, sim);
    p.view.update(dt, sim, 0.5);
  };
  return { race, sim, step };
}

const item = (R, type, i = 0) => ({
  id: i + 1, type, lane: (i % 5) - 2, at: 30, y: type === 'gem' || type === 'power' || type === 'letter' ? 1.25 : 0, active: true,
  len: { truck: R.TRUCK, ramp: R.RAMP, tram: R.TRAM }[type] || 0, idx: i % 5, power: ['shield', 'jet', 'magnet'][i % 3],
});
/** Everything on the graphics chip that belongs to this scene. */
function inventory(scene) {
  const materials = new Set(), geometries = new Set(), objects = new Set();
  scene.traverse(o => { objects.add(o); if (o.geometry) geometries.add(o.geometry); if (o.material) for (const m of [].concat(o.material)) materials.add(m); });
  return { materials, geometries, objects };
}

/** The layers that draw the things on the road: one mesh for every look, halos and shadows. Each copy is a row of numbers (iPos, iRot, iFx). */
const layers = scene => { const out = []; scene.traverse(o => { if (o.geometry?.attributes.iPos && o.geometry.attributes.iRot) out.push(o); }); return out; };
/** Every copy that is really drawn now. body: the thing itself, not its shadow, halo or marks on the road. */
function drawn(scene) {
  const out = [];
  for (const mesh of layers(scene)) {
    const { iPos, iRot, iFx } = mesh.geometry.attributes, n = mesh.geometry.instanceCount;
    expect(n).toBeLessThanOrEqual(iPos.count);
    if (mesh.visible) for (let i = 0; i < n; i++) out.push({ mesh, body: !!iFx && mesh.renderOrder === 0, x: iPos.getX(i), z: iPos.getZ(i), size: iFx ? iRot.getW(i) * iFx.getX(i) : 1 });
  }
  return out;
}
const bodies = scene => drawn(scene).filter(c => c.body);
const STILL = { dz: 0 };

// Every test builds the whole city, which takes some seconds on a busy computer.
describe('Runner: the picture', { timeout: LONG }, () => {
  it('has as many of each thing ready as a race puts on the road at once', () => {
    const { R, scene, things } = picture();
    const before = inventory(scene).objects.size, taken = [], wanted = [];
    for (const type in R.MOST) {
      expect(things.POOL[type], type).toBeGreaterThanOrEqual(R.MOST[type]);
      for (let i = 0; i < R.MOST[type]; i++) {
        const it0 = { ...item(R, type, i), id: 1 };       // one id, so one look: the most that one layer has to hold
        it0.mesh = things.take(it0);
        expect(it0.mesh.on, type).toBe(true);
        taken.push(it0.mesh);
        wanted.push(-1 - taken.length * 0.5);
        things.place(it0, wanted.at(-1), 1, 1 / 60);
        if (type === 'barrier' && i < 6) things.on('smash', { x: 0 }, it0);      // and as many tumble away meanwhile
      }
    }
    expect(new Set(taken).size).toBe(taken.length);
    things.update(0, STILL);
    const at = bodies(scene).map(c => c.z);
    expect(at.length).toBe(taken.length + 6);
    for (const z of wanted) expect(at.some(q => Math.abs(q - z) < 0.001), `the thing at ${z}`).toBe(true);
    expect(inventory(scene).objects.size).toBe(before);
  });

  it('puts each thing where the race says, and takes it back', () => {
    const { R, scene, things } = picture();
    things.update(0, STILL);
    expect(drawn(scene)).toEqual([]);
    for (const type in R.MOST) {
      const it0 = item(R, type, 3);
      const only = (z, x) => {                    // what the graphics chip is told: this one thing, there, in its full size
        things.place(it0, z, 1, 1 / 60);
        things.update(1 / 60, STILL);
        const all = bodies(scene);
        expect(all.length, type).toBe(1);
        expect(all[0].x, type).toBeCloseTo(x);
        expect(all[0].z, type).toBeCloseTo(z);
        expect(all[0].size, type).toBeGreaterThan(0.8);
      };
      it0.mesh = things.take(it0);
      only(-20, R.LANE_W);
      it0.x = 0.5;                                // a slider, or a gem on its way to a magnet
      only(-10, 0.5);
      it0.active = false;
      things.place(it0, -9, 1, 1 / 60);
      things.update(1 / 60, STILL);
      expect(it0.mesh.on, type).toBe(false);
      expect(drawn(scene), type).toEqual([]);     // its shadow, halo and marks on the road are gone too
      it0.active = true;
      only(-8, 0.5);
      things.give(type, it0.mesh);
      things.update(1 / 60, STILL);
      expect(it0.mesh.on, type).toBe(false);
      expect(drawn(scene), type).toEqual([]);
      expect(layers(scene).some(m => m.visible), type).toBe(false);
    }
  });

  it('keeps the others in place when one of them is taken back', () => {
    const { R, scene, things } = picture();
    const items = Object.keys(R.MOST).flatMap((type, i) => (R.MOST[type] > 1 ? [item(R, type, i), item(R, type, i + 20)] : [item(R, type, i)]));
    items.forEach((it0, i) => { it0.mesh = things.take(it0); it0.z = -2 - i; things.place(it0, it0.z, 1, 1 / 60); });
    while (items.length) {
      const [gone] = items.splice((items.length * 7) % 5 % items.length, 1);
      things.give(gone.type, gone.mesh);
      things.update(0, STILL);
      expect(bodies(scene).map(c => c.z).sort((a, b) => a - b)).toEqual(items.map(q => q.z).sort((a, b) => a - b));
    }
  });

  it('shows what was run into tumbling away, and then nothing of it', () => {
    const { R, scene, things } = picture();
    for (const what of ['stumble', 'hit', 'shieldBreak', 'smash']) {
      const it0 = item(R, 'barrier');
      it0.mesh = things.take(it0);
      things.place(it0, -1, 1, 1 / 60);
      things.on(what, { x: 0 }, it0);
      things.give(it0.type, it0.mesh);
      things.update(1 / 60, STILL);
      expect(bodies(scene).length, what).toBe(1);
      for (let i = 0; i < 90; i++) things.update(1 / 60, STILL);
      expect(drawn(scene), what).toEqual([]);
    }
  });

  it('makes nothing new for the graphics chip during a whole race', () => {
    for (const ids of [['p1'], ['p1', 'bot_1', 'bot_2', 'bot_3']]) {
      const p = picture({ length: 1500 });
      const { race, sim, step } = racing(p, ids, 11, 1500);
      p.world.hud.setPlayers(ids.map(id => ({ id, name: id, face: null, color: '#38bdf8', out: false })));
      for (const id of ids) p.world.hud.addName(id, id);
      p.world.warm(true);
      p.world.warm(false);
      const before = inventory(p.scene);
      for (const id of ids) p.R.command(race, id, 'jump');
      for (let i = 0; i < 60 * 90 && race.phase !== 'over'; i++) step(1 / 30);
      expect(race.phase).toBe('over');
      const after = inventory(p.scene);
      for (const kind of ['materials', 'geometries', 'objects']) {
        const fresh = [...after[kind]].filter(x => !before[kind].has(x));
        expect(fresh.map(x => x.name || x.type), `${kind}, ${ids.length} in the race`).toEqual([]);
      }
      expect(sim.clock).toBeGreaterThan(45);
      p.world.dispose();
    }
  });

  it('stays within what a TV can draw, all the way', () => {
    const p = picture();
    const { race, step } = racing(p, ['p1', 'bot_1', 'bot_2', 'bot_3'], 3);
    race.phase = 'run';
    const all = [];
    let triangles = 0;
    for (let i = 0; race.phase === 'run' && i < 60 * 100; i++) {
      step(1 / 30);
      if (i % 15) continue;
      let c = 0, t = 0;
      p.scene.traverseVisible(o => {
        if (!(o.isMesh || o.isPoints || o.isSprite || o.isLine)) return;
        const g = o.geometry, n = Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position.count);
        if (!n || (o.isInstancedMesh && !o.count)) return;
        c += 1;
        t += n / 3 * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry && Number.isFinite(g.instanceCount) ? g.instanceCount : 1);
      });
      all.push(c);
      triangles = Math.max(triangles, t);
    }
    all.sort((a, b) => a - b);
    const usual = all[all.length >> 1], most = all.at(-1);
    if (process.env.SHOW) console.log(`draw calls: ${usual} as a rule, ${most} at most; ${Math.round(triangles)} triangles. Without the runners.`);
    // Four runners with rings and shadows come on top: about 130 and 110,000 for a whole frame (see 0-kit.js).
    expect(usual).toBeLessThanOrEqual(100);
    expect(most).toBeLessThanOrEqual(135);
    expect(triangles).toBeLessThan(105000);
  });

  it('shows everything hidden for the warm-up frame, and hides it again', () => {
    const { R, scene, world, things } = picture();
    const seen = () => { let n = 0; scene.traverseVisible(o => { if (o.isMesh) n += 1; }); return n; };
    world.warm(false);
    const before = seen(), all = layers(scene);
    expect(all.length).toBeGreaterThanOrEqual(Object.keys(R.MOST).length);
    const hidden = () => { for (const m of all) { expect(m.visible).toBe(false); expect(m.geometry.instanceCount).toBe(0); } };
    hidden();
    world.warm(true);
    // A layer without a single copy is not drawn, and its shader would be made during the race
    for (const m of all) { expect(m.visible).toBe(true); expect(m.geometry.instanceCount).toBeGreaterThan(0); }
    expect(seen()).toBeGreaterThan(before);
    world.warm(false);
    hidden();
    expect(seen()).toBe(before);
    // What stands on the road already is still there after it
    const it0 = item(R, 'barrier');
    it0.mesh = things.take(it0);
    things.place(it0, -20, 1, 1 / 60);
    world.warm(true);
    world.warm(false);
    expect(bodies(scene).map(c => c.z)).toEqual([-20]);
  });

  it('builds every part of the city, and only what is near is drawn', () => {
    const { context, scene, world } = picture();
    expect(world.kit.districts.map(d => d.id)).toEqual(['market', 'harbour', 'skyway', 'sunrise']);
    for (const d of world.kit.districts) expect(typeof context.SH_RUNNER_DISTRICTS[d.id].build, d.id).toBe('function');
    const visible = at => { world.kit.update(0, at); const out = new Set(); scene.traverseVisible(o => { if (o.isMesh) out.add(o); }); return out; };
    const market = visible(100), sunrise = visible(2200);
    expect([...market].some(m => !sunrise.has(m))).toBe(true);
    expect([...sunrise].some(m => !market.has(m))).toBe(true);
  });

  it('takes every event of the race, for a person and for an AI runner', () => {
    const p = picture(), { race, sim } = racing(p, ['p1', 'bot_1']);
    const thing = type => item(p.R, type);
    for (const r of race.list) {
      for (const what of ['ready', 'jump', 'land', 'lane', 'slide', 'blocked', 'up', 'jetEnd', 'powerEnd', 'retire']) p.world.on(what, r);
      p.world.on('bump', r, race.list[r.isBot ? 0 : 1]);
      for (const [what, type] of [['bounce', 'trampoline'], ['stumble', 'barrier'], ['hit', 'tram'], ['down', 'wall'], ['gem', 'gem'], ['letter', 'letter'], ['word', 'letter'], ['shieldBreak', 'wall'], ['smash', 'beam'], ['near', 'beam']]) p.world.on(what, r, thing(type));
      for (const power of ['shield', 'jet', 'magnet']) p.world.on('power', r, { ...thing('power'), power });
      p.world.update(1 / 60, 0.5, sim);
    }
    p.world.on('count', null, 3);
    p.world.on('milestone', null, 50);
    for (const what of ['go', 'sprint', 'finish', 'over']) p.world.on(what);
    p.world.fx.celebrate();
    for (let i = 0; i < 60; i++) p.world.update(1 / 60, 0.5, sim);
  });

  it('writes calls, scores, places and the results board without a real screen', () => {
    const p = picture(), { hud } = p.world, { sim } = racing(p, ['a', 'bot_1']);
    const players = [{ id: 'a', name: 'Åsa 🦊', face: null, color: '#ffffff', out: false }, { id: 'bot_1', name: 'Nova-7', face: null, color: '#00ffff', out: false }];
    hud.setPlayers(players);
    hud.addName('a', 'Åsa 🦊');
    hud.setScore(0, 1200); hud.setScore(0, 1200); hud.setPlace(0, 1); hud.setPlace(1, 2);
    hud.setNote('Starts in 3 s'); hud.setSpeed(120, 800); hud.setSpeed(120, 800); hud.setProgress(0.5);
    hud.call('is down', '#fb7185', 0, false, 'a');
    hud.call('Go!', '#4ade80', 0.8, true);
    hud.champion('a', 0, 3, 0);
    const badge = hud.createBadge();
    for (const [lives, gems, letters, combo] of [[3, 0, 0, 0], [2, 5, 4, 7], [0, 999, 31, 20]]) badge.set(lives, gems, letters, combo);
    expect(badge.group.isObject3D).toBe(true);
    players[1].out = true;
    hud.setPlayers(players);
    hud.showBoard([
      { id: 'a', name: 'Åsa', color: '#ffffff', score: 15200, gems: 61, words: 1, kos: 0, best: 14, bot: false, win: true, out: false },
      { id: 'bot_1', name: 'Nova-7', color: '#00ffff', score: 9000, gems: 40, words: 0, kos: 2, best: 6, bot: true, win: false, out: true },
    ], 'You ran 2400 m');
    sim.podium = true;
    for (let i = 0; i < 90; i++) { p.world.update(1 / 60, 0.5, sim); p.view.update(1 / 60, sim, 0); }
    p.world.dispose();
  });
});
