import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// What the TV tells the phones, built from a real race without a screen.
const window = {};
for (const f of ['./client/lib/race.js', './client/tv-lib/wire.js']) {
  new Function('window', readFileSync(new URL(f, import.meta.url), 'utf8'))(window);
}
const { createRace, tick, retire } = window.SH_RUNNER_RACE;
const { stateOf, fastChanged, slowChanged, eventOf, orderFrom, copy } = window.SH_RUNNER_WIRE;

// The literals of the contract: the phone's tests use the same ones.
const GOLDEN_ST = '{"type":"st","run":"k3x9qa","v":7,"phase":"run","n":0,"left":0,"ready":true,"readyN":2,"total":2,"alive":true,"down":0,"lives":2,"gems":14,"letters":5,"score":3120,"combo":12,"power":0,"lane":-1,"place":1,"of":3,"pct":41,"shield":0,"jet":0,"pull":0}';
const GOLDEN_EV = [
  '{"type":"ev","run":"k3x9qa","id":4,"kind":"count","n":3}',
  '{"type":"ev","run":"k3x9qa","id":22,"kind":"down","n":3}',
  '{"type":"ev","run":"k3x9qa","id":31,"kind":"hit"}',
  '{"type":"ev","run":"k3x9qa","id":40,"kind":"letter","idx":2}',
  '{"type":"ev","run":"k3x9qa","id":58,"kind":"finish","place":2,"of":3}',
  '{"type":"ev","run":"k3x9qa","id":61,"kind":"power","what":"jet"}',
  '{"type":"ev","run":"k3x9qa","id":62,"kind":"shieldBreak"}',
  '{"type":"ev","run":"k3x9qa","id":63,"kind":"near"}',
];

/** Two people and an AI runner, 41 % into a Classic race, as the golden state has it. */
function prepared() {
  const race = createRace(['a', 'b', 'bot_1'], { rand: () => 0.5, length: 2400 });
  race.phase = 'run';
  race.distance = 2400 * 0.415;
  race.left = 0;
  for (const r of race.list) r.ready = true;
  Object.assign(race.runners.a, { lives: 2, gems: 14, letters: 5, score: 3120.4, combo: 12, power: 0, lane: -1, place: 1, down: 0 });
  return race;
}

describe('Runner: the state the TV sends a phone', () => {
  it('is the golden object, key for key and in that order', () => {
    const race = prepared();
    const st = stateOf(race, race.runners.a, 'k3x9qa', 7);
    expect(JSON.stringify(st)).toBe(GOLDEN_ST);
    expect(Object.keys(st)).toEqual(Object.keys(JSON.parse(GOLDEN_ST)));
  });

  it('fills the same object again in the same order', () => {
    const race = prepared(), into = {};
    expect(stateOf(race, race.runners.a, 'k3x9qa', 6, into)).toBe(into);
    race.runners.a.gems = 13;
    stateOf(race, race.runners.a, 'k3x9qa', 6, into);
    race.runners.a.gems = 14;
    expect(JSON.stringify(stateOf(race, race.runners.a, 'k3x9qa', 7, into))).toBe(GOLDEN_ST);
  });

  it('rounds seconds up, keeps the letters as a mask and counts only people as ready', () => {
    const race = prepared(), a = race.runners.a;
    Object.assign(a, { down: 2.2, power: 5.01, letters: 31, score: 123456, lives: 0 });
    race.runners.b.ready = false;
    const st = stateOf(race, a, 'r', 1);
    expect(st).toMatchObject({ down: 3, power: 6, letters: 31, score: 99999, lives: 0, readyN: 1, total: 2, of: 3 });
    a.down = 0.01; a.power = 0;
    expect(stateOf(race, a, 'r', 2)).toMatchObject({ down: 1, power: 0 });
  });

  it('says how the wait and the countdown stand, and nothing of them later', () => {
    const race = createRace(['a', 'bot_1'], { rand: () => 0.5 });
    race.left = 11.2;
    expect(stateOf(race, race.runners.a, 'r', 1)).toMatchObject({ phase: 'ready', left: 12, n: 0, ready: false, readyN: 0, total: 1, pct: 0 });
    race.phase = 'count'; race.count = 1.4;
    expect(stateOf(race, race.runners.a, 'r', 2)).toMatchObject({ phase: 'count', left: 0, n: 2 });
    race.phase = 'run';
    expect(stateOf(race, race.runners.a, 'r', 3)).toMatchObject({ phase: 'run', left: 0, n: 0 });
  });

  it('carries the powers: a shield as 0 or 1, a flight and a magnet in whole seconds', () => {
    const race = prepared(), a = race.runners.a;
    Object.assign(a, { shield: true, jet: 4.5, pull: 7 });
    expect(stateOf(race, a, 'r', 1)).toMatchObject({ shield: 1, jet: 5, pull: 7 });
    Object.assign(a, { shield: false, jet: 0.02, pull: 0 });
    expect(stateOf(race, a, 'r', 2)).toMatchObject({ shield: 0, jet: 1, pull: 0 });
  });

  it('counts place and field from the race, and a retired runner is not alive', () => {
    const race = prepared();
    race.runners.b.score = 9000;
    race.sorted = 1;
    tick(race, 1 / 60);
    expect(stateOf(race, race.runners.a, 'r', 1)).toMatchObject({ place: 2, of: 3 });
    retire(race, 'b');
    expect(stateOf(race, race.runners.b, 'r', 1)).toMatchObject({ alive: false });
    expect(stateOf(race, race.runners.a, 'r', 2)).toMatchObject({ place: 1, of: 2, total: 1 });
    race.distance = 1e9;
    expect(stateOf(race, race.runners.a, 'r', 3).pct).toBe(100);
  });
});

describe('Runner: when a state is worth sending', () => {
  const base = () => JSON.parse(GOLDEN_ST);

  it('the WebSocket hears of lives and lanes, not of the score', () => {
    expect(slowChanged({ ...base(), lives: 1 }, base())).toBe(true);
    expect(slowChanged({ ...base(), lane: 0 }, base())).toBe(true);
    expect(slowChanged({ ...base(), score: 3200 }, base())).toBe(false);
    expect(slowChanged({ ...base(), gems: 15, combo: 13, pct: 42, left: 3 }, base())).toBe(false);
    for (const key of ['phase', 'n', 'ready', 'readyN', 'total', 'alive', 'down', 'letters', 'place', 'of']) {
      expect(slowChanged({ ...base(), [key]: 'x' }, base()), key).toBe(true);
    }
  });

  it('Rush counts when it starts and when it ends, not while it runs down', () => {
    expect(slowChanged({ ...base(), power: 6 }, base())).toBe(true);
    expect(slowChanged({ ...base(), power: 5 }, { ...base(), power: 6 })).toBe(false);
    expect(slowChanged(base(), { ...base(), power: 1 })).toBe(true);
  });

  it('so do a flight and a magnet; a shield is there or it is not', () => {
    for (const key of ['jet', 'pull']) {
      expect(slowChanged({ ...base(), [key]: 5 }, base()), key).toBe(true);
      expect(slowChanged({ ...base(), [key]: 4 }, { ...base(), [key]: 5 }), key).toBe(false);
      expect(slowChanged(base(), { ...base(), [key]: 1 }), key).toBe(true);
      expect(fastChanged({ ...base(), [key]: 4 }, { ...base(), [key]: 5 }), key).toBe(true);
    }
    expect(slowChanged({ ...base(), shield: 1 }, base())).toBe(true);
  });

  it('the fast channel hears of everything a phone shows, but not of the counter alone', () => {
    expect(fastChanged({ ...base(), v: 8 }, base())).toBe(false);
    expect(fastChanged({ ...base(), score: 3121 }, base())).toBe(true);
    expect(fastChanged({ ...base(), pct: 42 }, base())).toBe(true);
    expect(fastChanged(base(), null)).toBe(true);
    expect(slowChanged(base(), null)).toBe(true);
  });

  it('copies a state without changing its order', () => {
    const into = copy(base(), {});
    expect(JSON.stringify(into)).toBe(GOLDEN_ST);
    expect(fastChanged(into, base())).toBe(false);
  });
});

describe('Runner: the events the TV sends a phone', () => {
  it('are the golden objects', () => {
    expect(JSON.stringify(eventOf('k3x9qa', 4, 'count', { n: 3 }))).toBe(GOLDEN_EV[0]);
    expect(JSON.stringify(eventOf('k3x9qa', 22, 'down', { n: 3 }))).toBe(GOLDEN_EV[1]);
    expect(JSON.stringify(eventOf('k3x9qa', 31, 'hit'))).toBe(GOLDEN_EV[2]);
    expect(JSON.stringify(eventOf('k3x9qa', 40, 'letter', { idx: 2 }))).toBe(GOLDEN_EV[3]);
    expect(JSON.stringify(eventOf('k3x9qa', 58, 'finish', { place: 2, of: 3 }))).toBe(GOLDEN_EV[4]);
    expect(JSON.stringify(eventOf('k3x9qa', 61, 'power', { what: 'jet' }))).toBe(GOLDEN_EV[5]);
    expect(JSON.stringify(eventOf('k3x9qa', 62, 'shieldBreak'))).toBe(GOLDEN_EV[6]);
    expect(JSON.stringify(eventOf('k3x9qa', 63, 'near'))).toBe(GOLDEN_EV[7]);
  });
});

describe('Runner: who stands where at the end', () => {
  const local = ['a', 'b', 'c'];

  it('follows the server\'s ranking', () => {
    expect(orderFrom({ ranking: ['c', 'a', 'b'], winner: 'c' }, local)).toEqual(['c', 'a', 'b']);
  });

  it('with only a winner: the winner first, then what the TV saw', () => {
    expect(orderFrom({ winner: 'b', surrenderedBy: 'a' }, local)).toEqual(['b', 'a', 'c']);
    expect(orderFrom({ winner: 'b', ranking: [] }, local)).toEqual(['b', 'a', 'c']);
  });

  it('with nothing: what the TV saw, as a new list', () => {
    const order = orderFrom({}, local);
    expect(order).toEqual(local);
    expect(order).not.toBe(local);
    expect(orderFrom(null, null)).toEqual([]);
  });
});
