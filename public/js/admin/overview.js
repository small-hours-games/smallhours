// Small Hours - Admin: what needs somebody first, then how it goes.
// The first round also runs when another page is opened, for the number in the menu.
(() => {
  const { api, esc, toast, count, every, redraw, days, badge } = SHAdmin;
  const A = '/admin/api';
  let stop = null;

  const row = (text, small, button = '') => `<div><p><b>${text}</b>${small ? `<br><small>${small}</small>` : ''}</p>${button}</div>`;
  const link = (href, text) => `<a class="btn" href="${esc(href)}">${text}</a>`;

  function gameRows({ games = [] }) {
    const ready = games.filter(g => g.newer && !g.pinned);
    if (ready.length > 3) {
      return [row(`${ready.length} games have a new version ready to install.`, esc(ready.map(g => `${g.label} ${g.newer}`).join(', ')), link('/admin/games', 'Look at them'))];
    }
    return ready.map(g => row(
      `${esc(g.label)} ${esc(g.newer)} is ready to install.`,
      g.active ? `Nobody is thrown out: running games finish on ${esc(g.active)}.` : 'It is a new game on this server.',
      `<button type="button" class="go" data-install="${esc(g.id)}" data-version="${esc(g.newer)}" data-name="${esc(g.label)}" data-key="i-${esc(g.id)}">Install</button>`));
  }

  function serverRows(st) {
    const rows = [];
    if (st.pending) return [row('The server is being updated.', 'It restarts when the new version has been downloaded.', link('/admin/server', 'Follow it'))];
    if (st.host?.state === 'failed') rows.push(row('The last server update failed.', esc(st.host.message || ''), link('/admin/server', 'Look at it')));
    if (st.updateAvailable) {
      const button = `<button type="button" data-update data-key="update">Update now${st.players ? `, ${count(st.players, 'person leaves', 'people leave')}` : ''}</button>`;
      rows.push(st.rooms
        ? row(`A server update is waiting for ${count(st.rooms, 'room', 'rooms')} to close.`, esc(SHAdmin.updateEffect(st)), button)
        : row('A server update is ready.', 'Nobody is playing, so it is installed by itself within a few minutes.', button));
    }
    return rows;
  }

  function voiceRows(st) {
    const text = { basic: 'The quiz reads with the simple backup voice.', none: 'The quiz has no voice.' }[st.voice];
    return text ? [row(text, esc(st.problem || ''), link('/admin/quiz', 'Look at it'))] : [];
  }

  /** Rooms a host made are the host's to look after, so they are not listed. */
  function potRows({ rooms = [] }) {
    return rooms.filter(pot => !pot.hosted).flatMap(pot => {
      const says = pot.players.filter(p => p.saysPaid).length;
      const wins = pot.result?.results.filter(r => r.amount > 0 && !r.paidOut).length || 0;
      return [
        says && row(`Pot room ${esc(pot.code)}: ${count(says, 'player says', 'players say')} the stake is paid.`, 'They get in when you have seen the money in Swish.', link('/admin/pots', 'Tick them off')),
        wins && row(`Pot room ${esc(pot.code)}: ${count(wins, 'winner is', 'winners are')} waiting for the money.`, '', link('/admin/pots', 'Pay out')),
      ].filter(Boolean);
    });
  }

  const PARTS = [
    ['game-versions', 'the game versions', gameRows],
    ['update', 'the server version', serverRows],
    ['voice', 'the quiz voice', voiceRows],
    ['pots', 'the pot rooms', potRows],
  ];

  /** { rows: what needs somebody, unknown: what could not be asked }, and the number in the menu. */
  async function needs() {
    const answers = await Promise.allSettled(PARTS.map(([path]) => api(`${A}/${path}`)));
    const rows = [];
    const unknown = [];
    answers.forEach((a, i) => (a.status === 'fulfilled' ? rows.push(...PARTS[i][2](a.value)) : unknown.push(PARTS[i][1])));
    badge('overview', rows.length);
    return { rows, unknown };
  }

  function drawNeeds(el, { rows, unknown }) {
    const missing = unknown.length ? row(`Could not ask about ${esc(unknown.join(' and '))}.`, 'It is tried again in a moment.') : '';
    redraw(el, rows.length || missing ? `<div class="need">${rows.join('')}${missing}</div>` : '<p class="good"><b>All is well: nothing needs you.</b></p>');
  }

  function drawNow(el, s) {
    redraw(el, `
      <a href="/admin/rooms"><span class="big">${s.tableCount}</span>${Number(s.tableCount) === 1 ? 'room' : 'rooms'} open now</a>
      <a href="/admin/rooms"><span class="big">${s.connectedPlayerCount}</span>${Number(s.connectedPlayerCount) === 1 ? 'person' : 'people'} in them</a>
      <a href="/admin/rooms?show=in_game"><span class="big">${s.activeGameCount}</span>${Number(s.activeGameCount) === 1 ? 'game' : 'games'} being played</a>`);
  }

  function change(now, before) {
    if (!before) return '';
    const d = now - before;
    return `<span class="${d < 0 ? 'bad' : 'good'}">${d < 0 ? '−' : '+'}${Math.abs(d)}</span> against the 7 days before`;
  }

  /** `days` from the service may leave out days without games. */
  function perDay(list, { from }) {
    const got = new Map(list.map(d => [d.day, d.games]));
    return Array.from({ length: 14 }, (_, i) => {
      const day = new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10);
      return { day, games: got.get(day) || 0 };
    });
  }

  const dayName = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  async function statistics(el) {
    try {
      const [week, two] = [days(7), days(14)];
      const [w, t] = await Promise.all([week, two].map(p => api(`${A}/stats/summary?from=${p.from}&to=${p.to}`)));
      const list = perDay(t.days || [], two);
      const most = Math.max(1, ...list.map(d => d.games));
      const top = [...(w.byGame || [])].sort((a, b) => b.games - a.games).slice(0, 10);
      const names = new Map((await api(`${A}/games`).catch(() => ({ builtIn: [] }))).builtIn.map(g => [g.id, g.label]));
      const inWeek = `from=${week.from}&to=${week.to}`;
      el.innerHTML = `
        <div class="figs">
          <a href="/admin/statistics?${inWeek}"><span class="big">${Number(w.games)}</span>games in 7 days ${change(w.games, w.before?.games)}</a>
          <a href="/admin/statistics?${inWeek}"><span class="big">${w.games ? Math.round((w.abandoned / w.games) * 100) : 0} %</span>stopped before the end</a>
        </div>
        <div class="two">
          <div class="panel"><h2>Games a day</h2>
            <div class="cols">${list.map(d => { const text = `${dayName(d.day)}: ${count(d.games, 'game', 'games')}`; return `<a href="/admin/statistics?from=${d.day}&to=${d.day}" title="${text}" aria-label="${text}"><b style="height:${(d.games / most) * 100}%"></b></a>`; }).join('')}</div>
            <div class="ax"><span>${dayName(two.from)}</span><span>most in a day: ${Math.max(...list.map(d => d.games))}</span><span>${dayName(two.to)}</span></div>
          </div>
          <div class="panel"><h2>Played most, last 7 days</h2>
            ${top.map(g => `<div class="row"><a href="/admin/statistics?game=${encodeURIComponent(g.game)}">${esc(names.get(g.game) || g.game)}</a><span class="bar"><i style="width:${(g.games / top[0].games) * 100}%"></i></span><em>${count(Number(g.games), 'game', 'games')}</em></div>`).join('') || '<p class="mute">No games in the last 7 days.</p>'}
          </div>
        </div>`;
    } catch (err) {
      el.innerHTML = `<p class="mute">Statistics cannot be shown right now. ${esc(err.message)}</p>`;
    }
  }

  async function install(btn, again) {
    const { install: id, version, name } = btn.dataset;
    btn.disabled = true;
    btn.textContent = 'Installing…';
    try {
      await api(`${A}/game-versions/${encodeURIComponent(id)}/install`, { method: 'POST', body: { version } });
      toast(`${name} ${version} is installed. New games use it.`);
    } catch (err) {
      toast(`${name} was not changed: ${err.message}`, true);
    }
    await again();
    btn.textContent = 'Install';   // still there only when it failed
    btn.disabled = false;
  }

  SHAdmin.page({
    id: 'overview',
    title: 'Overview',
    order: 10,
    show(box) {
      stop?.();
      const now = new Date().toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      box.innerHTML = `<div class="head"><h1>Overview</h1><small>${esc(now)}</small></div>
        <div data-part="needs"><p class="mute">Looking for anything that needs you…</p></div>
        <div class="figs" data-part="now"></div>
        <div data-part="stats"><p class="mute">Loading statistics…</p></div>`;
      const part = name => box.querySelector(`[data-part=${name}]`);
      const look = async () => {
        const [need, tables] = await Promise.all([needs(), api(`${A}/tables`).catch(() => null)]);
        drawNeeds(part('needs'), need);
        if (tables) drawNow(part('now'), tables.summary);
        else redraw(part('now'), '<p class="mute">The rooms cannot be counted right now.</p>');
      };
      box.onclick = e => {
        const btn = e.target.closest('button');
        if (btn?.dataset.install) install(btn, look);
        else if (btn && 'update' in btn.dataset) SHAdmin.updateServer();
      };
      stop = every(10000, look);
      statistics(part('stats'));
    },
    hide() { stop?.(); stop = null; },
  });

  if (!/^\/admin(\/overview)?\/?$/.test(location.pathname)) needs();
})();
