// Tilt-Ball Arena on the TV: 60 FPS Canvas 2D bumper marbles + WebRTC P2P inputs.

(function () {
  const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  const COLORS = ['#38bdf8', '#f472b6', '#4ade80', '#facc15', '#fb923c', '#a78bfa', '#f87171', '#2dd4bf'];
  const W = 900;
  const H = 640;
  const CX = W / 2;
  const CY = H / 2;
  const START_R = 290;
  const MIN_R = 105;
  const MARBLE_R = 24;

  const peers = new Map();
  const tilts = new Map();
  let sim = null;
  let rafId = null;
  let lastMsg = null;
  let roundReported = 0;
  let nextRoundTimer = null;
  let wait = null;       // who is still getting ready, before the first round

  function initRoundSim(msg) {
    const players = msg.players || [];
    const n = players.length || 1;
    const spawnR = Math.min(180, START_R * 0.62);
    const marbles = players.map((id, i) => {
      const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
      return {
        id,
        x: CX + Math.cos(ang) * spawnR,
        y: CY + Math.sin(ang) * spawnR,
        vx: 0,
        vy: 0,
        color: COLORS[i % COLORS.length],
        alive: true,
        fallScale: 1,
        boosted: false,
        trail: [],
      };
    });
    sim = {
      round: msg.round,
      arenaR: START_R,
      startedAt: performance.now(),
      marbles,
      elimOrder: [],
      sparks: [],
      banner: '',
    };
  }

  function spawnSparks(x, y, color, count) {
    if (!sim) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 5;
      sim.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color });
    }
  }

  /** Any phone may be asleep, so all of them get the signal; the rules ignore repeats. */
  function sendToHumans(signal) {
    for (const id of lastMsg?.players || []) {
      if (!id.startsWith('bot_')) send({ type: 'RTC_SIGNAL', toPlayerId: id, signal });
    }
  }

  function steerBot(m) {
    const dxCenter = CX - m.x;
    const dyCenter = CY - m.y;
    const distCenter = Math.hypot(dxCenter, dyCenter) || 1;
    // Stay safe inside the shrinking ring; otherwise nudge toward nearest rival.
    if (distCenter > sim.arenaR * 0.62) {
      return { x: dxCenter / distCenter, y: dyCenter / distCenter, boost: distCenter > sim.arenaR * 0.85 ? 1 : 0 };
    }
    let nearest = null;
    let bestD = Infinity;
    for (const o of sim.marbles) {
      if (o === m || !o.alive) continue;
      const d = Math.hypot(o.x - m.x, o.y - m.y);
      if (d < bestD) { bestD = d; nearest = o; }
    }
    if (!nearest) return { x: dxCenter / distCenter, y: dyCenter / distCenter, boost: 0 };
    const tx = (nearest.x - m.x) / (bestD || 1);
    const ty = (nearest.y - m.y) / (bestD || 1);
    return { x: tx * 0.8 + (dxCenter / distCenter) * 0.2, y: ty * 0.8 + (dyCenter / distCenter) * 0.2, boost: bestD < 120 ? 1 : 0 };
  }

  function stepPhysics(dt) {
    if (!sim || !lastMsg || lastMsg.phase !== 'playing' || wait?.waiting()) return;
    const elapsed = (performance.now() - sim.startedAt) / 1000;
    sim.arenaR = Math.max(MIN_R, START_R - elapsed * 7.2);

    for (const m of sim.marbles) {
      if (!m.alive) {
        m.fallScale = Math.max(0, m.fallScale - dt * 2.5);
        continue;
      }
      let input;
      if (m.id.startsWith('bot_')) {
        input = steerBot(m);
      } else {
        // A steady hand sends nothing new, so the last tilt holds until the next one.
        input = tilts.get(m.id) || { x: 0, y: 0, boost: 0 };
      }
      const accel = input.boost ? 1450 : 900;
      m.boosted = !!input.boost;
      m.vx += (input.x || 0) * accel * dt;
      m.vy += (input.y || 0) * accel * dt;
      m.vx *= Math.pow(0.28, dt);
      m.vy *= Math.pow(0.28, dt);
      m.x += m.vx * dt;
      m.y += m.vy * dt;

      m.trail.push({ x: m.x, y: m.y });
      if (m.trail.length > 10) m.trail.shift();

      if (Math.hypot(m.x - CX, m.y - CY) > sim.arenaR + MARBLE_R * 0.35) {
        m.alive = false;
        sim.elimOrder.push(m.id);
        if (!m.id.startsWith('bot_')) send({ type: 'RTC_SIGNAL', toPlayerId: m.id, signal: { tbOut: { round: sim.round } } });
        spawnSparks(m.x, m.y, m.color, 18);
        audio.play('draw');
      }
    }

    // Elastic marble-to-marble collisions.
    for (let i = 0; i < sim.marbles.length; i++) {
      const a = sim.marbles[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < sim.marbles.length; j++) {
        const b = sim.marbles[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = MARBLE_R * 2;
        if (dist > 0 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) / 2;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const dvx = a.vx - b.vx;
          const dvy = a.vy - b.vy;
          const dot = dvx * nx + dvy * ny;
          if (dot > 0) {
            const impulse = dot * 1.18;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;
            spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#fff', 6);
            audio.play('place');
          }
        }
      }
    }

    sim.sparks = sim.sparks.filter(s => {
      s.x += s.vx;
      s.y += s.vy;
      s.life -= dt * 2.2;
      return s.life > 0;
    });

    const alive = sim.marbles.filter(m => m.alive);
    if (alive.length <= 1 && roundReported !== sim.round) {
      roundReported = sim.round;
      const winnerId = alive[0]?.id || sim.elimOrder[sim.elimOrder.length - 1] || null;
      const names = state.playerNames || lastMsg.playerNames || {};
      sim.banner = winnerId ? '🏆 ' + tr('{name} wins Round {n}!', { name: names[winnerId] || winnerId, n: sim.round }) : tr('Draw!##tie');
      audio.play('win');

      sendToHumans({ tbRoundEnd: { round: sim.round, winnerId, elimOrder: sim.elimOrder } });
    }
  }

  function drawArena() {
    const canvas = document.getElementById('tbCanvas');
    if (!canvas || !sim) return;
    const ctx = canvas.getContext('2d');
    const names = state.playerNames || lastMsg?.playerNames || {};

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // Outer danger void
    const voidGrad = ctx.createRadialGradient(CX, CY, sim.arenaR * 0.7, CX, CY, START_R + 60);
    voidGrad.addColorStop(0, 'rgba(14, 165, 233, 0.14)');
    voidGrad.addColorStop(1, 'rgba(239, 68, 68, 0.08)');
    ctx.fillStyle = voidGrad;
    ctx.fillRect(0, 0, W, H);

    // Arena platform
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, sim.arenaR, 0, Math.PI * 2);
    const platGrad = ctx.createRadialGradient(CX, CY, 10, CX, CY, sim.arenaR);
    platGrad.addColorStop(0, '#1e293b');
    platGrad.addColorStop(0.82, '#0f172a');
    platGrad.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = platGrad;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = sim.arenaR < 155 ? '#ef4444' : '#38bdf8';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 22;
    ctx.stroke();
    ctx.restore();

    // Inner ring guides
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 2;
    for (const r of [sim.arenaR * 0.35, sim.arenaR * 0.7]) {
      ctx.beginPath();
      ctx.arc(CX, CY, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Trails & Marbles
    for (const m of sim.marbles) {
      if (m.fallScale <= 0.05) continue;
      for (let i = 0; i < m.trail.length; i++) {
        const pt = m.trail[i];
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, MARBLE_R * (i / m.trail.length) * 0.65 * m.fallScale, 0, Math.PI * 2);
        ctx.fillStyle = m.color + '28';
        ctx.fill();
      }
      const r = MARBLE_R * m.fallScale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.shadowColor = m.boosted ? '#facc15' : m.color;
      ctx.shadowBlur = m.boosted ? 26 : 14;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = m.boosted ? '#fef08a' : '#fff';
      ctx.stroke();
      ctx.restore();

      if (m.alive) {
        const av = (state.playerAvatars || {})[m.id] || SH.aiPersona(m.id)?.avatar || '🔮';
        ctx.font = '20px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(av, m.x, m.y + 1);
        ctx.font = '700 13px Plus Jakarta Sans, sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText((names[m.id] || m.id).slice(0, 12), m.x, m.y - r - 10);
      }
    }

    // Sparks
    for (const s of sim.sparks) {
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (sim.banner) {
      ctx.fillStyle = 'rgba(11, 21, 48, 0.86)';
      ctx.fillRect(CX - 250, CY - 34, 500, 68);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.strokeRect(CX - 250, CY - 34, 500, 68);
      ctx.font = '800 24px Plus Jakarta Sans, sans-serif';
      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sim.banner, CX, CY);
    }
  }

  function loop(prevTs) {
    rafId = requestAnimationFrame(now => {
      const dt = Math.min(0.05, (now - prevTs) / 1000);
      stepPhysics(dt);
      drawArena();
      if (rafId !== null) loop(now);
    });
  }

  /** Newest tilt wins: both lines carry it, and packets can overtake each other. */
  function takeTilt(id, d) {
    const ts = Number(d.ts) || 0;
    const last = tilts.get(id);
    if (last && ts && ts < last.ts && last.ts - ts < 5000) return;
    tilts.set(id, { x: clampTilt(d.x), y: clampTilt(d.y), boost: d.boost ? 1 : 0, ts });
  }

  function clampTilt(v) {
    return Math.max(-1, Math.min(1, Number(v) || 0));
  }

  async function handleRtcSignal(msg) {
    const id = msg.fromPlayerId;
    if (id && (msg.signal?.getReady && !wait || wait?.signal(id, msg.signal))) return;
    if (id && msg.signal?.tbTilt) { takeTilt(id, msg.signal.tbTilt); return; }
    if (!id || !msg.signal || typeof RTCPeerConnection === 'undefined') return;
    let entry = peers.get(id);
    if (msg.signal.sdp?.type === 'offer') {
      if (entry) { try { entry.pc.close(); } catch {} }
      const pc = new RTCPeerConnection(RTC_CFG);
      entry = { pc };
      peers.set(id, entry);
      pc.onicecandidate = e => { if (e.candidate) send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { candidate: e.candidate } }); };
      pc.ondatachannel = e => {
        e.channel.onmessage = ev => {
          try { takeTilt(id, JSON.parse(ev.data)); } catch {}
        };
      };
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.signal.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { sdp: pc.localDescription } });
      } catch {}
    } else if (entry && msg.signal.candidate) {
      try { await entry.pc.addIceCandidate(new RTCIceCandidate(msg.signal.candidate)); } catch {}
    }
  }

  function renderTiltBallTv(msg) {
    const prevPhase = lastMsg?.phase;
    const prevRound = lastMsg?.round;
    lastMsg = msg;

    const content = document.getElementById('gameContent');
    if (!content) return;
    if (!content.querySelector('#tbCanvas')) {
      content.innerHTML = `
        <div class="tb-tv">
          <div class="tb-tv-bar">
            <span class="tb-tv-badge" id="tbTvRound"></span>
            <span class="tb-tv-hint">${tr('Tilt your phone to knock rivals off the shrinking ring!')}</span>
          </div>
          <canvas id="tbCanvas" width="${W}" height="${H}"></canvas>
        </div>
      `;
    }
    const badge = document.getElementById('tbTvRound');
    if (badge) badge.textContent = msg.phase === 'finished' ? tr('Final Results') : tr('Round {n}', { n: `${msg.round}/${msg.maxRounds}` });

    if (!sim || (msg.phase === 'playing' && (prevPhase !== 'playing' || prevRound !== msg.round))) {
      roundReported = 0;
      clearTimeout(nextRoundTimer);
      initRoundSim(msg);
    }

    if (!wait && msg.phase === 'playing') {
      const names = state.playerNames || msg.playerNames || {};
      wait = SH.waitForReady({
        box: content.querySelector('.tb-tv'),
        players: (msg.players || []).map(id => {
          const ai = SH.aiPersona(id);
          return { id, name: names[id] || ai?.name || id, face: SH.avatarDataUrl ? SH.avatarDataUrl((state.playerAvatars || {})[id] || ai?.avatar || '\u{1F52E}') : null };
        }),
        limitS: msg.round > 1 ? 5 : undefined,      // the TV was reloaded in the middle of a match
        onReady() {},
        onStart() { if (sim) sim.startedAt = performance.now(); },   // the ring shrinks from now
      });
    }

    if (msg.phase === 'round_over' && prevPhase !== 'round_over') {
      clearTimeout(nextRoundTimer);
      nextRoundTimer = setTimeout(() => {
        sendToHumans({ tbNextRound: true });
      }, 3200);
    }

    if (msg.phase === 'finished' && sim) {
      const names = state.playerNames || msg.playerNames || {};
      const top = [...(msg.players || [])].sort((a, b) => (msg.scores?.[b] || 0) - (msg.scores?.[a] || 0))[0];
      sim.banner = top ? '🏆 ' + tr('{name} wins Tilt-Ball Arena!', { name: names[top] || top }) : tr('Game Over!');
    }

    if (rafId === null) loop(performance.now());
  }

  SH.registerGame('tilt-ball', {
    render: renderTiltBallTv,
    onRtcSignal: handleRtcSignal,
    scoreboard(msg, { names }) {
      const scores = msg.scores || {};
      return {
        roundLabel: tr('Round {n}', { n: `${msg.round || 1}/${msg.maxRounds || 3}` }),
        entries: Object.keys(scores).sort((a, b) => scores[b] - scores[a]).map((id, i) => ({
          id,
          name: names[id] || id,
          valueText: tr('{n} pts', { n: scores[id] || 0 }),
          rank: i + 1,
        })),
      };
    },
    onLeave() {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
      clearTimeout(nextRoundTimer);
      wait?.close();
      wait = null;
      sim = null;
      lastMsg = null;
      roundReported = 0;
      tilts.clear();
      for (const { pc } of peers.values()) { try { pc.close(); } catch {} }
      peers.clear();
    },
  });
})();
