// Pretend phones for testing: they join a room, vote for a game and answer quiz questions. On a local
// server they also play card games (the game's own AI chooses, DEV_AUTO_MOVE) and arcade games (pilots.js).
// In other games they take their seats and watch.

const NAMES = ['Test Ada', 'Test Bo', 'Test Cleo', 'Test Dag', 'Test Eva', 'Test Finn', 'Test Gry', 'Test Hugo'];
export const MAX_PHONES = NAMES.length;
const AGAIN_MS = 7000;        // the TV shows the ending for a few seconds
const MOVE_MS = 700;

/**
 * Resolves with { ended, answers, games, players: [{ name, score }] } when the game is over or `signal` stops it.
 * options: the game's lobby settings. pilot: see pilots.js. auto: ask the local server for the AI's moves.
 * rounds: play so many games in a row in the same room. onGame(n): one more game is over.
 */
export function runPhones({ server, code, game, count, io, signal, options, pilot, auto = false, rounds = 1, onGame = () => {} }) {
  const Socket = io.WebSocket || globalThis.WebSocket;
  const url = `${server.replace(/^http/, 'ws')}/ws/player/${code}`;
  let answers = 0, games = 0;
  let started = false, resting = false, again = null;
  return new Promise((resolve, reject) => {
    const phones = [];
    let closing = false;
    const quiet = phone => { clearTimeout(phone.timer); clearInterval(phone.playing); phone.playing = null; };
    const finish = (error, state) => {
      if (closing) return;
      closing = true;
      clearTimeout(again);
      for (const p of phones) { quiet(p); p.ws.close(); }
      if (error) return reject(error);
      const scores = state?.finalScores || state?.scores || {};
      resolve({ ended: Boolean(state), answers, ...(rounds > 1 ? { games } : {}), players: phones.map(p => ({ name: p.name, score: scores[p.id] ?? null })) });
    };
    signal?.addEventListener('abort', () => finish(), { once: true });
    if (signal?.aborted) return finish();

    for (const name of NAMES.slice(0, count)) {
      const phone = { name, ws: new Socket(url), id: null, topic: false, asked: null, timer: null, playing: null, state: {}, n: 0, set: false };
      phones.push(phone);
      const say = msg => { if (phone.ws.readyState === 1) phone.ws.send(JSON.stringify(msg)); };
      phone.say = say;
      phone.hands = {
        action: (type, payload = {}) => say({ type: 'GAME_ACTION', action: { type, ...payload } }),
        signal: sig => say({ type: 'RTC_SIGNAL', signal: sig }),
      };
      phone.ws.addEventListener('open', () => say({ type: 'JOIN_LOBBY', username: name }));
      phone.ws.addEventListener('error', () => finish(new Error(`a phone could not connect to room ${code}`)));
      phone.ws.addEventListener('close', () => finish(new Error(`room ${code} closed`)));
      phone.ws.addEventListener('message', ({ data }) => {
        const msg = JSON.parse(data);
        if (msg.type === 'ERROR') { if (msg.startFailed) finish(new Error(`the game did not start: ${msg.message}`)); else if (msg.message !== 'No game running') io.err(`${name}: ${msg.message}`); }   // several phones report the same end
        if (msg.type === 'JOIN_OK') { phone.id = msg.playerId; say({ type: 'SUGGEST_GAME', gameType: game }); }
        if (msg.type === 'LOBBY_UPDATE') lobby(phone, msg.state, say);
        if (msg.type === 'GAME_STATE') play(phone, msg, say);
        if (msg.type === 'RTC_SIGNAL' && msg.signal) {
          if (msg.signal.getReady) phone.hands.signal({ getReady: { ready: true, left: false } });
          else pilot?.signal?.(msg.signal, { ...phone.hands, state: phone.state });
        }
      });
    }

    function lobby(phone, state, say) {
      const topics = state.availableCategories;
      if (topics?.length && !phone.topic) {
        phone.topic = true;
        say({ type: 'CATEGORY_VOTE', categoryId: topics[0].id });
      }
      if (resting || state.gameRunning || state.starting) return;
      if (options && !phone.set && phone === phones[0] && state.leadingGame === game) {
        phone.set = true;
        say({ type: 'SET_GAME_OPTIONS', gameType: game, config: options });
      }
      // Somebody alone in a room presses Start; a group gets a countdown.
      const { voted, total } = state.vote || {};
      if (voted === 1 && total === 1) say({ type: 'START_NOW' });
    }

    function play(phone, state, say) {
      if (resting) return;
      phone.state = state;
      if (!started) { started = true; io.out(`The game has started. Stop the phones with Ctrl+C.`); }
      if (state.sessionPoints) return over(state);
      if (!phone.playing && (pilot || auto)) {
        const from = Date.now();
        phone.n = 0;
        phone.playing = setInterval(() => {
          phone.n += 1;
          if (auto && !pilot?.every) say({ type: 'DEV_AUTO_MOVE' });
          else pilot?.tick?.({ ...phone.hands, state: phone.state, seconds: (Date.now() - from) / 1000, n: phone.n });
          if (auto && pilot?.every >= MOVE_MS) say({ type: 'DEV_AUTO_MOVE' });
        }, pilot?.every || MOVE_MS);
      }
      const choices = state.question?.answers;
      if (state.phase !== 'question' || !choices?.length || phone.asked === state.currentQuestion) return;
      phone.asked = state.currentQuestion;
      phone.timer = setTimeout(() => {
        answers += 1;
        say({ type: 'GAME_ACTION', action: { type: 'answer', answerId: choices[Math.floor(Math.random() * choices.length)] } });
      }, 500 + Math.random() * 3000);
    }

    function over(state) {
      games += 1;
      onGame(games);
      if (games >= rounds) return finish(null, state);
      resting = true;
      for (const p of phones) { quiet(p); p.asked = null; p.topic = false; p.set = false; p.state = {}; }
      again = setTimeout(() => {
        resting = false;
        for (const p of phones) p.say({ type: 'SUGGEST_GAME', gameType: game });
      }, AGAIN_MS);
    }
  });
}
