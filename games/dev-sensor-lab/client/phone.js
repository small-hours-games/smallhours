// Sensor Lab on the phone: captures gyro, accel, touch, screen, battery & network
// and streams 60 Hz over WebRTC P2P DataChannel (with 15 Hz WebSocket fallback).

(function () {
  const WS_INTERVAL_MS = 66;       // ~15 Hz over WebSocket / P2P WAN (safely under 30 msg/s limit)
  const CELLULAR_INTERVAL_MS = 100; // ~10 Hz on 4G/5G/cellular or high-RTT links
  const P2P_LAN_INTERVAL_MS = 16;  // ~60 Hz direct LAN P2P UDP over RTCDataChannel
  const WS_KEEPALIVE_MS = 500;     // 2 Hz WS state sync while P2P is active
  const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

  const sl = {
    active: false,
    permission: 'idle', // idle | granted | denied | unsupported | manual
    listening: false,
    rawOrient: null,
    zero: { alpha: 0, beta: 0, gamma: 0 },
    accel: null,
    accelG: null,
    rotRate: null,
    touches: 0,
    batteryLevel: null,
    batteryCharging: null,
    seq: 0,
    sentTimes: [],
    lastSendAt: 0,
    lastWsAt: 0,
    timer: null,
    simActive: false,
    pc: null,
    dc: null,
    p2pState: 'off', // off | connecting | open | closed
    p2pIsLan: false,
    linkCheckAt: 0,
    test: null,          // the running control test: it has the connection to itself
  };

  function round1(n) { return Math.round(n * 10) / 10; }

  function normAngle(deg) {
    let a = deg % 360;
    if (a > 180) a -= 360;
    if (a < -180) a += 360;
    return a;
  }

  function currentOrient() {
    if (!sl.rawOrient) return null;
    return {
      alpha: round1(((sl.rawOrient.alpha - sl.zero.alpha) % 360 + 360) % 360),
      beta: round1(Math.max(-180, Math.min(180, normAngle(sl.rawOrient.beta - sl.zero.beta)))),
      gamma: round1(Math.max(-180, Math.min(180, normAngle(sl.rawOrient.gamma - sl.zero.gamma)))),
      absolute: !!sl.rawOrient.absolute,
    };
  }

  function currentDevice() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return {
      screenOrient: screen.orientation?.type || null,
      screenAngle: screen.orientation?.angle ?? null,
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      maxTouch: navigator.maxTouchPoints || 0,
      touches: sl.touches,
      batteryLevel: sl.batteryLevel,
      batteryCharging: sl.batteryCharging,
      netType: conn?.effectiveType || null,
      netRtt: conn?.rtt ?? null,
      hasGyro: !!sl.rawOrient && !sl.simActive,
      hasAccel: !!(sl.accel || sl.accelG),
    };
  }

  function currentHz() {
    const now = performance.now();
    sl.sentTimes = sl.sentTimes.filter(t => now - t < 1000);
    return sl.sentTimes.length;
  }

  function isP2pOpen() {
    return !!(sl.dc && sl.dc.readyState === 'open');
  }

  function updateLocalPreview() {
    const orient = currentOrient();
    const phoneEl = document.getElementById('slPhoneLocal');
    const horizonEl = document.getElementById('slLocalHorizon');
    const readoutEl = document.getElementById('slLocalReadout');
    const hzPill = document.getElementById('slHzPill');
    const permPill = document.getElementById('slPermPill');
    const capsEl = document.getElementById('slLocalCaps');

    if (hzPill) {
      const mode = isP2pOpen() ? 'P2P' : 'WS';
      hzPill.textContent = `${mode} · ${currentHz()} Hz`;
    }
    if (permPill) permPill.textContent = isP2pOpen() ? `${sl.permission} · P2P` : sl.permission;

    if (phoneEl && orient) {
      phoneEl.style.transform = `rotateX(${orient.beta}deg) rotateY(${orient.gamma}deg) rotateZ(${-orient.alpha}deg)`;
    }
    if (horizonEl && orient) {
      horizonEl.style.transform = `translate(${Math.max(-24, Math.min(24, orient.gamma * 0.4))}px, ${Math.max(-24, Math.min(24, orient.beta * 0.4))}px)`;
    }
    if (readoutEl) {
      if (orient) {
        readoutEl.textContent = `α ${orient.alpha}° · β ${orient.beta}° · γ ${orient.gamma}°`;
      } else {
        readoutEl.textContent = sl.permission === 'denied'
          ? 'Sensor permission denied'
          : 'Move your phone or use the sliders below';
      }
    }
    if (capsEl) {
      const dev = currentDevice();
      const items = [
        ['P2P', isP2pOpen()],
        ['Gyro', dev.hasGyro],
        ['Accel', dev.hasAccel],
        ['Touch ' + dev.maxTouch, dev.maxTouch > 0],
        ['Bat ' + (dev.batteryLevel != null ? dev.batteryLevel + '%' : '—'), dev.batteryLevel != null],
        ['Net ' + (dev.netType || '—'), !!dev.netType],
      ];
      capsEl.innerHTML = items.map(([label, ok]) =>
        '<span class="sl-cap ' + (ok ? 'sl-cap-ok' : 'sl-cap-no') + '">' + (ok ? '✓ ' : '· ') + escapeHtml(label) + '</span>'
      ).join('');
    }
  }

  function buildPayload() {
    return {
      orient: currentOrient(),
      accel: sl.accel,
      accelG: sl.accelG,
      rotRate: sl.rotRate,
      device: currentDevice(),
      hz: currentHz(),
      seq: sl.seq,
      clientTs: Date.now(),
      permission: sl.permission,
    };
  }

  function isCellularLink() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return false;
    if (conn.type === 'cellular') return true;
    return conn.effectiveType === '2g' || conn.effectiveType === '3g' || conn.effectiveType === 'slow-2g';
  }

  async function refreshLinkQuality() {
    if (!sl.pc || !isP2pOpen()) {
      sl.p2pIsLan = false;
      return;
    }
    if (isCellularLink()) {
      sl.p2pIsLan = false;
      return;
    }
    try {
      const stats = await sl.pc.getStats();
      let activePair = null;
      stats.forEach(report => {
        if (report.type === 'candidate-pair' && (report.nominated || report.state === 'succeeded')) {
          activePair = report;
        }
      });
      if (!activePair) return;
      const remote = stats.get(activePair.remoteCandidateId);
      const rtt = activePair.currentRoundTripTime;
      const isHost = remote?.candidateType === 'host';
      sl.p2pIsLan = Boolean(isHost && (rtt == null || rtt <= 0.025));
    } catch { /* keep conservative rate */ }
  }

  function targetIntervalMs() {
    const p2p = isP2pOpen();
    if (isCellularLink()) return CELLULAR_INTERVAL_MS;
    if (p2p && sl.p2pIsLan) return P2P_LAN_INTERVAL_MS;
    return WS_INTERVAL_MS;
  }

  function sendSnapshot(force) {
    if (!sl.active || sl.test) return;
    const now = performance.now();
    let p2p = isP2pOpen();
    if (p2p && now - sl.linkCheckAt >= 2000) {
      sl.linkCheckAt = now;
      refreshLinkQuality();
    }
    const minInterval = targetIntervalMs();
    if (!force && now - sl.lastSendAt < minInterval) return;

    sl.lastSendAt = now;
    sl.seq += 1;
    sl.sentTimes.push(now);
    const payload = buildPayload();

    if (p2p) {
      try {
        sl.dc.send(JSON.stringify({ ...payload, transport: 'p2p' }));
      } catch {
        p2p = false;          // send this snapshot over WS below
        sl.p2pIsLan = false;  // hold the WS rate until the next link check
      }
    }

    if (!p2p || force || now - sl.lastWsAt >= WS_KEEPALIVE_MS) {
      sl.lastWsAt = now;
      send({
        type: 'GAME_ACTION',
        action: { type: 'sensorUpdate', ...payload },
      });
    }
    updateLocalPreview();
  }

  function stopRtc() {
    sl.p2pState = 'off';
    if (sl.dc) {
      try { sl.dc.close(); } catch {}
      sl.dc = null;
    }
    if (sl.pc) {
      try { sl.pc.close(); } catch {}
      sl.pc = null;
    }
  }

  async function startRtc() {
    if (sl.pc || typeof RTCPeerConnection === 'undefined') return;
    sl.p2pState = 'connecting';
    try {
      const pc = new RTCPeerConnection(RTC_CFG);
      sl.pc = pc;
      const dc = pc.createDataChannel('sensor', { ordered: false, maxRetransmits: 0 });
      sl.dc = dc;

      dc.onopen = () => {
        sl.p2pState = 'open';
        refreshLinkQuality();
        updateLocalPreview();
        sendSnapshot(true);
      };
      dc.onclose = () => {
        sl.p2pState = 'closed';
        updateLocalPreview();
      };

      pc.onicecandidate = e => {
        if (e.candidate) {
          send({ type: 'RTC_SIGNAL', signal: { candidate: e.candidate } });
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({ type: 'RTC_SIGNAL', signal: { sdp: pc.localDescription } });
    } catch {
      stopRtc();
    }
  }

  async function handleRtcSignal(msg) {
    if (msg.signal?.feedback) { sl.test?.onSignal?.(msg.signal.feedback); return; }
    if (!sl.pc || !msg.signal) return;
    try {
      if (msg.signal.sdp) {
        await sl.pc.setRemoteDescription(new RTCSessionDescription(msg.signal.sdp));
      } else if (msg.signal.candidate) {
        await sl.pc.addIceCandidate(new RTCIceCandidate(msg.signal.candidate));
      }
    } catch { /* ignore late/stale ICE candidates */ }
  }

  function onOrient(e) {
    if (e.alpha === null && e.beta === null && e.gamma === null) return;
    sl.simActive = false;
    sl.permission = 'granted';
    sl.rawOrient = {
      alpha: e.alpha ?? 0,
      beta: e.beta ?? 0,
      gamma: e.gamma ?? 0,
      absolute: !!e.absolute,
    };
    sl.test?.onOrient?.(e);
    if (sl.test && sl.test.onAim) sl.test.onAim(sl.rawOrient);
    sendSnapshot(false);
  }

  function onMotion(e) {
    sl.test?.onMotion?.(e);
    if (e.acceleration) {
      sl.accel = { x: e.acceleration.x ?? 0, y: e.acceleration.y ?? 0, z: e.acceleration.z ?? 0 };
    }
    if (e.accelerationIncludingGravity) {
      sl.accelG = { x: e.accelerationIncludingGravity.x ?? 0, y: e.accelerationIncludingGravity.y ?? 0, z: e.accelerationIncludingGravity.z ?? 0 };
    }
    if (e.rotationRate) {
      sl.rotRate = { alpha: e.rotationRate.alpha ?? 0, beta: e.rotationRate.beta ?? 0, gamma: e.rotationRate.gamma ?? 0 };
    }
    if (sl.test && sl.test.onMove && sl.accel) sl.test.onMove(sl.accel);
    sendSnapshot(false);
  }

  function onTouch(e) {
    sl.touches = e.touches ? e.touches.length : 0;
    sendSnapshot(false);
  }

  function attachListeners() {
    if (sl.listening) return;
    sl.listening = true;
    window.addEventListener('deviceorientation', onOrient);
    window.addEventListener('devicemotion', onMotion);
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchend', onTouch, { passive: true });
    window.addEventListener('touchcancel', onTouch, { passive: true });

    if (navigator.getBattery) {
      navigator.getBattery().then(bat => {
        const readBat = () => {
          sl.batteryLevel = Math.round((bat.level || 0) * 100);
          sl.batteryCharging = !!bat.charging;
        };
        readBat();
        bat.addEventListener?.('levelchange', readBat);
        bat.addEventListener?.('chargingchange', readBat);
      }).catch(() => {});
    }
    if (!sl.timer) {
      sl.timer = setInterval(() => sendSnapshot(true), WS_KEEPALIVE_MS);
    }
  }

  function detachListeners() {
    sl.listening = false;
    window.removeEventListener('deviceorientation', onOrient);
    window.removeEventListener('devicemotion', onMotion);
    window.removeEventListener('touchstart', onTouch);
    window.removeEventListener('touchend', onTouch);
    window.removeEventListener('touchcancel', onTouch);
    if (sl.timer) {
      clearInterval(sl.timer);
      sl.timer = null;
    }
  }

  const motion = SH.motionAccess({
    onReady() {
      sl.permission = 'granted';
      attachListeners();
      sendSnapshot(true);
    },
    onState(state) {
      if (state !== 'on') sl.permission = state === 'touch' ? 'touch screen' : 'denied';
      updateLocalPreview();
    },
  });

  window.slZero = function slZero() {
    if (!sl.rawOrient) return;
    sl.zero = {
      alpha: sl.rawOrient.alpha || 0,
      beta: sl.rawOrient.beta || 0,
      gamma: sl.rawOrient.gamma || 0,
    };
    sendSnapshot(true);
  };

  window.slSimInput = function slSimInput() {
    const b = Number(document.getElementById('slSimBeta')?.value || 0);
    const g = Number(document.getElementById('slSimGamma')?.value || 0);
    const a = Number(document.getElementById('slSimAlpha')?.value || 0);
    document.getElementById('slSimBetaVal').textContent = b + '°';
    document.getElementById('slSimGammaVal').textContent = g + '°';
    document.getElementById('slSimAlphaVal').textContent = a + '°';
    sl.simActive = true;
    sl.permission = 'manual';
    sl.rawOrient = { alpha: a, beta: b, gamma: g, absolute: false };
    sendSnapshot(false);
  };

  window.slFinish = function slFinish() {
    send({ type: 'GAME_ACTION', action: { type: 'finish' } });
  };

  // ---- Control tests: each shows itself on the TV while it runs, and leaves one line of numbers ----
  const C = SH.controlTests, LIVE_MS = 50;      // 20 a second: under the server's limit of 30
  const el = id => document.getElementById(id);
  const results = {};
  let myId = null, mic = null;

  function act(type, more) { send({ type: 'GAME_ACTION', action: { type, ...more } }); }
  function say(text, go) {
    if (sl.test && C.OWN[sl.test.id]) live({ text }, true);
    el('slTestText').textContent = text;
    el('slTestGo').hidden = !go;
    if (go) el('slTestGo').textContent = go;
  }
  function big(text) { el('slTestBig').hidden = text == null; el('slTestBig').textContent = text ?? ''; }
  function live(facts, now) {
    const t = performance.now();
    if (!sl.test || (!now && t - sl.test.sentAt < LIVE_MS)) return;
    sl.test.sentAt = t;
    act('testLive', { test: sl.test.id, live: facts });
  }
  function later(fn, ms) { const test = sl.test; test.timers.push(setTimeout(() => { if (sl.test === test) fn(); }, ms)); }

  /** A finished test in its colour: may a game build on this sense on this phone? */
  function mark(id) {
    const v = C.verdict(id, results[id]);
    return v ? `<i class="sl-mark sl-${v}">${C.WORDS[v]}</i>` : '';
  }
  function drawTests() {
    const box = el('slTests');
    if (!box) return;
    el('slTestStop').hidden = !run;
    el('slTestNo').textContent = run ? 'Skip this one' : 'Stop this test';
    const known = C.quickTests().filter(id => results[id]).length;
    box.innerHTML = `<button type="button" class="sl-test-btn sl-all" onclick="slTestAll()"><span>📱</span><b>Test my phone</b><small>${known ? `${known} of ${C.quickTests().length} senses tested. Tap to test again` : `${C.quickTests().length} short tests, about 5 minutes`}</small></button>` + C.TESTS.map(t => `<button type="button" class="sl-test-btn${results[t.id] ? ' sl-done' : ''}" onclick="slTestStart('${t.id}')"><span>${t.icon}</span><b>${t.name}${mark(t.id)}</b><small>${results[t.id] ? escapeHtml(C.sum(t.id, results[t.id])) : 'Tap to test'}</small></button>`).join('');
    box.hidden = !!sl.test;
    el('slTest').hidden = !sl.test;
  }

  function endTest() {
    const test = sl.test;
    if (!test) return;
    test.timers.forEach(clearTimeout);
    test.over?.();
    if (mic) { mic.stream.getTracks().forEach(t => t.stop()); mic.ctx.close().catch(() => {}); mic = null; }
    sl.test = null;
    big(null);
    if (el('slReady')) el('slReady').hidden = true;
    if (el('slPad')) el('slPad').hidden = true;
    if (el('slArea')) { el('slArea').hidden = true; el('slArea').textContent = ''; }
    act('testLive', { test: null });
    drawTests();
  }
  function done(result) {
    if (!sl.test) return;
    results[sl.test.id] = result;
    act('testResult', { test: sl.test.id, result: { ...result, phone: phoneName() } });
    endTest();
    next();
  }
  /** "Test my phone": the short tests that are still to come, or null. */
  let run = null;
  function next() {
    if (!run) return;
    const id = run.shift();
    if (id) setTimeout(() => { if (run && !sl.test) start(id, true); }, 700);     // a breath between two tests
    else { run = null; drawTests(); }
  }
  /** Which kind of phone the numbers belong to, no more than that. */
  const phoneName = () => C.phoneName(navigator.userAgent, typeof isInstalledApp === 'function' && isInstalledApp());

  const RUN = {
    /** Which motion sensors this phone really has, and how a swing looks in them. */
    phone(test) {
      say('This takes 40 seconds: hold still, turn slowly, swing softly, swing hard. The recording of the movements is saved, without your name.', 'Start');
      live({ step: -1 }, true);
      test.onGo = () => {
        test.onGo = null;
        const ruler = SH.phoneRuler(), rows = [], steps = [], from = performance.now();
        const ctx = window.AudioContext || window.webkitAudioContext;
        try { mic = { ctx: new ctx(), stream: { getTracks: () => [] } }; mic.ctx.resume(); } catch { mic = null; }
        // The sensor's own time: a busy page hands readings over late and in bunches.
        const at = e => (e && e.timeStamp > from && e.timeStamp <= performance.now() ? e.timeStamp : performance.now()) - from, two = v => (v == null ? null : Math.round(v * 100) / 100);
        test.onOrient = e => { const t = at(e); ruler.orient(e, t / 1000); rows.push(['o', two(t), two(e.alpha), two(e.beta), two(e.gamma)]); };
        test.onMotion = e => {
          const t = at(e), a = e.acceleration || {}, g = e.accelerationIncludingGravity || {}, r = e.rotationRate || {};
          ruler.move(e, t / 1000);
          rows.push(['m', two(t), ...[a.x, a.y, a.z, g.x, g.y, g.z, r.alpha, r.beta, r.gamma].map(two)]);
        };
        // A tone and not a buzz: a buzz shakes the sensors.
        const beep = () => {
          if (!mic) return;
          const o = mic.ctx.createOscillator(), v = mic.ctx.createGain(), t = mic.ctx.currentTime;
          o.frequency.value = 880; v.gain.setValueAtTime(0.4, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
          o.connect(v).connect(mic.ctx.destination); o.start(t); o.stop(t + 0.2);
        };
        const next = i => {
          const step = C.CHECK[i];
          if (!step) { finish(); return; }
          steps.push({ id: step.id, from: two(at()) });
          beep();
          say(step.title + '. ' + step.how);
          for (let left = step.s; left > 0; left--) later(() => { big(String(left)); live({ step: i, left }, true); }, (step.s - left) * 1000);
          later(() => next(i + 1), step.s * 1000);
        };
        const finish = async () => {
          const cut = rows.length > 0 && C.cutShort(rows, at());
          test.onOrient = test.onMotion = null;
          beep();
          big(null);
          say('Saving …');
          const result = ruler.result() || { verdict: 'none', angles: 0, motions: 0, gyro: false };
          if (cut) result.verdict = 'stopped';
          let saved = false;
          if (rows.length) {
            try { saved = (await fetch('/api/phone-check/' + encodeURIComponent(state.code || ''), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ phone: phoneName(), steps, result, rows }) })).ok; } catch { /* offline: the result still shows */ }
          }
          if (sl.test === test) done({ ...result, saved });
        };
        next(0);
      };
    },

    delay(test) {
      say('Measuring how long a move takes to the server and back. Just wait.');
      const sent = {}, times = [];
      let n = 0;
      test.onState = msg => { const p = msg.pings?.[myId]; if (sent[p]) { times.push(performance.now() - sent[p]); delete sent[p]; big(Math.round(C.median(times)) + ' ms'); } };
      const next = () => {
        if (n < 30) { n += 1; sent[n] = performance.now(); act('ping', { n }); later(next, 120); return; }
        later(() => done(times.length ? { median: Math.round(C.median(times)), slow: Math.round(C.high(times)), lost: 30 - times.length } : { error: 'nothing came back' }), 700);
      };
      later(next, 100);
    },

    point(test) {
      // An iPhone asks for the motion sensor at this very tap: wait for the answer.
      if (!sl.rawOrient || sl.simActive) {
        say('If the phone asks, allow motion. Waiting for the sensor …');
        test.waited = (test.waited || 0) + 1;
        if (sl.permission === 'denied' || test.waited > 60) done({ error: sl.permission === 'denied' ? 'motion not allowed' : 'no motion sensor' });
        else later(() => RUN.point(test), 250);
        return;
      }
      let centre = null, step = -1, from = 0, at = { x: 0.5, y: 0.5 };
      const misses = [], times = [];
      say('Hold the phone like a remote control. Point its top edge at the middle of the TV, then tap.', 'This is the middle');
      const show = now => live({ step, x: at.x, y: at.y, hits: misses.length }, now);
      show(true);
      test.onAim = o => { if (!centre) return; at = C.spot(C.aim(o), centre); show(false); };
      test.onGo = () => {
        if (!centre) centre = C.aim(sl.rawOrient);
        else { misses.push(C.missBy(at, C.TARGETS[step])); times.push(performance.now() - from); }
        step += 1; from = performance.now();
        if (step >= C.TARGETS.length) {
          const blind = misses.pop();
          times.pop();
          done({ miss: Math.round(10 * misses.reduce((a, b) => a + b) / misses.length) / 10, blind: Math.round(10 * blind) / 10, seconds: Math.round(times.reduce((a, b) => a + b) / times.length / 100) / 10 });
          return;
        }
        say(step === C.TARGETS.length - 1 ? 'Now without the dot: point at the middle target and tap.' : 'Move the dot to the ring on the TV and tap.', 'Shoot');
        show(true);
      };
    },

    shake(test) {
      say('Shake the phone exactly 10 times, there and back is one. Then tap Done.', 'Done');
      const feed = C.shakeCounter();
      let count = 0, peak = 0;
      big('0');
      live({ count }, true);
      test.onMove = a => {
        peak = Math.max(peak, Math.hypot(a.x, a.y, a.z));
        const c = feed(a, performance.now());
        if (c !== count) { count = c; big(String(c)); live({ count }, true); }
      };
      test.onGo = () => done(peak ? { count, peak: Math.round(peak) } : { error: 'no motion sensor' });
    },

    draw(test) {
      say('Draw a cat. Watch it appear on the TV, then tap Done.', 'Done');
      const pad = el('slPad'), pen = pad.getContext('2d');
      pad.hidden = false;
      pen.clearRect(0, 0, pad.width, pad.height);
      Object.assign(pen, { lineWidth: 9, lineCap: 'round', lineJoin: 'round', strokeStyle: '#0f172a' });
      let wait = [], points = 0, strokes = 0, from = 0, drawn = 0, last = null;
      live({}, true);
      act('ink', { add: [], fresh: true });
      const flush = () => { if (wait.length) act('ink', { add: wait.splice(0, 200) }); later(flush, 66); };
      later(flush, 66);
      const spot = e => { const r = pad.getBoundingClientRect(); return [Math.round(1000 * (e.clientX - r.left) / r.width), Math.round(1000 * (e.clientY - r.top) / r.height)].map(v => Math.max(0, Math.min(1000, v))); };
      const add = p => {
        if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 8) return;
        wait.push(p[0], p[1]); points += 1;
        pen.beginPath(); pen.moveTo(...(last || p).map(v => v * 0.6)); pen.lineTo(p[0] * 0.6, p[1] * 0.6 + 0.01); pen.stroke();
        last = p;
      };
      pad.onpointerdown = e => { if (sl.test !== test) return; e.preventDefault(); pad.setPointerCapture(e.pointerId); if (strokes) wait.push(-1, -1); strokes += 1; last = null; from = performance.now(); add(spot(e)); };
      pad.onpointermove = e => { if (sl.test === test && last) add(spot(e)); };
      pad.onpointerup = pad.onpointercancel = () => { if (last) drawn += performance.now() - from; last = null; };
      test.onGo = () => { if (wait.length) act('ink', { add: wait.splice(0, 200) }); done({ points, strokes, rate: drawn ? Math.round(points / drawn * 1000) : 0 }); };
    },

    mic(test) {
      say('The phone will ask for the microphone. The sound stays on your phone: only how loud it is is sent.', 'Start');
      test.onGo = async () => {
        test.onGo = null;
        const from = performance.now();
        let stream, ctx;
        try {
          ctx = new (window.AudioContext || window.webkitAudioContext)();
          stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        } catch (err) {
          ctx?.close().catch(() => {});
          if (sl.test === test) done({ error: err?.name === 'NotAllowedError' ? 'not allowed' : 'no microphone' });
          return;
        }
        if (sl.test !== test) { stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}); return; }
        mic = { stream, ctx };
        await ctx.resume();
        const asked = Math.round((performance.now() - from) / 100) / 10;
        const ear = ctx.createAnalyser(), wave = new Float32Array(1024);
        ear.fftSize = 1024;
        mic.source = ctx.createMediaStreamSource(stream);      // kept: a browser may drop a source nobody holds
        mic.source.connect(ear);
        const quiet = [], loud = [];
        let into = quiet;
        const listen = () => {
          ear.getFloatTimeDomainData(wave);
          const db = Math.max(-90, 20 * Math.log10(Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length) || 1e-6));
          into.push(db);
          big(Math.round(db) + ' dB');
          live({ level: Math.max(0, Math.min(1, (db + 70) / 65)), loud: into === loud });
          later(listen, 60);
        };
        say('Be quiet for 3 seconds …');
        listen();
        later(() => { into = loud; say('Now shout!'); }, 3000);
        later(() => done({ quiet: Math.round(C.median(quiet)), loud: Math.round(C.high(loud)), asked }), 6000);
      };
    },

    buzz(test) {
      const supported = typeof navigator.vibrate === 'function';
      say('Tap, and feel if the phone vibrates.', 'Vibrate');
      live({}, true);
      test.onGo = () => {
        if (supported) navigator.vibrate([120, 80, 120, 80, 300]);
        say('Did you feel it? Tap here if you did, or stop the test if not.', 'Yes, I felt it');
        test.onGo = () => done({ supported, felt: true });
        test.onNo = () => done({ supported, felt: false });
      };
    },
  };

  /** What a test in a file of its own gets. After the test was stopped every wait throws, so its `run` ends there. */
  function labFor(test) {
    const running = () => { if (sl.test !== test) throw STOPPED; };
    let leave;
    const gone = new Promise((_ok, no) => { leave = no; });
    gone.catch(() => {});
    test.over = () => leave(STOPPED);
    const orStop = p => Promise.race([p, gone]);
    return {
      say, big, live, el,
      quick: !!test.quick,
      get stopped() { return sl.test !== test; },
      phone: phoneName(),
      /** The next press on the big button. */
      go: () => orStop(new Promise(ok => { test.onGo = () => { test.onGo = null; ok(); }; })),
      wait: ms => orStop(new Promise(ok => setTimeout(ok, ms))).then(running),
      onOrient(fn) { test.onOrient = fn; },
      onMotion(fn) { test.onMotion = fn; },
      onState(fn) { test.onState = fn; },
      /** What the TV half of a test sends back as an RTC_SIGNAL with `feedback`. */
      onSignal(fn) { test.onSignal = fn; },
      /**
       * A step never starts by itself: a card over the whole page says what to do and waits for "I'm ready"; then 3, 2, 1.
       * { n, of, picture, title, how, last, again, button, count, quiet }: `last` is how the step before went, `again`
       * adds "Do it again", count is the seconds to get in place, quiet leaves out the beeps. False: again, please.
       */
      async ready(c) {
        const card = el('slReady'), part = name => card.querySelector('.sl-ready-' + name), words = c.title + (c.how ? '. ' + c.how : '');
        part('n').textContent = c.of ? `${c.n} of ${c.of}` : '';
        part('last').textContent = c.last || '';
        part('picture').textContent = c.picture || '';
        part('title').textContent = c.title;
        part('how').textContent = c.how || '';
        part('go').textContent = c.button || 'I’m ready';
        part('again').hidden = !c.again;
        card.classList.remove('sl-counting');
        card.hidden = false;
        live({ text: words, title: c.title, how: c.how || '', waits: true }, true);
        try {
          const go = await orStop(new Promise(ok => { part('go').onclick = () => ok(true); part('again').onclick = () => ok(false); }));
          if (!go) return false;
          const ctx = c.quiet ? null : this.audio();                // here, in the touch: some phones allow sound only then
          card.classList.add('sl-counting');
          for (let s = c.count ?? 3; s > 0; s--) {
            part('picture').textContent = s;
            live({ text: words, title: c.title, how: c.how || '', waits: true, count: s }, true);
            if (ctx) tone(ctx, 520);
            await this.wait(1000);
          }
          if (ctx) tone(ctx, 1040);
          return true;
        } finally { card.hidden = true; }
      },
      /** An empty box to draw or touch in, new each time; null puts it away. */
      area(cls) {
        const old = el('slArea'), box = old.cloneNode(false);
        old.replaceWith(box);
        box.hidden = cls === null;
        box.className = 'sl-area ' + (cls || '');
        return box;
      },
      audio() { if (!mic) { mic = { ctx: new (window.AudioContext || window.webkitAudioContext)(), stream: { getTracks: () => [] } }; mic.ctx.resume(); } return mic.ctx; },
      /** The microphone as it is, without what a phone does to it for calls. Closed when the test ends. */
      async microphone() {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        if (sl.test !== test) { stream.getTracks().forEach(t => t.stop()); throw STOPPED; }
        this.audio();
        mic.stream = stream;
        return stream;
      },
      /** { result, facts, steps, rows }: numbers only, see src/transport/phone-check-routes.js. True when it is saved. */
      async save(more) {
        try { return (await fetch('/api/phone-check/' + encodeURIComponent(state.code || ''), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ test: test.id, phone: phoneName(), ...more }) })).ok; } catch { return false; }
      },
      done(result) { if (sl.test === test) done(result); },
    };
  }
  function tone(ctx, hz) {
    const o = ctx.createOscillator(), v = ctx.createGain(), t = ctx.currentTime;
    o.frequency.value = hz; v.gain.setValueAtTime(0.4, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + 0.2);
  }
  const STOPPED = new Error('the test was stopped');

  function start(id, quick) {
    if (sl.test || !sl.active) return;
    sl.test = { id, quick, timers: [], sentAt: 0 };
    drawTests();
    say('');
    if (RUN[id]) { RUN[id](sl.test); return; }
    const test = sl.test;
    live({}, true);
    C.OWN[id].run(labFor(test)).catch(err => {
      if (err === STOPPED || sl.test !== test) return;
      console.error(err);
      done({ error: 'it stopped: ' + String(err?.message || err).slice(0, 60) });
    });
  }
  window.slTestStart = function slTestStart(id) { if (!run) start(id, false); };
  window.slTestAll = function slTestAll() { if (run || sl.test || !sl.active) return; run = C.quickTests(); drawTests(); next(); };
  window.slTestStop = function slTestStop() { run = null; endTest(); drawTests(); };
  window.slTestGo = function slTestGo() { sl.test?.onGo?.(); };
  window.slTestNo = function slTestNo() { if (sl.test?.onNo) sl.test.onNo(); else { endTest(); next(); } };

  function renderSensorLabState(msg) {
    myId = state.playerId ?? myId;
    if (sl.active && msg.phase !== 'live') { run = null; endTest(); }
    if (!sl.active) { Object.assign(results, msg.results?.[myId]); drawTests(); }      // also after a reconnect
    sl.test?.onState?.(msg);
    sl.active = msg.phase === 'live';
    if (sl.active && !sl.pc) startRtc();
    if (sl.active) motion.start();
    updateLocalPreview();
  }

  SH.registerGame('sensor-lab', {
    section: 'sensorLabSection',
    render: renderSensorLabState,
    onRtcSignal: handleRtcSignal,
    redraw() { updateLocalPreview(); },
    reset() {
      run = null;
      endTest();
      for (const id of Object.keys(results)) delete results[id];
      motion.stop();
      sl.active = false;
      sl.simActive = false;
      sl.rawOrient = null;
      sl.accel = null;
      sl.accelG = null;
      sl.rotRate = null;
      sl.sentTimes = [];
      detachListeners();
      stopRtc();
    },
  });
})();
