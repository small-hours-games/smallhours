// After Hours Runner — Phone Arcade Arrow Controller
(function () {
  'use strict';

  const rn = {
    active: false,
    bound: false,
    swipeStart: null,
    swipeFired: false,
    visualLane: 0,
    jumpTimer: null,
  };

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
    onMessage(d) {
      if (d.type === 'hud') updateHudFromTv(d);
      else if (d.type === 'haptic') {
        if (d.kind === 'hit') vibrate([35, 30, 50]);
        else if (d.kind === 'letter') vibrate([20, 20, 35]);
        else if (d.kind === 'gem') vibrate(18);
      }
    },
  });

  function sendCmd(cmd) {
    if (!rn.active) return;
    link.input({ cmd }, { rnCmd: cmd });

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
    rn.active = msg.phase === 'playing';
    if (rn.active) link.start();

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
      link.signal(sig);
    },
    reset() {
      rn.active = false;
      link.close();
    },
  });
})();
