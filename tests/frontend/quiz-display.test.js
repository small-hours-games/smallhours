// The quiz on the TV (games/quiz-trivia/client/tv.js), played with the real rules: what is shown when.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { tvPage } from './quiz-tv-page.js';
import { getHostView } from '../../src/transport/host-view.js';
import { quizEngine } from '../../src/games/quiz-engine.js';

const LENGTH = { countdown: 5, question: 15, locked: 1, reveal: 7.5, between: 5 };
const names = { p1: 'Ann', p2: 'Bob', p3: 'Cy' };
const questions = (n, more = {}) => Array.from({ length: n }, (_, i) => ({
  id: 'q' + i, question: 'Question number ' + i, correct_answer: 'right', incorrect_answers: ['w1', 'w2', 'w3'], category: 'General', difficulty: 'easy', ...more,
}));

/** A room with a TV: every action sends the state, as the server does. */
function room({ players = ['p1', 'p2', 'p3'], n = 4, config = {}, more, ...page } = {}) {
  const tv = tvPage({ names, ...page });
  let state = quizEngine.setup({ players, config: { questions: questions(n, more), ...config } }), since = Date.now();
  const message = () => {
    const end = quizEngine.endIf(state);
    if (end) return { type: 'GAME_STATE', phase: 'finished', ...end, playerNames: names };
    const total = LENGTH[state.phase];
    return { ...getHostView({ definition: { ...quizEngine, privateKeys: ['hasAnswered', 'selectedAnswer', 'eliminatedAnswers'] }, state }, 'p1'), timeLeft: Math.max(0, total - (Date.now() - since) / 1000), timeTotal: total };
  };
  const show = () => tv.render(message());
  const r = {
    tv, show, message, state: () => state,
    act(type, payload) { const was = state.phase; state = quizEngine.actions[type](state, payload).state; if (state.phase !== was) since = Date.now(); show(); return r; },
    answer: (playerId, answerId = 'right', powerupType) => r.act('answer', { playerId, answerId, powerupType }),
    next() { vi.advanceTimersByTime(LENGTH[state.phase] * 1000 - (Date.now() - since)); return r.act('timerExpired', { phase: state.phase }); },
    wait(ms) { vi.advanceTimersByTime(ms); return r; },
    card: text => tv.has('qs-card').find(c => c.one('qs-card-text').textContent === text),
    score: id => tv.has('qs-seat').find(s => s.attrs['data-player-id'] === id).one('qs-score').textContent,
    status: () => tv.has('qs-status')[0].shown(),
  };
  show();
  return r;
}
const text = r => r.tv.root.shown();
const only = (r, name) => r.tv.sounds.filter(s => s === name).length;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1000000); });
afterEach(() => vi.useRealTimers());

describe('the opening', () => {
  it('explains the rules in three lines, and in one for a classic game', () => {
    const lines = r => r.tv.has('qs-open-line').length;
    expect(lines(room())).toBe(3);
    expect(lines(room({ n: 2 }))).toBe(2);
    const classic = room({ config: { classic: true } });
    expect(lines(classic)).toBe(1);
    expect(text(classic)).not.toMatch(/row|double/);
  });
});

describe('the question', () => {
  it('shows progress, category, clock and the answers with their letters, and nothing about what is right', () => {
    const r = room().next();
    expect(text(r)).toMatch(/Question 1 of 4/);
    expect(text(r)).toMatch(/General/);
    expect(r.tv.has('qs-secs')[0].textContent).toBe('15');
    expect(r.tv.has('qs-badge').map(b => b.textContent.trim())).toEqual(['A', 'B', 'C', 'D']);
    r.answer('p1').answer('p2', 'w1', 'double');
    expect(r.tv.classes).not.toContain('is-right');
    expect(r.tv.has('qs-chip')).toHaveLength(0);
    expect(r.tv.has('is-right').length + r.tv.has('is-wrong').length).toBe(0);
    // Who has answered is seen on the podium.
    expect(r.tv.has('is-locked').map(s => s.attrs['data-player-id'])).toEqual(['p1', 'p2']);
    expect(r.tv.has('qs-tag').map(t => t.textContent)).toEqual(['×2']);
    expect(only(r, 'lock')).toBe(2);
  });

  it('keeps its elements, and says when everybody has answered', () => {
    const r = room().next(), cards = r.tv.has('qs-card');
    r.answer('p1').answer('p2').answer('p3');
    expect(r.message().phase).toBe('locked');
    expect(r.tv.has('qs-card')).toEqual(cards);
    expect(r.status()).toBe('Everyone has answered');
    r.show();
    expect(only(r, 'lock')).toBe(3);
  });

  it('makes no noise about answers that were there when the page loaded', () => {
    const r = room().next();
    r.answer('p1');
    r.tv.game.onLeave();
    r.tv.sounds.length = 0;
    r.show();
    expect(r.tv.has('is-locked')).toHaveLength(1);
    expect(only(r, 'lock')).toBe(0);
  });
});

describe('the reveal', () => {
  const played = o => { const r = room(o).next(); r.wait(2000).answer('p1').wait(1000).answer('p2').answer('p3', 'w1'); return r.next(); };

  it('goes in steps: wrong cards, the right one, who took what, then the points', () => {
    const r = played();
    expect(r.tv.has('is-right')).toHaveLength(0);
    expect(r.score('p1')).toBe('0');
    r.wait(700);
    expect(r.tv.has('is-wrong')).toHaveLength(1);
    r.wait(800);
    expect(r.tv.has('is-wrong')).toHaveLength(3);
    expect(r.tv.has('is-right')).toEqual([r.card('right')]);
    expect(r.tv.has('qs-chip')).toHaveLength(0);
    r.wait(500);
    expect(r.card('right').all('qs-chip')).toHaveLength(2);
    expect(r.card('w1').all('qs-chip')).toHaveLength(1);
    expect(r.score('p1')).toBe('0');
    r.show();   // a message in between does not give the points away
    expect(r.score('p1')).toBe('0');
    r.wait(2500);
    const points = r.message().roundResults;
    expect(r.score('p1')).toBe(String(points.p1.points));
    expect(r.card('right').all('is-fastest')).toHaveLength(1);
    expect(r.status()).toBe('Ann was fastest: 2.0 s');
    expect(r.card('w1').one('qs-chip-points').shown()).toBe('');
  });

  it('plays every effect once, however often the state comes', () => {
    const r = played();
    for (let i = 0; i < 12; i++) { r.wait(500); r.show(); }
    expect(['drum', 'wrong', 'right', 'points'].map(s => only(r, s))).toEqual([1, 3, 1, 1]);
  });

  it('draws the end state at once and in silence for a page that loads late', () => {
    const r = played();
    r.wait(5500);
    r.tv.game.onLeave();
    r.tv.sounds.length = 0;
    r.show();
    expect(r.tv.has('is-right')).toHaveLength(1);
    expect(r.tv.has('qs-chip')).toHaveLength(3);
    expect(r.score('p1')).toBe(String(r.message().scores.p1));
    expect(r.tv.sounds).toEqual([]);
  });

  it('says so when nobody knew', () => {
    const r = room().next().answer('p1', 'w1').next();
    r.wait(4000);
    expect(r.status()).toBe('Nobody got this one');
    expect(only(r, 'points')).toBe(0);
  });

  it('shows the streak bonus, and never in a classic game', () => {
    const three = config => {
      const r = room({ n: 5, config });
      for (let i = 0; i < 3; i++) { if (r.message().phase !== 'question') r.next(); r.answer('p1').answer('p2', 'w1'); if (config) r.next(); else r.answer('p3', 'w1').next(); if (i < 2) r.next(); }
      return r.wait(4500);
    };
    const r = three();
    expect(r.status()).toBe('Ann: 3 in a row gives 100 extra');
    expect(only(r, 'streak')).toBe(1);
    expect(r.tv.has('is-hot')).toHaveLength(1);
    const classic = three({ classic: true });
    expect(classic.tv.has('qs-fire').every(f => f.hidden)).toBe(true);
    expect(only(classic, 'streak')).toBe(0);
  });

  it('shows the picture only after the answer, with its caption, and not for a song', () => {
    const more = { image: 'https://upload.wikimedia.org/pic.jpg', imageCaption: 'A <b>picture</b>' };
    const r = room({ more }).next();
    expect(r.tv.has('qs-picture')).toHaveLength(0);
    r.answer('p1').next();
    expect(r.tv.has('qs-picture')).toHaveLength(0);
    r.wait(3600);
    expect(r.tv.has('qs-picture')[0].children[0].src).toBe(more.image);
    expect(r.tv.has('qs-caption')[0].textContent).toBe(more.imageCaption);
    r.show();
    expect(r.tv.has('qs-picture')).toHaveLength(1);
    r.next().next();
    expect(r.tv.has('qs-picture')).toHaveLength(0);
    const song = room({ gameType: 'music-quiz', more: { ...more, media: { preview: 's.mp3', title: 'T', artist: 'A' } } }).next().answer('p1').next();
    expect(song.wait(5000).tv.has('qs-picture')).toHaveLength(0);
  });

  it('pops up each reaction once', () => {
    const r = played();
    r.act('react', { playerId: 'p2', reaction: 3 });
    r.show();
    expect(r.tv.has('qs-react').map(e => e.textContent)).toEqual(['🔥']);
    r.act('react', { playerId: 'p1', reaction: 0 });
    expect(r.tv.has('qs-react').map(e => e.textContent)).toEqual(['🔥', '😂']);
  });
});

describe('the strip', () => {
  const strip = r => r.tv.has('qs-strip')[0];
  const isIn = r => strip(r).classList.contains('is-in');
  const play = (r, right, wrong) => { for (const id of right) r.answer(id).wait(300); for (const id of wrong) r.answer(id, 'w1'); return r.next(); };

  it('comes after the points, once, and leaves before the next question comes straight on', () => {
    const r = room({ n: 10 }).next();
    play(r, ['p2', 'p1'], ['p3']).wait(4900);
    expect(isIn(r)).toBe(false);
    r.wait(200); r.show();
    expect(isIn(r)).toBe(true);
    expect(strip(r).all('qs-strip-one')).toHaveLength(2);   // nobody with 0 points is in the top three
    expect(strip(r).one('qs-strip-news').textContent).toMatch(/^Only \d+ points between Bob and Ann$/);
    expect(only(r, 'climb')).toBe(1);
    r.wait(2200);
    expect(isIn(r)).toBe(false);
    r.next();
    expect(r.message()).toMatchObject({ phase: 'question', currentQuestion: 1 });
    expect(r.tv.has('is-right').length + r.tv.has('is-locked').length + r.tv.has('qs-chip').length).toBe(0);
    expect(r.status()).toBe('');
  });

  it('tells who takes the lead', () => {
    const r = room({ n: 10 }).next();
    play(r, ['p1'], ['p2', 'p3']).next();
    play(r, ['p2'], ['p1', 'p3']).next();
    play(r, ['p2'], ['p1', 'p3']).wait(5200);
    expect(strip(r).one('qs-strip-news').textContent).toMatch(/^Bob (takes the lead|leads by \d+ points)$/);
  });

  it('stays away when nobody has points, before the standings and for a page that comes late', () => {
    const none = room({ n: 10 }).next().next().wait(5200);
    expect(isIn(none)).toBe(false);
    const last = room({ n: 2 }).next().answer('p1').next().wait(5200);
    expect(isIn(last)).toBe(false);
  });

  it('counts right answers for a lone player', () => {
    const r = room({ players: ['p1'], n: 10 }).next().answer('p1').next().wait(5200);
    expect(strip(r).one('qs-strip-news').textContent).toBe('1/1 right so far');
  });
});

describe('between two questions', () => {
  it('climbs from the old places to the new ones', () => {
    const r = room({ n: 2 }).next().answer('p3').next().next();
    expect(text(r)).toMatch(/Next: question 2 of 2/);
    r.wait(2500);
    const first = r.tv.has('qs-row').find(row => row.classList.contains('is-first') && row.one('qs-row-name').textContent === 'Cy');
    expect(first.one('qs-row-score').textContent).toBe(String(r.message().scores.p3));
    expect(only(r, 'climb')).toBe(1);
  });

  it('announces the last question once, and marks it', () => {
    const r = room({ n: 3 }).next().next().next().next().next();
    expect(r.message()).toMatchObject({ phase: 'between', finalQuestion: true });
    r.wait(3000); r.show();
    expect(r.tv.has('qs-big')[0].shown()).toMatch(/Last question.*Counts double/);
    expect(only(r, 'final')).toBe(1);
    r.next();
    expect(r.tv.has('qs-hot')[0].shown()).toBe('Counts double');
  });

  it('shows a lone player their score and how many were right, not a table', () => {
    const r = room({ players: ['p1'], n: 2 }).next().answer('p1').next().next();
    r.wait(2000);
    expect(r.tv.has('qs-row')).toHaveLength(0);
    expect(r.tv.has('qs-solo')[0].shown()).toMatch(/Ann .*1\/1 right so far.*1 right in a row/);
    // Also after a reload: the server counts.
    r.tv.game.onLeave();
    r.show();
    expect(r.tv.has('qs-solo')[0].shown()).toMatch(/1\/1 right so far/);
  });

  it('greys out who gave up and puts them last', () => {
    const r = room({ n: 2 }).next().answer('p1').act('forfeit', { playerId: 'p1' });
    expect(r.tv.has('is-out').map(s => s.attrs['data-player-id'])).toEqual(['p1']);
    r.next().next();
    r.wait(2500);
    const out = r.tv.has('qs-row').find(row => row.classList.contains('is-out'));
    expect(out.one('qs-row-place').textContent).toBe('3');
    expect(out.one('qs-row-gap').textContent).toBe('');
  });
});

describe('the end', () => {
  const play = o => { const r = room({ n: 1, ...o }).next().answer('p1').next(); return r.next(); };

  it('gives the ending everything, once', () => {
    const r = play({ ending: true });
    r.show();
    expect(r.tv.ended).toHaveLength(1);
    expect(r.tv.ended[0]).toMatchObject({ colour: '#38bdf8', names });
  });

  it('waits for the message with the awards, which comes second', () => {
    const r = room({ n: 1, ending: true }).next().answer('p1').next();
    const { awards, results, winner, totalQuestions, ...first } = (r.next(), r.message());
    const late = room({ n: 1, ending: true }).next().answer('p1').next();
    late.tv.render(first);
    expect(late.tv.ended).toHaveLength(0);
    late.tv.render({ ...first, awards, results, winner, totalQuestions });
    expect(late.tv.ended).toHaveLength(1);
    expect(late.tv.ended[0]).toMatchObject({ results: { p1: { right: 1 } } });
    // It never comes: the end is shown all the same.
    const alone = room({ n: 1, ending: true }).next().answer('p1').next();
    alone.tv.render(first);
    alone.wait(1600);
    expect(alone.tv.ended).toHaveLength(1);
  });

  it('names the winner without the ending, and after a surrender', () => {
    expect(text(play())).toMatch(/Ann wins/);
    const r = room({ players: ['p1', 'p2'], ending: true }).next().answer('p1').next();
    r.tv.render({ phase: 'finished', winner: 'p2', surrenderedBy: 'p1', playerNames: names });
    expect(r.tv.ended[0].scores).toEqual(r.message().scores);
    expect(r.tv.ended[0].out).toEqual(['p1']);
  });

  it('leaves nothing behind, so that the next game starts clean', () => {
    const r = play({ ending: true, record: true, gameType: 'music-quiz', more: { media: { preview: 's.mp3' } } });
    r.tv.game.onLeave();
    expect(r.tv.ended.at(-1)).toBe('gone');
    expect(r.tv.records[0].synced.at(-1)).toBe('gone');
    expect(r.tv.root.children).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    const again = quizEngine.setup({ players: ['p1'], config: { questions: questions(3) } });
    r.tv.render({ ...quizEngine.view(again, 'p1'), timeLeft: 5, timeTotal: 5 });
    expect(r.tv.has('qs-open-line')).toHaveLength(3);
  });

  it('stops every timer in the middle of any phase', () => {
    for (const steps of [0, 1, 2, 3]) {
      const r = room();
      for (let i = 0; i < steps; i++) r.next();
      r.wait(300);
      r.tv.game.onLeave();
      expect(vi.getTimerCount(), 'after ' + steps).toBe(0);
    }
  });
});

describe('Music Quiz', () => {
  const more = { media: { preview: 'song.mp3', title: 'Title', artist: 'Artist' } };

  it('plays the song through question and lock, and gives the record every state', () => {
    const r = room({ gameType: 'music-quiz', record: true, more, n: 2 }).next();
    r.answer('p1').answer('p2').answer('p3');
    expect(r.tv.songs).toHaveLength(1);
    expect(r.tv.songs[0].playing).toBe(true);
    expect(r.tv.has('qs-media')[0].children).toEqual([r.tv.records[0].el]);
    r.next().next();
    expect(r.tv.songs[0].playing).toBe(false);
    expect(r.tv.records[0].synced).toEqual(['question', 'question', 'question', 'locked', 'reveal', 'between']);
  });

  it('works without the record', () => {
    const r = room({ gameType: 'music-quiz', more }).next();
    expect(r.tv.has('qs-card')).toHaveLength(4);
  });

  it('offers one button when the browser refuses to play', async () => {
    const r = room({ gameType: 'music-quiz', more });
    r.tv.context.Audio.prototype.play = () => Promise.reject(new Error('blocked'));
    r.next();
    await Promise.resolve(); await Promise.resolve();
    expect(r.tv.body.children.map(b => b.id)).toEqual(['soundUnlock']);
    r.tv.body.children[0].onclick();
    expect(r.tv.body.children).toHaveLength(0);
  });
});

describe('the contract with the TV page', () => {
  it('fills the TV, stays ten seconds at the end and gets every phase spoken', () => {
    const r = room({ n: 2 });
    expect(r.tv.game).toMatchObject({ immersive: true, endMs: 10000, figures: 'portraits' });
    r.next().answer('p1').answer('p2').answer('p3').next().next();
    expect(r.tv.narrated).toEqual(['countdown', 'question', 'question', 'question', 'locked', 'reveal', 'between']);
  });
});
