// Small Hours - Hearts AI. Pure: (state, botId) -> action payload or null.
// It uses only what a person in that seat can see: its own hand, the trick and what is broken.

import { personaFor as defaultPersonaFor } from '../_sdk/index.js';
import { isQueen, legalCards, PASS_COUNT, pointsOf, teamOf, winningPlay } from './rules.js';
let personaFor = defaultPersonaFor;
export function configureBot(bots = {}) {
  if (bots.personaFor) personaFor = bots.personaFor;
}

const highest = cards => cards.reduce((a, b) => (b.rank > a.rank ? b : a));
const lowest = cards => cards.reduce((a, b) => (b.rank < a.rank ? b : a));

/** How much this hand wants to be rid of a card. */
function danger(card, hand) {
  const spades = hand.filter(c => c.suit === 's').length;
  if (isQueen(card)) return spades >= 5 ? 5 : 40;            // enough spades around her: she is safe here
  if (card.suit === 's') return card.rank > 12 && spades < 5 ? 30 + card.rank : 0;
  return card.rank + (card.suit === 'h' ? 4 : 0);
}

function choosePass(state, botId) {
  const hand = state.hands[botId];
  const cards = [...hand].sort((a, b) => danger(b, hand) - danger(a, hand)).slice(0, PASS_COUNT);
  return { type: 'passCards', cardIds: cards.map(c => c.id) };
}

function chooseLead(legal) {
  // Low cards of a plain suit are the hardest to win with. Never lead the queen by choice.
  const plain = legal.filter(c => !pointsOf(c));
  return lowest(plain.length ? plain : legal.some(c => !isQueen(c)) ? legal.filter(c => !isQueen(c)) : legal);
}

function chooseFollow(state, botId, legal) {
  const best = winningPlay(state.trick);
  const partnerWins = teamOf(state, best.playerId) === teamOf(state, botId);
  const last = state.trick.length === 3;

  if (legal[0].suit !== best.card.suit) {
    // Cannot follow: give the other team the worst card, but spare the partner.
    const clean = legal.filter(c => !pointsOf(c));
    if (partnerWins && clean.length) return highest(clean);
    const hearts = legal.filter(c => c.suit === 'h');
    return (!partnerWins && legal.find(isQueen)) || highest(hearts.length ? hearts : legal);
  }

  const under = legal.filter(c => c.rank < best.card.rank);
  const queen = under.find(isQueen);
  if (queen && !partnerWins) return queen;
  const calm = legal.filter(c => !isQueen(c));
  // Last to play and nothing bad in it: a free way to lose a high card.
  if (last && calm.length && !state.trick.some(p => pointsOf(p.card))) return highest(calm);
  const safe = under.filter(c => !isQueen(c));
  if (safe.length) return highest(safe);
  if (!calm.length) return legal[0];
  return last ? highest(calm) : lowest(calm);
}

/** A small number from the table, so a "random" choice is the same each time it is asked for. */
function roll(state, botId, n) {
  let h = 7;
  for (const ch of botId + ':' + state.lastEvent.seq) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h) % n;
}

export function chooseHeartsAction(state, botId) {
  if (state.phase === 'pass') return state.passed[botId] ? null : choosePass(state, botId);
  if (state.phase !== 'play' || state.players[state.turnIndex] !== botId) return null;
  const legal = legalCards(state, botId);
  if (personaFor(botId)?.style === 'chaotic' && roll(state, botId, 10) < 2) {
    return { type: 'playCard', cardId: legal[roll(state, botId, legal.length)].id };
  }
  const card = legal.length === 1 ? legal[0] : state.trick.length ? chooseFollow(state, botId, legal) : chooseLead(legal);
  return { type: 'playCard', cardId: card.id };
}
