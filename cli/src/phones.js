// Pretend phones for testing: they join a room, vote for a game and answer quiz questions.
// In other games they take their seats and watch.

const NAMES = ['Test Ada', 'Test Bo', 'Test Cleo', 'Test Dag', 'Test Eva', 'Test Finn', 'Test Gry', 'Test Hugo'];
export const MAX_PHONES = NAMES.length;

/** Resolves with { ended, answers, players: [{ name, score }] } when the game is over or `signal` stops it. */
export function runPhones({ server, code, game, count, io, signal }) {
  const Socket = io.WebSocket || globalThis.WebSocket;
  const url = `${server.replace(/^http/, 'ws')}/ws/player/${code}`;
  let answers = 0;
  let started = false;
  return new Promise((resolve, reject) => {
    const phones = [];
    let closing = false;
    const finish = (error, state) => {
      if (closing) return;
      closing = true;
      for (const p of phones) { clearTimeout(p.timer); p.ws.close(); }
      if (error) return reject(error);
      const scores = state?.finalScores || state?.scores || {};
      resolve({ ended: Boolean(state), answers, players: phones.map(p => ({ name: p.name, score: scores[p.id] ?? null })) });
    };
    signal?.addEventListener('abort', () => finish(), { once: true });
    if (signal?.aborted) return finish();

    for (const name of NAMES.slice(0, count)) {
      const phone = { name, ws: new Socket(url), id: null, voted: false, topic: false, asked: null, timer: null };
      phones.push(phone);
      const say = msg => { if (phone.ws.readyState === 1) phone.ws.send(JSON.stringify(msg)); };
      phone.ws.addEventListener('open', () => say({ type: 'JOIN_LOBBY', username: name }));
      phone.ws.addEventListener('error', () => finish(new Error(`a phone could not connect to room ${code}`)));
      phone.ws.addEventListener('close', () => finish(new Error(`room ${code} closed`)));
      phone.ws.addEventListener('message', ({ data }) => {
        const msg = JSON.parse(data);
        if (msg.type === 'ERROR') io.err(`${name}: ${msg.message}`);
        if (msg.type === 'JOIN_OK') { phone.id = msg.playerId; say({ type: 'SUGGEST_GAME', gameType: game }); }
        if (msg.type === 'LOBBY_UPDATE') lobby(phone, msg.state, say);
        if (msg.type === 'GAME_STATE') play(phone, msg, say);
      });
    }

    function lobby(phone, state, say) {
      const topics = state.availableCategories;
      if (topics?.length && !phone.topic) {
        phone.topic = true;
        say({ type: 'CATEGORY_VOTE', categoryId: topics[0].id });
      }
      // Somebody alone in a room presses Start; a group gets a countdown.
      const { voted, total } = state.vote || {};
      if (voted === 1 && total === 1 && !state.gameRunning && !state.starting) say({ type: 'START_NOW' });
    }

    function play(phone, state, say) {
      if (!started) { started = true; io.out(`The game has started. Stop the phones with Ctrl+C.`); }
      if (state.sessionPoints) return finish(null, state);
      const choices = state.question?.answers;
      if (state.phase !== 'question' || !choices?.length || phone.asked === state.currentQuestion) return;
      phone.asked = state.currentQuestion;
      phone.timer = setTimeout(() => {
        answers += 1;
        say({ type: 'GAME_ACTION', action: { type: 'answer', answerId: choices[Math.floor(Math.random() * choices.length)] } });
      }, 500 + Math.random() * 3000);
    }
  });
}
