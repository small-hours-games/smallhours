import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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

describe('Runner: the picture', () => {
  it('has as many of each thing ready as a race puts on the road at once', () => {
    const { R, scene, things } = picture();
    const before = inventory(scene).objects.size, taken = [];
    for (const type in R.MOST) {
      expect(things.POOL[type], type).toBeGreaterThanOrEqual(R.MOST[type]);
      for (let i = 0; i < R.MOST[type]; i++) { const m = things.take(item(R, type, i)); expect(m.visible, type).toBe(true); taken.push(m); }
    }
    expect(new Set(taken).size).toBe(taken.length);
    expect(inventory(scene).objects.size).toBe(before);
  });

  it('puts each thing where the race says, and takes it back', () => {
    const { R, things } = picture();
    for (const type in R.MOST) {
      const it0 = item(R, type, 3);
      it0.mesh = things.take(it0);
      things.place(it0, -20, 1, 1 / 60);
      expect(it0.mesh.position.x, type).toBeCloseTo(R.LANE_W);
      expect(it0.mesh.position.z, type).toBeCloseTo(-20);
      it0.x = 0.5;                                // a slider, or a gem on its way to a magnet
      things.place(it0, -10, 1, 1 / 60);
      expect(it0.mesh.position.x, type).toBeCloseTo(0.5);
      it0.active = false;
      things.place(it0, -9, 1, 1 / 60);
      expect(it0.mesh.visible, type).toBe(false);
      things.give(type, it0.mesh);
      expect(it0.mesh.visible, type).toBe(false);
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
  }, LONG);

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
  }, LONG);

  it('shows everything hidden for the warm-up frame, and hides it again', () => {
    const { R, scene, world, things } = picture();
    const seen = () => { let n = 0; scene.traverseVisible(o => { if (o.isMesh) n += 1; }); return n; };
    world.warm(false);
    const before = seen(), sample = Object.keys(R.MOST).map(type => { const m = things.take(item(R, type)); things.give(type, m); return m; });
    world.warm(true);
    for (const m of sample) expect(m.visible).toBe(true);
    expect(seen()).toBeGreaterThan(before);
    world.warm(false);
    for (const m of sample) expect(m.visible).toBe(false);
    expect(seen()).toBe(before);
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
