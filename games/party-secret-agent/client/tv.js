// Secret Agent on the TV: whose turn it is, who has voted and, after the vote, who it was.
// The server never sends the word or the agent here before that.

(function () {
  let sa = null;

  const name = (msg, id) => escapeHtml(state.playerNames?.[id] || msg.playerNames?.[id] || 'Player');

  function avatar(id) {
    const av = (state.playerAvatars || {})[id];
    return av && SH.avatarSvg ? SH.avatarSvg(av) : escapeHtml(av || '🙂');
  }

  function headline(msg) {
    const who = id => name(msg, id);
    switch (msg.phase) {
      case 'peek': return ['Look at your phone', 'Everyone gets the same word, except the agent. Hold the card to look.'];
      case 'clue': return [`${who(msg.speaker)}, give a clue`, 'One clue out loud, then tap Done.'];
      case 'talk': return ['Who is the agent?', 'Talk it over. The vote starts soon.'];
      case 'vote': return ['Vote now', 'Point out the agent on your phone.'];
      case 'guess': return [`${who(msg.agent)} was the agent!`, 'Can they guess the word?'];
      default: {
        const how = !msg.caught ? 'got away!' : msg.guess === msg.word ? 'was caught, but guessed the word!' : 'was caught!';
        return [`${who(msg.agent)} ${how}`, `The word was <b>${escapeHtml(msg.word)}</b>`];
      }
    }
  }

  function tile(msg, id, i) {
    const done = msg.phase === 'reveal' || msg.phase === 'finished';
    const against = done ? Object.entries(msg.votes || {}).filter(([, t]) => t === id).map(([from]) => from) : [];
    const spoke = msg.phase === 'clue' && i < msg.turn;
    const mark = msg.phase === 'vote' ? (msg.voted.includes(id) ? 'Voted' : '…') : spoke ? 'Done' : '';
    const cls = [msg.speaker === id && 'sa-now', msg.agent === id && 'sa-agent', spoke && 'sa-spoke'].filter(Boolean).join(' ');
    return `<div class="sa-tile ${cls}">
      <div class="sa-tile-av">${avatar(id)}</div>
      <div class="sa-tile-name">${name(msg, id)}</div>
      <div class="sa-tile-foot">${done
        ? `<span>${against.length ? `${against.length} vote${against.length > 1 ? 's' : ''}` : ''}</span><b>+${msg.gained?.[id] ?? 0}</b>`
        : `<span>${mark}</span>`}</div>
    </div>`;
  }

  function tick() {
    const el = document.getElementById('saTvTime');
    if (el) el.textContent = sa?.endsAt ? `${Math.max(0, Math.ceil((sa.endsAt - performance.now()) / 1000))}` : '';
  }

  function render(msg) {
    if (!sa) sa = { endsAt: null, clock: setInterval(tick, 250) };
    sa.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    const content = document.getElementById('gameContent');
    if (!content) return;
    const [title, sub] = headline(msg);
    content.innerHTML = `
      <div class="sa-tv" data-phase="${msg.phase}">
        <div class="sa-tv-top"><span>Topic: <b>${escapeHtml(msg.topic)}</b></span><span class="sa-tv-time tc-mono" id="saTvTime"></span></div>
        <h2 class="sa-tv-title">${title}</h2>
        <p class="sa-tv-sub">${sub}</p>
        ${msg.phase === 'guess' ? `<div class="sa-tv-words">${msg.choices.map(w => `<span>${escapeHtml(w)}</span>`).join('')}</div>` : ''}
        <div class="sa-tv-tiles${msg.order.length > 8 ? ' sa-many' : ''}">${msg.order.map((id, i) => tile(msg, id, i)).join('')}</div>
      </div>`;
    tick();
  }

  SH.registerGame('party-secret-agent', {
    figures: 'portraits',
    render,
    onLeave() {
      if (sa) clearInterval(sa.clock);
      sa = null;
    },
    scoreboard(msg) {
      return { roundLabel: msg.round ? `Round ${msg.round}/${msg.rounds}` : '' };
    },
  });
})();
