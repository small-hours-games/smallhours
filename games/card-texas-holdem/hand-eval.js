// 5-card and 7-card Texas Hold'em hand evaluator (ace-high: 2..14).

const CATEGORY_NAMES = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
];

function encodeScore(category, tiebreakers) {
  let score = category;
  for (let i = 0; i < 5; i++) {
    score = score * 15 + (tiebreakers[i] || 0);
  }
  return score;
}

function straightHigh(ranksDesc) {
  const unique = [...new Set(ranksDesc)].sort((a, b) => b - a);
  if (unique.length !== 5) return 0;
  if (unique[0] - unique[4] === 4) return unique[0];
  // Ace-low wheel: A-5-4-3-2
  if (unique[0] === 14 && unique[1] === 5 && unique[2] === 4 && unique[3] === 3 && unique[4] === 2) {
    return 5;
  }
  return 0;
}

export function evaluateFive(cards) {
  const ranks = cards.map(c => c.rank).sort((a, b) => b - a);
  const isFlush = cards.every(c => c.suit === cards[0].suit);
  const sHigh = straightHigh(ranks);

  if (isFlush && sHigh > 0) {
    return {
      category: 8,
      tiebreakers: [sHigh],
      name: sHigh === 14 ? 'Royal Flush' : 'Straight Flush',
      score: encodeScore(8, [sHigh]),
    };
  }

  const counts = new Map();
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  if (groups[0][1] === 4) {
    const tb = [groups[0][0], groups[1][0]];
    return { category: 7, tiebreakers: tb, name: CATEGORY_NAMES[7], score: encodeScore(7, tb) };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const tb = [groups[0][0], groups[1][0]];
    return { category: 6, tiebreakers: tb, name: CATEGORY_NAMES[6], score: encodeScore(6, tb) };
  }

  if (isFlush) {
    return { category: 5, tiebreakers: ranks, name: CATEGORY_NAMES[5], score: encodeScore(5, ranks) };
  }

  if (sHigh > 0) {
    return { category: 4, tiebreakers: [sHigh], name: CATEGORY_NAMES[4], score: encodeScore(4, [sHigh]) };
  }

  if (groups[0][1] === 3) {
    const tb = [groups[0][0], groups[1][0], groups[2][0]];
    return { category: 3, tiebreakers: tb, name: CATEGORY_NAMES[3], score: encodeScore(3, tb) };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const tb = [groups[0][0], groups[1][0], groups[2][0]];
    return { category: 2, tiebreakers: tb, name: CATEGORY_NAMES[2], score: encodeScore(2, tb) };
  }

  if (groups[0][1] === 2) {
    const tb = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]];
    return { category: 1, tiebreakers: tb, name: CATEGORY_NAMES[1], score: encodeScore(1, tb) };
  }

  return { category: 0, tiebreakers: ranks, name: CATEGORY_NAMES[0], score: encodeScore(0, ranks) };
}

export function evaluateBestHand(cards) {
  if (cards.length < 5) return null;
  if (cards.length === 5) return { ...evaluateFive(cards), cards: [...cards] };

  let best = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const ev = evaluateFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || ev.score > best.score) best = { ...ev, cards: [cards[a], cards[b], cards[c], cards[d], cards[e]] };
          }
        }
      }
    }
  }
  return best;
}

const RANK_WORDS = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' };
const SUIT_WORDS = { h: 'hearts', d: 'diamonds', c: 'clubs', s: 'spades' };
const one = rank => RANK_WORDS[rank] || String(rank);
const many = rank => (rank === 6 ? 'sixes' : one(rank) + 's');

const SV_ONE = { 2: 'tvåan', 3: 'trean', 4: 'fyran', 5: 'femman', 6: 'sexan', 7: 'sjuan', 8: 'åttan', 9: 'nian', 10: 'tian', 11: 'knekten', 12: 'damen', 13: 'kungen', 14: 'esset' };
const SV_MANY = { 2: 'tvåor', 3: 'treor', 4: 'fyror', 5: 'femmor', 6: 'sexor', 7: 'sjuor', 8: 'åttor', 9: 'nior', 10: 'tior', 11: 'knektar', 12: 'damer', 13: 'kungar', 14: 'ess' };
const SV_SUITS = { h: 'hjärter', d: 'ruter', c: 'klöver', s: 'spader' };
function handInSwedish(ev) {
  const [a, b] = ev.tiebreakers;
  switch (ev.category) {
    case 8: return ev.name === 'Royal Flush' ? 'Royal flush' : `Färgstege: upp till ${SV_ONE[a]}`;
    case 7: return `Fyrtal i ${SV_MANY[a]}`;
    case 6: return `Kåk: ${SV_MANY[a]} och ${SV_MANY[b]}`;
    case 5: return `Färg: bara ${SV_SUITS[ev.cards?.[0]?.suit] || 'en färg'}`;
    case 4: return `Stege: upp till ${SV_ONE[a]}`;
    case 3: return `Triss i ${SV_MANY[a]}`;
    case 2: return `Två par: ${SV_MANY[a]} och ${SV_MANY[b]}`;
    case 1: return `Par i ${SV_MANY[a]}`;
    default: return `Högsta kort: ${SV_ONE[a]}`;
  }
}

/** A hand as people say it: "Two pairs: kings and fours". Takes what evaluateBestHand returned. */
export function handInWords(ev, language) {
  if (language === 'sv') return handInSwedish(ev);
  const [a, b] = ev.tiebreakers;
  switch (ev.category) {
    case 8: return ev.name === 'Royal Flush' ? 'Royal flush' : `Straight flush: up to the ${one(a)}`;
    case 7: return `Four ${many(a)}`;
    case 6: return `Full house: ${many(a)} and ${many(b)}`;
    case 5: return `Flush: all ${SUIT_WORDS[ev.cards?.[0]?.suit] || 'one suit'}`;
    case 4: return `Straight: up to the ${one(a)}`;
    case 3: return `Three ${many(a)}`;
    case 2: return `Two pairs: ${many(a)} and ${many(b)}`;
    case 1: return `Pair of ${many(a)}`;
    default: return `Highest card: ${one(a)}`;
  }
}
