import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
for (const f of ['1-car', '2-track', '3-race', 'hud']) new Function('window', readFileSync(new URL(`./client/lib/${f}.js`, import.meta.url), 'utf8'))(window);
const { mapShape, fills, resultRows, clockTime } = window.SH_RACE_HUD;
const track = window.SH_RACE_TRACK.createTrack(window.SH_RACE_TRACK.MAPS.test);

describe('what the TV writes', () => {
  it('keeps the whole track map inside its box, the start driving up', () => {
    const { line, at } = mapShape(track.samples);
    const spots = track.samples.map(p => at(p.x, p.z)).flat();
    expect(Math.min(...spots)).toBeGreaterThan(7); expect(Math.max(...spots)).toBeLessThan(93);
    expect(line).toMatch(/^M[\d.]+ [\d.]+L.*Z$/);
    expect(line).not.toContain('NaN');
    const a = track.samples[0], b = track.samples[10];
    expect(at(b.x, b.z)[1]).toBeLessThan(at(a.x, a.z)[1]);
    expect(at(a.x + 10, a.z)[0]).toBeLessThan(at(a.x, a.z)[0]);     // +x is left
  });
  it('fills the drift bar one part after the other', () => {
    expect(fills(0, [1, 2, 4])).toEqual([0, 0, 0]);
    expect(fills(1.5, [1, 2, 4])).toEqual([1, 0.5, 0]);
    expect(fills(9, [1, 2, 4])).toEqual([1, 1, 1]);
  });
  it('writes times without 60 seconds in them', () => {
    expect(clockTime(59.96)).toBe('1:00.0');
    expect(clockTime(63.24)).toBe('1:03.2');
  });
  it('lists the cars by place, with the gap to the first and no time for those still driving', () => {
    const race = window.SH_RACE.createRace(track, [{ id: 'a' }, { id: 'b' }, { id: 'c', bot: true }]);
    const [a, b, c] = race.cars;
    Object.assign(a, { place: 2, finished: 95.5, bestLap: 31 }); Object.assign(b, { place: 1, finished: 93, bestLap: 30 }); c.place = 3;
    const rows = resultRows(race);
    expect(rows.map(r => r.id)).toEqual(['b', 'a', 'c']);
    expect(rows[1]).toMatchObject({ time: 95.5, gap: 2.5, best: 31 });
    expect(rows[2]).toMatchObject({ time: 0, gap: 0 });
  });
});
