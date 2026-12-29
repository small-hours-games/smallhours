import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const SH = {};
new Function('SH', readFileSync(new URL('../../games/dev-sensor-lab/client/lib/controls.js', import.meta.url), 'utf8'))(SH);
const C = SH.controlTests;
const until = (ms, skip = () => false) => Array.from({ length: Math.floor(ms / 16) }, (_, i) => ['o', i * 16, 0, 0, 0]).filter(r => !skip(r[1]));

describe('the Phone Check', () => {
  it('sees readings that stopped: a real phone stopped at 25.7 s and was called good', () => {
    expect(C.cutShort(until(39000), 39000)).toBe(false);
    expect(C.cutShort(until(39000, t => t > 9000 && t < 9620), 39000)).toBe(false);   // a short hiccup, also seen
    expect(C.cutShort(until(25700), 39000)).toBe(true);
    expect(C.cutShort(until(39000, t => t > 9000 && t < 12000), 39000)).toBe(true);
  });

  it('says so instead of a verdict', () => {
    expect(C.sum('phone', { verdict: 'stopped', angles: 59, gyro: true, share: 1.01, behind: 8 })).toMatch(/^The readings stopped halfway/);
  });

  it('names the browser, and no Android version that every phone claims', () => {
    const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) ';
    expect(C.phoneName(android + 'Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0')).toBe('Android, Edge');
    expect(C.phoneName(android + 'Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0', true)).toBe('Android, Edge, installed app');
    expect(C.phoneName(android + 'Chrome/143.0.0.0 Mobile Safari/537.36')).toBe('Android, Chrome');
    expect(C.phoneName(android + 'SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36')).toBe('Android, Samsung Internet');
    expect(C.phoneName('Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0')).toBe('Android 14, Firefox');
    expect(C.phoneName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1')).toBe('iPhone, iOS 18, Safari');
  });
});
