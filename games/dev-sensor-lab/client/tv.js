// Sensor Lab on the TV: live 3D phone orientation model & P2P/WS freshness per player.

(function () {
  const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  let slAgeTimer = null;
  let slLastMsg = null;
  const peers = new Map();     // playerId -> { pc, dc }
  const p2pSnaps = new Map();  // playerId -> latest P2P snapshot + receivedAt

  function activeSnap(id) {
    const p2p = p2pSnaps.get(id);
    const wsSnap = slLastMsg?.sensors?.[id] || null;
    if (p2p && Date.now() - p2p.receivedAt <= 1500) return p2p;
    return wsSnap;
  }

  function freshnessBadge(snap) {
    const ts = snap?.receivedAt || snap?.serverTs;
    if (!snap || !ts) return { cls: 'sl-fresh-stale', text: 'NO DATA' };
    const age = Math.max(0, Date.now() - ts);
    const hz = snap.hz || 0;
    const tag = snap.transport === 'p2p' ? 'P2P' : 'WS';
    if (age <= 350) return { cls: 'sl-fresh-live', text: `${tag} · ${hz} Hz · ${age}ms` };
    if (age <= 1500) return { cls: 'sl-fresh-slow', text: `${tag} · ${hz} Hz · ${age}ms` };
    return { cls: 'sl-fresh-stale', text: `STALE · ${Math.round(age / 1000)}s ago` };
  }

  function gForceTotal(snap) {
    const v = snap?.accelG || snap?.accel;
    if (!v) return null;
    return Math.round(Math.hypot(v.x || 0, v.y || 0, v.z || 0) * 10) / 10;
  }

  function capsHtml(snap) {
    const dev = snap?.device || {};
    const badges = [
      ['P2P', snap?.transport === 'p2p'],
      ['Gyro', !!dev.hasGyro],
      ['Accel', !!dev.hasAccel],
      ['Touch' + (dev.maxTouch ? ' ×' + dev.maxTouch : ''), (dev.maxTouch || 0) > 0],
      ['Bat' + (dev.batteryLevel != null ? ' ' + dev.batteryLevel + '%' + (dev.batteryCharging ? '⚡' : '') : ''), dev.batteryLevel != null],
      ['Net' + (dev.netType ? ' ' + dev.netType : ''), !!dev.netType],
      [dev.screenOrient ? dev.screenOrient.replace('-primary', '') : 'Screen', !!dev.screenOrient],
    ];
    return badges.map(([label, ok]) =>
      `<span class="sl-cap ${ok ? 'sl-cap-ok' : 'sl-cap-no'}">${ok ? '✓' : '·'} ${escapeHtml(label)}</span>`
    ).join('');
  }

  function patchCard(id, snap) {
    const safeId = window.CSS?.escape ? CSS.escape(id) : id;
    const card = document.querySelector(`.sl-tv-card[data-player-id="${safeId}"]`);
    if (!card) return false;
    const orient = snap?.orient || { alpha: 0, beta: 0, gamma: 0 };
    const fresh = freshnessBadge(snap);
    const g = gForceTotal(snap);
    const horizonX = Math.max(-28, Math.min(28, (orient.gamma || 0) * 0.45));
    const horizonY = Math.max(-28, Math.min(28, (orient.beta || 0) * 0.45));

    const phone = card.querySelector('.sl-phone-3d');
    if (phone) {
      phone.classList.toggle('sl-p2p', snap?.transport === 'p2p');
      phone.style.transform = `rotateX(${orient.beta}deg) rotateY(${orient.gamma}deg) rotateZ(${-orient.alpha}deg)`;
    }
    const horizon = card.querySelector('.sl-horizon');
    if (horizon) horizon.style.transform = `translate(${horizonX}px, ${horizonY}px)`;

    const freshEl = card.querySelector('.sl-fresh');
    if (freshEl) {
      freshEl.className = 'sl-fresh ' + fresh.cls;
      freshEl.textContent = fresh.text;
    }
    const metricsEl = card.querySelector('.sl-tv-metrics');
    if (metricsEl) {
      metricsEl.innerHTML = `<span>α ${orient.alpha}°</span><span>β ${orient.beta}°</span><span>γ ${orient.gamma}°</span><span>${g !== null ? g + ' m/s²' : '— m/s²'}</span>`;
    }
    const capsEl = card.querySelector('.sl-caps');
    if (capsEl) capsEl.innerHTML = capsHtml(snap);
    return true;
  }

  function renderPlayerCard(id, snap, names) {
    const name = names[id] || id;
    const av = (state.playerAvatars || {})[id] || '📱';
    const orient = snap?.orient || { alpha: 0, beta: 0, gamma: 0 };
    const fresh = freshnessBadge(snap);
    const g = gForceTotal(snap);
    const screenText = snap?.device?.viewportW ? `${snap.device.viewportW}×${snap.device.viewportH} @${snap.device.dpr || 1}x` : '—';
    const horizonX = Math.max(-28, Math.min(28, (orient.gamma || 0) * 0.45));
    const horizonY = Math.max(-28, Math.min(28, (orient.beta || 0) * 0.45));
    const transform = `rotateX(${orient.beta}deg) rotateY(${orient.gamma}deg) rotateZ(${-orient.alpha}deg)`;

    return `
      <div class="sl-tv-card" data-player-id="${escapeHtml(id)}">
        <div class="sl-tv-card-head">
          <div class="sl-tv-who"><span>${escapeHtml(av)}</span><b>${escapeHtml(name)}</b></div>
          <span class="sl-fresh ${fresh.cls}" data-sl-fresh="${escapeHtml(id)}">${escapeHtml(fresh.text)}</span>
        </div>
        <div class="sl-stage">
          <div class="sl-phone-3d${snap?.transport === 'p2p' ? ' sl-p2p' : ''}" style="transform:${transform}">
            <div class="sl-face sl-front">
              <div class="sl-notch"></div>
              <div class="sl-screen-label">${escapeHtml(av)} ${escapeHtml(name)}</div>
              <div class="sl-horizon" style="transform:translate(${horizonX}px, ${horizonY}px)"></div>
            </div>
            <div class="sl-face sl-back"><div class="sl-cam"></div></div>
            <div class="sl-face sl-left"></div>
            <div class="sl-face sl-right"></div>
            <div class="sl-face sl-top"></div>
            <div class="sl-face sl-bottom"></div>
          </div>
        </div>
        <div class="sl-tv-metrics tc-mono">
          <span>α ${orient.alpha}°</span>
          <span>β ${orient.beta}°</span>
          <span>γ ${orient.gamma}°</span>
          <span>${g !== null ? g + ' m/s²' : '— m/s²'}</span>
        </div>
        <div class="sl-tv-sub tc-mono">${escapeHtml(screenText)} · perm: ${escapeHtml(snap?.permission || 'none')}</div>
        <div class="sl-caps">${capsHtml(snap)}</div>
      </div>
    `;
  }

  function refreshAges() {
    if (!slLastMsg) return;
    for (const id of slLastMsg.players || []) {
      const safeId = window.CSS?.escape ? CSS.escape(id) : id;
      const el = document.querySelector(`[data-sl-fresh="${safeId}"]`);
      if (!el) continue;
      const fresh = freshnessBadge(activeSnap(id));
      el.className = 'sl-fresh ' + fresh.cls;
      el.textContent = fresh.text;
    }
  }

  async function handleRtcSignal(msg) {
    const id = msg.fromPlayerId;
    if (!id || !msg.signal || typeof RTCPeerConnection === 'undefined') return;

    let entry = peers.get(id);
    if (msg.signal.sdp?.type === 'offer') {
      if (entry) {
        try { entry.pc.close(); } catch {}
      }
      const pc = new RTCPeerConnection(RTC_CFG);
      entry = { pc, dc: null };
      peers.set(id, entry);

      pc.onicecandidate = e => {
        if (e.candidate) {
          send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { candidate: e.candidate } });
        }
      };
      pc.ondatachannel = e => {
        const dc = e.channel;
        entry.dc = dc;
        dc.onmessage = ev => {
          try {
            const snap = JSON.parse(ev.data);
            snap.receivedAt = Date.now();
            snap.transport = 'p2p';
            // P2P skips the server's sanitizers, and these values end up in innerHTML: numbers only.
            const o = snap.orient || {};
            snap.orient = { alpha: Number(o.alpha) || 0, beta: Number(o.beta) || 0, gamma: Number(o.gamma) || 0 };
            p2pSnaps.set(id, snap);
            patchCard(id, snap);
          } catch {}
        };
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.signal.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { sdp: pc.localDescription } });
      } catch {}
    } else if (entry && msg.signal.candidate) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(msg.signal.candidate));
      } catch {}
    }
  }

  // ---- Control tests: the running ones fill the TV, the results stay under the phones ----
  const COLOURS = ['#38bdf8', '#fb7185', '#facc15', '#a78bfa', '#4ade80', '#fb923c', '#f472b6', '#22d3ee'];
  function who(id, names) { return `${escapeHtml((state.playerAvatars || {})[id] || '📱')} ${escapeHtml(names[id] || id)}`; }

  function drawInk(canvas, ink) {
    const pen = canvas.getContext('2d');
    pen.clearRect(0, 0, canvas.width, canvas.height);
    Object.assign(pen, { lineWidth: 9, lineCap: 'round', lineJoin: 'round', strokeStyle: '#0f172a' });
    pen.beginPath();
    let up = true;
    for (let i = 0; i + 1 < ink.length; i += 2) {
      if (ink[i] < 0) { up = true; continue; }
      const x = ink[i] * 0.6, y = ink[i + 1] * 0.6;
      if (up) { pen.moveTo(x, y); pen.lineTo(x, y + 0.01); } else pen.lineTo(x, y);
      up = false;
    }
    pen.stroke();
  }

  function renderTests(content, msg, names, running) {
    const C = SH.controlTests, key = running.map(id => id + msg.tests[id].id).join(' ');
    let stage = content.querySelector('.sl-live');
    if (!stage || stage.dataset.key !== key) {
      content.innerHTML = `<div class="sl-live" data-key="${escapeHtml(key)}">${running.map((id, i) => {
        const test = C.TESTS.find(t => t.id === msg.tests[id].id), colour = COLOURS[msg.players.indexOf(id) % COLOURS.length];
        const body = test.tvHtml ? test.tvHtml() : C.OWN[test.id] ? '<div class="sl-check"></div><div class="sl-count"></div>' : test.id === 'point' ? '' : test.id === 'phone' ? '<div class="sl-check"></div><div class="sl-count"></div>' : test.id === 'draw' ? '<canvas class="sl-sheet" width="600" height="600"></canvas>' : '<div class="sl-count"></div><div class="sl-level"><i></i></div>';
        return `<div class="sl-live-one sl-live-${test.id}" data-i="${i}" style="--c:${colour}"><div class="sl-live-head">${test.icon} ${who(id, names)}</div>${body}</div>`;
      }).join('')}<div class="sl-aim" ${running.some(id => msg.tests[id].id === 'point') ? '' : 'hidden'}>${running.map((id, i) => `<div class="sl-ring" data-ring="${i}" style="--c:${COLOURS[msg.players.indexOf(id) % COLOURS.length]}"></div><div class="sl-dot" data-dot="${i}" style="--c:${COLOURS[msg.players.indexOf(id) % COLOURS.length]}"></div>`).join('')}</div></div>`;
      stage = content.querySelector('.sl-live');
    }
    running.forEach((id, i) => {
      const t = msg.tests[id], one = stage.querySelector(`[data-i="${i}"]`), ring = stage.querySelector(`[data-ring="${i}"]`), dot = stage.querySelector(`[data-dot="${i}"]`);
      const target = t.id === 'point' ? (t.step < 0 ? [0.5, 0.5] : C.TARGETS[t.step]) : null;
      ring.hidden = !target;
      dot.hidden = !target || t.step < 0 || t.step === C.TARGETS.length - 1;      // the last target is hit without the dot
      if (target) { ring.style.left = target[0] * 100 + '%'; ring.style.top = target[1] * 100 + '%'; dot.style.left = t.x * 100 + '%'; dot.style.top = t.y * 100 + '%'; }
      if (C.OWN[t.id]) {
        if (C.OWN[t.id].tv) C.OWN[t.id].tv(one, t);
        else { one.querySelector('.sl-check').textContent = t.text || ''; one.querySelector('.sl-count').textContent = t.count ?? ''; }
      }
      if (t.id === 'draw') drawInk(one.querySelector('canvas'), msg.ink?.[id] || []);
      if (t.id === 'phone') {
        const step = C.CHECK[t.step];
        one.querySelector('.sl-check').textContent = step ? step.title + '. ' + step.how : 'Press Start on the phone';
        one.querySelector('.sl-count').textContent = step ? t.left ?? '' : '';
      }
      if (t.id === 'shake') one.querySelector('.sl-count').textContent = t.count ?? 0;
      if (t.id === 'mic') { one.querySelector('.sl-count').textContent = t.loud ? 'Shout!' : 'Quiet …'; one.querySelector('i').style.width = (t.level || 0) * 100 + '%'; }
    });
  }

  function resultsHtml(msg, names) {
    const C = SH.controlTests, ids = Object.keys(msg.results || {});
    return ids.map(id => {
      const mine = msg.results[id], phone = Object.values(mine).map(r => r.phone).find(Boolean) || '';
      return `<div class="sl-result"><b>${who(id, names)}</b> <small>${escapeHtml(phone)}</small><ul>${C.TESTS.filter(t => mine[t.id]).map(t => { const v = C.verdict(t.id, mine[t.id]); return `<li>${t.icon} ${t.name}${v ? ` <i class="sl-mark sl-${v}">${C.WORDS[v]}</i>` : ''}: ${escapeHtml(C.sum(t.id, mine[t.id]))}</li>`; }).join('')}</ul></div>`;
    }).join('');
  }

  function renderSensorLabTv(msg) {
    slLastMsg = msg;
    const content = document.getElementById('gameContent');
    if (!content) return;
    const names = state.playerNames || msg.playerNames || {};
    const players = msg.players || Object.keys(msg.sensors || {});
    const running = players.filter(id => msg.tests?.[id]);
    if (running.length) { renderTests(content, msg, names, running); return; }
    const results = resultsHtml(msg, names), box = content.querySelector('.sl-results');
    if (box && box.innerHTML !== results) box.innerHTML = results;

    // Patch in-place if the grid is already mounted for these players (keeps 60 Hz P2P smooth).
    const existingGrid = content.querySelector('.sl-tv-grid');
    if (existingGrid && players.every(id => patchCard(id, activeSnap(id)))) {
      return;
    }

    content.innerHTML = `
      <div class="sl-tv">
        <div class="sl-tv-header">
          <span class="sl-tv-title">📱 Sensor Lab — Live Phone Orientation & Telemetry</span>
          <span class="sl-tv-hint">Tilt or rotate your phone · P2P WebRTC when on same LAN</span>
        </div>
        <div class="sl-results">${results}</div>
        <div class="sl-tv-grid">
          ${players.map(id => renderPlayerCard(id, activeSnap(id), names)).join('')}
        </div>
      </div>
    `;

    if (!slAgeTimer) {
      slAgeTimer = setInterval(refreshAges, 200);
    }
  }

  SH.registerGame('sensor-lab', {
    render: renderSensorLabTv,
    onRtcSignal: handleRtcSignal,
    onLeave() {
      slLastMsg = null;
      p2pSnaps.clear();
      for (const { pc } of peers.values()) {
        try { pc.close(); } catch {}
      }
      peers.clear();
      if (slAgeTimer) {
        clearInterval(slAgeTimer);
        slAgeTimer = null;
      }
    },
  });
})();
