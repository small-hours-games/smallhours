// Plays a game on the TV and counts its frames: smallhours bench and smallhours stress.
import path from 'node:path';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gameHere, findCheckout, openRoom, startServer } from './checkout.js';
import { bridge, openPage } from './bridge.js';
import { createTv } from './tv.js';
import { PILOTS } from './pilots.js';
import { runPhones, MAX_PHONES } from './phones.js';

const LATE_MS = 21, FREEZE_MS = 100;

/** Runs in the page: notes every frame. No new objects while it counts. */
function sampler() {
  if (window.top !== window || window.__shBench) return;
  const times = new Float32Array(60 * 60 * 5);
  let shown = null, n = 0, last = 0, on = false, startAt = 0, readyAt = 0, quiet = 0, games = 0, over = false;
  const step = now => {
    if (!on) return;
    if (last && n < times.length) times[n++] = now - last;
    last = now;
    requestAnimationFrame(step);
  };
  const begin = () => { n = 0; last = 0; if (!on) { on = true; requestAnimationFrame(step); } };
  setInterval(() => {                                 // built: a game is there and the loading cards are gone
    if (!startAt || readyAt) return;
    const loading = document.querySelector('.card-loader:not(.is-done)');
    if (loading) quiet = 0; else if (!quiet) quiet = performance.now();
    else if (performance.now() - quiet > 400) readyAt = quiet;
  }, 100);
  window.__shBench = {
    heard(text) {
      if (text.includes('"type":"MINI_GAME_STARTING"') && !startAt) { startAt = performance.now(); readyAt = quiet = 0; over = false; games += 1; begin(); }
      if (shown && startAt && text.includes('"type":"GAME_STATE"')) { setTimeout(shown); shown = null; }   // after the page has drawn it
      if (text.includes('"sessionPoints"')) { over = true; startAt = 0; }
    },
    onGame(fn) { shown = fn; },
    state: () => ({ games, over, started: startAt > 0, ready: readyAt > 0, loadMs: readyAt ? Math.round(readyAt - startAt) : null }),
    /** What was counted since the last call, and count on from here. */
    take(late, freeze) {
      const list = Array.from(times.subarray(0, n)), sorted = list.slice().sort((a, b) => a - b);
      const ms = list.reduce((a, b) => a + b, 0), canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const out = {
        frames: list.length, seconds: ms / 1000, late: list.filter(t => t > late).length, freezes: list.filter(t => t >= freeze).length,
        worst: Math.round(sorted.at(-1) || 0), p99: Math.round((sorted[Math.floor(sorted.length * 0.99)] || 0) * 10) / 10,
        size: canvas && canvas.width * canvas.height > 3e5 ? `${canvas.width}x${canvas.height}` : `page ${innerWidth}x${innerHeight}`,
      };
      n = 0;
      return out;
    },
  };
}

/** The "Restart game" button of a development server lies over the picture, which costs a TV frames. */
const withoutButton = (file, text) => (file === '/js/live-dev.js' ? '' : text);

/** Runs in the page: the loading cards stay until the first game is there, so nobody has to look at the lobby. */
function straightToGame() {
  const cover = window.SH?.loadingCover;
  if (!cover) return;
  const { show, hide } = cover;
  let held = true;
  cover.show = o => show(held ? { ...o, after: 0, limit: 150000 } : o);
  cover.hide = () => { if (!held) hide(); };
  window.__shBench?.onGame(() => { held = false; hide(); });
}
export const holdCover = (file, text) => (file === '/js/card-loader.js' ? `${text}\n;(${straightToGame})();` : text);

/** The game keeps the resolution it starts with, instead of lowering it when frames come late. */
export const holdResolution = (file, text, pixels) => (file === '/js/stage-3d.js'
  ? `${text}\n;(function(){var S=window.SH&&SH.stage3d,make=S&&S.createFrameGovernor;if(make)S.createFrameGovernor=function(set,start){var g=make(set,start);return{pixels:${pixels ? `function(){return ${Number(pixels)}}` : 'g.pixels'},tick:function(){}}}})();` : text);

const fps = m => (m.seconds ? m.frames / m.seconds : 0);
const mid = list => { const s = [...list].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/** "place=stadium,level=hard" -> { place: 'stadium', level: 'hard' } */
export function readOptions(text) {
  if (text === undefined) return undefined;
  const out = {};
  for (const part of String(text).split(',')) {
    const [, key, value] = /^\s*(\w+)\s*=\s*(.+?)\s*$/.exec(part) || [];
    if (!key) throw new Error('--set wants key=value, such as --set place=stadium,level=hard');
    out[key] = value === 'true' ? true : value === 'false' ? false : /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value;
  }
  return out;
}

export async function pilotFor(root, game) {
  const own = path.join(root, 'games', game.folder, 'pilot.js');
  return existsSync(own) ? (await import(pathToFileURL(own).href)).default : PILOTS[game.id];
}

/** What the pretend phones can do in a game, in words. */
export const playsHow = (entry, pilot) => (pilot?.tick ? 'the phones play with simple input' : /^(quiz|music-quiz)$/.test(entry.type) ? 'the phones answer at random'
  : entry.aiMax ? 'the game\u2019s own AI plays for the phones' : 'the phones only take their seats: this game has no AI or pilot.js to play for them');

/** Everything that is open during a measurement; `close` takes it all down again. */
async function setUp({ root, game, flags, io }) {
  const open = [];
  const close = async () => { for (const fn of open.reverse()) await fn().catch(() => {}); };
  try {
    let tv = null, base = typeof flags.cdp === 'string' ? flags.cdp : null, notes = [];
    if (!base) {
      tv = createTv(io, typeof flags.device === 'string' ? flags.device : undefined);
      await tv.connect();
      const s = await tv.status(), busy = tv.inUse(s);
      if (busy && !flags.force) throw new Error(`${busy}. Nothing was started. Try again later, or add --force to take the screen anyway.`);
      if (!s.app) throw new Error('the dev app is not on this TV. Build it with FLAVOR=dev ./build.sh in android-tv/ and install it with adb.');
      if (s.hours > 72) notes.push(`The TV has been on for ${Math.round(s.hours / 24)} days, which makes every 3D game slow. Restart it first: smallhours tv restart`);
      if (s.hours < 0.05) notes.push('The TV was restarted a moment ago and is slow for the first minutes.');
      io.out(`TV: ${s.model}, Android ${s.android}, on for ${round(s.hours)} h`);
    } else { notes.push('Measured in a browser on a computer, not on the TV: only good for trying this out.'); }
    for (const n of notes) io.err(`Note: ${n}`);
    const server = await startServer(root, { game: game.id, quiet: true, io });
    open.push(server.stop);
    if (tv) {
      open.push(async () => { await tv.unforward(); await tv.closeApp(); });
      await tv.closeApp();
      await tv.openApp();
      base = await tv.debuggerUrl();
    }
    const page = await openPage(base, io.WebSocket), errors = new Set();
    const web = await bridge(page, server.url, {
      Socket: io.WebSocket, scripts: [sampler], edit: (file, text) => { const page = holdCover(file, withoutButton(file, text)); return flags.auto ? page : holdResolution(file, page, flags.pixels); },
      onError: text => { const line = text.split('\n')[0]; if (!errors.has(line)) { errors.add(line); io.err(`Error on the TV page: ${line}`); } },
    });
    open.push(async () => web.close());
    const { games } = await (await fetch(`${server.url}/api/games`)).json();
    return { tv, page, web, server, games, notes, errors, close };
  } catch (err) { await close(); throw err; }
}

async function memory(ctx) {
  await ctx.page.call('HeapProfiler.collectGarbage').catch(() => {});
  const m = await ctx.page.call('Performance.getMetrics').catch(() => ({ metrics: [] })), get = n => m.metrics.find(x => x.name === n)?.value;
  return { heapMB: get('JSHeapUsedSize') ? round(get('JSHeapUsedSize') / 1048576) : null, nodes: get('Nodes') ?? null, appMB: ctx.tv ? await ctx.tv.memory().catch(() => null) : null };
}

/** Opens a room, lets phones start the game, and gives control when the picture is built. */
async function begin(ctx, { entry, phones, options, pilot, rounds, io, stop }) {
  const code = await openRoom(ctx.server.url, io);
  await ctx.web.goto(`/host/${code}?tv=1`);
  await until(() => ctx.page.run('!!window.__shBench && document.readyState === "complete"').catch(() => false), 40, 'the TV page did not load', io, stop);
  await io.sleep(1500);
  let failed = null, ended = false;
  const quit = new AbortController();
  const onStop = () => quit.abort();
  stop.addEventListener('abort', onStop, { once: true });
  const done = runPhones({ server: ctx.server.url, code, game: entry.type, count: phones, io: { ...io, out() {} }, signal: quit.signal, options, pilot, auto: Boolean(entry.aiMax), rounds })
    .then(() => { ended = true; }, err => { failed = err; });
  const look = async () => { if (failed) throw failed; return ctx.page.run('__shBench.state()'); };
  const leave = async () => { stop.removeEventListener('abort', onStop); quit.abort(); await done; };
  try {
    await until(async () => (await look()).ready, 120, 'the game did not start on the TV within 2 minutes', io, stop);
    return { look, leave, get ended() { return ended; } };
  } catch (err) { await leave(); throw err; }
}

async function until(test, seconds, problem, io, stop) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await io.sleep(300)) {
    if (stop.aborted) throw new Error('stopped');
    if (await test()) return;
  }
  throw new Error(problem);
}

const take = ctx => ctx.page.run(`__shBench.take(${LATE_MS}, ${FREEZE_MS})`);

/** Waits so many seconds; stops earlier when the game is over. True when the whole time passed. */
async function during(seconds, run, io, stop) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await io.sleep(Math.max(0, Math.min(500, end - Date.now())))) {
    if (stop.aborted) throw new Error('stopped');
    const s = await run.look();
    if (s.over || run.ended) return false;
  }
  return true;
}

async function oneRun(ctx, o) {
  const run = await begin(ctx, { ...o, rounds: 1 });
  try {
    const { loadMs } = await run.look(), loading = await take(ctx);
    const warm = await during(o.warmup, run, o.io, o.stop);
    await take(ctx);
    const whole = warm && await during(o.seconds, run, o.io, o.stop);
    const m = await take(ctx);
    return { fps: round(fps(m)), latePercent: round(100 * m.late / Math.max(1, m.frames), 2), late: m.late, frames: m.frames, seconds: round(m.seconds), worstMs: m.worst, p99Ms: m.p99, freezes: m.freezes,
      loadMs, loadFreezes: loading.freezes, loadWorstMs: loading.worst, size: m.size, ...(whole ? {} : { short: true }), ...await memory(ctx) };
  } finally { await run.leave(); }
}

function average(runs) {
  const out = {};
  for (const k of ['fps', 'latePercent', 'worstMs', 'p99Ms', 'freezes', 'loadMs', 'heapMB', 'appMB']) { const v = runs.map(r => r[k]).filter(Number.isFinite); out[k] = v.length ? round(mid(v), 2) : null; }
  return { ...out, size: runs.at(-1).size };
}

const whole = (value, or, lo, hi, name) => {
  const n = value === undefined ? or : Number(value === true ? NaN : value);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${name} must be a number from ${lo} to ${hi}.`);
  return n;
};

function phoneCount(flags, entry, full) {
  const most = Math.min(MAX_PHONES, entry.max);
  const least = entry.aiMax || entry.min <= 1 ? 1 : entry.min;
  return Math.round(whole(flags.phones, full ? most : least, 1, most, '--phones'));
}

async function prepare(rest, flags, io) {
  const root = findCheckout(io.cwd()), game = gameHere(root, rest[0], io.cwd());
  if (!game) throw new Error('which game? For example: smallhours bench runner');
  if (flags.pixels !== undefined) {
    if (flags.auto) throw new Error('--pixels holds the resolution and --auto lets it go: use one of them.');
    whole(flags.pixels, 0, 2e5, 9e6, '--pixels');
  }
  const stop = new AbortController(), off = io.onStop(() => stop.abort());
  return { root, game, stop: stop.signal, off, options: readOptions(flags.set), pilot: await pilotFor(root, game) };
}

const entryOf = (ctx, game) => {
  const entry = ctx.games.find(g => g.type === game.id);
  if (!entry) throw new Error(`the local server did not load "${game.id}". See: smallhours check ${game.folder}`);
  return { ...entry, min: entry.min ?? entry.minPlayers, max: entry.max ?? entry.maxPlayers };
};

export async function bench(rest, flags, io, table) {
  const seconds = whole(flags.seconds, 30, 5, 280, '--seconds'), warmup = whole(flags.warmup, 10, 0, 120, '--warmup'), runs = Math.round(whole(flags.runs, 3, 1, 20, '--runs'));
  const least = flags['min-fps'] === undefined ? null : whole(flags['min-fps'], 0, 1, 240, '--min-fps');
  const before = typeof flags.against === 'string' ? JSON.parse(await io.readFile(flags.against)) : null;
  const p = await prepare(rest, flags, io), { root, game, stop } = p;
  if (before && before.game !== game.id) io.err(`Note: ${flags.against} is about ${before.game}, not ${game.id}.`);
  let ctx = null;
  try {
    ctx = await setUp({ root, game, flags, io });
    await ctx.page.call('Performance.enable').catch(() => {});
    const entry = entryOf(ctx, game), phones = phoneCount(flags, entry, false), base = { seconds, warmup, io, stop };
    io.out(`${entry.label || game.id} ${game.version}: ${runs} x ${seconds} s with ${phones} ${phones === 1 ? 'phone' : 'phones'}; ${playsHow(entry, p.pilot)}.\n`);
    const all = [];
    for (let i = 0; i < runs; i++) {
      const r = await oneRun(ctx, { ...base, entry, phones, options: p.options, pilot: p.pilot });
      all.push(r);
      io.err(`run ${i + 1}: ${r.fps} fps, ${r.latePercent} % late, worst ${r.worstMs} ms, loaded in ${round(r.loadMs / 1000)} s${r.short ? ` (the game ended after ${r.seconds} s)` : ''}`);
    }
    // The same TV on a known game: a slow TV is not blamed on this one.
    let control = null;
    const other = game.id !== 'pingpong' && flags.control !== false && ctx.games.find(g => g.type === 'pingpong');
    if (other) {
      control = await oneRun(ctx, { ...base, entry: entryOf(ctx, { id: 'pingpong' }), phones: 1, options: { place: 'rooftop' }, pilot: PILOTS.pingpong });
      io.err(`control, Ping Pong: ${control.fps} fps, ${control.latePercent} % late`);
    }
    const result = { format: 1, game: game.id, version: game.version, at: new Date().toISOString(), device: ctx.tv?.device || 'browser', settings: p.options || {}, phones, seconds, holdsResolution: !flags.auto, ...(flags.pixels ? { pixels: Number(flags.pixels) } : {}), ...average(all), runs: all, ...(control ? { control } : {}), errors: [...ctx.errors] };
    if (typeof flags.save === 'string') await io.write(flags.save, JSON.stringify(result, null, 2) + '\n');
    if (flags.json) io.out(JSON.stringify(result, null, 2));
    else {
      const rows = [['Frames a second', 'fps', 1, ''], ['Late frames', 'latePercent', -1, ' %'], ['Slowest 1 %', 'p99Ms', -1, ' ms'], ['Worst frame', 'worstMs', -1, ' ms'], ['Freezes (100 ms or more)', 'freezes', -1, ''], ['Loading', 'loadMs', -1, ' ms'], ['Script memory', 'heapMB', -1, ' MB'], ['App memory', 'appMB', -1, ' MB']];
      io.out('');
      table(io, ['', 'Now', ...(before ? ['Before', ''] : [])], rows.filter(r => result[r[1]] !== null).map(([name, k, good, unit]) => {
        const d = before && Number.isFinite(before[k]) ? result[k] - before[k] : 0, much = Math.abs(d) > Math.max(k === 'fps' ? 0.5 : 0.3, Math.abs(before?.[k] || 0) * (k === 'fps' ? 0.01 : 0.1));
        return [name, `${result[k]}${unit}`, ...(before ? [`${before[k] ?? '-'}${unit}`, much ? (d * good > 0 ? 'better' : 'WORSE') : 'same'] : [])];
      }));
      io.out(`\nPicture: ${result.size}${flags.auto ? ', and the game may lower it' : ', held'}. Middle value of ${runs} ${runs === 1 ? 'run' : 'runs'}.`);
      if (control && control.fps < 57 && ctx.tv) io.out(`Ping Pong also ran slowly (${control.fps} fps), so the TV itself is slow now. Restart it (smallhours tv restart), wait two minutes and measure again.`);
    }
    if (typeof flags.save === 'string') io.err(`Saved in ${flags.save}.`);
    if (least !== null && result.fps < least) { io.err(`Too slow: ${result.fps} fps, and --min-fps asks for ${least}.`); return 1; }
    return 0;
  } finally { p.off(); await ctx?.close(); }
}

export async function stress(rest, flags, io, table) {
  const minutes = whole(flags.minutes, 10, 0.5, 600, '--minutes'), piece = Math.min(60, minutes * 60 / 4);
  const p = await prepare(rest, flags, io), { root, game, stop } = p;
  let ctx = null;
  try {
    ctx = await setUp({ root, game, flags, io });
    await ctx.page.call('Performance.enable').catch(() => {});
    const entry = entryOf(ctx, game), phones = phoneCount(flags, entry, true);
    io.out(`${entry.label || game.id} ${game.version}: ${minutes} minutes with ${phones} phones in one room; ${playsHow(entry, p.pilot)}.`);
    const run = await begin(ctx, { entry, phones, options: p.options, pilot: p.pilot, rounds: Infinity, io, stop });
    const rows = [], problems = [];
    try {
      await take(ctx);
      const from = Date.now(), end = from + minutes * 60_000;
      let idleSince = 0, mark = Date.now(), seen = 1;
      while (Date.now() < end && !problems.length) {
        await io.sleep(1000);
        if (stop.aborted) break;
        const s = await run.look();
        if (s.games > seen) { seen = s.games; io.err(`game ${seen} has started`); }
        idleSince = s.started ? 0 : idleSince || Date.now();
        if (idleSince && Date.now() - idleSince > 90_000) problems.push(`Game ${s.games + 1} did not start within 90 seconds after game ${s.games}.`);
        if (Date.now() - mark < piece * 1000 && Date.now() < end) continue;
        const m = await take(ctx), mem = await memory(ctx);
        await take(ctx);                                       // collecting the garbage made a frame late
        mark = Date.now();
        rows.push({ minute: round((mark - from) / 60_000), game: s.games, fps: round(fps(m)), latePercent: round(100 * m.late / Math.max(1, m.frames), 2), worstMs: m.worst, freezes: m.freezes, ...mem });
        const r = rows.at(-1);
        io.err(`${String(r.minute).padStart(5)} min  game ${r.game}  ${r.fps} fps  ${r.latePercent} % late  worst ${r.worstMs} ms  ${r.heapMB ?? '-'} MB script${r.appMB ? `  ${r.appMB} MB app` : ''}`);
      }
      problems.push(...judge(rows));
      const games = (await run.look()).games, result = { format: 1, game: game.id, version: game.version, at: new Date().toISOString(), device: ctx.tv?.device || 'browser', minutes, phones, games, rows, problems, errors: [...ctx.errors] };
      if (typeof flags.save === 'string') await io.write(flags.save, JSON.stringify(result, null, 2) + '\n');
      if (flags.json) io.out(JSON.stringify(result, null, 2));
      else {
        io.out('');
        table(io, ['Minute', 'Game', 'Fps', 'Late', 'Worst', 'Freezes', 'Script', 'App'], rows.map(r => [r.minute, r.game, r.fps, `${r.latePercent} %`, `${r.worstMs} ms`, r.freezes, r.heapMB ? `${r.heapMB} MB` : '-', r.appMB ? `${r.appMB} MB` : '-']));
        io.out(`\n${games} ${games === 1 ? 'game was' : 'games were'} started in the same room.`);
        if (games < 2) io.out('Only one game fitted in this time, so starting a second one was not tested. Use more --minutes, or a shorter game with --set.');
        io.out(problems.length ? problems.map(x => `✗ ${x}`).join('\n') : ctx.errors.size ? '✗ The page had errors, see above.' : '✓ No slowdown and no growing memory seen.');
      }
      return problems.length || ctx.errors.size ? 1 : 0;
    } finally { await run.leave(); }
  } finally { p.off(); await ctx?.close(); }
}

/** What went wrong over time. The first piece is left out: the TV is still loading things then. */
export function judge(rows) {
  const out = [], r = rows.slice(1);
  if (r.length < 3) return out;
  const part = Math.max(1, Math.floor(r.length / 3)), at = (k, list) => mid(list.map(x => x[k]).filter(Number.isFinite));
  const first = r.slice(0, part), last = r.slice(-part);
  if (at('fps', first) - at('fps', last) > 3) out.push(`It got slower: ${at('fps', first)} fps at first, ${at('fps', last)} at the end.`);
  const usual = at('fps', r);
  if (usual < 55) out.push(`It is slow all the time: ${usual} fps in the middle, and a TV shows 60.`);
  for (const [k, what, least] of [['heapMB', 'Script memory', 15], ['appMB', 'App memory', 80]]) {
    const a = at(k, first), b = at(k, last);
    if (b - a > Math.max(least, a * 0.25)) out.push(`${what} grew from ${a} to ${b} MB.`);
  }
  return out;
}
