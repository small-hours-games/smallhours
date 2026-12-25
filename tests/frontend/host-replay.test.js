import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';

// The part of the TV page that ends a game, run with a stand-in page.
const html = readFileSync(new URL('../../public/host.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('    let pendingLeave = null;'), html.indexOf('    // --- Chat ---'));
const start = /if \(lobbyTimer\) clearGameScreen\(\);/.exec(html)[0];

function page() {
  const els = {};
  const el = id => (els[id] ??= { style: {}, innerHTML: '' });
  const onLeave = vi.fn(), state = { gameType: 'runner' };
  const document = { getElementById: el, body: { classList: { remove: vi.fn() } } };
  const api = new Function('document', 'state', 'SH', 'gameMusic', 'lobbyMusic', 'mascotDuel', 'placePartyChat', 'reloadIfIdle', 'showToast', 'spawnConfetti',
    `${code}; return { returnToLobby, startNext() { ${start} } };`)(document, state, { game: () => ({ immersive: true, onLeave }) },
    { setActive() {} }, { setActive() {} }, null, () => {}, () => {}, () => {}, () => {});
  el('gameContent').innerHTML = '<div class="rn-tv"></div>';
  return { ...api, content: el('gameContent'), state, onLeave };
}

describe('the TV after a game', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('shows the winner for four seconds, then leaves nothing of the game on the page', () => {
    const p = page();
    p.returnToLobby({ phase: 'finished', winner: 'bot_1' });
    p.returnToLobby({ phase: 'finished', winner: 'bot_1' });
    expect(p.content.innerHTML).toContain('rn-tv');
    vi.advanceTimersByTime(4000);
    expect(p.content.innerHTML).toBe('');
    expect(p.state.gameType).toBeNull();
    expect(p.onLeave).toHaveBeenCalledOnce();
  });

  it('is not thrown out of a new game that starts before that', () => {
    const p = page();
    p.returnToLobby({ phase: 'finished', winner: 'bot_1' });
    p.startNext();
    expect(p.content.innerHTML).toBe('');
    expect(p.onLeave).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(10000);
    expect(p.state.gameType).toBe('runner');
  });

  it('is cleared when people leave a game early', () => {
    const p = page();
    p.returnToLobby({ phase: 'lobby' });
    expect(p.content.innerHTML).toBe('');
    expect(p.onLeave).toHaveBeenCalledOnce();
  });
});
