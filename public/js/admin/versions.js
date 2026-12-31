// Small Hours - Admin: the version of one game: install, use another one, stay on one, follow the newest.
//   SHAdmin.versionPart(game)            the html for the Games page (game: one of /admin/api/game-versions)
//   SHAdmin.changeVersion(btn, game)     does what a button in it says; true when something changed
(() => {
  const { api, esc, toast } = SHAdmin;

  /** The other versions a game can switch to, newest first: { version, hint, install }. */
  function versionChoices(g) {
    const here = new Set([...g.installed, g.bundled].filter(Boolean));
    const all = new Map(g.available.filter(v => !v.misfit && !here.has(v.version)).map(v => [v.version, { version: v.version, hint: 'is downloaded first', install: true }]));
    for (const version of here) all.set(version, { version, hint: version === g.bundled ? 'came with the server' : 'already here', install: false });
    all.delete(g.active);
    // The server says which released version is newer than the one that runs. Nothing newer: every choice is a step back.
    if (all.has(g.newer)) all.get(g.newer).newest = true;
    const order = [...new Set([...g.available.map(v => v.version), ...g.installed, g.bundled])];
    return order.filter(v => all.has(v)).map(v => all.get(v));
  }

  function versionPart(g) {
    const others = versionChoices(g).filter(c => c.version !== g.newer);
    const newest = g.available[0];
    const here = g.active && (g.installed.includes(g.active) || g.bundled === g.active);
    const running = !g.active ? 'Not on this server yet'
      : `${esc(g.active)} is running${g.newer ? `, <b class="warn">${esc(g.newer)} is ready</b>` : newest?.version === g.active ? ', the newest' : ''}`;
    const notes = [
      g.pinned && `It stays on ${esc(g.pinned)}, also when a newer one comes.`,
      g.inMemory > 1 && `${g.inMemory} versions are in use: games that had begun finish on the older one.`,
      ...g.problems.map(p => `<span class="warn">${esc(p.version)} does not work here: ${esc(p.error)}</span>`),
      newest?.misfit && newest.version !== g.active && `<span class="warn">${esc(newest.version)} ${esc(newest.misfit)}</span>`,
    ].filter(Boolean);
    return `<dt>Version</dt><dd><p>${running}<br><small>${notes.join('<br>') || 'A change throws nobody out: games that have begun finish on the version they began with.'}</small></p>
        <span class="acts">
          ${g.pinned ? '<button type="button" data-version-do="unpin" data-key="unpin">Follow the newest again</button>'
            : here ? `<button type="button" data-version-do="pin" data-version="${esc(g.active)}" data-key="pin">Stay on ${esc(g.active)}</button>` : ''}
          ${g.newer ? `<button type="button" class="go" data-version-do="install" data-version="${esc(g.newer)}" data-key="install">Install ${esc(g.newer)}</button>` : ''}
        </span></dd>
      ${others.length ? `<dt>Other versions</dt><dd><p>Choose one if this one gives trouble. The game then stays on it until you follow the newest again.</p>
        <span class="acts"><select data-part="other" aria-label="Another version">${others.map(c => `<option value="${esc(c.version)}">${esc(c.version)}, ${c.hint}</option>`).join('')}</select>
        <button type="button" data-version-do="use" data-key="use">Use it</button></span></dd>` : ''}`;
  }

  async function changeVersion(btn, g) {
    const what = btn.dataset.versionDo;
    const version = what === 'use' ? btn.parentElement.querySelector('select').value : btn.dataset.version;
    const choice = versionChoices(g).find(c => c.version === version);
    const url = `/admin/api/game-versions/${encodeURIComponent(g.id)}`;
    btn.disabled = true;
    try {
      let result;
      if (what === 'unpin') result = await api(`${url}/pin`, { method: 'DELETE' });
      else {
        const newest = what === 'install' || choice?.newest;
        if (newest || choice?.install) result = await api(`${url}/install`, { method: 'POST', body: { version } });
        // Going back to an older version is a choice to stay there. The newest one is not pinned, or the next would never come.
        if (!newest) result = await api(`${url}/pin`, { method: 'PUT', body: { version } });
      }
      toast(what === 'pin' ? `${g.label} stays on ${result.version}.` : `${g.label} now runs ${result.version}.`);
      return true;
    } catch (err) {
      toast(`${g.label} was not changed: ${err.message}`, true);
      return false;
    } finally {
      btn.disabled = false;
    }
  }

  Object.assign(SHAdmin, { versionChoices, versionPart, changeVersion });
})();
