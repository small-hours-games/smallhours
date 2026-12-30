// Secret Agent on the TV: whose turn it is, who has voted and, after the vote, who it was.
// The server never sends the word or the agent here before that.

(function () {
  let sa = null;

  const name = (msg, id) => escapeHtml(state.playerNames?.[id] || msg.playerNames?.[id] || tr('Player'));

  function avatar(id) {
    const av = (state.playerAvatars || {})[id];
    return av && SH.avatarSvg ? SH.avatarSvg(av) : escapeHtml(av || '🙂');
  }

  function headline(msg) {
    const who = id => name(msg, id);
    switch (msg.phase) {
      case 'peek': return [tr('Look at your phone'), tr('Everyone gets the same word, except the agent. Hold the card to look.')];
      case 'clue': return [tr('{name}, give a clue', { name: who(msg.speaker) }), tr('One clue out loud, then tap Done.')];
      case 'talk': return [tr('Who is the agent?'), tr('Talk it over. The vote starts soon.')];
      case 'vote': return [tr('Vote now'), msg.voted.length
        ? tr('{n} of {total} have voted', { n: msg.voted.length, total: msg.order.length })
        : tr('Point out the agent on your phone.')];
      case 'guess': return [tr('{name} was the agent!', { name: who(msg.agent) }), tr('Can they guess the word?')];
      default: {
        const how = !msg.caught ? '{name} got away!' : msg.guess === msg.word ? '{name} was caught, but guessed the word!' : '{name} was caught!';
        return [tr(how, { name: who(msg.agent) }), tr('The word was {word}', { word: `<b>${escapeHtml(msg.word)}</b>` })];
      }
    }
  }

  function tile(msg, id, i) {
    const done = msg.phase === 'reveal' || msg.phase === 'finished';
    const against = done ? Object.entries(msg.votes || {}).filter(([, t]) => t === id).map(([from]) => from) : [];
    const spoke = msg.phase === 'clue' && i < msg.turn;
    const mark = msg.phase === 'vote' ? (msg.voted.includes(id) ? tr('Voted') : '…') : spoke ? tr('Done') : '';
    const cls = [msg.speaker === id && 'sa-now', msg.agent === id && 'sa-agent', spoke && 'sa-spoke'].filter(Boolean).join(' ');
    return `<div class="sa-tile ${cls}">
      <div class="sa-tile-av">${avatar(id)}</div>
      <div class="sa-tile-name">${name(msg, id)}</div>
      <div class="sa-tile-foot">${done
        ? `<span>${against.length ? tr(against.length > 1 ? '{n} votes' : '1 vote', { n: against.length }) : ''}</span><b>+${msg.gained?.[id] ?? 0}</b>`
        : `<span>${mark}</span>`}</div>
    </div>`;
  }

  function tick() {
    const el = document.getElementById('saTvTime');
    if (!el) return;
    const left = sa?.endsAt ? Math.max(0, Math.ceil((sa.endsAt - performance.now()) / 1000)) : null;
    el.textContent = left ?? '';
    el.classList.toggle('sa-late', left !== null && left <= 5);
  }

  function render(msg) {
    if (!sa) sa = { endsAt: null, clock: setInterval(tick, 250) };
    sa.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    const content = document.getElementById('gameContent');
    if (!content) return;
    const [title, sub] = headline(msg);
    content.innerHTML = `
      <div class="sa-tv" data-phase="${msg.phase}">
        <div class="sa-tv-top"><span>${tr('Topic: {name}', { name: `<b>${escapeHtml(msg.topic)}</b>` })}</span><span class="sa-tv-time tc-mono" id="saTvTime"></span></div>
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
      return { roundLabel: msg.round ? tr('Round {n}', { n: `${msg.round}/${msg.rounds}` }) : '' };
    },
  });
})();
