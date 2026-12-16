// Radar Lab on the TV: measures whether WiFi can sense movement in the room.
//
// Sources, each run through RadarDsp (a port of RavenScope) on its own radar:
//   rtt:<player>  the TV pings each phone 30x/s over an unordered DataChannel and
//                 times the echo (RavenScope's ping mode, on the phone<->TV path)
//   rtt-all       every phone link fused (the strongest reliable one drives it)
//   tv-rssi       the Android TV app's WiFi signal (window.SHRadar), when present
// Phones also send their own motion (IMU) as ground truth. Segments are labelled
// from any phone; per segment the TV keeps the energies and scores the go/no-go
// gates live (RadarGates). Everything stays on the TV; a phone can pull the raw
// CSV straight over the DataChannel.

(function () {
  const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  const PING_MS = 33;
  const RSSI_MS = 200;
  const CAL_DELAY_MS = 10000;
  const HISTORY_TICKS = 150; // 60 s of 0.4 s ticks on the charts
  const MAX_LOG_ROWS = 600000;
  const MAX_SEG_SAMPLES = 5000;
  const SEG_NAMES = {
    none: '—', empty: 'Empty room', still: 'Sitting still', walk: 'Walking through',
    dance: 'Dancing', stream: 'Empty + streaming',
  };
  const STATE_COLOURS = { EMPTY: '#334155', STILL: '#38bdf8', MOTION: '#facc15', ACTIVE: '#f472b6' };

  let lab = null;

  function newLab() {
    return {
      t0: performance.now(),
      msg: null,
      peers: new Map(),   // playerId -> peer
      radars: new Map(),  // radarId -> { radar, kind, history: [], segs: {}, last, label }
      rssi: { last: null, changes: [], tx: null, rx: null },
      segment: 'none',
      segmentSeq: 0,
      calibrateSeq: null,
      calibrateAt: null,
      log: ['t_ms,kind,source,v1,v2,v3'],
      logFull: false,
      seq: 0,
      timers: [],
      mounted: false,
    };
  }

  const now = () => performance.now() - lab.t0;
  const nowSec = () => now() / 1000;

  function logRow(kind, source, v1, v2 = '', v3 = '') {
    if (lab.log.length >= MAX_LOG_ROWS) {
      if (kind !== 'tick' && kind !== 'mark' && kind !== 'calibrate') { lab.logFull = true; return; }
    }
    lab.log.push(`${now().toFixed(1)},${kind},${source},${v1},${v2},${v3}`);
  }

  // --- radars -----------------------------------------------------------------
  function radarFor(id, kind, label) {
    let r = lab.radars.get(id);
    if (!r) {
      r = { radar: RadarDsp.createRadar({ calibrateSec: 30 }), kind, label, history: [], segs: {}, last: null };
      lab.radars.set(id, r);
    }
    return r;
  }

  function addPhoneRadars(id) {
    const name = (state.playerNames || {})[id] || id;
    radarFor('rtt:' + id, 'rtt', '📱 ' + name).radar.addLink('rtt:' + id, { rateHz: 1000 / PING_MS });
    radarFor('rtt-all', 'rtt', 'All phones (fused)').radar.addLink('rtt:' + id, { rateHz: 1000 / PING_MS });
  }

  function removePhone(id) {
    const p = lab.peers.get(id);
    if (p) {
      try { p.pc.close(); } catch {}
      lab.peers.delete(id);
    }
    lab.radars.delete('rtt:' + id);
    lab.radars.get('rtt-all')?.radar.removeLink('rtt:' + id);
  }

  function segStats(r, label) {
    if (!r.segs[label]) r.segs[label] = { raw: [], seconds: 0, falseMotion: 0 };
    return r.segs[label];
  }

  function tick() {
    const t = nowSec();
    if (lab.calibrateAt !== null && performance.now() >= lab.calibrateAt) {
      lab.calibrateAt = null;
      for (const r of lab.radars.values()) r.radar.recalibrate(t);
      logRow('calibrate', 'all', 'start');
    }
    for (const [id, r] of lab.radars) {
      if (!r.radar.links.size) continue;
      const res = r.radar.tick(t);
      r.last = res;
      r.history.push(res);
      if (r.history.length > HISTORY_TICKS) r.history.shift();
      logRow('tick', id, res.raw.toFixed(4), res.energy.toFixed(4), res.state + (res.anomaly ? '!' : ''));
      if (res.calibrating || lab.calibrateAt !== null || lab.segment === 'none') continue;
      const s = segStats(r, lab.segment);
      s.seconds += RadarDsp.TICK_S;
      if (s.raw.length < MAX_SEG_SAMPLES) s.raw.push(res.raw);
      if (res.transition && /->(MOTION|ACTIVE)$/.test(res.transition) && !/^(MOTION|ACTIVE)/.test(res.transition)) {
        s.falseMotion += 1;
      }
    }
    paint();
  }

  // --- pings ------------------------------------------------------------------
  function ping() {
    for (const p of lab.peers.values()) {
      if (p.dc?.readyState !== 'open') continue;
      lab.seq += 1;
      try {
        p.dc.send(`{"p":${lab.seq},"t":${performance.now().toFixed(2)}}`);
        p.sent += 1;
      } catch {}
    }
  }

  function onPeerMessage(id, p, data) {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (m.p != null && m.t != null) {
      const rtt = performance.now() - m.t;
      if (!(rtt >= 0 && rtt < 5000)) return;
      p.recv += 1;
      p.recvTimes.push(performance.now());
      p.rtts.push(rtt);
      if (p.rtts.length > 300) p.rtts.shift();
      const v = RadarDsp.rttToPseudoDb(rtt);
      const t = nowSec();
      lab.radars.get('rtt:' + id)?.radar.push('rtt:' + id, v, t);
      lab.radars.get('rtt-all')?.radar.push('rtt:' + id, v, t);
      logRow('rtt', id, rtt.toFixed(2));
    } else if (m.i != null) {
      p.imu = { rms: Number(m.i) || 0, flat: m.f === 1, at: performance.now() };
      logRow('imu', id, (Number(m.i) || 0).toFixed(3), m.f === 1 ? 1 : 0);
    }
  }

  function sendExport(xdc) {
    const rows = lab.log;
    const CHUNK = 400; // rows per message, well under the 16 KB DataChannel limit
    let i = 0;
    const pump = () => {
      while (i < rows.length) {
        if (xdc.readyState !== 'open') return;
        if (xdc.bufferedAmount > 1 << 20) { setTimeout(pump, 50); return; }
        xdc.send(rows.slice(i, i + CHUNK).join('\n') + '\n');
        i += CHUNK;
      }
      xdc.send('\u0004');
    };
    pump();
  }

  async function handleRtcSignal(msg) {
    const id = msg.fromPlayerId;
    if (!lab || !id || !msg.signal || typeof RTCPeerConnection === 'undefined') return;
    let p = lab.peers.get(id);
    if (msg.signal.sdp?.type === 'offer') {
      if (p) { try { p.pc.close(); } catch {} }
      const pc = new RTCPeerConnection(RTC_CFG);
      p = { pc, dc: null, sent: 0, recv: 0, recvTimes: [], rtts: [], imu: null, pendingIce: [] };
      lab.peers.set(id, p);
      addPhoneRadars(id);
      pc.onicecandidate = e => {
        if (e.candidate) send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { candidate: e.candidate } });
      };
      pc.ondatachannel = e => {
        const ch = e.channel;
        if (ch.label === 'export') {
          ch.onmessage = ev => { if (ev.data === 'export') sendExport(ch); };
          return;
        }
        p.dc = ch;
        ch.onmessage = ev => onPeerMessage(id, p, ev.data);
      };
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.signal.sdp));
        for (const c of p.pendingIce.splice(0)) await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        await pc.setLocalDescription(await pc.createAnswer());
        send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { sdp: pc.localDescription } });
      } catch {}
    } else if (p && msg.signal.candidate) {
      if (!p.pc.remoteDescription) p.pendingIce.push(msg.signal.candidate);
      else { try { await p.pc.addIceCandidate(new RTCIceCandidate(msg.signal.candidate)); } catch {} }
    }
  }

  // --- Android TV WiFi signal (only inside the Small Hours TV app) -------------
  function pollRssi() {
    const bridge = window.SHRadar;
    if (!bridge || typeof bridge.sample !== 'function') return;
    let s;
    try { s = JSON.parse(bridge.sample()); } catch { return; }
    if (!s || typeof s.rssi !== 'number' || s.rssi <= -127 || s.rssi >= 0) return;
    const r = radarFor('tv-rssi', 'rssi', '📺 TV WiFi signal');
    if (!r.radar.links.size) r.radar.addLink('tv-rssi', { rateHz: 1000 / RSSI_MS });
    if (lab.rssi.last !== null && s.rssi !== lab.rssi.last) lab.rssi.changes.push(performance.now());
    lab.rssi.last = s.rssi;
    lab.rssi.tx = s.txMbps;
    lab.rssi.rx = s.rxMbps;
    r.radar.push('tv-rssi', s.rssi, nowSec());
    logRow('rssi', 'tv', s.rssi, s.txMbps ?? '', s.rxMbps ?? '');
  }

  // --- rates and gates ------------------------------------------------------------
  function sourceRate(id) {
    const cut = performance.now() - 10000;
    if (id === 'tv-rssi') {
      lab.rssi.changes = lab.rssi.changes.filter(t => t >= performance.now() - 60000);
      return { rateHz: lab.rssi.changes.length / 60, lossPct: 0 };
    }
    const peers = id === 'rtt-all' ? [...lab.peers.values()] : [lab.peers.get(id.slice(4))].filter(Boolean);
    if (!peers.length) return { rateHz: 0, lossPct: 0 };
    let rate = Infinity;
    let sent = 0;
    let recv = 0;
    for (const p of peers) {
      p.recvTimes = p.recvTimes.filter(t => t >= cut);
      rate = Math.min(rate, p.recvTimes.length / 10);
      sent += p.sent;
      recv += p.recv;
    }
    return { rateHz: rate === Infinity ? 0 : rate, lossPct: sent ? Math.max(0, 100 * (1 - recv / sent)) : 0 };
  }

  function rttSummary(p) {
    if (!p?.rtts.length) return '—';
    const s = p.rtts.slice().sort((a, b) => a - b);
    const q = f => s[Math.min(s.length - 1, Math.floor(f * s.length))];
    return `${q(0.5).toFixed(1)} / ${q(0.95).toFixed(1)} ms`;
  }

  // --- drawing ----------------------------------------------------------------
  function mount() {
    const content = document.getElementById('gameContent');
    if (!content) return;
    content.innerHTML = `
      <div class="rl-tv">
        <div class="rl-tv-head">
          <div>
            <div class="rl-tv-title">📡 Radar Lab</div>
            <div class="rl-tv-hint">Can the WiFi between the TV and phones sense people moving? Phones lie flat; label what happens from any phone.</div>
          </div>
          <div class="rl-tv-now">
            <div class="rl-tv-seg" id="rlTvSeg">—</div>
            <div class="rl-tv-cal tc-mono" id="rlTvCal"></div>
          </div>
        </div>
        <div class="rl-tv-rows" id="rlTvRows"></div>
        <table class="rl-gates tc-mono">
          <thead><tr><th>Source</th><th>Rate</th><th>Median energy (empty · still · walk · stream)</th><th>Walk / empty</th><th>Walk / stream</th><th>False / 10 min</th><th>Gate</th></tr></thead>
          <tbody id="rlTvGates"></tbody>
        </table>
        <div class="rl-tv-foot tc-mono" id="rlTvFoot"></div>
      </div>`;
    lab.mounted = true;
  }

  function rowHtml(id, r) {
    const res = r.last;
    const phoneId = id.startsWith('rtt:') ? id.slice(4) : null;
    const p = phoneId ? lab.peers.get(phoneId) : null;
    const imu = p?.imu && performance.now() - p.imu.at < 2000 ? p.imu : null;
    const extra = id === 'tv-rssi'
      ? `${lab.rssi.last ?? '—'} dBm · ${lab.rssi.tx ?? '—'}/${lab.rssi.rx ?? '—'} Mbps`
      : phoneId
        ? `RTT ${rttSummary(p)} · ${imu ? (imu.flat ? 'flat' : '<b class="rl-warn">not flat</b>') + ` · moving ${imu.rms.toFixed(2)}` : 'no IMU'}`
        : `${r.radar.links.size} phone links`;
    const st = res?.calibrating ? `CAL ${Math.ceil(res.calibrateLeft)}s` : (res?.state || '—');
    const colour = STATE_COLOURS[res?.state] || '#334155';
    return `
      <div class="rl-row" data-rl="${escapeHtml(id)}">
        <div class="rl-row-name"><b>${escapeHtml(r.label)}</b><span>${extra}</span></div>
        <div class="rl-row-state" style="background:${colour}">${escapeHtml(st)}${res?.anomaly ? ' ⚡' : ''}</div>
        <canvas class="rl-row-chart" width="480" height="56"></canvas>
      </div>`;
  }

  function drawChart(canvas, history) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.25)';
    ctx.lineWidth = 1;
    for (const th of [RadarDsp.STATE.motionEnter, RadarDsp.STATE.activeEnter]) {
      ctx.beginPath();
      ctx.moveTo(0, h - th * h);
      ctx.lineTo(w, h - th * h);
      ctx.stroke();
    }
    if (history.length < 2) return;
    const dx = w / (HISTORY_TICKS - 1);
    const x0 = w - (history.length - 1) * dx;
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    history.forEach((r, i) => {
      const y = h - Math.min(1, r.energy) * (h - 2) - 1;
      if (i) ctx.lineTo(x0 + i * dx, y); else ctx.moveTo(x0, y);
    });
    ctx.stroke();
  }

  function fmt(v, d = 2) { return v == null || !isFinite(v) ? '—' : v.toFixed(d); }

  function paint() {
    if (!lab?.mounted) return;
    const segEl = document.getElementById('rlTvSeg');
    if (segEl) segEl.textContent = 'Now: ' + (SEG_NAMES[lab.segment] || lab.segment);
    const cal = document.getElementById('rlTvCal');
    if (cal) {
      const any = [...lab.radars.values()].find(r => r.last?.calibrating);
      cal.textContent = lab.calibrateAt !== null
        ? `Calibrating in ${Math.ceil((lab.calibrateAt - performance.now()) / 1000)} s: leave the room or sit still`
        : any ? `Learning the quiet room: ${Math.ceil(any.last.calibrateLeft)} s` : '';
    }

    const rowsEl = document.getElementById('rlTvRows');
    const ids = [...lab.radars.keys()].filter(id => lab.radars.get(id).radar.links.size);
    if (rowsEl) {
      const have = [...rowsEl.children].map(el => el.dataset.rl).join('|');
      if (have !== ids.join('|')) rowsEl.innerHTML = ids.map(id => rowHtml(id, lab.radars.get(id))).join('');
      else {
        for (const el of rowsEl.children) {
          const r = lab.radars.get(el.dataset.rl);
          const tmp = document.createElement('div');
          tmp.innerHTML = rowHtml(el.dataset.rl, r);
          const fresh = tmp.firstElementChild;
          el.querySelector('.rl-row-name').innerHTML = fresh.querySelector('.rl-row-name').innerHTML;
          const stEl = el.querySelector('.rl-row-state');
          const stNew = fresh.querySelector('.rl-row-state');
          stEl.textContent = stNew.textContent;
          stEl.style.background = stNew.style.background;
        }
      }
      for (const el of rowsEl.children) drawChart(el.querySelector('canvas'), lab.radars.get(el.dataset.rl).history);
    }

    const gatesEl = document.getElementById('rlTvGates');
    if (gatesEl) {
      gatesEl.innerHTML = ids.map(id => {
        const r = lab.radars.get(id);
        const rate = sourceRate(id);
        const g = RadarGates.evaluate({ kind: r.kind, ...rate, segs: r.segs });
        const m = l => fmt(g.med[l]);
        const cls = g.verdict === 'PASS' ? 'rl-pass' : g.verdict === 'FAIL' ? 'rl-fail' : 'rl-wait';
        return `<tr><td>${escapeHtml(r.label)}</td><td class="${g.rate.ok ? '' : 'rl-bad'}">${escapeHtml(g.rate.text)}</td>
          <td>${m('empty')} · ${m('still')} · ${m('walk')} · ${m('stream')}</td>
          <td>${fmt(g.sep.walkEmpty, 1)}×</td><td>${fmt(g.sep.walkStream, 1)}×</td><td>${fmt(g.quiet.per10, 1)}</td>
          <td class="${cls}">${g.verdict}</td></tr>`;
      }).join('') || '<tr><td colspan="7">Waiting for phones to connect straight to the TV (same WiFi)…</td></tr>';
    }

    const foot = document.getElementById('rlTvFoot');
    if (foot) {
      const secs = l => Math.round(lab.radars.get('rtt-all')?.segs[l]?.seconds || lab.radars.get('tv-rssi')?.segs[l]?.seconds || 0);
      foot.textContent = `Recorded: empty ${secs('empty')} s · still ${secs('still')} s · walk ${secs('walk')} s · dance ${secs('dance')} s · stream ${secs('stream')} s`
        + ` (3 min each recommended) · ${lab.log.length - 1} rows${lab.logFull ? ' (raw log full, ticks still kept)' : ''}`
        + (window.SHRadar ? '' : ' · no TV WiFi bridge (open in the Small Hours TV app)');
    }
  }

  function render(msg) {
    if (!lab) {
      lab = newLab();
      lab.timers.push(setInterval(ping, PING_MS));
      lab.timers.push(setInterval(tick, RadarDsp.TICK_S * 1000));
      lab.timers.push(setInterval(pollRssi, RSSI_MS));
    }
    lab.msg = msg;
    if (!lab.mounted || !document.querySelector('.rl-tv')) mount();

    const seg = msg.segment || { label: 'none', seq: 0 };
    if (seg.seq !== lab.segmentSeq) {
      lab.segmentSeq = seg.seq;
      lab.segment = seg.label;
      logRow('mark', seg.by || '', seg.label);
    }
    if (lab.calibrateSeq === null) lab.calibrateSeq = msg.calibrateSeq || 0;
    else if (msg.calibrateSeq !== lab.calibrateSeq) {
      lab.calibrateSeq = msg.calibrateSeq;
      lab.calibrateAt = performance.now() + CAL_DELAY_MS;
      logRow('calibrate', 'all', 'requested');
    }
    const present = new Set(msg.players || []);
    for (const id of [...lab.peers.keys()]) if (!present.has(id)) removePhone(id);
    paint();
  }

  function leave() {
    if (!lab) return;
    lab.timers.forEach(clearInterval);
    for (const p of lab.peers.values()) { try { p.pc.close(); } catch {} }
    lab = null;
  }

  SH.registerGame('radar-lab', {
    render,
    onRtcSignal: handleRtcSignal,
    onLeave: leave,
  });
})();
