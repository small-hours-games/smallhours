import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const host = read('public/host.html');

// The part of the shell that ends a game, run against a tiny page.
function shell({ immersive }) {
  const from = host.indexOf('    let pendingLeave = null;');
  const src = host.slice(from, host.indexOf('    // --- Chat ---', from));
  const timers = [];
  const calls = { leave: 0, toast: 0, confetti: 0 };
  const classes = new Set(['in-game', 'game-immersive']);
  const el = { style: {} };
  const env = {
    SH: { game: type => (type ? { immersive, onLeave: () => { calls.leave += 1; } } : null) },
    state: { gameType: 'x', playerNames: { a: 'Ann' } },
    document: { getElementById: () => el, body: { classList: { remove: (...c) => c.forEach(x => classes.delete(x)) } } },
    gameMusic: { setActive() {} }, lobbyMusic: { setActive() {} }, mascotDuel: null,
    showToast: () => { calls.toast += 1; }, spawnConfetti: () => { calls.confetti += 1; },
    placePartyChat() {}, reloadIfIdle() {}, setTimeout: fn => timers.push(fn),
  };
  const api = new Function(...Object.keys(env), `${src}\nreturn { returnToLobby, flushPendingLeave };`)(...Object.values(env));
  return { ...api, calls, classes, runTimers: () => timers.splice(0).forEach(fn => fn()) };
}

describe('immersive games in the TV shell', () => {
  it('keeps an immersive game running while it shows the winner, then stops it once', () => {
    const s = shell({ immersive: true });
    s.returnToLobby({ phase: 'finished', winner: 'a' });
    s.returnToLobby({ phase: 'finished', winner: 'a' }); // the server sends the end twice
    expect(s.calls).toEqual({ leave: 0, toast: 0, confetti: 0 });
    s.runTimers();
    expect(s.calls.leave).toBe(1);
    expect(s.classes.size).toBe(0);
  });

  it('stops an immersive game at once when something else starts or the room goes to the lobby', () => {
    const s = shell({ immersive: true });
    s.returnToLobby({ phase: 'finished', winner: 'a' });
    s.returnToLobby({ phase: 'lobby' });
    expect(s.calls.leave).toBeGreaterThanOrEqual(1);
    expect(s.classes.size).toBe(0);
  });

  it('leaves other games as they were: stopped at once, with toast and confetti', () => {
    const s = shell({ immersive: false });
    s.returnToLobby({ phase: 'finished', winner: 'a' });
    expect(s.calls).toEqual({ leave: 1, toast: 1, confetti: 1 });
  });

  it('hides everything around the picture but still shows a lost connection', () => {
    const css = read('public/css/host.css');
    expect(css).toContain('body.game-immersive > header');
    expect(css).toContain('body.game-immersive .scoreboard-panel');
    expect(css).toContain('body.game-immersive .connection-status.connected');
    expect(css).not.toMatch(/body\.game-immersive \.connection-status(\.disconnected|\.reconnecting)? \{[^}]*display: none/);
  });
});
