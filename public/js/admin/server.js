// Small Hours - Admin: the server's version, the newest one on GitHub, and updating.
// SHAdmin.updateServer() asks first and is also used by the overview.
(() => {
  const { api, esc, ask, toast, count, time, every, redraw } = SHAdmin;
  const UPDATE = '/admin/api/update';
  const short = sha => (sha ? String(sha).slice(0, 7) : 'unknown');
  let stop = null;
  let waitingFrom = null;   // the build that ran when an update was asked for; null when nothing is awaited
  let waitUntil = 0;
  let finished = '';
  let reportBefore = null;   // the host's report when the update was asked for

  const people = st => `${count(st.players, 'person', 'people')} in ${count(st.rooms, 'room', 'rooms')}`;

  /** What an update does to people right now, in one sentence. */
  function effect(st) {
    if (!st.rooms && !st.players) return 'Nobody is playing, so nobody is thrown out.';
    const games = st.games ? ` ${count(st.games, 'running game', 'running games')} ${st.games === 1 ? 'ends' : 'end'}.` : '';
    return `Updating now closes ${count(st.rooms, 'room', 'rooms')} and throws out ${count(st.players, 'person', 'people')}.${games}`;
  }

  async function updateServer() {
    try {
      let st = await api(`${UPDATE}?refresh=1`);   // who is playing now, not when the page was drawn
      const newest = !st.updateAvailable && !st.latest.error;
      const question = () => ({ title: newest ? 'Restart the server?' : 'Update the server now?', danger: st.rooms > 0 || st.players > 0,
        yes: st.players ? `Update now, ${count(st.players, 'person leaves', 'people leave')}` : newest ? 'Restart now' : 'Update now', text: [
        newest && 'This server already runs the newest version. It would only restart.',
        effect(st),
        !newest && st.rooms > 0 && 'You can also wait: the server updates by itself when the last room has closed.',
        'New rooms cannot be opened until the server is back, usually within a few minutes.',
      ].filter(Boolean).join('\n\n') });
      for (let asked = -1; st.rooms + st.players > asked;) {   // more came in while the question was open: ask again
        asked = st.rooms + st.players;
        if (!await ask(question())) return;
        st = await api(UPDATE);
      }
      await api(UPDATE, { method: 'POST', body: {} });
      waitingFrom = st.running.commit || 'unknown';
      reportBefore = st.host?.at;
      waitUntil = Date.now() + 10 * 60 * 1000;
      finished = '';
      SHAdmin.go('/admin/server');
    } catch (err) {
      toast(`The update was not started: ${err.message}`, true);
    }
  }

  function state(st) {
    if (finished) return `<b class="good">${esc(finished)}</b>`;
    if (waitingFrom || st.pending) return '<b class="warn">Updating. The server restarts when the new version has been downloaded.</b>';
    if (st.host?.state === 'failed') return '<b class="bad">The last update failed.</b>';
    if (st.updateAvailable) return `<b class="warn">A new version is ready.</b> ${st.rooms ? `It is installed by itself when ${count(st.rooms, 'room has', 'rooms have')} closed.` : 'It is installed by itself within a few minutes.'}`;
    if (st.latest.error) return 'Unknown: GitHub could not be asked.';
    return '<b class="good">Up to date.</b>';
  }

  function draw(box, st) {
    const { latest, running, host } = st;
    const wait = Boolean(waitingFrom || st.pending);
    redraw(box.querySelector('[data-part=server]'), `
      <dl class="set">
        <dt>State</dt><dd><p>${state(st)}</p></dd>
        <dt>Running now</dt><dd><p>Version ${esc(running.version)} <small>build ${esc(short(running.commit))}${running.builtAt ? `, made ${esc(time(running.builtAt))}` : ''}</small></p></dd>
        <dt>Newest</dt><dd><p>${latest.error ? `Could not ask GitHub: ${esc(latest.error)}.` : `${latest.version ? `Version ${esc(latest.version)} ` : ''}<small>build ${esc(short(latest.sha))}${latest.builtAt ? `, made ${esc(time(latest.builtAt))}` : ''}</small>${latest.title ? `<br>${esc(latest.title)}` : ''}`}<br><small>This is the ${st.channel === 'dev' ? 'test server: it follows the test versions' : 'real server: it follows the released versions'} (${esc(st.channel)}).</small></p>
          <button type="button" data-do="check" data-key="check">Check again</button></dd>
        <dt>People now</dt><dd><p>${st.rooms || st.players ? `${people(st)}${st.games ? `, ${count(st.games, 'game', 'games')} being played` : ''}` : 'Nobody is playing'}</p></dd>
        <dt>Update</dt><dd><p>${esc(effect(st))}</p>
          <button type="button" data-do="update" data-key="update" class="${st.updateAvailable && !st.players ? 'go' : ''}" ${wait ? 'disabled' : ''}>${wait ? 'Updating…' : st.players ? `Update now, ${count(st.players, 'person leaves', 'people leave')}` : st.updateAvailable || latest.error ? 'Update now' : 'Restart on the newest version'}</button></dd>
        <dt>Last report</dt><dd><p>${host ? `${esc(host.message || host.state)} <small>${esc(time(host.at))}</small>` : 'The updater on the host machine has not reported anything yet.'}</p></dd>
      </dl>`);
  }

  /** After a request the server restarts: wait until it reports another build. */
  async function cameBack() {
    const v = await fetch('/api/version', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
    if (v?.commit && v.commit !== waitingFrom) {
      finished = `Updated to version ${v.version}. Load this page again to use its newest pages.`;
      waitingFrom = null;
    } else if (Date.now() > waitUntil) waitingFrom = null;
  }

  async function load(box, refresh = false) {
    const note = box.querySelector('[data-part=note]');
    try {
      if (waitingFrom) await cameBack();
      const st = await api(`${UPDATE}${refresh ? '?refresh=1' : ''}`);
      // A restart on the same build gives no new commit, only a new report.
      if (waitingFrom && ['failed', 'updated'].includes(st.host?.state) && st.host.at !== reportBefore && !st.pending) {
        waitingFrom = null;
        if (st.host.state === 'updated') finished = 'The server has restarted.';
      }
      draw(box, st);
      note.hidden = true;
    } catch (err) {
      note.hidden = false;
      note.textContent = waitingFrom ? 'The server is restarting. This page goes on by itself when it is back.' : err.message;
    }
  }

  SHAdmin.updateServer = updateServer;
  SHAdmin.updateEffect = effect;
  SHAdmin.page({
    id: 'server',
    title: 'Server',
    order: 90,
    show(box) {
      stop?.();
      box.innerHTML = `<div class="head"><h1>Server</h1></div>
        <p class="lead">The server looks for a new version every 5 minutes and installs it when no rooms are open. You only need this page when you do not want to wait.</p>
        <p class="warn" data-part="note" role="status" hidden></p>
        <div class="panel" data-part="server"><p>Loading…</p></div>`;
      box.onclick = async e => {
        const btn = e.target.closest('[data-do]');
        if (!btn) return;
        btn.disabled = true;
        if (btn.dataset.do === 'update') await updateServer();
        else {
          await load(box, true);
          toast('Asked GitHub for the newest version.');
        }
        btn.disabled = false;
      };
      stop = every(5000, () => load(box));
    },
    hide() { stop?.(); stop = null; },
  });
})();
