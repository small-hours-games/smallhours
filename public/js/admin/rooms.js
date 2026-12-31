// Small Hours - Admin: the rooms that are open now, who is in them and on what, closing a room, removing a player.
// The filter is in the address (/admin/rooms?show=in_game). The search is not: it is often a name, and addresses end up in logs.
(() => {
  const { api, esc, ask, toast, count, every, redraw } = SHAdmin;
  const TABLES = '/admin/api/tables';
  const FILTERS = [['all', 'All'], ['in_game', 'Playing'], ['lobby', 'In the lobby']];
  const open = new Set();   // whose browser details are shown
  let snapshot = null;
  let paused = false;
  let filter = 'all';
  let search = '';
  let stop = null;

  function ago(ms) {
    const min = Math.floor(Math.max(0, ms) / 60000);
    if (min < 1) return 'less than a minute';
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
  }
  const clock = at => (at ? new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');

  function device(d) {
    return [d?.label, d?.os, d?.browser].filter(v => v && !v.startsWith('Unknown')).join(', ') || 'Unknown device';
  }

  function matches(table, q) {
    const of = d => [d?.label, d?.os, d?.browser, d?.raw];
    return [
      table.code, table.game?.label, table.game?.type, table.game?.phase,
      ...table.players.flatMap(p => [p.username, ...of(p.device)]),
      ...table.hosts.flatMap(h => of(h.device)),
      ...table.observers.flatMap(o => [o.username, ...of(o.device)]),
      ...table.bots.map(b => b.username),
    ].filter(Boolean).join(' ').toLowerCase().includes(q);
  }

  const wanted = tables => tables.filter(t => (filter === 'all' || (t.status === 'in_game') === (filter === 'in_game')) && matches(t, search.trim().toLowerCase()));

  function details(key, d) {
    if (!d?.raw) return ['', ''];
    const on = open.has(key);
    return [
      `<button type="button" class="link more" data-more="${esc(key)}" data-key="more-${esc(key)}" aria-expanded="${on}">${on ? 'Hide details' : 'Browser details'}</button>`,
      on ? `<div class="ua">${esc(d.raw)}</div>` : '',
    ];
  }

  function screen(name, key, d, since) {
    const [button, text] = details(key, d);
    return `<div class="person"><b>${esc(name)}</b><small class="score">${since ? `since ${clock(since)}` : ''}</small><div class="device">${esc(device(d))} ${button}</div>${text}</div>`;
  }

  function player(table, p) {
    const [button, text] = details(`${table.code}:${p.playerId}`, p.device);
    const state = [p.connected ? '<span class="good">connected</span>' : `<span class="warn">away since ${clock(p.lastSeen)}</span>`, table.status !== 'in_game' && p.ready ? 'ready' : ''].filter(Boolean).join(', ');
    return `<div class="person">
      <div><b>${esc(p.avatar || '')} ${esc(p.username)}</b><small>${state}</small></div>
      <span class="score">${count(p.sessionScore, 'point', 'points')}</span>
      <div class="device">${esc(device(p.device))} ${button}${p.connected ? `<small>last heard from ${clock(p.lastSeen)}</small>` : ''}</div>
      <button type="button" class="danger" data-kick="${esc(p.playerId)}" data-code="${esc(table.code)}" data-name="${esc(p.username)}" data-key="kick-${esc(table.code)}-${esc(p.playerId)}" aria-label="Remove ${esc(p.username)}">Remove</button>
      ${text}</div>`;
  }

  function status(t) {
    if (t.status !== 'in_game' || !t.game) return `${t.status === 'voting' ? 'Choosing topics' : 'In the lobby'}, ${t.players.filter(p => p.ready).length} of ${t.players.length} ready`;
    return [`Playing ${esc(t.game.label)}`, t.game.round && `round ${esc(t.game.round)}`, t.game.phase && `step “${esc(t.game.phase)}”`].filter(Boolean).join(', ');
  }

  function room(t) {
    return `<section class="panel room" aria-label="Room ${esc(t.code)}">
      <div class="top">
        <div><span class="code">${esc(t.code)}</span> <span class="chip ${t.status === 'in_game' ? 'mint' : ''}">${t.status === 'in_game' ? 'playing' : 'lobby'}</span>
          <p>${status(t)}</p>
          <small>Open for ${ago(snapshot.generatedAt - t.createdAt)}, last used ${t.idleMs < 60000 ? 'just now' : `${ago(t.idleMs)} ago`}, in ${t.language === 'sv' ? 'Swedish' : 'English'}</small></div>
        <button type="button" class="danger" data-close="${esc(t.code)}" data-key="close-${esc(t.code)}">Close room${t.players.length ? `, ${count(t.players.length, 'person leaves', 'people leave')}` : ''}</button>
      </div>
      <div class="people">
        ${t.players.map(p => player(t, p)).join('') || '<div class="person none mute">No players yet.</div>'}
        ${t.hosts.map((h, i) => screen(t.hosts.length > 1 ? `TV ${i + 1}` : 'TV', `tv:${t.code}:${i}`, h.device, h.connectedAt)).join('') || '<div class="person none warn">No TV is connected.</div>'}
        ${t.observers.map((o, i) => screen(o.username ? `${o.username} (watching)` : 'Somebody watching', `obs:${t.code}:${o.observerId || i}`, o.device, o.connectedAt)).join('')}
        ${t.bots.length ? `<div class="person none">Computer players: ${t.bots.map(b => esc(`${b.avatar || ''} ${b.username}`.trim())).join(', ')}</div>` : ''}
      </div>
    </section>`;
  }

  function draw(box) {
    if (!snapshot) return;
    const { summary: s, tables, generatedAt } = snapshot;
    const part = name => box.querySelector(`[data-part=${name}]`);
    part('time').textContent = `${paused ? 'Paused at' : 'Updated'} ${new Date(generatedAt).toLocaleTimeString('en-GB')}`;
    redraw(part('figs'), [
      [s.tableCount, s.tableCount === 1 ? 'room' : 'rooms', `${s.activeGameCount} playing, ${s.lobbyCount} in the lobby`],
      [s.connectedPlayerCount, s.connectedPlayerCount === 1 ? 'person connected' : 'people connected', `${s.humanPlayerCount} have a seat, ${s.botCount} computer players`],
      [s.hostDisplayCount, s.hostDisplayCount === 1 ? 'TV' : 'TVs', `${s.observerCount} watching on a phone`],
    ].map(([n, name, more]) => `<div><span class="big">${n}</span>${name}<br><small>${more}</small></div>`).join(''));
    const list = wanted(tables);
    redraw(part('rooms'), !tables.length
      ? '<div class="empty"><h2>No rooms are open</h2><p>A room shows up here as soon as somebody opens the TV page.</p><a class="btn" href="/tv" target="_blank" rel="noopener">Open a room on this screen</a></div>'
      : !list.length
        ? `<div class="empty"><h2>No room matches</h2><p>${count(tables.length, 'room is', 'rooms are')} open.</p><button type="button" data-clear>Show all rooms</button></div>`
        : list.map(room).join(''));
  }

  async function load(box) {
    const error = box.querySelector('[data-part=error]');
    try {
      snapshot = await api(TABLES);
      error.hidden = true;
      draw(box);
    } catch (err) {
      error.hidden = false;
      error.querySelector('p').textContent = `The rooms could not be loaded: ${err.message}${snapshot ? ' What you see is older.' : ''}`;
      if (!snapshot) redraw(box.querySelector('[data-part=rooms]'), '');
    }
  }

  async function act(box, question, path, done) {
    if (!await ask({ ...question, danger: true })) return;
    try {
      await api(path, { method: 'POST' });
      toast(done);
    } catch (err) {
      toast(err.status === 404 ? 'That room or person is already gone.' : err.message, true);
    }
    await load(box);
  }

  function remove(box, { kick, code, name }) {
    return act(box, { title: `Remove ${name}?`, text: `${name} is thrown out of room ${code} at once and loses the seat. Everybody else stays.`, yes: `Remove ${name}` },
      `${TABLES}/${encodeURIComponent(code)}/players/${encodeURIComponent(kick)}/kick`, `${name} is out of room ${code}.`);
  }

  async function close(box, code) {
    let now;
    try { now = await api(TABLES); } catch (err) { return toast(err.message, true); }   // who is there now, also when the page is paused
    const t = now.tables.find(x => x.code === code);
    if (!t) { toast(`Room ${code} is already closed.`); return load(box); }
    const n = t.players.length + t.observers.length + t.hosts.length;
    const who = [t.players.length && count(t.players.length, 'person', 'people'), t.observers.length && count(t.observers.length, 'person watching', 'people watching'), t.hosts.length && count(t.hosts.length, 'TV', 'TVs')].filter(Boolean).join(' and ');
    return act(box, {
      title: `Close room ${code}?`,
      text: `${who ? `${who} ${n === 1 ? 'is' : 'are'} thrown out.` : 'Nobody is in it.'}${t.game ? ` The game of ${t.game.label} ends without a winner.` : ''}`,
      yes: t.players.length ? `Close it, ${count(t.players.length, 'person leaves', 'people leave')}` : 'Close it',
    }, `${TABLES}/${encodeURIComponent(code)}/close`, `Room ${code} is closed.`);
  }

  function setSearch(box, text) {
    search = text;
    const input = box.querySelector('input');
    if (input.value !== text) input.value = text;
    draw(box);
  }

  function build(box) {
    box.innerHTML = `<div class="head"><h1>Live rooms</h1><div class="acts"><small data-part="time"></small>
        <button type="button" data-pause aria-pressed="false"></button><button type="button" data-refresh>Refresh</button></div></div>
      <div class="figs" data-part="figs"></div>
      <div class="filters"><input type="search" aria-label="Search the rooms" placeholder="Room code, name, game or phone">
        ${FILTERS.map(([id, text]) => `<button type="button" data-filter="${id}">${text}</button>`).join('')}</div>
      <div class="empty" data-part="error" role="alert" hidden><p></p><button type="button" data-refresh>Try again</button></div>
      <div data-part="rooms"><p class="mute">Loading the rooms…</p></div>`;
    box.querySelector('input').oninput = e => setSearch(box, e.target.value);
    box.onclick = e => {
      const btn = e.target.closest('button');
      const d = btn?.dataset;
      if (!d) return;
      if (d.kick) remove(box, d);
      else if (d.close) close(box, d.close);
      else if (d.filter) SHAdmin.go(`/admin/rooms${d.filter === 'all' ? '' : `?show=${d.filter}`}`, { replace: true });
      else if ('clear' in d) { setSearch(box, ''); SHAdmin.go('/admin/rooms', { replace: true }); }
      else if ('refresh' in d) load(box);
      else if ('pause' in d) { paused = !paused; follow(box); }
      else if (d.more) {
        if (!open.delete(d.more)) open.add(d.more);
        draw(box);
      }
    };
  }

  function follow(box) {
    stop?.();
    stop = null;
    const btn = box.querySelector('[data-pause]');
    btn.textContent = paused ? 'Follow again' : 'Pause';
    if (paused && snapshot) draw(box);
    else if (paused) load(box);
    else stop = every(3000, () => load(box));
  }

  SHAdmin.page({
    id: 'rooms',
    title: 'Live rooms',
    order: 20,
    show(box, { query }) {
      const fresh = !box.firstChild;
      if (fresh) build(box);
      filter = FILTERS.some(([id]) => id === query.get('show')) ? query.get('show') : 'all';
      for (const btn of box.querySelectorAll('[data-filter]')) btn.setAttribute('aria-pressed', btn.dataset.filter === filter);
      if (fresh) follow(box);
      else draw(box);
    },
    hide() { stop?.(); stop = null; paused = false; snapshot = null; search = ''; },
  });
})();
