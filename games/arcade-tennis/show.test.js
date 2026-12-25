import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from '../../public/vendor/three/three.module.min.js';

const DT = 1 / 60;
let film, rally, SHOW;

beforeAll(() => {
  const ink = new Proxy({}, { get: (_, k) => (k === 'measureText' ? t => ({ width: String(t).length * 20 }) : () => {}), set: () => true });
  globalThis.window = globalThis.window || {};
  globalThis.document = { createElement: () => ({ getContext: () => ink }) };
  for (const f of ['show-film', 'show-props', 'show']) new Function('window', readFileSync(new URL(`./client/tv-lib/${f}.js`, import.meta.url), 'utf8'))(globalThis.window);
  SHOW = window.SH_TENNIS_SHOW;
  film = () => window.SH_TENNIS_FILM.createFilm();

  /** A stroke from the near baseline that nobody gets, as pictures and events. to: .record() and .mark() */
  rally = (to, { dt = DT, why = 'winner', length = 1, hitAt = 0.61, game = false } = {}) => {
    const b = { x: 0.9, y: 1.4, z: 4, vx: 0, vy: 1, vz: 13, spin: 0 }, players = [{ x: 0, z: 12, pose: { q: [0, 0, 0, 1] }, mood: '', side: 'fh' }, { x: 1, z: -12, pose: null, mood: '', side: 'bh' }];
    let t = 0, hit = false, bounces = 0;
    to.rallyStarts();
    while (t < 3.4) {
      for (let left = dt; left > 1e-9; left -= 1 / 480) {
        const h = Math.min(left, 1 / 480);
        t += h;
        if (t < 3.2) { b.x += b.vx * h; b.y += b.vy * h - 4.905 * h * h; b.vy -= 9.81 * h; b.z += b.vz * h; }
        if (!hit && t >= hitAt) { hit = true; b.vx = -3; b.vy = 3; b.vz = -26; to.mark({ type: 'hit', by: 0, kind: 'topspin', wing: 'fh', power: 0.8 }); }
        if (hit && b.y < 0.07 && b.vy < 0) { b.vy *= -0.75; bounces += 1; to.mark({ type: 'bounce', x: b.x, z: b.z, in: true }); if (bounces === 2) { to.mark({ type: 'point', winner: 0, why }); to.rallyEnds(0, length, to.wantsReplay ? { why, game } : why); } }
      }
      to.record(dt, { ball: b, shown: true, players });
    }
  };
});

describe('tennis: the film of a point', () => {
  it.each([1 / 60, 1 / 30, 1 / 120])('shows the stroke and where it came down, in 3.4 s at most (%f s a picture)', dt => {
    const f = film();
    rally(f, { dt });
    const shots = f.plan();
    expect(shots.map(s => s.kind)).toEqual(['stroke', 'bounce']);
    expect(shots[0].long + shots[1].long).toBeLessThanOrEqual(3.45);
    expect(shots[1].from).toBeGreaterThanOrEqual(shots[0].to);
    expect(shots[0].slowAt).toBeGreaterThan(0.6);
    expect(shots[0].slowAt).toBeLessThan(0.66);
  });

  it('gives a stroke its whole backswing and meets the ball in the middle of it', () => {
    const f = film();
    rally(f);
    const [s] = f.plan(), at = s.slowAt - 0.02;
    f.seek(s.from);
    expect(f.read(at - 0.2).players[0].swing).toMatchObject({ wing: 'fh', kind: 'topspin' });
    expect(f.read(at).players[0].swing.t).toBeCloseTo(0.35, 1);
    expect(f.read(at).players[1].swing).toBe(null);
  });

  it('never lets the ball jump, and tells each event once', () => {
    const f = film();
    rally(f);
    const told = [];
    for (const s of f.plan()) {
      f.seek(s.from);
      let was = null;
      for (let t = s.from; t < s.to; t += 0.004) {
        const { ball, marks } = f.read(t);
        if (was) expect(Math.hypot(ball.x - was[0], ball.y - was[1], ball.z - was[2])).toBeLessThan(0.2);
        was = [ball.x, ball.y, ball.z];
        told.push(...marks);
      }
    }
    expect(told.length).toBeGreaterThan(1);
    expect(new Set(told).size).toBe(told.length);
    expect(told[0].type).toBe('hit');
  });

  it('only wants points worth it', () => {
    const f = film();
    for (const [why, length, yes] of [['winner', 2, true], ['ace', 1, true], ['net', 8, true], ['out', 7, false], ['double', 0, false]]) { rally(f, { why, length }); expect(f.worth()).toBe(yes); }
  });
});

describe('tennis: the show', () => {
  const setup = (n = 2) => {
    const cameras = Array.from({ length: n }, (_, i) => { const c = new THREE.PerspectiveCamera(50, 1.78 / n, 0.1, 160), g = new THREE.Group(); g.rotation.y = i * Math.PI; g.add(c); c.position.set(0, 3.2, 17.5); return c; });
    return { cameras, show: SHOW.createShow(THREE, { scene: new THREE.Scene(), views: n, names: ['A', 'B'] }) };
  };
  const state = c => [c.fov, c.aspect, !!(c.view && c.view.enabled), ...c.projectionMatrix.elements];
  const run = (show, cameras) => { let k = 0; while (show.replay(DT, () => {}, cameras) && k++ < 600); return k * DT; };

  it('replays at most every fourth point, about 4 s, and gives the cameras back as they were', () => {
    const { show, cameras } = setup(), before = cameras.map(state), seen = [];
    for (let i = 0; i < 9; i++) {
      rally(show);
      seen.push(show.wantsReplay());
      if (show.wantsReplay()) { const s = run(show, cameras); expect(s).toBeGreaterThan(2); expect(s).toBeLessThan(4.1); expect(show.jumped()).toBe(true); expect(show.jumped()).toBe(false); }
    }
    expect(seen).toEqual([true, false, false, false, true, false, false, false, true]);
    expect(cameras.map(state)).toEqual(before);
  });

  it('is never in the way of a serve, and can be skipped', () => {
    for (const end of [s => s.skip(), s => s.mark({ type: 'toss', by: 0 }), s => s.mark({ type: 'hit', by: 1, serve: true })]) {
      const { show, cameras } = setup(), before = cameras.map(state);
      rally(show);
      for (let i = 0; i < 60; i++) expect(show.replay(DT, () => {}, cameras)).toBe(true);
      expect(show.wide()).toBe(true);
      end(show);
      expect(show.wide()).toBe(false);
      expect(show.replay(DT, () => {}, cameras)).toBe(false);
      expect(cameras.map(state)).toEqual(before);
    }
  });

  it('gives a new window size back after a replay', () => {
    const { show, cameras } = setup();
    rally(show);
    for (let i = 0; i < 60; i++) show.replay(DT, () => {}, cameras);
    for (const c of cameras) { c.aspect = 0.7; c.updateProjectionMatrix(); }
    show.replay(DT, () => {}, cameras);
    expect(cameras[0].aspect).toBeCloseTo(1.4);
    show.skip();
    expect(cameras[1].aspect).toBeCloseTo(0.7);
  });

  it('pauses 2 s after a game instead of a replay', () => {
    const { show, cameras } = setup(1);
    rally(show, { game: true });
    expect([show.wantsReplay(), show.wantsPause()]).toEqual([false, true]);
    let k = 0;
    while (show.pause(DT, { title: 'Game, A', games: [1, 0], winner: 0 }, cameras) && k < 600) k++;
    expect(k * DT).toBeGreaterThan(1.8);
    expect(k * DT).toBeLessThan(2.1);
    expect(show.wantsPause()).toBe(false);
  });
});
