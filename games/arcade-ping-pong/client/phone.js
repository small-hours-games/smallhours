// Small Hours Ping Pong on the phone: the phone is the racket. It sends how it is held some 60 times
// a second, tells when it strokes the ball, and is the place where the hit is heard and felt.
(function () {
  'use strict';

  const { createRacket, fromAngles, mul, about } = window.SH_PONG_RACKET;
  const audio = window.SH_PONG_AUDIO;
  const WS_POSE_MS = 90;         // without a direct line the racket still follows, less smoothly
  const TAP_MS = 350, TAP_PX = 14;

  const pp = { active: false, bound: false, aimed: false, motion: 'on', listening: false, racket: createRacket(), wsPoseAt: 0, down: null, serial: 0 };
  const el = id => document.getElementById(id);
  const text = (id, value) => { const e = el(id); if (e && e.textContent !== value) e.textContent = value; };
  const clock = () => performance.now() / 1000;
  const short = list => list.map(v => Math.round(v * 1000) / 1000);

  function vibrate(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch { /* not allowed */ } } }

  const link = SH.phoneLink({ onState() {}, onMessage: fromTv });

  function sendPose(now) {
    const r = pp.racket, pose = { type: 'racket', q: short(r.q), p: short(r.p), v: short(r.v), t: Math.round(now * 1000) / 1000 };
    if (link.isOpen()) link.stream(pose);
    else if (now * 1000 - pp.wsPoseAt > WS_POSE_MS) { pp.wsPoseAt = now * 1000; send({ type: 'RTC_SIGNAL', signal: { ppIn: pose } }); }
  }

  /** Something that must arrive exactly once. */
  function tell(payload) { link.input(payload, { ppIn: payload }); }

  function onOrient(e) {
    if (!pp.active) return;
    const now = clock(), stroke = pp.racket.orient(e, now);
    if (!pp.racket.hasPose) return;                // a computer or a phone without the sensor
    if (pp.motion === 'denied') { pp.motion = 'on'; pp.aimed = false; show(); }
    sendPose(now);
    if (stroke && pp.aimed) tell({ type: 'stroke', v: short(stroke.v), q: short(stroke.q), speed: Math.round(stroke.speed * 100) / 100 });
  }

  function onMove(e) {
    if (pp.active && pp.racket.move(e, clock()) && pp.aimed) tell({ type: 'lift' });
  }

  const motion = SH.motionAccess({
    onReady() {
      if (pp.listening) return;
      pp.listening = true;
      window.addEventListener('deviceorientation', onOrient);
      window.addEventListener('devicemotion', onMove);
    },
    onState(state) { pp.motion = state; if (state === 'denied') swipeOnly(); else show(); },
  });

  /** What the ball did to this racket: { kind, x, y, power }. */
  function fromTv(d) {
    if (d.type === 'hit') {
      audio.tock(d.power || 0, d.kind);
      vibrate(d.kind === 'edge' ? [12, 18, 12, 18, 30] : d.kind === 'tap' ? 10 : Math.round(16 + (d.power || 0) * 26));
      flash(d.x || 0, d.y || 0);
    } else if (d.type === 'rest') pp.racket.straighten();
  }

  /** x, y: where on the blade, -1..1 from its middle. */
  function flash(x, y) {
    const f = el('ppFlash'), pad = el('ppPad');
    if (!f || !f.animate) return;
    const at = `translate(${pad.clientWidth * (0.5 + x * 0.3)}px, ${pad.clientHeight * (0.38 - y * 0.24)}px)`;
    f.animate([{ transform: `${at} scale(0.35)`, opacity: 1 }, { transform: `${at} scale(1.5)`, opacity: 0 }], { duration: 260, easing: 'ease-out' });
  }

  function show() {
    const pad = el('ppPad');
    if (pad) pad.dataset.step = pp.aimed ? 'play' : 'aim';
    if (pp.motion === 'denied') { text('ppTitle', 'Swipe to swing'); text('ppHint', 'This phone gives no motion. Swipe up for topspin, down for backspin'); }
    else if (pp.motion === 'touch') { text('ppTitle', 'Tap to turn on your racket'); text('ppHint', 'Your phone asks for permission once'); }
    else if (!pp.aimed) { text('ppTitle', 'Point the phone at the TV and tap'); text('ppHint', 'Hold it like a racket, by the bottom end'); }
    else { text('ppTitle', ''); text('ppHint', 'Racket turned the wrong way? Hold still, point at the TV and tap'); }
  }

  /** No motion to read: the racket stands ready on the TV and a swipe swings it. */
  function swipeOnly() {
    pp.motion = 'denied';
    pp.aimed = true;
    tell({ type: 'aimed' });
    show();
  }

  function aim() {
    audio.wake();                                  // sound needs a touch, and this is the one
    if (pp.motion !== 'on') return;
    if (!pp.racket.hasPose) { swipeOnly(); return; }
    if (!pp.racket.aim()) return;
    pp.aimed = true;
    vibrate(20);
    audio.tock(0.2, 'tap');
    tell({ type: 'aimed' });
    show();
  }

  function bind() {
    const pad = el('ppPad');
    if (pp.bound || !pad) return;
    pp.bound = true;
    pad.addEventListener('contextmenu', e => e.preventDefault());
    pad.addEventListener('pointerdown', e => { e.preventDefault(); pp.down = { x: e.clientX, y: e.clientY, at: performance.now() }; });
    pad.addEventListener('pointercancel', () => { pp.down = null; });
    pad.addEventListener('pointerup', e => {
      const d = pp.down;
      pp.down = null;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y, ms = performance.now() - d.at, far = Math.hypot(dx, dy);
      if (far < TAP_PX && ms < TAP_MS) {
        // The hand holding the phone touches the glass too: later taps count only on a phone that
        // is held still, and not down at the grip.
        if (!pp.aimed || (pp.racket.isStill() && d.y < innerHeight * 0.68)) aim();
      } else if (pp.motion === 'denied' && far > 30) swipe(dx, dy, ms);
    });
  }

  /** For a phone without motion: the swipe is the stroke, and its slant is the face. */
  function swipe(dx, dy, ms) {
    audio.wake();
    const pace = Math.min(12, 2.5 + Math.hypot(dx, dy) / Math.max(40, ms) * 3), far = Math.hypot(dx, dy);
    const q = mul(about([0, 1, 0], -Math.max(-0.6, Math.min(0.6, dx / 220))), mul(about([0, 1, 0], Math.PI), fromAngles(0, 90, 0)));
    const v = [dx / far * pace * 0.4, -dy / far * pace * 0.5, -pace * 0.8];
    tell({ type: 'stroke', v: short(v), q: short(q), speed: Math.round(pace * 100) / 100 });
  }

  function render(msg) {
    bind();
    pp.active = msg.phase === 'playing';
    if (pp.active) { link.start(); motion.start(); } else motion.stop();
    const i = (msg.players || []).indexOf(state.playerId);
    el('ppPad')?.style.setProperty('--pp-rubber', i === 1 ? '#20242e' : '#d92b3a');
    show();
  }

  SH.registerGame('pingpong', {
    section: 'pingPongSection',
    render,
    onRtcSignal(msg) {
      const sig = msg.signal;
      if (!sig) return;
      if (sig.ppPoint) send({ type: 'GAME_ACTION', action: { type: 'reportPoint', ...sig.ppPoint } });
      else if (sig.ppOut) fromTv(sig.ppOut);
      else link.signal(sig);
    },
    reset() {
      pp.active = pp.aimed = false;
      pp.racket = createRacket();
      motion.stop();
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMove);
      pp.listening = false;
      link.close();
    },
  });
})();
