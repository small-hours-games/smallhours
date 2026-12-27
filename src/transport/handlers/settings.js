// Small Hours - Room settings (the cogwheel on the TV and the phones)

import { updateLobby } from '../auto-start.js';
import { readSettings } from '../../session/room-settings.js';
import { warmTranslations } from '../../fetcher/question-translations.js';

/**
 * SET_ROOM_SETTINGS { settings: { language?, simpleTiles? }, restore? }: from the TV or any player.
 * `restore` is a TV bringing back what it used last time; it never overrules a choice made in this room.
 */
export function handleSetRoomSettings(ws, meta, room, msg, ctx) {
  if (meta.role !== 'host' && !meta.playerId) {
    ctx.send(ws, { type: 'ERROR', message: 'Not joined yet' });
    return;
  }
  const settings = readSettings(msg.settings);
  if (!settings) {
    ctx.send(ws, { type: 'ERROR', message: 'Unknown setting' });
    return;
  }
  if (!room.setSettings(settings, { restore: msg.restore === true })) return;
  // Questions translated ahead of time start a quiz at once.
  if (settings.language) warmTranslations(settings.language).catch(() => {});
  updateLobby(room, ctx);
}
