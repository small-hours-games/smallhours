// Music Quiz borrows the quiz's screens, and its settings must work without them.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const LIB = { quiz: 'games/quiz-trivia/client/lib/options.js', music: 'games/quiz-music/client/lib/options.js' };

/** A page with these scripts, in this order. `aliases` as src/games/client.js writes them. */
function page(files, aliases = []) {
  const waiting = [];
  const document = { addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') waiting.push(fn); } };
  const code = ['public/js/game-api.js', ...files].map(f => (f.startsWith('SH.') ? f : read(f))).join('\n;');
  const SH = new Function('SH_DYNAMIC_ALIASES', 'document', 'tr', `${code}\n;return SH;`)(aliases, document, (t, v = {}) => t.replace(/\{(\w+)\}/g, (_, k) => v[k]));
  waiting.forEach(fn => fn());
  return SH;
}

describe('Music Quiz on the pages', () => {
  it.each(['phone', 'tv'])('has the quiz screen on the %s also when Quiz is hidden and loads last', screen => {
    const quiz = "SH.registerGame('quiz', { section: 'quizSection' });", music = `games/quiz-music/client/${screen}.js`;
    expect(page([quiz, music]).game('music-quiz').section).toBe('quizSection');
    expect(page([music, quiz]).game('music-quiz').section).toBe('quizSection');
    const without = page([music]);   // the lobby's page: every game there can be asked something
    expect(without.game('music-quiz')).toBeNull();
    without.eachGame(game => game.onMute?.(true));
  });

  it('has its settings without the quiz', () => {
    const [group] = page([LIB.music]).optionsOf(['music-quiz', 'quiz-music'], { questionCount: 15 });
    expect(group).toMatchObject({ key: 'questionCount', value: 15 });
  });

  it('lets a quiz made over the API keep its own length', () => {
    const SH = page([LIB.quiz, LIB.music], [{ id: 'pub-quiz', base: 'quiz' }, { id: 'quiz-trivia', base: 'quiz' }, { id: 'quiz', base: 'quiz-trivia' }]);
    expect(SH.optionsOf(['quiz', 'quiz-trivia'])).toHaveLength(1);
    expect(SH.optionsOf(['pub-quiz'])).toEqual([]);
  });
});
