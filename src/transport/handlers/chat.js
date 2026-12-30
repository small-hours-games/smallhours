// Small Hours - Chat message handler

/**
 * Remove everything from each '<' to the next '>', in one linear pass.
 * A '<' with no '>' after it is kept. This tidies text; clients must still escape it.
 *
 * @param {string} text
 * @returns {string}
 */
function stripTags(text) {
  let out = '';
  let pos = 0;
  for (;;) {
    const open = text.indexOf('<', pos);
    const close = open === -1 ? -1 : text.indexOf('>', open);
    if (close === -1) return out + text.slice(pos);
    out += text.slice(pos, open);
    pos = close + 1;
  }
}

/**
 * Handle CHAT_MESSAGE message — broadcast a chat message from a player.
 *
 * @param {import('ws')} ws
 * @param {object} meta
 * @param {object} room
 * @param {object} msg
 * @param {object} ctx
 */
export function handleChatMessage(ws, meta, room, msg, ctx) {
  const { send, broadcastToRoom } = ctx;

  if (!meta.playerId) {
    send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }

  if (!ctx.checkChatRateLimit(meta)) {
    send(ws, { type: 'ERROR', message: 'Chat rate limit exceeded' });
    return;
  }

  // Cap first, so a huge message costs next to nothing.
  const text = stripTags(String(msg.text || '').slice(0, 1000)).trim().slice(0, 200);
  if (!text) return;

  const player = room.players.get(meta.playerId);
  broadcastToRoom(room.code, {
    type: 'CHAT_MESSAGE',
    playerId: meta.playerId,
    username: player ? player.username : 'Unknown',
    avatar: player?.avatar || '💬',
    text,
    timestamp: Date.now(),
  });
}
