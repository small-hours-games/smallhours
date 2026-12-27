// Freeze on the TV: calls DANCE! / FREEZE!, shows the room's hype (everyone's dance
// energy together), a tile per player, and drops the music while everyone is frozen.

(function () {
  let fz = null;

  const PHASE_WORD = { ready: trKey('Get ready…'), dance: trKey('DANCE!'), freeze: trKey('FREEZE!'), finished: trKey('Game over') };

  function mount() {
    const content = document.getElementById('gameContent');
    if (!content) return;
    content.innerHTML = `
      <div class="fz-tv" data-phase="ready">
        <div class="fz-tv-top">
          <span class="fz-tv-round tc-mono" id="fzTvRound"></span>
          <span class="fz-tv-time tc-mono" id="fzTvTime"></span>
        </div>
        <div class="fz-tv-word" id="fzTvWord"></div>
        <div class="fz-tv-hint" id="fzTvHint"></div>
        <div class="fz-tv-hype"><div class="fz-tv-hype-fill" id="fzTvHype"></div><span>${tr('Room hype')}</span></div>
        <div class="fz-tv-tiles" id="fzTvTiles"></div>
      </div>`;
    fz.mounted = true;
  }

  function tile(id, msg) {
    const names = state.playerNames || msg.playerNames || {};
    const av = (state.playerAvatars || {})[id];
    const avatar = av && SH.avatarSvg ? SH.avatarSvg(av) : escapeHtml(av || '🙂');
    const caught = !!msg.caught?.[id];
    const e = msg.hype?.[id] || 0;
    const status = msg.phase === 'freeze' ? (caught ? '💥 ' + tr('Moved!') : '🧊 ' + tr('Frozen')) : msg.phase === 'dance' ? '' : '';
    return `<div class="fz-tile${caught ? ' fz-caught' : ''}" data-id="${escapeHtml(id)}">
      <div class="fz-tile-av">${avatar}</div>
      <div class="fz-tile-name">${escapeHtml(names[id] || id)}</div>
      <div class="fz-tile-bar"><div style="transform:scaleX(${msg.phase === 'dance' ? e : 0})"></div></div>
      <div class="fz-tile-foot tc-mono"><span>${escapeHtml(status)}</span><b>${msg.scores?.[id] ?? 0}</b></div>
    </div>`;
  }

  function tickClock() {
    const el = document.getElementById('fzTvTime');
    if (el) el.textContent = fz?.endsAt ? `${Math.max(0, Math.ceil((fz.endsAt - performance.now()) / 1000))} s` : '';
  }

  function render(msg) {
    if (!fz) {
      fz = { mounted: false, phase: null, endsAt: null, clock: setInterval(tickClock, 250) };
    }
    if (!fz.mounted || !document.querySelector('.fz-tv')) mount();
    fz.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    if (msg.phase !== fz.phase) {
      fz.phase = msg.phase;
      SH.duckMusic?.(msg.phase === 'freeze');
    }
    const root = document.querySelector('.fz-tv');
    if (!root) return;
    root.dataset.phase = msg.phase;
    document.getElementById('fzTvWord').textContent = tr(PHASE_WORD[msg.phase] || '');
    document.getElementById('fzTvRound').textContent = msg.round ? tr('Round {n}', { n: `${msg.round} / ${msg.rounds}` }) : '';
    const caught = Object.keys(msg.caught || {}).length;
    document.getElementById('fzTvHint').textContent =
      msg.phase === 'freeze' ? (caught ? tr('{n} moved!', { n: caught }) : tr('Nobody move…'))
        : msg.phase === 'dance' ? tr('Shake it! More moving = more points')
          : msg.phase === 'ready' ? tr('Hold your phone. Dance when the music plays, freeze when it stops!') : '';
    const players = msg.players || [];
    const hype = players.length ? players.reduce((s, id) => s + (msg.hype?.[id] || 0), 0) / players.length : 0;
    document.getElementById('fzTvHype').style.transform = `scaleX(${msg.phase === 'dance' ? hype : 0})`;
    document.getElementById('fzTvTiles').innerHTML = players.map(id => tile(id, msg)).join('');
    tickClock();
  }

  SH.registerGame('freeze', {
    figures: 'portraits',
    render,
    onLeave() {
      SH.duckMusic?.(false);
      if (fz) clearInterval(fz.clock);
      fz = null;
    },
    scoreboard(msg) {
      return { roundLabel: msg.round ? tr('Round {n}', { n: `${msg.round}/${msg.rounds}` }) : '' };
    },
  });
})();
