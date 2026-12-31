// Small Hours - Admin: rooms where people play for money. The only admin page with money and full Swish numbers.
// Numbers, links and sums come from SHPots (public/js/pots.js), which the host's own page uses too.
(() => {
  const { api, esc, ask, toast, every, redraw, time } = SHAdmin;
  const { MEDALS, GAME_LABEL, STATUS_LABEL, swishPayLink, formatNumber, shares, paidText } = SHPots;
  const POTS = '/admin/api/pots';
  let stop = null;
  let open = [];   // the rooms as last loaded

  const swish = (number, amount, message) => `<a class="btn" href="${esc(swishPayLink(number, amount, message))}">Open Swish</a>`;

  function player(pot, p) {
    const locked = pot.status !== 'collecting' || !p.swish;
    const text = p.paid ? (p.paidBySwish ? 'Paid (Swish)' : 'Paid') : p.saysPaid ? '<b class="warn">Says paid: check Swish</b>' : 'Not paid';
    return `<div class="payer ${p.connected ? '' : 'away'} ${p.saysPaid ? 'says' : ''}">
      <span>${esc(p.avatar)} <b>${esc(p.username)}</b>${p.connected ? '' : ' <small>away</small>'}</span>
      <span>${p.swish ? esc(p.swish) : '<small>no number yet</small>'}</span>
      <label class="check"><input type="checkbox" data-paid="${esc(p.playerId)}" data-code="${esc(pot.code)}" data-key="paid-${esc(pot.code)}-${esc(p.playerId)}" aria-label="${esc(p.username)} has paid" ${p.paid ? 'checked' : ''} ${locked ? 'disabled' : ''}> <span>${text}</span></label></div>`;
  }

  function payouts(pot) {
    const { result: r, code } = pot;
    if (!r) return '';
    const bank = pot.bankPayee && r.bank > 0 ? `<div class="payout"><span>🏦 <b>Bank share, ${r.bank} kr</b> to ${esc(formatNumber(pot.bankPayee))}</span>
      <span class="acts">${r.bankPaid ? '' : swish(pot.bankPayee, r.bank, `Smallhours ${code} bank`)}
        <button type="button" class="${r.bankPaid ? '' : 'go'}" data-bank="${esc(code)}" data-value="${r.bankPaid ? '' : '1'}" data-key="bank-${esc(code)}">${r.bankPaid ? '✓ Paid. Undo' : 'Mark as paid'}</button></span></div>` : '';
    const wins = r.results.filter(w => w.amount > 0).sort((a, b) => a.place - b.place);
    return `<h3 style="margin:18px 0 10px">The pot was ${r.pot} kr, the bank keeps ${r.bank} kr</h3>${bank}${wins.map(w => `<div class="payout">
      <span>${MEDALS[w.place - 1] || '🏅'} ${esc(w.avatar)} <b>${esc(w.username)}, ${w.amount} kr</b> to ${esc(w.swish || 'no number')}</span>
      <span class="acts">${w.swish && !w.paidOut ? swish(w.swish, w.amount, `Smallhours ${code} plats ${w.place}`) : ''}
        <button type="button" class="${w.paidOut ? '' : 'go'}" data-paidout="${esc(w.playerId)}" data-code="${esc(code)}" data-value="${w.paidOut ? '' : '1'}" data-key="out-${esc(code)}-${esc(w.playerId)}">${w.paidOut ? '✓ Paid out. Undo' : 'Mark as paid out'}</button></span></div>`).join('')}`;
  }

  function room(pot) {
    const pct = shares(pot.bankPct);
    return `<section class="panel" aria-label="Pot room ${esc(pot.code)}">
      <div class="top">
        <div><span class="code">${esc(pot.code)}</span> <span class="chip ${pot.status === 'settled' ? 'sun' : pot.status === 'running' ? 'mint' : ''}">${esc(STATUS_LABEL[pot.status] || pot.status)}</span>${pot.hosted ? ' <span class="chip sky">Made by a host, who runs it</span>' : ''}
          <p>${esc(GAME_LABEL[pot.gameType] || pot.gameType)}, ${pot.stake} kr to play, paid to ${esc(formatNumber(pot.payee))}</p>
          <small>1st ${pct[0]} %, 2nd ${pct[1]} %, 3rd ${pct[2]} %, bank ${pot.bankPct} %</small></div>
        <div class="acts"><span class="money">${pot.potSize} kr</span><a class="btn" href="/host/${encodeURIComponent(pot.code)}" target="_blank" rel="noopener">Open TV screen</a></div>
      </div>
      ${payouts(pot)}
      <div style="margin-top:16px">${pot.players.map(p => player(pot, p)).join('') || '<p class="mute">No players yet. Open the TV screen and let them join.</p>'}</div>
      <div class="top" style="margin-top:12px"><small>${esc(paidText(pot))}</small>${pot.status === 'settled' ? `<button type="button" data-round="${esc(pot.code)}" data-key="round-${esc(pot.code)}">New round, everybody pays again</button>` : ''}</div>
    </section>`;
  }

  const history = rows => (rows.length ? `<div class="scroll"><table><thead><tr><th>When</th><th>Room</th><th>Game</th><th>Stake</th><th>Pot</th><th>Bank</th><th>State</th></tr></thead><tbody>${rows.map(p => `<tr>
      <td>${esc(time(p.created_at))}</td><td>${esc(p.room_code)}</td><td>${esc(GAME_LABEL[p.game_type] || p.game_type)}</td><td>${esc(p.stake)} kr</td>
      <td>${p.pot != null ? `${esc(p.pot)} kr` : '–'}</td><td>${p.bank != null ? `${esc(p.bank)} kr` : '–'}</td><td>${esc(p.status)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">No pots yet.</p>');

  async function load(box) {
    const part = name => box.querySelector(`[data-part=${name}]`);
    try {
      const { rooms, history: old = [], defaults = {} } = await api(POTS);
      open = rooms;
      const form = part('form');
      if (!form.dataset.filled) {   // once: never over what somebody is typing
        form.dataset.filled = '1';
        if (defaults.payee && !form.payee.value) form.payee.value = defaults.payee;
        if (defaults.games?.length) form.gameType.innerHTML = defaults.games.map(id => `<option value="${esc(id)}">${esc(GAME_LABEL[id] || id)}</option>`).join('');
      }
      redraw(part('rooms'), rooms.map(room).join('') || '<div class="empty"><p>No pot rooms are open. Make one above, then open its TV screen.</p></div>');
      redraw(part('history'), history(old));
      part('error').hidden = true;
    } catch (err) {
      part('error').hidden = false;
      part('error').textContent = `The pot rooms could not be loaded: ${err.message}`;
    }
  }

  async function create(box, form) {
    const status = box.querySelector('[data-part=made]');
    const btn = form.querySelector('button');
    btn.disabled = true;
    status.textContent = 'Making the room…';
    try {
      const { gameType, stake, bankPct, payee } = form;
      const data = await api(POTS, { method: 'POST', body: { gameType: gameType.value, stake: stake.value, bankPct: bankPct.value, payee: payee.value } });
      status.innerHTML = `Room <b class="warn">${esc(data.code)}</b> is ready. <a target="_blank" rel="noopener" href="${esc(data.hostUrl)}">Open it on the TV</a>`;
      await load(box);
    } catch (err) {
      status.innerHTML = `<span class="bad">${esc(err.message)}</span>`;
    }
    btn.disabled = false;
  }

  /** Before a new round: who has not got their money yet. Their numbers go away with the round. */
  function roundQuestion(code) {
    const unpaid = (open.find(p => p.code === code)?.result?.results || []).filter(w => w.amount > 0 && !w.paidOut).map(w => `${w.username}, ${w.amount} kr`);
    return { title: 'Start a new round?', danger: unpaid.length > 0, yes: 'New round',
      text: `Everybody in room ${code} pays the stake again.${unpaid.length ? `\n\nNot marked as paid out: ${unpaid.join('; ')}. This list disappears when the new round starts.` : ''}` };
  }

  async function press(box, { bank, paidout, code, value, round }) {
    if (round && !await ask(roundQuestion(round))) return;
    // The button changes from "Mark as paid" to "Undo" under the finger: a double click must not undo.
    if (!round && !value && !await ask({ title: 'Not paid after all?', text: 'It is shown as not paid again. Make sure in Swish that no money was sent, or it is paid twice.', yes: 'Mark as not paid', danger: true })) return;
    try {
      if (bank) await api(`${POTS}/${encodeURIComponent(bank)}/bank-paid`, { method: 'POST', body: { paid: Boolean(value) } });
      else if (paidout) await api(`${POTS}/${encodeURIComponent(code)}/players/${encodeURIComponent(paidout)}/paid-out`, { method: 'POST', body: { paidOut: Boolean(value) } });
      else await api(`${POTS}/${encodeURIComponent(round)}/new-round`, { method: 'POST' });
    } catch (err) {
      toast(err.message, true);
    }
    await load(box);
  }

  async function tick(box, input) {
    try {
      await api(`${POTS}/${encodeURIComponent(input.dataset.code)}/players/${encodeURIComponent(input.dataset.paid)}/paid`, { method: 'POST', body: { paid: input.checked } });
    } catch (err) {
      input.checked = !input.checked;
      toast(`Not changed: ${err.message}`, true);
    }
    await load(box);
  }

  SHAdmin.page({
    id: 'pots',
    title: 'Pot rooms',
    order: 70,
    show(box) {
      stop?.();
      box.innerHTML = `<div class="head"><h1>Pot rooms</h1></div>
        <p class="lead">Everybody pays the stake with Swish before they get into the room. Tick off each payment when you see it in Swish; rows marked “Says paid” wait for you. The game starts with those who have paid, at least 4, when they are ready. Full Swish numbers are only shown on this page.</p>
        <section class="panel"><h2>New pot room</h2><form class="form" data-part="form">
          <label class="field">Game<select name="gameType"><option value="quiz">${GAME_LABEL.quiz}</option><option value="music-quiz">${GAME_LABEL['music-quiz']}</option></select></label>
          <label class="field">Stake, kr each<input name="stake" type="number" min="1" max="500" value="20" required></label>
          <label class="field">Bank share, %<input name="bankPct" type="number" min="0" max="5" step="0.5" value="5" required></label>
          <label class="field">Paid to (Swish number)<input name="payee" type="text" inputmode="numeric" placeholder="123 456 78 90" required></label>
          <div class="wide top"><span data-part="made" role="status"></span><button class="go">Make the room</button></div></form></section>
        <p class="bad" data-part="error" role="alert" style="margin-top:20px" hidden></p>
        <div data-part="rooms" style="margin:20px 0"><p class="mute">Loading the pot rooms…</p></div>
        <section class="panel"><h2>The last 20 pots</h2><div data-part="history"><p class="mute">Loading…</p></div></section>`;
      box.onsubmit = e => { e.preventDefault(); create(box, e.target); };
      box.onclick = e => {
        const btn = e.target.closest('[data-bank],[data-paidout],[data-round]');
        if (btn) press(box, btn.dataset);
      };
      box.onchange = e => { if (e.target.dataset.paid) tick(box, e.target); };
      stop = every(3000, () => load(box));
    },
    hide() { stop?.(); stop = null; },
  });
})();
