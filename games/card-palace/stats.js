// Small Hours - Palace: what the statistics keep about a game (docs/statistics.md). Numbers only, never cards.

const MOVES = ['playCards', 'playFaceDown', 'pickUpPile'];
const isRobot = id => /^bot_\d+$/.test(id);
const add = (counts, id) => { counts[id] = (counts[id] || 0) + 1; };

export default {
  facts: {
    turns: { label: 'Turns', kind: 'number', of: 'game' },
    biggestPickup: { label: 'Most cards picked up at once', kind: 'number', of: 'game', help: 'Left out when nobody picked up a pile.' },
    last: { label: 'Last one with cards', kind: 'choice', of: 'game', help: 'A person or a robot. Only for games with both that were played to the end.' },
    swaps: { label: 'Cards swapped before the start', kind: 'number', of: 'seat' },
    burns: { label: 'Piles burned', kind: 'number', of: 'seat', help: 'With a ten or four of a kind.' },
    pickups: { label: 'Piles picked up', kind: 'number', of: 'seat', help: 'Also after a blind card that did not fit.' },
    blindHits: { label: 'Blind cards that fitted', kind: 'number', of: 'seat' },
    blindMisses: { label: 'Blind cards that did not fit', kind: 'number', of: 'seat' },
  },

  follow(memo, { before, after, action }) {
    const m = memo || { turns: 0, biggest: 0, last: null, swaps: {}, burns: {}, pickups: {}, blindHits: {}, blindMisses: {} };
    // A refused move gives the same state back.
    if (before === after) return m;
    if (action.type === 'swapCard') add(m.swaps, action.playerId);
    // eventSeq goes up by one with every move, and with nothing else.
    if (!MOVES.includes(action.type) || after.eventSeq === before.eventSeq) return m;

    const { kind, by, count } = after.lastEvent;
    m.turns++;
    if (kind === 'burn') add(m.burns, by);
    if (action.type === 'playFaceDown') add(kind === 'blind-miss' ? m.blindMisses : m.blindHits, by);
    if ((kind === 'pickup' || kind === 'blind-miss') && count > 0) {
      add(m.pickups, by);
      m.biggest = Math.max(m.biggest, count);
    }
    // Only a move can leave somebody last: when the others give up, nobody lost at the table.
    if (after.phase === 'finished') m.last = after.players.find(id => !after.finishOrder.includes(id) && !after.surrendered?.[id]) || null;
    return m;
  },

  collect(state, memo) {
    if (!memo) return { facts: {}, seats: {} };
    const facts = { turns: memo.turns };
    if (memo.biggest) facts.biggestPickup = memo.biggest;
    if (memo.last && state.players.some(isRobot) && !state.players.every(isRobot)) facts.last = isRobot(memo.last) ? 'robot' : 'person';
    const of = id => Object.fromEntries(['swaps', 'burns', 'pickups', 'blindHits', 'blindMisses'].map(key => [key, memo[key][id] || 0]));
    return { facts, seats: Object.fromEntries(state.players.map(id => [id, of(id)])) };
  },
};
