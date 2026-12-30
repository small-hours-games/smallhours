import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
const lib = new URL('./client/lib/', import.meta.url);
for (const f of ['1-car.js', '2-track.js', '3-race.js', '5-map-snow.js']) new Function('window', readFileSync(new URL(f, lib), 'utf8'))(window);
const map = window.SH_RACE_TRACK.MAPS.snow, track = window.SH_RACE_TRACK.createTrack(map), S = track.samples;
const { clamp } = window.SH_RACE_CAR;

describe('Snowy Peak', () => {
  it('is a lap up a mountain and down again, with room in every bend', () => {
    expect(track.length).toBeGreaterThan(1900);
    expect(track.length).toBeLessThan(2300);
    expect(Math.max(...S.map(p => p.y)) - Math.min(...S.map(p => p.y))).toBeGreaterThan(30);
    S.forEach((p, i) => {
      expect(1 / Math.max(1e-6, Math.abs(p.bend))).toBeGreaterThan(p.half + 5);
      expect(Math.abs(p.slope)).toBeLessThan(0.115);
      expect(Math.abs(S[track.wrap(i + 1)].slope - p.slope)).toBeLessThan(0.03);
    });
  });

  it('never comes near another part of itself', () => {
    const room = 2 * (S[0].half + track.kerb + track.grass) + 20;
    for (let i = 0; i < track.count; i += 4) for (let k = i + 4; k < track.count; k += 4) {
      if (Math.min(k - i, track.count - k + i) * track.gap > 140) expect(Math.hypot(S[i].x - S[k].x, S[i].z - S[k].z)).toBeGreaterThan(room);
    }
  });

  it('has ice only outside hard corners, and always a dry line past it', () => {
    expect(map.patches.length).toBeGreaterThan(3);
    for (const q of map.patches) {
      expect(q.surface).toBe('ice');
      const dry = Math.max(1 - q.left, q.right + 1) / 2 * map.width;
      expect(dry).toBeGreaterThan(6);
      for (const p of S) if (p.s / track.length >= q.from && p.s / track.length <= q.to) expect(1 / Math.max(1e-6, Math.abs(p.bend)), `ice at ${q.from}`).toBeGreaterThan(75);
    }
  });

  it('six computer cars finish on the road, and fly over the crest', { timeout: 30000 }, () => {
    const race = window.SH_RACE.createRace(track, Array.from({ length: 6 }, (_, i) => ({ id: 'b' + i, bot: true, skill: 0.95 - i * 0.025 })), { laps: 2 });
    const seen = [];
    let off = 0, n = 0, flown = 0;
    for (let i = 0; i < 160 * 60; i++) {
      seen.push(...race.advance(1 / 60));
      for (const c of race.cars) { n++; if (c.wheels.filter(w => w.surface === 'grass').length > 1) off++; flown = Math.max(flown, c.airTime); }
    }
    expect(race.cars.every(c => c.finished > 0)).toBe(true);
    expect(seen.filter(e => e.type === 'putBack')).toEqual([]);
    expect(off / n).toBeLessThan(0.02);
    expect(flown).toBeGreaterThan(0.4);
    expect(flown).toBeLessThan(1.6);
  });

  it('a person can hold a drift through both hairpins', { timeout: 30000 }, () => {
    for (const from of [0.545, 0.655]) {
      const race = window.SH_RACE.createRace(track, [{ id: 'me' }], { countdown: 0 }), c = race.cars[0], p = track.place(from * track.length, 0);
      Object.assign(c, { x: p.x, y: p.y, z: p.z, h: p.h, u: 24, at: p.i });
      let kick = 0, wall = 0, drifted = 0;
      for (let i = 0; i < 60 * 6; i++) {
        // Brake with the wheel turned to let the tail go, then steer at the road ahead on the throttle.
        const bend = S[track.wrap(c.at + 7)].bend, aim = S[track.wrap(c.at + 12)];
        if (!kick && Math.abs(bend) > 0.026) kick = i;
        const flick = kick && i - kick < 24;
        let turn = Math.atan2(aim.x - c.x, aim.z - c.z) - c.h - c.drift.angle;
        turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        // In the bend a drift is held by keeping the wheel turned in.
        const into = Math.abs(S[c.at].bend) > 0.012 ? -Math.sign(S[c.at].bend) * 0.45 : 0;
        race.drive('me', flick ? -Math.sign(bend) : clamp(into - turn * 1.6, -1, 1), flick ? 0 : c.u > 21 ? 0.3 : 0.9, flick ? 0.7 : 0);
        wall += race.advance(1 / 60).filter(e => e.type === 'wall').length;
        if (c.drift.on) drifted++;
      }
      expect(drifted, `drift at ${from}`).toBeGreaterThan(80);
      expect(wall, `walls at ${from}`).toBeLessThan(2);
    }
  });
});

describe('Snowy Peak: what stands beside the road', () => {
  const { BOARDS, poles, fx, road, STANDS, SIGHTS, createLand } = window.SH_RACE_SCENES.snow, { lamps, strings } = poles(track.length);

  it('keeps every lamp and light pole out of the last metres before a sign', () => {
    const all = [...lamps, ...strings.flatMap(s => [[s, 1], [s, -1]])];
    expect(lamps.length).toBe(26);
    for (const [s, side] of all) for (const [at, sign] of BOARDS) {
      const before = at * track.length - s;
      if (side === sign) expect(before > 0 && before < 20, `a pole ${before} m before the sign at ${at}`).toBe(false);
    }
  });

  it('keeps the sights off the road, clear of each other and out of the way of the signs', () => {
    const land = createLand(track), L = track.length, W = land.wall, all = [];
    const put = (name, s, side, off, room) => { const p = track.place((s + L) % L, side * (W + off)); all.push({ name: `${name} at ${(s / L).toFixed(3)}`, s, side, off, x: p.x, z: p.z, room }); };
    for (const s of STANDS) put('stand', s, -1, 3.9, 3.4);
    for (const [s, side] of SIGHTS.stalls) put('stall', s, side, 6, 2.5);
    for (const [f, side] of SIGHTS.igloos) { put('igloo', f * L, side, 13, 4.7); for (let k = 0; k < 4; k++) put('penguin', f * L - 7 + k * 3.4, side, 4, 1); }
    for (const [f, side] of SIGHTS.groomers) put('groomer', f * L, side, 7.5, 4.4);
    for (const [f, side, off] of SIGHTS.huts) put('hut', f * L, side, off, 6);
    for (const [f, side, off] of SIGHTS.jumps) put('jump', f * L, side, off, 20);
    all.push({ name: 'palace', x: SIGHTS.palace[0], z: SIGHTS.palace[1], room: 17 });
    for (const a of all) {
      for (const p of S) if (Math.hypot(p.x - a.x, p.z - a.z) < W + a.room - 0.4) throw new Error(`${a.name} on the road`);
      for (const b of all) if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < a.room + b.room && !/^(stand|penguin)/.test(a.name + b.name)) throw new Error(`${a.name} in ${b.name}`);
      // A driver reads a sign from the last twenty metres before it
      for (const [f, side] of BOARDS) if (a.side === side && a.off < 9) { const before = f * L - a.s; expect(before > -5 && before < 20, `${a.name} in front of the sign at ${f}`).toBe(false); }
    }
  });

  it('has a snowy road and snow for the effects', () => {
    expect(road.snow).toBeGreaterThan(0.4);
    expect(fx.spray).toBe('snow');
  });
});

describe('Snowy Peak: what is drawn', () => {
  it('draws everything once, plain far away and in full close by, one half of a block at a time', async () => {
    const THREE = await import(new URL('../../public/vendor/three/three.module.min.js', import.meta.url));
    const b = window.SH_RACE_SCENES.snow.createBuilder(THREE);
    // Each thing is a triangle at its own height: 10 + n plain, 20 + n in full, 30 + n only close by, 1 always there.
    const flat = y => b.tri([0, y, 0], [1, y, 0], [0, y, 1], 0xffffff);
    b.frame(0, 0, 0); flat(1);
    [0, 5, 100, 104].forEach((x, n) => { b.frame(x, 0, 0); b.both(() => flat(b.far ? 10 + n : 20 + n)); });
    b.frame(103, 0, 0); b.near(() => flat(30));
    const g = b.geometry(true), { parts, boxes } = g.userData, at = g.attributes.position;
    const seen = k => { const [from, n] = parts[k], out = []; for (let i = from; i < from + n; i += 3) out.push(Math.round(at.getY(g.index.array[i]))); return out.sort((p, q) => p - q); };
    expect(seen('none')).toEqual([1, 10, 11, 12, 13]);
    expect(seen('both')).toEqual([1, 20, 21, 22, 23, 30]);
    expect(seen('A')).toEqual([1, 12, 13, 20, 21]);
    expect(seen('B')).toEqual([1, 10, 11, 22, 23, 30]);
    expect(boxes[0].max.x).toBeLessThan(10);
    expect(boxes[1].min.x).toBeGreaterThan(90);
  });

  it('works for a block with nothing, or only one thing, that is there twice', async () => {
    const THREE = await import(new URL('../../public/vendor/three/three.module.min.js', import.meta.url));
    for (const things of [0, 1]) {
      const b = window.SH_RACE_SCENES.snow.createBuilder(THREE), tri = () => b.tri([0, 0, 0], [1, 0, 0], [0, 0, 1], 0xffffff);
      b.frame(0, 0, 0); tri(); if (things) b.both(tri);
      const g = b.geometry(true), { parts, boxes } = g.userData, eye = new THREE.Vector3(), near = boxes.map(x => x.distanceToPoint(eye) < 12);
      const [from, n] = parts[near[0] && near[1] ? 'both' : near[0] ? 'A' : near[1] ? 'B' : 'none'];
      expect(n / 3).toBe(1 + things); expect(from + n).toBeLessThanOrEqual(g.index.count);
    }
  });
});
