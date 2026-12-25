import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { publicGames } from '../../src/games/registry.js';

const read = file => readFileSync(new URL('../../public/' + file, import.meta.url), 'utf8');
const escapeHtml = text => String(text).replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function tvLobby(state, games = publicGames()) {
  const elements = {};
  const el = id => elements[id] ||= {
    classes: new Set(), style: { setProperty() {} },
    classList: { toggle(name, on) { on ? elements[id].classes.add(name) : elements[id].classes.delete(name); } },
  };
  const context = { state, escapeHtml, SH_GAMES: games, performance, document: { getElementById: el } };
  runInNewContext(read('js/games.js'), context);
  const source = read('host.html');
  const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
  runInNewContext(slice('    // Write a list only when it changed', '    // Live tallies:'), context);
  runInNewContext(slice('    function renderHostVotes(', '    function placePartyChat('), context);
  return { elements, context };
}
const seatsOf = html => html.split('<li class="seat').slice(1);
const player = i => ({ playerId: 'p' + i, username: 'Player ' + i, avatar: '🦊' });

describe('Arcade lobby on the TV', () => {
  it('groups the games in quiz, card and action cabinets, and loses none', () => {
    const { elements, context } = tvLobby({ players: [], lobby: {} });
    context.renderHostVotes();
    const cabinets = elements.hostVotes.innerHTML.split('<section class="cabinet').slice(1);
    expect(cabinets.map(c => c.match(/<h3>(.*?)<\/h3>/)[1])).toEqual(['Quiz games', 'Card games', 'Action games']);
    expect(cabinets[0]).toContain('data-game="music-quiz"');
    expect(cabinets[1]).toContain('data-game="card-palace"');
    expect(cabinets[2]).toContain('data-game="tilt-ball"');
    const shown = publicGames().filter(g => g.hasUi);
    expect(elements.hostVotes.innerHTML.match(/data-game="/g)).toHaveLength(shown.length);
  });

  it('puts a game with an unknown category under "More games", with its emoji as art', () => {
    const extra = { type: 'thing', category: 'dev', label: 'Thing', icon: '📡', blurb: 'A <b>test</b>', min: 1, max: 4, hasUi: true };
    const { elements, context } = tvLobby({ players: [], lobby: {} }, [...publicGames(), extra]);
    context.renderHostVotes();
    const html = elements.hostVotes.innerHTML;
    expect(elements.hostVotes.className).toBe('is-cabinets has-4');
    expect(html.slice(html.indexOf('More games'))).toContain('data-game="thing"');
    expect(html).toContain('📡');
    expect(html).toContain('A &lt;b&gt;test&lt;/b&gt;');
  });

  it('lights the cabinet with the leading game and shows who voted for it', () => {
    const { elements, context } = tvLobby({
      players: [{ ...player(1), avatar: '🐯' }, { ...player(2), avatar: '🐧' }],
      lobby: { gameSuggestions: { p1: 'tennis', p2: 'tennis' }, leadingGame: 'tennis' },
    });
    context.renderHostVotes();
    const lit = elements.hostVotes.innerHTML.split('<section class="cabinet').slice(1).filter(c => c.split('"')[0].includes('is-lit'));
    expect(lit).toHaveLength(1);
    expect(lit[0]).toContain('Action games');
    expect(lit[0]).toContain('<span class="tile-voter">🐯</span><span class="tile-voter">🐧</span><span class="lobby-vote-count">2</span>');
    expect(lit[0]).toContain('Most picked');
    expect(elements.voteCount.textContent).toBe('2 votes');
  });

  it('swaps the cabinets for quiz topics during the category vote', () => {
    const topics = [{ id: 9, name: 'General Knowledge' }, { id: 23, name: 'History' }];
    const { elements, context } = tvLobby({ players: [], lobby: { votingActive: true, availableCategories: topics, voteTallies: { 23: 3 } } });
    context.renderHostVotes();
    expect(elements.voteTitle.textContent).toBe('Pick a quiz topic');
    expect(elements.hostVotes.className).toBe('is-topics');
    expect(elements.hostVotes.innerHTML.match(/data-game="category"/g)).toHaveLength(2);
    expect(elements.hostVotes.innerHTML.match(/is-selected/g)).toHaveLength(1);
    expect(elements.voteCount.textContent).toBe('3 votes');
  });

  it('offers free seats in a small room and shows every player in a full one', () => {
    const seats = count => {
      const { elements, context } = tvLobby({ players: Array.from({ length: count }, (_, i) => player(i)), lobby: {} });
      context.renderPlayers();
      return { all: seatsOf(elements.playerGrid.innerHTML), classes: elements.playerGrid.classes };
    };
    const small = seats(6);
    expect(small.all).toHaveLength(8);
    expect(small.all.filter(s => s.includes('Scan to join'))).toHaveLength(2);
    expect([...small.classes]).toEqual([]);
    expect([...seats(12).classes]).toEqual(['is-crowded']);
    const full = seats(30);
    expect(full.all).toHaveLength(30);
    expect([...full.classes]).toEqual(['is-crowded', 'is-packed']);
  });

  it('serves tile art only for games that ship it, as self-contained SVG', () => {
    for (const g of publicGames().filter(x => x.tile)) {
      const file = new URL('../../games/' + g.folder + '/client/tile.svg', import.meta.url);
      expect(existsSync(file), g.type).toBe(true);
      const svg = readFileSync(file, 'utf8');
      expect(svg, g.type).not.toMatch(/<text|<script|href="(?!data:)/);
    }
    expect(publicGames().filter(g => g.hasUi).every(g => g.tile && g.tagline)).toBe(true);
  });

  it('keeps the elements that the live show and the card duel measure', () => {
    const host = read('host.html');
    for (const part of ['id="hostVotes"', 'class="invite-panel', 'id="qrContainer"', 'class="vote-panel', 'brand-logo']) expect(host).toContain(part);
  });
});
