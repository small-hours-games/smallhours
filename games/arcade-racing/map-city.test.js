import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
for (const file of ['1-car', '2-track', '3-race', '5-map-city']) new Function('window', readFileSync(new URL(`./client/lib/${file}.js`, import.meta.url), 'utf8'))(window);
const { createTrack, MAPS } = window.SH_RACE_TRACK, { plan, METRO, METRO_Y, ROOFED, LIGHT, BOARDS, SHOWS, showAt, behind, sheet } = window.SH_RACE_CITY;
const track = createTrack(MAPS.city), S = track.samples, WALL = S[0].half + track.kerb + track.grass;
const metro = createTrack({ points: METRO, width: 5 });

describe('Midnight City', () => {
  it('is a wide street race of about two kilometres that is never steep', () => {
    expect(track.length).toBeGreaterThan(1800);
    expect(track.length).toBeLessThan(2200);
    S.forEach(p => { expect(p.half).toBeCloseTo(7.5, 1); expect(Math.abs(p.slope)).toBeLessThan(0.1); });
  });
  it('has corners no tighter than the inner wall allows, both ways, and a long fast stretch', () => {
    const sharp = Math.max(...S.map(p => Math.abs(p.bend)));
    expect(1 / sharp).toBeGreaterThan(WALL + 5);
    expect(S.some(p => p.bend > 1 / 40)).toBe(true);
    expect(S.some(p => p.bend < -1 / 40)).toBe(true);
    let run = 0, best = 0;
    for (const p of S) { run = Math.abs(p.bend) < 1 / 200 ? run + track.gap : 0; best = Math.max(best, run); }
    expect(best).toBeGreaterThan(300);
  });
  it('goes up past the roofs and down under the street, and starts on the flat', () => {
    expect(Math.max(...S.map(p => p.y))).toBeGreaterThan(6);
    expect(S.filter(p => p.y < ROOFED).length * track.gap).toBeGreaterThan(100);
    for (let s = -60; s < 60; s += 3) expect(Math.abs(track.place(s, 0).y)).toBeLessThan(0.01);
  });
  it('never comes near itself', () => {
    for (let i = 0; i < S.length; i += 3) for (let k = i + 3; k < S.length; k += 3) {
      const apart = Math.min(S[k].s - S[i].s, track.length - S[k].s + S[i].s);
      if (apart > 120 && Math.hypot(S[i].x - S[k].x, S[i].z - S[k].z) < WALL * 2 + 30) throw new Error(`too close at ${S[i].s} and ${S[k].s}`);
    }
  });
  it('puts no house on the road or in the way of the metro', () => {
    const houses = plan(track, metro.samples);
    expect(houses.length).toBeGreaterThan(80);
    for (const o of houses) for (let i = -1; i <= 1; i += 0.25) for (let j = -1; j <= 1; j += 0.25) {
      const s = Math.sin(o.yaw), k = Math.cos(o.yaw), x = o.x + k * i * o.w / 2 + s * j * o.d / 2, z = o.z - s * i * o.w / 2 + k * j * o.d / 2;
      for (const p of S) if (p.y >= ROOFED && Math.hypot(p.x - x, p.z - z) < WALL + 0.5) throw new Error(`house ${o.n} on the road`);
      for (const p of metro.samples) if (Math.hypot(p.x - x, p.z - z) < 2.6) throw new Error(`house ${o.n} on the metro`);
    }
  });
  it('keeps room for the grandstands, cinemas and diners: off the road and the metro, and no house in them', () => {
    const houses = plan(track, metro.samples, SHOWS);
    expect(houses.length).toBeGreaterThan(80);
    for (const o of SHOWS) {
      const [m, , name, w, d] = o, q = showAt(track, o), s = Math.sin(q.yaw), k = Math.cos(q.yaw);
      expect(Math.abs(q.p.y), `${name} at ${m} m stands on flat ground`).toBeLessThan(0.3);
      for (let i = -1; i <= 1; i += 0.25) for (let j = -1; j <= 1; j += 0.25) {
        const x = q.x + k * i * w / 2 + s * j * d / 2, z = q.z - s * i * w / 2 + k * j * d / 2;
        for (const p of S) if (p.y >= ROOFED && Math.hypot(p.x - x, p.z - z) < WALL + 0.2) throw new Error(`${name} at ${m} m on the road`);
        for (const p of metro.samples) if (Math.hypot(p.x - x, p.z - z) < 2.6) throw new Error(`${name} at ${m} m on the metro`);
        for (const h of houses) {
          const a = Math.sin(h.yaw), b = Math.cos(h.yaw), dx = x - h.x, dz = z - h.z;
          if (Math.abs(b * dx - a * dz) < h.w / 2 && Math.abs(a * dx + b * dz) < h.d / 2) throw new Error(`house ${h.n} in the ${name} at ${m} m`);
        }
      }
    }
  });
  it('has a verge of five metres, and the big boards stand behind the wall', () => {
    expect(track.grass).toBe(5);
    for (const [m, side, , w] of BOARDS) for (const o of [-0.5, 0, 0.5]) {
      const p = S[track.wrap(Math.round(m / track.gap))], yaw = p.h + Math.PI + side * 0.42, off = side * (WALL + behind(w));
      const x = p.x + p.tz * off + Math.cos(yaw) * w * o * 0.7, z = p.z - p.tx * off - Math.sin(yaw) * w * o * 0.7;      // its posts
      for (const q of S) if (Math.hypot(q.x - x, q.z - z) < WALL + 0.4) throw new Error(`board at ${m} m stands on the road`);
    }
  });
  it('draws a light as an octagon whose corners all fade together', () => {
    const got = {}, THREE = {
      BufferGeometry: class { setAttribute(k, v) { got[k] = v; } computeBoundingSphere() {} },
      Mesh: class {}, Float32BufferAttribute: class { constructor(a) { this.a = a; } }, Uint8BufferAttribute: class { constructor(a) { this.a = a; } },
    };
    const m = sheet();
    m.halo(10, 5, 20, 4, 2, 0.7, 0xffffff, 0.5, 30);
    expect(m.count()).toBe(6);
    m.build(THREE, null, { add() {} });
    const P = got.position.a, spot = got.spot.a;
    let area = 0;
    for (let t = 0; t < 18; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => P.slice((t + k) * 3, (t + k) * 3 + 3)), u = b.map((v, j) => v - a[j]), w = c.map((v, j) => v - a[j]);
      area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    }
    expect(area).toBeCloseTo(4 * 2 * 0.828, 1);
    for (let k = 0; k < 18; k++) spot.slice(k * 4, k * 4 + 4).forEach((v, j) => expect(v).toBeCloseTo([10, 5, 20, 30][j], 5));
    expect(LIGHT.gone).toBeLessThan(1);
    expect(LIGHT.fade).toBeLessThan(LIGHT.far);
  });
  it('lets the metro pass well over the cars', () => {
    let crossings = 0;
    for (const m of metro.samples) for (const p of S) if (Math.hypot(m.x - p.x, m.z - p.z) < 1.5) { crossings++; expect(METRO_Y - 1.1 - p.y).toBeGreaterThan(6); }
    expect(crossings).toBeGreaterThan(0);
  });
  it('can be raced: the computer drivers finish without being put back', () => {
    const race = window.SH_RACE.createRace(track, [0, 1, 2, 3, 4, 5].map(i => ({ id: `c${i}`, bot: true, skill: 0.95 - i * 0.03 })), { laps: 1, countdown: 0.01 });
    const seen = [];
    for (let i = 0; i < 60 * 110 && !race.cars.every(c => c.finished); i++) seen.push(...race.advance(1 / 60));
    expect(race.cars.every(c => c.finished)).toBe(true);
    expect(seen.some(e => e.type === 'putBack')).toBe(false);
    expect(race.order[0].finished).toBeGreaterThan(45);
    expect(race.order[0].finished).toBeLessThan(90);
  });
});
