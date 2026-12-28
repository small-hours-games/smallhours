// Doodle Dash on the phone: draw the word with a finger. The strokes go to the server
// in small batches, and the AI's guess comes back with every state.
// The drawing on screen is the phone's own; the server's copy is only taken over
// after a reconnect, so a slow answer never eats a line you just drew.

(function () {
  const SEND_MS = 350;        // batches per second stay far below the socket limit
  const MIN_STEP = 3;         // of 255: closer points are dropped
  const MAX_POINTS = 800;     // the same caps as rules.js
  const MAX_STROKES = 60;
  const MAX_BATCH_POINTS = 150;

  const dd = {
    msg: null,
    round: null,
    phase: null,
    strokes: [],     // [[x, y, …], …] 0–255
    queue: [],       // batches waiting to be sent: { start, points }
    drawing: false,
    pointerId: null, // the finger that draws the line; others are ignored
    timer: null,
    endsAt: null,
    bound: false,
  };

  const $ = id => document.getElementById(id);
  const me = () => state.playerId;
  const pointCount = () => dd.strokes.reduce((n, s) => n + s.length / 2, 0);
  const canDraw = () => dd.phase === 'draw' && !dd.msg?.solved?.[me()];

  function at(e) {
    const r = $('ddCanvas').getBoundingClientRect();
    const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
    return [clamp((e.clientX - r.left) / r.width * 255), clamp((e.clientY - r.top) / r.height * 255)];
  }

  function queuePoint(x, y, start) {
    const last = dd.queue[dd.queue.length - 1];
    if (start || !last || last.points.length >= MAX_BATCH_POINTS * 2) dd.queue.push({ start, points: [x, y] });
    else last.points.push(x, y);
  }

  function flush() {
    while (dd.queue.length) {
      const batch = dd.queue.shift();
      send({ type: 'GAME_ACTION', action: { type: 'stroke', points: batch.points, start: batch.start } });
    }
  }

  function down(e) {
    if (dd.drawing && e.pointerId !== dd.pointerId) return; // a second finger or a palm
    if (!canDraw() || dd.strokes.length >= MAX_STROKES || pointCount() >= MAX_POINTS) return;
    e.preventDefault();
    try { $('ddCanvas').setPointerCapture(e.pointerId); } catch { /* an old browser */ }
    dd.drawing = true;
    dd.pointerId = e.pointerId;
    const [x, y] = at(e);
    dd.strokes.push([x, y]);
    queuePoint(x, y, true);
    repaint();
  }

  function move(e) {
    if (!dd.drawing || e.pointerId !== dd.pointerId) return;
    e.preventDefault();
    if (!canDraw() || pointCount() >= MAX_POINTS) { up(); return; }
    const stroke = dd.strokes[dd.strokes.length - 1];
    // A fast finger gives several positions per frame: take them all for a smooth line
    const steps = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const step of steps.length ? steps : [e]) {
      const [x, y] = at(step);
      const dx = x - stroke[stroke.length - 2], dy = y - stroke[stroke.length - 1];
      if (dx * dx + dy * dy < MIN_STEP * MIN_STEP) continue;
      stroke.push(x, y);
      queuePoint(x, y, false);
    }
    repaint();
  }

  // Without an event it always ends the line
  function up(e) {
    if (!dd.drawing || (e && e.pointerId !== dd.pointerId)) return;
    dd.drawing = false;
    flush(); // the AI should see a finished line at once
  }

  function repaint() {
    const canvas = $('ddCanvas');
    if (canvas) DoodleDraw.paint(canvas, dd.strokes);
  }

  window.ddUndo = function ddUndo() {
    if (!canDraw() || !dd.strokes.length) return;
    dd.drawing = false;
    flush();
    dd.strokes.pop();
    send({ type: 'GAME_ACTION', action: { type: 'undo' } });
    repaint();
  };

  window.ddClear = function ddClear() {
    if (!canDraw() || !dd.strokes.length) return;
    dd.drawing = false;
    dd.queue = [];
    dd.strokes = [];
    send({ type: 'GAME_ACTION', action: { type: 'clear' } });
    repaint();
  };

  function tick() {
    if (dd.queue.length) flush();
    const el = $('ddTime');
    if (el) el.textContent = dd.endsAt && dd.phase === 'draw' ? `${Math.max(0, Math.ceil((dd.endsAt - performance.now()) / 1000))} s` : '—';
  }

  function paint() {
    const msg = dd.msg;
    if (!msg) return;
    const mine = msg.solved?.[me()];
    const sec = $('doodleDashSection');
    sec.dataset.phase = mine && msg.phase === 'draw' ? 'solved' : msg.phase;
    $('ddRound').textContent = msg.round ? tr('Round {n}', { n: `${msg.round}/${msg.rounds}` }) : 'Doodle Dash';
    $('ddScore').textContent = tr('{n} pts', { n: msg.scores?.[me()] ?? 0 });
    $('ddAskLabel').textContent = msg.phase === 'reveal' ? tr('It was') : tr('Draw');
    $('ddWord').textContent = tr(msg.word) || '…';
    const cover = $('ddCover');
    const says = $('ddSays');
    if (msg.phase === 'word') {
      cover.textContent = tr('Get ready…');
      says.textContent = tr('Show me: {word}', { word: tr(msg.word) });
    } else if (msg.phase === 'draw') {
      cover.textContent = mine ? `+${mine.points}` : '';
      says.textContent = mine ? tr('{word}! Got it in {s} s', { word: tr(msg.word), s: mine.seconds }) : DoodleDraw.says(msg.guesses?.[me()]);
    } else if (msg.phase === 'reveal') {
      cover.textContent = mine ? `+${mine.points}` : tr('Time’s up');
      const g = msg.guesses?.[me()];
      says.textContent = mine ? tr('{word}! Got it in {s} s', { word: tr(msg.word), s: mine.seconds })
        : g && g.chance >= 0.2 ? tr('I thought it was {word}', { word: tr(g.word) }) : tr('I could not tell what that was');
    } else {
      cover.textContent = '';
      says.textContent = '';
    }
    const off = !canDraw() || !dd.strokes.length;
    $('ddUndo').disabled = off;
    $('ddClear').disabled = off;
    repaint();
  }

  function bind() {
    if (dd.bound) return;
    const canvas = $('ddCanvas');
    if (!canvas) return;
    dd.bound = true;
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  }

  function render(msg) {
    bind();
    if (msg.round !== dd.round) {
      dd.round = msg.round;
      dd.strokes = [];
      dd.queue = [];
      dd.drawing = false;
      // After a reconnect or a reload, take the drawing back from the server. Only on
      // the first state of a round: later ones may still show lines you have erased.
      if (msg.myDrawing) dd.strokes = DoodleDraw.decode(msg.myDrawing);
    }
    if (msg.phase !== dd.phase && msg.phase === 'draw') {
      try { navigator.vibrate?.(60); } catch { /* no vibration */ }
    }
    const justSolved = msg.solved?.[me()] && !dd.msg?.solved?.[me()];
    dd.msg = msg;
    dd.phase = msg.phase;
    dd.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    if (justSolved) {
      dd.drawing = false;
      dd.queue = [];
      try { navigator.vibrate?.([40, 40, 120]); } catch { /* no vibration */ }
    }
    if (msg.phase !== 'draw') { dd.drawing = false; dd.queue = []; }
    if (!dd.timer) dd.timer = setInterval(tick, SEND_MS);
    paint();
    tick();
  }

  function option(name, value, label, picked) {
    return '<button onclick="setGameOption({ ' + name + ': ' + value + ' })" class="p-2.5 rounded-xl border-2 text-xs font-extrabold transition ' +
      (picked ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700') + '">' + label + '</button>';
  }

  SH.registerGame('doodle-dash', {
    section: 'doodleDashSection',
    render,
    redraw: paint,
    reset() {
      clearInterval(dd.timer);
      dd.timer = null;
      dd.msg = null;
      dd.round = null;
      dd.phase = null;
      dd.strokes = [];
      dd.queue = [];
      dd.drawing = false;
      dd.endsAt = null;
    },
    lobbyOptions(config) {
      const rounds = config.rounds || 6;
      const seconds = config.seconds || 20;
      return '<div class="grid grid-cols-3 gap-2">' +
        [4, 6, 8].map(n => option('rounds', n, tr('{n} rounds', { n }), rounds === n)).join('') +
        [15, 20, 30].map(n => option('seconds', n, tr('{n} s to draw', { n }), seconds === n)).join('') + '</div>';
    },
  });
})();
