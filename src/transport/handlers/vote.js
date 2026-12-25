// Small Hours - Category vote message handlers

import { fetchCategories, MAIN_CATEGORY_IDS } from '../../fetcher/cached-fetcher.js';
import { updateLobby } from '../auto-start.js';
import { failStart } from './game.js';

/**
 * Open the category vote (Quiz won the game vote): offer the main categories.
 *
 * @param {object} room
 * @param {object} ctx
 */
export async function openCategoryVote(room, ctx) {
  // Nothing else may start while the categories load.
  room.startingGame = true;
  updateLobby(room, ctx);
  let result;
  try {
    result = await fetchCategories();
  } catch (err) {
    result = { ok: false, error: { message: err.message } };
  }
  room.startingGame = false;
  if (!result.ok) {
    failStart(room, 'category vote', result.error.message, ctx);
    return;
  }
  // Only the main categories, in display order (music has its own Music Quiz game)
  room.availableCategories = MAIN_CATEGORY_IDS
    .map(id => result.categories.find(c => c.id === id))
    .filter(Boolean);
  room.categoryVotes.clear();
  room.votingActive = !room.game;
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
