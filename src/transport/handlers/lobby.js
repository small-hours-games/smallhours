// Small Hours - Lobby message handlers

import { getView } from '../../engine/engine.js';
import { AVATAR_POOL } from '../../session/room.js';
import { updateLobby } from '../auto-start.js';
import { attachPotPlayer, registerSwish, potPrivateState, startPotPayment, confirmPotPayment, playerForPayment } from '../../pot/pot-room.js';
import { getSwishClient } from '../../pot/swish.js';

/**
 * Handle JOIN_LOBBY message — join as a new player or reconnect as existing player.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleJoinLobby(ws, meta, room, msg, ctx) {
  const { send, sendToPlayer, playerSockets, graceTimers, getPlayerNames } = ctx;

  if (!msg.username) {
    send(ws, { type: 'ERROR', message: 'Username required' });
    return;
  }

  // Check for an existing player to reconnect. Reconnection requires the
  // unguessable reconnectToken, NOT the username — prevents admin/identity
  // hijack via username collision.
  let existingId = null;
  if (msg.reconnectToken) {
    for (const [id, p] of room.players) {
      if (p.reconnectToken === msg.reconnectToken) {
        existingId = id;
        break;
      }
    }
  }

  // Back from Swish, maybe in another browser: the payment id finds the player.
  if (!existingId && room.pot && msg.potPayment) existingId = playerForPayment(room, msg.potPayment);

  let playerId, avatar, reconnectToken;
  if (existingId) {
    // Reconnect existing player
    playerId = existingId;
    const player = room.players.get(existingId);
    avatar = player.avatar;
    reconnectToken = player.reconnectToken;
    player.connected = true;
    player.lastSeen = Date.now();
    if (meta.device) player.device = meta.device;
  } else {
    // New player
    ({ playerId, avatar, reconnectToken } = room.addPlayer(msg.username));
    const player = room.players.get(playerId);
    if (player && meta.device) player.device = meta.device;
  }

  meta.playerId = playerId;
  playerSockets.set(playerId, ws);

  // Cancel any pending grace timer
  if (graceTimers.has(playerId)) {
    clearTimeout(graceTimers.get(playerId));
    graceTimers.delete(playerId);
  }

  send(ws, { type: 'JOIN_OK', playerId, avatar, reconnectToken, avatarPool: AVATAR_POOL });
  ctx.sendScreens?.(room, ws);
  if (room.pot) {
    try {
      attachPotPlayer(room, playerId, msg.potKey);
    } catch (err) {
      console.error('[pot] could not look up player:', err.message);
    }
    send(ws, { type: 'POT_PRIVATE', ...potPrivateState(room, playerId) });
  }
  updateLobby(room, ctx);

  // If a game is running and this player hasn't surrendered, send current game state
  if (room.game && !room.surrendered?.has(playerId)) {
    const view = getView(room.game, playerId);
    const playerNames = getPlayerNames(room);
    const clock = ctx.timing ? ctx.timing(room) : {};
    sendToPlayer(playerId, { type: 'GAME_STATE', ...view, ...clock, gameType: room.gameType, playerNames });
  }
}

/**
 * Handle SET_READY message — mark a player as ready/not-ready. In a pot room
 * (its game is already set) this is what starts the game.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleSetReady(ws, meta, room, msg, ctx) {
  const { send } = ctx;

  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  if (room.pot && !room.voterIds().includes(meta.playerId)) {
    send(ws, { type: 'ERROR', message: 'Pay in first' });
    return;
  }
  room.setReady(meta.playerId, msg.ready);
  updateLobby(room, ctx);
}

/**
 * Handle SUGGEST_GAME message — player votes for a game, which also means
 * "I'm ready". gameType null takes the vote back.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleSuggestGame(ws, meta, room, msg, ctx) {
  const { send } = ctx;

  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  if (msg.gameType !== null && (typeof msg.gameType !== 'string' || !msg.gameType)) {
    send(ws, { type: 'ERROR', message: 'gameType required' });
    return;
  }
  if (room.startingGame) return;   // too late: the winner is being prepared
  const before = room.gameSuggestions.get(meta.playerId);
  room.suggestGame(meta.playerId, msg.gameType);
  updateLobby(room, ctx, { restart: before !== undefined && before !== msg.gameType });
}

/**
 * Handle SET_GAME_OPTIONS message — someone who voted for the leading game picks its
 * options (AI seats, decks, …). A countdown gets at least 10 more seconds, so the others can see them.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg - { gameType, config }
 * @param {object} ctx
 */
export function handleSetGameOptions(ws, meta, room, msg, ctx) {
  if (!meta.playerId) {
    ctx.send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  const changed = !room.game && !room.startingGame && room.setGameOptions(meta.playerId, msg.gameType, msg.config);
  // Refused (the lead just changed hands): the phone gets the current options back.
  updateLobby(room, ctx, { changed });
}

/**
 * Handle START_NOW message — a lone player starts the game they voted for.
 */
export function handleStartNow(ws, meta, room, _msg, ctx) {
  if (!meta.playerId) {
    ctx.send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  if (room.voterIds().includes(meta.playerId)) ctx.autoStart?.startNow(room);
}

/**
 * Handle SET_AVATAR message — a player picks an avatar from the pool.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleSetAvatar(ws, meta, room, msg, ctx) {
  const { send } = ctx;
  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  const result = room.setAvatar(meta.playerId, String(msg.avatar || ''));
  if (!result.ok) {
    send(ws, { type: 'ERROR', message: result.error });
    return;
  }
  send(ws, { type: 'AVATAR_OK', avatar: result.avatar });
  updateLobby(room, ctx);
}

/**
 * Handle SET_USERNAME message — a player updates their nickname.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleSetUsername(ws, meta, room, msg, ctx) {
  const { send } = ctx;
  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  const result = room.setUsername(meta.playerId, String(msg.username || ''));
  if (!result.ok) {
    send(ws, { type: 'ERROR', message: result.error });
    return;
  }
  send(ws, { type: 'USERNAME_OK', username: result.username });
  updateLobby(room, ctx);
}

/**
 * Handle POT_SET_SWISH message — in a pot room, a player gives the Swish number
 * their winnings go to. The phone also sends its pot key, a random secret kept
 * on the phone, so the number is remembered for the next pot room.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg - { number, potKey }
 * @param {object} ctx
 */
export function handleSetSwish(ws, meta, room, msg, ctx) {
  const { send } = ctx;
  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  let result;
  try {
    result = registerSwish(room, meta.playerId, msg.potKey, msg.number);
  } catch (err) {
    console.error('[pot] could not save number:', err.message);
    result = { ok: false, error: 'Could not save the number, try again' };
  }
  if (!result.ok) {
    send(ws, { type: 'POT_ERROR', message: result.error });
    return;
  }
  send(ws, { type: 'POT_PRIVATE', last2: result.last2 });
  updateLobby(room, ctx);
}

/**
 * Handle POT_START_PAYMENT message — the player taps "Pay". Answers POT_PAY with
 * the link that opens Swish (a real payment request with Swish Handel, otherwise
 * a pre-filled payment the admin confirms).
 */
export async function handleStartPotPayment(ws, meta, room, msg, ctx) {
  const { send } = ctx;
  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  try {
    const result = await startPotPayment(room, meta.playerId, { client: getSwishClient() });
    if (!result.ok) send(ws, { type: 'POT_ERROR', message: result.error });
    else send(ws, { type: 'POT_PAY', mode: result.mode, url: result.url, paymentId: result.paymentId || null });
  } catch (err) {
    console.error('[pot] could not start a payment:', err.message);
    send(ws, { type: 'POT_ERROR', message: 'Swish could not start the payment. Try again in a moment.' });
  }
}

/**
 * Handle POT_CHECK_PAYMENT message — the phone is back from Swish and asks how
 * it went (in case Swish's callback is late or never came).
 */
export async function handleCheckPotPayment(ws, meta, room, msg, ctx) {
  const { send } = ctx;
  if (!meta.playerId || !room.pot) return;
  const entry = room.pot.entries.get(meta.playerId);
  const client = getSwishClient();
  if (!client || !entry?.payment) {
    // No Swish Handel: the admin confirms. Show them who says they have paid.
    // The admin page polls, so it shows up there within a few seconds.
    if (entry && !entry.paid && !entry.claimedAt) entry.claimedAt = Date.now();
    send(ws, { type: 'POT_PAYMENT_STATUS', status: entry?.paid ? 'PAID' : 'WAITING_FOR_ADMIN' });
    return;
  }
  try {
    const result = await confirmPotPayment(entry.payment.id, { client, getRoom: () => room });
    send(ws, { type: 'POT_PAYMENT_STATUS', status: result.status || 'UNKNOWN' });
    if (result.changed) updateLobby(room, ctx);
  } catch (err) {
    console.error('[pot] could not check a payment:', err.message);
    send(ws, { type: 'POT_PAYMENT_STATUS', status: 'UNKNOWN' });
  }
}
