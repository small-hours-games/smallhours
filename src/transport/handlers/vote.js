// Small Hours - Category vote message handlers

import { getGame } from '../../games/registry.js';
import { updateLobby } from '../auto-start.js';
import { failStart } from './game.js';

/**
 * Open the category vote: the game that won brings its own categories.
 *
 * @param {object} room
 * @param {string} gameType
 * @param {object} ctx
 */
export async function openCategoryVote(room, gameType, ctx) {
  // Nothing else may start while the categories load.
  room.startingGame = true;
  updateLobby(room, ctx);
  let categories;
  try {
    categories = await getGame(gameType).categories();
    if (!categories.length) throw new Error('No categories available');
  } catch (err) {
    failStart(room, 'category vote', err.message, ctx);
    return;
  }
  room.startingGame = false;
  room.openCategories(gameType, categories);
  updateLobby(room, ctx);
}

/**
 * Handle CATEGORY_VOTE message — player casts a vote for a category;
 * categoryId null takes it back.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleCategoryVote(ws, meta, room, msg, ctx) {
  const { send } = ctx;

  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  if (!room.votingActive) {
    send(ws, { type: 'ERROR', message: 'Voting not active' });
    return;
  }
  if (msg.categoryId === null) {
    room.categoryVotes.delete(meta.playerId);
    room.lastActivity = Date.now();
    updateLobby(room, ctx);
    return;
  }
  const categoryId = Number(msg.categoryId);
  if (!Number.isFinite(categoryId)) {
    send(ws, { type: 'ERROR', message: 'Invalid categoryId' });
    return;
  }
  const valid = room.availableCategories.some(c => c.id === categoryId);
  if (!valid) {
    send(ws, { type: 'ERROR', message: 'Invalid categoryId' });
    return;
  }
  const before = room.categoryVotes.get(meta.playerId);
  room.categoryVotes.set(meta.playerId, categoryId);
  room.lastActivity = Date.now();
  updateLobby(room, ctx, { restart: before !== undefined && before !== categoryId });
}
