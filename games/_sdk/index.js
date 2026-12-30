// Small Hours Games — Standalone Platform SDK & Test Harness
// Allows the `games` repository to run and test every game completely standalone
// (zero relative imports into the `small-hours` platform repo).
// At runtime inside `small-hours`, the platform injects its live `sdk` into `defineGame(sdk)`.

export const SUITS = ['h', 'd', 'c', 's'];

export function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createDeck({ aceHigh = false, decks = 1, opaqueIds = false, idSuffix = '' } = {}) {
  const [low, high] = aceHigh ? [2, 14] : [1, 13];
  const cards = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (let rank = low; rank <= high; rank++) {
        cards.push({ id: `${rank}${suit}${idSuffix}${decks > 1 ? '_' + d : ''}`, suit, rank });
      }
    }
  }
  const deck = shuffle(cards);
  return opaqueIds ? deck.map(({ suit, rank }, i) => ({ id: 'c' + i, suit, rank })) : deck;
}

export function deal(deck, players, count) {
  const rest = [...deck];
  const hands = Object.fromEntries(players.map(id => [id, []]));
  for (let round = 0; round < count; round++) {
    for (const id of players) {
      if (rest.length) hands[id].push(rest.pop());
    }
  }
  return { hands, rest };
}

export const AI_PERSONAS = [
  { name: 'Nova-7', avatar: '\u{1F916}', style: 'calculating', entrance: 'boot' },
  { name: 'Glitch', avatar: '\u{1F47E}', style: 'chaotic', entrance: 'glitch' },
  { name: 'Prof. Byte', avatar: '\u{1F9E0}', style: 'cautious', entrance: 'dizzy' },
  { name: 'Turbo', avatar: '\u{1F680}', style: 'aggressive', entrance: 'zoom' },
  { name: 'Echo', avatar: '\u{1F6F0}\u{FE0F}', style: 'calculating', entrance: 'boot' },
];

export function personaFor(botId) {
  const m = /^bot_(\d+)$/.exec(String(botId || ''));
  return m ? AI_PERSONAS[(Number(m[1]) - 1) % AI_PERSONAS.length] : null;
}

// --- Quiz engine: the same text as src/games/quiz-engine.js (tests/games/quiz-engine-copies.test.js) ---

/**
 * Deterministic shuffle seeded by an integer.
 * Ensures all viewers (host + players) see the same answer order for a given question.
 */
export function seededShuffle(arr, seed) {
  const shuffled = [...arr];
  let s = seed | 0;
  for (let i = shuffled.length - 1; i > 0; i--) {
    s = Math.imul(s, 1664525) + 1013904223 | 0;
    const j = Math.abs(s) % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * One answer order per question, dealt anew for every game. The right answer's slot is drawn
 * from a shuffled bag with twice as many slots as the game needs: A-D come out fairly even,
 * but nobody can work out the last ones by counting.
 * Each order lists indexes into [correct, ...incorrect].
 */
export function dealAnswerOrders(questions, random = Math.random) {
  const mix = list => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const bags = {};
  return questions.map(q => {
    const count = 1 + (q.incorrect_answers?.length || 0);
    bags[count] ||= mix(Array.from({ length: count * Math.ceil((questions.length * 2) / count) }, (_, i) => i % count));
    const order = mix([...Array(count).keys()].slice(1));
    order.splice(bags[count].pop(), 0, 0);
    return order;
  });
}

const CORRECT_POINTS = 500;
const MAX_SPEED_POINTS = 500;

const STREAK_BONUS = [100, 200, 300];   // the third, the fourth, and every later right answer in a row
const MAX_REACTIONS = 3;                // per player and question
export const REACTIONS = 6;             // how many different ones the screens draw

/** Extra points for the `streak`th right answer in a row. */
export function streakBonus(streak) {
  return streak < 3 ? 0 : STREAK_BONUS[Math.min(streak, 5) - 3];
}

/**
 * What a right answer given after `elapsedMs` is worth, split so the screens can explain it.
 * `final` is the last question, which counts double; the streak bonus is never doubled.
 */
export function answerPoints(elapsedMs, durationMs, double = false, { final = false, streak = 0 } = {}) {
  const left = Math.min(1, Math.max(0, 1 - elapsedMs / durationMs));
  const total = Math.round(CORRECT_POINTS + MAX_SPEED_POINTS * left);
  const bonus = streakBonus(streak);
  return {
    points: total * (double ? 2 : 1) * (final ? 2 : 1) + bonus,
    base: CORRECT_POINTS,
    speed: total - CORRECT_POINTS,
    double,
    ...(final ? { final } : {}),
    ...(bonus ? { bonus, streak } : {}),
    seconds: Math.round(Math.max(0, elapsedMs) / 100) / 10,
  };
}

/** Everyone's place, best first. The same score is the same place. */
export function placesOf(scores) {
  const all = Object.values(scores);
  return Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, 1 + all.filter(s => s > score).length]));
}

const freshStats = () => ({ right: 0, bestStreak: 0, fastest: null, alone: 0, worstPlace: 1 });

/** The awards of the ending: at most one player each, and none when nobody stands out. */
export function awardsOf(state) {
  const ids = Object.keys(state.stats || {}).filter(id => !state.out?.[id]);
  if (ids.length < 2) return [];
  const places = placesOf(state.scores);
  const best = (id, value) => {
    const top = Math.max(...ids.map(pid => value(state.stats[pid], pid)));
    const who = ids.filter(pid => value(state.stats[pid], pid) === top);
    return top > 0 && who.length === 1 ? [{ id, playerId: who[0], value: top }] : [];
  };
  const quickest = ids.filter(pid => state.stats[pid].fastest != null)
    .sort((a, b) => state.stats[a].fastest - state.stats[b].fastest)[0];
  return [
    ...(quickest ? [{ id: 'fastest', playerId: quickest, value: Math.round(state.stats[quickest].fastest / 100) / 10 }] : []),
    // Pot rooms give nothing for a streak, so they do not name one either.
    ...(state.classic ? [] : best('streak', s => (s.bestStreak >= 3 ? s.bestStreak : 0))),
    ...best('comeback', (s, pid) => (s.worstPlace - places[pid] >= 2 ? s.worstPlace - places[pid] : 0)),
    ...best('alone', s => s.alone),
  ];
}

/** Easy before medium; stable, so the shuffled order holds within each difficulty. */
export function easierFirst(questions) {
  return [...questions].sort((a, b) => (a.difficulty !== 'easy') - (b.difficulty !== 'easy'));
}

export const PHASE_DURATIONS = {
  countdown: 5000,
  question: 15000,
  locked: 1000,     // everyone has answered: a short breath before the reveal
  reveal: 7500,     // its last 2.5 s have the strip with the news, when a question follows
  between: 5000,    // the full standings: at halftime and before the last question
};

export function createQuizEngine({ defaultQuestionDuration = PHASE_DURATIONS.question } = {}) {
  const refuse = (state, playerId, message) => ({ state, events: [{ type: 'error', playerId, message }] });
  const durationOf = state => state.questionDuration || defaultQuestionDuration;
  // The last question counts double, but not in a very short quiz, and never in a classic (pot) game.
  const isFinal = state => !state.classic && state.questions.length >= 3 && state.currentQuestion === state.questions.length - 1;
  /** The full standings come twice a game, so they stay an event: at halftime and before the last question. */
  const standingsBefore = (state, next) => {
    const total = state.questions.length;
    return next === total - 1 || (total >= 6 && next === Math.ceil(total / 2));
  };
  /** After the reveal comes the next question at once: the TV shows the news in a strip meanwhile. */
  const goesStraightOn = state => state.currentQuestion + 1 < state.questions.length && !standingsBefore(state, state.currentQuestion + 1);
  const askNext = state => ({
    state: { ...state, phase: 'question', questionStartTime: Date.now(), answers: {}, reactions: [], round: state.round + 1 },
    events: [{ type: 'phase_change', phase: 'question', questionIndex: state.currentQuestion }],
  });
  /** Milliseconds that count: Freeze stops the player's own clock. */
  const elapsedOf = (state, pid, at) => {
    const frozen = state.frozen?.[pid];
    return Math.min(at, frozen?.question === state.currentQuestion ? frozen.at : Infinity) - state.questionStartTime;
  };
  const worthOf = (state, pid, answer) => answerPoints(
    elapsedOf(state, pid, answer.timestamp), durationOf(state), answer.powerupType === 'double',
    { final: isFinal(state), streak: state.classic ? 0 : (state.streaks[pid] || 0) + 1 },
  );
  const usable = (state, playerId, type) => {
    if (state.phase !== 'question' && state.phase !== 'locked') return 'Not in question phase';
    if (state.answers[playerId]) return 'Already answered';
    return state.powerups[playerId]?.[type] ? null : `Powerup ${type} not available`;
  };
  const spend = (state, playerId, type) => ({
    ...state.powerups, [playerId]: { ...state.powerups[playerId], [type]: false },
  });

  return {
    setup({ players, config }) {
      const questions = config.questions || [];
      const questionCount = config.questionCount || questions.length;
      const selectedQuestions = questions.slice(0, questionCount);

      const scores = {};
      const streaks = {};
      const powerups = {};
      for (const id of players) {
        scores[id] = 0;
        streaks[id] = 0;
        powerups[id] = { double: true, fifty: true, freeze: !config.classic };
      }

      return {
        phase: 'countdown',
        currentQuestion: 0,
        questions: selectedQuestions,
        answerOrders: dealAnswerOrders(selectedQuestions),
        answers: {},
        scores,
        streaks,
        powerups,
        fiftyActivatedOn: {},
        frozen: {},        // playerId -> { question, at }
        reactions: [],     // { n, playerId, e }, this question's
        reactionCount: 0,
        places: placesOf(scores),
        stats: Object.fromEntries(players.map(id => [id, freshStats()])),
        // Pot rooms, played for money: no streaks, no double finale, no Freeze, the full clock.
        ...(config.classic ? { classic: true } : {}),
        questionStartTime: null,
        questionDuration: config.questionDuration >= 1000 && config.questionDuration <= 600000 ? Number(config.questionDuration) : defaultQuestionDuration,
        round: 0,
        ...(config.language ? { language: config.language } : {}),   // the host's intro on the TV
      };
    },

    actions: {
      answer(state, { playerId, answerId, powerupType }) {
        if (state.phase !== 'question' && state.phase !== 'locked') return refuse(state, playerId, 'Not in question phase');
        if (state.answers[playerId]) return refuse(state, playerId, 'Already answered');

        const asked = state.questions[state.currentQuestion];
        if (answerId !== asked?.correct_answer && !asked?.incorrect_answers.includes(answerId)) return refuse(state, playerId, 'Not an answer to this question');

        // Freeze is its own action (useFreeze). A page from before that sent it along here.
        if (powerupType !== 'double' && powerupType !== 'fifty') powerupType = null;
        let newPowerups = state.powerups;
        let newFiftyActivatedOn = state.fiftyActivatedOn || {};
        if (powerupType) {
          const playerPowerups = state.powerups[playerId];
          if (!playerPowerups || !playerPowerups[powerupType]) {
            return {
              state,
              events: [{ type: 'error', playerId, message: `Powerup ${powerupType} not available` }],
            };
          }
          newPowerups = {
            ...state.powerups,
            [playerId]: {
              ...playerPowerups,
              [powerupType]: false,
            },
          };
          if (powerupType === 'fifty') {
            newFiftyActivatedOn = { ...newFiftyActivatedOn, [playerId]: state.currentQuestion };
          }
        }

        const newAnswers = {
          ...state.answers,
          [playerId]: {
            answerId,
            timestamp: Date.now(),
            powerupType: powerupType || null,
          },
        };

        // Who joined during the game plays from their first answer, and is waited for from then on.
        const scores = playerId in state.scores || state.classic ? state.scores : { ...state.scores, [playerId]: 0 };

        return {
          state: {
            ...state,
            scores,
            phase: !state.classic && Object.keys(scores).every(id => newAnswers[id] || state.out?.[id]) ? 'locked' : state.phase,
            answers: newAnswers,
            powerups: newPowerups,
            fiftyActivatedOn: newFiftyActivatedOn,
          },
          events: [
            {
              type: 'answer_submitted',
              playerId,
              usedPowerup: powerupType || null,
            },
          ],
        };
      },

      useFifty(state, { playerId }) {
        const problem = usable(state, playerId, 'fifty');
        if (problem) return refuse(state, playerId, problem);
        return {
          state: {
            ...state,
            powerups: spend(state, playerId, 'fifty'),
            fiftyActivatedOn: { ...(state.fiftyActivatedOn || {}), [playerId]: state.currentQuestion },
          },
          events: [{ type: 'powerup_activated', playerId, powerupType: 'fifty' }],
        };
      },

      /** From now on this player's points stop falling, until the question is over. */
      useFreeze(state, { playerId }) {
        const problem = usable(state, playerId, 'freeze');
        if (problem) return refuse(state, playerId, problem);
        return {
          state: {
            ...state,
            powerups: spend(state, playerId, 'freeze'),
            frozen: { ...(state.frozen || {}), [playerId]: { question: state.currentQuestion, at: Date.now() } },
          },
          events: [{ type: 'powerup_activated', playerId, powerupType: 'freeze' }],
        };
      },

      /** Somebody gave up: nobody waits for their answer, and they cannot win. */
      forfeit(state, { playerId }) {
        if (state.classic || !(playerId in state.scores)) return { state, events: [] };
        const out = { ...(state.out || {}), [playerId]: true };
        const waiting = Object.keys(state.scores).some(id => !out[id] && !state.answers[id]);
        return { state: { ...state, out, phase: state.phase === 'question' && !waiting ? 'locked' : state.phase }, events: [] };
      },

      /** A quick reaction that pops up on the TV while the answer is shown. */
      react(state, { playerId, reaction }) {
        const mine = (state.reactions || []).filter(r => r.playerId === playerId).length;
        if (state.phase !== 'reveal' || !(playerId in state.scores) || mine >= MAX_REACTIONS ||
            !Number.isInteger(reaction) || reaction < 0 || reaction >= REACTIONS) return { state, events: [] };
        const n = (state.reactionCount || 0) + 1;
        return {
          state: { ...state, reactionCount: n, reactions: [...(state.reactions || []), { n, playerId, e: reaction }] },
          events: [],
        };
      },

      timerExpired(state, { phase }) {
        // Everyone answered: "locked" stands in for the rest of the question.
        const ended = phase === 'locked' ? 'question' : phase;
        if (state.phase !== phase && !(phase === 'question' && state.phase === 'locked')) {
          return { state, events: [] };
        }

        switch (ended) {
          case 'countdown': {
            return {
              state: {
                ...state,
                phase: 'question',
                questionStartTime: Date.now(),
                answers: {},
                reactions: [],
              },
              events: [{ type: 'phase_change', phase: 'question', questionIndex: state.currentQuestion }],
            };
          }

          case 'question': {
            const question = state.questions[state.currentQuestion];
            const correctAnswer = question.correct_answer;
            const newScores = { ...state.scores };
            const newStreaks = { ...state.streaks };
            const correctPlayers = [];
            const roundResults = {};

            for (const [pid, answer] of Object.entries(state.answers)) {
              const isCorrect = answer.answerId === correctAnswer;
              if (isCorrect) {
                const result = worthOf(state, pid, answer);
                roundResults[pid] = result;

                newStreaks[pid] = (newStreaks[pid] || 0) + 1;
                newScores[pid] = (newScores[pid] || 0) + result.points;
                correctPlayers.push(pid);
              } else {
                newStreaks[pid] = 0;
              }
            }

            for (const pid of Object.keys(newStreaks)) {
              if (!state.answers[pid]) {
                newStreaks[pid] = 0;
              }
            }

            const places = placesOf(newScores);
            const stats = { ...(state.stats || {}) };
            for (const pid of Object.keys(newScores)) {
              const old = stats[pid] || freshStats();
              const right = pid in roundResults;
              const took = right ? Math.max(0, state.answers[pid].timestamp - state.questionStartTime) : null;
              stats[pid] = {
                right: old.right + (right ? 1 : 0),
                bestStreak: Math.max(old.bestStreak, newStreaks[pid] || 0),
                fastest: right && (old.fastest == null || took < old.fastest) ? took : old.fastest,
                alone: old.alone + (right && correctPlayers.length === 1 ? 1 : 0),
                worstPlace: Math.max(old.worstPlace, places[pid]),
              };
            }

            return {
              state: {
                ...state,
                phase: 'reveal',
                scores: newScores, roundResults, stats, places,
                previousPlaces: state.places || places,
                streaks: newStreaks,
              },
              events: [
                {
                  type: 'phase_change',
                  phase: 'reveal',
                  correctAnswer,
                  correctPlayers,
                },
              ],
            };
          }

          case 'reveal': {
            const nextQuestion = state.currentQuestion + 1;
            const hasMore = nextQuestion < state.questions.length;

            if (!hasMore) {
              return {
                state: { ...state, phase: 'finished' },
                events: [{ type: 'phase_change', phase: 'finished' }],
              };
            }

            if (goesStraightOn(state)) return askNext({ ...state, currentQuestion: nextQuestion });

            return {
              state: {
                ...state,
                phase: 'between',
                currentQuestion: nextQuestion,
              },
              events: [{ type: 'phase_change', phase: 'between', nextQuestion }],
            };
          }

          case 'between':
            return askNext(state);

          default:
            return { state, events: [] };
        }
      },
    },

    view(state, playerId) {
      const base = {
        phase: state.phase,
        currentQuestion: state.currentQuestion,
        totalQuestions: state.questions.length,
        scores: { ...state.scores },
        score: state.scores[playerId] || 0,
        myPowerups: state.powerups[playerId] ? { ...state.powerups[playerId] } : {},
        myStreak: state.streaks[playerId] || 0,
        round: state.round,
        // Shared with the TV: who runs hot, who has answered (never what), and everyone's place.
        streaks: { ...state.streaks },
        places: { ...(state.places || {}) },
        myPlace: state.places?.[playerId] ?? null,
        ...(state.out ? { out: Object.keys(state.out) } : {}),
        ...(state.classic ? { classic: true } : {}),
        ...(isFinal(state) ? { finalQuestion: true } : {}),
        ...(state.language ? { language: state.language } : {}),
      };

      if (state.phase === 'question' || state.phase === 'locked' || state.phase === 'reveal') {
        const question = state.questions[state.currentQuestion];
        if (question) {
          const allAnswers = [question.correct_answer, ...question.incorrect_answers];
          const order = state.answerOrders?.[state.currentQuestion];
          const answers = order ? order.map(i => allAnswers[i]) : seededShuffle(allAnswers, state.currentQuestion);

          base.question = {
            id: question.id,
            text: question.question,
            answers,
            category: question.category,
            difficulty: question.difficulty,
            ...(question.language ? { language: question.language } : {}),
          };

          // The picture shows the answer, so it only goes out with the reveal: a picture
          // shown while people answer can give the answer away (a gorilla for "Harambe was a…").
          if (question.image && !question.media && state.phase === 'reveal') {
            base.question.image = question.image;
            if (question.imageCaption) base.question.imageCaption = question.imageCaption;
          }

          if (question.media) {
            base.question.media = state.phase === 'reveal'
              ? { ...question.media }
              : { preview: question.media.preview };
          }

          const fiftyOn = state.fiftyActivatedOn && state.fiftyActivatedOn[playerId];
          const usedFiftyHere = fiftyOn === state.currentQuestion;

          if (usedFiftyHere) {
            const shuffledIncorrect = seededShuffle(question.incorrect_answers, state.currentQuestion);
            const keepIncorrect = shuffledIncorrect[0];
            base.eliminatedAnswers = answers
              .map((a, i) => (a === question.correct_answer || a === keepIncorrect ? -1 : i))
              .filter(i => i !== -1);
          } else {
            base.eliminatedAnswers = [];
          }

          base.answered = Object.keys(state.answers);
          base.powerupsUsed = Object.fromEntries(Object.keys(state.scores).map(pid => [pid, [
            ...(state.answers[pid]?.powerupType === 'double' ? ['double'] : []),
            ...(state.fiftyActivatedOn?.[pid] === state.currentQuestion ? ['fifty'] : []),
            ...(state.frozen?.[pid]?.question === state.currentQuestion ? ['freeze'] : []),
          ]]).filter(([, used]) => used.length));

          base.hasAnswered = !!state.answers[playerId];
          base.selectedAnswer = state.answers[playerId]?.answerId ?? null;
          // For the phone that answered: what its answer is worth if it is right (says nothing about whether it is).
          const mine = state.answers[playerId];
          if (mine && state.phase !== 'reveal') base.myPossiblePoints = worthOf(state, playerId, mine);
          const frozen = state.frozen?.[playerId];
          if (frozen?.question === state.currentQuestion) {
            base.myFrozenAt = Math.max(0, frozen.at - state.questionStartTime) / 1000;   // seconds into the question
          }
        }
      }

      // The places before this question, so the standings can climb from old to new.
      if (state.phase === 'reveal' || state.phase === 'between') {
        base.previousPlaces = { ...(state.previousPlaces || state.places || {}) };
        base.rightSoFar = Object.fromEntries(Object.entries(state.stats || {}).map(([pid, s]) => [pid, s.right]));
        base.lastPoints = Object.fromEntries(Object.entries(state.roundResults || {}).map(([pid, r]) => [pid, r.points]));
      }

      if (state.phase === 'reveal') {
        if (goesStraightOn(state)) base.straightOn = true;
        base.reactions = [...(state.reactions || [])];
        const question = state.questions[state.currentQuestion];
        base.correctAnswer = question.correct_answer;
        base.correctIndex = base.question ? base.question.answers.indexOf(question.correct_answer) : -1;

        const whoGotItRight = [];
        for (const [pid, answer] of Object.entries(state.answers)) {
          if (answer.answerId === question.correct_answer) {
            whoGotItRight.push(pid);
          }
        }
        base.correctPlayers = whoGotItRight;
        base.roundResults = { ...(state.roundResults || {}) };
        base.playerAnswers = Object.fromEntries(
          Object.entries(state.answers).map(([pid, answer]) => [pid, answer.answerId])
        );
      }

      if (state.phase === 'finished') {
        base.finalScores = { ...state.scores };
      }

      return base;
    },

    endIf(state) {
      if (state.phase !== 'finished') {
        return null;
      }

      let winner = null;
      let highScore = -1;
      for (const [pid, score] of Object.entries(state.scores)) {
        if (score > highScore && !state.out?.[pid]) {
          highScore = score;
          winner = pid;
        }
      }

      return {
        winner,
        scores: { ...state.scores },
        ...(state.out ? { out: Object.keys(state.out) } : {}),   // who gave up or left: no place
        awards: awardsOf(state),
        // For the ending: how many each player got right, of how many.
        results: Object.fromEntries(Object.entries(state.stats || {}).map(([pid, s]) => [pid, { right: s.right, bestStreak: s.bestStreak }])),
        totalQuestions: state.questions.length,
      };
    },
  };
}

export const quizEngine = createQuizEngine();

// --- Pure Engine & Test Harness ---
let gameCounter = 0;

export function createGame(gameDefinition, ctx) {
  gameCounter += 1;
  return {
    id: `game_${Date.now()}_${gameCounter}`,
    state: gameDefinition.setup(ctx),
    definition: gameDefinition,
  };
}

export function processAction(game, action) {
  const { definition, state } = game;
  const { type, ...payload } = action;
  const handler = definition.actions[type];
  if (!handler) {
    return { game, events: [{ type: 'error', message: `Unknown action: ${type}` }] };
  }
  const result = handler(state, payload);
  return {
    game: { ...game, state: result.state },
    events: result.events || [],
  };
}

export function getView(game, playerId) {
  return game.definition.view(game.state, playerId);
}

export function checkEnd(game) {
  return game.definition.endIf(game.state);
}

export function createTestGame(gameDefinition, players = ['p1', 'p2'], config = {}) {
  const def = typeof gameDefinition === 'function' ? gameDefinition(defaultSdk) : gameDefinition;
  return createGame(def, { players, config });
}

export function act(game, type, playerId, payload = {}) {
  return processAction(game, { type, playerId, ...payload });
}

export function actChain(game, actions) {
  let current = game;
  const allEvents = [];
  for (const [type, playerId, payload] of actions) {
    const result = act(current, type, playerId, payload || {});
    current = result.game;
    allEvents.push(...result.events);
  }
  return { game: current, events: allEvents };
}

export function viewFor(game, playerId) {
  return getView(game, playerId);
}

export function isOver(game) {
  return checkEnd(game);
}

export function playUntilEnd(game, actionFn, maxTurns = 100) {
  let current = game;
  let turns = 0;
  while (!isOver(current) && turns < maxTurns) {
    const action = actionFn(current, turns);
    if (!action) break;
    const [type, playerId, payload] = action;
    current = act(current, type, playerId, payload || {}).game;
    turns++;
  }
  return { game: current, turns };
}

export function manifestProblem(rawGame, folder) {
  const game = typeof rawGame === 'function' ? rawGame(defaultSdk) : rawGame;
  if (!game || typeof game !== 'object') return 'index.js has no default export';
  if (!game.id || typeof game.id !== 'string') return 'id is missing';
  if (folder && game.id !== folder && !(Array.isArray(game.aliases) && game.aliases.includes(folder)) && !folder.endsWith('-' + game.id)) {
    return `id "${game.id}" does not match the folder`;
  }
  for (const fn of ['setup', 'view', 'endIf']) {
    if (typeof game[fn] !== 'function') return `${fn}() is missing`;
  }
  if (!game.actions || typeof game.actions !== 'object') return 'actions are missing';
  if (!game.label) return 'label is missing';
  if (!Number.isInteger(game.min) || !Number.isInteger(game.max) || game.min > game.max) return 'min/max players are invalid';
  return null;
}

// --- Categories in the quiz games: every chosen one gets an equal part ---

/**
 * Split `amount` questions over the chosen categories, in equal parts. Give the ids with the
 * most-voted first: the first ones get the questions left over, and when there are more
 * categories than questions, the last ones get none.
 * @returns {{id: number, count: number}[]}
 */
export function shareQuestions(ids, amount) {
  const chosen = [...new Set(ids)].slice(0, amount);
  return chosen.map((id, i) => ({ id, count: Math.floor(amount / chosen.length) + (i < amount % chosen.length ? 1 : 0) }));
}

/** The categories take turns: [{ id: 1, count: 3 }, { id: 2, count: 2 }] becomes [1, 2, 1, 2, 1]. */
export function takeTurns(shares) {
  const turns = [];
  for (let round = 0; shares.some(s => s.count > round); round++) {
    turns.push(...shares.filter(s => s.count > round).map(s => s.id));
  }
  return turns;
}

/** The categories a game starts with: `categories` from the vote, or one `categoryId` from an API start. */
export function chosenCategories({ categories, categoryId } = {}) {
  const ids = Array.isArray(categories) && categories.length ? categories : [categoryId];
  return [...new Set(ids.filter(Number.isFinite))];
}

export const defaultSdk = Object.freeze({
  version: '1.1.0', // raise the minor when something is added, the major when something breaks
  cards: Object.freeze({ SUITS, createDeck, shuffle, deal }),
  bots: Object.freeze({ AI_PERSONAS, personaFor }),
  content: Object.freeze({
    quizCategories: async () => [],
    fetchQuestions: async () => ({ ok: false, error: { message: 'Not configured in standalone SDK' } }),
    warmQuizNarration: async () => {},
    enrichQuestionsWithImages: async questions => questions,
    translateQuestions: async questions => questions,
    questionsFor: async questions => questions,
    musicPlaylists: () => [],
    fetchPlaylistTracks: async () => ({ ok: false, error: { message: 'Not configured in standalone SDK' } }),
    buildMusicQuestions: (tracks = [], count = 1, { usedIds = new Set(), category = 'Music', rng = Math.random, offset = 0 } = {}) => {
      const available = tracks.filter(t => t && !usedIds.has('dz_' + t.id));
      if (!available.length || tracks.length < 4) return [];
      const pick = available[Math.floor(rng() * available.length)];
      const mode = offset % 2 === 0 ? 'title' : 'artist';
      const correct = mode === 'title' ? pick.title : pick.artist;
      const pool = [...new Set(tracks.map(t => (mode === 'title' ? t.title : t.artist)).filter(v => v && v !== correct))];
      if (pool.length < 3) return [];
      return [{
        id: 'dz_' + pick.id,
        question: mode === 'title' ? 'What song is this?' : 'Who performs this track?',
        correct_answer: correct,
        incorrect_answers: pool.slice(0, 3),
        category,
        difficulty: 'easy',
        media: { preview: pick.preview, title: pick.title, artist: pick.artist, cover: pick.cover },
      }].slice(0, count);
    },
  }),
  quiz: Object.freeze({ createQuizEngine, quizEngine, PHASE_DURATIONS, seededShuffle, easierFirst }),
  engine: Object.freeze({ createGame, processAction, getView, checkEnd }),
});
