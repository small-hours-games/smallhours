// Small Hours - Admin: every game, and everything about the chosen one: lobby, version, music, how it is played.
// Address: /admin/games/<id>
(() => {
  const { api, esc, toast, count, time, days, redraw } = SHAdmin;
  const A = '/admin/api';
  let games = null;       // both lists put together
  let versions = null;    // the answer about versions, for its note
  let chosen = null;

  const CATEGORY = { card: 'Card game', quiz: 'Quiz', arcade: 'Arcade', party: 'Party game', dev: 'In development' };

  /** One list: what is on this server, and what is released but not here yet. A failing version list hides nothing. */
  async function load(refresh = false) {
    const [here, released] = await Promise.all([
      api(`${A}/games`),
      api(`${A}/game-versions${refresh ? '?refresh=1' : ''}`).catch(err => ({ games: [], error: err.message, failed: true })),
    ]);
    versions = released;
    const byId = new Map(released.games.map(g => [g.id, g]));
    games = [
      ...here.builtIn.map(g => ({ ...g, release: byId.get(g.id) })),
      ...here.custom.filter(g => g.enabled).map(g => ({ ...g, custom: true })),
      ...released.games.filter(g => !here.builtIn.some(b => b.id === g.id)).map(g => ({ id: g.id, label: g.label, icon: g.icon, missing: true, release: g })),
    ];
  }

  const small = g => {
    if (g.release?.newer && !g.release.pinned) return ['new', `${g.release.newer} ready`];
    if (g.missing) return ['', 'not here'];
    return ['', g.visibleInLobby ? g.version || 'custom' : 'hidden'];
  };

  function drawList(box) {
    const shown = games.filter(g => g.visibleInLobby).length;
    box.querySelector('[data-part=count]').textContent = `${shown} of ${games.filter(g => !g.missing).length} shown in the lobby`;
    redraw(box.querySelector('.gl'), games.map(g => {
      const [tone, text] = small(g);
      const on = g.id === chosen;
      return `<a href="/admin/games/${encodeURIComponent(g.id)}" data-key="${esc(g.id)}" class="${on ? 'on' : ''}" ${on ? 'aria-current="true"' : ''}><span>${esc(g.label)}</span><small class="${tone}">${esc(text)}</small></a>`;
    }).join(''));
    const how = versions.failed ? '' : versions.auto ? 'New versions install by themselves on this server, except for games that stay on one.' : 'New versions wait here until you install them.';
    box.querySelector('[data-part=note]').textContent = [how, versions.error ? `The list of new versions could not be read: ${versions.error}.` : `Looked for new versions ${time(versions.checkedAt)}.`].join(' ');
  }

  function about(g) {
    return [
      g.custom ? 'Made over the API' : CATEGORY[g.category] || g.category,
      g.min && (g.min === g.max ? count(g.min, 'player', 'players') : `${g.min} to ${g.max} players`),
      g.folder && g.folder !== g.id ? `folder ${g.folder}, id ${g.id}` : `id ${g.id}`,
    ].filter(Boolean).join(', ');
  }

  function lobby(g) {
    const text = g.visibleInLobby ? 'Everybody can pick it' : 'Hidden from players';
    const why = g.status === 'dev' ? 'In development: hidden until you show it.' : g.defaultHidden ? 'New games are hidden until you show them.' : 'A TV that is on shows the change when its page is loaded again.';
    return `<dt>In the lobby</dt><dd><p>${text}<br><small>${why}</small></p>
      <button type="button" class="sw" role="switch" aria-checked="${Boolean(g.visibleInLobby)}" aria-label="Show ${esc(g.label)} in the lobby" data-lobby data-key="lobby"></button></dd>`;
  }

  function drawPanel(panel, g) {
    panel.innerHTML = `<h2>${esc(g.icon || '')} ${esc(g.label)}</h2><p class="mute" style="margin:-8px 0 14px">${esc(about(g))}</p>
      <dl class="set">
        ${g.missing ? '' : lobby(g)}
        ${g.release ? SHAdmin.versionPart(g.release) : g.custom ? '<dt>Version</dt><dd><p>It has none: it is changed under <a href="/admin/developers">Developers</a>.</p></dd>' : '<dt>Version</dt><dd><p>'.concat(esc(g.version || ''), ' is running</p></dd>')}
        ${g.missing ? '' : `<dt>Last 30 days</dt><dd data-part="played"><p class="mute">Loading…</p></dd>
        <dt>Music</dt><dd><p data-part="music">Loading…</p></dd>`}
      </dl>
      ${g.missing ? '' : '<div data-part="songs"></div>'}`;
    if (g.missing) return;
    played(panel.querySelector('[data-part=played]'), g);
    music(panel, g);
  }

  async function played(el, g) {
    if (g.custom) {   // their names are somebody's own, so the statistics do not know them apart
      const [id, name] = g.kind === 'quiz' ? ['own-quiz', 'quizzes'] : ['own-card-game', 'card games'];
      el.innerHTML = `<p>All ${name} that people made themselves are counted together.</p><a class="btn" href="/admin/statistics?game=${id}">Their statistics</a>`;
      return;
    }
    const { from, to } = days(30);
    const more = `<a class="btn" href="/admin/statistics?game=${encodeURIComponent(g.id)}">All statistics</a>`;
    try {
      const s = await api(`${A}/stats/summary?game=${encodeURIComponent(g.id)}&from=${from}&to=${to}`);
      el.innerHTML = s.games
        ? `<p>${count(Number(s.games), 'game', 'games')}, ${Math.max(1, Math.round(s.ms / s.games / 60000))} minutes each, ${Math.round((s.abandoned / s.games) * 100)} % abandoned</p>${more}`
        : `<p>Not played</p>${more}`;
    } catch {
      el.innerHTML = '<p class="mute">Statistics cannot be reached right now.</p>';
    }
  }

  async function music(panel, g) {
    const text = panel.querySelector('[data-part=music]');
    SHAdmin.stopSong();   // the list of the game before this one is gone
    const list = SHAdmin.playlist(panel.querySelector('[data-part=songs]'), {
      url: `${A}/game-music/${encodeURIComponent(g.id)}`,
      load: `${A}/game-music?scope=${encodeURIComponent(g.id)}`,
      library: true,
      empty: '',   // the line above says it,
      onData(data) {
        const scope = data.scopes?.find(s => s.scope === g.id);
        const own = (data.tracks || []).filter(t => t.enabled).length;
        const shared = data.effectiveTracks?.length || 0;
        text.innerHTML = scope?.musicEnabled === false
          ? 'This game plays no music, also not songs that you add here.'
          : own ? `${count(own, 'song', 'songs')} of its own while it is played`
            : `No songs of its own, so it plays the <a href="/admin/music">shared game music</a> (${count(shared, 'song', 'songs')})`;
      },
    });
    try {
      await list.load();
    } catch (err) {
      text.textContent = `The songs could not be loaded: ${err.message}`;
      panel.querySelector('[data-part=songs]').hidden = true;
    }
  }

  async function setLobby(box, sw) {
    const g = games.find(x => x.id === chosen);
    sw.disabled = true;
    try {
      const { visibleInLobby } = await api(`${A}/lobby-visibility/${encodeURIComponent(g.id)}`, { method: 'PATCH', body: { visible: !g.visibleInLobby } });
      g.visibleInLobby = visibleInLobby;
      if (!box.isConnected) return;   // another page is open; the change is made
      sw.setAttribute('aria-checked', visibleInLobby);
      sw.closest('dd').querySelector('p').firstChild.textContent = visibleInLobby ? 'Everybody can pick it' : 'Hidden from players';
      drawList(box);
    } catch (err) {
      toast(`${g.label} was not changed: ${err.message}`, true);
    }
    sw.disabled = false;
  }

  function choose(box, id, again = false) {
    const g = id ? games.find(x => x.id === id) : games[0];
    if (!g) {
      SHAdmin.stopSong();
      chosen = null;
      drawList(box);
      box.querySelector('.panel').innerHTML = `<h2>This game is not on this server</h2><p>There is no game called “${esc(id)}” here, or it is switched off under <a href="/admin/developers">Developers</a>. Choose one in the list.</p>`;
      return;
    }
    const same = chosen === g.id;
    chosen = g.id;
    drawList(box);
    const list = box.querySelector('.gl');
    const on = list.querySelector('.on');
    if (list.scrollWidth > list.clientWidth) list.scrollLeft = on.offsetLeft - list.offsetLeft - 16;
    if (!same || again) drawPanel(box.querySelector('.panel'), g);
  }

  async function reload(box, refresh) {
    await load(refresh);
    if (box.isConnected) choose(box, chosen, true);
  }

  SHAdmin.page({
    id: 'games',
    title: 'Games',
    order: 30,
    async show(box, { parts }) {
      if (games && box.querySelector('.gl')) return choose(box, parts[0]);
      box.innerHTML = '<div class="head"><h1>Games</h1></div><p class="mute">Loading the games…</p>';
      await load();
      if (!box.isConnected) return null;
      box.innerHTML = `<div class="head"><h1>Games</h1><small data-part="count"></small></div>
        <div class="top" style="margin-bottom:18px"><small data-part="note" style="flex:1 1 260px"></small><button type="button" data-check>Look for new versions</button></div>
        ${games.length ? '<div class="games"><div class="gl" role="group" aria-label="Games"></div><div class="panel"></div></div>' : '<div class="empty"><p>There are no games on this server.</p></div>'}`;
      box.onclick = async e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if ('lobby' in btn.dataset) setLobby(box, btn);
        else if (btn.dataset.versionDo) {
          if (await SHAdmin.changeVersion(btn, games.find(g => g.id === chosen).release)) {
            await reload(box).catch(err => toast(err.message, true));
            box.querySelector('[data-version-do]')?.focus({ preventScroll: true });   // the button that was pressed is another one now
          }
        } else if ('check' in btn.dataset) {
          btn.disabled = true;
          await reload(box, true).catch(err => toast(err.message, true));
          btn.disabled = false;
          toast(versions.error ? 'GitHub could not be asked.' : 'The list is up to date.', Boolean(versions.error));
        }
      };
      return games.length ? choose(box, parts[0]) : null;
    },
    hide() { SHAdmin.stopSong(); games = null; chosen = null; },
  });
})();
