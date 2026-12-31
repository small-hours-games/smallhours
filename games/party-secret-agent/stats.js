// Secret Agent: its numbers for the statistics (docs/statistics.md in small-hours). A round counts when its points
// are given. No word, and nobody's vote on somebody, is kept.

function median(list) {
  const s = [...list].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

const fresh = () => ({ turnAt: null, clues: [], rounds: 0, found: 0, agentWon: 0, votes: 0, right: 0, seats: {} });
const share = (part, all) => Math.round(100 * part / all);

export default {
  facts: {
    rounds: { label: 'Rounds played', kind: 'number', of: 'game' },
    found: { label: 'Rounds where the agent was found', kind: 'number', of: 'game', unit: '%' },
    agentWon: { label: 'Rounds the agent won', kind: 'number', of: 'game', unit: '%', help: 'Not found, or found but guessed the word.' },
    rightVotes: { label: 'Votes for the real agent', kind: 'number', of: 'game', unit: '%', help: "The agent's own vote is not counted." },
    clueTime: { label: 'Typical time for a clue', kind: 'number', of: 'game', unit: 'ms' },
    asAgent: { label: 'Rounds as the agent', kind: 'number', of: 'seat' },
    wonAsAgent: { label: 'Rounds won as the agent', kind: 'number', of: 'seat', help: 'Only for players who were the agent.' },
    spotted: { label: 'Own votes for the real agent', kind: 'number', of: 'seat', unit: '%' },
  },

  follow(memo, { before, after, at }) {
    if (after.phase === before.phase) return memo;
    const m = memo || fresh();
    if (before.phase.startsWith('clue:') && m.turnAt !== null) m.clues.push(at - m.turnAt);
    m.turnAt = after.phase.startsWith('clue:') ? at : null;
    if (after.phase !== 'reveal') return m;

    const { agent, word } = after.schedule[after.round - 1], won = !after.caught || after.guess === word;
    m.rounds += 1;
    if (after.caught) m.found += 1;
    if (won) m.agentWon += 1;
    for (const id of after.players) {
      const s = m.seats[id] ||= { asAgent: 0, won: 0, votes: 0, right: 0 };
      if (id === agent) {
        s.asAgent += 1;
        if (won) s.won += 1;
      } else if (after.votes[id]) {
        const right = after.votes[id] === agent ? 1 : 0;
        s.votes += 1; s.right += right;
        m.votes += 1; m.right += right;
      }
    }
    return m;
  },

  collect(state, memo) {
    const m = memo || fresh(), facts = { rounds: m.rounds }, seats = {};
    if (m.rounds) Object.assign(facts, { found: share(m.found, m.rounds), agentWon: share(m.agentWon, m.rounds) });
    if (m.votes) facts.rightVotes = share(m.right, m.votes);
    if (m.clues.length) facts.clueTime = median(m.clues);
    for (const [id, s] of Object.entries(m.seats)) {
      seats[id] = { asAgent: s.asAgent };
      if (s.asAgent) seats[id].wonAsAgent = s.won;
      if (s.votes) seats[id].spotted = share(s.right, s.votes);
    }
    return { facts, seats, level: null, questions: [] };
  },
};
