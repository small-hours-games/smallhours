import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../public/js/page-version.js', import.meta.url), 'utf8');

function page({ idle = () => true, storage = new Map(), releases = { quiz: '1.0.0-a' } } = {}) {
  const SH = {}, reload = vi.fn(), before = vi.fn();
  const sessionStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  new Function('SH', 'SH_PAGE', 'SH_RELEASES', 'sessionStorage', source)(SH, 'now', releases, sessionStorage);
  return { SH, reload, before, storage, version: SH.pageVersion({ idle, reload, before }) };
}

describe('an open page and a new version', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('stays when nothing changed', () => {
    const p = page();
    p.version.note({ page: 'now', game: null });
    p.version.check();
    vi.advanceTimersByTime(20000);
    expect(p.reload).not.toHaveBeenCalled();
  });

  it('reloads once, when the room is idle', () => {
    let idle = false;
    const p = page({ idle: () => idle });
    p.version.note({ page: 'new', game: null });
    vi.advanceTimersByTime(20000);
    expect(p.reload).not.toHaveBeenCalled();
    idle = true;
    vi.advanceTimersByTime(3000);
    p.version.check();
    vi.advanceTimersByTime(20000);
    expect(p.reload).toHaveBeenCalledTimes(1);
    expect(p.before).toHaveBeenCalledTimes(1);
  });

  it('stays when the change was taken back', () => {
    let idle = false;
    const p = page({ idle: () => idle });
    p.version.note({ page: 'new', game: null });
    p.version.note({ page: 'now', game: null });
    idle = true;
    vi.advanceTimersByTime(20000);
    expect(p.reload).not.toHaveBeenCalled();
  });

  it('plays on in a running game it has the screens for, though the lobby is newer', () => {
    const p = page({ idle: () => false });
    p.version.note({ page: 'new', game: { id: 'g1', releases: { quiz: '1.0.0-a' } } });
    vi.advanceTimersByTime(20000);
    expect(p.reload).not.toHaveBeenCalled();
  });

  it('reloads at once for a game it has in another version or not at all, but not forever', () => {
    for (const releases of [{ quiz: '1.1.0-b' }, { bluff: '1.0.0-c' }]) {
      const storage = new Map();
      const first = page({ idle: () => false, storage });
      first.version.note({ page: 'now', game: { id: 'g1', releases } });
      expect(first.reload).toHaveBeenCalledTimes(1);
      const again = page({ idle: () => false, storage });
      again.version.note({ page: 'now', game: { id: 'g1', releases } });
      expect(again.reload).not.toHaveBeenCalled();
      again.version.note({ page: 'now', game: { id: 'g2', releases } });
      expect(again.reload).toHaveBeenCalledTimes(1);
    }
  });

  it('knows an idle lobby', () => {
    const { SH } = page();
    const idle = { gameRunning: false, starting: false, countdown: null, gameSuggestions: {} };
    expect(SH.lobbyIsIdle(idle)).toBe(true);
    expect(SH.lobbyIsIdle(null)).toBe(false);
    for (const busy of [{ gameRunning: true }, { starting: true }, { countdown: {} }, { votingActive: true }, { pot: {} }, { gameSuggestions: { p: 'quiz' } }]) {
      expect(SH.lobbyIsIdle({ ...idle, ...busy })).toBe(false);
    }
  });
});
