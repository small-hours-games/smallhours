import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';

const window = {};
for (const f of ['1-car', '2-track', '3-race', '5-map-city', '5-map-coast', '5-map-snow', 'hud']) new Function('window', readFileSync(new URL(`./client/lib/${f}.js`, import.meta.url), 'utf8'))(window);
const { mapShape, fills, resultRows, clockTime, fanOut, onDisc, onSquare, cells, loading, create } = window.SH_RACE_HUD;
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
  it('fills a bar in whole cells, the first as soon as there is something', () => {
    expect([0, 0.01, 0.2, 0.21, 0.99, 1, 7].map(v => cells(v, 5))).toEqual([0, 0.2, 0.2, 0.4, 1, 1, 1]);
  });
});

describe('the dots on the map', () => {
  const road = (...along) => along.map(y => ({ x: 50, y, nx: 1, ny: 0 }));      // a road straight up the map
  const least = list => Math.min(...list.flatMap((a, i) => list.slice(i + 1).map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))));

  it('keeps every player visible when all of them are in one place', () => {
    const out = fanOut(road(50, 50, 50, 50), 10);
    expect(out.map(p => p[0])).toEqual([35, 45, 55, 65]);
    expect(out.every(p => p[1] === 50)).toBe(true);
  });
  it('leaves players alone who are far apart', () => {
    expect(fanOut(road(10, 40, 70), 10)).toEqual([[50, 10], [50, 40], [50, 70]]);
  });
  it('never hides anybody, on any map and in any order', () => {
    for (const id of Object.keys(window.SH_RACE_TRACK.MAPS)) {
      const t = window.SH_RACE_TRACK.createTrack(window.SH_RACE_TRACK.MAPS[id]), { at } = mapShape(t.samples);
      const spot = s => { const p = t.samples[t.wrap(Math.round(s / t.gap))], [x, y] = at(p.x, p.z); return { x, y, nx: -p.tz, ny: p.tx }; };
      let worst = Infinity;
      for (let i = 0; i < 3000; i++) {
        const s = i * 7.3 % t.length, on = [0, i * 13 % 90, i * 29 % 140, i * 41 % 60];
        worst = Math.min(worst, least(fanOut(on.map(d => spot(s + d)), 11.5, i % 2 ? onDisc : onSquare)));
      }
      expect(worst, id).toBeGreaterThan(8);
    }
  });
  it('holds the dots on the plate', () => {
    for (const keep of [onSquare, onDisc]) for (const p of fanOut([1, 2, 3, 4].map(() => ({ x: 92, y: 60, nx: 1, ny: 0 })), 11.5, keep)) {
      expect(Math.max(...p)).toBeLessThan(105.1);
      expect(Math.hypot(p[0] - 50, p[1] - 50)).toBeLessThan(keep === onDisc ? 55.01 : 68);
    }
  });
  it('does not jump while one player passes another', () => {
    let before = null;
    for (let y = 20; y < 80; y += 0.2) {
      const now = fanOut(road(50, y), 10);
      if (before) now.forEach((p, i) => expect(Math.hypot(p[0] - before[i][0], p[1] - before[i][1])).toBeLessThan(0.5));
      before = now;
    }
  });
});

describe('on the page', () => {
  afterEach(() => { delete globalThis.document; });
  /** Just enough of a page: elements that remember what they are told. */
  function fake() {
    const make = () => ({
      children: [], dataset: {}, className: '', textContent: '', played: 0, style: { setProperty() {} },
      classList: { add() {} }, appendChild(e) { this.children.push(e); e.parent = this; }, animate() { this.played += 1; },
      remove() { this.parent.children = this.parent.children.filter(c => c !== this); }, querySelector: () => null,
    });
    globalThis.document = { createElement: make };
    return make();
  }
  const find = (e, cls) => (e.className === cls ? e : e.children.map(c => find(c, cls)).find(Boolean));

  it('says overtake and slipstream at their events, not when a place changes', () => {
    const box = fake(), race = window.SH_RACE.createRace(track, [{ id: 'a' }, { id: 'cpu', bot: true }]), car = race.cars[0];
    const hud = create({ box, race, people: [car], areas: [[0, 0, 1, 1]], nameOf: id => id, colorOf: () => 0 }), call = find(box, 'rc-call');
    race.phase = 'race'; race.clock = 20; race.countdown = 0;
    car.place = 2; hud.update(); car.place = 1; hud.update();
    expect(call.textContent).toBe('');
    hud.event({ type: 'slipstream', id: 'cpu' }, race.cars[1]);
    expect(call.textContent).toBe('');
    hud.event({ type: 'slipstream', id: 'a' }, car);
    expect(call.textContent).toBe('Slipstream!');
    hud.event({ type: 'overtake', id: 'a', other: 'cpu' }, car);          // more important than the slipstream
    expect(call.textContent).toBe('Overtake!');
    hud.call(car, 'Last lap!', 1.6);
    hud.event({ type: 'slipstream', id: 'a' }, car);
    expect(call.textContent).toBe('Last lap!');
    hud.close();
  });
  it('says the place large, and then lets the winner be seen: below for at least 2.5 seconds before the board', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const box = fake(), race = window.SH_RACE.createRace(track, [{ id: 'a' }]), [a] = race.cars;
      const hud = create({ box, race, people: [a], areas: [[0, 0, 1, 1]], nameOf: id => id, colorOf: () => 0 }), call = find(box, 'rc-call');
      race.phase = 'race'; race.countdown = 0;
      Object.assign(a, { place: 1, finished: 90 });
      hud.event({ type: 'finish', id: 'a' }, a); hud.call(a, '1st place', 999);
      let clear = 0;
      for (let i = 0; i < 100 && !find(box, 'rc-board'); i++) { vi.advanceTimersByTime(50); hud.update(); if (call.dataset.rest === 'true' && !find(box, 'rc-board')) clear += 0.05; else if (i < 10) expect(call.dataset.rest).toBeUndefined(); }
      expect(call.textContent).toBe('1st place');
      expect(find(box, 'rc-board')).toBeTruthy();
      expect(clear).toBeGreaterThan(2.4); expect(clear).toBeLessThan(3);
      hud.close();
    } finally { vi.useRealTimers(); }
  });
  it('opens the board once and leaves it there, with no time for those the race did not wait for', () => {
    const box = fake(), race = window.SH_RACE.createRace(track, [{ id: 'a' }, { id: 'b' }]), [a, b] = race.cars;
    const hud = create({ box, race, people: [a, b], areas: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]], nameOf: id => id, colorOf: () => 0 });
    Object.assign(a, { place: 1, finished: 90 }); b.place = 2; race.phase = 'race'; race.over = true;
    hud.results();
    const board = find(box, 'rc-board'), played = board.played;
    for (let i = 0; i < 80; i++) hud.update();
    hud.results();
    expect(find(box, 'rc-board')).toBe(board);
    expect(board.played).toBe(played);
    const times = [];
    (function walk(e) { if (e.className === 'rc-b-time') times.push(e.textContent); e.children.forEach(walk); })(board);
    expect(times.slice(-2)).toEqual(['1:30.0', 'No time']);
    hud.close();
  });
  it('shows the loading bar only going forward, and leaves nothing behind', () => {
    const box = fake(), load = loading(box, 'Midnight City'), bar = find(box, 'rc-load-bar');
    expect(find(box, 'rc-load-map').textContent).toBe('Midnight City');
    load.step('Painting the road', 0.4); load.step('Parking the cars', 0.2);
    expect(bar.style.transform).toBe('scaleX(0.400)');
    expect(find(box, 'rc-load-text').textContent).toBe('Parking the cars');
    load.step(null, 3);
    expect(bar.style.transform).toBe('scaleX(1.000)');
    load.done();
    expect(box.children).toEqual([]);
  });
});
