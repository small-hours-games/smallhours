import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { publicGames, listGames } from '../../src/games/registry.js';
import { resetVisibilityCacheForTest } from '../../src/games/visibility.js';
const read = file => readFileSync(new URL('../../public/' + file, import.meta.url), 'utf8');
function loadCatalog(context) {
  context.SH_GAMES = publicGames();
  runInNewContext(read('js/games.js'), context);
}
const escapeHtml = text => String(text).replaceAll('<', '&lt;').replaceAll('>', '&gt;');

describe('Light lobby uses the multiplayer state', () => {
  it('renders phone votes with real selection, counts and player limits', () => {
    const context = {
      state: { playerId: 'p1', gameSuggestions: { p1: 'quiz', p2: 'quiz' }, leadingGame: 'quiz' },
      gameBlocker: game => game.type === 'card-palace' ? '2+ players' : null,
      gameBlurb: game => game.blurb,
      escapeHtml,
    };
    const list = {};
    context.document = { getElementById: () => list };
    loadCatalog(context);
    const source = read('player.html');
    runInNewContext(source.slice(source.indexOf('    function renderVoteList('), source.indexOf('    function suggestGame(')), context);
    context.renderVoteList();
    expect(list.innerHTML).toContain('data-game="quiz" aria-pressed="true"');
    expect(list.innerHTML).toContain('lobby-vote-count">2</span>');
    expect(list.innerHTML).toContain('onclick="suggestGame(this.dataset.game)"');
    expect(list.innerHTML).toContain('data-game="card-palace" aria-pressed="false" disabled');
    expect(list.innerHTML).toContain('2+ players');
  });
  it('lets a lone player pick the card games against AI, and only then (resolving both card-* IDs and legacy aliases)', () => {
    const context = { state: { players: [{ playerId: 'p1', connected: true }] } };
    loadCatalog(context);
    const source = read('player.html');
    runInNewContext(source.slice(source.indexOf('    function connectedCount('), source.indexOf('    function renderLobby(')), context);
    const gin = context.shGame('card-gin-rummy');
    const palace = context.shGame('card-palace');
    expect(context.shGame('gin-rummy')).toBe(gin);
    expect(context.shGame('shithead')).toBe(palace);
    expect(context.gameBlocker(gin)).toBeNull();
    expect(context.gameBlurb(palace)).toMatch(/Solo vs AI/);
    context.state.players.push({ playerId: 'p2', connected: true }, { playerId: 'p3', connected: true });
    expect(context.gameBlocker(gin)).toBe('Max 2');
    expect(context.gameBlurb(palace)).toBe(palace.blurb);
  });

  it('uses live TV tallies and moves the same chat panel between lobby and gameplay', () => {
    const elements = {};
    const document = {
      getElementById: id => elements[id] ||= { style: {}, children: [], appendChild(child) { this.children.push(child); } },
      body: { classList: { toggle() {} }, appendChild: child => { document.body.child = child; } },
    };
    const context = { state: { lobby: { gameSuggestions: { p1: 'music-quiz' }, leadingGame: 'music-quiz' } }, document, escapeHtml };
    loadCatalog(context);
    const source = read('host.html');
    runInNewContext(source.slice(source.indexOf('    function renderHostVotes('), source.indexOf('    // --- Render: Game ---')), context);
    context.renderHostVotes();
    expect(elements.hostVotes.innerHTML).toContain('is-selected" data-game="music-quiz"');
    expect(elements.voteCount.textContent).toBe('1 vote');
    context.placePartyChat(false);
    const panel = elements.chatPanel;
    expect(elements.lobbyChatMount.children[0]).toBe(panel);
    expect(panel.style.display).toBe('flex');
    context.placePartyChat(true);
    expect(document.body.child).toBe(panel);
    expect(panel.style.display).toBe('none');
    elements.chatMessages.children.push({});
    context.placePartyChat(true);
    expect(panel.style.display).toBe('flex');
    context.placePartyChat(false);
    expect(elements.lobbyChatMount.children.at(-1)).toBe(panel);
  });

  it('positions the 3D Lion & Frog card duel strictly to the right of the QR code panel and stops in-game', () => {
    const stageEl = {
      id: 'mascotDuelStage',
      style: {},
      dataset: {},
      innerHTML: '',
      classList: {
        classes: new Set(),
        add(...names) { names.forEach(n => this.classes.add(n)); },
        remove(...names) { names.forEach(n => this.classes.delete(n)); },
        contains(name) { return this.classes.has(name); },
      },
      querySelectorAll: () => [],
      querySelector: () => null,
    };
    const invitePanel = { getBoundingClientRect: () => ({ left: 24, right: 392 }) };
    const qrContainer = { getBoundingClientRect: () => ({ left: 100, right: 280 }) };
    const bodyClasses = new Set();
    const document = {
      getElementById: id => (id === 'mascotDuelStage' ? stageEl : id === 'qrContainer' ? qrContainer : null),
      querySelector: sel => (sel === '.invite-panel' ? invitePanel : null),
      body: {
        classList: {
          contains: name => bodyClasses.has(name),
        },
      },
    };
    const context = { document, window: { addEventListener() {} }, setTimeout: () => 1, clearTimeout() {} };
    runInNewContext(read('js/mascot-duel.js'), context);

    const duel = context.createMascotDuel({ document, window: context.window });
    duel.start();

    // Must be placed strictly to the right of .invite-panel (392 + 24 = 416px)
    expect(Number(stageEl.dataset.safeLeft)).toBeGreaterThanOrEqual(416);
    expect(stageEl.style.left).toBe('416px');
    expect(stageEl.innerHTML).toContain('duel-fighter-lion');
    expect(stageEl.innerHTML).toContain('duel-fighter-frog');
    expect(stageEl.innerHTML).toContain('duel-card-stack-lion');
    expect(stageEl.innerHTML).toContain('duel-card-stack-frog');

    expect(duel.triggerDuel()).toBe(true);
    expect(duel.isRunning()).toBe(true);
    expect(stageEl.classList.contains('is-active')).toBe(true);
    expect(duel.getLastChaseDirection()).toBe('left');
    expect(stageEl.dataset.chaseDirection).toBe('left');

    // Stop and trigger the next duel: it should alternate and chase out to the right
    duel.stopDuel();
    expect(duel.triggerDuel()).toBe(true);
    expect(duel.getLastChaseDirection()).toBe('right');
    expect(stageEl.dataset.chaseDirection).toBe('right');

    // Entering a game immediately stops and hides the duel
    duel.setLobbyActive(false);
    expect(duel.isRunning()).toBe(false);
    expect(stageEl.classList.contains('is-active')).toBe(false);
  });

  it('removes bottom-left wobbling mascots and places wobbling avatar glyph next to contestant name', () => {
    const hostSource = read('host.html');
    expect(hostSource).not.toContain('class="lobby-mascots"');

    const elements = {};
    const document = {
      getElementById: id => (elements[id] ||= { style: { setProperty() {} }, classList: { toggle() {} }, innerHTML: '', textContent: '' }),
    };
    const context = {
      performance: { now: () => 1234 },
      state: {
        players: [{ playerId: 'p1', name: 'Alice', avatar: '🦁', connected: true, isAdmin: true, sessionScore: 10 }],
        lobby: { gameSuggestions: { p1: 'quiz' } },
      },
      document,
      escapeHtml,
    };
    loadCatalog(context);
    runInNewContext(
      hostSource.slice(hostSource.indexOf('    // Write a list only when it changed'), hostSource.indexOf('    // Live tallies:')),
      context
    );
    context.renderPlayers();
    expect(elements.playerGrid.innerHTML).toContain('<span class="lobby-avatar-glyph">🦁</span>');
    expect(elements.playerGrid.innerHTML).toContain('Alice');
  });

  it('gives every built-in game (including arcade and admin-activated games) a coloured panel in light-lobby.css and shows activated games on the TV', () => {
    const css = read('css/light-lobby.css');
    for (const game of listGames().filter(g => !g.isCustom)) {
      expect(css).toContain(`.lobby-game-option[data-game="${game.id}"]`);
      expect(game.theme?.color).toMatch(/^#[0-9a-f]{6}$/i);
      for (const alias of game.aliases || []) {
        expect(css).toContain(`.lobby-game-option[data-game="${alias}"]`);
      }
    }

    // When an admin activates a dev/hidden game (e.g. sensor-lab), it gets hasUi: true and appears in TV hostVotes
    resetVisibilityCacheForTest({ 'sensor-lab': true });
    try {
      const visible = publicGames();
      const sensorLab = visible.find(g => g.type === 'sensor-lab');
      expect(sensorLab).toBeDefined();
      expect(sensorLab.hasUi).toBe(true);

      const elements = {};
      const document = {
        getElementById: id => (elements[id] ||= { style: {}, children: [], innerHTML: '', textContent: '' }),
      };
      const context = { state: { lobby: { gameSuggestions: {} } }, document, escapeHtml, SH_GAMES: visible };
      runInNewContext(read('js/games.js'), context);
      const source = read('host.html');
      runInNewContext(source.slice(source.indexOf('    function renderHostVotes('), source.indexOf('    function placePartyChat(')), context);
      context.renderHostVotes();
      expect(elements.hostVotes.innerHTML).toContain('data-game="sensor-lab"');
      expect(elements.hostVotes.innerHTML).toContain('data-game="tilt-ball"');
      expect(elements.hostVotes.innerHTML).toContain('data-game="tennis"');
      expect(elements.hostVotes.innerHTML).toContain('data-game="runner"');
    } finally {
      resetVisibilityCacheForTest({});
    }
  });

  it('zooms out the TV lobby further on ?tv=1 / Android TV APK viewports while keeping desktop scale unchanged', () => {
    const hostHtml = read('host.html');
    const scriptStart = hostHtml.indexOf('<script>') + '<script>'.length;
    const scriptEnd = hostHtml.indexOf('</script>', scriptStart);
    const scaleScript = hostHtml.slice(scriptStart, scriptEnd);

    function measureScale({ width, height, search = '', userAgent = 'Mozilla/5.0' }) {
      const props = {};
      const ctx = {
        location: { search },
        navigator: { userAgent },
        URLSearchParams,
        localStorage: { getItem: () => null, setItem() {} },
        window: { innerWidth: width, innerHeight: height, addEventListener() {} },
        document: { documentElement: { style: { setProperty: (k, v) => { props[k] = v; } } } },
        setTimeout,
        clearTimeout,
      };
      runInNewContext(scaleScript, ctx);
      return Number(props['--host-scale']);
    }

    // Android TV APK (?tv=1) at 960x540 (1080p xhdpi), 1280x720, and 1920x1080 zooms out cleanly
    expect(measureScale({ width: 960, height: 540, search: '?tv=1' })).toBe(0.56);
    expect(measureScale({ width: 1280, height: 720, search: '?tv=1' })).toBe(0.69);
    expect(measureScale({ width: 1920, height: 1080, search: '?tv=1' })).toBe(1.04);

    // Desktop browser keeps the standard scale
    expect(measureScale({ width: 1920, height: 1080 })).toBe(1.2);
    expect(measureScale({ width: 1280, height: 720 })).toBe(0.9);
  });
});
