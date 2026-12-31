// The Statistics pages (stats/public/): addresses and filters, honest shares, texts from outside, late answers.
import { describe, it, expect, afterEach, vi } from 'vitest';
import * as to from '../../stats/public/address.js';
import { readQuery } from '../../stats/filters.js';
import { change, duration, sortRows, factValue, words } from '../../stats/public/format.js';
import { buckets, columns, heat, share, spreads, outcome } from '../../stats/public/charts.js';
import all, { comparable } from '../../stats/public/page-all.js';
import game, { drawFact, newestFirst } from '../../stats/public/page-game.js';
import questions, { asked, drawQuestion } from '../../stats/public/page-questions.js';
import computer, { added } from '../../stats/public/page-computer.js';
import { list, record, seatNames } from '../../stats/public/page-games.js';
import { createApp, csv, filters, footer, reach } from '../../stats/public/app.js';

const NOW = '2026-12-31', EVIL = '<img src=x onerror=alert(1)>';
const at = (path, search = '') => to.parse(to.HOME + path, search);
const catalog = { tennis: { label: 'Tennis', color: '#a3e635', versions: ['1.2.0', '1.10.0'], options: { length: ['long'] }, facts: {} }, evil: { label: EVIL, color: 'red;x', versions: ['1'], facts: {}, options: {} } };
const ctx = { catalog, today: NOW, topics: new Set(), status: { records: 50, firstDay: '2026-01-01', keepDays: 730 }, game: id => catalog[id], name: id => catalog[id]?.label || id };
const summary = more => ({ games: 20, ms: 6000000, people: 40, abandoned: 5, days: [{ day: '2026-12-30', games: 20 }], hours: Array(24).fill(0).with(21, 20), weekdays: [0, 0, 20, 0, 0, 0, 0], ends: { finished: 15, 'gave-up': 5 }, languages: { sv: 20 }, byGame: [{ game: 'tennis', games: 20, ms: 6000000, people: 40, abandoned: 5 }], before: { games: 10, abandoned: 1 }, firstDay: '2026-01-01', singleOnly: [], ...more });

describe('addresses', () => {
  it.each(['', '/questions', '/computer', '/games', '/games/abc', '/game/tennis'])('%s is read and written the same', path => {
    const state = at(path, '?people=3%2B&option.length=long&hour=21');
    expect(to.href(state.page, state.q, state.id)).toBe(to.HOME + path + '?people=3%2B&option.length=long&hour=21');
  });

  it('a period moves with the day, own dates stay', () => {
    expect(to.range({}, NOW)).toEqual({ from: '2026-12-02', to: NOW });
    expect(to.range({ period: '7' }, NOW)).toEqual({ from: '2026-12-25', to: NOW });
    expect(to.range({ period: 'all' }, NOW).from).toBe('');
    expect(to.range({ from: '2026-05-01', to: '2026-05-02' }, NOW)).toEqual({ from: '2026-05-01', to: '2026-05-02' });
  });

  it('the service understands every filter, and never gets the words of the pages', () => {
    const state = at('/games', '?period=90&game=tennis&gameVersion=1.2.0&people=3%2B&level=hard&pot=0&end=abandoned&day=6&hour=21&language=sv&robot=Turbo&result=won&option.length=long&sort=ms&by=level&open=x&p=2&nonsense=1');
    const read = readQuery(new URLSearchParams(to.query(state, {}, NOW)));
    expect(read).toMatchObject({ from: '2026-10-03', to: NOW, people: 3, day: 6, hour: 21, result: 'won' });
    expect(read.parts.at(-1).args).toEqual(['length', 'long']);
  });

  it('another game forgets the version and the options of the last one, and the page starts over', () => {
    const next = to.change(at('/game/tennis', '?gameVersion=1&option.length=long&people=2&p=3'), { game: 'quiz' });
    expect(next).toBe(to.HOME + '/game/quiz?people=2');
    expect(to.change(at('/game/tennis'), { game: '' })).toBe(to.HOME);
    expect(to.change(at(''), { game: 'tennis' })).toBe(to.HOME + '/game/tennis');
  });

  it('a tab keeps the filters but not what a click on a number added', () => {
    expect(to.tab(at('/games', '?people=2&hour=3&sort=ms'), 'computer')).toBe(to.HOME + '/computer?people=2');
  });

  it('a number leads to its games with every filter that made it', () => {
    expect(to.games(at('/game/tennis', '?period=90&people=1&by=level'), { hour: 5 })).toBe(to.HOME + '/games?period=90&people=1&game=tennis&hour=5');
  });
});

describe('honest numbers', () => {
  it('tiny samples come last whichever way a share is sorted', () => {
    const rows = [{ n: 1, w: 1 }, { n: 50, w: 0.4 }, { n: 40, w: 0.9 }];
    for (const [dir, order] of [['desc', [40, 50, 1]], ['asc', [50, 40, 1]]]) expect(sortRows(rows, r => r.w, dir, r => r.n).map(r => r.n)).toEqual(order);
  });

  it('shares with fewer than 10 behind them are marked', () => {
    expect(share(1, 1)).toContain('only 1');
    expect(share(1, 1)).toContain('is-few');
    expect(share(5, 10)).not.toContain('few');
    expect(share(0, 0)).toContain('none');
  });

  it('hardest and slowest need 10 answers, the plain counts do not', () => {
    expect(asked({})).toMatchObject({ sort: 'wrongShare', dir: 'desc', min: '10' });
    expect(asked({ sort: 'medianMs' }).min).toBe('10');
    expect(asked({ sort: 'shown' }).min).toBe('1');
    expect(asked({ sort: 'answers', nobody: '1' }).min).toBe('1');
    expect(asked({ min: '25' }).min).toBe('25');
  });

  it('compares only with a period that was recorded in full', () => {
    expect(comparable(at(''), { firstDay: '2026-11-02' }, NOW)).toBe(true);
    expect(comparable(at(''), { firstDay: '2026-11-03' }, NOW)).toBe(false);
    expect(comparable(at('', '?period=all'), { firstDay: '2020-01-01' }, NOW)).toBe(false);
    expect(change(15, 10)).toEqual({ up: true, text: '50 % more' });
    expect(change(5, 0)).toBeNull();
    expect(change(12, 15, 'points')).toEqual({ up: false, text: '3 points less' });
  });

  it('says times and units the way people do', () => {
    expect([duration(5300), duration(59990), duration(119700), duration(754000), duration(5400000), duration(null)]).toEqual(['5.3 s', '1 min', '2 min', '12 min', '1.5 h', '–']);
    expect(factValue(72.25, '%')).toBe('72.3 %');
    expect(words('questionCount')).toBe('Question count');
    expect(newestFirst(['1.2.0', '1.10.0', '1.9.0'])).toEqual(['1.10.0', '1.9.0', '1.2.0']);
  });
});

describe('charts', () => {
  it('shows days without games, and weeks when there are too many days', () => {
    expect(buckets([{ day: '2026-12-30', games: 3 }], '2026-12-29', NOW)).toEqual({ unit: 'day', rows: [['2026-12-29', 0], ['2026-12-30', 3], [NOW, 0]].map(([d, games]) => ({ from: d, to: d, games })) });
    const { unit, rows } = buckets([{ day: '2026-01-01', games: 1 }, { day: '2026-12-28', games: 2 }, { day: NOW, games: 3 }], '2026-01-01', NOW);
    expect(unit).toBe('week');
    expect(rows[0]).toEqual({ from: '2026-01-01', to: '2026-01-04', games: 1 });
    expect(rows.at(-1)).toEqual({ from: '2026-12-28', to: NOW, games: 5 });
  });

  it('are read aloud, and the keyboard stops at each of them once', () => {
    const html = columns([{ name: '1 Dec', games: 1, href: '/a' }, { name: '2 Dec', games: 4, href: '/b' }, { name: '3 Dec', games: 0, href: '/c' }], { label: 'Games a day', axis: [] });
    expect(html).toContain('aria-label="1 Dec: 1 game"');
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).not.toContain('/c');
  });

  it('the week leads to the weekday, with the hour only for a square', () => {
    const week = Array.from({ length: 7 }, () => Array(24).fill(0));
    week[5][21] = 4;
    const seen = [];
    heat(week, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], (...a) => { seen.push(a); return '/x'; });
    expect(seen).toEqual([[6, 21], [6]]);
    // An hour chosen earlier must stay when the whole day is opened.
    const html = all.draw({ sum: summary(), week }, at('', '?hour=21'), ctx);
    expect(html).toContain('hour=21&amp;day=6');
    expect(html).not.toContain('/games?day=6"');
  });

  it('spreads of several groups share one scale', () => {
    const html = spreads([{ name: 'A', fact: { count: 20, median: 5, average: 5, p10: 0, p90: 10 } }, { name: 'B', fact: { count: 3, median: 20, average: 20, p10: 20, p90: 20 } }, { name: 'C', fact: { count: 0 } }], '');
    expect(html).toContain('left:0%;width:50%');
    expect(html).toContain('left:100%');
    expect(html).toContain('only 3');
    expect(html).toContain('no numbers');
  });

  it('games against the computer show counts, also those without a winner', () => {
    const html = outcome({ games: 12, won: 5, lost: 4, gaveUp: 1 }, 'Hard', r => '/' + r);
    for (const text of ['5 won', '4 lost', '1 gave up', '2 without a winner', 'of 12', '42 % won', 'href="/gave-up"']) expect(html).toContain(text);
  });
});

describe('pages', () => {
  const week = null;

  it('all games: links, bars and the change', () => {
    const html = all.draw({ sum: summary(), week }, at(''), ctx);
    expect(html).toContain('100 % more');
    expect(html).toContain('25 %');
    expect(html).toContain(`href="${to.HOME}/game/tennis"`);
    expect(html).toContain(`href="${to.HOME}/games?game=tennis&amp;end=abandoned"`);
  });

  it('nothing stored and nothing found are two different things', () => {
    const none = { sum: summary({ games: 0, byGame: [] }), week };
    expect(all.draw(none, at(''), { ...ctx, status: { records: 0 } })).toContain('They show up here when a game ends.');
    expect(all.draw(none, at(''), ctx)).toContain('No games match');
  });

  const fact = more => ({ key: 'x', label: 'Newest thing', kind: 'number', unit: '', of: 'game', help: '', count: 30, average: 4, median: 3, p10: 1, p90: 9, yes: null, choices: [], ...more });

  it('a game nobody wrote code for gets a full page', () => {
    const facts = { games: 20, facts: [fact(), fact({ key: 'y', label: 'Ended', kind: 'choice', choices: [{ value: 'gave-up', count: 30 }] }), fact({ key: 'z', label: 'Lucky', kind: 'yesno', yes: 12 })], options: [{ key: 'boardSize', values: [{ value: 'big', games: 12, abandoned: 3, ms: 60000 }] }] };
    const html = game.draw({ sum: summary(), week, facts, versions: [], all: 1 }, at('/game/brandnew'), ctx);
    for (const text of ['Newest thing', 'Gave up', 'Lucky', '40 %', 'Board size', 'option.boardSize=big', 'value="option:boardSize"']) expect(html).toContain(text);
  });

  it('comparing draws each group, also one without the number', () => {
    const html = drawFact(fact(), [{ name: 'Easy', facts: [fact()] }, { name: 'Hard', facts: [] }]);
    expect(html).toContain('Easy');
    expect(html).toContain('no numbers');
  });

  it('a question shows what people chose, with the right answer named in words', () => {
    const html = drawQuestion({ right: 'Sargasso Sea', missed: 1, choices: [{ choice: 'Coral Sea', right: false, count: 3, medianMs: 4000 }] });
    expect(html).toContain('✓ Sargasso Sea');
    expect(html).toContain('the right answer');
    expect(html).toContain('No answer in time');
    expect(html).toContain('75 %');
  });

  it('the same question in two games opens in one', () => {
    const row = { key: 'k:1', text: 'Same?', topic: null, shown: 1, answers: 12, wrong: 6, medianMs: 1000, topWrong: null };
    const html = questions.draw({ list: { total: 2, rows: [{ ...row, game: 'quiz' }, { ...row, game: 'music-quiz' }] }, one: null }, at('/questions', '?open=quiz:k:1'), ctx);
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
  });

  it('levels of several games are added up', () => {
    expect(added([{ level: 'easy', games: 2, won: 1, lost: 1, gaveUp: 0 }, { level: 'easy', games: 3, won: 0, lost: 1, gaveUp: 2 }], 'level')).toEqual([{ level: 'easy', games: 5, won: 1, lost: 2, gaveUp: 2 }]);
    const html = computer.draw({ data: { levels: [{ game: 'tennis', level: null, games: 9, won: 9, lost: 0, gaveUp: 0 }], robots: [] } }, at('/computer'), ctx);
    expect(html).toContain('No games against the computer');
  });

  it('nobody is named in a single game', () => {
    expect(seatNames([{ robot: null }, { robot: 'Turbo' }, { robot: null }])).toEqual(['Person 1', 'Turbo', 'Person 2']);
  });

  it('texts from outside are never markup', () => {
    const seat = { robot: EVIL, score: 1, place: 1, won: true, left: false, facts: { a: EVIL } };
    const q = { key: EVIL, game: 'evil', text: EVIL, topic: EVIL, difficulty: EVIL, right: EVIL, shown: 1, answers: 1, wrong: 1, missed: 0, medianMs: 1, topWrong: EVIL, topWrongCount: 1, lastShown: null };
    const pages = [
      all.draw({ sum: summary({ byGame: [{ game: 'evil', games: 1, ms: 1, people: 1, abandoned: 1 }], languages: { [EVIL]: 1 } }), week }, at(''), ctx),
      game.draw({ sum: summary(), week, all: 1, versions: [], facts: { facts: [fact({ label: EVIL, help: EVIL, kind: 'choice', choices: [{ value: EVIL, count: 1 }] })], options: [{ key: EVIL, values: [{ value: EVIL, games: 1, abandoned: 0, ms: 1 }] }] } }, at('/game/evil'), ctx),
      questions.draw({ list: { total: 1, rows: [q] }, one: { ...q, choices: [{ choice: EVIL, right: false, count: 1, medianMs: 1 }] } }, at('/questions', '?' + new URLSearchParams({ open: 'evil:' + EVIL, q: EVIL })), ctx),
      computer.draw({ data: { levels: [], robots: [{ game: 'evil', robot: EVIL, games: 1, won: 1, lost: 0, gaveUp: 0 }] } }, at('/computer'), ctx),
      list.draw({ list: { total: 1, rows: [{ id: EVIL, game: 'evil', gameVersion: EVIL, startedAt: 'x', ms: 1, end: EVIL, people: 1, robots: 0, level: null, pot: true, result: null }] } }, at('/games'), ctx),
      record.draw({ game: { game: 'evil', startedAt: 'x', ms: 1, end: EVIL, gameVersion: EVIL, serverVersion: EVIL, language: EVIL, level: EVIL, pot: false, options: { a: EVIL }, facts: { b: EVIL }, seats: [seat], questions: [{ ...q, answers: [{ choice: EVIL, right: false, ms: 1 }] }] } }, at('/games/x'), ctx),
      filters(at('/games', '?' + new URLSearchParams({ robot: EVIL, 'option.a': EVIL, gameVersion: EVIL, game: 'evil', from: EVIL })), ctx),
    ];
    for (const html of pages) {
      expect(html).not.toContain('<img');
      expect(html).not.toContain('red;x');
      expect(html).toContain('&lt;');
    }
  });
});

describe('the frame', () => {
  it('a file made here cannot run a formula', () => {
    expect(csv([['Game', 'n'], ['=1+1', -5], ['a,"b"', null]])).toBe('\uFEFFGame,n\r\n\'=1+1,-5\r\n"a,""b""",\r\n');
  });

  it('says what is stored, and when a period reaches further back than the single games', () => {
    expect(footer({ records: 1, firstDay: '2026-12-03', keepDays: 730, bytes: 5e6, version: '1.0.0', refused: 0 })).toBe('1 game stored, since 3 Dec 2026. Single games are kept for 2 years, the totals of each day for ever. 5 MB. Service 1.0.0.');
    expect(reach({ sum: summary() }, ctx)).toBe('');
    expect(reach({ list: { partial: true, firstDay: '2026-01-01' } }, ctx)).toContain('not counted here');
  });

  // Just enough of a page: parts that hold HTML text.
  function page() {
    const part = () => ({ innerHTML: '', textContent: '', attrs: new Set(), contains: () => false, scrollWidth: 0, clientWidth: 0, querySelector: () => null,
      setAttribute(k) { this.attrs.add(k); }, removeAttribute(k) { this.attrs.delete(k); } });
    const parts = {}, box = { innerHTML: '', addEventListener() {}, querySelector(sel) { const name = /data-part="(\w+)"/.exec(sel)?.[1]; return box.innerHTML && name ? parts[name] ||= part() : null; } };
    return { box, parts };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('a late answer to an old filter never replaces a newer one', async () => {
    vi.stubGlobal('document', { activeElement: null, body: {} });
    vi.stubGlobal('scrollTo', () => {});
    const { box, parts } = page(), waiting = {};
    const answer = games => summary({ games, byGame: [{ game: 'tennis', games, ms: 1, people: 1, abandoned: 0 }] });
    const admin = { api: path => path.includes('/summary') && !path.includes('day=') ? new Promise(done => { waiting[/people=(\d)/.exec(path)[1]] = done; }) : Promise.reject(new Error('away')) };
    let search = '?people=1';
    const app = createApp(admin, { place: () => ({ pathname: to.HOME, search }), now: () => NOW });
    const first = app.show(box);
    search = '?people=2';
    const second = app.show(box);
    waiting[2](answer(222));
    await second;
    expect(parts.body.innerHTML).toContain('222');
    waiting[1](answer(111));
    await first;
    expect(parts.body.innerHTML).toContain('222');
    expect(parts.body.innerHTML).not.toContain('111');
    expect(parts.body.attrs.has('aria-busy')).toBe(false);
  });

  it('an error is shown in words, and leaving the page ends the wait', async () => {
    vi.stubGlobal('document', { activeElement: null, body: {} });
    vi.stubGlobal('scrollTo', () => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { box, parts } = page();
    const app = createApp({ api: () => Promise.reject(new Error('The service <does> not answer')) }, { place: () => ({ pathname: to.HOME, search: '' }), now: () => NOW });
    await app.show(box);
    expect(parts.body.innerHTML).toContain('The service &lt;does&gt; not answer');
    expect(parts.body.innerHTML).toContain('Try again');
    parts.body.innerHTML = 'left';
    const late = app.show(box);
    app.hide();
    await late;
    expect(parts.body.innerHTML).not.toContain('Try again');
  });
});
