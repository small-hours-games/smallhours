// The TV app and the remote control, for a host screen opened with ?tv=1.
//
// - A small menu that the remote's arrows and OK reach: sound, and ending the game that is on.
//   Phones stay the controllers; whoever holds the remote is nobody special.
// - Keeps the TV awake while people play, and lets it sleep when the lobby is left alone.
// - Goes quiet the moment the app is left with Home.
// - Tells a downloaded app (not one from Google Play, which updates itself) about a new version.
//
// The Android app (android-tv/) offers window.SHTv: info() and keepAwake(on). Versions up to 1.5
// have none of it, and a TV browser never does, so everything here must work without it.

(function (root) {
  const SH = root.SH = root.SH || {};

  const MENU_MS = 8000;             // the menu closes itself
  const EMPTY_MS = 10 * 60 * 1000;  // an empty lobby may sleep after this
  const QUIET_MS = 30 * 60 * 1000;  // so may one where people are connected but nothing happens
  const DOWNLOAD = 'smallhours.se/download/smallhours-tv.apk';

  /** Should the TV stay awake? Always during a game; in the lobby for a while after the last sign of life. */
  function tvAwake({ playing, players, idleMs }) {
    return playing || idleMs < (players > 0 ? QUIET_MS : EMPTY_MS);
  }

  /** What the installed app says about itself; null outside the app. */
  function tvAppInfo(bridge, userAgent) {
    if (bridge?.info) {
      try { return JSON.parse(bridge.info()); } catch { return null; }
    }
    // An Android web view without the bridge: a TV app from before 2.0.
    return /; wv\)/.test(userAgent || '') ? { versionCode: 0, versionName: '1', source: 'download' } : null;
  }

  function tvNeedsUpdate(info, latest) {
    return !!info && info.source !== 'play' && Number(latest?.versionCode) > Number(info.versionCode);
  }

  /**
   * @param {object} host
   *   muted(), toggleMute(), setQuiet(on), playing(), canEndGame(), endGame(), arrowsBusy(),
   *   settings (SH.createSettings; may be missing)
   */
  function createTvApp(host, { doc = root.document, bridge = root.SHTv, now = Date.now } = {}) {
    const info = tvAppInfo(bridge, root.navigator?.userAgent);
    let lastLife = now();
    let players = 0;
    let awake = null;
    let bar = null;
    let keys = [];      // its buttons, left to right
    let closing = 0;
    let policy = null;
    let sure = false;   // "End game" was pressed once

    // --- Awake or asleep ---
    function checkAwake() {
      const next = tvAwake({ playing: host.playing(), players, idleMs: now() - lastLife });
      if (next === awake) return;
      awake = next;
      try { bridge?.keepAwake?.(next); } catch { /* an app without it stays awake */ }
    }
    function life(count) {
      lastLife = now();
      if (typeof count === 'number') players = count;
      checkAwake();
    }

    // --- The menu ---
    function add(parent, tag, className) {
      const el = doc.createElement(tag);
      el.className = className;
      parent.appendChild(el);
      return el;
    }
    const find = what => keys.find(b => b.dataset.do === what);
    function label() {
      find('sound').textContent = host.muted() ? tr('🔇 Sound is off') : tr('🔊 Sound is on');
      const end = find('end');
      if (end) {
        end.textContent = sure ? tr('Press OK again to end it') : tr('⏹ End the game');
        end.classList.toggle('is-sure', sure);
      }
    }
    function stayOpen() {
      clearTimeout(closing);
      closing = setTimeout(close, MENU_MS);
    }
    function open() {
      close();
      bar = doc.createElement('div');
      bar.className = 'tv-menu';
      bar.setAttribute('role', 'dialog');
      bar.setAttribute('aria-label', tr('TV menu'));
      const row = add(bar, 'div', 'tv-menu-row');
      keys = [];
      for (const what of ['sound', ...(host.settings ? ['settings'] : []), ...(host.canEndGame() ? ['end'] : []), 'privacy', 'close']) {
        const button = add(row, 'button', '');
        button.type = 'button';
        button.dataset.do = what;
        button.textContent = what === 'privacy' ? tr('Privacy policy') : what === 'settings' ? tr('⚙ Settings') : tr('Close');
        button.addEventListener('click', () => press(what));
        keys.push(button);
      }
      const version = info?.versionCode ? ' · app ' + info.versionName : '';
      add(bar, 'p', '').textContent = tr('Everything else happens on the phones') + ' · smallhours.se/privacy' + version;
      doc.body.appendChild(bar);
      label();
      keys[0].focus();
      stayOpen();
    }
    function close() {
      clearTimeout(closing);
      sure = false;
      if (!bar) return false;
      bar.remove();
      bar = null;
      return true;
    }
    function press(what) {
      stayOpen();
      if (what === 'close') { close(); return; }
      if (what === 'settings') { close(); host.settings.open(); return; }
      if (what === 'privacy') { close(); showPolicy(); return; }
      if (what === 'sound') { host.toggleMute(); sure = false; }
      if (what === 'end') {
        if (sure) { close(); host.endGame(); return; }
        sure = true;
      }
      label();
    }
    // The policy to read on the TV: Google Play wants it inside the app as well. Up and down scroll it.
    async function showPolicy() {
      policy = doc.createElement('div');
      policy.className = 'tv-policy';
      doc.body.appendChild(policy);
      const mine = policy;
      try {
        const page = new root.DOMParser().parseFromString(await (await fetch('/privacy')).text(), 'text/html');
        for (const link of page.querySelectorAll('main a')) link.removeAttribute('href');   // a TV has nowhere to go
        mine.appendChild(doc.importNode(page.querySelector('main'), true));
      } catch {
        mine.textContent = tr('Read it on your phone: smallhours.se/privacy');
      }
    }
    function closePolicy() {
      if (!policy) return false;
      policy.remove();
      policy = null;
      return true;
    }
    function move(step) {
      const all = keys;
      const at = all.indexOf(doc.activeElement);
      all[Math.max(0, Math.min(all.length - 1, at + step))].focus();
      sure = false;
      label();
      stayOpen();
    }

    /** The remote's Menu button: opens the menu, or closes what is open. */
    function menu() {
      life();
      if (!closePolicy() && !host.settings?.close() && !close()) open();
    }

    function onKey(e) {
      life();
      if (e.key === 'MediaPlayPause' || e.key === 'MediaPlay' || e.key === 'MediaPause') {
        e.preventDefault();
        if (!e.repeat) { host.toggleMute(); if (bar) label(); }
        return;
      }
      const ok = e.key === 'Enter' || e.key === ' ';
      const sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      const upDown = e.key === 'ArrowUp' || e.key === 'ArrowDown';
      if (policy) {
        e.preventDefault();
        e.stopPropagation();
        if (upDown) policy.scrollTop += (e.key === 'ArrowDown' ? 0.6 : -0.6) * policy.clientHeight;
        else if (!e.repeat && (ok || e.key === 'Escape')) closePolicy();
        return;
      }
      // The settings dialog is open: the arrows move in it, OK presses its button.
      if (host.settings?.isOpen()) {
        if (host.settings.key(e)) { e.stopPropagation(); return; }
        if (ok) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) doc.activeElement?.click();
        }
        return;
      }
      if (!bar) {
        // Up and down set the sound delay while the lobby show plays.
        if (!(ok || sideways || e.key === 'ContextMenu' || (upDown && !host.arrowsBusy()))) return;
        e.preventDefault();
        if (upDown) e.stopPropagation();
        if (!e.repeat) open();
        return;
      }
      if (!(ok || sideways || upDown || e.key === 'Escape')) return;
      e.preventDefault();
      if (upDown) e.stopPropagation();   // not the sound delay as well
      if (e.key === 'Escape') close();
      else if (sideways) move(e.key === 'ArrowLeft' ? -1 : 1);
      else if (upDown) stayOpen();
      else if (!e.repeat) (keys.find(b => b === doc.activeElement) || keys[0]).click();
    }

    // --- A newer app to download ---
    async function checkUpdate(fetchJson) {
      if (!info || info.source === 'play') return;
      let latest = null;
      try { latest = await fetchJson(); } catch { return; }
      if (!tvNeedsUpdate(info, latest) || doc.getElementById('tvUpdate')) return;
      // In the join panel, in place of its last line: the only spot where it covers nothing.
      const note = doc.querySelector('.invite-foot');
      if (!note) return;
      note.id = 'tvUpdate';
      root.SH.say(note, 'New TV app {version}: open {address} in Downloader', { version: latest.versionName, address: DOWNLOAD });
    }

    function start() {
      doc.addEventListener('keydown', onKey, true);
      doc.addEventListener('visibilitychange', () => {
        const hidden = doc.visibilityState === 'hidden';
        host.setQuiet(hidden);
        if (hidden) { close(); closePolicy(); } else life();
      });
      setInterval(checkAwake, 30000);
      checkAwake();
      checkUpdate(() => fetch('/download/smallhours-tv.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)));
    }

    return { start, life, checkAwake, checkUpdate, onKey, close, menu, back: () => closePolicy() || !!host.settings?.close() || close(), isApp: !!info, get isOpen() { return !!bar; } };
  }

  SH.createTvApp = createTvApp;
  SH.tvAwake = tvAwake;
  SH.tvAppInfo = tvAppInfo;
  SH.tvNeedsUpdate = tvNeedsUpdate;
})(typeof window === 'undefined' ? globalThis : window);
