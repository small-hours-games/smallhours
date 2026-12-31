import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
import { answerPoints } from '../../src/games/quiz-engine.js';

const read = path => readFileSync(new URL('../../games/' + path, import.meta.url), 'utf8');
const html = read('quiz-trivia/client/phone.html');
const scripts = ['quiz-trivia/client/lib/music-fade.js', 'quiz-trivia/client/lib/quiz-ready.js', 'quiz-trivia/client/phone.js', 'quiz-music/client/phone.js'].map(read);

function makeEl(id) {
  const classes = new Set(), on = {};
  let inner = '';
  return {
    id, hidden: false, disabled: false, textContent: '', dataset: {}, style: {}, attrs: {}, writes: 0,
    get innerHTML() { return inner; },
    set innerHTML(v) { inner = v; this.writes++; },
    classList: {
      add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
      toggle: (c, force) => { if (force ?? !classes.has(c)) classes.add(c); else classes.delete(c); },
    },
    setAttribute(name, value) { this.attrs[name] = value; },
    addEventListener(type, fn) { (on[type] ||= []).push(fn); },
    emit(type) { (on[type] || []).forEach(fn => fn({})); },
    click() { if (!this.disabled && !this.hidden) this.emit('click'); },
  };
}

function phone({ storage = {}, state = {} } = {}) {
  const els = {};
  // Every id of phone.html and no other: a renamed element fails here.
  for (const [, id] of html.matchAll(/id="(\w+)"/g)) els[id] = makeEl(id);
  const worth = makeEl('quizWorthN');
  const store = initial => ({ data: { ...initial }, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } });
  const sent = [], audio = [], plugins = {}, docOn = {};
  const context = {
    Date, setInterval, clearInterval, setTimeout, clearTimeout, console,
    document: {
      getElementById: id => (id === 'quizWorthN' ? (els.quizWorth.innerHTML.includes(id) ? worth : null) : els[id] ?? null),
      addEventListener: (type, fn) => { docOn[type] = fn; }, removeEventListener: vi.fn(),
    },
    navigator: { vibrate: vi.fn() },
    localStorage: store(storage), sessionStorage: store(),
    Audio: class {
      constructor() { this.on = {}; this.pause = vi.fn(); this.play = vi.fn(() => (context.blockSound ? Promise.reject(new Error('blocked')) : Promise.resolve())); audio.push(this); }
      addEventListener(type, fn) { this.on[type] = fn; }
    },
    state: { playerId: 'me', code: 'ABCD', gameType: 'quiz', pot: null, playerNames: { me: 'Me', ann: 'Ann', bo: '<Bo>' }, gameSuggestions: {}, ...state },
    escapeHtml: t => String(t).replaceAll('<', '&lt;'),
    send: m => { sent.push(m); return true; },
    showSection: vi.fn(),
    SH: { registerGame: (id, p) => { plugins[id] = p; }, game: id => plugins[id] },
  };
  context.returnToLobby = vi.fn(() => { plugins.quiz.reset(); context.state.gameType = null; });
  scripts.forEach(js => runInNewContext(js, context));
  const base = { currentQuestion: 2, totalQuestions: 5, scores: { me: 1000, ann: 1300 }, myStreak: 0, myPowerups: { double: true, fifty: true, freeze: true }, answered: [], eliminatedAnswers: [] };
  const say = m => plugins.quiz.render({ ...base, ...m });
  const ask = m => say({ phase: 'question', question, timeLeft: 15, timeTotal: 15, hasAnswered: false, selectedAnswer: null, ...m });
  const reveal = m => say({ phase: 'reveal', question, timeLeft: 7, correctIndex: 0, correctAnswer: 'One', correctPlayers: [], roundResults: {}, playerAnswers: {}, reactions: [], ...m });
  return { els, worth, sent, audio, plugins, plugin: plugins.quiz, context, say, ask, reveal, actions: () => sent.filter(m => m.type === 'GAME_ACTION').map(m => m.action) };
}
const question = { id: 'q1', text: 'Question?', answers: ['One', 'Two', 'Three', 'Four'], category: 'History' };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('The quiz on the phone: the question', () => {
  it('locks an answer with one tap, buzzes, and takes no second one', () => {
    const p = phone();
    p.ask();
    p.els.quizAnswer1.click();
    p.els.quizAnswer1.emit('click');
    p.els.quizAnswer2.emit('click');
    expect(p.actions()).toHaveLength(1);
    expect(p.actions()[0]).toMatchObject({ type: 'answer', answerId: 'Two' });
    expect(p.context.navigator.vibrate).toHaveBeenCalledTimes(1);
    expect(p.els.quizAnswer1.attrs['aria-pressed']).toBe('true');
    expect(p.els.quizAnswer1.classList.contains('is-picked')).toBe(true);
    expect([0, 1, 2, 3].every(i => p.els['quizAnswer' + i].disabled)).toBe(true);
    expect(p.els.quizLockedTitle.textContent).toBe('Locked in');
    // Somebody else's answer came first: mine stays locked.
    p.ask({ answered: ['ann'] });
    expect(p.els.quizAnswer1.classList.contains('is-picked')).toBe(true);
  });

  it('opens again when the server refused the answer, and only then', () => {
    const p = phone();
    p.ask();
    p.els.quizAnswer0.click();
    p.ask({ ack: 'another-move' });
    expect(p.els.quizAnswer0.disabled).toBe(true);
    p.ask({ ack: p.actions()[0].moveId });
    expect(p.els.quizAnswer0.disabled).toBe(false);
  });

  it('shows the choice the server knows after a reload, and forgets it at the next question', () => {
    const p = phone();
    p.ask({ selectedAnswer: 'Three', hasAnswered: true, answered: ['me'], myPossiblePoints: { points: 870 } });
    expect(p.els.quizAnswer2.classList.contains('is-picked')).toBe(true);
    expect(p.els.quizLockedWorth.textContent).toBe('870 points if it is right');
    expect(p.els.quizLockedCount.textContent).toBe('1 of 2 have answered');
    p.ask({ currentQuestion: 3, question: { ...question, id: 'q2' } });
    expect(p.els.quizAnswer2.classList.contains('is-picked')).toBe(false);
    expect(p.els.quizAnswer2.disabled).toBe(false);
  });

  it('counts what an answer is worth like the engine', () => {
    const cases = [
      [{}, {}], [{ finalQuestion: true }, { final: true }], [{ myStreak: 3 }, { streak: 4 }], [{ myStreak: 9, finalQuestion: true }, { streak: 10, final: true }],
      [{ classic: true, myStreak: 4 }, {}],
    ];
    for (const [msg, more] of cases) {
      for (const double of [false, true]) {
        const p = phone();
        p.ask({ ...msg, timeLeft: 9 });
        if (double) p.els.quizPwDouble.click();
        expect(Number(p.worth.textContent)).toBe(answerPoints(6000, 15000, double, more).points);
        vi.advanceTimersByTime(2000);
        expect(Number(p.worth.textContent)).toBe(answerPoints(8000, 15000, double, more).points);
      }
    }
  });

  it('lets the points stand still after Freeze', () => {
    const p = phone();
    p.ask({ timeLeft: 12 });
    p.els.quizPwFreeze.click();
    p.els.quizPwFreeze.emit('click');
    expect(p.actions()).toEqual([{ type: 'useFreeze' }]);
    p.ask({ timeLeft: 12, myFrozenAt: 3, myPowerups: { double: true, fifty: true, freeze: false } });
    vi.advanceTimersByTime(5000);
    expect(Number(p.worth.textContent)).toBe(answerPoints(3000, 15000).points);
    expect(p.els.quizWorth.innerHTML).toContain('stand still');
    expect(p.els.quizPwFreezeNote.textContent).toBe('On');
  });

  it('sends Double with the answer, can take it off again, and uses 50/50 at once', () => {
    const p = phone();
    p.ask();
    p.els.quizPwDouble.click();
    expect(p.els.quizPwDouble.attrs['aria-pressed']).toBe('true');
    p.els.quizPwDouble.click();
    expect(p.els.quizPwDouble.attrs['aria-pressed']).toBe('false');
    p.els.quizPwDouble.click();
    p.els.quizPwFifty.click();
    p.ask({ eliminatedAnswers: [1, 3], myPowerups: { double: true, fifty: false, freeze: true } });
    p.els.quizAnswer1.click();
    p.els.quizAnswer0.click();
    expect(p.actions()).toMatchObject([{ type: 'useFifty' }, { type: 'answer', answerId: 'One', powerupType: 'double' }]);
  });

  it('has no Freeze and no word about streaks in a pot game', () => {
    const p = phone();
    p.ask({ classic: true, myStreak: 5, myPowerups: { double: true, fifty: true, freeze: false } });
    expect(p.els.quizPwFreeze.hidden).toBe(true);
    expect(p.els.quizPwDouble.hidden).toBe(false);
    expect(p.els.quizWorthNote.textContent).toBe('');
    p.say({ phase: 'between', classic: true, myStreak: 5 });
    expect(p.els.quizWaitStreak.textContent).toBe('');
    p.say({ phase: 'countdown', classic: true, currentQuestion: 0, timeLeft: 5 });
    expect(p.els.quizWaitStreak.textContent).toBe('');
  });

  it('lets a late joiner answer without power-ups, and a pot watcher only look', () => {
    const late = phone();
    late.ask({ scores: { ann: 0 }, myPowerups: {} });
    expect(late.els.quizPowers.hidden).toBe(true);
    late.els.quizAnswer0.click();
    expect(late.actions()).toHaveLength(1);

    const watcher = phone({ state: { pot: { status: 'running' } } });
    watcher.ask({ scores: { ann: 0 }, myPowerups: {}, classic: true });
    expect(watcher.els.quizAnswer0.disabled).toBe(true);
    watcher.els.quizAnswer0.emit('click');
    expect(watcher.actions()).toEqual([]);
    expect(watcher.els.quizLockedTitle.textContent).toBe('You are watching this round');
  });

  it('says that everyone has answered, and keeps the clock of the question', () => {
    const p = phone();
    p.ask({ timeLeft: 9 });
    p.els.quizAnswer0.click();
    p.say({ phase: 'locked', question, timeLeft: 1, timeTotal: 1, selectedAnswer: 'One', hasAnswered: true, answered: ['me', 'ann'] });
    vi.advanceTimersByTime(900);
    expect(p.els.quizLockedTitle.textContent).toBe('Everyone has answered');
    expect(p.els.quizClock.textContent).toBe('9');
    expect(p.els.quizPlay.hidden).toBe(false);
  });

  it('writes no HTML again when another player answers', () => {
    const p = phone();
    p.ask();
    const writes = () => Object.values(p.els).reduce((n, el) => n + el.writes, 0);
    const before = writes();
    p.ask({ answered: ['ann'], timeLeft: 13 });
    p.plugin.redraw();
    expect(writes()).toBe(before);
  });
});

describe('The quiz on the phone: the reveal and between', () => {
  const mine = { points: 3780, base: 500, speed: 370, double: true, final: true, bonus: 300, streak: 5, seconds: 3.9 };

  it('explains the points of a right answer, with place and gap', () => {
    const p = phone();
    p.ask();
    p.reveal({ playerAnswers: { me: 'One' }, roundResults: { me: mine }, correctPlayers: ['me'] });
    expect(p.els.quizVerdictTitle.textContent).toBe('Right');
    expect(p.els.quizVerdictPoints.textContent).toBe('+3780');
    for (const part of ['500 for right', '370 for speed', '×2 Double', '×2 last question', '300 for 5 in a row', 'Only you knew it']) expect(p.els.quizVerdictWhy.innerHTML).toContain(part);
    expect(p.els.quizPlaceNow.textContent).toBe('Place 2 of 2');
    expect(p.els.quizPlaceGap.textContent).toBe('Ann is 300 points ahead');
  });

  it('says nothing about the answer until the TV has shown it', () => {
    const p = phone();
    p.ask({ scores: { me: 1000, ann: 1300 } });
    p.reveal({ timeTotal: 7, scores: { me: 4780, ann: 1300 }, playerAnswers: { me: 'One' }, roundResults: { me: mine }, correctPlayers: ['me'], question: { ...question, media: { preview: 'a.mp3', title: 'Song', artist: 'Band' } } });
    expect(p.els.quizVerdictTitle.textContent).toBe('Look at the TV');
    expect(p.els.quizVerdictPoints.textContent).toBe('');
    expect(p.els.quizMineText.textContent).toBe('One');
    expect(p.els.quizFact.hidden).toBe(true);
    expect(p.els.quizPlace.hidden).toBe(true);
    expect(p.els.quizScore.textContent).toBe('1000 points');
    expect(p.els.quizSongTitle.textContent).not.toContain('Song');
    expect(p.context.navigator.vibrate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1300);
    expect(p.els.quizVerdictTitle.textContent).toBe('Look at the TV');
    vi.advanceTimersByTime(150);
    expect(p.els.quizVerdictTitle.textContent).toBe('Right');
    expect(p.els.quizScore.textContent).toBe('4780 points');
    expect(p.els.quizSongTitle.textContent).toBe('Song');
    expect(p.els.quizFact.hidden).toBe(false);
    expect(p.context.navigator.vibrate).toHaveBeenCalledTimes(1);
  });

  it('says that a tap came too late, never that a right answer was wrong', () => {
    const p = phone();
    p.ask();
    p.els.quizAnswer0.click();
    p.reveal();
    expect(p.els.quizVerdictTitle.textContent).toBe('No answer');
    expect(p.els.quizVerdictWhy.innerHTML).toContain('Your answer came too late');
    expect(p.els.quizMine.hidden).toBe(true);
  });

  it('tells a wrong answer from none, and shows the picture only here', () => {
    const p = phone();
    const withPicture = { ...question, image: 'https://example.org/a.jpg' };
    p.ask({ question: withPicture });
    expect(p.els.quizFactImage.src).toBeUndefined();
    p.reveal({ question: withPicture, selectedAnswer: 'Two', playerAnswers: { me: 'Two' } });
    expect(p.els.quizVerdictTitle.textContent).toBe('Wrong');
    expect(p.els.quizMineText.textContent).toBe('Two');
    expect(p.els.quizFactText.textContent).toBe('One');
    expect(p.els.quizFactImage.src).toBe('https://example.org/a.jpg');
    const q = phone();
    q.reveal();
    expect(q.els.quizVerdictTitle.textContent).toBe('No answer');
    expect(q.els.quizMine.hidden).toBe(true);
    expect(q.context.navigator.vibrate).not.toHaveBeenCalled();   // the page came in the middle
  });

  it('sends three reactions, never from a tap meant for the question, and counts after a reload', () => {
    const p = phone();
    p.ask();
    p.reveal();
    p.els.quizReact3.click();
    expect(p.actions()).toEqual([]);
    vi.advanceTimersByTime(600);
    for (let i = 0; i < 5; i++) p.els.quizReact3.click();
    expect(p.actions()).toEqual(Array(3).fill({ type: 'react', reaction: 3 }));
    expect(p.els.quizReact0.disabled).toBe(true);

    const back = phone();
    back.reveal({ reactions: [{ n: 1, playerId: 'me', e: 0 }, { n: 2, playerId: 'ann', e: 0 }, { n: 3, playerId: 'me', e: 2 }] });
    expect(back.els.quizReactsLeft.textContent).toContain('1 left');
  });

  it('does not take a reaction for an answer when the next question comes at once', () => {
    const p = phone();
    p.ask();
    p.reveal();
    p.ask({ currentQuestion: 3, question: { ...question, id: 'q2' } });
    p.els.quizAnswer1.click();
    p.els.quizPwFreeze.click();
    expect(p.actions()).toEqual([]);
    vi.advanceTimersByTime(450);
    p.els.quizAnswer1.click();
    expect(p.actions()).toHaveLength(1);
  });

  it('shows place, change, gap and streak between questions', () => {
    const p = phone();
    p.say({ phase: 'between', scores: { me: 2000, ann: 1300, bo: 1900 }, places: { me: 1 }, previousPlaces: { me: 3 }, myStreak: 3, finalQuestion: true });
    expect(p.els.quizWaitTop.textContent).toBe('You lead');
    expect(p.els.quizWaitChange.textContent).toBe('▲ Up 2');
    expect(p.els.quizWaitLine.textContent).toBe('<Bo> is 100 points behind');
    expect(p.els.quizWaitStreak.textContent).toContain('gives 200 extra');
    expect(p.els.quizWaitNext.textContent).toContain('counts double');
  });

  it('shows a lone player how many were right, as the server counts them', () => {
    const p = phone(), scores = { me: 900 };
    p.say({ phase: 'between', currentQuestion: 2, scores, rightSoFar: { me: 1 } });
    expect(p.els.quizWaitBig.textContent).toBe('1/2');
    const late = phone();
    late.say({ phase: 'between', currentQuestion: 2, scores });
    expect(late.els.quizWaitBig.textContent).toBe('900');
  });
});

describe('The quiz on the phone: the ending', () => {
  const end = { phase: 'finished', winner: 'ann', scores: { me: 4000, ann: 5000, bo: 100 }, results: { me: { right: 3, bestStreak: 2 } }, sessionPoints: { me: 60 }, awards: [{ id: 'fastest', playerId: 'me', value: 1.2 }, { id: 'streak', playerId: 'ann', value: 4 }] };

  it('shows place, numbers, own awards and the record, once, also when the message comes twice', () => {
    const p = phone({ storage: { sh_quiz_best_quiz: '3500' } });
    expect(p.plugin.ownEnding).toBe(true);
    p.say({ phase: 'finished', scores: end.scores });
    p.say(end);
    p.plugin.redraw();
    expect(p.els.quizEndTitle.textContent).toBe('Place 2 of 3');
    for (const part of ['4000', '3/5', '+60']) expect(p.els.quizEndStats.innerHTML).toContain(part);
    expect(p.els.quizEndAwards.innerHTML).toContain('1.2 s');
    expect(p.els.quizEndAwards.innerHTML).not.toContain('streak');
    expect(p.els.quizEndRecord.textContent).toBe('New record. Your old one was 3500.');
    expect(p.context.localStorage.data.sh_quiz_best_quiz).toBe('4000');
  });

  it('votes for the same game again after a moment, and never takes a vote back', () => {
    const p = phone();
    p.say(end);
    p.els.quizAgain.click();
    expect(p.context.returnToLobby).not.toHaveBeenCalled();       // the tap was for a reaction
    vi.advanceTimersByTime(800);
    p.els.quizAgain.click();
    p.els.quizAgain.emit('click');
    expect(p.context.returnToLobby).toHaveBeenCalled();
    expect(p.sent.filter(m => m.type === 'SUGGEST_GAME')).toEqual([{ type: 'SUGGEST_GAME', gameType: 'quiz' }]);

    const voted = phone({ state: { gameSuggestions: { me: 'quiz' }, votingActive: true } });
    voted.say(end);
    vi.advanceTimersByTime(800);
    voted.els.quizAgain.click();
    expect(voted.sent).toEqual([]);
    expect(voted.context.showSection).toHaveBeenCalledWith('categorySection');
  });

  it('has only the way to the lobby in a pot room, and says who wants to play again elsewhere', () => {
    const pot = phone({ state: { pot: { status: 'settled' } } });
    pot.say({ ...end, classic: true });
    expect(pot.els.quizAgain.hidden).toBe(true);
    expect(pot.els.quizEndRecord.textContent).toBe('');
    const p = phone({ state: { gameSuggestions: { ann: 'quiz' } } });
    p.say(end);
    expect(p.els.quizEndVotes.textContent).toBe('Ann wants to play again');
    vi.advanceTimersByTime(800);
    p.els.quizBack.click();
    expect(p.context.returnToLobby).toHaveBeenCalled();
    expect(p.sent).toEqual([]);
  });

  it('copes with an end after somebody gave up', () => {
    const p = phone();
    p.say({ phase: 'finished', winner: 'me', surrenderedBy: 'ann' });
    expect(p.els.quizEndTitle.textContent).toBe('You won');
    expect(p.els.quizEndSub.textContent).toBe('Ann gave up');
    p.plugin.render({ phase: 'finished', surrenderedBy: 'ann' });
    expect(p.els.quizEndTitle.textContent).toBe('The game is over');
  });
});

describe('Music Quiz on the phone', () => {
  const song = { ...question, id: 'm1', media: { preview: 'clip.mp3' } };

  it('plays each clip once, through the locked second, and stops at the reveal and on leaving', async () => {
    const p = phone(), [clip] = p.audio;
    expect(p.plugins['music-quiz']).toBe(p.plugin);
    p.ask({ question: song });
    p.ask({ question: song, answered: ['ann'], timeLeft: 14 });
    expect(clip.src).toBe('clip.mp3');
    expect(clip.play).toHaveBeenCalledTimes(1);
    clip.on.playing();
    vi.advanceTimersByTime(1500);
    clip.pause.mockClear();
    p.say({ phase: 'locked', question: song, timeLeft: 1, timeTotal: 1 });
    expect(clip.pause).not.toHaveBeenCalled();
    expect(p.els.quizMedia.hidden).toBe(false);
    p.reveal({ question: { ...song, media: { preview: 'clip.mp3', title: 'Song', artist: 'Band' } } });
    expect(clip.pause).toHaveBeenCalled();
    expect(p.els.quizSongTitle.textContent).toBe('Song');
    p.plugin.reset();
    p.ask({ question: song });
    expect(clip.play).toHaveBeenCalledTimes(2);
  });

  it('remembers mute, and offers a tap when the phone blocks the sound', async () => {
    const p = phone({ storage: { sh_music_muted: '1' } });
    expect(p.audio[0].muted).toBe(true);
    p.ask({ question: song });
    p.els.musicBtn.click();
    expect(p.audio[0].muted).toBe(false);
    expect(p.context.localStorage.data.sh_music_muted).toBe('0');

    const b = phone();
    b.context.blockSound = true;
    b.ask({ question: song });
    await vi.advanceTimersByTimeAsync(0);
    expect(b.els.musicBtnLabel.textContent).toBe('Tap to hear');
    b.context.blockSound = false;
    b.els.musicBtn.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(b.els.musicBtnLabel.textContent).toBe('Sound on');
    expect(b.audio[0].muted).toBe(false);
  });
});
