// Bluff Quiz on the phone: write a lie, then find the truth. The text field stays in the
// page the whole game, so an update from the server never wipes what someone is typing.

(function () {
  const AUTO_SEND_MS = 1200;
  const bq = { msg: null, endsAt: null, timer: null, auto: false };
  const $ = id => document.getElementById(id);
  const act = action => send({ type: 'GAME_ACTION', action });

  function sub(msg) {
    if (msg.myPart === 'watcher') return tr('You join in the next game.');
    switch (msg.phase) {
      case 'write': return msg.myLie ? tr('Your lie: "{lie}". You can change it until time is up.', { lie: msg.myLie }) : tr('Fill the gap with a lie the others will believe.');
      case 'pick': return msg.myPick != null ? tr('You can still change your mind.') : tr('Which one is true?');
      case 'reveal': {
        const mine = msg.options[msg.myOption];
        const found = msg.options[msg.myPick]?.truth;
        const fooled = mine?.pickedBy.length || 0;
        return [found ? tr('You found the truth!') : msg.myPick == null ? tr('You did not pick.') : tr('You fell for a lie.'),
          fooled ? tr('Your lie fooled {n}.', { n: fooled }) : ''].join(' ').trim();
      }
      default: return '';
    }
  }

  function body(msg) {
    if (msg.phase === 'pick') {
      return '<div class="bq-options" role="group" aria-label="' + tr('Answers') + '">' + msg.options.map((o, i) => {
        const own = i === msg.myOption;
        return `<button type="button" class="tc-btn tc-btn-lg${msg.myPick === i ? ' tc-active' : ''}" aria-pressed="${msg.myPick === i}" data-pick="${i}"${own || msg.myPart === 'watcher' ? ' disabled' : ''}>${escapeHtml(o.text)}${own ? ' ' + tr('(yours)') : ''}</button>`;
      }).join('') + '</div>';
    }
    if (msg.phase === 'reveal') {
      const truth = msg.options.find(o => o.truth);
      return `<p class="bq-truth"><span>${tr('The truth')}</span>${escapeHtml(truth.text)}</p><p class="bq-gain">+${msg.gained?.[state.playerId] ?? 0}</p>`;
    }
    return '';
  }

  function paint() {
    const msg = bq.msg;
    if (!msg) return;
    $('bqRound').textContent = msg.round ? tr('Round {n}', { n: `${msg.round}/${msg.rounds}` }) : 'Bluff Quiz';
    $('bqScore').textContent = tr('{n} pts', { n: msg.scores?.[state.playerId] ?? 0 });
    $('bqFact').textContent = msg.phase === 'ready' ? tr('Get ready to lie!') : msg.phase === 'finished' ? tr('Game Over') : msg.text.replace('____', '______');
    $('bqSub').textContent = msg.phase === 'ready' ? tr('You get an odd but true fact with a gap. Make up an answer that fools the others.') : sub(msg);
    $('bqForm').hidden = msg.phase !== 'write' || msg.myPart === 'watcher';
    $('bqSend').textContent = msg.myLie ? tr('Change my lie') : tr('Send my lie');
    const html = body(msg);
    if (bq.html !== html) $('bqBody').innerHTML = bq.html = html;
    tick();
  }

  function sendLie() {
    const text = $('bqInput').value.trim();
    if (text && text !== bq.msg?.myLie) act({ type: 'lie', text });
    return text;
  }

  function tick() {
    const el = $('bqTime');
    if (!el) return;
    const left = bq.endsAt ? bq.endsAt - performance.now() : null;
    el.textContent = left != null ? `${Math.max(0, Math.ceil(left / 1000))} s` : '—';
    // Someone still typing when the time runs out gets their lie in.
    if (left != null && left < AUTO_SEND_MS && bq.msg?.phase === 'write' && !bq.auto) {
      bq.auto = true;
      if (!bq.msg.myLie) sendLie();
    }
  }

  function bind() {
    const form = $('bqForm');
    if (form.dataset.bound) return;
    form.dataset.bound = '1';
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (sendLie()) $('bqInput').blur();
    });
    $('bqBody').addEventListener('click', e => {
      const b = e.target.closest('[data-pick]');
      if (b && !b.disabled) act({ type: 'pick', option: Number(b.dataset.pick) });
    });
  }

  function render(msg) {
    const newRound = msg.phase === 'write' && (bq.msg?.phase !== 'write' || bq.msg.round !== msg.round);
    bq.msg = msg;
    bq.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    bind();
    if (newRound) {
      bq.auto = false;
      $('bqInput').value = msg.myLie || '';
    }
    if (!bq.timer) bq.timer = setInterval(tick, 250);
    paint();
  }

  SH.registerGame('quiz-bluff', {
    section: 'bluffQuizSection',
    render,
    redraw: paint,
    reset() {
      clearInterval(bq.timer);
      Object.assign(bq, { msg: null, endsAt: null, timer: null, auto: false });
    },
    lobbyOptions(config) {
      return '<div class="grid grid-cols-3 gap-2">' + [3, 5, 8].map(n =>
        `<button onclick="setGameOption({ rounds: ${n} })" aria-pressed="${(config.rounds || 5) === n}" class="p-2.5 rounded-xl border-2 text-xs font-extrabold transition ${
          (config.rounds || 5) === n ? 'bg-sky-50 border-sky-500 text-sky-900 shadow-sm' : 'bg-white/90 border-sky-200 text-slate-700'}">${tr('{n} rounds', { n })}</button>`).join('') + '</div>';
    },
  });
})();
