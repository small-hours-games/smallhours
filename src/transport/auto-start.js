// Small Hours - Auto start
// Nobody hosts a room: a vote means "I'm ready". Once every connected player has voted the
// winner starts after a short countdown; once more than half have, after a long one, so an
// idle phone can't hold up the room. One timer per room, rechecked on every lobby change.

export const ALL_VOTED_MS = 5_000;
export const MAJORITY_MS = 30_000;

/**
 * @param {object} deps
 * @param {(room: object) => Promise<void>} deps.start - starts the winner (or opens its topic vote)
 * @param {(room: object) => boolean} deps.isOpen - is this room still in use?
 */
export function createAutoStart({ start, isOpen }) {
  const timers = new Map();   // roomCode -> timer

  function cancel(room) {
    clearTimeout(timers.get(room.code));
    timers.delete(room.code);
    room.autoStart = null;
  }

  function fire(room) {
    cancel(room);
    if (!isOpen(room) || room.game || room.startingGame) return;
    start(room).catch(err => console.error(`[auto-start] room ${room.code}:`, err));
  }

  /**
   * Start, keep, restart or cancel the countdown to match the votes.
   * `restart`: someone changed their vote or the options, so the full time runs again.
   */
  function check(room, { restart = false } = {}) {
    if (room.game || room.startingGame) return cancel(room);
    if (room.votingActive && !room.topicsStillWanted()) room.closeCategoryVote();
    const { voted, total, stage } = room.voteStatus();
    let mode = null;
    if (total > 0 && voted === total) mode = 'all';
    // Real money is in a pot: it waits for everyone who paid.
    else if (!room.pot && voted * 2 > total) mode = 'majority';
    if (!mode || (room.pot && !room.potCanStart())) return cancel(room);

    room.drawTie();
    const current = room.autoStart;
    if (current && !restart && current.mode === mode && current.stage === stage) return;

    let ms = mode === 'all' ? ALL_VOTED_MS : MAJORITY_MS;
    // The last vote may only bring the start closer.
    if (current && !restart && mode === 'all' && current.stage === stage) {
      ms = Math.min(ms, Math.max(0, current.endsAt - Date.now()));
    }
    cancel(room);
    room.autoStart = { mode, stage, endsAt: Date.now() + ms };
    const timer = setTimeout(() => fire(room), ms);
    if (timer.unref) timer.unref();
    timers.set(room.code, timer);
  }

  /** Alone in the room: skip the countdown. */
  function startNow(room) {
    if (!room.autoStart || room.voteStatus().total !== 1) return false;
    fire(room);
    return true;
  }

  function stop() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  }

  return { check, cancel, startNow, stop };
}

/** Recheck the countdown, then tell every screen how the lobby looks. */
export function updateLobby(room, ctx, options) {
  ctx.autoStart?.check(room, options);
  ctx.broadcastToRoom(room.code, { type: 'LOBBY_UPDATE', state: room.getState() });
}
