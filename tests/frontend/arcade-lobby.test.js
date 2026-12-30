import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from './page-context.js';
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
  runInNewContext(read('js/game-api.js'), context);
  runInNewContext(read('js/games.js'), context);
  runInNewContext(readFileSync(new URL('../../games/arcade-tennis/client/lib/options.js', import.meta.url), 'utf8'), context);
  context.SH.fetchFigures = () => {};
  const source = read('host.html');
  const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
  runInNewContext(slice('    // Write a list only when it changed', '    // Live tallies:'), context);
  runInNewContext(slice('    function renderHostVotes(', '    function placePartyChat('), context);
  return { elements, context };
}
const seatsOf = html => html.split('<li class="lobby-seat').slice(1);
const player = i => ({ playerId: 'p' + i, username: 'Player ' + i, avatar: '🦊' });

describe('Arcade lobby on the TV', () => {
  it('groups the games in quiz, action and card cabinets, cards last, and loses none', () => {
    const { elements, context } = tvLobby({ players: [], lobby: {} });
    context.renderHostVotes();
    const cabinets = elements.hostVotes.innerHTML.split('<section class="cabinet').slice(1);
    expect(cabinets.map(c => c.match(/<h3>(.*?)<\/h3>/)[1])).toEqual(['Quiz games', 'Action games', 'Card games']);
    expect(cabinets[0]).toContain('data-game="music-quiz"');
    expect(cabinets[1]).toContain('data-game="tilt-ball"');
    expect(cabinets[2]).toContain('data-game="card-palace"');
    // A game with a picture gets a picture tile, named without the brand.
    expect(cabinets[1]).toContain('class="lobby-game-option has-picture" data-game="tennis"');
    expect(elements.hostVotes.innerHTML).not.toMatch(/lobby-game-name">Small ?hours/i);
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
    expect(elements.voteTitle.textContent).toBe('Pick your categories');
    expect(elements.hostVotes.className).toBe('is-topics');
    expect(elements.hostVotes.innerHTML.match(/data-game="category"/g)).toHaveLength(2);
    expect(elements.hostVotes.innerHTML.match(/is-selected/g)).toHaveLength(1);
    expect(elements.voteCount.textContent).toBe('3 votes');
  });

  describe('the leading game\'s settings beside the headline', () => {
    const show = (lobby, count = 2, setup) => {
      const { elements, context } = tvLobby({
        players: Array.from({ length: count }, (_, i) => player(i)),
        lobby: { leadingGame: 'tennis', gameSuggestions: { p0: 'tennis' }, gameOptions: { place: 'city', level: 'hard', length: 'short' }, vote: { voted: 1, total: count }, ...lobby },
      });
      setup?.(context);
      context.renderHostVotes();
      clearInterval(context.state.startTicker);
      return { hidden: elements.voteSettings.hidden, html: elements.voteSettings.innerHTML, hint: elements.voteHint.textContent };
    };

    it('says what is chosen, for this number of players', () => {
      expect(show({}, 1)).toMatchObject({ hidden: false, html: '<b>Tennis</b> City · Hard · 1 game' });
      expect(show({}).html).toBe('<b>Tennis</b> City · 1 game');   // the level is the computer's
      // An empty seat does not count.
      expect(show({}, 2, c => { c.state.players[1].connected = false; }).html).toContain('Hard');
    });

    it('leaves the name to the countdown', () => {
      const setup = c => { c.setInterval = () => 0; c.document.getElementById('voteTitle').querySelector = () => ({}); };
      expect(show({ countdown: { mode: 'all', secondsLeft: 9 } }, 2, setup).html).toBe('City · 1 game');
    });

    it('stays away without a leader or settings, in a pot room and during the topic vote', () => {
      for (const lobby of [{ leadingGame: null }, { leadingGame: 'quiz' }, { pot: { gameType: 'tennis', minPlayers: 4 } }, { votingActive: true, availableCategories: [] }]) {
        if (lobby.leadingGame === 'quiz') expect(show(lobby, 2, c => { c.shOptionGroups = () => []; })).toMatchObject({ hidden: true, html: '' });
        else expect(show(lobby)).toMatchObject({ hidden: true, html: '' });
      }
    });

    it('never lets a label become HTML', () => {
      const bad = c => c.SH.gameOptions('tennis', () => [{ key: 'a', title: 'A', value: 1, choices: [{ value: 1, label: '<img src=x>' }] }]);
      expect(show({}, 2, bad).html).toBe('<b>Tennis</b> &lt;img src=x&gt;');
    });

    it('tells somebody alone to press Start, because nothing counts down', () => {
      expect(show({ gameSuggestions: {}, leadingGame: null, vote: { voted: 0, total: 1 } }, 1).hint).toBe('Pick one on your phone, then press Start there.');
      expect(show({}, 1).hint).toBe('Press Start on your phone when you are ready.');
      expect(show({ leadingGame: 'quiz' }, 1).hint).toBe('Next you pick a category on your phone.');
      expect(show({ votingActive: true, availableCategories: [] }, 1).hint).toBe('Pick one on your phone, then press Start there.');
      expect(show({}).hint).toBe('Vote on your phone. The game starts when everyone has voted.');
    });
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
    // A new release gives every picture a new address, so no screen keeps an old one.
    expect(publicGames().filter(g => g.tile).every(g => /\/\d+\.\d+\.\d+-[0-9a-f]{10}\/tile\.svg$/.test(g.tile))).toBe(true);
  });

  it('keeps the elements that the live show and the card duel measure', () => {
    const host = read('host.html');
    for (const part of ['id="hostVotes"', 'class="invite-panel', 'id="qrContainer"', 'class="vote-panel', 'brand-logo']) expect(host).toContain(part);
  });
});

describe('The same lobby on the phones', () => {
  function phoneLobby(state) {
    const elements = {};
    const el = id => elements[id] ||= { style: { setProperty() {} } };
    const context = { state: { players: [], ...state }, escapeHtml, SH_GAMES: publicGames(), performance, document: { getElementById: el } };
    runInNewContext(read('js/games.js'), context);
    const source = read('player.html');
    const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
    runInNewContext(slice('    function connectedCount(', '    function renderLobby('), context);
    runInNewContext(slice('    function renderVoteList(', '    // Write a list only when it changed'), context);
    runInNewContext(slice('    // Write a list only when it changed', '    // --- Quiz category vote ---'), context);
    return { elements, context };
  }
  const order = html => [...html.matchAll(/<h3>(.*?)<\/h3>|data-game="(.*?)"/g)].map(m => m[1] || m[2]);
  const two = [{ ...player(1), avatar: '🐯' }, { ...player(2), avatar: '🐧' }];

  it('has the sections and games of the TV, in the same order and colours', () => {
    const phone = phoneLobby({ players: two });
    phone.context.renderVoteList();
    const tv = tvLobby({ players: two, lobby: {} });
    tv.context.renderHostVotes();
    expect(order(phone.elements.voteList.innerHTML)).toEqual(order(tv.elements.hostVotes.innerHTML));
    const colours = html => html.match(/--game-color:#[0-9a-f]{6}/gi);
    expect(colours(phone.elements.voteList.innerHTML)).toEqual(colours(tv.elements.hostVotes.innerHTML));
  });

  it('marks your own pick, and the most picked game, on tiles you can tap', () => {
    const { elements, context } = phoneLobby({ players: two, playerId: 'p1', gameSuggestions: { p1: 'tennis', p2: 'quiz' }, leadingGame: 'quiz' });
    context.renderVoteList();
    const tiles = elements.voteList.innerHTML.split('<button').slice(1);
    const tile = type => tiles.find(t => t.includes(`data-game="${type}"`));
    expect(tile('tennis')).toContain('is-selected');
    expect(tile('tennis')).toContain('aria-pressed="true"');
    expect(tile('tennis')).toContain('✓ Your vote');
    expect(tile('quiz')).not.toContain('is-selected');
    expect(tile('quiz')).toContain('Most picked');
    expect(tile('quiz')).toContain('onclick="suggestGame(this.dataset.game)"');
  });

  it('keeps a game that needs other numbers of players in its place, and says why', () => {
    const { elements, context } = phoneLobby({ players: [player(1), player(2), player(3)] });
    context.renderVoteList();
    const gin = elements.voteList.innerHTML.split('<button').find(t => t.includes('data-game="card-gin-rummy"'));
    expect(gin).toContain('disabled');
    expect(gin).toContain('Max 2');
  });

  it('shows only the pot game in a pot room', () => {
    const { elements, context } = phoneLobby({ players: two, pot: { gameType: 'music-quiz' } });
    context.renderVoteList();
    expect(order(elements.voteList.innerHTML)).toEqual(['Quiz games', 'music-quiz']);
  });

  it('leaves the tiles alone when nothing changed, so a tap is not lost', () => {
    const { elements, context } = phoneLobby({ players: two });
    context.renderVoteList();
    elements.voteList.innerHTML = 'untouched';
    context.renderVoteList();
    expect(elements.voteList.innerHTML).toBe('untouched');
  });

  it('shows the players as on the TV, with you marked', () => {
    const { elements, context } = phoneLobby({ playerId: 'p2', players: [{ ...player(1), voted: true }, player(2)] });
    context.renderLobbyPlayers();
    const seats = seatsOf(elements.lobbyPlayers.innerHTML);
    expect(seats).toHaveLength(2);
    expect(seats[0]).toContain('seat-voted">✓');
    expect(seats[1]).toContain('is-me');
    expect(elements.categoryPlayers.innerHTML).toBe(elements.lobbyPlayers.innerHTML);
  });
});
