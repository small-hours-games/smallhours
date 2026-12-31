import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import defineGame from './index.js';
import rules from './rules.js';
import { defaultSdk } from '../_sdk/index.js';

const manifest = typeof defineGame === 'function' ? defineGame(defaultSdk) : defineGame;
const isGameVisibleInLobby = (game, map = {}) =>
  Object.prototype.hasOwnProperty.call(map, game.id) ? Boolean(map[game.id]) : !game.hidden;

describe('sensor-lab', () => {
  it('is hidden by default in the lobby and can be toggled on/off', () => {
    expect(manifest.hidden).toBe(true);
    expect(isGameVisibleInLobby(manifest, {})).toBe(false);
    expect(isGameVisibleInLobby(manifest, { 'sensor-lab': true })).toBe(true);
    expect(isGameVisibleInLobby(manifest, { 'sensor-lab': false })).toBe(false);
  });

  it('stores sanitized sensor snapshots per player', () => {
    const s0 = rules.setup({ players: ['p1', 'p2'] });
    expect(s0.phase).toBe('live');
    expect(s0.players).toEqual(['p1', 'p2']);

    const { state: s1 } = rules.actions.sensorUpdate(s0, {
      playerId: 'p1',
      orient: { alpha: 120.44, beta: -45.67, gamma: 999, absolute: true },
      accel: { x: 1.234, y: -2.5, z: 500 },
      device: { viewportW: 390, viewportH: 844, hasGyro: true, hasAccel: true, batteryLevel: 85 },
      hz: 15.2,
      seq: 7,
      permission: 'granted',
    });

    const snap = s1.sensors.p1;
    expect(snap.orient).toEqual({ alpha: 120.4, beta: -45.7, gamma: 180, absolute: true });
    expect(snap.accel).toEqual({ x: 1.23, y: -2.5, z: 100 });
    expect(snap.device.viewportW).toBe(390);
    expect(snap.device.batteryLevel).toBe(85);
    expect(snap.hz).toBe(15.2);
    expect(snap.permission).toBe('granted');
    expect(s1.sensors.p2).toBeNull();
  });

  it('keeps missing readings as null, and a real zero as zero', () => {
    const s0 = rules.setup({ players: ['p1'] });
    const send = (payload) => rules.actions.sensorUpdate(s0, { playerId: 'p1', ...payload }).state.sensors.p1;

    const missing = send({
      orient: { alpha: null, beta: null, gamma: null },
      accel: { x: null, y: null, z: null },
      rotRate: { alpha: null, beta: null, gamma: null },
      device: { batteryLevel: null, netRtt: null },
      hz: null,
    });
    expect(missing.device.batteryLevel).toBeNull();
    expect(missing.device.netRtt).toBeNull();
    expect(missing.orient).toBeNull();
    expect(missing.accel).toBeNull();
    expect(missing.rotRate).toBeNull();
    expect(missing.hz).toBe(0);

    const zero = send({ accel: { x: 0, y: null, z: 0 }, device: { batteryLevel: 0, netRtt: 0 } });
    expect(zero.device.batteryLevel).toBe(0);
    expect(zero.device.netRtt).toBe(0);
    expect(zero.accel).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('finishes cleanly on finish action', () => {
    const s0 = rules.setup({ players: ['p1'] });
    expect(rules.endIf(s0)).toBeNull();
    const { state: s1 } = rules.actions.finish(s0);
    expect(s1.phase).toBe('finished');
    expect(rules.endIf(s1)).toEqual({ winner: null, scores: {} });
  });

  it('keeps the control tests of each phone: live, results, drawing and pings', () => {
    let s = rules.setup({ players: ['p1', 'p2'] });
    const act = (name, payload) => { s = rules.actions[name](s, { playerId: 'p1', ...payload }).state; };
    act('testLive', { test: 'point', live: { step: 1, x: 0.25, y: 0.5, junk: { a: 1 } } });
    expect(rules.view(s).tests).toEqual({ p1: { test: 'point', id: 'point', step: 1, x: 0.25, y: 0.5 } });
    act('testResult', { test: 'shake', result: { count: 9, phone: 'x'.repeat(200) } });
    act('testResult', { test: 'buzz', result: { felt: false } });
    expect(s.results.p1.shake.count).toBe(9);
    expect(s.results.p1.shake.phone).toHaveLength(200);
    expect(s.results.p1.buzz).toEqual({ felt: false });
    act('ink', { add: [1, 2, -1, -1, 5000, 'x'], fresh: true });
    expect(s.ink.p1).toEqual([1, 2, -1, -1, 1000, 0]);
    for (let i = 0; i < 20; i++) act('ink', { add: Array(500).fill(7) });
    expect(s.ink.p1).toHaveLength(1600);
    act('ping', { n: 4 });
    expect(s.pings).toEqual({ p1: 4 });
    act('testLive', { test: null });
    expect(s.tests).toEqual({});
  });

  it('refuses control tests it does not know, and people who are not in the lab', () => {
    const s = rules.setup({ players: ['p1'] });
    expect(rules.actions.testLive(s, { playerId: 'p1', test: '__proto__', live: {} }).state).toBe(s);
    expect(rules.actions.testResult(s, { playerId: 'p1', test: 'No Such', result: {} }).state).toBe(s);
    for (const name of ['testLive', 'testResult', 'ink', 'ping']) expect(rules.actions[name](s, { playerId: 'ghost', test: 'draw', add: [1], n: 1 }).state).toBe(s);
  });
});

describe('the maths of the control tests', () => {
  const lab = {};
  runInNewContext(readFileSync(new URL('./client/lib/controls.js', import.meta.url), 'utf8'), { SH: lab, module: undefined });
  const C = lab.controlTests, flat = { alpha: 350, beta: 5, gamma: 0 };

  it('points: left, up, across north, and not further than the edge of the TV', () => {
    const centre = C.aim(flat), at = (alpha, beta) => C.spot(C.aim({ alpha, beta, gamma: 30 }), centre);
    expect(at(350, 5)).toEqual({ x: expect.closeTo(0.5, 5), y: expect.closeTo(0.5, 5) });
    expect(at(0, 5).x).toBeCloseTo(0.25, 5);       // ten degrees to the left, past north
    expect(at(350, 11).y).toBeCloseTo(0.25, 5);
    expect(at(200, 80)).toEqual({ x: 1, y: 0 });
    expect(C.missBy({ x: 0.3, y: 0.25 }, [0.2, 0.25])).toBeCloseTo(10, 5);
  });

  it('counts ten shakes as ten, and a phone in a moving hand as none', () => {
    const count = (size, hz) => { const feed = C.shakeCounter(); let n = 0; for (let t = 0; t < 10000 / hz; t += 16) n = feed({ x: size * Math.sin(t / 1000 * hz * 2 * Math.PI), y: 1, z: 0.5 }, t); return n; };
    for (const hz of [2, 3, 4, 5]) expect(count(35, hz), `${hz} a second`).toBe(10);
    expect(count(6, 2)).toBe(0);
  });
});
