// After Hours Runner on the phone: left, right and a big jump button, or raise the phone fast to jump.
(function () {
  'use strict';

  const rn = {
    active: false,
    bound: false,
    swipeStart: null,
    swipeFired: false,
    visualLane: 0,
    jumpTimer: null,
    phase: 'ready',   // ready | count | run, told by the TV
    ready: false,
    count: 3,
    motion: 'on',
  };

  // Raising the phone fast is a jump. What counts is the speed upwards, not the jolt: a tap on the
  // button jolts the phone but hardly moves it, and lowering it ends in an upward jolt too.
  const LIFT_SPEED = 0.75;      // m/s upwards
  const LIFT_AGAIN = 0.2;       // slower than this before the next one counts
  const LIFT_REST_MS = 450;
  const FORGET_S = 0.6;         // sensor errors add up, so old movement fades

  /** Feed it devicemotion events; true at the moment the phone is raised fast. */
  function liftDetector() {
    let g = null, speed = 0, last = 0, armed = true, firedAt = -1e9;
    return function (e, now) {
      const all = e.accelerationIncludingGravity, own = e.acceleration;
      if (!all || all.x == null) return false;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      const first = !last;
      last = now;
      if (own && own.x != null) g = [all.x - own.x, all.y - own.y, all.z - own.z];
      else if (!g) g = [all.x, all.y, all.z];
      else { const k = Math.min(1, dt / 1.5); g = [g[0] + (all.x - g[0]) * k, g[1] + (all.y - g[1]) * k, g[2] + (all.z - g[2]) * k]; }
      const size = Math.hypot(g[0], g[1], g[2]);
      if (first || size < 4) return false;
      // Movement along gravity. iPhones turn every sign around, which cancels out here.
      const up = ((all.x - g[0]) * g[0] + (all.y - g[1]) * g[1] + (all.z - g[2]) * g[2]) / size;
      speed = (speed + up * dt) * Math.exp(-dt / FORGET_S);
      if (!armed && speed < LIFT_AGAIN && now - firedAt > LIFT_REST_MS) armed = true;
      if (!armed || speed < LIFT_SPEED) return false;
      armed = false;
      firedAt = now;
      return true;
    };
  }
  SH.runnerLiftDetector = liftDetector;

  let lifted = null;
  function onMotion(e) { if (rn.active && lifted(e, performance.now())) sendCmd('jump'); }
  function motionOff() { window.removeEventListener('devicemotion', onMotion); lifted = null; }

  const motion = SH.motionAccess({
    onReady() {
      motionOff();
      lifted = liftDetector();
      window.addEventListener('devicemotion', onMotion);
    },
    onState(state) { rn.motion = state; showPhase(); },
  });

  const text = (id, value) => { const el = document.getElementById(id); if (el && el.textContent !== value) el.textContent = value; };

  /** What the race is waiting for, in words. */
  function showPhase() {
    const lift = rn.motion === 'denied' ? 'Motion is blocked: use the button' : rn.motion === 'touch' ? 'Touch the screen once to turn on motion' : 'Tap JUMP, or raise the phone fast';
    const waiting = rn.phase === 'ready';
    document.getElementById('rnWrap')?.classList.toggle('is-ready', waiting && rn.ready);
    text('rnPadTitle', waiting ? (rn.ready ? 'Ready! Waiting for the others' : 'Jump when you are ready!') : rn.phase === 'count' ? `Starts in ${rn.count}` : 'Run!');
    text('rnPadHint', lift);
    text('rnJumpLabel', waiting ? (rn.ready ? 'READY!' : 'JUMP TO START') : 'JUMP');
  }

  function fromTv(d) {
    if (d.type === 'race') {
      rn.phase = d.phase === 'count' ? 'count' : 'run';
      rn.count = d.n;
      vibrate(d.phase === 'go' ? [60, 40, 120] : 40);
      showPhase();
    } else if (d.type === 'hud') updateHudFromTv(d);
    else if (d.type === 'haptic') {
      if (d.kind === 'hit') vibrate([35, 30, 50]);
      else if (d.kind === 'letter') vibrate([20, 20, 35]);
      else if (d.kind === 'bump') vibrate([15, 15, 15]);
      else if (d.kind === 'gem') vibrate(18);
    }
  }

  function setLinkBadge(isP2p) {
    const pill = document.getElementById('rnLinkPill');
    if (!pill) return;
    pill.textContent = isP2p ? 'P2P' : 'WS';
    pill.className = isP2p
      ? 'text-[10px] px-1.5 py-0.5 rounded bg-emerald-700 text-white font-mono font-bold'
      : 'text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono';
  }

  function vibrate(p) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(p); } catch { /* ignore */ }
    }
  }

  const link = SH.phoneLink({
    onState: setLinkBadge,
    onMessage: fromTv,
  });

  function sendCmd(cmd) {
    if (!rn.active) return;
    link.input({ cmd }, { rnCmd: cmd });
    if (cmd === 'jump' && rn.phase === 'ready' && !rn.ready) { rn.ready = true; showPhase(); }

    // Feedback now, not a frame or two later.
    vibrate(12);
    const pad = document.getElementById('rnSwipePad');
    if (pad) {
      pad.classList.remove('pulsing');
      void pad.offsetWidth; // restart the CSS animation
      pad.classList.add('pulsing');
    }
    const orb = document.getElementById('rnCssOrb');
    const shadow = document.getElementById('rnCssOrbShadow');
    if (cmd === 'left' || cmd === 'right') {
      rn.visualLane = Math.max(-2, Math.min(2, (rn.visualLane || 0) + (cmd === 'left' ? -1 : 1)));
      const pct = `${50 + rn.visualLane * 18}%`;
      if (orb) orb.style.left = pct;
      if (shadow) shadow.style.left = pct;
    } else if (cmd === 'jump' && orb && shadow) {
      orb.classList.add('jumping');
      shadow.classList.add('jumping');
      clearTimeout(rn.jumpTimer);
      rn.jumpTimer = setTimeout(() => {
        orb.classList.remove('jumping');
        shadow.classList.remove('jumping');
      }, 300);
    }
  }

  function updateHudFromTv(d) {
    const phase = d.phase === 'over' ? 'run' : d.phase;
    if (phase && (phase !== rn.phase || !!d.ready !== rn.ready)) {
      rn.phase = phase;
      rn.ready = rn.ready || !!d.ready;
      showPhase();
    }
    const livesEl = document.getElementById('rnMyLives');
    if (livesEl) {
      livesEl.textContent = d.alive
        ? `${'❤️'.repeat(Math.max(0, d.lives))} • 💎 ${d.gems}`
        : `💀 Eliminated • 💎 ${d.gems}`;
    }
    const scoreEl = document.getElementById('rnMyScore');
    if (scoreEl) scoreEl.textContent = String(d.score || 0);
    const chips = document.querySelectorAll('#rnLettersBar .rn-letter-chip');
    chips.forEach((chip, i) => chip.classList.toggle('got', i < (d.letters || 0)));
  }

  function onKeyDown(e) {
    if (!rn.active) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault?.();
      sendCmd('left');
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault?.();
      sendCmd('right');
    } else if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w' || e.key === 'W') {
      e.preventDefault?.();
      sendCmd('jump');
    }
  }

  function bindUi() {
    if (rn.bound) return;
    rn.bound = true;

    document.getElementById('rnLeftBtn')?.addEventListener('pointerdown', e => { e.preventDefault(); sendCmd('left'); });
    document.getElementById('rnRightBtn')?.addEventListener('pointerdown', e => { e.preventDefault(); sendCmd('right'); });
    document.getElementById('rnJumpBtn')?.addEventListener('pointerdown', e => { e.preventDefault(); sendCmd('jump'); });
    window.addEventListener('keydown', onKeyDown);

    const pad = document.getElementById('rnSwipePad');
    if (pad) {
      pad.addEventListener('pointerdown', e => {
        e.preventDefault();
        rn.swipeStart = { x: e.clientX, y: e.clientY };
        rn.swipeFired = false;
      });
      pad.addEventListener('pointermove', e => {
        if (!rn.swipeStart) return;
        const dx = e.clientX - rn.swipeStart.x;
        const dy = e.clientY - rn.swipeStart.y;
        if (Math.abs(dx) >= 22 && Math.abs(dx) > Math.abs(dy)) {
          sendCmd(dx < 0 ? 'left' : 'right');
          rn.swipeStart = { x: e.clientX, y: e.clientY };
          rn.swipeFired = true;
        } else if (dy <= -22 && Math.abs(dy) >= Math.abs(dx)) {
          sendCmd('jump');
          rn.swipeStart = { x: e.clientX, y: e.clientY };
          rn.swipeFired = true;
        }
      });
      pad.addEventListener('pointerup', () => {
        if (!rn.swipeStart) return;
        const fired = rn.swipeFired;
        rn.swipeStart = null;
        rn.swipeFired = false;
        if (!fired) sendCmd('jump');
      });
      pad.addEventListener('pointercancel', () => {
        rn.swipeStart = null;
        rn.swipeFired = false;
      });
    }
  }

  function renderRunnerPhone(msg) {
    bindUi();
    const active = msg.phase === 'playing';
    if (active && !rn.active) Object.assign(rn, { phase: 'ready', ready: false, visualLane: 0 });
    rn.active = active;
    if (rn.active) { link.start(); motion.start(); } else motion.stop();
    showPhase();

    const myId = state.playerId;
    const myAvatar = (state.players || []).find(p => p.playerId === myId)?.avatar || '\u{26A1}';
    const avEl = document.getElementById('rnMyAvatar');
    if (avEl && SH.avatarSvg) avEl.innerHTML = SH.avatarSvg(myAvatar, { size: 38 });
    const nameEl = document.getElementById('rnMyName');
    if (nameEl) nameEl.textContent = state.name || 'Runner';
  }

  SH.registerGame('runner', {
    section: 'runnerSection',
    render: renderRunnerPhone,
    onRtcSignal(msg) {
      const sig = msg.signal;
      if (!sig) return;
      if (sig.rnEnd) {
        send({ type: 'GAME_ACTION', action: { type: 'reportRaceEnd', ...sig.rnEnd } });
        return;
      }
      if (sig.rnTv) { fromTv(sig.rnTv); return; }
      link.signal(sig);
    },
    reset() {
      Object.assign(rn, { active: false, phase: 'ready', ready: false, visualLane: 0 });
      motion.stop();
      motionOff();
      link.close();
    },
  });
})();
