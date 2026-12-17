import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./client/lib/radar-gates.js', import.meta.url), 'utf8');
function load() {
  const context = {};
  runInNewContext(source, context);
  return context.RadarGates;
}
const seg = (value, seconds, falseMotion = 0) => ({ raw: Array(50).fill(value), seconds, falseMotion });

describe('radar go/no-go gates', () => {
  it('passes a clean RTT source', () => {
    const g = load();
    const r = g.evaluate({
      kind: 'rtt', rateHz: 29, lossPct: 1,
      segs: { empty: seg(0.5, 180), walk: seg(2, 180), stream: seg(0.8, 180) },
    });
    expect(r.verdict).toBe('PASS');
    expect(r.sep.walkEmpty).toBe(4);
    expect(r.sep.walkStream).toBe(2.5);
  });

  it('fails on slow RSSI even when the separation is good', () => {
    const g = load();
    const r = g.evaluate({
      kind: 'rssi', rateHz: 0.33, lossPct: 0,
      segs: { empty: seg(0.5, 180), walk: seg(3, 180), stream: seg(0.5, 180) },
    });
    expect(r.rate.ok).toBe(false);
    expect(r.verdict).toBe('FAIL');
  });

  it('fails when streaming on another device looks like walking', () => {
    const g = load();
    const r = g.evaluate({
      kind: 'rtt', rateHz: 30, lossPct: 0,
      segs: { empty: seg(0.5, 180), walk: seg(2, 180), stream: seg(1.8, 180) },
    });
    expect(r.sep.ok).toBe(false);
    expect(r.verdict).toBe('FAIL');
  });

  it('fails on too many false alarms in an empty room', () => {
    const g = load();
    const r = g.evaluate({
      kind: 'rtt', rateHz: 30, lossPct: 0,
      segs: { empty: seg(0.5, 600, 3), walk: seg(2, 180), stream: seg(0.5, 180) },
    });
    expect(r.quiet.per10).toBe(3);
    expect(r.verdict).toBe('FAIL');
  });

  it('does not reward a perfectly flat whole-dB baseline with a huge ratio', () => {
    const g = load();
    const r = g.evaluate({
      kind: 'rssi', rateHz: 3, lossPct: 0,
      segs: { empty: seg(0, 180), walk: seg(0.6, 180), stream: seg(0, 180) },
    });
    expect(r.sep.walkEmpty).toBeCloseTo(2, 5);
    expect(r.sep.ok).toBe(false);
  });

  it('asks for more data before a minute of each segment', () => {
    const g = load();
    const r = g.evaluate({ kind: 'rtt', rateHz: 30, lossPct: 0, segs: { empty: seg(0.5, 30), walk: seg(2, 180) } });
    expect(r.verdict).toBe('NEED DATA');
  });
});
