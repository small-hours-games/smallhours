// Doodle Dash: its numbers for the statistics (docs/statistics.md in small-hours). A round counts when it is over.
// Somebody who drew nothing in a round (gone, or not trying) is left out of it. Words are the game's own (words.js).

function median(list) {
  const s = [...list].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

const fresh = () => ({ rounds: 0, words: [], seats: {} });

/** The word the AI got from the smallest share of its drawings; null when it is shared, or all were as easy. */
function hardest(words) {
  if (words.length < 2) return null;
  const [a, b] = [...words].sort((x, y) => x.share - y.share);
  return a.share < b.share ? a.word : null;
}

export default {
  facts: {
    rounds: { label: 'Rounds played', kind: 'number', of: 'game' },
    recognised: { label: 'Drawings the AI recognised', kind: 'number', of: 'game', unit: '%' },
    guessTime: { label: 'Typical time until the AI guessed right', kind: 'number', of: 'game', unit: 'ms' },
    hardestWord: { label: 'Hardest word', kind: 'choice', of: 'game', help: 'The word the AI recognised in the smallest share of the drawings. Left out when two words share it.' },
    guessed: { label: 'Own drawings recognised', kind: 'number', of: 'seat' },
    speed: { label: 'Typical time for own drawings', kind: 'number', of: 'seat', unit: 'ms', help: 'Until the AI guessed right.' },
    redone: { label: 'Times undone or cleared', kind: 'number', of: 'seat' },
  },

  follow(memo, { before, after }) {
    if (after === before || before.phase !== 'draw') return memo;
    const m = memo || fresh(), seat = id => m.seats[id] ||= { times: [], redone: 0 };
    for (const id of after.players) {
      if (after.drawings[id] !== before.drawings[id] && after.drawings[id].length < before.drawings[id].length) seat(id).redone += 1;
    }
    if (after.phase === 'draw') return m;

    m.rounds += 1;
    const drew = after.players.filter(id => after.drawings[id].length);
    let right = 0;
    for (const id of drew) {
      const s = seat(id);
      if (!after.solved[id]) continue;
      right += 1;
      s.times.push(Math.round(after.solved[id].seconds * 1000));
    }
    if (drew.length) m.words.push({ word: after.word, drew: drew.length, right, share: right / drew.length });
    return m;
  },

  collect(state, memo) {
    const m = memo || fresh(), facts = { rounds: m.rounds }, seats = {};
    const drew = m.words.reduce((n, w) => n + w.drew, 0), times = Object.values(m.seats).flatMap(s => s.times), hard = hardest(m.words);
    if (drew) facts.recognised = Math.round(100 * m.words.reduce((n, w) => n + w.right, 0) / drew);
    if (times.length) facts.guessTime = median(times);
    if (hard) facts.hardestWord = hard;
    for (const [id, s] of Object.entries(m.seats)) {
      seats[id] = { guessed: s.times.length, redone: s.redone };
      if (s.times.length) seats[id].speed = median(s.times);
    }
    return { facts, seats, level: null, questions: [] };
  },
};
