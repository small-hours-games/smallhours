// Small Hours Racing: its numbers for the statistics (docs/statistics.md in small-hours). The server hears of a race
// once, at the end, so there is nothing to follow; a race that was stopped only has its map.

const LONGEST_S = 3600;   // the rules take any number of seconds; more than an hour is no race
const ms = seconds => (seconds !== null && seconds <= LONGEST_S ? Math.round(seconds * 1000) : null);

export default {
  facts: {
    map: { label: 'Map', kind: 'choice', of: 'game', help: 'The one that was driven, also when it was a surprise.' },
    wonBy: { label: 'Won by', kind: 'number', of: 'game', unit: 'ms', help: 'Between the first two people. Only when both reached the finish line.' },
    finished: { label: 'Reached the finish line', kind: 'yesno', of: 'seat' },
    placeOfAll: { label: 'Place among all eight cars', kind: 'number', of: 'seat', help: "The computer's cars count too." },
    raceTime: { label: 'Race time', kind: 'number', of: 'seat', unit: 'ms' },
    lapTime: { label: 'Average lap', kind: 'number', of: 'seat', unit: 'ms' },
    bestLap: { label: 'Best lap', kind: 'number', of: 'seat', unit: 'ms' },
  },

  collect(state) {
    const facts = { map: state.map }, seats = {}, results = state.results || [];
    for (const { id, place, time, best } of results) {
      const s = seats[id] = { finished: time !== null, placeOfAll: place }, all = ms(time), lap = ms(best);
      if (all !== null) Object.assign(s, { raceTime: all, lapTime: Math.round(all / state.laps) });
      if (lap !== null) s.bestLap = lap;
    }
    const [first, second] = results.map(r => ms(r.time));
    if (first != null && second != null && second >= first) facts.wonBy = second - first;
    return { facts, seats, level: null, questions: [] };
  },
};
