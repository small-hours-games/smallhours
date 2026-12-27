import { describe, it, expect, vi } from 'vitest';
import { Room } from '../../src/session/room.js';
import { handleSetRoomSettings } from '../../src/transport/handlers/settings.js';

const setup = () => {
  const room = new Room('SETT');
  const ctx = { send: vi.fn(), broadcastToRoom: vi.fn() };
  const set = (meta, msg) => handleSetRoomSettings({}, meta, room, msg, ctx);
  return { room, ctx, set };
};
const TV = { role: 'host' };

describe('Room settings', () => {
  it('starts in English with pictures', () => {
    expect(setup().room.getState()).toMatchObject({ language: 'en', simpleTiles: false });
  });

  it('lets the TV and any player change them, and tells every screen', () => {
    const { room, ctx, set } = setup();
    const { playerId } = room.addPlayer('Kim');
    set(TV, { settings: { language: 'sv' } });
    expect(ctx.broadcastToRoom.mock.calls[0][1].state).toMatchObject({ language: 'sv', simpleTiles: false });
    set({ role: 'player', playerId }, { settings: { simpleTiles: true } });
    expect(room.getState()).toMatchObject({ language: 'sv', simpleTiles: true });
  });

  it('refuses strangers and values it does not know', () => {
    const { room, ctx, set } = setup();
    set({ role: 'player' }, { settings: { language: 'sv' } });
    for (const settings of [null, 'sv', [], {}, { language: 'xx' }, { language: ['sv'] }, { simpleTiles: 'yes' }]) set(TV, { settings });
    expect(ctx.send).toHaveBeenCalledTimes(8);
    expect(ctx.broadcastToRoom).not.toHaveBeenCalled();
    expect(room.getState()).toMatchObject({ language: 'en', simpleTiles: false });
  });

  it('lets a TV bring back its old choice, but not over one made in the room', () => {
    const { room, set } = setup();
    set(TV, { settings: { language: 'sv' }, restore: true });
    expect(room.language).toBe('sv');
    set(TV, { settings: { language: 'en' } });
    set(TV, { settings: { language: 'sv' }, restore: true });
    expect(room.language).toBe('en');
  });

  it('gives the running game the room\'s language, whatever a phone put in its options', async () => {
    const { room } = setup();
    for (const n of ['A', 'B', 'C']) room.addPlayer(n);
    room.setSettings({ language: 'sv' });
    const game = await room.startGame('party-secret-agent', { language: 'en' });
    const { TOPICS_SV } = await import('../../games/party-secret-agent/words-sv.js');
    expect(Object.keys(TOPICS_SV)).toContain(game.state.schedule[0].topic);
  });
});
