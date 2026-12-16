import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../../public/js/lobby-idle.js', import.meta.url), 'utf8');
afterEach(() => vi.useRealTimers());

function setup() {
  vi.useFakeTimers();
  const calls = [];
  const context = { setTimeout, clearTimeout };
  runInNewContext(source, context);
  return { calls, idle: context.createLobbyIdle(v => calls.push(v)) };
}

describe('empty-lobby music etiquette', () => {
  it('does nothing while it is off (the default)', () => {
    const { calls, idle } = setup();
    idle.activity();
    vi.advanceTimersByTime(60 * 60000);
    expect(calls).toEqual([]);
  });

  it('goes quiet after the idle minutes and wakes on the next activity', () => {
    const { calls, idle } = setup();
    idle.configure({ enabled: true, minutes: 10 });
    vi.advanceTimersByTime(9 * 60000);
    idle.activity();
    vi.advanceTimersByTime(9 * 60000);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(60000);
    expect(calls).toEqual([true]);
    idle.activity();
    expect(calls).toEqual([true, false]);
    expect(idle.idle).toBe(false);
  });

  it('brings the music back when an admin turns it off', () => {
    const { calls, idle } = setup();
    idle.configure({ enabled: true, minutes: 1 });
    vi.advanceTimersByTime(60000);
    idle.configure({ enabled: false, minutes: 1 });
    expect(calls).toEqual([true, false]);
    vi.advanceTimersByTime(10 * 60000);
    expect(calls).toEqual([true, false]);
  });
});
