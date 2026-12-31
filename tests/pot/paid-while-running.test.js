import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { PotStore } from '../../src/pot/store.js';
import { makePotRoom, newPotRound, registerSwish, setPotPaid, settlePot, startPotGame } from '../../src/pot/pot-room.js';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');

describe('a stake paid by Swish while a pot game runs', () => {
  it('counts as paid in the next round, stored on the new pot', () => {
    const store = new PotStore(new DatabaseSync(':memory:'), randomBytes(32));
    const room = { code: 'ABCD', players: new Map(), game: null, stateVersion: 0 };
    makePotRoom(room, { stake: 50, bankPct: 0, gameType: 'quiz', payee: '0701234567' }, { createdBy: 'admin' }, store);

    const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
    ids.forEach((id, i) => {
      room.players.set(id, { username: `Player ${i + 1}`, avatar: '🦊', connected: true, ready: false });
      expect(registerSwish(room, id, `phone-key-0123456789-${id}`, `070123456${i + 1}`, store).ok).toBe(true);
    });
    const four = ids.slice(0, 4);
    for (const id of four) expect(setPotPaid(room, id, true, store).ok).toBe(true);

    startPotGame(room, store);
    expect(setPotPaid(room, 'p5', true, store, { bySwish: true }).ok).toBe(true);
    room.pot.entries.get('p5').swishRef = 'REF5';
    settlePot(room, { scores: { p1: 400, p2: 300, p3: 200, p4: 100 } }, store);
    expect(room.pot.result.pot).toBe(200);

    const oldPotId = room.pot.id;
    const setPaid = vi.spyOn(store, 'setPaid');
    expect(newPotRound(room, store)).toEqual({ ok: true });

    const late = room.pot.entries.get('p5');
    expect(late.paid).toBe(true);
    expect(late.swishRef).toBe('REF5');
    for (const id of four) expect(room.pot.entries.get(id).paid).toBe(false);

    expect(room.pot.id).not.toBe(oldPotId);
    expect(setPaid).toHaveBeenCalledTimes(1);
    expect(setPaid).toHaveBeenCalledWith(room.pot.id, expect.objectContaining({ playerId: late.potPlayerId, paid: true }));
  });
});
