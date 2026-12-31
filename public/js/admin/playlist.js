// Small Hours - Admin: a list of songs with order, on/off, listening, deleting and uploading.
// Used for the lobby music, the shared game music and each game's own songs.
//
//   const list = SHAdmin.playlist(box, { url, load, note, empty, library, onData });
//     url      address the changes go to: PUT url, POST url/uploads, POST url/restart, DELETE url/<id>, POST url/apply
//     load     address to read from, when it is another one
//     note     what these songs are, empty: what to say when there are none
//     library  true: a song that is already on the server can be added (data.library)
//     onData   called with every answer
//   await list.load();  SHAdmin.stopSong() when the page is left
(() => {
  const { api, esc, ask, toast, count, redraw } = SHAdmin;
  const CHUNK = 2 * 1024 * 1024;   // the proxy in front of the server refuses big requests
  let audio = null;
  let playing = null;              // the address of the song that is heard
  const drawn = new Set();         // lists to draw again when a song starts or ends

  const redrawAll = () => { for (const draw of drawn) draw(); };
  function stopSong() {
    audio?.pause();
    playing = null;
    drawn.clear();
  }

  function listen(url) {
    if (!audio) {
      audio = new Audio();
      const over = () => { playing = null; redrawAll(); };
      audio.addEventListener('ended', over);
      audio.addEventListener('error', over);
    }
    audio.pause();
    const again = playing === url;
    playing = again ? null : url;
    if (!again) {
      audio.src = url;
      audio.play().catch(() => { if (playing === url) { playing = null; redrawAll(); toast('This song cannot be played here.', true); } });
    }
    redrawAll();
  }

  const size = bytes => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round((bytes || 0) / 1024)} KB`);

  function row(t, i, all) {
    const id = esc(t.id);
    const name = esc(t.title || t.filename);
    const rank = t.enabled ? all.slice(0, i + 1).filter(x => x.enabled).length : 0;
    const chips = [
      rank === 1 && '<span class="chip mint">Plays first</span>',
      t.liveShow && '<span class="chip sun" title="Puts on a show at the top of the TV">Live show</span>',
      t.source === 'upload' && '<span class="chip">Uploaded</span>',
      t.xingWarning && '<span class="chip" title="The file does not say how long it is (it has no Xing header)">May fade out too early</span>',
    ].filter(Boolean).join(' ');
    const button = (act, sign, label, off) => `<button type="button" data-act="${act}" data-id="${id}" data-key="${act}-${id}" aria-label="${label}" title="${label}" ${off ? 'disabled' : ''}>${sign}</button>`;
    return `<div class="song ${t.enabled ? '' : 'off'}" draggable="true" data-song="${id}">
      <span class="rank" title="Drag to move">${rank || '–'}</span>
      <div><span class="name">${name}</span> ${chips}<br><small>${esc(t.filename)}, ${size(t.sizeBytes)}</small></div>
      <div class="acts">
        ${playing === t.url ? button('listen', '■', `Stop ${name}`) : button('listen', '▶', `Listen to ${name}`)}
        ${button('up', '↑', `Move ${name} up`, i === 0)}
        ${button('down', '↓', `Move ${name} down`, i === all.length - 1)}
        <button type="button" class="sw" role="switch" aria-checked="${Boolean(t.enabled)}" aria-label="Play ${name}" data-act="toggle" data-id="${id}" data-key="toggle-${id}"></button>
        ${t.source === 'upload' ? button('delete', '✕', `Delete ${name}`) : ''}
      </div></div>`;
  }

  function playlist(box, { url, load: from = url, note = '', empty = 'No songs yet.', library = false, onData }) {
    let tracks = [];
    let saved = [];          // as the server has them, to go back to when saving fails
    let songs = [];          // the library
    let change = 0;          // only the answer to the latest change counts
    let dragged = null;

    box.innerHTML = `
      <p class="mute about">${esc(note)}</p>
      <div data-part="songs"><p class="mute">Loading the songs…</p></div>
      <div class="drop" data-part="drop">
        <div class="line"><b>Add songs</b>
          <input type="file" id="files-${esc(url)}" accept=".mp3,.ogg,.m4a,.wav,audio/*" multiple><label class="btn" for="files-${esc(url)}">Choose files</label>
          <label class="check"><input type="checkbox" data-part="first"> Play them first</label></div>
        ${library ? '<div class="line"><select data-part="library" aria-label="A song that is already on the server"></select><button type="button" data-act="apply">Add this song</button></div>' : ''}
        <small>Drop files here, or choose them: mp3, ogg, m4a or wav, at most 25 MB each.</small>
        <p data-part="upload" role="status" hidden></p>
      </div>
      <div class="top" style="margin-top:16px"><small data-part="status" role="status"></small><button type="button" data-act="restart">Start from the first song on all TVs</button></div>`;
    const part = name => box.querySelector(`[data-part=${name}]`);

    function say(name, text, tone = '') {
      const el = part(name);
      el.textContent = text;
      el.className = tone;
      el.hidden = !text;
    }

    function draw() {
      redraw(part('songs'), tracks.map(row).join('') || (empty && `<p>${esc(empty)}</p>`));
    }

    function take(data) {
      tracks = data.tracks || [];
      saved = tracks.map(t => ({ ...t }));
      if (library && data.library) {
        songs = data.library;
        redraw(part('library'), songs.map(s => `<option value="${esc(s.key)}">${esc(s.title || s.filename)} (${esc(s.sourceLabel)})</option>`).join('') || '<option value="">No songs on the server</option>');
      }
      draw();
      onData?.(data);
    }

    async function load() {
      const at = change;
      const data = await api(from);
      if (at === change) take(data);
    }

    async function save(next) {
      const mine = ++change;
      tracks = next;
      draw();
      say('status', 'Saving…');
      try {
        const data = await api(url, { method: 'PUT', body: { tracks: next.map(t => ({ id: t.id, enabled: Boolean(t.enabled) })) } });
        if (mine !== change) return;
        take(data);
        say('status', 'Saved. TVs that are on use the new list.', 'good');
      } catch (err) {
        if (mine !== change) return;
        tracks = saved.map(t => ({ ...t }));
        draw();
        say('status', `Not saved: ${err.message}`, 'bad');
      }
    }

    const at = id => tracks.findIndex(t => t.id === id);

    function moveTo(id, to) {
      const i = at(id);
      if (i < 0 || to < 0 || to >= tracks.length || i === to) return null;
      const next = tracks.slice();
      next.splice(to, 0, ...next.splice(i, 1));
      return save(next);
    }

    const toggle = id => save(tracks.map(t => (t.id === id ? { ...t, enabled: !t.enabled } : t)));

    async function remove(id) {
      const track = tracks[at(id)];
      if (track?.source !== 'upload') return;
      if (!await ask({ title: `Delete ${track.title || track.filename}?`, text: `The file ${track.filename} is deleted from this list. It cannot be undone.`, yes: 'Delete it', danger: true })) return;
      if (playing === track.url) listen(track.url);   // stops it
      try {
        const data = await api(`${url}/${encodeURIComponent(id)}`, { method: 'DELETE' });
        change += 1;
        take(data);
        say('status', `${track.filename} is deleted.`, 'good');
      } catch (err) {
        say('status', `Not deleted: ${err.message}`, 'bad');
      }
    }

    async function uploadOne(file, position, progress) {
      const { uploadId, chunkSize = CHUNK } = await api(`${url}/uploads`, { method: 'POST', body: { filename: file.name, size: file.size, position } });
      const to = `${url}/uploads/${encodeURIComponent(uploadId)}`;
      try {
        for (let offset = 0; offset < file.size; offset += chunkSize) {
          const end = Math.min(file.size, offset + chunkSize);
          const body = await file.slice(offset, end).arrayBuffer();
          await api(to, { method: 'PUT', body, headers: { 'Content-Type': 'application/octet-stream', 'X-Chunk-Offset': String(offset) } });
          progress(Math.round((end / file.size) * 100));
        }
        const data = await api(`${to}/finish`, { method: 'POST' });
        change += 1;
        take(data);
        return data;
      } catch (err) {
        await api(to, { method: 'DELETE' }).catch(() => {});
        throw err;
      }
    }

    async function upload(files) {
      const list = [...files];
      const position = part('first').checked ? 'first' : 'end';
      let early = false;
      for (const [i, file] of list.entries()) {
        const tell = percent => say('upload', `Uploading ${file.name}${list.length > 1 ? ` (${i + 1} of ${list.length})` : ''}: ${percent} %`);
        tell(0);
        try {
          early = (await uploadOne(file, position, tell)).xingWarning || early;
        } catch (err) {
          say('upload', `${file.name} was not uploaded: ${err.message}`, 'bad');
          return;
        }
      }
      if (list.length) say('upload', `${count(list.length, 'song is', 'songs are')} added.${early ? ' A file does not say how long it is, so it may fade out too early.' : ''}`, early ? 'warn' : 'good');
    }

    async function apply() {
      const song = songs.find(s => s.key === part('library').value);
      if (!song) return;
      try {
        const data = await api(`${url}/apply`, { method: 'POST', body: { sourceScope: song.sourceScope, trackId: song.id, position: part('first').checked ? 'first' : 'end' } });
        change += 1;
        take(data);
        say('upload', `${song.title || song.filename} is added.`, 'good');
      } catch (err) {
        say('upload', `Not added: ${err.message}`, 'bad');
      }
    }

    async function restart() {
      try {
        const { notifiedHosts: n = 0 } = await api(`${url}/restart`, { method: 'POST' });
        say('status', n ? `${count(n, 'TV starts', 'TVs start')} from the first song.` : 'No TV is on right now.', n ? 'good' : '');
      } catch (err) {
        say('status', err.message, 'bad');
      }
    }

    box.onclick = e => {
      const { act, id } = e.target.closest('button')?.dataset || {};
      if (act === 'listen') listen(tracks[at(id)].url);
      else if (act === 'up') moveTo(id, at(id) - 1);
      else if (act === 'down') moveTo(id, at(id) + 1);
      else if (act === 'toggle') toggle(id);
      else if (act === 'delete') remove(id);
      else if (act === 'apply') apply();
      else if (act === 'restart') restart();
    };
    box.onchange = async e => {
      if (e.target.type !== 'file') return;
      await upload(e.target.files);
      e.target.value = '';
    };

    // Dragging: a song onto another one, or files into the box below.
    const target = e => (dragged ? e.target.closest('[data-song]') : e.dataTransfer?.types?.includes('Files') && e.target.closest('.drop'));
    const unmark = () => box.querySelectorAll('.over').forEach(el => el.classList.remove('over'));
    box.ondragstart = e => {
      dragged = e.target.closest?.('[data-song]')?.dataset.song || null;
      if (dragged) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragged); }
    };
    box.ondragover = e => {
      const el = target(e);
      unmark();
      if (el) { e.preventDefault(); el.classList.add('over'); }
    };
    box.ondragleave = unmark;
    box.ondragend = () => { dragged = null; unmark(); };
    box.ondrop = e => {
      const el = target(e);
      unmark();
      if (!el) return;
      e.preventDefault();
      if (dragged) moveTo(dragged, at(el.dataset.song));
      else upload(e.dataTransfer.files);
      dragged = null;
    };

    drawn.add(draw);
    return { load, moveTo, toggle, remove, upload, apply, restart, get tracks() { return tracks; } };
  }

  Object.assign(SHAdmin, { playlist, stopSong });
})();
