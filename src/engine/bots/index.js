// Small Hours - AI opponents
// A game's bot is a pure (state, botId) -> action | null in its manifest (ai.choose).
// The transport layer feeds the chosen action through processAction like any player's move.

import { getGame } from '../../games/registry.js';
import { AI_PERSONAS } from './personas.js';

export const BOT_NAMES = AI_PERSONAS.map(p => p.name);

export function hasBot(gameType) {
  return typeof getGame(gameType)?.ai?.choose === 'function';
}

/**
 * The next move any bot wants to make, or null when it is a human's move.
 * A running game passes its own definition: the catalog may hold a newer version by now.
 * @param {object|string} game - the game's definition, or its id for the version in the catalog
 * @returns {{ type: string, playerId: string } | null}
 */
export function nextBotAction(game, state, botIds) {
  const choose = (typeof game === 'string' ? getGame(game) : game)?.ai?.choose;
  if (!choose) return null;
  for (const botId of botIds) {
    const action = choose(state, botId);
    if (action) return { ...action, playerId: botId };
  }
  return null;
}
