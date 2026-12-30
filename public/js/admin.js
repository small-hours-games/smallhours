const CARD_PRESET = {
  id: 'crazy-eights-custom',
  kind: 'card-rules',
  label: 'Crazy Eights',
  icon: '🎱',
  blurb: 'Match suit or rank — 8s are wild!',
  min: 2,
  max: 6,
  aiMax: 3,
  deck: { decks: 1, aceHigh: false, opaqueIds: false },
  deal: { hand: 7, flipStarter: true },
  rules: {
    playMatch: 'suitOrRank',
    wildRanks: [8],
    allowMultiSameRank: false,
    drawOnPass: 1,
    specialEffects: { '2': 'nextDraw2', '12': 'reverse', '1': 'skip' },
    reshuffleDiscardWhenEmpty: true,
    allowPass: true,
  },
};

const QUIZ_PRESET = {
  id: 'custom-trivia-pack',
  kind: 'quiz',
  label: 'Custom Trivia',
  icon: '🧠',
  blurb: 'API-powered custom question pack',
  max: 20,
  questionCount: 5,
  tts: true,
  questions: [
    {
      question: 'Which card rank is wild in standard Crazy Eights?',
      correctAnswer: '8',
      incorrectAnswers: ['7', 'Ace', 'King'],
      difficulty: 'easy',
    },
    {
      question: 'How many cards are in a standard playing deck (without jokers)?',
      correctAnswer: '52',
      incorrectAnswers: ['48', '54', '60'],
      difficulty: 'easy',
    },
  ],
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    window.location.href = '/admin/login';
    throw new Error('Unauthorized');
  }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function loadMe() {
  const { user } = await api('/admin/api/me');
  document.getElementById('adminUserLabel').textContent = user.email || user.name || user.sub;
}

async function loadKeys() {
  const { keys } = await api('/admin/api/keys');
  const tbody = document.getElementById('keysTableBody');
  if (!keys.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-4 text-center text-slate-500">No API keys yet.</td></tr>';
    return;
  }
  tbody.innerHTML = keys.map(k => `
    <tr>
      <td class="py-2.5 pr-3 font-medium">${esc(k.name)}${(k.scopes || []).includes('server:update') ? ' <span class="ml-1 px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-200 text-[10px] font-semibold" title="May update the server">update</span>' : ''}</td>
      <td class="py-2.5 pr-3 font-mono text-xs text-sky-300">${esc(k.prefix)}…</td>
      <td class="py-2.5 pr-3 text-xs text-slate-400">${esc(new Date(k.createdAt).toLocaleString())}</td>
      <td class="py-2.5 pr-3 text-xs text-slate-400">${k.lastUsedAt ? esc(new Date(k.lastUsedAt).toLocaleString()) : 'Never'}</td>
      <td class="py-2.5 text-right">
        ${k.revokedAt
          ? '<span class="text-xs text-rose-400">Revoked</span>'
          : `<button data-revoke="${esc(k.id)}" class="px-2.5 py-1 rounded bg-rose-900/60 hover:bg-rose-800 text-rose-200 text-xs font-semibold">Revoke</button>`}
      </td>
    </tr>
  `).join('');
  tbody.querySelectorAll('[data-revoke]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api(`/admin/api/keys/${encodeURIComponent(btn.dataset.revoke)}`, { method: 'DELETE' });
      loadKeys();
    });
  });
}

async function loadGames() {
  const { custom, builtIn } = await api('/admin/api/games');

  const visList = document.getElementById('lobbyVisibilityList');
  if (visList) {
    const all = [
      ...(builtIn || []).map(g => {
        const cat = g.category ? g.category.toUpperCase() : 'GAME';
        const folderHint = g.folder && g.folder !== g.id ? ` (${g.folder})` : '';
        const statusHint = g.status === 'dev'
          ? ' · Dev guardrail'
          : g.defaultHidden
            ? ' · Hidden by default'
            : '';
        return { ...g, typeLabel: `${cat}${folderHint}${statusHint}` };
      }),
      ...(custom || []).filter(g => g.enabled).map(g => ({ ...g, typeLabel: 'CUSTOM · ' + g.kind })),
    ];
    visList.innerHTML = all.map(g => `
      <div class="rounded-xl p-3 flex items-center justify-between gap-2 border transition ${g.visibleInLobby ? 'bg-slate-800/80 border-emerald-500/40' : 'bg-slate-950/60 border-slate-800 opacity-55'}">
        <div class="min-w-0">
          <div class="text-sm font-semibold truncate ${g.visibleInLobby ? 'text-white' : 'text-slate-400'}">${esc(g.icon || '🎮')} ${esc(g.label)}</div>
          <div class="text-[11px] text-slate-400 truncate">${esc(g.id)}${g.version ? ' ' + esc(g.version) : ''} • ${esc(g.typeLabel)}</div>
        </div>
        <button data-vis-id="${esc(g.id)}" data-vis="${g.visibleInLobby ? '1' : '0'}"
          class="shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold ${g.visibleInLobby ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-400'}">
          ${g.visibleInLobby ? 'Shown' : 'Hidden'}
        </button>
      </div>
    `).join('');
    visList.querySelectorAll('[data-vis-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const nextVisible = btn.dataset.vis !== '1';
        await api(`/admin/api/lobby-visibility/${encodeURIComponent(btn.dataset.visId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ visible: nextVisible }),
        });
        loadGames();
      });
    });
  }

  const list = document.getElementById('customGamesList');
  if (!custom.length) {
    list.innerHTML = '<div class="col-span-2 text-sm text-slate-500 py-3">No custom games yet. Use a preset or POST to <code>/api/v1/games</code>.</div>';
    return;
  }
  list.innerHTML = custom.map(g => `
    <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-start justify-between gap-3">
      <div>
        <div class="font-semibold">${esc(g.icon || '🎮')} ${esc(g.label)} <span class="text-xs font-mono text-slate-400">(${esc(g.id)})</span></div>
        <div class="text-xs text-slate-400 mt-0.5">${esc(g.kind)} • ${esc(g.blurb || '')}</div>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button data-toggle="${esc(g.id)}" data-enabled="${g.enabled ? '1' : '0'}" class="px-2.5 py-1 rounded text-xs font-semibold ${g.enabled ? 'bg-emerald-900/60 text-emerald-200' : 'bg-slate-800 text-slate-300'}">${g.enabled ? 'Enabled' : 'Disabled'}</button>
        <button data-delete-game="${esc(g.id)}" class="px-2.5 py-1 rounded bg-rose-900/60 hover:bg-rose-800 text-rose-200 text-xs font-semibold">Delete</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api(`/admin/api/games/${encodeURIComponent(btn.dataset.toggle)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: btn.dataset.enabled !== '1' }),
      });
      loadGames();
    });
  });
  list.querySelectorAll('[data-delete-game]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api(`/admin/api/games/${encodeURIComponent(btn.dataset.deleteGame)}`, { method: 'DELETE' });
      loadGames();
    });
  });
}

document.getElementById('newKeyForm').addEventListener('submit', async e => {
  e.preventDefault();
  const input = document.getElementById('keyNameInput');
  const serverUpdate = document.getElementById('keyServerUpdate');
  const scopes = ['games:write', 'rooms:write', 'cards:read', ...(serverUpdate?.checked ? ['server:update'] : [])];
  const { secret } = await api('/admin/api/keys', { method: 'POST', body: JSON.stringify({ name: input.value, scopes }) });
  input.value = '';
  if (serverUpdate) serverUpdate.checked = false;
  document.getElementById('newKeySecretValue').textContent = secret;
  document.getElementById('newKeySecretBox').classList.remove('hidden');
  loadKeys();
});

document.getElementById('copyKeyBtn').addEventListener('click', () => {
  navigator.clipboard?.writeText(document.getElementById('newKeySecretValue').textContent);
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await api('/admin/logout', { method: 'POST' });
  window.location.href = '/';
});

document.getElementById('presetCardBtn').addEventListener('click', () => {
  document.getElementById('gameJsonInput').value = JSON.stringify(CARD_PRESET, null, 2);
  document.querySelector('details').open = true;
});

document.getElementById('presetQuizBtn').addEventListener('click', () => {
  document.getElementById('gameJsonInput').value = JSON.stringify(QUIZ_PRESET, null, 2);
  document.querySelector('details').open = true;
});

document.getElementById('gameJsonForm').addEventListener('submit', async e => {
  e.preventDefault();
  const status = document.getElementById('gameJsonStatus');
  try {
    const spec = JSON.parse(document.getElementById('gameJsonInput').value);
    await api('/admin/api/games', { method: 'POST', body: JSON.stringify(spec) });
    status.textContent = 'Saved and registered!';
    status.className = 'text-xs text-emerald-400';
    loadGames();
  } catch (err) {
    status.textContent = err.message;
    status.className = 'text-xs text-rose-400';
  }
});

document.getElementById('gameJsonInput').value = JSON.stringify(CARD_PRESET, null, 2);
document.getElementById('curlExample').textContent =
`# 1. Create a card game via API
curl -X POST ${location.origin}/api/v1/games \\
  -H "Authorization: Bearer sh_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({ id: 'uno-lite', kind: 'card-rules', label: 'UNO Lite', deal: { hand: 7 }, rules: { playMatch: 'suitOrRank', wildRanks: [8] } })}'

# 2. Deal cards using shared card logic
curl -X POST ${location.origin}/api/v1/cards/deck \\
  -H "Authorization: Bearer sh_live_YOUR_KEY" \\
  -H "Content-Type: application/json" -d '{"decks":1,"aceHigh":true}'`;

// --- Lobby Music management, ordering, preview, and chunked uploads ---
let lobbyMusicTracks = [];
let lastConfirmedLobbyTracks = null;
let lobbyMusicSaveSeq = 0;
let previewAudio = null;
let previewTrackId = null;
let draggedTrackId = null;

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

function setMusicStatus(message, tone = 'muted') {
  const el = document.getElementById('lobbyMusicStatus');
  if (!el) return;
  el.textContent = message;
  el.className =
    tone === 'error'
      ? 'text-xs text-rose-400'
      : tone === 'ok'
        ? 'text-xs text-emerald-400'
        : 'text-xs text-slate-400';
}

function setUploadStatus(message, tone = 'muted') {
  const el = document.getElementById('lobbyMusicUploadStatus');
  if (!el) return;
  el.textContent = message;
  el.className =
    tone === 'error'
      ? 'w-full text-xs text-rose-400'
      : tone === 'warn'
        ? 'w-full text-xs text-amber-300'
        : tone === 'ok'
          ? 'w-full text-xs text-emerald-400'
          : 'w-full text-xs text-slate-400';
}

function stopLobbyPreview() {
  if (previewAudio) {
    try { previewAudio.pause(); } catch {}
  }
  previewTrackId = null;
}

function renderLobbyMusic() {
  const list = document.getElementById('lobbyMusicList');
  if (!list) return;
  if (!lobbyMusicTracks.length) {
    list.innerHTML = '<div class="text-sm text-slate-500 py-3">No lobby tracks yet. Upload an audio file below.</div>';
    return;
  }

  let enabledRank = 0;
  list.innerHTML = lobbyMusicTracks.map((t, idx) => {
    if (t.enabled) enabledRank += 1;
    const isFirst = t.enabled && enabledRank === 1;
    const isPreviewing = previewTrackId === t.id && previewAudio && !previewAudio.paused;
    const rankLabel = t.enabled ? `#${enabledRank}` : '—';
    const badges = [
      t.liveShow ? '<span title="Puts on a live show in the top bar of the TV" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">Live Show</span>' : '',
      isFirst ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">First</span>' : '',
      t.source === 'upload' ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/40">Uploaded</span>' : '',
      t.xingWarning ? '<span title="MP3 lacks a Xing header — browser end-of-track fade may trigger early" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-900/60 text-amber-200 border border-amber-500/40">No Xing</span>' : '',
    ].filter(Boolean).join(' ');

    return `
      <div draggable="true" data-music-row-id="${esc(t.id)}"
        class="rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 border transition ${t.enabled ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-950/60 border-slate-800 opacity-60'}">
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <span class="cursor-grab text-slate-500 hover:text-slate-300 select-none text-sm" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
          <span class="w-7 text-center font-mono text-xs font-bold ${isFirst ? 'text-emerald-300' : 'text-slate-400'}">${rankLabel}</span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-sm font-semibold truncate ${t.enabled ? 'text-white' : 'text-slate-400'}">${esc(t.title || t.filename)}</span>
              ${badges}
            </div>
            <div class="text-[11px] text-slate-400 truncate">${esc(t.filename)} · ${esc(formatBytes(t.sizeBytes))} · ${t.source === 'upload' ? 'Uploaded' : 'Built-in'}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-music-preview="${esc(t.id)}" title="${isPreviewing ? 'Stop preview' : 'Preview track'}"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold ${isPreviewing ? 'bg-sky-600 text-white' : 'bg-slate-900 hover:bg-slate-700 text-slate-200'}">${isPreviewing ? '■' : '▶'}</button>
          <button type="button" data-music-up="${esc(t.id)}" ${idx === 0 ? 'disabled' : ''} title="Move up"
            class="px-2 py-1 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-700 text-slate-200 disabled:opacity-35">↑</button>
          <button type="button" data-music-down="${esc(t.id)}" ${idx === lobbyMusicTracks.length - 1 ? 'disabled' : ''} title="Move down"
            class="px-2 py-1 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-700 text-slate-200 disabled:opacity-35">↓</button>
          <button type="button" data-music-toggle="${esc(t.id)}"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold ${t.enabled ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-400'}">${t.enabled ? 'On' : 'Off'}</button>
          ${t.source === 'upload'
            ? `<button type="button" data-music-delete="${esc(t.id)}" title="Delete uploaded track" class="px-2 py-1 rounded-lg bg-rose-900/60 hover:bg-rose-800 text-rose-200 text-xs font-semibold">✕</button>`
            : ''}
        </div>
      </div>
    `;
  }).join('');
}

async function loadLobbyMusic() {
  const seq = lobbyMusicSaveSeq;
  const data = await api('/admin/api/lobby-music');
  if (seq !== lobbyMusicSaveSeq) return lobbyMusicTracks;
  lobbyMusicTracks = data.tracks || [];
  lastConfirmedLobbyTracks = lobbyMusicTracks.map(t => ({ ...t }));
  renderLobbyMusic();
  return lobbyMusicTracks;
}

async function saveLobbyMusicOrder(nextTracks, previousTracks) {
  if (!lastConfirmedLobbyTracks) {
    lastConfirmedLobbyTracks = previousTracks.map(t => ({ ...t }));
  }
  const seq = ++lobbyMusicSaveSeq;
  lobbyMusicTracks = nextTracks;
  renderLobbyMusic();
  setMusicStatus('Saving…');
  try {
    const payload = { tracks: nextTracks.map(t => ({ id: t.id, enabled: Boolean(t.enabled) })) };
    const data = await api('/admin/api/lobby-music', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (seq !== lobbyMusicSaveSeq) return;
    lobbyMusicTracks = data.tracks || nextTracks;
    lastConfirmedLobbyTracks = lobbyMusicTracks.map(t => ({ ...t }));
    renderLobbyMusic();
    setMusicStatus('Saved · live TVs updated', 'ok');
  } catch (err) {
    if (seq !== lobbyMusicSaveSeq) return;
    lobbyMusicTracks = (lastConfirmedLobbyTracks || previousTracks).map(t => ({ ...t }));
    renderLobbyMusic();
    setMusicStatus(err.message || 'Could not save playlist', 'error');
  }
}

async function moveLobbyTrack(id, delta) {
  const idx = lobbyMusicTracks.findIndex(t => t.id === id);
  const nextIdx = idx + delta;
  if (idx === -1 || nextIdx < 0 || nextIdx >= lobbyMusicTracks.length) return;
  const previous = lobbyMusicTracks.map(t => ({ ...t }));
  const next = previous.slice();
  const [moved] = next.splice(idx, 1);
  next.splice(nextIdx, 0, moved);
  await saveLobbyMusicOrder(next, previous);
}

async function reorderLobbyTrack(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return;
  const fromIdx = lobbyMusicTracks.findIndex(t => t.id === fromId);
  const toIdx = lobbyMusicTracks.findIndex(t => t.id === toId);
  if (fromIdx === -1 || toIdx === -1) return;
  const previous = lobbyMusicTracks.map(t => ({ ...t }));
  const next = previous.slice();
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  await saveLobbyMusicOrder(next, previous);
}

async function toggleLobbyTrack(id) {
  const idx = lobbyMusicTracks.findIndex(t => t.id === id);
  if (idx === -1) return;
  const previous = lobbyMusicTracks.map(t => ({ ...t }));
  const next = previous.map((t, i) => (i === idx ? { ...t, enabled: !t.enabled } : t));
  await saveLobbyMusicOrder(next, previous);
}

function toggleLobbyPreview(id) {
  const track = lobbyMusicTracks.find(t => t.id === id);
  if (!track) return;
  if (!previewAudio) {
    previewAudio = new Audio();
    previewAudio.addEventListener('ended', () => { previewTrackId = null; renderLobbyMusic(); });
    previewAudio.addEventListener('error', () => { previewTrackId = null; renderLobbyMusic(); });
  }
  if (previewTrackId === id && !previewAudio.paused) {
    stopLobbyPreview();
    renderLobbyMusic();
    return;
  }
  previewAudio.pause();
  previewAudio.currentTime = 0;
  previewAudio.src = track.url;
  previewTrackId = id;
  previewAudio.play().catch(() => {
    previewTrackId = null;
    renderLobbyMusic();
  });
  renderLobbyMusic();
}

async function deleteLobbyTrack(id) {
  const track = lobbyMusicTracks.find(t => t.id === id);
  if (!track || track.source !== 'upload') return;
  if (typeof confirm === 'function' && !confirm(`Delete uploaded track "${track.filename}"?`)) return;
  if (previewTrackId === id) stopLobbyPreview();
  try {
    const data = await api(`/admin/api/lobby-music/${encodeURIComponent(id)}`, { method: 'DELETE' });
    lobbyMusicSaveSeq += 1;
    lobbyMusicTracks = data.tracks || lobbyMusicTracks.filter(t => t.id !== id);
    lastConfirmedLobbyTracks = lobbyMusicTracks.map(t => ({ ...t }));
    renderLobbyMusic();
    setMusicStatus(`Deleted ${track.filename}`, 'ok');
  } catch (err) {
    setMusicStatus(err.message || 'Delete failed', 'error');
  }
}

async function uploadSingleLobbyFile(file, position) {
  const init = await api('/admin/api/lobby-music/uploads', {
    method: 'POST',
    body: JSON.stringify({ filename: file.name, size: file.size, position }),
  });
  const uploadId = init.uploadId;
  const chunkSize = init.chunkSize || (2 * 1024 * 1024);

  try {
    let offset = 0;
    while (offset < file.size) {
      const end = Math.min(file.size, offset + chunkSize);
      const buf = await file.slice(offset, end).arrayBuffer();
      const res = await fetch(`/admin/api/lobby-music/uploads/${encodeURIComponent(uploadId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Chunk-Offset': String(offset),
        },
        body: buf,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = '/admin/login';
        throw new Error('Unauthorized');
      }
      if (!res.ok) throw new Error(data.error || `Chunk upload failed (HTTP ${res.status})`);
      offset = end;
      const pct = Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100));
      setUploadStatus(`Uploading ${file.name}… ${pct}%`);
    }

    const done = await api(`/admin/api/lobby-music/uploads/${encodeURIComponent(uploadId)}/finish`, {
      method: 'POST',
    });
    lobbyMusicSaveSeq += 1;
    lobbyMusicTracks = done.tracks || lobbyMusicTracks;
    lastConfirmedLobbyTracks = lobbyMusicTracks.map(t => ({ ...t }));
    renderLobbyMusic();
    return done;
  } catch (err) {
    await fetch(`/admin/api/lobby-music/uploads/${encodeURIComponent(uploadId)}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}

async function uploadLobbyFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return;
  const addFirst = Boolean(document.getElementById('lobbyMusicAddFirst')?.checked);
  let uploadedCount = 0;
  let sawXingWarning = false;

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    setUploadStatus(`Uploading ${file.name} (${i + 1}/${list.length})… 0%`);
    try {
      const done = await uploadSingleLobbyFile(file, addFirst ? 'first' : 'end');
      uploadedCount += 1;
      if (done.xingWarning) sawXingWarning = true;
    } catch (err) {
      setUploadStatus(`Upload failed for ${file.name}: ${err.message}`, 'error');
      return;
    }
  }

  if (sawXingWarning) {
    setUploadStatus(`Uploaded ${uploadedCount} track${uploadedCount === 1 ? '' : 's'} (note: MP3 missing Xing header — fade-out timing may be approximate)`, 'warn');
  } else {
    setUploadStatus(`Uploaded ${uploadedCount} track${uploadedCount === 1 ? '' : 's'} and synced to live TVs`, 'ok');
  }
}

async function restartLiveLobbyMusic() {
  try {
    const data = await api('/admin/api/lobby-music/restart', { method: 'POST' });
    const n = Number(data.notifiedHosts || 0);
    setMusicStatus(
      n > 0 ? `Sent #1 to ${n} live TV${n === 1 ? '' : 's'}` : 'No live TVs connected',
      n > 0 ? 'ok' : 'muted'
    );
  } catch (err) {
    setMusicStatus(err.message || 'Could not update live TVs', 'error');
  }
}

const lobbyMusicListEl = document.getElementById('lobbyMusicList');
if (lobbyMusicListEl) {
  lobbyMusicListEl.addEventListener('click', e => {
    const btn = e.target?.closest?.('button');
    if (!btn) return;
    if (btn.dataset.musicPreview) toggleLobbyPreview(btn.dataset.musicPreview);
    else if (btn.dataset.musicUp) moveLobbyTrack(btn.dataset.musicUp, -1);
    else if (btn.dataset.musicDown) moveLobbyTrack(btn.dataset.musicDown, 1);
    else if (btn.dataset.musicToggle) toggleLobbyTrack(btn.dataset.musicToggle);
    else if (btn.dataset.musicDelete) deleteLobbyTrack(btn.dataset.musicDelete);
  });
  lobbyMusicListEl.addEventListener('dragstart', e => {
    const row = e.target?.closest?.('[data-music-row-id]');
    if (!row) return;
    draggedTrackId = row.dataset.musicRowId;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedTrackId);
    }
  });
  lobbyMusicListEl.addEventListener('dragover', e => {
    const row = e.target?.closest?.('[data-music-row-id]');
    if (!row || !draggedTrackId) return;
    e.preventDefault();
    row.classList?.add('border-sky-400');
  });
  lobbyMusicListEl.addEventListener('dragleave', e => {
    const row = e.target?.closest?.('[data-music-row-id]');
    row?.classList?.remove('border-sky-400');
  });
  lobbyMusicListEl.addEventListener('drop', e => {
    const row = e.target?.closest?.('[data-music-row-id]');
    if (!row || !draggedTrackId) return;
    e.preventDefault();
    row.classList?.remove('border-sky-400');
    const targetId = row.dataset.musicRowId;
    const fromId = draggedTrackId;
    draggedTrackId = null;
    reorderLobbyTrack(fromId, targetId);
  });
  lobbyMusicListEl.addEventListener('dragend', () => {
    draggedTrackId = null;
  });
}

document.getElementById('lobbyMusicRestartBtn')?.addEventListener('click', restartLiveLobbyMusic);

const musicFileInput = document.getElementById('lobbyMusicFileInput');
if (musicFileInput) {
  musicFileInput.addEventListener('change', async e => {
    const files = e.target?.files;
    if (files && files.length) await uploadLobbyFiles(files);
    if (e.target) e.target.value = '';
  });
}

const musicDropzone = document.getElementById('lobbyMusicDropzone');
if (musicDropzone) {
  musicDropzone.addEventListener('dragover', e => {
    e.preventDefault();
    musicDropzone.classList?.add('border-sky-400', 'bg-slate-900');
  });
  musicDropzone.addEventListener('dragleave', () => {
    musicDropzone.classList?.remove('border-sky-400', 'bg-slate-900');
  });
  musicDropzone.addEventListener('drop', async e => {
    e.preventDefault();
    musicDropzone.classList?.remove('border-sky-400', 'bg-slate-900');
    const files = e.dataTransfer?.files;
    if (files && files.length) await uploadLobbyFiles(files);
  });
}

// --- Per-Game Music management, ordering, preview, library assignment, and chunked uploads ---
let gameMusicScope = '_default';
let gameMusicScopes = [];
let gameMusicTracks = [];
let gameMusicLibrary = [];
let gameMusicUsingDefault = true;
let gameMusicEffectiveTracks = [];
let lastConfirmedGameTracks = null;
let gameMusicSaveSeq = 0;
let draggedGameTrackId = null;

function setGameMusicStatus(message, tone = 'muted') {
  const el = document.getElementById('gameMusicStatus');
  if (!el) return;
  el.textContent = message;
  el.className =
    tone === 'error'
      ? 'text-xs text-rose-400'
      : tone === 'ok'
        ? 'text-xs text-emerald-400'
        : 'text-xs text-slate-400';
}

function setGameUploadStatus(message, tone = 'muted') {
  const el = document.getElementById('gameMusicUploadStatus');
  if (!el) return;
  el.textContent = message;
  el.className =
    tone === 'error'
      ? 'w-full text-xs text-rose-400'
      : tone === 'warn'
        ? 'w-full text-xs text-amber-300'
        : tone === 'ok'
          ? 'w-full text-xs text-emerald-400'
          : 'w-full text-xs text-slate-400';
}

function renderGameMusic() {
  const selectEl = document.getElementById('gameMusicScopeSelect');
  const pillsEl = document.getElementById('gameMusicScopePills');
  const badgeEl = document.getElementById('gameMusicScopeBadge');
  const targetLabelEl = document.getElementById('gameMusicTargetLabel');
  const libSelectEl = document.getElementById('gameMusicLibrarySelect');
  const listEl = document.getElementById('gameMusicList');

  const currentScopeMeta = gameMusicScopes.find(s => s.scope === gameMusicScope) || {
    scope: gameMusicScope,
    label: gameMusicScope === '_default' ? 'Default / Shared (All Games)' : gameMusicScope,
    icon: '🎵',
  };

  if (targetLabelEl) {
    targetLabelEl.textContent = currentScopeMeta.label;
  }

  if (selectEl && gameMusicScopes.length) {
    selectEl.innerHTML = gameMusicScopes.map(s => {
      const countText = s.scope === '_default'
        ? `(${s.activeCount || 0} active)`
        : s.activeCount > 0
          ? `(${s.activeCount} custom song${s.activeCount === 1 ? '' : 's'})`
          : '(uses Default)';
      return `<option value="${esc(s.scope)}" ${s.scope === gameMusicScope ? 'selected' : ''}>${esc(s.icon || '🎮')} ${esc(s.label)} ${esc(countText)}</option>`;
    }).join('');
    selectEl.value = gameMusicScope;
  }

  if (pillsEl && gameMusicScopes.length) {
    pillsEl.innerHTML = gameMusicScopes.map(s => {
      const active = s.scope === gameMusicScope;
      const hasCustom = s.scope === '_default' || s.activeCount > 0;
      return `<button type="button" data-game-music-scope="${esc(s.scope)}"
        class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
          active
            ? 'bg-sky-600 border-sky-400 text-white'
            : hasCustom
              ? 'bg-slate-800/90 hover:bg-slate-700 border-emerald-500/40 text-slate-100'
              : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-400'
        }">
        ${esc(s.icon || '🎮')} ${esc(s.scope === '_default' ? 'Default' : s.label)}${s.activeCount > 0 ? ` <span class="text-[10px] opacity-80">(${s.activeCount})</span>` : ''}
      </button>`;
    }).join('');
  }

  if (badgeEl) {
    if (gameMusicScope === '_default') {
      badgeEl.textContent = `${gameMusicTracks.filter(t => t.enabled).length} active fallback song(s) for games without their own playlist`;
    } else if (gameMusicUsingDefault) {
      badgeEl.textContent = `No game-specific song active — currently falls back to Default (${gameMusicEffectiveTracks.length} track${gameMusicEffectiveTracks.length === 1 ? '' : 's'})`;
    } else {
      const activeCnt = gameMusicTracks.filter(t => t.enabled).length;
      badgeEl.textContent = `Playing ${activeCnt} game-specific song${activeCnt === 1 ? '' : 's'} for ${currentScopeMeta.label}`;
    }
  }

  if (libSelectEl) {
    if (!gameMusicLibrary.length) {
      libSelectEl.innerHTML = '<option value="">No songs in library</option>';
    } else {
      libSelectEl.innerHTML = gameMusicLibrary.map(item => (
        `<option value="${esc(item.key)}">${esc(item.title || item.filename)} — [${esc(item.sourceLabel)}]</option>`
      )).join('');
    }
  }

  if (!listEl) return;
  if (!gameMusicTracks.length) {
    const fallbackNote = gameMusicScope === '_default'
      ? 'No default game tracks yet. Upload or apply a song below.'
      : `No dedicated songs assigned to ${esc(currentScopeMeta.label)} yet — it currently plays the Default / Shared Game Music. Upload a new song or apply one from the library below.`;
    listEl.innerHTML = `<div class="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-xs text-slate-400">${fallbackNote}</div>`;
    return;
  }

  let enabledRank = 0;
  listEl.innerHTML = gameMusicTracks.map((t, idx) => {
    if (t.enabled) enabledRank += 1;
    const isFirst = t.enabled && enabledRank === 1;
    const previewKey = `game:${gameMusicScope}:${t.id}`;
    const isPreviewing = previewTrackId === previewKey && previewAudio && !previewAudio.paused;
    const rankLabel = t.enabled ? `#${enabledRank}` : '—';
    const badges = [
      isFirst ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">First</span>' : '',
      t.source === 'upload'
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/40">Uploaded / Applied</span>'
        : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-200 border border-violet-400/40">Game Folder</span>',
      t.xingWarning ? '<span title="MP3 lacks a Xing header — browser end-of-track fade may trigger early" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-900/60 text-amber-200 border border-amber-500/40">No Xing</span>' : '',
    ].filter(Boolean).join(' ');

    return `
      <div draggable="true" data-game-music-row-id="${esc(t.id)}"
        class="rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 border transition ${t.enabled ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-950/60 border-slate-800 opacity-60'}">
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <span class="cursor-grab text-slate-500 hover:text-slate-300 select-none text-sm" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
          <span class="w-7 text-center font-mono text-xs font-bold ${isFirst ? 'text-emerald-300' : 'text-slate-400'}">${rankLabel}</span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-sm font-semibold truncate ${t.enabled ? 'text-white' : 'text-slate-400'}">${esc(t.title || t.filename)}</span>
              ${badges}
            </div>
            <div class="text-[11px] text-slate-400 truncate">${esc(t.filename)} · ${esc(formatBytes(t.sizeBytes))}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-game-music-preview="${esc(t.id)}" title="${isPreviewing ? 'Stop preview' : 'Preview track'}"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold ${isPreviewing ? 'bg-sky-600 text-white' : 'bg-slate-900 hover:bg-slate-700 text-slate-200'}">${isPreviewing ? '■' : '▶'}</button>
          <button type="button" data-game-music-up="${esc(t.id)}" ${idx === 0 ? 'disabled' : ''} title="Move up"
            class="px-2 py-1 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-700 text-slate-200 disabled:opacity-35">↑</button>
          <button type="button" data-game-music-down="${esc(t.id)}" ${idx === gameMusicTracks.length - 1 ? 'disabled' : ''} title="Move down"
            class="px-2 py-1 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-700 text-slate-200 disabled:opacity-35">↓</button>
          <button type="button" data-game-music-toggle="${esc(t.id)}"
            class="px-2.5 py-1 rounded-lg text-xs font-semibold ${t.enabled ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-400'}">${t.enabled ? 'On' : 'Off'}</button>
          ${t.source === 'upload'
            ? `<button type="button" data-game-music-delete="${esc(t.id)}" title="Remove uploaded/applied track from this game" class="px-2 py-1 rounded-lg bg-rose-900/60 hover:bg-rose-800 text-rose-200 text-xs font-semibold">✕</button>`
            : ''}
        </div>
      </div>
    `;
  }).join('');
}

function applyGameMusicOverview(data) {
  if (!data || typeof data !== 'object') return;
  if (data.selectedScope) gameMusicScope = data.selectedScope;
  if (Array.isArray(data.scopes)) gameMusicScopes = data.scopes;
  if (Array.isArray(data.tracks)) gameMusicTracks = data.tracks;
  if (Array.isArray(data.library)) gameMusicLibrary = data.library;
  if (typeof data.usingDefault === 'boolean') gameMusicUsingDefault = data.usingDefault;
  if (Array.isArray(data.effectiveTracks)) gameMusicEffectiveTracks = data.effectiveTracks;
  lastConfirmedGameTracks = gameMusicTracks.map(t => ({ ...t }));
  renderGameMusic();
}

async function loadGameMusic(scope = gameMusicScope) {
  const seq = gameMusicSaveSeq;
  const data = await api(`/admin/api/game-music?scope=${encodeURIComponent(scope || '_default')}`);
  if (seq !== gameMusicSaveSeq) return gameMusicTracks;
  applyGameMusicOverview(data);
  return gameMusicTracks;
}

async function selectGameMusicScope(nextScope) {
  if (!nextScope) return;
  gameMusicScope = nextScope;
  setGameMusicStatus('Loading…');
  try {
    await loadGameMusic(nextScope);
    setGameMusicStatus('');
  } catch (err) {
    setGameMusicStatus(err.message || 'Could not load game songs', 'error');
  }
}

async function saveGameMusicOrder(nextTracks, previousTracks) {
  if (!lastConfirmedGameTracks) {
    lastConfirmedGameTracks = previousTracks.map(t => ({ ...t }));
  }
  const seq = ++gameMusicSaveSeq;
  const targetScope = gameMusicScope;
  gameMusicTracks = nextTracks;
  renderGameMusic();
  setGameMusicStatus('Saving…');
  try {
    const payload = { tracks: nextTracks.map(t => ({ id: t.id, enabled: Boolean(t.enabled) })) };
    const data = await api(`/admin/api/game-music/${encodeURIComponent(targetScope)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (seq !== gameMusicSaveSeq) return;
    applyGameMusicOverview(data);
    setGameMusicStatus('Saved · live TVs updated', 'ok');
  } catch (err) {
    if (seq !== gameMusicSaveSeq) return;
    gameMusicTracks = (lastConfirmedGameTracks || previousTracks).map(t => ({ ...t }));
    renderGameMusic();
    setGameMusicStatus(err.message || 'Could not save game playlist', 'error');
  }
}

async function moveGameTrack(id, delta) {
  const idx = gameMusicTracks.findIndex(t => t.id === id);
  const nextIdx = idx + delta;
  if (idx === -1 || nextIdx < 0 || nextIdx >= gameMusicTracks.length) return;
  const previous = gameMusicTracks.map(t => ({ ...t }));
  const next = previous.slice();
  const [moved] = next.splice(idx, 1);
  next.splice(nextIdx, 0, moved);
  await saveGameMusicOrder(next, previous);
}

async function reorderGameTrack(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return;
  const fromIdx = gameMusicTracks.findIndex(t => t.id === fromId);
  const toIdx = gameMusicTracks.findIndex(t => t.id === toId);
  if (fromIdx === -1 || toIdx === -1) return;
  const previous = gameMusicTracks.map(t => ({ ...t }));
  const next = previous.slice();
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  await saveGameMusicOrder(next, previous);
}

async function toggleGameTrack(id) {
  const idx = gameMusicTracks.findIndex(t => t.id === id);
  if (idx === -1) return;
  const previous = gameMusicTracks.map(t => ({ ...t }));
  const next = previous.map((t, i) => (i === idx ? { ...t, enabled: !t.enabled } : t));
  await saveGameMusicOrder(next, previous);
}

function toggleGamePreview(id) {
  const track = gameMusicTracks.find(t => t.id === id);
  if (!track) return;
  const previewKey = `game:${gameMusicScope}:${id}`;
  if (!previewAudio) {
    previewAudio = new Audio();
    previewAudio.addEventListener('ended', () => { previewTrackId = null; renderLobbyMusic(); renderGameMusic(); });
    previewAudio.addEventListener('error', () => { previewTrackId = null; renderLobbyMusic(); renderGameMusic(); });
  }
  if (previewTrackId === previewKey && !previewAudio.paused) {
    stopLobbyPreview();
    renderLobbyMusic();
    renderGameMusic();
    return;
  }
  previewAudio.pause();
  previewAudio.currentTime = 0;
  previewAudio.src = track.url;
  previewTrackId = previewKey;
  previewAudio.play().catch(() => {
    previewTrackId = null;
    renderLobbyMusic();
    renderGameMusic();
  });
  renderLobbyMusic();
  renderGameMusic();
}

async function deleteGameTrack(id) {
  const track = gameMusicTracks.find(t => t.id === id);
  if (!track || track.source !== 'upload') return;
  if (typeof confirm === 'function' && !confirm(`Remove "${track.filename}" from this game?`)) return;
  const previewKey = `game:${gameMusicScope}:${id}`;
  if (previewTrackId === previewKey) stopLobbyPreview();
  try {
    const data = await api(`/admin/api/game-music/${encodeURIComponent(gameMusicScope)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    gameMusicSaveSeq += 1;
    applyGameMusicOverview(data);
    setGameMusicStatus(`Removed ${track.filename}`, 'ok');
  } catch (err) {
    setGameMusicStatus(err.message || 'Delete failed', 'error');
  }
}

async function applyLibrarySongToGame() {
  const libSelectEl = document.getElementById('gameMusicLibrarySelect');
  const rawKey = libSelectEl?.value || '';
  const sep = rawKey.indexOf('::');
  if (sep === -1) return;
  const sourceScope = rawKey.slice(0, sep);
  const trackId = rawKey.slice(sep + 2);
  const addFirst = Boolean(document.getElementById('gameMusicAddFirst')?.checked);
  setGameMusicStatus('Applying song…');
  try {
    const data = await api(`/admin/api/game-music/${encodeURIComponent(gameMusicScope)}/apply`, {
      method: 'POST',
      body: JSON.stringify({
        sourceScope,
        trackId,
        position: addFirst ? 'first' : 'end',
      }),
    });
    gameMusicSaveSeq += 1;
    applyGameMusicOverview(data);
    setGameMusicStatus(`Applied "${data.appliedTrack?.title || data.appliedTrack?.filename || 'song'}" to ${data.selectedLabel || gameMusicScope}`, 'ok');
  } catch (err) {
    setGameMusicStatus(err.message || 'Could not apply song', 'error');
  }
}

async function uploadSingleGameFile(file, position, targetScope = gameMusicScope) {
  const init = await api(`/admin/api/game-music/${encodeURIComponent(targetScope)}/uploads`, {
    method: 'POST',
    body: JSON.stringify({ filename: file.name, size: file.size, position }),
  });
  const uploadId = init.uploadId;
  const chunkSize = init.chunkSize || (2 * 1024 * 1024);

  try {
    let offset = 0;
    while (offset < file.size) {
      const end = Math.min(file.size, offset + chunkSize);
      const buf = await file.slice(offset, end).arrayBuffer();
      const res = await fetch(`/admin/api/game-music/${encodeURIComponent(targetScope)}/uploads/${encodeURIComponent(uploadId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Chunk-Offset': String(offset),
        },
        body: buf,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = '/admin/login';
        throw new Error('Unauthorized');
      }
      if (!res.ok) throw new Error(data.error || `Chunk upload failed (HTTP ${res.status})`);
      offset = end;
      const pct = Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100));
      setGameUploadStatus(`Uploading ${file.name}… ${pct}%`);
    }

    const done = await api(`/admin/api/game-music/${encodeURIComponent(targetScope)}/uploads/${encodeURIComponent(uploadId)}/finish`, {
      method: 'POST',
    });
    gameMusicSaveSeq += 1;
    applyGameMusicOverview(done);
    return done;
  } catch (err) {
    await fetch(`/admin/api/game-music/${encodeURIComponent(targetScope)}/uploads/${encodeURIComponent(uploadId)}`, {
      method: 'DELETE',
    }).catch(() => {});
    throw err;
  }
}

async function uploadGameFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return;
  const addFirst = Boolean(document.getElementById('gameMusicAddFirst')?.checked);
  let uploadedCount = 0;
  let sawXingWarning = false;

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    setGameUploadStatus(`Uploading ${file.name} (${i + 1}/${list.length})… 0%`);
    try {
      const done = await uploadSingleGameFile(file, addFirst ? 'first' : 'end', gameMusicScope);
      uploadedCount += 1;
      if (done.xingWarning) sawXingWarning = true;
    } catch (err) {
      setGameUploadStatus(`Upload failed for ${file.name}: ${err.message}`, 'error');
      return;
    }
  }

  if (sawXingWarning) {
    setGameUploadStatus(`Uploaded ${uploadedCount} track${uploadedCount === 1 ? '' : 's'} (note: MP3 missing Xing header)`, 'warn');
  } else {
    setGameUploadStatus(`Uploaded ${uploadedCount} track${uploadedCount === 1 ? '' : 's'} and synced to live TVs`, 'ok');
  }
}

async function restartLiveGameMusic() {
  try {
    const data = await api(`/admin/api/game-music/${encodeURIComponent(gameMusicScope)}/restart`, { method: 'POST' });
    const n = Number(data.notifiedHosts || 0);
    setGameMusicStatus(
      n > 0 ? `Sent #1 to ${n} live TV${n === 1 ? '' : 's'}` : 'No live TVs connected',
      n > 0 ? 'ok' : 'muted'
    );
  } catch (err) {
    setGameMusicStatus(err.message || 'Could not update live TVs', 'error');
  }
}

document.getElementById('gameMusicScopeSelect')?.addEventListener('change', e => {
  if (e.target?.value) selectGameMusicScope(e.target.value);
});

document.getElementById('gameMusicScopePills')?.addEventListener('click', e => {
  const btn = e.target?.closest?.('[data-game-music-scope]');
  if (btn?.dataset?.gameMusicScope) selectGameMusicScope(btn.dataset.gameMusicScope);
});

document.getElementById('gameMusicApplyBtn')?.addEventListener('click', applyLibrarySongToGame);
document.getElementById('gameMusicRestartBtn')?.addEventListener('click', restartLiveGameMusic);

const gameMusicListEl = document.getElementById('gameMusicList');
if (gameMusicListEl) {
  gameMusicListEl.addEventListener('click', e => {
    const btn = e.target?.closest?.('button');
    if (!btn) return;
    if (btn.dataset.gameMusicPreview) toggleGamePreview(btn.dataset.gameMusicPreview);
    else if (btn.dataset.gameMusicUp) moveGameTrack(btn.dataset.gameMusicUp, -1);
    else if (btn.dataset.gameMusicDown) moveGameTrack(btn.dataset.gameMusicDown, 1);
    else if (btn.dataset.gameMusicToggle) toggleGameTrack(btn.dataset.gameMusicToggle);
    else if (btn.dataset.gameMusicDelete) deleteGameTrack(btn.dataset.gameMusicDelete);
  });
  gameMusicListEl.addEventListener('dragstart', e => {
    const row = e.target?.closest?.('[data-game-music-row-id]');
    if (!row) return;
    draggedGameTrackId = row.dataset.gameMusicRowId;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedGameTrackId);
    }
  });
  gameMusicListEl.addEventListener('dragover', e => {
    const row = e.target?.closest?.('[data-game-music-row-id]');
    if (!row || !draggedGameTrackId) return;
    e.preventDefault();
    row.classList?.add('border-sky-400');
  });
  gameMusicListEl.addEventListener('dragleave', e => {
    const row = e.target?.closest?.('[data-game-music-row-id]');
    row?.classList?.remove('border-sky-400');
  });
  gameMusicListEl.addEventListener('drop', e => {
    const row = e.target?.closest?.('[data-game-music-row-id]');
    if (!row || !draggedGameTrackId) return;
    e.preventDefault();
    row.classList?.remove('border-sky-400');
    const targetId = row.dataset.gameMusicRowId;
    const fromId = draggedGameTrackId;
    draggedGameTrackId = null;
    reorderGameTrack(fromId, targetId);
  });
  gameMusicListEl.addEventListener('dragend', () => {
    draggedGameTrackId = null;
  });
}

const gameMusicFileInput = document.getElementById('gameMusicFileInput');
if (gameMusicFileInput) {
  gameMusicFileInput.addEventListener('change', async e => {
    const files = e.target?.files;
    if (files && files.length) await uploadGameFiles(files);
    if (e.target) e.target.value = '';
  });
}

const gameMusicDropzone = document.getElementById('gameMusicDropzone');
if (gameMusicDropzone) {
  gameMusicDropzone.addEventListener('dragover', e => {
    e.preventDefault();
    gameMusicDropzone.classList?.add('border-sky-400', 'bg-slate-900');
  });
  gameMusicDropzone.addEventListener('dragleave', () => {
    gameMusicDropzone.classList?.remove('border-sky-400', 'bg-slate-900');
  });
  gameMusicDropzone.addEventListener('drop', async e => {
    e.preventDefault();
    gameMusicDropzone.classList?.remove('border-sky-400', 'bg-slate-900');
    const files = e.dataTransfer?.files;
    if (files && files.length) await uploadGameFiles(files);
  });
}

// --- Empty-lobby etiquette: quiet lobby music after N idle minutes ---
async function loadLobbyIdle() {
  const idle = await api('/admin/api/lobby-idle');
  document.getElementById('lobbyIdleEnabled').checked = idle.enabled;
  document.getElementById('lobbyIdleMinutes').value = idle.minutes;
}

async function saveLobbyIdle() {
  const status = document.getElementById('lobbyIdleStatus');
  try {
    const idle = await api('/admin/api/lobby-idle', {
      method: 'PUT',
      body: JSON.stringify({
        enabled: document.getElementById('lobbyIdleEnabled').checked,
        minutes: Number(document.getElementById('lobbyIdleMinutes').value),
      }),
    });
    document.getElementById('lobbyIdleMinutes').value = idle.minutes;
    status.textContent = 'Saved';
    status.className = 'text-xs text-emerald-400';
  } catch (err) {
    status.textContent = err.message;
    status.className = 'text-xs text-rose-400';
  }
}

document.getElementById('lobbyIdleEnabled')?.addEventListener('change', saveLobbyIdle);
document.getElementById('lobbyIdleMinutes')?.addEventListener('change', saveLobbyIdle);

// --- Server version and "Update Server" ---
const short = sha => (sha ? String(sha).slice(0, 7) : '?');
let serverWaitTimer = null;

function renderServer(st) {
  document.getElementById('serverChannel').textContent = st.channel;
  document.getElementById('serverRunning').textContent = `v${st.running.version} · ${short(st.running.commit)}`;
  const latest = document.getElementById('serverLatest');
  if (st.latest.error) latest.textContent = `can't check: ${st.latest.error}`;
  else latest.innerHTML = `${st.latest.version ? `v${esc(st.latest.version)} · ` : ''}${esc(short(st.latest.sha))}`
    + (st.latest.title ? `<div class="font-sans text-xs text-slate-400 truncate" title="${esc(st.latest.title)}">${esc(st.latest.title)}</div>` : '');
  const state = document.getElementById('serverState');
  const host = st.host;
  if (st.pending) state.innerHTML = '<span class="text-amber-300">Update requested, waiting for the host…</span>';
  else if (st.updateAvailable) state.innerHTML = '<span class="text-sky-300 font-semibold">Update available</span>';
  else if (st.latest.error) state.textContent = 'Unknown';
  else state.innerHTML = '<span class="text-emerald-300">Up to date</span>';
  const busy = st.players > 0 || st.rooms > 0;
  state.innerHTML += ` <div class="text-xs ${busy ? 'text-amber-300 font-semibold' : 'text-slate-400'}">${busy
    ? `⚠ ${st.players} player${st.players === 1 ? '' : 's'} in ${st.rooms} room${st.rooms === 1 ? '' : 's'}${st.games ? `, ${st.games} game${st.games === 1 ? '' : 's'} in progress` : ''}`
    : 'Nobody is playing'}</div>`;
  document.getElementById('serverHostNote').textContent = host
    ? `Host updater: ${host.message || host.state} (${new Date(host.at).toLocaleString()})`
    : 'Host updater: no report yet.';
  document.getElementById('serverUpdateBtn').disabled = Boolean(st.pending);
}

async function loadServer(refresh = false) {
  const st = await api(`/admin/api/update${refresh ? '?refresh=1' : ''}`);
  renderServer(st);
  return st;
}

// After a request, the server restarts: wait until /api/version reports another commit.
function waitForRestart(fromCommit) {
  clearInterval(serverWaitTimer);
  const started = Date.now();
  serverWaitTimer = setInterval(async () => {
    try {
      const v = await fetch('/api/version', { cache: 'no-store' }).then(r => r.json());
      if (v.commit && v.commit !== fromCommit) {
        clearInterval(serverWaitTimer);
        document.getElementById('serverState').innerHTML = `<span class="text-emerald-300 font-semibold">Updated to v${esc(v.version)} · ${esc(short(v.commit))}</span>`;
        setTimeout(() => loadServer(true).catch(() => {}), 1500);
        return;
      }
    } catch { /* restarting */ }
    if (Date.now() - started > 4 * 60 * 1000) {
      clearInterval(serverWaitTimer);
      loadServer().catch(() => {});
    } else {
      loadServer().catch(() => {});
    }
  }, 4000);
}

const hasServerSection = Boolean(document.getElementById('serverUpdateSection'));
document.getElementById('serverCheckBtn')?.addEventListener('click', () => loadServer(true).catch(err => alert(err.message)));
document.getElementById('serverUpdateBtn')?.addEventListener('click', async () => {
  const st = await loadServer(true);
  const lines = [];
  if (!st.updateAvailable && !st.latest.error) lines.push('This server already runs the newest build. Update (restart) anyway?');
  if (st.players > 0 || st.rooms > 0) {
    lines.push(`⚠ WARNING: people are playing right now.\n${st.players} player${st.players === 1 ? '' : 's'} in ${st.rooms} room${st.rooms === 1 ? '' : 's'}${st.games ? `, ${st.games} game${st.games === 1 ? '' : 's'} in progress` : ''}.\nUpdating closes every room now: all players are kicked and running games end. Waiting is safer: the server updates by itself once nobody is playing.`);
  }
  if (!confirm([...lines, 'Update the server now?'].join('\n\n'))) return;
  await api('/admin/api/update', { method: 'POST', body: '{}' });
  await loadServer();
  waitForRestart(st.running.commit);
});

// --- Quiz voice ---
const VOICE_STATES = {
  elevenlabs: ['text-emerald-300', 'The ElevenLabs voice is working.'],
  google: ['text-emerald-300', 'Google\u2019s voice is working.'],
  basic: ['text-amber-300', 'Using the basic backup voice.'],
  none: ['text-rose-300', 'No voice from the server. The TV reads with its own voice, if it has one.'],
};

function renderVoice(st) {
  const state = document.getElementById('voiceState');
  const [tone, text] = VOICE_STATES[st.voice] || ['text-slate-300', 'Not used since the server started.'];
  state.className = 'text-sm font-semibold ' + tone;
  state.textContent = text;
  document.getElementById('voiceNote').textContent = [st.problem, st.at && 'Last tried ' + new Date(st.at).toLocaleString() + '.'].filter(Boolean).join(' ');
}

async function loadVoice() {
  if (document.getElementById('voiceSection')) renderVoice(await api('/admin/api/voice'));
}

document.getElementById('voiceTestBtn')?.addEventListener('click', async e => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    renderVoice(await api('/admin/api/voice/test', { method: 'POST', body: '{}' }));
  } catch (err) {
    document.getElementById('voiceNote').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// --- Game versions ---
/** The other versions a game can switch to, newest first: { version, hint, install }. */
function versionChoices(g) {
  const here = new Set([...g.installed, g.bundled].filter(Boolean));
  const all = new Map(g.available.filter(v => !v.misfit && !here.has(v.version)).map(v => [v.version, { version: v.version, hint: 'download', install: true }]));
  for (const version of here) all.set(version, { version, hint: version === g.bundled ? 'came with the server' : 'installed', install: false });
  all.delete(g.active);
  // The server says which released version is newer than the one that runs. Nothing newer: every choice is a step back.
  if (all.has(g.newer)) all.get(g.newer).newest = true;
  const order = [...new Set([...g.available.map(v => v.version), ...g.installed, g.bundled])];
  return order.filter(v => all.has(v)).map(v => all.get(v));
}

function gameVersionCard(g) {
  const choices = versionChoices(g);
  const newest = g.available[0];
  const notes = [
    ...g.problems.map(p => `${p.version} does not work: ${p.error}`),
    ...(newest?.misfit && newest.version !== g.active ? [`${newest.version} ${newest.misfit}`] : []),
  ];
  const small = 'shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold disabled:opacity-40';
  return `
    <div class="rounded-xl p-3 space-y-2 border bg-slate-800/80 ${g.newer && !g.pinned ? 'border-sky-500/50' : 'border-slate-700'}">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm font-semibold truncate text-white">${esc(g.icon || '🎮')} ${esc(g.label)}</div>
          <div class="text-[11px] text-slate-400 truncate">${g.active ? `Runs ${esc(g.active)}` : 'Not installed'}${g.pinned ? ' · pinned' : ''}${g.inMemory > 1 ? ` · ${g.inMemory} versions in memory` : ''}</div>
        </div>
        ${g.newer ? `<button data-gv="install" data-id="${esc(g.id)}" data-version="${esc(g.newer)}" class="${small} bg-sky-600 hover:bg-sky-500 text-white">Install ${esc(g.newer)}</button>` : ''}
      </div>
      ${choices.length || g.pinned ? `<div class="flex items-center gap-2">
        ${choices.length ? `<select data-gv-choice aria-label="Another version of ${esc(g.label)}" class="min-w-0 flex-1 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100">
          ${choices.map(c => `<option value="${esc(c.version)}" data-install="${c.install ? '1' : ''}" data-newest="${c.newest ? '1' : ''}">${esc(c.version)} (${c.hint})</option>`).join('')}
        </select>
        <button data-gv="use" data-id="${esc(g.id)}" title="Switch to this version. An older one is pinned: the game stays on it until you unpin" class="${small} bg-slate-700 hover:bg-slate-600 text-slate-100">Use</button>` : ''}
        ${g.pinned
          ? `<button data-gv="unpin" data-id="${esc(g.id)}" title="Go back to the newest version" class="${small} bg-amber-900/60 hover:bg-amber-800 text-amber-200">Unpin</button>`
          : g.active && (g.installed.includes(g.active) || g.bundled === g.active)
            ? `<button data-gv="pin" data-id="${esc(g.id)}" data-version="${esc(g.active)}" title="Stay on ${esc(g.active)}, also when a newer version comes" class="${small} bg-slate-700 hover:bg-slate-600 text-slate-100">Pin</button>` : ''}
      </div>` : ''}
      ${notes.map(n => `<div class="text-[11px] text-amber-300 break-words">${esc(n)}</div>`).join('')}
    </div>`;
}

function setGameVersionsNote(text, bad = false) {
  const note = document.getElementById('gameVersionsNote');
  note.textContent = text;
  note.className = `text-xs mt-1 ${bad ? 'text-rose-300' : 'text-slate-400'}`;
}

async function loadGameVersions(refresh = false, message = '') {
  const list = document.getElementById('gameVersionsList');
  if (!list) return;
  const st = await api(`/admin/api/game-versions${refresh ? '?refresh=1' : ''}`);
  list.innerHTML = st.games.map(gameVersionCard).join('');
  const how = st.auto ? 'New versions install by themselves, except for pinned games.' : 'New versions wait for a click here.';
  setGameVersionsNote([message, how, st.error ? `Cannot read the list of new versions: ${st.error}.` : `Checked ${new Date(st.checkedAt).toLocaleTimeString()}.`].filter(Boolean).join(' '));
}

async function changeGameVersion(btn) {
  const { gv, id } = btn.dataset;
  const picked = gv === 'use' ? btn.parentElement.querySelector('[data-gv-choice]').selectedOptions[0] : null;
  const version = picked ? picked.value : btn.dataset.version;
  const url = `/admin/api/game-versions/${encodeURIComponent(id)}`;
  const body = JSON.stringify({ version });
  const list = document.getElementById('gameVersionsList');
  list.querySelectorAll('button').forEach(b => { b.disabled = true; });
  setGameVersionsNote('Working…');
  try {
    let result;
    if (gv === 'unpin') result = await api(`${url}/pin`, { method: 'DELETE' });
    else {
      const newest = gv === 'install' || picked?.dataset.newest;
      if (newest || picked?.dataset.install) result = await api(`${url}/install`, { method: 'POST', body });
      // Going back to an older version is a choice to stay there. The newest one is not pinned, or the next would never come.
      if (!newest) result = await api(`${url}/pin`, { method: 'PUT', body });
    }
    await loadGameVersions(false, `${id} now runs ${result.version}.`);
    loadGames();
  } catch (err) {
    await loadGameVersions().catch(() => {});
    setGameVersionsNote(`${id} was not changed: ${err.message}`, true);
  }
}

document.getElementById('gameVersionsList')?.addEventListener('click', e => {
  const btn = e.target.closest('[data-gv]');
  if (btn) changeGameVersion(btn);
});
document.getElementById('gameVersionsCheckBtn')?.addEventListener('click', async e => {
  const btn = e.currentTarget;
  btn.disabled = true;
  await loadGameVersions(true).catch(err => setGameVersionsNote(err.message, true));
  btn.disabled = false;
});

Promise.all([loadMe(), loadKeys(), loadGames(), loadLobbyMusic(), loadGameMusic(), loadLobbyIdle(), loadVoice(), loadGameVersions(), hasServerSection ? loadServer() : null]).catch(() => {});
