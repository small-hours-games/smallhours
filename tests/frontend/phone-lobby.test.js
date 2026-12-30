// The bar at the bottom of the phone's lobby, and the settings that slide up from it.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
import { listGames, publicGames } from '../../src/games/registry.js';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const optionFile = g => `games/${g.folder}/client/lib/options.js`;

function page() {
  const context = {
    escapeHtml, SH_GAMES: publicGames(), performance, setInterval() {}, state: {},
    document: { addEventListener() {} }, addEventListener() {},
  };
  context.window = context;
  runInNewContext(read('public/js/game-api.js'), context);
  runInNewContext(read('public/js/games.js'), context);
  for (const g of listGames().filter(x => existsSync(new URL('../../' + optionFile(x), import.meta.url)))) runInNewContext(read(optionFile(g)), context);
  runInNewContext(read('public/js/phone-lobby.js'), context);
  return context;
}
const people = (...votes) => votes.map((voted, i) => ({ playerId: 'p' + i, username: ['Anna', 'Bo', 'Cia', 'Dan', 'Eli'][i], voted }));
const lobby = (players, more = {}) => ({
  playerId: 'p0', players, gameSuggestions: {}, leadingGame: null, gameOptions: {}, countdown: null,
  vote: { voted: players.filter(p => p.voted).length, total: players.length }, ...more,
});

describe('What the bar says', () => {
  const words = s => page().lobbyBarWords(s);

  it('alone: asks for a game, then waits for Start with nothing counting', () => {
    expect(words(lobby(people(false)))).toMatchObject({ title: 'Pick a game', start: '', counting: false });
    expect(words(lobby(people(true), { gameSuggestions: { p0: 'tennis' }, leadingGame: 'tennis' }))).toMatchObject({ title: 'Tennis', start: 'Start', counting: false });
    // The quiz has a topic to pick first, and the button says so.
    expect(words(lobby(people(true), { gameSuggestions: { p0: 'quiz' }, leadingGame: 'quiz' })).start).toBe('Pick a category');
  });

  it('names those the room waits for', () => {
    const lead = { gameSuggestions: { p0: 'tennis' }, leadingGame: 'tennis' };
    expect(words(lobby(people(true, false), lead))).toMatchObject({ kicker: 'Tennis leads', title: '1 of 2 voted', note: 'Waiting for Bo.' });
    expect(words(lobby(people(true, false, false), lead)).note).toBe('Waiting for Bo and Cia.');
    expect(words(lobby(people(true, false, false, false, false), lead)).note).toBe('Waiting for Bo, Cia and 2 more.');
  });

  it('says when another game than yours leads', () => {
    const s = lobby(people(true, true, true, false), { gameSuggestions: { p0: 'quiz', p1: 'card-palace', p2: 'card-palace' }, leadingGame: 'card-palace' });
    expect(words(s).kicker).toBe('Palace leads. You voted for Quiz.');
    expect(page().lobbyMaySet(s)).toBe(false);
  });

  it('counts down, and asks those who have not voted to hurry', () => {
    const s = lobby(people(false, true, true), { gameSuggestions: { p1: 'quiz', p2: 'quiz' }, leadingGame: 'quiz', countdown: { mode: 'majority', secondsLeft: 30 } });
    expect(words(s)).toMatchObject({ counting: true, title: 'Quiz starts in', note: 'You can still vote: tap a game.' });
    expect(words({ ...s, playerId: 'p1' }).note).toBe('Still time for Anna to vote.');
    expect(words({ ...s, playerId: 'p1', gameSuggestions: { p1: 'tennis', p2: 'quiz' } }).kicker).toBe('2 of 3 voted · You voted for Tennis.');
  });

  it('has the Ready button in a pot room, and no settings there', () => {
    const s = lobby(people(false, false), { pot: { gameType: 'quiz', status: 'collecting', players: { p0: { paid: true }, p1: { paid: true } } } });
    expect(words(s)).toMatchObject({ ready: true, title: '0 of 2 ready', start: '' });
    expect(page().lobbyGroups(s)).toEqual([]);
  });

  it('says that more must pay in when everyone in a small pot is ready', () => {
    const s = lobby(people(true, true), { pot: { gameType: 'quiz', status: 'collecting', minPlayers: 4, players: { p0: { paid: true }, p1: { paid: true } } } });
    expect(words(s).note).toBe('At least 4 players must have paid in.');
  });

  it('leads back to the topics from the list of games, and says why another game waits', () => {
    const s = lobby(people(false, false), { votingActive: true, browsing: true, gameSuggestions: { p0: 'quiz', p1: 'quiz' }, leadingGame: 'quiz' });
    expect(words(s)).toMatchObject({ topics: true, title: 'The categories are open' });
    expect(words({ ...s, gameSuggestions: { p0: 'tennis', p1: 'quiz' } }).note).toBe('You voted for Tennis. It needs more votes than the quiz.');
    expect(words({ ...s, browsing: false }).topics).toBe(false);
  });

  it('never lets a name become HTML', () => {
    const s = lobby([people(true)[0], { playerId: 'p1', username: '<img src=x>', voted: false }], { gameSuggestions: { p0: 'tennis' }, leadingGame: 'tennis' });
    expect(page().lobbyBarHtml(s, false)).not.toContain('<img src=x');
  });
});

describe('The settings', () => {
  const offered = listGames().filter(g => existsSync(new URL('../../' + optionFile(g), import.meta.url)));

  it('are promised in the manifest exactly by the games that have them', () => {
    expect(listGames().filter(g => g.hasOptions).map(g => g.id).sort()).toEqual(offered.map(g => g.id).sort());
  });

  it.each(offered.map(g => g.id))('of %s have a choice marked, also after nonsense, and one that sticks', id => {
    const p = page(), g = p.shGame(id).label ? { ...p.shGame(id), type: id } : { type: id };
    for (const players of [1, 2, 4]) {
      for (const config of [undefined, {}, { place: 'nowhere', level: 7, length: null, laps: 'x', map: {}, rounds: -1, hands: 'a', decks: 99, questionCount: 1e9, target: 'z', seconds: 0, maxRounds: 50, handTimeLimitSec: 3 }]) {
        const groups = p.shOptionGroups(g, config, players).filter(o => o.key !== 'bots');
        for (const o of groups) {
          expect(o.title, id).toBeTruthy();
          expect(o.choices.filter(c => c.value === o.value), id + ' ' + o.key).toHaveLength(1);
        }
      }
      for (const o of p.shOptionGroups(g, {}, players)) for (const c of o.choices) {
        expect(p.shOptionGroups(g, { [o.key]: c.value }, players).find(x => x.key === o.key).value).toBe(c.value);
      }
    }
  });

  it('are summed up on one line, with the AI opponents of a lone player', () => {
    const p = page();
    expect(p.shOptionSummary(p.shOptionGroups(p.shGame('tennis'), { place: 'city', level: 'hard', length: 'short' }, 1))).toBe('City · Hard · 1 game');
    expect(p.shOptionSummary(p.shOptionGroups(p.shGame('tennis'), { place: 'city', level: 'hard', length: 'short' }, 2))).toBe('City · 1 game');
    expect(p.shOptionSummary(p.shOptionGroups(p.shGame('card-palace'), { bots: 3 }, 1))).toContain('3 AI');
  });

  it('offer only the AI opponents the server will seat', () => {
    const p = page(), seats = id => p.shOptionGroups(p.shGame(id), {}, 1).find(o => o.key === 'bots')?.choices.map(c => c.value);
    expect(seats('card-palace')).toEqual([1, 2, 3, 4]);
    expect(p.shOptionGroups({ type: 'x', min: 4, aiMax: 3 }, {}, 1)).toEqual([]);   // Hearts: always three
    expect(p.shOptionGroups({ type: 'x', min: 3, aiMax: 3 }, { bots: 1 }, 1)[0]).toMatchObject({ value: 2 });
  });

  it('can be read but not pressed by those who voted for something else', () => {
    const p = page(), groups = p.shOptionGroups(p.shGame('tennis'), {}, 2);
    expect(p.shOptionsHtml(groups, true).match(/ disabled>/g)).toHaveLength(7);
    expect(p.shOptionsHtml(groups, false)).not.toContain('disabled');
  });
});
