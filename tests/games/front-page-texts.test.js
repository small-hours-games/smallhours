// What the website's front page (web/) shows about each game comes from the games: see /api/games.
import { describe, it, expect } from 'vitest';
import { listGames, publicGames } from '../../src/games/registry.js';

describe('the games on the front page', () => {
  it('has a short, calm text for every game with a lobby picture', () => {
    const games = listGames().filter(g => g.hasLobbyTile);
    expect(games.length).toBeGreaterThan(10);
    for (const g of games) {
      expect(g.about, g.id).toBeTruthy();
      expect(g.about.length, g.id).toBeLessThanOrEqual(95);
      expect(g.about, g.id).not.toContain('!');
    }
    expect(publicGames().find(g => g.type === 'quiz').about).toBeTruthy();
  });

  it('say that one person can race the robots, without a choice of robots in the lobby', () => {
    const racing = listGames().find(g => g.id === 'arcade-racing');
    const [shown] = publicGames([{ ...racing, id: 'racing-shown', aliases: [], hidden: false }]);
    expect(shown.robots).toBe(true);
    expect(shown.aiMax).toBeUndefined();
  });

  it('has a short, calm Swedish text for every game with a lobby picture', () => {
    for (const g of listGames().filter(x => x.hasLobbyTile)) {
      expect(g.aboutSv, g.id).toBeTruthy();
      expect(g.aboutSv.length, g.id).toBeLessThanOrEqual(100);
      expect(g.aboutSv, g.id).not.toContain('!');
    }
  });
});
