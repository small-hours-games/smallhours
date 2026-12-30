// Secret Agent on the phone. The word is shown only while the card is held, and the
// agent's phone looks just like everyone else's until then, so a glance gives nothing away.

(function () {
  const sa = { msg: null, endsAt: null, timer: null, open: false, sent: null };
  const $ = id => document.getElementById(id);
  const act = action => send({ type: 'GAME_ACTION', action });
  const name = id => (id === state.playerId ? tr('You') : sa.msg?.playerNames?.[id] || tr('Player'));

  function text(msg) {
    const mine = msg.speaker === state.playerId;
    const agent = msg.myRole === 'agent';
    switch (msg.phase) {
      case 'peek': return [tr('Look at your word'), tr('Hold the card, and keep it to yourself. One of you is the agent.')];
      case 'clue': return mine
        ? [tr('Your turn!'), tr('Say one clue out loud. Not too easy, or the agent will work it out.')]
        : [tr('{name} gives a clue', { name: name(msg.speaker) }), msg.order?.[msg.turn + 1] === state.playerId ? tr('You are next. Think of a clue.') : tr('Listen closely. Does it fit the word?')];
      case 'talk': return [tr('Talk it over'), tr('Who sounded unsure? You vote in a moment.')];
      case 'vote': return [tr('Who is the agent?'), msg.myVote ? tr('You can still change your mind.') : tr('Tap the one you suspect.')];
      case 'guess': return agent
        ? [tr('You were caught!'), tr('Guess the word for 2 points.')]
        : [tr('{name} was the agent', { name: name(msg.agent) }), tr('One last chance to guess the word…')];
      case 'reveal': return [tr('The word was {word}', { word: msg.word }), msg.agent === state.playerId
        ? (!msg.caught ? tr('You got away with it!') : msg.guess === msg.word ? tr('They caught you, but you guessed the word.') : tr('They caught you.'))
        : tr(!msg.caught ? '{name} was the agent and got away!' : msg.guess === msg.word ? '{name} was caught, but guessed the word!' : '{name} was the agent.', { name: name(msg.agent) })];
      default: return [tr('Game Over'), ''];
    }
  }

  function buttons(items, chosen, action, label) {
    return `<div class="sa-choices${items.length > 6 ? ' sa-many' : ''}" role="group" aria-label="${label}">` + items.map(([value, title]) =>
      `<button type="button" class="tc-btn tc-btn-lg${value === chosen ? ' tc-active' : ''}" aria-pressed="${value === chosen}" data-${action}="${escapeHtml(value)}">${escapeHtml(title)}</button>`).join('') + '</div>';
  }

  /** My points this round, and what they were for. */
  function gain(msg) {
    const me = state.playerId, n = msg.gained?.[me] ?? 0;
    if (!n) return `<p class="sa-note">${tr('No points this round')}</p>`;
    const spotted = msg.votes?.[me] === msg.agent;
    const why = msg.agent === me ? '' : !msg.caught ? tr('You voted for the agent.')
      : spotted ? tr('The agent was caught, and you voted for them.') : tr('The agent was caught.');
    return `<p class="sa-gain">${tr('+{n} pts', { n })}</p>` + (why ? `<p class="sa-note">${why}</p>` : '');
  }

  function body(msg) {
    const plays = msg.myRole !== 'watcher';
    if (msg.phase === 'clue' && msg.speaker === state.playerId) return '<button type="button" class="tc-btn tc-btn-lg sa-main" data-done="1">' + tr('Done, next player') + '</button>';
    if (msg.phase === 'vote' && plays) return buttons(msg.players.filter(id => id !== state.playerId).map(id => [id, name(id)]), msg.myVote, 'vote', tr('Players')) +
      (msg.myVote ? `<p class="sa-note">${tr('{n} of {total} have voted', { n: msg.voted.length, total: msg.players.length })}</p>` : '');
    if (msg.phase === 'guess' && msg.agent === state.playerId) return buttons(msg.choices.map(w => [w, w]), sa.sent, 'guess', tr('Words'));
    if (msg.phase === 'reveal' && plays) return gain(msg);
    return '';
  }

  function paintCard() {
    const msg = sa.msg;
    const card = $('saCard');
    card.hidden = !['peek', 'clue', 'talk', 'vote'].includes(msg.phase);
    if (msg.myRole === 'watcher') sa.open = false;
    card.disabled = msg.myRole === 'watcher';
    card.classList.toggle('sa-open', sa.open);
    $('saTopic').textContent = tr('Topic: {name}', { name: msg.topic });
    $('saWord').textContent = !sa.open ? '• • •' : msg.myRole === 'agent' ? tr('You are the agent!') : msg.myWord;
    $('saHold').textContent = msg.myRole === 'watcher' ? tr('You join in the next game')
      : !sa.open ? tr('Hold to look') : msg.myRole === 'agent' ? tr('Blend in, and work out the word') : tr('This is the word');
  }

  function paint() {
    const msg = sa.msg;
    if (!msg) return;
    const [title, sub] = text(msg);
    $('secretAgentSection').dataset.phase = msg.phase;
    $('secretAgentSection').dataset.mine = String((msg.phase === 'clue' && msg.speaker === state.playerId) || (msg.phase === 'guess' && msg.agent === state.playerId));
    $('saRound').textContent = tr('Round {n}', { n: `${msg.round}/${msg.rounds}` });
    $('saScore').textContent = tr('{n} pts', { n: msg.scores?.[state.playerId] ?? 0 });
    $('saTitle').textContent = title;
    $('saSub').textContent = sub;
    paintCard();
    const html = body(msg);
    if ($('saBody').innerHTML !== html) $('saBody').innerHTML = html;
    tick();
  }

  function tick() {
    const el = $('saTime');
    if (!el) return;
    const left = sa.endsAt ? Math.max(0, Math.ceil((sa.endsAt - performance.now()) / 1000)) : null;
    el.textContent = left === null ? '—' : `${left} s`;
    el.classList.toggle('sa-late', left !== null && left <= 5);
  }

  function look(open) {
    if (!sa.msg || sa.open === open) return;
    sa.open = open;
    paintCard();
  }

  function bind() {
    const card = $('saCard');
    if (card.dataset.bound) return;
    card.dataset.bound = '1';
    card.addEventListener('pointerdown', e => { card.setPointerCapture?.(e.pointerId); look(true); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) card.addEventListener(type, () => look(false));
    card.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') look(true); });
    card.addEventListener('keyup', () => look(false));
    card.addEventListener('contextmenu', e => e.preventDefault());
    $('saBody').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.done) { b.disabled = true; act({ type: 'done' }); }
      else if (b.dataset.vote) act({ type: 'vote', target: b.dataset.vote });
      else if (b.dataset.guess && !sa.sent) { sa.sent = b.dataset.guess; act({ type: 'guess', word: sa.sent }); paint(); }
    });
  }

  function render(msg) {
    const prev = sa.msg;
    sa.msg = msg;
    sa.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    if (msg.phase !== 'guess') sa.sent = null;
    bind();
    if (msg.phase === 'clue' && msg.speaker === state.playerId && prev?.speaker !== msg.speaker) {
      try { navigator.vibrate?.(120); } catch {}
    }
    if (!sa.timer) sa.timer = setInterval(tick, 250);
    paint();
  }

  SH.registerGame('party-secret-agent', {
    section: 'secretAgentSection',
    render,
    redraw: paint,
    reset() {
      clearInterval(sa.timer);
      Object.assign(sa, { msg: null, endsAt: null, timer: null, open: false, sent: null });
    },
  });
})();
