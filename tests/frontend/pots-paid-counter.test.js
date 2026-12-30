import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// pots.js is a page script, so take only the part that builds a room's HTML.
const script = readFileSync(new URL('../../public/js/pots.js', import.meta.url), 'utf8');
const source = script.slice(script.indexOf('const MEDALS'), script.indexOf('function renderHistory'));
const renderRoom = new Function('HOST_MODE', `${source}\nreturn renderRoom;`)(false);

function room(players) {
  return renderRoom({
    code: 'ABCD',
    status: 'collecting',
    gameType: 'quiz',
    stake: 20,
    bankPct: 5,
    potSize: 40,
    minPlayers: 3,
    payee: '0701234567',
    players: players.map((p, i) => ({ playerId: `p${i}`, username: `Player ${i}`, avatar: '', swish: '070', ...p })),
  });
}

describe('pot room paid counter', () => {
  it('keeps a disconnected paid player in the total', () => {
    expect(room([
      { connected: true, paid: true },
      { connected: true, paid: false },
      { connected: false, paid: true },
    ])).toContain('2 of 3 paid');
  });

  it('never shows more paid players than the total', () => {
    expect(room([
      { connected: true, paid: true },
      { connected: true, paid: true },
      { connected: false, paid: true },
    ])).toContain('3 of 3 paid');
  });

  it('leaves out a disconnected player who has not paid', () => {
    expect(room([
      { connected: true, paid: true },
      { connected: false, paid: false },
    ])).toContain('1 of 1 paid');
  });
});
