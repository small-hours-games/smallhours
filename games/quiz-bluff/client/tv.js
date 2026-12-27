// Bluff Quiz on the TV: the fact with its gap, then all answers, then who fooled whom.

(function () {
  let bq = null;

  const name = (msg, id) => escapeHtml(state.playerNames?.[id] || msg.playerNames?.[id] || tr('Player'));
  const names = (msg, ids) => ids.map(id => name(msg, id)).join(', ');

  function avatar(id) {
    const av = (state.playerAvatars || {})[id];
    return av && SH.avatarSvg ? SH.avatarSvg(av) : escapeHtml(av || '🙂');
  }

  function fact(msg) {
    if (msg.phase === 'ready') return tr('Get ready to lie!');
    const [before, after] = msg.text.split('____').map(escapeHtml);
    const truth = msg.options?.find(o => o.truth);
    return `${before}<span class="bq-gap">${truth ? escapeHtml(truth.text) : '&nbsp;'}</span>${after}`;
  }

  function options(msg) {
    const open = msg.phase !== 'pick';
    const n = msg.options.length;
    const cols = n <= 4 ? n : n <= 6 ? 3 : n <= 8 ? 4 : 5;
    return `<div class="bq-tv-options${n > 8 ? ' bq-many' : ''}" style="--cols:${cols}">` + msg.options.map(o => {
      if (!open) return `<div class="bq-opt"><b>${escapeHtml(o.text)}</b></div>`;
      const by = o.truth ? tr('The truth') : o.authors.length ? tr('Lie by {names}', { names: names(msg, o.authors) }) : tr('Our own lie');
      return `<div class="bq-opt ${o.truth ? 'bq-true' : 'bq-lie'}"><b>${escapeHtml(o.text)}</b><small>${by}</small>
        <span class="bq-pickers">${o.pickedBy.map(id => `<i title="${name(msg, id)}">${avatar(id)}</i>`).join('')}</span></div>`;
    }).join('') + '</div>';
  }

  // Not during the reveal: the answers carry the players then, and the points are in the side list.
  function people(msg) {
    if (msg.phase === 'reveal' || msg.phase === 'finished') return '';
    return `<div class="bq-people">${msg.players.map(id => `<div class="bq-person${msg.done?.includes(id) ? ' bq-done' : ''}">
      <i>${avatar(id)}</i><span>${name(msg, id)}</span></div>`).join('')}</div>`;
  }

  const SUB = {
    ready: 'You get an odd but true fact with a gap. Fill it with a lie on your phone, then find the truth.',
    write: 'Write a lie on your phone. Make it sound true!',
    pick: 'Only one of these is true. Pick it on your phone.',
    reveal: 'Two points for finding the truth, one for each player your lie fooled.',
  };

  function tick() {
    const el = document.getElementById('bqTvTime');
    if (el) el.textContent = bq?.endsAt ? `${Math.max(0, Math.ceil((bq.endsAt - performance.now()) / 1000))}` : '';
  }

  function render(msg) {
    if (!bq) bq = { endsAt: null, clock: setInterval(tick, 250) };
    bq.endsAt = msg.timeLeft != null ? performance.now() + msg.timeLeft * 1000 : null;
    const content = document.getElementById('gameContent');
    if (!content) return;
    content.innerHTML = `
      <div class="bq-tv${msg.options?.length > 8 ? ' bq-full' : ''}" data-phase="${msg.phase}">
        <div class="bq-tv-top"><span>${tr(SUB[msg.phase] || '')}</span><span class="bq-tv-time tc-mono" id="bqTvTime"></span></div>
        <h2 class="bq-tv-fact">${fact(msg)}</h2>
        ${msg.options ? options(msg) : ''}
        ${people(msg)}
      </div>`;
    tick();
  }

  SH.registerGame('quiz-bluff', {
    figures: 'portraits',
    render,
    onLeave() {
      if (bq) clearInterval(bq.clock);
      bq = null;
    },
    scoreboard(msg) {
      return { roundLabel: msg.round ? tr('Round {n}', { n: `${msg.round}/${msg.rounds}` }) : '' };
    },
  });
})();
