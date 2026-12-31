// Small Hours - Admin: the music of the lobby, how it behaves in an empty lobby, and what games without own songs play.
(() => {
  const { api, esc, count, redraw } = SHAdmin;
  const IDLE = '/admin/api/lobby-idle';

  async function idle(box) {
    const part = name => box.querySelector(`[data-part=${name}]`);
    const [sw, minutes, status] = [part('idle'), part('minutes'), part('idle-status')];
    const show = v => {
      sw.setAttribute('aria-checked', v.enabled);
      minutes.value = v.minutes;
    };
    async function save(enabled) {
      try {
        show(await api(IDLE, { method: 'PUT', body: { enabled, minutes: Number(minutes.value) } }));
        status.textContent = 'Saved.';
        status.className = 'good';
      } catch (err) {
        status.textContent = `Not saved: ${err.message}`;
        status.className = 'bad';
      }
    }
    const on = () => sw.getAttribute('aria-checked') === 'true';
    sw.onclick = () => save(!on());
    minutes.onchange = () => save(on());
    try {
      show(await api(IDLE));
      sw.disabled = minutes.disabled = false;
    } catch (err) {
      status.textContent = err.message;
      status.className = 'bad';
    }
  }

  /** A list that cannot be loaded says so in its own place; the rest of the page still works. */
  function songs(el, options) {
    SHAdmin.playlist(el, options).load().catch(err => {
      el.innerHTML = `<p class="bad">The songs could not be loaded: ${esc(err.message)}</p>`;
    });
  }

  SHAdmin.page({
    id: 'music',
    title: 'Music',
    order: 40,
    show(box) {
      SHAdmin.stopSong();
      box.innerHTML = `<div class="head"><h1>Music</h1></div>
        <section class="panel"><h2>In the lobby</h2><div data-part="lobby"></div></section>
        <section class="panel"><h2>When nobody does anything</h2>
          <div class="top">
            <label class="line"><span>Lower the lobby music after</span><input type="number" min="1" max="120" data-part="minutes" disabled><span>quiet minutes</span></label>
            <button type="button" class="sw" role="switch" aria-checked="false" aria-label="Lower the music in a quiet lobby" data-part="idle" disabled></button></div>
          <small>Quiet means that nobody joins, votes or chats. The music comes back when somebody does.</small> <small data-part="idle-status" role="status"></small></section>
        <section class="panel"><h2>While a game is played</h2><div data-part="shared"></div><p data-part="own" style="margin-top:16px"></p></section>`;
      const part = name => box.querySelector(`[data-part=${name}]`);
      songs(part('lobby'), {
        url: '/admin/api/lobby-music',
        note: 'What TVs play before a game starts. They go through the songs that are on, from the top, and fade between them.',
        empty: 'No songs yet, so the lobby is silent.',
      });
      idle(box);
      songs(part('shared'), {
        url: '/admin/api/game-music/_default',
        load: '/admin/api/game-music?scope=_default',
        library: true,
        note: 'The shared songs. Games with music play these when they have no songs of their own.',
        empty: 'No shared songs yet.',
        onData({ scopes = [] }) {
          const own = scopes.filter(s => s.scope !== '_default' && s.activeCount > 0);
          redraw(part('own'), own.length
            ? `Songs of their own: ${own.map(s => `<a href="/admin/games/${encodeURIComponent(s.scope)}">${esc(s.label)}</a> (${count(s.activeCount, 'song', 'songs')})`).join(', ')}. For another game, open it under <a href="/admin/games">Games</a>.`
            : 'No game has songs of its own. Open one under <a href="/admin/games">Games</a> to give it some.');
        },
      });
    },
    hide() { SHAdmin.stopSong(); },
  });
})();
