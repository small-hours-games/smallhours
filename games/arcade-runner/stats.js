// Midnight Runner: its numbers for the statistics (docs/statistics.md in small-hours), from the checkpoints and the
// result as the rules kept them: checked, clamped, and a repeated one counted once. Robots get no numbers of their own.

const isRobot = id => String(id).startsWith('bot_');

/** Who has the most points of those still racing, or null when it is shared. */
function leaderOf(state) {
  let best = -1, leader = null;
  for (const id of state.players) {
    if (state.forfeited.includes(id)) continue;
    if (state.scores[id] > best) { best = state.scores[id]; leader = id; } else if (state.scores[id] === best) leader = null;
  }
  return leader;
}

export default {
  facts: {
    reachedLine: { label: 'The race reached the finish line', kind: 'yesno', of: 'game', help: 'No when the TV went away and the server ended the race. Left out when the others had left.' },
    distance: { label: 'Distance in metres', kind: 'number', of: 'game', help: 'How far the race got, to within two seconds when it was stopped.' },
    leadChanges: { label: 'Changes of leader', kind: 'number', of: 'game', help: 'By points, robots included, looked at every other second. Races with two or more runners.' },
    bestCombo: { label: 'Best combo', kind: 'number', of: 'seat', help: 'People only.' },
    knockdowns: { label: 'Times knocked down', kind: 'number', of: 'seat', help: 'Out of lives, back after a moment. People only.' },
    hits: { label: 'Obstacles hit', kind: 'number', of: 'seat', help: 'People only.' },
    gems: { label: 'Gems taken', kind: 'number', of: 'seat', help: 'People only.' },
    words: { label: 'Times HOURS was spelled', kind: 'number', of: 'seat', help: 'People only.' },
  },

  follow(memo, { before, after }) {
    if (after.scores === before.scores && after.forfeited === before.forfeited) return memo;
    const m = memo || { leader: null, changes: 0 }, leader = leaderOf(after);
    if (leader !== null && leader !== m.leader) {
      if (m.leader !== null) m.changes += 1;
      m.leader = leader;
    }
    return m;
  },

  collect(state, memo) {
    const facts = {}, seats = {}, reported = state.reason === 'line';
    // The TV also reports the end when the others have left and nobody is there to race: that says nothing of the line.
    const racing = state.players.length - state.forfeited.length, line = reported && (racing > 1 || !state.forfeited.length);
    if (line || state.reason === 'timeout') facts.reachedLine = line;
    if (line) facts.distance = state.lengthM;
    else if (state.progress) facts.distance = Math.round(state.progress.distance);
    if (memo && state.players.length > 1) facts.leadChanges = memo.changes;
    // Without a single report the zeros in the state say nothing.
    if (reported || state.progress) {
      for (const id of state.players) {
        if (isRobot(id)) continue;
        const { best, kos, hits, gems, words } = state.stats[id];
        seats[id] = { bestCombo: best, knockdowns: kos, hits, gems, words };
      }
    }
    return { facts, seats, level: null, questions: [] };
  },
};
