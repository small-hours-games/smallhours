import { describe, it, expect, vi } from 'vitest';
import { element, loadAdmin } from './admin-kit.js';

const LOBBY = '/admin/api/lobby-music';
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function sampleTracks() {
  return [
    {
      id: 'builtin:LGTM-remix.mp3',
      filename: 'LGTM-remix.mp3',
      title: 'LGTM remix',
      url: '/music/lobby/LGTM-remix.mp3',
      source: 'builtin',
      enabled: false,
      liveShow: false,
      sizeBytes: 3823300,
      xingWarning: false,
    },
    {
      id: 'builtin:Looks-good-to-me-remix.mp3',
      filename: 'Looks-good-to-me-remix.mp3',
      title: 'Looks good to me remix',
      url: '/music/lobby/Looks-good-to-me-remix.mp3',
      source: 'builtin',
      enabled: true,
      liveShow: true,
      sizeBytes: 6369982,
      xingWarning: false,
    },
    {
      id: 'upload:friday-groove.mp3',
      filename: 'friday-groove.mp3',
      title: 'friday groove',
      url: '/music/lobby/uploads/friday-groove.mp3',
      source: 'upload',
      enabled: true,
      liveShow: false,
      sizeBytes: 4000000,
      xingWarning: true,
    },
  ];
}

/** One list of songs on the page. `answers` maps "METHOD address" to an answer; everything else gets the tracks. */
async function open(answers = {}, { url = LOBBY, tracks = sampleTracks(), ...options } = {}) {
  const calls = [];
  const players = [];
  class Audio {
    constructor() { players.push(this); this.pause = vi.fn(); this.play = vi.fn(async () => {}); }
    addEventListener() {}
  }
  const fetch = async (address, opts) => {
    const call = { method: opts.method, url: address, headers: opts.headers, body: typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body };
    calls.push(call);
    const answer = answers[`${call.method} ${address}`];
    return answer ? answer(call) : reply({ tracks });
  };
  const ask = vi.fn(async () => true);
  const { SHAdmin } = loadAdmin(['admin/playlist.js'], { fetch, Audio, ask });
  const box = element();
  const list = SHAdmin.playlist(box, { url, ...options });
  await list.load();
  const press = (act, id) => box.onclick({ target: { closest: () => ({ dataset: { act, id } }) } });
  return { ask, box, list, calls, players, press, songs: () => box.part('songs').innerHTML, order: () => [...box.part('songs').innerHTML.matchAll(/data-song="([^"]*)"/g)].map(m => m[1]) };
}

describe('a list of songs in /admin', () => {
  it('says which song plays first, which has a show and which may fade out early, and deletes only uploads', async () => {
    const { songs } = await open();
    const [off, first, uploaded] = songs().split('<div class="song').slice(1);
    expect(off).not.toContain('Plays first');   // it is switched off
    expect(first).toContain('Plays first');
    expect(first).toContain('Live show');
    expect(first).not.toContain('data-act="delete"');
    expect(uploaded).not.toContain('Plays first');
    expect(uploaded).toContain('Uploaded');
    expect(uploaded).toContain('May fade out too early');
    expect(uploaded).toContain('data-act="delete"');
  });

  it('shows names as text, never as html', async () => {
    const tracks = [{ ...sampleTracks()[2], id: 'upload:"><img src=x>', title: '<img src=x>' }];
    expect((await open({}, { tracks })).songs()).not.toContain('<img');
  });

  it('saves a new order, and goes back when saving fails', async () => {
    let fails = false;
    const byId = Object.fromEntries(sampleTracks().map(t => [t.id, t]));
    const { list, calls, songs, box } = await open({
      [`PUT ${LOBBY}`]: ({ body }) => (fails ? reply({ error: 'Disk full' }, 500) : reply({ tracks: body.tracks.map(t => ({ ...byId[t.id], enabled: t.enabled })) })),
    });
    await list.moveTo('upload:friday-groove.mp3', 1);
    expect(calls.at(-1).body.tracks).toEqual([
      { id: 'builtin:LGTM-remix.mp3', enabled: false },
      { id: 'upload:friday-groove.mp3', enabled: true },
      { id: 'builtin:Looks-good-to-me-remix.mp3', enabled: true },
    ]);

    const before = songs();
    fails = true;
    await list.toggle('upload:friday-groove.mp3');
    expect(box.part('status').textContent).toContain('Disk full');
    expect(songs()).toBe(before);
  });

  it('listens with one player, which stops when its song is deleted', async () => {
    const { list, players, press } = await open();
    press('listen', 'builtin:Looks-good-to-me-remix.mp3');
    expect(players[0].src).toBe('/music/lobby/Looks-good-to-me-remix.mp3');
    press('listen', 'upload:friday-groove.mp3');
    expect(players).toHaveLength(1);
    expect(players[0].src).toBe('/music/lobby/uploads/friday-groove.mp3');
    expect(players[0].play).toHaveBeenCalledTimes(2);
    players[0].pause.mockClear();
    await list.remove('upload:friday-groove.mp3');
    expect(players[0].pause).toHaveBeenCalled();
  });

  it('asks before it deletes, and never deletes a song that came with the server', async () => {
    const { ask, list, calls } = await open();
    const deletes = () => calls.filter(c => c.method === 'DELETE').map(c => c.url);
    await list.remove('builtin:LGTM-remix.mp3');
    expect(ask).not.toHaveBeenCalled();
    ask.mockResolvedValueOnce(false);
    await list.remove('upload:friday-groove.mp3');
    expect(deletes()).toEqual([]);
    await list.remove('upload:friday-groove.mp3');
    expect(deletes()).toEqual([`${LOBBY}/upload%3Afriday-groove.mp3`]);
  });

  it('uploads in pieces of 2 MB, first in the list when asked, and gives up cleanly', async () => {
    const MB = 1024 * 1024;
    const up = `${LOBBY}/uploads/up-1`;
    let fails = false;
    const { list, box, calls } = await open({
      [`POST ${LOBBY}/uploads`]: () => reply({ uploadId: 'up-1', chunkSize: 2 * MB }, 201),
      [`PUT ${up}`]: () => (fails ? reply({ error: 'Chunk write failed' }, 500) : reply({})),
      [`POST ${up}/finish`]: () => reply({ tracks: sampleTracks(), xingWarning: false }, 201),
    });
    const file = (name, size) => ({ name, size, slice: (from, to) => ({ arrayBuffer: async () => new ArrayBuffer(to - from) }) });
    box.part('first').checked = true;
    await list.upload([file('five.mp3', 5 * MB)]);
    expect(calls.find(c => c.url === `${LOBBY}/uploads`).body).toEqual({ filename: 'five.mp3', size: 5 * MB, position: 'first' });
    const pieces = calls.filter(c => c.method === 'PUT');
    expect(pieces.map(c => [Number(c.headers['X-Chunk-Offset']), c.body.byteLength])).toEqual([[0, 2 * MB], [2 * MB, 2 * MB], [4 * MB, MB]]);
    expect(calls.some(c => c.url === `${up}/finish`)).toBe(true);
    expect(box.part('upload').textContent).toBe('1 song is added.');

    calls.length = 0;
    fails = true;
    await list.upload([file('broken.mp3', 1024), file('next.mp3', 1024)]);
    expect(calls.map(c => c.method)).toEqual(['POST', 'PUT', 'DELETE']);
    expect(box.part('upload').textContent).toBe('broken.mp3 was not uploaded: Chunk write failed');
  });

  it('says how many TVs start from the first song', async () => {
    const { list, box } = await open({ [`POST ${LOBBY}/restart`]: () => reply({ notifiedHosts: 2 }) });
    await list.restart();
    expect(box.part('status').textContent).toBe('2 TVs start from the first song.');
  });

  it('listens only to the answer to the latest change', async () => {
    const waiting = [];
    const byId = Object.fromEntries(sampleTracks().map(t => [t.id, t]));
    const { list, order } = await open({ [`PUT ${LOBBY}`]: call => new Promise(resolve => waiting.push({ ...call, resolve })) });
    const one = list.moveTo('upload:friday-groove.mp3', 1);
    const two = list.moveTo('upload:friday-groove.mp3', 0);
    waiting[1].resolve(reply({ tracks: waiting[1].body.tracks.map(t => byId[t.id]) }));
    await two;
    expect(order()[0]).toBe('upload:friday-groove.mp3');
    waiting[0].resolve(reply({ error: 'Too late' }, 500));
    await one;
    expect(order()[0]).toBe('upload:friday-groove.mp3');
  });

  it('gives a game a song that is already on the server', async () => {
    const url = '/admin/api/game-music/card-palace';
    const library = [{ key: 'lobby::builtin:LGTM-remix.mp3', sourceScope: 'lobby', sourceLabel: 'Lobby Music', id: 'builtin:LGTM-remix.mp3', title: 'LGTM remix' }];
    const load = '/admin/api/game-music?scope=card-palace';
    const added = { ...sampleTracks()[0], id: 'upload:LGTM-remix.mp3', source: 'upload', enabled: true };
    const { list, box, calls, songs } = await open({
      [`GET ${load}`]: () => reply({ tracks: [], library }),
      [`POST ${url}/apply`]: () => reply({ tracks: [added], library }, 201),
    }, { url, load, library: true });
    expect(box.part('library').innerHTML).toContain('LGTM remix (Lobby Music)');
    box.part('library').value = library[0].key;
    box.part('first').checked = true;
    await list.apply();
    expect(calls.at(-1).body).toEqual({ sourceScope: 'lobby', trackId: 'builtin:LGTM-remix.mp3', position: 'first' });
    expect(songs()).toContain('LGTM-remix.mp3');
    expect(box.part('upload').textContent).toBe('LGTM remix is added.');
  });
});
