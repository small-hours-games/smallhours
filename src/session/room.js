// Small Hours - Room Management
// Each room represents a lobby where players gather and play mini-games.

import { DEFAULT_SETTINGS } from './room-settings.js';
import { createGame, processAction, getView, checkEnd } from '../engine/engine.js';
import { AI_PERSONAS } from '../engine/bots/personas.js';
import { getGame, listGames, resolveGameId, screensOf } from '../games/registry.js';
import { isGameVisibleInLobby } from '../games/visibility.js';
import { randomBytes } from 'node:crypto';
import { questionHistory } from '../fetcher/question-history.js';
import { gameStarted, gameEnded } from '../stats/recorder.js';
import { potPublicState, forgetPotPlayer, abortPotGame, paidPlayerIds, potStartBlocker } from '../pot/pot-room.js';

const AVATAR_POOL = [
  '\u{1F98A}', '\u{1F438}', '\u{1F43C}', '\u{1F981}', '\u{1F42F}',
  '\u{1F98B}', '\u{1F428}', '\u{1F427}', '\u{1F984}', '\u{1F419}',
  '\u{1F996}', '\u{1F43B}', '\u{1F980}', '\u{1F9A9}', '\u{1F42C}',
  '\u{1F9DD}', '\u{1F994}', '\u{1F9A6}', '\u{1F99C}', '\u{1F433}',
];

// Characters that can appear in room codes (excludes I, O, S)
const CODE_CHARS = 'ABCDEFGHJKLMNPQRTUVWXYZ0123456789';

let playerCounter = 0;
let observerCounter = 0;

function generatePlayerId() {
  playerCounter += 1;
  return `player_${Date.now()}_${playerCounter}`;
}

// Cryptographically unguessable token used to authenticate reconnection /
// session reclaim, so identity cannot be hijacked by guessing a username.
// Uses crypto.randomBytes (not Math.random) since this token is the
// player's identity secret.
function generateReconnectToken() {
  return `rt_${randomBytes(18).toString('base64url')}`;
}

function generateObserverId() {
  observerCounter += 1;
  return `observer_${Date.now()}_${observerCounter}`;
}

/**
 * Generate a random 4-character room code.
 * Uses alphanumeric characters excluding I, O, S to avoid confusion.
 */
export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

/**
 * Deterministic avatar selection based on username hash.
 */
function avatarFromUsername(username) {
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = ((hash << 5) - hash + username.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % AVATAR_POOL.length;
  return AVATAR_POOL[index];
}

/**
 * Sanitize a username: strip HTML tags, trim, cap at 20 chars.
 */
function sanitizeUsername(raw) {
  const stripped = String(raw).replace(/<[^>]*>/g, '').trim();
  return stripped.slice(0, 20) || 'Player';
}

// Capacity limits to bound per-room state (DoS protection).
const MAX_PLAYERS = 30;
const MAX_OBSERVERS = 30;

const MAX_OPTIONS_LENGTH = 1000;   // JSON characters of one game's options

export { AVATAR_POOL };

/** The keys with the most votes: one winner, or several when tied. */
function mostVoted(votes) {
  const tallies = new Map();
  for (const pick of votes.values()) tallies.set(pick, (tallies.get(pick) || 0) + 1);
  const most = Math.max(0, ...tallies.values());
  return [...tallies.keys()].filter(pick => tallies.get(pick) === most);
}

function winnerOf(tied, drawn) {
  if (tied.length === 1) return tied[0];
  return tied.includes(drawn) ? drawn : null;
}

export class Room {
  constructor(code) {
    this.code = code;
    this.players = new Map();
    this.observers = new Map();
    this.game = null;
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    this.language = DEFAULT_SETTINGS.language;        // what everyone shares (room-settings.js)
    this.simpleTiles = DEFAULT_SETTINGS.simpleTiles;
    this.settingsChosen = false;         // somebody here picked them; a TV's old choice no longer counts
    this.gameSuggestions = new Map();
    this.usedQuestionIds = new Set();
    this.categoryVotes = new Map();      // Map<playerId, categoryId>
    this.availableCategories = [];       // [{id, name}]
    this.categoryGame = null;            // the game whose categories are voted on
    this.categoryDraw = new Map();       // Map<categoryId, number>: who goes first among equally many votes
    this.votingActive = false;
    this.tiePick = {};                   // { game }: who won the draw while they are tied
    this.gameOptions = new Map();        // Map<gameType, config>: options picked by its voters
    this.autoStart = null;               // running countdown: { mode, stage, endsAt } (transport/auto-start.js)
    this.stateVersion = 0;
    this.screens = [];                   // the versions whose screens the running game uses (screensOf)
    this.bots = [];                      // AI seats of the running game: [{ playerId, username, avatar }]
    this.startingGame = false;           // a game is being prepared; further starts are ignored
    this.pot = null;                     // pot rooms only: stake, payments and payouts (src/pot/pot-room.js)
  }

  /**
   * Add a player to the room.
   * Returns { playerId, avatar }.
   */
  addPlayer(username) {
    if (this.players.size >= MAX_PLAYERS) {
      throw new Error('Room is full');
    }
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    const clean = sanitizeUsername(username);
    const playerId = generatePlayerId();
    const avatar = this.freeAvatar(avatarFromUsername(clean));
    const reconnectToken = generateReconnectToken();

    this.players.set(playerId, {
      username: clean,
      avatar,
      ready: false,
      isBot: false,
      connected: true,
      lastSeen: Date.now(),
      sessionScore: 0,
      reconnectToken,
    });

    return { playerId, avatar, reconnectToken };
  }

  /** Avatars other players in the room already have. */
  takenAvatars(exceptId) {
    const taken = new Set();
    for (const [id, p] of this.players) if (id !== exceptId) taken.add(p.avatar);
    return taken;
  }

  /**
   * The preferred avatar if nobody has it yet, otherwise the next free one in the pool,
   * so faces on the TV tell players apart. With more players than avatars, repeats are allowed.
   */
  freeAvatar(preferred, exceptId) {
    const taken = this.takenAvatars(exceptId);
    if (!taken.has(preferred)) return preferred;
    const start = Math.max(0, AVATAR_POOL.indexOf(preferred));
    for (let i = 1; i <= AVATAR_POOL.length; i++) {
      const candidate = AVATAR_POOL[(start + i) % AVATAR_POOL.length];
      if (!taken.has(candidate)) return candidate;
    }
    return preferred;
  }

  /**
   * A player picks their own avatar from the pool.
   * Returns { ok: true, avatar } or { ok: false, error }.
   */
  setAvatar(playerId, avatar) {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Not in this room' };
    if (!AVATAR_POOL.includes(avatar)) return { ok: false, error: 'Unknown avatar' };
    if (player.avatar === avatar) return { ok: true, avatar };
    if (this.takenAvatars(playerId).has(avatar)) return { ok: false, error: 'Someone already has that avatar' };
    player.avatar = avatar;
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    return { ok: true, avatar };
  }

  /**
   * Update a player's display nickname.
   * Returns { ok: true, username } or { ok: false, error }.
   */
  setUsername(playerId, username) {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: 'Not in this room' };
    const clean = String(username || '').replace(/<[^>]*>/g, '').trim().slice(0, 20);
    if (!clean) return { ok: false, error: 'Nickname cannot be empty' };
    if (player.username === clean) return { ok: true, username: clean };
    player.username = clean;
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    return { ok: true, username: clean };
  }

  /**
   * Remove a player from the room.
   * NOTE: When a player is removed their sessionScore is lost along with their record.
   */
  removePlayer(playerId) {
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    if (!this.players.has(playerId)) return;

    this.players.delete(playerId);
    forgetPotPlayer(this, playerId);
    this.gameSuggestions.delete(playerId);
    this.categoryVotes.delete(playerId);
  }

  /**
   * Add an observer to the room.
   * Returns { observerId }.
   */
  addObserver(username) {
    if (this.observers.size >= MAX_OBSERVERS) {
      throw new Error('Too many observers');
    }
    this.lastActivity = Date.now();
    const clean = sanitizeUsername(username);
    const observerId = generateObserverId();
    this.observers.set(observerId, {
      username: clean,
      connected: true,
      lastSeen: Date.now(),
    });
    return { observerId };
  }

  /**
   * Remove an observer from the room.
   */
  removeObserver(observerId) {
    this.lastActivity = Date.now();
    this.observers.delete(observerId);
  }

  /**
   * Set a player's ready status.
   */
  setReady(playerId, ready) {
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    const player = this.players.get(playerId);
    if (player) {
      player.ready = !!ready;
    }
  }

  /**
   * Record a player's vote for a game; null takes it back.
   */
  suggestGame(playerId, gameType) {
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    if (!this.players.has(playerId)) return;
    if (gameType === null) this.gameSuggestions.delete(playerId);
    else this.gameSuggestions.set(playerId, gameType);
  }

  /** The players whose votes count: those who are here and, in a pot room, have paid. */
  voterIds() {
    if (this.pot) return paidPlayerIds(this);
    return [...this.players.entries()].filter(([, p]) => p.connected).map(([id]) => id);
  }

  /** Votes that count, for games this many players can play: Map<playerId, gameType>. */
  countedGameVotes() {
    const playable = new Set(this.availableGames().flatMap(g => [g.type, ...(g.aliases || [])]));
    return new Map(this.voterIds()
      .filter(id => playable.has(this.gameSuggestions.get(id)))
      .map(id => [id, this.gameSuggestions.get(id)]));
  }

  countedCategoryVotes() {
    return new Map(this.voterIds().filter(id => this.categoryVotes.has(id)).map(id => [id, this.categoryVotes.get(id)]));
  }

  /** Has this player done their part to start? A vote, or Ready in a pot room (its game is set). */
  votedIds() {
    if (this.votingActive) return [...this.countedCategoryVotes().keys()];
    if (this.pot) return this.voterIds().filter(id => this.players.get(id).ready);
    return [...this.countedGameVotes().keys()];
  }

  voteStatus() {
    return {
      stage: this.votingActive ? 'category' : this.pot ? 'pot' : 'game',
      voted: this.votedIds().length,
      total: this.voterIds().length,
    };
  }

  potCanStart() {
    return !potStartBlocker(this, this.pot?.gameType);
  }

  /** Draw the game at random when the vote is tied. A draw stands for as long as the tie does. */
  drawTie() {
    const tied = mostVoted(this.countedGameVotes());
    // Once Quiz has won and its topics are up, a tie with another game keeps Quiz.
    if (tied.length === 1 && this.votingActive) this.tiePick.game = tied[0];
    else if (tied.length < 2) delete this.tiePick.game;
    else if (!tied.includes(this.tiePick.game)) this.tiePick.game = tied[Math.floor(Math.random() * tied.length)];
  }

  /** While categories are voted on, the players may still switch to another game. */
  topicsStillWanted() {
    if (this.pot) return true;
    this.drawTie();
    const winner = getGame(this.resolveWinningGame());
    return Boolean(winner?.categoryVote) && (!this.categoryGame || winner.id === this.categoryGame);
  }

  /** The most-voted game, or null when nobody has voted or a tie is not drawn yet. */
  resolveWinningGame() {
    return winnerOf(mostVoted(this.countedGameVotes()), this.tiePick.game);
  }

  /** Does the game that is about to start have settings its voters may want time for? */
  leadingGameHasOptions() {
    return Boolean(getGame(this.resolveWinningGame())?.hasOptions);
  }

  /** Open the vote on a game's categories: [{ id, name }]. */
  openCategories(gameType, categories) {
    this.categoryVotes.clear();
    this.availableCategories = categories;
    this.categoryGame = getGame(gameType)?.id ?? null;
    this.categoryDraw = new Map(categories.map(c => [c.id, Math.random()]));
    this.votingActive = !this.game;
  }

  /** Every category somebody chose, most votes first; the draw made at the opening settles a tie. */
  chosenCategories() {
    const tallies = this.categoryTallies();
    const draw = id => this.categoryDraw.get(id) ?? 0;
    return this.availableCategories.map(c => c.id).filter(id => tallies[id])
      .sort((a, b) => tallies[b] - tallies[a] || draw(a) - draw(b));
  }

  categoryTallies() {
    const tallies = {};
    for (const id of this.countedCategoryVotes().values()) tallies[id] = (tallies[id] || 0) + 1;
    return tallies;
  }

  /** How many questions each chosen category gets, for the screens: { [categoryId]: number }. */
  categoryShares() {
    const game = getGame(this.categoryGame);
    const shares = game?.categoryShares?.(this.chosenCategories(), this.optionsFor(this.categoryGame)) || [];
    return Object.fromEntries(shares.map(s => [s.id, s.count]));
  }

  /**
   * Set the options (AI seats, decks, …) of the leading game. Only its voters may.
   * Returns true when something was set.
   */
  setGameOptions(playerId, gameType, config) {
    if (this.pot || this.votingActive || gameType !== this.resolveWinningGame()) return false;
    if (this.countedGameVotes().get(playerId) !== gameType) return false;
    if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
    if (JSON.stringify(config).length > MAX_OPTIONS_LENGTH) return false;
    this.gameOptions.set(gameType, config);
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    return true;
  }

  /** Language and board style, for the whole room. Returns true when something changed. */
  setSettings({ language = this.language, simpleTiles = this.simpleTiles }, { restore = false } = {}) {
    if (restore && this.settingsChosen) return false;
    if (!restore) this.settingsChosen = true;
    if (language === this.language && simpleTiles === this.simpleTiles) return false;
    this.language = language;
    this.simpleTiles = simpleTiles;
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    return true;
  }

  /** The options the leading game starts with; alone, that includes the AI seats. */
  optionsFor(gameType) {
    const config = { ...this.gameOptions.get(gameType) };
    const entry = getGame(gameType);
    const bots = entry ? this.aiSeatCount(entry, this.voterIds().length, config) : 0;
    if (bots) config.bots = bots;
    return config;
  }

  /** Forget every vote: after a start, or when a start failed, so it isn't retried forever. */
  clearVotes() {
    this.gameSuggestions.clear();
    for (const player of this.players.values()) player.ready = false;
    this.closeCategoryVote();
    this.tiePick = {};
  }

  closeCategoryVote() {
    this.categoryVotes.clear();
    this.availableCategories = [];
    this.categoryGame = null;
    this.categoryDraw.clear();
    this.votingActive = false;
  }

  /**
   * Return the list of games compatible with the current connected player count.
   */
  availableGames() {
    const count = [...this.players.values()].filter(p => p.connected).length;
    return listGames()
      .filter(g => (!this.pot || g.id === this.pot.gameType))
      .filter(g => (this.pot || isGameVisibleInLobby(g)) && ((count >= g.min && count <= g.max) || (count === 1 && g.ai)))
      .map(g => ({
        type: g.id, label: g.label, minPlayers: g.min, maxPlayers: g.max,
        ...(Array.isArray(g.aliases) && g.aliases.length ? { aliases: g.aliases } : {}),
        ...(count === 1 && g.ai && count < g.min ? { vsAi: true } : {}),
      }));
  }

  aiSeatCount(entry, humans, config = {}) {
    if (!entry.ai || humans !== 1) return 0;
    let max = Math.min(entry.ai.max, entry.max - humans);
    if (entry.ai.cardsPerSeat) {
      const decks = Number(config.decks) || 1;
      max = Math.min(max, Math.floor((52 * decks) / entry.ai.cardsPerSeat) - humans);
    }
    const wanted = Number.isInteger(config.bots) ? config.bots : entry.ai.default;
    return Math.max(Math.max(1, entry.min - humans), Math.min(wanted, max));
  }

  /**
   * Get the current lobby state suitable for broadcast.
   */
  getState() {
    const voted = new Set(this.votedIds());
    const players = [];
    for (const [id, p] of this.players) {
      players.push({
        playerId: id,
        username: p.username,
        avatar: p.avatar,
        ready: p.ready,
        voted: voted.has(id),
        isBot: p.isBot,
        connected: p.connected,
        sessionScore: p.sessionScore,
      });
    }

    const suggestions = {};
    for (const [id, gameType] of this.gameSuggestions) {
      if (this.players.get(id)?.connected) suggestions[id] = gameType;
    }

    const leadingGame = this.resolveWinningGame();
    const { stage, ...vote } = this.voteStatus();
    const state = {
      code: this.code,
      players,
      gameRunning: this.game !== null,
      gameSuggestions: suggestions,
      leadingGame,
      gameOptions: leadingGame ? this.optionsFor(leadingGame) : {},
      vote,
      starting: this.startingGame,
      countdown: null,
      language: this.language,
      simpleTiles: this.simpleTiles,
      observerCount: this.observers.size,
    };
    if (this.autoStart && !this.game) {
      const { mode, endsAt } = this.autoStart;
      const tie = stage === 'game' ? this.tiePick.game : undefined;
      // Seconds left, not a deadline: the screens' clocks differ.
      state.countdown = { mode, secondsLeft: Math.max(0, endsAt - Date.now()) / 1000, tie: tie !== undefined };
    }
    if (this.pot) state.pot = potPublicState(this);

    if (this.votingActive) {
      state.votingActive = true;
      state.availableCategories = this.availableCategories;
      state.voteTallies = this.categoryTallies();
      state.categoryShares = this.categoryShares();
    }

    return state;
  }

  /**
   * Start a mini-game in this room.
   * Creates a game instance via the engine.
   */
  async startGame(gameType, config = {}) {
    const entry = getGame(gameType);
    if (!entry) throw new Error(`Unknown game type: ${gameType}`);
    const canonicalType = entry.id;
    const screens = screensOf(entry);   // before any await: rules and screens of the same moment
    const connectedCount = [...this.players.values()].filter(p => p.connected).length;
    const botCount = this.aiSeatCount(entry, connectedCount, config);
    if (connectedCount + botCount < entry.min) throw new Error(`${entry.label} requires at least ${entry.min} players`);
    if (connectedCount > entry.max) throw new Error(`${entry.label} supports at most ${entry.max} players`);

    const playerIds = [];
    for (const [id, p] of this.players) {
      // In a pot room only those who paid in play; the others watch.
      if (p.connected && (!this.pot || this.pot.entries.get(id)?.paid)) playerIds.push(id);
    }
    // Each AI seat is a character: its own name, face and way of playing (personas.js).
    const bots = AI_PERSONAS.slice(0, botCount).map((p, i) => ({ playerId: `bot_${i + 1}`, username: p.name, avatar: p.avatar }));
    playerIds.push(...bots.map(b => b.playerId));

    // The language is the room's, never a phone's: options from a phone can't set it.
    // A pot is played for money, so its quiz keeps the plain rules (see classic in quiz-engine.js).
    let gameConfig = { ...config, language: this.language, classic: Boolean(this.pot) };

    // Let the game definition prepare its own config (fetch questions, load files, etc.)
    if (entry.prepare) {
      // Oldest first. Trivia has one queue for all rooms; anything else is this room's own memory.
      const queue = await questionHistory.queue();
      const queued = new Set(queue);
      const seen = new Set([...[...this.usedQuestionIds].filter(id => !queued.has(id)), ...queue]);
      const result = await entry.prepare(gameConfig, { usedQuestionIds: seen });
      gameConfig = result.config;
      for (const id of result.trackIds ?? []) {
        this.usedQuestionIds.delete(id);
        this.usedQuestionIds.add(id);
      }
      // Only trivia: Music Quiz picks from live playlists, custom quizzes own a fixed list.
      const trivia = (result.trackIds ?? []).filter(id => id.startsWith('otdb_'));
      this.queuedQuestions = trivia.length ? { ids: trivia, undo: await questionHistory.record(trivia) } : null;
    }

    this.lastActivity = Date.now();
    this.game = createGame(entry, { players: playerIds, config: gameConfig });
    this.gameType = gameType;
    this.gameConfig = config;
    this.screens = screens;
    this.bots = bots;
    this.clearVotes();
    gameStarted(this, playerIds);
    return this.game;
  }

  /**
   * End the current game and return to the lobby.
   */
  /**
   * Award session scores to players. Scores is { [playerId]: number }.
   * Adds to each player's sessionScore (the persistent lobby leaderboard).
   */
  awardScores(scores) {
    if (!scores || typeof scores !== 'object') return;
    for (const [id, delta] of Object.entries(scores)) {
      const player = this.players.get(id);
      if (player) {
        player.sessionScore = (player.sessionScore || 0) + Number(delta || 0);
      }
    }
    this.stateVersion += 1;
    this.lastActivity = Date.now();
  }

  /** Questions the game never got to keep their place in the queue. */
  releaseUnshownQuestions() {
    const { queuedQuestions, game } = this;
    this.queuedQuestions = null;
    if (!queuedQuestions || !game?.state?.questions) return;
    const { questions, currentQuestion, phase } = game.state;
    const shown = phase === 'countdown' || phase === 'between' ? currentQuestion : currentQuestion + 1;
    const unshown = questions.slice(shown).map(q => q.id);
    if (unshown.length === 0) return;
    for (const id of unshown) this.usedQuestionIds.delete(id);
    questionHistory.release(unshown, queuedQuestions.undo).catch(() => {});
  }

  endGame() {
    gameEnded(this, 'left');   // unless somebody has already told why it ends
    this.releaseUnshownQuestions();
    abortPotGame(this);   // a pot game stopped before its end opens the pot again
    this.stateVersion += 1;
    this.lastActivity = Date.now();
    this.game = null;
    this.screens = [];
    this.bots = [];
    // Reset ready states
    for (const [, player] of this.players) {
      player.ready = false;
    }
    this.closeCategoryVote();
  }

  /**
   * Serializable representation of the room.
   */
  toJSON() {
    const players = {};
    for (const [id, p] of this.players) {
      players[id] = { ...p };
    }

    const suggestions = {};
    for (const [id, gameType] of this.gameSuggestions) {
      suggestions[id] = gameType;
    }

    return {
      code: this.code,
      players,
      game: this.game ? { id: this.game.id } : null,
      createdAt: this.createdAt,
      lastActivity: this.lastActivity,
      language: this.language,
      gameSuggestions: suggestions,
    };
  }
}
