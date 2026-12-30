// Radar Lab on the phone: one radio link to the TV. It echoes the TV's pings at once
// over an unordered, no-retransmit DataChannel (the TV measures the round trip), and
// sends its own motion (IMU) at 10 Hz as ground truth: a phone that moves measures
// its holder, not the room. Any player can label segments; there is no host role.

(function () {
  const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  const IMU_MS = 100;
  const SEG_LABELS = {
    empty: 'Empty room', still: 'Sitting still', walk: 'Walking through',
    dance: 'Dancing', stream: 'Empty + streaming', none: 'None',
  };

  const rl = {
    active: false,
    pc: null,
    dc: null,
    xdc: null,
    pings: 0,
    imuOn: false,
    timer: null,
    accSq: 0,
    accN: 0,
    grav: null,
    flat: false,
    lastRms: 0,
    wake: null,
    exportBuf: null,
    segment: 'none',
  };

  function isOpen(dc) { return !!(dc && dc.readyState === 'open'); }

  function $(id) { return document.getElementById(id); }

  function paint() {
    const link = $('rlLinkPill');
    if (link) link.textContent = isOpen(rl.dc) ? `P2P · ${rl.pings} pings` : (rl.pc ? 'connecting…' : 'no P2P');
    const flat = $('rlFlatPill');
    if (flat) {
      flat.textContent = !rl.imuOn ? 'IMU off' : rl.flat ? 'flat ✓' : 'not flat';
    }
    const local = $('rlLocal');
    if (local) {
      local.textContent = rl.imuOn
        ? `motion ${rl.lastRms.toFixed(2)} m/s² · ${rl.flat ? 'lying flat' : 'held / tilted'} · screen ${rl.wake ? 'kept on' : 'may sleep'}`
        : `screen ${rl.wake ? 'kept on' : 'may sleep'}`;
    }
    const hint = $('rlHint');
    if (hint) {
      hint.textContent = !isOpen(rl.dc)
        ? 'Connecting straight to the TV… (needs the same WiFi)'
        : rl.flat ? 'Good. Leave this phone lying here.' : 'Lay this phone flat on a table and leave it.';
    }
    const now = $('rlSegNow');
    if (now) now.textContent = 'Segment: ' + (SEG_LABELS[rl.segment] || rl.segment);
    document.querySelectorAll('#rlSegs .rl-seg').forEach(btn => {
      btn.classList.toggle('rl-seg-on', btn.dataset.seg === rl.segment);
    });
  }

  // --- motion ground truth -------------------------------------------------
  function onMotion(e) {
    const g = e.accelerationIncludingGravity;
    let lin = e.acceleration;
    if (g && g.x != null) {
      // Low-pass gravity for the flat check (and for linear accel when the phone has none)
      const k = 0.1;
      rl.grav = rl.grav
        ? { x: rl.grav.x + k * (g.x - rl.grav.x), y: rl.grav.y + k * (g.y - rl.grav.y), z: rl.grav.z + k * (g.z - rl.grav.z) }
        : { x: g.x, y: g.y, z: g.z };
      if (!lin || lin.x == null) lin = { x: g.x - rl.grav.x, y: g.y - rl.grav.y, z: g.z - rl.grav.z };
    }
    if (!lin || lin.x == null) return;
    rl.imuOn = true;
    rl.accSq += (lin.x || 0) ** 2 + (lin.y || 0) ** 2 + (lin.z || 0) ** 2;
    rl.accN += 1;
  }

  function imuTick() {
    if (rl.accN) {
      rl.lastRms = Math.sqrt(rl.accSq / rl.accN);
      rl.accSq = 0;
      rl.accN = 0;
    }
    const g = rl.grav;
    rl.flat = !!g && Math.abs(g.z) > 9 && Math.hypot(g.x, g.y) < 1.5;
    if (isOpen(rl.dc) && rl.imuOn) {
      try { rl.dc.send(JSON.stringify({ i: Math.round(rl.lastRms * 1000) / 1000, f: rl.flat ? 1 : 0 })); } catch {}
    }
    paint();
  }

  function startImu() {
    window.addEventListener('devicemotion', onMotion);
    if (!rl.timer) rl.timer = setInterval(imuTick, IMU_MS);
  }

  function stopImu() {
    window.removeEventListener('devicemotion', onMotion);
    clearInterval(rl.timer);
    rl.timer = null;
  }

  const motion = SH.motionAccess({
    onReady() { startImu(); keepAwake(); },
    onState(state) {
      if (state === 'touch') showToast?.('Touch the screen once to turn on the motion sensor');
      else if (state === 'denied') showToast?.('Motion sensor not allowed: pings still work');
    },
  });

  // --- keep the screen on: a sleeping phone drops off the WiFi --------------
  async function keepAwake() {
    if (!rl.active || rl.wake || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    try {
      rl.wake = await navigator.wakeLock.request('screen');
      rl.wake.addEventListener('release', () => { rl.wake = null; paint(); });
    } catch { rl.wake = null; }
    paint();
  }

  function onVisible() { if (document.visibilityState === 'visible') keepAwake(); }

  // --- the radio link to the TV --------------------------------------------
  // The link went away: a half-received CSV can never finish, so free the button
  function abortExport() {
    const btn = $('rlExportBtn');
    if (btn) btn.textContent = 'Download CSV';
    if (!rl.exportBuf) return;
    rl.exportBuf = null;
    showToast?.('Export interrupted: try again when the TV link is back');
  }

  function stopRtc() {
    for (const ch of [rl.dc, rl.xdc]) { try { ch?.close(); } catch {} }
    try { rl.pc?.close(); } catch {}
    rl.pc = null;
    rl.dc = null;
    rl.xdc = null;
    abortExport();
  }

  async function startRtc() {
    if (rl.pc || typeof RTCPeerConnection === 'undefined') return;
    try {
      const pc = new RTCPeerConnection(RTC_CFG);
      rl.pc = pc;
      const dc = pc.createDataChannel('radar', { ordered: false, maxRetransmits: 0 });
      rl.dc = dc;
      dc.onmessage = ev => {
        // Ping from the TV: send it straight back, before anything else
        if (typeof ev.data === 'string' && ev.data.charCodeAt(2) === 112 /* {"p */) {
          try { dc.send(ev.data); } catch {}
          rl.pings += 1;
          if (rl.pings % 30 === 0) paint();
        }
      };
      dc.onopen = paint;
      dc.onclose = paint;

      // Reliable channel for the CSV export only
      const xdc = pc.createDataChannel('export', { ordered: true });
      rl.xdc = xdc;
      xdc.onmessage = ev => onExportChunk(ev.data);
      xdc.onclose = () => { if (rl.xdc === xdc) abortExport(); };

      pc.onicecandidate = e => {
        if (e.candidate) send({ type: 'RTC_SIGNAL', signal: { candidate: e.candidate } });
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') { stopRtc(); setTimeout(() => rl.active && startRtc(), 2000); }
        paint();
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({ type: 'RTC_SIGNAL', signal: { sdp: pc.localDescription } });
    } catch {
      stopRtc();
    }
    paint();
  }

  async function handleRtcSignal(msg) {
    if (!rl.pc || !msg.signal) return;
    try {
      if (msg.signal.sdp) await rl.pc.setRemoteDescription(new RTCSessionDescription(msg.signal.sdp));
      else if (msg.signal.candidate) await rl.pc.addIceCandidate(new RTCIceCandidate(msg.signal.candidate));
    } catch { /* late or stale ICE */ }
  }

  // --- CSV export straight from the TV (nothing is stored on the server) ----
  window.rlExport = function rlExport() {
    if (!isOpen(rl.xdc)) { showToast?.('No direct link to the TV yet'); return; }
    if (rl.exportBuf) return; // still receiving: a second tap must not drop the first rows
    rl.exportBuf = [];
    const btn = $('rlExportBtn');
    if (btn) btn.textContent = 'Receiving…';
    rl.xdc.send('export');
  };

  function onExportChunk(data) {
    if (!rl.exportBuf) return;
    if (data === '\u0004') {
      const blob = new Blob(rl.exportBuf, { type: 'text/csv' });
      rl.exportBuf = null;
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      a.href = URL.createObjectURL(blob);
      a.download = `radar-lab-${stamp}.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      const btn = $('rlExportBtn');
      if (btn) btn.textContent = 'Download CSV';
      return;
    }
    rl.exportBuf.push(data);
  }

  window.rlCalibrate = function rlCalibrate() {
    send({ type: 'GAME_ACTION', action: { type: 'calibrate' } });
    showToast?.('Calibrating in 10 s: leave the room or sit still');
  };

  window.rlFinish = function rlFinish() {
    send({ type: 'GAME_ACTION', action: { type: 'finish' } });
  };

  function buildSegButtons(segments) {
    const box = $('rlSegs');
    if (!box || box.childElementCount) return;
    box.innerHTML = segments.filter(s => s !== 'none').map(s =>
      `<button type="button" class="tc-btn rl-seg" data-seg="${escapeHtml(s)}">${escapeHtml(SEG_LABELS[s] || s)}</button>`
    ).join('');
    box.onclick = e => {
      const btn = e.target.closest('.rl-seg');
      if (btn) send({ type: 'GAME_ACTION', action: { type: 'mark', label: btn.dataset.seg } });
    };
  }

  function render(msg) {
    rl.active = msg.phase === 'live';
    rl.segment = msg.segment?.label || 'none';
    buildSegButtons(msg.segments || Object.keys(SEG_LABELS));
    if (rl.active) {
      startRtc();
      motion.start();
      keepAwake();
      document.addEventListener('visibilitychange', onVisible);
    }
    paint();
  }

  SH.registerGame('radar-lab', {
    section: 'radarLabSection',
    render,
    onRtcSignal: handleRtcSignal,
    redraw: paint,
    reset() {
      rl.active = false;
      rl.imuOn = false;
      rl.pings = 0;
      rl.exportBuf = null;
      motion.stop();
      stopImu();
      stopRtc();
      document.removeEventListener('visibilitychange', onVisible);
      try { rl.wake?.release(); } catch {}
      rl.wake = null;
      const segs = $('rlSegs');
      if (segs) segs.innerHTML = '';
    },
  });
})();
