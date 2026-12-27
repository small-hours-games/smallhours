import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { listGames, publicGames } from '../../src/games/registry.js';

const page = readFileSync('public/index.html', 'utf8');

describe('the front page', () => {
  it('draws its games from the live list instead of naming them by hand', () => {
    expect(page).toContain("fetch('/api/games')");
    expect(page).toContain('<script src="/js/games.js"></script>');
  });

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

  it('only shows pictures that exist', () => {
    const pictures = [...page.matchAll(/src="(\/characters\/[^"]+)"/g)].map(m => m[1]);
    expect(pictures.length).toBeGreaterThan(10);
    expect(pictures.filter(p => !existsSync('public' + p))).toEqual([]);
  });

  it('gives no player a host role', () => {
    expect(page).not.toMatch(/Host ·/);
  });
});
