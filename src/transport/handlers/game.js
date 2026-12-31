// Small Hours - Game message handlers

import { processAction, getView, checkEnd } from '../../engine/engine.js';
import { getGame } from '../../games/registry.js';
import { openCategoryVote } from './vote.js';
import { updateLobby } from '../auto-start.js';
import { getHostView } from '../host-view.js';
import { computeSessionPoints } from '../../session/scoring.js';
import { gameStep, gameEnded, playerGaveUp } from '../../stats/recorder.js';
import { potStartBlocker, startPotGame, settlePot, isPotSpectator } from '../../pot/pot-room.js';

/**
 * The countdown ran out: start the game with the most votes. A game with a category vote
 * (Quiz, Music Quiz) opens that first; when its countdown runs out too, the game starts.
 *
 * @param {object} room
 * @param {object} ctx
 */
export async function startVotedGame(room, ctx) {
  const gameType = room.pot ? room.pot.gameType : room.resolveWinningGame();
  if (!gameType) {
    updateLobby(room, ctx);
    return;
  }
  const categoryVote = getGame(gameType)?.categoryVote;
  if (categoryVote && !room.votingActive) {
    await openCategoryVote(room, gameType, ctx);
    return;
  }
  const config = room.optionsFor(gameType);
  // Every category somebody chose is in the game (a phone's options can't add any).
  if (categoryVote) config.categories = room.chosenCategories();
  await startGameInRoom(room, gameType, config, ctx);
}

/** A start failed: tell everyone, and clear the votes so it isn't tried again on its own. */
export function failStart(room, gameType, message, ctx) {
  // Log it too, or a failed start leaves no trace on the server.
  console.error(`[game] ${gameType} failed to start in room ${room.code}:`, message);
  room.startingGame = false;
  room.clearVotes();
  ctx.broadcastToRoom(room.code, { type: 'ERROR', message, startFailed: true });
  updateLobby(room, ctx);
}

/**
 * Start a game in a room (async: may fetch questions).
 *
 * @param {object} room
 * @param {string} gameType
 * @param {object} config
 * @param {object} ctx
 */
export async function startGameInRoom(room, gameType, config, ctx) {
  const { broadcastToRoom, sendToPlayer, roomGameTypes, schedulePhaseTimer, getPlayerNames } = ctx;

  // Preparing a quiz can take seconds. Another start meanwhile would make a second
  // game and restart the countdown on every screen.
  if (room.game || room.startingGame) return;

  const potBlocked = potStartBlocker(room, gameType);
  if (potBlocked) {
    failStart(room, gameType, potBlocked, ctx);
    return;
  }

  room.startingGame = true;
  updateLobby(room, ctx);
  try {
    const game = await room.startGame(gameType, config);

    if (room.pot) startPotGame(room);

    ctx.sendScreens?.(room);   // first: a page with another version reloads instead of starting
    broadcastToRoom(room.code, {
      type: 'MINI_GAME_STARTING',
      gameType,
      gameId: game.id,
    });

    // Schedule phase timer for timer-driven games (first, so the views carry the time left)
    roomGameTypes.set(room.code, gameType);
    const counting = ctx.startRoundCountdown?.(room, gameType, 1);
    if (!counting) schedulePhaseTimer(room, gameType, { force: true });
    const clock = ctx.timing ? ctx.timing(room) : {};

    // Send initial game state to each player
    const pNames = getPlayerNames(room);
    for (const [id] of room.players) {
      const view = getView(room.game, id);
      sendToPlayer(id, { type: 'GAME_STATE', ...view, ...clock, gameType, playerNames: pNames });
    }
    // Also broadcast to host displays
    // Host displays get the shared table straight away (same view as every later update)
    const hostView = getHostView(room.game, room.players.keys().next().value);
    broadcastToRoom(room.code, { type: 'GAME_STATE', ...hostView, gameType, phase: room.game.state.phase, ...clock, playerNames: pNames }, { hostsOnly: true });
    if (!counting) ctx.scheduleBotTurn?.(room);
  } catch (err) {
    gameEnded(room, 'error');   // when it had begun, but its first picture could not be made
    failStart(room, gameType, err.message, ctx);
  } finally {
    room.startingGame = false;
  }
}

/**
 * Handle GAME_ACTION message — player performs an in-game action.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleGameAction(ws, meta, room, msg, ctx) {
  const { send } = ctx;

  // A game may name actions that only the shared screen reports (manifest hostActions):
  // its TV runs the simulation and tells the engine how it went. A display may send
  // those and nothing else; a phone may send anything but those.
  const hostActions = room.game?.definition?.hostActions;
  const isHostAction = Array.isArray(hostActions) && !!msg.action && hostActions.includes(msg.action.type);
  if (meta.role === 'host') {
    if (!room.game) return; // a repeated report after the end
    if (!isHostAction) {
      send(ws, { type: 'ERROR', message: 'Displays cannot perform this action' });
      return;
    }
    const { moveId: _moveId, playerId: _playerId, ...hostAction } = msg.action;
    applyGameAction(room, { ...hostAction, playerId: null }, ctx);
    return;
  }

  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }

  if (!room.game) {
    send(ws, { type: 'ERROR', message: 'No game running' });
    return;
  }

  if (!msg.action || !msg.action.type) {
    send(ws, { type: 'ERROR', message: 'action with type required' });
    return;
  }

  // The server's own clock sends this one; a phone must not cut a phase short.
  if (msg.action.type === 'timerExpired') {
    send(ws, { type: 'ERROR', message: 'Unknown action: timerExpired' });
    return;
  }

  // Only the shared screen may report these.
  if (isHostAction) {
    send(ws, { type: 'ERROR', message: `Unknown action: ${msg.action.type}` });
    return;
  }

  // Only those who paid in play a pot game; the others watch.
  if (isPotSpectator(room, meta.playerId)) {
    send(ws, { type: 'ERROR', message: 'You are watching this pot game. Pay in for the next round.' });
    return;
  }

  // A phone resends a move after a reconnect when it never heard back. If this move already
  // went through, don't play it twice: just send the player where the game stands now.
  const { moveId, ...action } = msg.action;
  const player = room.players.get(meta.playerId);
  if (moveId && player && player.lastMoveId === String(moveId)) {
    const view = getView(room.game, meta.playerId);
    const clock = ctx.timing ? ctx.timing(room) : {};
    ctx.sendToPlayer(meta.playerId, { type: 'GAME_STATE', ...view, ...clock, playerNames: ctx.getPlayerNames(room), ack: String(moveId) });
    return;
  }
  const previousMoveId = player?.lastMoveId;
  const gameBefore = room.game;
  if (moveId && player) player.lastMoveId = String(moveId).slice(0, 40);

  try {
    applyGameAction(room, { ...action, playerId: meta.playerId, ...(moveId ? { moveId: String(moveId).slice(0, 40) } : {}) }, ctx);
  } catch (err) {
    // The rules broke before the move was played: forget its id, so a resend is not acknowledged as done.
    if (moveId && player && room.game === gameBefore) player.lastMoveId = previousMoveId;
    throw err;
  }
}

/**
 * Apply one action (a player's or an AI seat's), broadcast the new views and end
 * the game if it is over. Returns the engine events.
 *
 * @param {object} room
 * @param {object} action - { type, playerId, ...payload }; playerId is trusted here
 * @param {object} ctx
 */
export function applyGameAction(room, action, ctx) {
  const { broadcastToRoom, sendToPlayer, roomGameTypes, schedulePhaseTimer, getPlayerNames } = ctx;
  const { moveId: _moveId, ...engineAction } = action;   // the engine never sees transport ids
  const prevRound = room.game?.state ? (room.game.state.handNumber || room.game.state.round || 0) : 0;
  const before = room.game.state;
  const { game: updatedGame, events } = processAction(room.game, engineAction);
  room.game = updatedGame;
  gameStep(room, before, engineAction, events);
  room.lastActivity = Date.now();
  const nextRound = room.game?.state ? (room.game.state.handNumber || room.game.state.round || 0) : 0;

  // Reschedule phase timer if phase changed due to player action (before sending,
  // so the views carry the current phase's time left)
  const activeGameType = roomGameTypes.get(room.code);
  const endResult = checkEnd(room.game);
  const newRound = !endResult && activeGameType && nextRound > prevRound;
  const counting = newRound ? ctx.startRoundCountdown?.(room, activeGameType, nextRound) : false;
  if (activeGameType && !counting) {
    schedulePhaseTimer(room, activeGameType);
  }
  const clock = ctx.timing ? ctx.timing(room) : {};

  const playerNames = getPlayerNames(room);

  // Send per-player views (flattened into GAME_STATE). The mover's copy acknowledges the move.
  for (const [id] of room.players) {
    const view = getView(room.game, id);
    const ack = action.moveId && id === action.playerId ? { ack: action.moveId } : {};
    sendToPlayer(id, { type: 'GAME_STATE', ...view, ...clock, playerNames, ...ack });
  }

  // Broadcast shared state to host displays only (not players — they got personal views above)
  const hostView = getHostView(room.game, room.players.keys().next().value);
  const sharedState = { type: 'GAME_STATE', ...hostView, ...clock, playerNames };
  if (events.length > 0) sharedState.events = events;
  broadcastToRoom(room.code, sharedState, { hostsOnly: true });

  // A refused move: only the one who made it needs to hear why.
  const refused = events.find(e => e.type === 'error');
  if (refused && action.playerId) sendToPlayer(action.playerId, { type: 'ERROR', message: refused.message });

  // Check for game end
  if (endResult) finishGame(room, endResult, ctx);
  else if (!counting) ctx.scheduleBotTurn?.(room);
  return events;
}

/**
 * Cancel all active timers for a room's running game and reset its game state.
 * Safe to call even if some timers or state are already cleared.
 *
 * @param {object} room
 * @param {object} ctx
 * @param {string} [end] - why, for the statistics (ENDINGS in stats/record.js)
 */
export function stopRoomGame(room, ctx, end = 'left') {
  if (ctx.stopRoomGame) {
    ctx.stopRoomGame(room, end);
    return;
  }
  gameEnded(room, end);
  ctx.cancelPhaseTimer?.(room.code);
  ctx.cancelRoundCountdown?.(room.code);
  ctx.cancelBotTurn?.(room.code);
  ctx.roomGameTypes?.delete(room.code);
  room.surrendered?.clear();
  room.endGame();
}

/**
 * End a finished game: final views, session scores, back to lobby.
 * Shared by player actions (handleGameAction) and phase timers (ws-adapter).
 *
 * @param {object} room
 * @param {object} endResult - from checkEnd()
 * @param {object} ctx
 */
export function finishGame(room, endResult, ctx) {
  const { broadcastToRoom, sendToPlayer, getPlayerNames } = ctx;
  gameEnded(room, 'finished', endResult);
  const playerNames = getPlayerNames(room);

  // Award standardized session points across all games so every game uses the same scale.
  let sessionPoints = {};
  try {
    sessionPoints = computeSessionPoints(room, endResult);
    room.awardScores(sessionPoints);
  } catch (err) {
    console.error('[score] failed to award session scores:', err.message);
  }

  // Send final views with end result + session points awarded
  for (const [id] of room.players) {
    const view = getView(room.game, id);
    // A surrender ends the match from outside: the game's own state still says it is being played.
    const over = endResult.surrenderedBy ? { phase: 'finished' } : {};
    sendToPlayer(id, { type: 'GAME_STATE', ...view, ...over, ...endResult, sessionPoints });
  }
  broadcastToRoom(room.code, {
    type: 'GAME_STATE',
    phase: 'finished',
    ...endResult,
    sessionPoints,
    playerNames,
  }, { hostsOnly: true });

  // A pot room splits the pot between the top three.
  if (room.pot) {
    try {
      settlePot(room, endResult);
    } catch (err) {
      console.error('[pot] failed to settle the pot:', err.message);
    }
  }

  stopRoomGame(room, ctx);
  updateLobby(room, ctx);
}

/**
 * Handle END_GAME — somebody ended the game with the TV's remote control: back to the lobby,
 * no winner, no points. The remote belongs to the room, not to a player with a special role.
 * A pot game has people's money in it, so it is played to its end.
 */
export function handleEndGame(ws, meta, room, _msg, ctx) {
  if (meta.role !== 'host' || room.pot) {
    ctx.send(ws, { type: 'ERROR', message: room.pot ? 'A pot game is played to its end' : 'Only the TV can end the game' });
    return;
  }
  if (!room.game) return;
  stopRoomGame(room, ctx, 'stopped');
  ctx.broadcastToRoom(room.code, { type: 'SURRENDER_LOBBY', byTv: true, username: 'The TV' });
  updateLobby(room, ctx);
}

/**
 * Handle SURRENDER message — player forfeits the active game.
 * If no other human players remain (only AI bots or solo), returns everyone to lobby.
 */
export function handleSurrender(ws, meta, room, _msg, ctx) {
  const { send, broadcastToRoom } = ctx;

  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  const player = room.players.get(meta.playerId);
  if (!player) {
    send(ws, { type: 'ERROR', message: 'Player not found' });
    return;
  }
  if (!room.game) {
    stopRoomGame(room, ctx);
    broadcastToRoom(room.code, {
      type: 'SURRENDER_LOBBY',
      playerId: meta.playerId,
      username: player.username,
    });
    updateLobby(room, ctx);
    return;
  }

  if (!room.surrendered) room.surrendered = new Set();
  room.surrendered.add(meta.playerId);
  playerGaveUp(room, meta.playerId);

  // Somebody who joined during the game only watches: they cannot win it.
  const seated = room.game.state?.players;
  const plays = id => !Array.isArray(seated) || seated.some(p => (p?.id ?? p) === id);
  const remainingHumanIds = [...room.players.entries()]
    .filter(([id, p]) => id !== meta.playerId && plays(id) && p.connected && !room.surrendered.has(id))
    .map(([id]) => id);
  const botCount = (room.bots || []).length;

  // Solo or only AI bots remain: return straight to the lobby
  if (remainingHumanIds.length === 0) {
    stopRoomGame(room, ctx, 'gave-up');
    broadcastToRoom(room.code, {
      type: 'SURRENDER_LOBBY',
      playerId: meta.playerId,
      username: player.username,
    });
    updateLobby(room, ctx);
    return;
  }

  // 1v1 human game (no AI bots): award the win to the remaining human
  if (remainingHumanIds.length === 1 && botCount === 0) {
    finishGame(room, {
      winner: remainingHumanIds[0],
      surrenderedBy: meta.playerId,
    }, ctx);
    return;
  }

  // 3+ players (or 2+ humans with AI): announce surrender, clean up turn/seat in engine if supported, and keep playing
  broadcastToRoom(room.code, {
    type: 'PLAYER_SURRENDERED',
    playerId: meta.playerId,
    username: player.username,
  });

  // The quiz keeps no list of players: whoever joined later may be missing from its scores.
  const keepsList = Array.isArray(room.game?.state?.players);
  const activeInEngine = (room.game?.state?.players || Object.keys(room.game?.state?.scores || {})).filter(id => id !== meta.playerId && !room.surrendered.has(id)).length;
  if ((activeInEngine >= 2 || !keepsList) && room.game?.definition?.actions?.forfeit) {
    applyGameAction(room, { type: 'forfeit', playerId: meta.playerId }, ctx);
  }
}
