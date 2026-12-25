import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';

// The coast map's line and its ground, without a browser: a lib file must load without THREE.
const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of [...readdirSync(lib).filter(n => /^[1-4]-/.test(n)).sort(), '5-map-coast.js']) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const map = window.SH_RACE_TRACK.MAPS.coast, track = window.SH_RACE_TRACK.createTrack(map), S = track.samples, n = track.count;
const scene = window.SH_RACE_SCENES.coast, land = scene.createLand(track);

describe('Sunny Coast: the road', () => {
  it('is a lap of 2,000-2,400 m with bends the walls fit in and gentle slopes', () => {
    expect(map.name).toBe('Sunny Coast');
    expect(track.length).toBeGreaterThan(2000);
    expect(track.length).toBeLessThan(2400);
    for (const p of S) {
      expect(1 / Math.max(1e-6, Math.abs(p.bend))).toBeGreaterThan(p.half + track.kerb + track.grass + 5);
      expect(Math.abs(p.slope)).toBeLessThan(0.105);
    }
  });

  it('never comes near itself', () => {
    let near = Infinity;
    for (let i = 0; i < n; i += 5) for (let k = i + 100; k < Math.min(n, i + n - 100); k += 5) near = Math.min(near, Math.hypot(S[i].x - S[k].x, S[i].z - S[k].z));
    expect(near).toBeGreaterThan(80);
  });

  it('is driven cleanly by the computer, and the bridge throws a fast car a little', { timeout: 30000 }, () => {
    const race = window.SH_RACE.createRace(track, [{ id: 'a', bot: true, skill: 0.95 }], { laps: 2, seed: 2 }), car = race.cars[0], seen = [];
    let air = 0;
    for (let i = 0; i < 60 * 160 && !car.finished; i++) {
      seen.push(...race.advance(1 / 60));
      const at = car.at / n;
      if (car.air && at > 0.55 && at < 0.61) air += 1 / 60;
    }
    expect(car.finished).toBeGreaterThan(90);
    expect(seen.filter(e => e.type === 'wall' || e.type === 'putBack')).toEqual([]);
    expect(air).toBeGreaterThan(0.1);
    expect(air).toBeLessThan(2);
  });

  it('has its UFO beams on the tarmac', () => {
    for (const h of map.hazards) {
      expect(h.type).toBe('beam');
      expect(Math.abs(h.off)).toBeLessThan(map.width / 2);
      expect(h.lasts).toBeLessThan(h.every);
    }
  });
});

describe('Sunny Coast: the ground', () => {
  it('has sea outside the island and dry land inside', () => {
    expect(land.shore(-120, 100)).toBeGreaterThan(20);
    expect(land.shore(235, 170)).toBeLessThan(0);
    expect(land.height(235, 170)).toBeGreaterThan(25);
  });

  it('never rises through the road or the railway beside it', () => {
    for (let i = 0; i < n; i += 6) for (const off of [-10, 0, 10, 18, 22, 24]) {
      const p = S[i], x = p.x + p.tz * off, z = p.z - p.tx * off;
      expect(land.inland(x, z)).toBeLessThan(track.place(p.s, Math.min(off, p.half)).y + 0.1);
    }
  });

  it('puts things on the ground, above the water', () => {
    for (let at = 0; at < 1; at += 0.013) {
      const q = land.spot(at, -1, 3);
      if (!scene.shoreAt(at).bridge) expect(q.y).toBeGreaterThan(0.5);
      expect(Number.isFinite(land.spot(at, 1, 20).y)).toBe(true);
    }
  });
});

describe('Sunny Coast: what is drawn', () => {
  it('draws one unbroken part of a stretch, and never leaves a half of it out', () => {
    // Layers: 0 and 1 are the plain halves, 2 is always seen, 3 and 4 are the full halves.
    for (const first of [false, true]) for (const second of [false, true]) {
      const [from, to] = scene.range(first, second), has = k => k >= from && k < to;
      expect(has(2)).toBe(true);
      expect(has(1) !== has(4), 'the second half, once').toBe(true);
      expect(has(0) && has(3), 'the first half twice').toBe(false);
      expect(has(0) || has(3)).toBe(true);
      if (first) expect(has(3)).toBe(true);
      if (second) expect(has(4)).toBe(true);
    }
  });

  it('tells the effects its colours', () => {
    expect(scene.fx.spray).toBe('none');
    for (const k of ['dust', 'smoke']) expect(Number.isInteger(scene.fx[k])).toBe(true);
  });
});
