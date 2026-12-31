// Small Hours - Fills a running stats service with made-up games, to build the pages on and to try things out.
//
//   STATS_TOKEN=x node stats/server.js
//   STATS_TOKEN=x node stats/scripts/fill.mjs 2000 [--url http://127.0.0.1:3005] [--days 120] [--seed 1]
//
// The same seed gives the same games, so running it twice stores nothing new. Never point it at production.

import { pathToFileURL } from 'node:url';

const ROBOTS = ['Nova-7', 'Glitch', 'Turbo', 'Prof. Byte'];
const number = (label, of = 'game', more = {}) => ({ label, kind: 'number', of, ...more });

export const CATALOG = {
  tennis: { label: 'Tennis', category: 'arcade', color: '#a3e635', facts: {
    points: number('Points played'), longestRally: number('Longest rally', 'game', { help: 'Strokes in the longest point.' }),
    aces: number('Aces', 'seat'), hardest: number('Hardest stroke', 'seat', { unit: '%' }) } },
  pingpong: { label: 'Ping Pong', category: 'arcade', color: '#22d3ee', facts: { points: number('Points played'), smashes: number('Smashes', 'seat') } },
  runner: { label: 'Midnight Runner', category: 'arcade', color: '#f472b6', facts: { knocks: number('Times knocked down', 'seat'), rush: { label: 'Got a Rush', kind: 'yesno', of: 'seat' } } },
  'arcade-racing': { label: 'Racing', category: 'arcade', color: '#fb923c', facts: { bestLap: number('Best lap', 'seat', { unit: 'ms' }), drifts: number('Boosts from drifts', 'seat') } },
  'card-palace': { label: 'Palace', category: 'card', color: '#c084fc', facts: {
    turns: number('Turns'), burns: number('Piles burned', 'seat', { help: 'Tens and four of a kind.' }), wentFirst: { label: 'Went first', kind: 'yesno', of: 'seat' } } },
  'card-gin-rummy': { label: 'Gin Rummy', category: 'card', color: '#34d399', facts: { hands: number('Hands'), ended: { label: 'Ended by', kind: 'choice', of: 'game' } } },
  'card-hearts': { label: 'Hearts', category: 'card', color: '#f87171', facts: { hands: number('Hands'), moon: { label: 'Shot the moon', kind: 'yesno', of: 'game' } } },
  quiz: { label: 'Quiz', category: 'quiz', color: '#60a5fa', facts: { bestStreak: number('Longest streak', 'seat') } },
  'music-quiz': { label: 'Music Quiz', category: 'quiz', color: '#e879f9', facts: { bestStreak: number('Longest streak', 'seat') } },
  'quiz-bluff': { label: 'Bluff Quiz', category: 'quiz', color: '#facc15', facts: { fooled: number('People fooled', 'seat') } },
};
// How often each is played, and how long it takes in minutes
const PLAYED = [['quiz', 24, 9], ['music-quiz', 13, 8], ['tennis', 12, 7], ['runner', 11, 4], ['arcade-racing', 10, 5], ['pingpong', 9, 5], ['card-palace', 8, 12], ['quiz-bluff', 6, 14], ['card-gin-rummy', 4, 15], ['card-hearts', 3, 18]];
const VERSIONS = ['1.1.0', '1.2.0', '1.10.0'];
const TOPICS = ['Science', 'History', 'Geography', 'Sports', 'Film', 'Animals'];
const HOURS = [6, 3, 1, 0, 0, 0, 0, 1, 1, 2, 3, 4, 5, 5, 6, 7, 8, 10, 14, 20, 24, 24, 18, 11];
const DAYS = [1, 0.6, 0.6, 0.7, 0.8, 1.9, 2];   // from Sunday
const FOR_TWO = ['tennis', 'pingpong', 'card-gin-rummy'];

/** Numbers from 0 to 1 that are the same each time for the same seed. */
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `count` records from the `days` days before `end` (ms), of all games or `only` one. */
export function makeRecords(count, { seed = 1, days = 120, end = Date.now(), only = null } = {}) {
  const roll = dice(seed);
  const int = (a, b) => a + Math.floor(roll() * (b - a + 1));
  const pick = list => list[int(0, list.length - 1)];
  const chance = p => roll() < p;
  const weighted = weights => {
    let x = roll() * weights.reduce((a, b) => a + b, 0);
    return Math.max(0, weights.findIndex(w => (x -= w) < 0));
  };
  const hex = n => Array.from({ length: n }, () => int(0, 15).toString(16)).join('');
  const played = only ? PLAYED.filter(p => p[0] === only) : PLAYED;
  const start = end - days * 24 * 3600 * 1000;

  // Some are hard, and two that nobody knows
  const bank = Array.from({ length: 240 }, (_, i) => ({
    key: `demo_${i}`, text: `Made-up question ${i + 1}: which of these is it?`, topic: TOPICS[i % TOPICS.length],
    difficulty: pick(['easy', 'medium', 'hard']), right: `Answer ${i}A`, wrong: ['B', 'C', 'D'].map(x => `Answer ${i}${x}`),
    known: i < 2 ? 0 : 0.15 + roll() * 0.8, slow: int(1500, 6000),
  }));

  function askQuestion(people) {
    const q = pick(bank);
    const answers = [];
    for (let i = 0; i < people; i++) {
      if (chance(0.06)) continue;
      const right = chance(q.known);
      answers.push({ choice: right ? q.right : q.wrong[weighted([5, 2, 1])], right, ms: q.slow + int(0, 9000) });
    }
    return { key: q.key, text: q.text, topic: q.topic, difficulty: q.difficulty, right: q.right, answers, missed: people - answers.length };
  }

  function factValue(f) {
    if (f.kind === 'yesno') return chance(0.3);
    if (f.kind === 'choice') return pick(['gin', 'knock', 'knock', 'undercut']);
    if (f.unit === 'ms') return int(28_000, 55_000);
    if (f.unit === '%') return int(35, 100);
    return f.of === 'game' ? int(5, 40) : int(0, 7);
  }
  const ownFacts = (game, of) => Object.fromEntries(Object.entries(CATALOG[game].facts).filter(([, f]) => f.of === of).map(([key, f]) => [key, factValue(f)]));

  function moment() {
    for (;;) {
      const at = new Date(start + roll() * (end - start)).setUTCHours((weighted(HOURS) + 23) % 24, int(0, 59), int(0, 59), 0);
      if (at >= start && at <= end && chance(DAYS[new Date(at).getUTCDay()] / 2)) return at;
    }
  }

  function makeRecord() {
    const [game, , minutes] = played[weighted(played.map(p => p[1]))];
    const quiz = CATALOG[game].category === 'quiz';
    const at = moment();
    const alone = !quiz && chance(0.55);
    const people = quiz ? 2 + weighted([4, 5, 4, 3, 2, 1]) : alone ? 1 : game === 'card-hearts' ? 4 : FOR_TWO.includes(game) ? 2 : int(2, 4);
    const robots = !alone ? 0 : FOR_TWO.includes(game) ? 1 : 3;
    const level = robots && !game.startsWith('card') ? ['easy', 'normal', 'hard'][weighted([3, 5, 2])] : null;
    const ending = ['finished', 'gave-up', 'stopped', 'left', 'error', 'restart'][weighted([86, 5, 4, 3, 1, 1])];
    const finished = ending === 'finished';

    const firstRobot = int(0, 3);
    const seats = Array.from({ length: people + robots }, (_, i) => ({
      robot: i < people ? null : ROBOTS[(i + firstRobot) % 4], score: int(0, 40), place: null, won: null, left: false, facts: ownFacts(game, 'seat'),
    }));
    if (alone && chance({ easy: 0.6, normal: 0.3, hard: 0.05 }[level] ?? 0.2)) seats[0].score = 41;
    if (game === 'card-hearts') {   // partners sit opposite each other
      seats[2].score = seats[0].score;
      seats[3].score = seats[1].score;
    }
    if (finished) {
      const best = Math.max(...seats.map(s => s.score));
      for (const s of seats) {
        s.place = 1 + seats.filter(o => o.score > s.score).length;
        s.won = s.score === best;
      }
    }
    if (ending === 'gave-up') seats[0].left = true;

    const length = pick(['short', 'normal', 'normal', 'long']);
    const asked = quiz ? int(5, 12) : 0;
    const age = (end - at) / (end - start);
    return {
      v: 1, id: `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`, game,
      gameVersion: VERSIONS[age > 0.6 ? 0 : age > 0.2 ? 1 : 2], serverVersion: age > 0.3 ? '2.129.0' : '2.130.0',
      startedAt: new Date(at).toISOString(), ms: Math.round(minutes * 60_000 * (finished ? 0.6 + roll() * 0.9 : 0.05 + roll() * 0.6)),
      end: ending, language: chance(0.7) ? 'sv' : 'en', pot: quiz && chance(0.04), level,
      options: quiz ? { questionCount: asked } : { length, ...(level && { level }) },
      facts: ownFacts(game, 'game'), seats,
      questions: Array.from({ length: finished ? asked : Math.ceil(asked / 3) }, () => askQuestion(people)),
    };
  }
  return Array.from({ length: count }, makeRecord);
}

async function main(argv) {
  const options = { url: 'http://127.0.0.1:3005', days: '120', seed: '1' };
  let count = 1000;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--') && Object.hasOwn(options, argv[i].slice(2)) && argv[i + 1]) options[argv[i].slice(2)] = argv[++i];
    else if (/^\d+$/.test(argv[i])) count = Number(argv[i]);
    else throw new Error(`Not understood: ${argv[i]}`);
  }
  const token = process.env.STATS_TOKEN;
  if (!token) throw new Error('STATS_TOKEN is missing');
  const call = async (method, address, body) => {
    const res = await fetch(new URL(address, options.url), { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`${address}: ${res.status} ${await res.text()}`);
    return res.json();
  };
  await call('PUT', '/v1/catalog', { games: CATALOG });
  // Counted from midnight, so that a second run on the same day makes the same games
  const records = makeRecords(count, { seed: Number(options.seed), days: Number(options.days), end: new Date().setUTCHours(0, 0, 0, 0) });
  const sum = { saved: 0, known: 0, refused: 0 };
  for (let i = 0; i < records.length; i += 100) {
    const r = await call('POST', '/v1/records', { records: records.slice(i, i + 100) });
    sum.saved += r.saved;
    sum.known += r.known;
    sum.refused += r.refused.length;
    if (r.refused.length) console.error(r.refused[0]);
  }
  console.log(sum);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(err => { console.error(err.message); process.exitCode = 1; });
}
