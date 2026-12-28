import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('web/public/index.html', 'utf8');

describe('the front page', () => {
  it('draws its games from the live list instead of naming them by hand', () => {
    expect(page).toContain("fetch('/api/games')");
    expect(page).toContain('<script src="/site/js/games.js"></script>');
  });

  it('says that one person can race the robots', () => {
    expect(page).toContain('g.aiMax || g.robots');
  });

  it('proves to Meta who owns the domain', () => {
    expect(page).toMatch(/<head>[\s\S]*<meta name="facebook-domain-verification" content="\w+"[\s\S]*<\/head>/);
  });

  it('gives no player a host role', () => {
    expect(page).not.toMatch(/Host ·/);
  });
});
