// Small Hours - Admin: for people who write programs against the server: API keys, own games, how to begin.
(() => {
  const { api, esc, ask, toast, time, redraw } = SHAdmin;
  const KEYS = '/admin/api/keys';

  const EXAMPLE = `# 1. Make a card game
curl -X POST ${location.origin}/api/v1/games \\
  -H "Authorization: Bearer sh_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({ id: 'uno-lite', kind: 'card-rules', label: 'UNO Lite', deal: { hand: 7 }, rules: { playMatch: 'suitOrRank', wildRanks: [8] } })}'

# 2. Get a shuffled deck of cards
curl -X POST ${location.origin}/api/v1/cards/deck \\
  -H "Authorization: Bearer sh_live_YOUR_KEY" \\
  -H "Content-Type: application/json" -d '{"decks":1,"aceHigh":true}'

# 3. Statistics, with a key that may read them. Also: games, questions, computer, facts, catalog, status
curl "${location.origin}/api/v1/stats/summary?from=2026-12-01&game=tennis" \\
  -H "Authorization: Bearer sh_live_YOUR_KEY"
curl "${location.origin}/api/v1/stats/questions?sort=wrongShare&min=10&format=csv" \\
  -H "Authorization: Bearer sh_live_YOUR_KEY"`;

  const row = k => `<div class="payout"><p style="flex:1 1 240px"><b>${esc(k.name)}</b> ${(k.scopes || []).includes('server:update') ? '<span class="chip sun">may update the server</span>' : ''} ${(k.scopes || []).includes('stats:read') ? '<span class="chip">may read statistics</span>' : ''}
      <br><small><code>${esc(k.prefix)}…</code> made ${esc(time(k.createdAt))}, ${k.lastUsedAt ? `last used ${esc(time(k.lastUsedAt))}` : 'never used'}</small></p>
    ${k.revokedAt ? '<span class="bad">Switched off</span>' : `<button type="button" class="danger" data-revoke="${esc(k.id)}" data-name="${esc(k.name)}" data-key="revoke-${esc(k.id)}">Switch off</button>`}</div>`;

  async function load(box) {
    const list = box.querySelector('[data-part=keys]');
    try {
      const { keys } = await api(KEYS);
      redraw(list, keys.map(row).join('') || '<p>No keys yet.</p>');
    } catch (err) {
      redraw(list, `<p class="bad">The keys could not be loaded: ${esc(err.message)}</p>`);
    }
  }

  async function create(box, form) {
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const scopes = ['games:write', 'rooms:write', 'cards:read', ...(form.update.checked ? ['server:update'] : []), ...(form.stats.checked ? ['stats:read'] : [])];
      const { secret } = await api(KEYS, { method: 'POST', body: { name: form.key.value, scopes } });
      form.reset();
      const place = box.querySelector('[data-part=new]');
      place.innerHTML = '<div class="key"><b class="good">Copy the new key now. It is not shown again.</b><code></code><button type="button" data-copy>Copy</button></div>';
      place.querySelector('code').textContent = secret;
      await load(box);
    } catch (err) {
      toast(`No key was made: ${err.message}`, true);
    }
    btn.disabled = false;
  }

  async function copy(box) {
    try {
      await navigator.clipboard.writeText(box.querySelector('.key code').textContent);
      toast('Copied.');
    } catch {
      toast('This browser does not let the page copy. Mark the key and copy it yourself.', true);
    }
  }

  async function revoke(box, { revoke: id, name }) {
    if (!await ask({ title: `Switch off ${name}?`, text: 'Programs that use this key stop working at once. A key cannot be switched on again.', yes: 'Switch it off', danger: true })) return;
    try {
      await api(`${KEYS}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast(`${name} is switched off.`);
    } catch (err) {
      toast(err.message, true);
    }
    await load(box);
  }

  SHAdmin.page({
    id: 'developers',
    title: 'Developers',
    order: 80,
    show(box) {
      box.innerHTML = `<div class="head"><h1>Developers</h1></div>
        <section class="panel"><h2>Keys for programs</h2>
          <p class="mute">A program needs a key to make games and rooms on this server.</p>
          <form class="line" style="margin:14px 0"><input name="key" aria-label="Name of the key" placeholder="Name, such as my-card-bot" required style="flex:1 1 220px">
            <label class="check"><input type="checkbox" name="stats"> May read statistics</label><label class="check"><input type="checkbox" name="update"> May update the server</label><button class="go">Make a key</button></form>
          <div data-part="new" role="status"></div><div data-part="keys"><p class="mute">Loading…</p></div></section>
        <section class="panel"><h2>Games made over the API</h2><div data-part="games"></div></section>
        <section class="panel"><h2>How to begin</h2><pre tabindex="0" aria-label="Examples">${esc(EXAMPLE)}</pre></section>`;
      const keys = box.querySelector('.panel');
      keys.onsubmit = e => { e.preventDefault(); create(box, e.target); };
      keys.onclick = e => {
        const btn = e.target.closest('button');
        if (btn?.dataset.revoke) revoke(box, btn.dataset);
        else if (btn && 'copy' in btn.dataset) copy(box);
      };
      load(box);
      SHAdmin.customGames(box.querySelector('[data-part=games]'));
    },
  });
})();
