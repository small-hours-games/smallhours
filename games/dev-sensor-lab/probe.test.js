import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import rules from './rules.js';

const load = f => { const m = { exports: {} }; new Function('module', 'SH', readFileSync(new URL(f, import.meta.url), 'utf8'))(m, undefined); return m.exports; };
const probe = load('./client/lib/test-01-probe.js'), C = load('./client/lib/controls.js');

describe('what a phone can do', () => {
  it('counts readings a second, and says when a finger’s size is only made up', () => {
    const { rate, span, real, levelAt, rough } = probe.parts;
    expect(rate([0, 10, 20, 30, 40])).toBe(100);
    expect(rate([5])).toBe(0);
    expect(real(span([20, 20, 20, 20]))).toBe(false);
    expect(real(span([12, 18, 25, 31]))).toBe(true);
    expect(real(span([]))).toBe(false);
    const spectrum = new Float32Array(2048).fill(-100);
    spectrum[Math.round(18000 / 24000 * 2048)] = -40;
    expect([levelAt(spectrum, 18000, 48000), levelAt(spectrum, 16000, 48000)]).toEqual([-40, -100]);
    expect(rough([9.8, 9.8, 9.8, 9.8, 9.8])).toBe(0);
  });

  it('is one of the tests, with its own line about the result', () => {
    C.labTest(probe); C.labTest(probe);
    expect(C.TESTS.filter(t => t.id === 'probe')).toHaveLength(1);
    expect(C.sum('probe', { motion: 60, fingers: 5, touch: 120, size: true, force: false, buzz: true, mic: true, high: 18, back: 30, front: 29, ar: false })).toBe('60 movements a second · 5 fingers · 120 touch points a second · finger size · vibrates · microphone up to 18 kHz · camera 30 pictures a second · no AR');
    expect(C.sum('probe', { error: 'it stopped' })).toBe('it stopped');
  });

  it('keeps the results of any test with a plain name, and not without end', () => {
    let s = rules.setup({ players: ['a'] });
    const result = (test, r = { ok: true }) => { s = rules.actions.testResult(s, { playerId: 'a', test, result: r }).state; };
    result('probe'); result('__proto__'); result('Bad Name'); result(7);
    expect(Object.keys(s.results.a)).toEqual(['probe']);
    for (let i = 0; i < 60; i++) result('t' + String.fromCharCode(97 + i % 26) + String.fromCharCode(97 + (i / 26 | 0)));
    expect(Object.keys(s.results.a)).toHaveLength(40);
    result('probe', { ok: false });
    expect(s.results.a.probe.ok).toBe(false);
  });
});
