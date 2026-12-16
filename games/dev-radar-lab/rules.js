// Radar Lab: the engine only keeps the labelled segment and the calibration
// request, so every phone and the TV agree on them. The measurements themselves
// (ping/pong, IMU, TV RSSI) stay on the TV and never pass through the server.

export const SEGMENTS = ['none', 'empty', 'still', 'walk', 'dance', 'stream'];

export default {
  setup({ players }) {
    const ids = players.map(p => (typeof p === 'string' ? p : (p.id ?? p.playerId)));
    return {
      phase: 'live',
      players: ids,
      segment: { label: 'none', seq: 0, by: null },
      calibrateSeq: 0,
    };
  },

  actions: {
    // Any player may label what is happening in the room now (no host role).
    mark(state, { playerId, label }) {
      if (state.phase !== 'live') return { state, events: [] };
      if (!state.players.includes(playerId)) return { state, events: [] };
      if (!SEGMENTS.includes(label) || label === state.segment.label) return { state, events: [] };
      return {
        state: { ...state, segment: { label, seq: state.segment.seq + 1, by: playerId } },
        events: [{ type: 'segment', label }],
      };
    },

    // Ask the TV to learn a new quiet baseline (it waits 10 s so people can leave).
    calibrate(state, { playerId }) {
      if (state.phase !== 'live') return { state, events: [] };
      if (!state.players.includes(playerId)) return { state, events: [] };
      return { state: { ...state, calibrateSeq: state.calibrateSeq + 1 }, events: [] };
    },

    finish(state, { playerId }) {
      if (state.phase === 'finished') return { state, events: [] };
      if (!state.players.includes(playerId)) return { state, events: [] };
      return { state: { ...state, phase: 'finished' }, events: [{ type: 'gameEnded' }] };
    },
  },

  view(state) {
    return {
      phase: state.phase,
      players: state.players,
      segment: state.segment,
      calibrateSeq: state.calibrateSeq,
      segments: SEGMENTS,
    };
  },

  endIf(state) {
    if (state.phase !== 'finished') return null;
    return { winner: null, scores: {} };
  },
};
