import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
const source = readFileSync(new URL('../../public/host.html', import.meta.url), 'utf8');

describe('Player avatars in live scores', () => {
  it('keeps avatars attached to player IDs when score order changes', () => {
    const list = {};
    const context = {
      state: { playerAvatars: { alice: '🐸', bob: '🦊' } },
      document: { getElementById: () => list },
      escapeHtml: text => String(text),
      SH: { game: () => null },
    };
    runInNewContext(source.slice(source.indexOf('    function playerAvatarHtml('), source.indexOf('    function returnToLobby(')), context);
    context.renderScoreboard({ scores: { alice: 10, bob: 20 }, playerNames: { alice: 'Alice', bob: 'Bob' } }, 'quiz');
    expect(list.innerHTML).toContain('🐸</span> Alice');
    expect(list.innerHTML).toContain('🦊</span> Bob');
    context.renderScoreboard({ scores: { alice: 30, bob: 20 }, playerNames: { alice: 'Alice', bob: 'Bob' } }, 'quiz');
    expect(list.innerHTML).toContain('🐸</span> Alice');
    expect(list.innerHTML).toContain('🦊</span> Bob');
  });
});
