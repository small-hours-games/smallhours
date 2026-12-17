// Freeze on the phone: the phone judges its own motion (FreezeMotion) and reports
// dance energy twice a second while dancing, and "moved" once if it breaks a freeze.
// Without a motion sensor the pad works instead: tap to dance, don't touch it while frozen.

(function () {
  const DANCE_REPORT_MS = 500;
  const CHECK_MS = 100;
  const PAD_TAP_ENERGY = 0.35;

  const fz = {
    meter: null,
    phase: null,
    listening: false,
    timer: null,
    lastReport: 0,
    padEnergy: 0,
    caught: false,
    msg: null,
    grav: null,
    endsAt: null,
  };

  const $ = id => document.getElementById(id);
  const t = () => performance.now();

  function onMotion(e) {
    let a = e.acceleration;
    const g = e.accelerationIncludingGravity;
    if ((!a || a.x == null) && g && g.x != null) {
      // No linear acceleration on this phone: take gravity out with a low-pass filter
      const k = 0.1;
      fz.grav = fz.grav
        ? { x: fz.grav.x + k * (g.x - fz.grav.x), y: fz.grav.y + k * (g.y - fz.grav.y), z: fz.grav.z + k * (g.z - fz.grav.z) }
        : { x: g.x, y: g.y, z: g.z };
      a = { x: g.x - fz.grav.x, y: g.y - fz.grav.y, z: g.z - fz.grav.z };
    }
    if (!a || a.x == null) return;
    fz.meter.push(a.x, a.y, a.z, t());
  }

  function listen() {
    if (fz.listening) return;
    fz.listening = true;
    window.addEventListener('devicemotion', onMotion);
  }

  window.fzEnableMotion = async function fzEnableMotion() {
    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== 'granted') { showToast?.('No motion sensor: use the pad'); return; }
      }
      $('fzEnableBtn').hidden = true;
      listen();
    } catch { /* the pad still works */ }
  };

  function energy() {
    return Math.max(fz.meter.energy(), fz.padEnergy);
  }

  function loop() {
    const now = t();
    fz.padEnergy *= 0.85;
    if (fz.phase === 'dance' && now - fz.lastReport >= DANCE_REPORT_MS) {
      fz.lastReport = now;
      send({ type: 'GAME_ACTION', action: { type: 'dance', energy: Math.round(energy() * 100) / 100 } });
    }
    if (fz.phase === 'freeze' && !fz.caught && fz.meter.moved(now)) caughtMe();
    const time = $('fzTime');
    if (time) time.textContent = fz.endsAt ? `${Math.max(0, Math.ceil((fz.endsAt - now) / 1000))} s` : '—';
    const fill = $('fzMeter');
    if (fill) fill.style.transform = `scaleX(${fz.phase === 'freeze' ? Math.min(1, fz.meter.rms() / fz.meter.options.moveThreshold) : energy()})`;
  }

  function caughtMe() {
    fz.caught = true;
    send({ type: 'GAME_ACTION', action: { type: 'moved' } });
    try { navigator.vibrate?.([80, 60, 80]); } catch {}
    paint();
  }

  function onPad(e) {
    e.preventDefault();
    if (fz.phase === 'dance') fz.padEnergy = Math.min(1, fz.padEnergy + PAD_TAP_ENERGY);
    else if (fz.phase === 'freeze' && !fz.caught && fz.meter.touched(t())) caughtMe();
  }

  function paint() {
    const msg = fz.msg;
    if (!msg) return;
    const word = $('fzWord');
    const sub = $('fzSub');
    const sec = $('freezeSection');
    sec.dataset.phase = fz.caught ? 'caught' : msg.phase;
    $('fzRound').textContent = msg.round ? `Round ${msg.round}/${msg.rounds}` : 'Freeze!';
    $('fzScore').textContent = `${msg.scores?.[state.playerId] ?? 0} pts`;
    if (msg.phase === 'ready') { word.textContent = 'Get ready'; sub.textContent = 'Hold your phone. Dance when the music plays, freeze when it stops!'; }
    else if (msg.phase === 'dance') { word.textContent = 'DANCE!'; sub.textContent = 'Move! The more you move, the more points.'; }
    else if (msg.phase === 'freeze') {
      word.textContent = fz.caught ? 'Caught!' : 'FREEZE!';
      sub.textContent = fz.caught ? 'You moved. Next round!' : 'Hold perfectly still…';
    } else { word.textContent = 'Game over'; sub.textContent = ''; }
  }

  function render(msg) {
    if (!fz.meter) fz.meter = FreezeMotion.createMeter();
    const prev = fz.phase;
    fz.msg = msg;
    fz.phase = msg.phase;
    fz.endsAt = msg.timeLeft != null ? t() + msg.timeLeft * 1000 : null;
    if (msg.phase !== prev) {
      if (msg.phase === 'freeze') {
        fz.caught = !!msg.caught?.[state.playerId];
        fz.meter.startFreeze(t());
        try { navigator.vibrate?.(200); } catch {}
      } else {
        fz.meter.stopFreeze();
        fz.caught = false;
      }
    }
    const needsTap = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
    if (needsTap && !fz.listening) $('fzEnableBtn').hidden = false;
    else listen();
    if (!fz.timer) fz.timer = setInterval(loop, CHECK_MS);
    const pad = $('fzPad');
    if (pad && !pad.dataset.bound) {
      pad.dataset.bound = '1';
      pad.addEventListener('pointerdown', onPad);
    }
    paint();
  }

  SH.registerGame('freeze', {
    section: 'freezeSection',
    render,
    redraw: paint,
    reset() {
      clearInterval(fz.timer);
      fz.timer = null;
      window.removeEventListener('devicemotion', onMotion);
      fz.listening = false;
      fz.meter = null;
      fz.phase = null;
      fz.msg = null;
      fz.caught = false;
      fz.padEnergy = 0;
      fz.grav = null;
      fz.endsAt = null;
    },
  });
})();
