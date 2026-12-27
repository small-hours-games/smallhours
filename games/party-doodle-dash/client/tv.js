// Doodle Dash on the TV: the word, the clock, and every player's drawing as it grows,
// with what the AI thinks it is. A drawing is only painted again when it changed.

(function () {
  let dd = null;

  function mount() {
    const content = document.getElementById('gameContent');
    if (!content) return;
    content.innerHTML = `
      <div class="dd-tv" data-phase="word">
        <div class="dd-tv-top">
          <span class="dd-tv-round tc-mono" id="ddTvRound"></span>
          <div class="dd-tv-ask"><span id="ddTvLabel"></span><b id="ddTvWord"></b></div>
          <span class="dd-tv-time tc-mono" id="ddTvTime"></span>
        </div>
        <div class="dd-tv-clock"><div id="ddTvClock"></div></div>
        <div class="dd-tv-grid" id="ddTvGrid"></div>
        <div class="dd-tv-credit">${tr("The AI learned to guess from Google's Quick, Draw! dataset (CC BY 4.0)")}</div>
      </div>`;
    dd.cards = {};
  }

  function card(id) {
    const el = document.createElement('div');
    el.className = 'dd-card';
    el.innerHTML = `
      <div class="dd-card-head"><span class="dd-card-av"></span><span class="dd-card-name"></span><b class="dd-card-score tc-mono"></b></div>
      <div class="dd-card-paper"><canvas></canvas><div class="dd-card-stamp"></div></div>
      <div class="dd-card-says"><span class="dd-ai-who">AI</span><span class="dd-card-guess"></span></div>`;
    const av = (state.playerAvatars || {})[id];
    const avatar = el.querySelector('.dd-card-av');
    if (av && SH.avatarSvg) avatar.innerHTML = SH.avatarSvg(av);
    else avatar.textContent = av || '🙂';
    return { el, canvas: el.querySelector('canvas'), drawn: null };
  }

  function tickClock() {
    if (!dd) return;
    const left = dd.endsAt ? Math.max(0, dd.endsAt - performance.now()) : 0;
    const time = document.getElementById('ddTvTime');
    const bar = document.getElementById('ddTvClock');
    const drawing = dd.phase === 'draw';
    if (time) time.textContent = drawing ? `${Math.ceil(left / 1000)} s` : '';
    if (bar) bar.style.transform = `scaleX(${drawing && dd.total ? Math.min(1, left / dd.total) : 0})`;
  }

  function render(msg) {
    if (!dd) dd = { cards: {}, phase: null, endsAt: null, total: 0, clock: setInterval(tickClock, 200) };
    if (!document.querySelector('.dd-tv')) mount();
    const root = document.querySelector('.dd-tv');
    if (!root) return;
    dd.phase = msg.phase;
    dd.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    dd.total = (msg.timeTotal || 0) * 1000;
    root.dataset.phase = msg.phase;
    root.dataset.count = Math.min(8, (msg.players || []).length);
    document.getElementById('ddTvRound').textContent = msg.round ? tr('Round {n}', { n: `${msg.round} / ${msg.rounds}` }) : '';
    document.getElementById('ddTvLabel').textContent = msg.phase === 'reveal' ? tr('It was') : msg.phase === 'word' ? tr('Get ready to draw') : tr('Draw');
    document.getElementById('ddTvWord').textContent = tr(msg.word || '');

    const names = state.playerNames || msg.playerNames || {};
    const grid = document.getElementById('ddTvGrid');
    for (const id of msg.players || []) {
      let c = dd.cards[id];
      if (!c) {
        c = dd.cards[id] = card(id);
        grid.appendChild(c.el);
      }
      const solved = msg.solved?.[id];
      const guess = msg.guesses?.[id];
      c.el.classList.toggle('dd-solved', !!solved);
      c.el.classList.toggle('dd-missed', msg.phase === 'reveal' && !solved);
      c.el.querySelector('.dd-card-name').textContent = names[id] || id;
      c.el.querySelector('.dd-card-score').textContent = msg.scores?.[id] ?? 0;
      c.el.querySelector('.dd-card-stamp').textContent = solved ? `+${solved.points}` : '';
      c.el.querySelector('.dd-card-guess').textContent = solved ? `${tr(msg.word)}! ${solved.seconds} s`
        : msg.phase === 'reveal' ? (guess && guess.chance >= 0.2 ? `${tr(guess.word)}?` : tr('No idea'))
          : DoodleDraw.says(guess);
      const text = msg.drawings?.[id] || '';
      if (text !== c.drawn || c.canvas.width < 2) {
        c.drawn = text;
        DoodleDraw.paint(c.canvas, DoodleDraw.decode(text));
      }
    }
    tickClock();
  }

  SH.registerGame('doodle-dash', {
    figures: 'portraits',
    render,
    onLeave() {
      if (dd) clearInterval(dd.clock);
      dd = null;
    },
    scoreboard(msg) {
      return { roundLabel: msg.round ? tr('Round {n}', { n: `${msg.round}/${msg.rounds}` }) : '' };
    },
  });
})();
