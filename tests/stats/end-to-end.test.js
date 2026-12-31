// Whole games in real rooms, through the real sender, to the real stats service: what the admin pages will be
// told must be what happened, counted here on its own. The service is also away for a while in the middle.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nextBotAction } from '../../src/engine/bots/index.js';
import { applyGameAction, handleSurrender } from '../../src/transport/handlers/game.js';
import { getGame } from '../../src/games/registry.js';
import { RoomManager } from '../../src/session/manager.js';
import { startStats } from '../../src/stats/index.js';
import { startService, TOKEN } from '../stats-service/help.js';
import { checkEnd, processAction } from '../../src/engine/engine.js';

let service, stats, manager;
const ctx = { broadcastToRoom() {}, sendToPlayer() {}, roomGameTypes: new Map(), schedulePhaseTimer() {}, getPlayerNames: () => ({}) };
const from = '2026-01-01', to = '2099-12-31';
const ask = (page, more = '') => service.get(`/v1/${page}?from=${from}&to=${to}${more}`);
const arrived = async n => {
  for (let i = 0; i < 200 && (await service.get('/v1/status')).records < n; i++) await new Promise(r => setTimeout(r, 25));
  expect((await service.get('/v1/status')).records).toBe(n);
};

beforeEach(async () => {
  service = await startService({ now: Date.now() });
  stats = startStats({ env: { STATS_URL: service.url, STATS_TOKEN: TOKEN }, file: null, soonMs: 5, retryMs: 20 });
  manager = new RoomManager();
});
afterEach(async () => {
  await stats.close();
  manager.destroy();
  await service.stop();
});

/** One person, played by the game's own robot, against robots. Stops after `moves` moves when given. */
async function solo(game, config = {}, moves = Infinity) {
  const room = manager.createRoom();
  const { player } = room.addPlayer('Xylofonia');
  const id = player?.id ?? [...room.players.keys()][0];
  await room.startGame(game, config);
  const seats = [id, ...room.bots.map(b => b.playerId)];
  let count = 0, result = null;
  while (room.game && count < moves) {
    let action = nextBotAction(room.game.definition, room.game.state, seats);
    if (!action && room.game.state.phase === 'scoring') action = { type: 'nextHand', playerId: id };
    if (!action) throw new Error(`${game}: no move in ${room.game.state.phase}`);
    result = checkEnd(processAction(room.game, action).game);   // the room lets go of a finished game at once
    applyGameAction(room, action, ctx);
    count += 1;
  }
  return { room, id, count, result };
}

describe('from a room to the admin pages', () => {
  it('robots win and lose exactly as often as the pages say, and Palace counts its moves right', async () => {
    const seen = { [getGame('shithead').id]: [0, 0], [getGame('sjuan').id]: [0, 0] };
    for (let i = 0; i < 6; i++) {
      for (const game of Object.keys(seen)) {
        const { id, result } = await solo(game);
        const best = result.winner ?? Object.entries(result.scores).sort((a, b) => b[1] - a[1])[0][0];
        seen[game][best === id ? 0 : 1] += 1;
      }
    }
    await arrived(12);
    const { robots } = await ask('computer');
    for (const [game, [won, lost]] of Object.entries(seen)) {
      const rows = robots.filter(r => r.game === game);
      const list = (await ask('games', `&game=${game}`)).rows;
      expect(list).toHaveLength(6);
      expect(list.filter(r => r.result === 'won')).toHaveLength(won);
      expect(list.filter(r => r.result === 'lost')).toHaveLength(lost);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.reduce((n, r) => n + r.gaveUp, 0)).toBe(0);
    }
    const summary = await ask('summary');
    expect([summary.games, summary.abandoned, summary.people]).toEqual([12, 0, 12]);
    const { facts } = await ask('facts', `&game=${getGame('shithead').id}`);
    expect(facts.find(f => f.key === 'turns').count).toBe(6);
  });

  it('giving up is neither won nor lost', async () => {
    const { room, id } = await solo('gin-rummy', {}, 5);
    handleSurrender({}, { role: 'player', playerId: id }, room, {}, ctx);
    await arrived(1);
    const [row] = (await ask('games')).rows;
    expect([row.end, row.result]).toEqual(['gave-up', 'gave-up']);
    expect((await ask('computer')).robots).toMatchObject([{ game: getGame('gin-rummy').id, games: 1, won: 0, lost: 0, gaveUp: 1 }]);
    expect((await ask('summary')).abandoned).toBe(1);
  });

  it('no name or room code is stored, whatever the service is asked', async () => {
    const { room } = await solo('shithead');
    await arrived(1);
    const [{ id }] = (await ask('games')).rows;
    const whole = JSON.stringify(await service.get(`/v1/games/${id}`));
    expect(whole).not.toMatch(/Xylofonia|player_|bot_\d/);
    expect(whole).not.toContain(`"${room.code}"`);
  });

  it('games go on while the service is away, and arrive when it is back', async () => {
    const { port } = service;
    await service.stop();
    for (let i = 0; i < 3; i++) await solo('shithead');
    await new Promise(r => setTimeout(r, 60));
    expect(stats.waiting()).toBe(3);
    service = await startService({ now: Date.now(), port });
    await arrived(3);
    expect(stats.waiting()).toBe(0);
    expect(Object.keys(await service.get('/v1/catalog')).length).toBeGreaterThan(0);
  });
});
