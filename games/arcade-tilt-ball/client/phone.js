// Tilt-Ball Arena on the phone: 60 Hz P2P gyro/touch steering + boost.

(function () {
  const WS_INTERVAL_MS = 66;
  const CELLULAR_INTERVAL_MS = 100;
  const P2P_LAN_INTERVAL_MS = 16;
  // A P2P link this quick is on the home network, however its address was found.
  const FAST_RTT_S = 0.08;
  const REOPEN_DELAY_MS = 3000;
  const MAX_TILT_DEG = 35;
  const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

  const tb = {
    active: false,
    out: false,             // fell off in this round: the TV says so
    round: 0,
    hint: '',
    msg: null,
    phase: 'playing',
    listening: false,
    calibrated: false,
    rawBeta: 0,
    rawGamma: 0,
    zeroBeta: 0,
    zeroGamma: 0,
    x: 0,
    y: 0,
    boostUntil: 0,
    boostCooldownUntil: 0,
    dragging: false,
    pc: null,
    dc: null,
    p2pIsLan: false,
    linkCheckAt: 0,
    lastSendAt: 0,
    lastWsAt: 0,
    sentTimes: [],
    timer: null,
    trailing: null,
    reopenTimer: null,
  };

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function isP2pOpen() {
    // A dead line still reads 'open' for a while; the connection state notices first.
    const line = tb.pc?.connectionState;
    return !!(tb.dc && tb.dc.readyState === 'open') && line !== 'disconnected' && line !== 'failed';
  }

  function isCellularLink() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return false;
    return conn.type === 'cellular' || conn.effectiveType === '2g' || conn.effectiveType === '3g' || conn.effectiveType === 'slow-2g';
  }

  async function refreshLinkQuality() {
    if (!tb.pc || !isP2pOpen() || isCellularLink()) { tb.p2pIsLan = false; return; }
    try {
      const stats = await tb.pc.getStats();
      let activePair = null;
      stats.forEach(r => { if (r.type === 'candidate-pair' && (r.nominated || r.state === 'succeeded')) activePair = r; });
      if (!activePair) return;
      const remote = stats.get(activePair.remoteCandidateId);
      tb.p2pIsLan = Boolean((remote?.candidateType === 'host' || remote?.candidateType === 'prflx') && (activePair.currentRoundTripTime == null || activePair.currentRoundTripTime <= FAST_RTT_S));
    } catch {}
  }

  function currentHz() {
    const now = performance.now();
    tb.sentTimes = tb.sentTimes.filter(t => now - t < 1000);
    return tb.sentTimes.length;
  }

  const BOOST_COOLDOWN_MS = 2400;

  function stopBoostTicker() {
    if (tb.boostTick) { clearInterval(tb.boostTick); tb.boostTick = null; }
  }

  function startBoostTicker() {
    stopBoostTicker();
    tb.boostTick = setInterval(() => {
      updatePadVisual();
      if (Date.now() >= tb.boostCooldownUntil) stopBoostTicker();
    }, 80);
  }

  function updatePadVisual() {
    const pad = document.getElementById('tbPad');
    const dot = document.getElementById('tbPadDot');
    if (dot) {
      const travel = pad && pad.clientWidth
        ? Math.max(24, pad.clientWidth / 2 - (dot.offsetWidth / 2 || 19) - 2)
        : 64;
      dot.style.transform = `translate(${(tb.x * travel).toFixed(1)}px, ${(tb.y * travel).toFixed(1)}px)`;
    }
    const linkPill = document.getElementById('tbLinkPill');
    if (linkPill) {
      const mode = isP2pOpen() ? 'P2P' : 'WS';
      linkPill.textContent = `${mode} · ${currentHz()} Hz`;
    }
    const boostBtn = document.getElementById('tbBoostBtn');
    if (boostBtn) {
      const now = Date.now();
      const remaining = Math.max(0, tb.boostCooldownUntil - now);
      const cooling = remaining > 0;
      const pct = cooling ? Math.max(0, Math.min(100, ((BOOST_COOLDOWN_MS - remaining) / BOOST_COOLDOWN_MS) * 100)) : 100;
      boostBtn.disabled = tb.phase !== 'playing' || cooling || tb.out;
      boostBtn.classList.toggle('tb-cooling', cooling || tb.out);
      boostBtn.style.setProperty('--cooldown-pct', `${tb.out ? 0 : pct.toFixed(1)}%`);
      boostBtn.textContent = tb.out ? tr('Out this round') : cooling
        ? '⏳ ' + tr('Recharging ({s}s)', { s: (remaining / 1000).toFixed(1) })
        : tr('DASH BOOST');
    }
  }

  function sendTilt(force) {
    if (!tb.active || tb.phase !== 'playing' || ready.isOpen()) return;
    const now = performance.now();
    const p2p = isP2pOpen();
    if (p2p && now - tb.linkCheckAt >= 2000) {
      tb.linkCheckAt = now;
      refreshLinkQuality();
    }
    const minInterval = isCellularLink() ? CELLULAR_INTERVAL_MS : (p2p && tb.p2pIsLan ? P2P_LAN_INTERVAL_MS : WS_INTERVAL_MS);
    const wait = minInterval - (now - tb.lastSendAt);
    if (!force && wait > 0) {
      // Too soon: send the newest tilt as soon as it is allowed, or a move that ends here is lost.
      if (!tb.trailing) tb.trailing = setTimeout(() => { tb.trailing = null; tb.lastSendAt = 0; sendTilt(false); }, wait);
      return;
    }
    clearTimeout(tb.trailing);
    tb.trailing = null;

    tb.lastSendAt = now;
    tb.sentTimes.push(now);
    const tilt = { x: tb.x, y: tb.y, boost: Date.now() < tb.boostUntil ? 1 : 0, ts: Date.now() };

    if (p2p) {
      try {
        tb.dc.send(JSON.stringify(tilt));
      } catch {}
    }

    // Straight to the TV, which owns the physics: a game action would make the server send the
    // whole state to every phone for every tilt.
    if (!p2p || force || now - tb.lastWsAt >= 400) {
      tb.lastWsAt = now;
      send({ type: 'RTC_SIGNAL', signal: { tbTilt: tilt } });
    }
    updatePadVisual();
  }

  function onOrient(e) {
    if (tb.dragging || ready.isOpen()) return;
    if (e.beta === null && e.gamma === null) return;
    tb.rawBeta = e.beta ?? 0;
    tb.rawGamma = e.gamma ?? 0;
    if (!tb.calibrated) {
      tb.zeroBeta = tb.rawBeta;
      tb.zeroGamma = tb.rawGamma;
      tb.calibrated = true;
    }
    tb.x = clamp((tb.rawGamma - tb.zeroGamma) / MAX_TILT_DEG, -1, 1);
    tb.y = clamp((tb.rawBeta - tb.zeroBeta) / MAX_TILT_DEG, -1, 1);
    sendTilt(false);
  }

  function attachPadListeners() {
    const pad = document.getElementById('tbPad');
    if (!pad || pad._tbBound) return;
    pad._tbBound = true;
    const updateFromPointer = e => {
      const r = pad.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const maxR = r.width / 2 - 14;
      const dx = (e.clientX - cx) / maxR;
      const dy = (e.clientY - cy) / maxR;
      const mag = Math.hypot(dx, dy);
      tb.x = mag > 1 ? dx / mag : dx;
      tb.y = mag > 1 ? dy / mag : dy;
      sendTilt(false);
    };
    pad.addEventListener('pointerdown', e => {
      tb.dragging = true;
      pad.setPointerCapture?.(e.pointerId);
      updateFromPointer(e);
    });
    pad.addEventListener('pointermove', e => { if (tb.dragging) updateFromPointer(e); });
    const release = () => {
      if (!tb.dragging) return;
      tb.dragging = false;
      tb.x = 0;
      tb.y = 0;
      sendTilt(true);
    };
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);
  }

  function attachGyro() {
    if (tb.listening) return;
    tb.listening = true;
    tb.calibrated = false;
    window.addEventListener('deviceorientation', onOrient);
    if (!tb.timer) tb.timer = setInterval(() => sendTilt(true), 250);
  }

  function stopRtc() {
    clearTimeout(tb.reopenTimer);
    tb.reopenTimer = null;
    if (tb.dc) { try { tb.dc.close(); } catch {} tb.dc = null; }
    if (tb.pc) { try { tb.pc.close(); } catch {} tb.pc = null; }
  }

  /** The line died (the TV reloaded, Wi-Fi dropped): start over, WebSocket carries the tilt meanwhile. */
  function reopenRtc(pc) {
    if (tb.pc !== pc || tb.reopenTimer) return;
    updatePadVisual();
    tb.reopenTimer = setTimeout(() => {
      if (tb.pc !== pc) return;
      stopRtc();
      if (tb.active) startRtc();
    }, REOPEN_DELAY_MS);
  }

  async function startRtc() {
    if (tb.pc || typeof RTCPeerConnection === 'undefined') return;
    try {
      const pc = new RTCPeerConnection(RTC_CFG);
      tb.pc = pc;
      const dc = pc.createDataChannel('tilt', { ordered: false, maxRetransmits: 0 });
      tb.dc = dc;
      dc.onopen = () => { refreshLinkQuality(); updatePadVisual(); sendTilt(true); };
      dc.onclose = () => reopenRtc(pc);
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') reopenRtc(pc); };
      pc.onicecandidate = e => { if (e.candidate) send({ type: 'RTC_SIGNAL', signal: { candidate: e.candidate } }); };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({ type: 'RTC_SIGNAL', signal: { sdp: pc.localDescription } });
    } catch { stopRtc(); }
  }

  async function handleRtcSignal(msg) {
    if (!msg.signal || ready.signal(msg.signal)) return;
    if (msg.signal.tbRoundEnd) {
      send({ type: 'GAME_ACTION', action: { type: 'finishRound', ...msg.signal.tbRoundEnd } });
      return;
    }
    if (msg.signal.tbOut) {
      if (tb.phase !== 'playing' || msg.signal.tbOut.round !== tb.round) return;
      tb.out = true;
      if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
      showWords();
      updatePadVisual();
      return;
    }
    if (msg.signal.tbNextRound) {
      send({ type: 'GAME_ACTION', action: { type: 'nextRound' } });
      return;
    }
    if (!tb.pc) return;
    try {
      if (msg.signal.sdp) await tb.pc.setRemoteDescription(new RTCSessionDescription(msg.signal.sdp));
      else if (msg.signal.candidate) await tb.pc.addIceCandidate(new RTCIceCandidate(msg.signal.candidate));
    } catch {}
  }

  const motion = SH.motionAccess({
    onReady: attachGyro,
    onState(s) {
      ready.motion(s);
      tb.hint = { on: tr('Tilt your phone or drag the pad to steer'), touch: tr('Touch the screen once to steer by tilting'), denied: tr('Motion is blocked: drag the pad to steer') }[s];
      showWords();
    },
  });

  const ready = SH.getReady({
    onReady(r) {
      tb.x = 0;
      tb.y = 0;
      if (r.orient) {                              // the reading position: the ball stands still
        tb.zeroBeta = r.orient.beta;
        tb.zeroGamma = r.orient.gamma;
        tb.calibrated = true;
      }
      sendTilt(true);
    },
  });

  window.tbZero = function tbZero() {
    tb.x = 0;
    tb.y = 0;
    sendTilt(true);                                // the ball gets no push while its player centres
    ready.again();
  };

  window.tbBoost = function tbBoost() {
    const now = Date.now();
    if (tb.phase !== 'playing' || tb.out || now < tb.boostCooldownUntil) return;
    tb.boostUntil = now + 350;
    tb.boostCooldownUntil = now + BOOST_COOLDOWN_MS;
    if (navigator.vibrate) navigator.vibrate(25);
    sendTilt(true);
    startBoostTicker();
  };

  window.tbNextRound = function tbNextRound() {
    send({ type: 'GAME_ACTION', action: { type: 'nextRound' } });
  };

  /** What is going on, in big words, and under the pad what to do about it. */
  function showWords() {
    const msg = tb.msg;
    if (!msg) return;
    const last = msg.round >= msg.maxRounds;
    let title = tr('Tilt to knock rivals off!'), hint = tb.hint;
    if (msg.phase === 'finished') { title = tr('Game Over!'); hint = ''; }
    else if (msg.phase === 'round_over') {
      title = msg.lastRoundWinner === state.playerId ? '🏆 ' + tr('You won the round!') : msg.lastRoundWinner ? tr('{name} won!', { name: tcName(msg.lastRoundWinner, msg) }) : tr('Draw!##tie');
      hint = tr('The next round starts in a moment');
    } else if (tb.out) { title = tr('You fell off!'); hint = last ? tr('Look at the TV') : tr('You are back in the next round'); }
    for (const [id, words] of [['tbTitle', title], ['tbPadHint', hint]]) {
      const e = document.getElementById(id);
      if (e && e.textContent !== words) e.textContent = words;
    }
    const playing = msg.phase === 'playing' && !tb.out, section = document.getElementById('tiltBallSection');
    section?.classList.toggle('tc-my-turn-glow', playing);
    section?.classList.toggle('tb-is-out', msg.phase === 'playing' && tb.out);
    tcSetStatus('tb', tr('Round {n}', { n: `${msg.round}/${msg.maxRounds}` }), playing);
  }

  function renderTiltBallState(msg) {
    if (msg.phase !== 'playing' || msg.round !== tb.round) tb.out = false;
    tb.round = msg.round;
    tb.msg = msg;
    tb.active = msg.phase !== 'finished';
    tb.phase = msg.phase;
    attachPadListeners();
    if (tb.active && !tb.pc) startRtc();

    if (tb.active) { ready.start(); motion.start(); } else ready.stop();

    document.getElementById('tbScorePill').textContent = tcNum(msg.scores?.[state.playerId] || 0) + ' ' + tr('pts');
    const nextBtn = document.getElementById('tbNextBtn');
    const boostBtn = document.getElementById('tbBoostBtn');
    if (nextBtn) nextBtn.hidden = msg.phase !== 'round_over';
    if (boostBtn) boostBtn.hidden = msg.phase !== 'playing';

    showWords();
    updatePadVisual();
  }

  SH.registerGame('tilt-ball', {
    section: 'tiltBallSection',
    render: renderTiltBallState,
    onRtcSignal: handleRtcSignal,
    redraw() { showWords(); updatePadVisual(); },
    reset() {
      tb.active = tb.out = false;
      tb.round = 0;
      tb.msg = null;
      tb.listening = false;
      tb.calibrated = false;
      tb.dragging = false;
      tb.x = 0;
      tb.y = 0;
      tb.boostUntil = 0;
      tb.boostCooldownUntil = 0;
      stopBoostTicker();
      motion.stop();
      ready.stop();
      window.removeEventListener('deviceorientation', onOrient);
      if (tb.timer) { clearInterval(tb.timer); tb.timer = null; }
      clearTimeout(tb.trailing);
      tb.trailing = null;
      stopRtc();
      document.getElementById('tiltBallSection')?.classList.remove('tc-my-turn-glow', 'tb-is-out');
    },
  });
})();
