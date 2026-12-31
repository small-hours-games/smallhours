// Making a game: new, dev, check, release.
import os from 'node:os';
import path from 'node:path';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import { findCheckout, gameHere, openRoom, startServer } from './checkout.js';
import { bridge, openPage } from './bridge.js';
import { createTv } from './tv.js';
import { runPhones, MAX_PHONES } from './phones.js';
import { pilotFor, playsHow, readOptions } from './bench.js';

const KINDS = ['card', 'arcade', 'quiz', 'party', 'board', 'word', 'motion', 'dev'];

/** The template's names in a file, changed to the new game's: ids, functions and variables that would clash. */
export function rename(text, { id, label, short }) {
  const Big = short[0].toUpperCase() + short.slice(1);
  return text
    .replace(/^\/\/ Copy this folder to .*\n/m, '')
    .replace(/_template(?=')/g, id)
    .replace(/label: 'Match Up'/, `label: '${label.replace(/[\\']/g, '\\$&')}'`)
    .replace(/^( *)max: 6,$/m, '$&\n$1hidden: true, // until it is ready: /admin shows it in the lobby')
    .replace(/the card game template/g, label.replace(/[\\']/g, '\\$&'))
    .replace(/\bEX_TABLE\b/g, `${short.toUpperCase()}_TABLE`)
    .replace(/\bexampleSection\b/g, `${short}Section`)
    .replace(/\brenderExample(?=State\b|\b)/g, `render${Big}`)
    .replace(/\bex(?=[A-Z])/g, short);
}

export async function newGame(rest, flags, io) {
  const id = String(rest[0] || ''), kind = id.split('-')[0];
  if (!/^[a-z]+(-[a-z0-9]+)+$/.test(id) || !KINDS.includes(kind)) {
    io.err(`A game needs a name like card-mygame: small letters, and first its kind (${KINDS.join(', ')}).`);
    return 2;
  }
  const root = findCheckout(io.cwd()), to = path.join(root, 'games', id), bare = id.slice(kind.length + 1);
  const taken = readdirSync(path.join(root, 'games')).find(f => f === id || f.replace(/^[a-z]+-/, '') === bare);
  if (taken) throw new Error(`games/${taken} is there already. Take another name.`);
  const label = typeof flags.label === 'string' ? flags.label.trim().slice(0, 40) : bare.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  const short = bare.replace(/-(.)/g, (_m, c) => c.toUpperCase()).replace(/^\d+/, '') || 'game';
  const from = path.join(root, 'games/_template');
  await fs.cp(from, to, { recursive: true, errorOnExist: true, force: false });
  for (const file of await fs.readdir(to, { recursive: true })) {
    if (/\.(js|json|html|css)$/.test(file)) {
      const at = path.join(to, file), text = await fs.readFile(at, 'utf8');
      await fs.writeFile(at, file === 'game.json' ? text.replace('"_template"', `"${id}"`) : rename(text, { id, label, short }).replace("category: 'card'", `category: '${kind}'`));
    }
  }
  io.out(`Made games/${id} ("${label}"), a small card game that already works. It is hidden until it is ready.\n`);
  if (kind !== 'card') io.out(`The only template is a card game, so change the rules and both screens for your ${kind} game.\n`);
  io.out(`  smallhours dev ${id}     play it, and see every saved change at once`);
  io.out(`  smallhours check ${id}   what is still missing`);
  io.out('\nThe guide is games/README.md.');
  return 0;
}

const lanAddress = () => Object.values(os.networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal && !/^(172\.1[6-9]|172\.2\d|172\.3[01]|100\.)/.test(a.address))?.address || '127.0.0.1';

export async function dev(rest, flags, io) {
  const root = findCheckout(io.cwd()), game = gameHere(root, rest[0], io.cwd()), options = readOptions(flags.set);
  const phones = flags.phones === undefined ? 0 : Number(flags.phones === true ? NaN : flags.phones);
  if (flags.phones !== undefined && (!Number.isInteger(phones) || phones < 1 || phones > MAX_PHONES)) { io.err(`--phones must be a whole number from 1 to ${MAX_PHONES}.`); return 2; }
  if (phones && !game) { io.err('--phones needs a game to vote for: smallhours dev card-mygame --phones 3'); return 2; }
  const port = flags.port === undefined ? undefined : Number(flags.port);
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) { io.err('--port must be a port number.'); return 2; }
  const stop = new AbortController(), off = io.onStop(() => stop.abort()), closing = [];
  const stopped = new Promise(resolve => stop.signal.addEventListener('abort', resolve, { once: true }));
  try {
    let tv = null;
    if (flags.tv) {
      tv = createTv(io, typeof flags.device === 'string' ? flags.device : undefined);
      await tv.connect();
      const busy = tv.inUse(await tv.status());
      if (busy && !flags.force) throw new Error(`${busy}. Nothing was started. Add --force to take the screen anyway.`);
    }
    const server = await startServer(root, { game: game?.id, port, io });
    closing.push(server.stop);
    const code = await openRoom(server.url, io), lan = `http://${lanAddress()}:${server.port}`, phone = `${lan}/player/${code}`;
    io.out(`\nRoom ${code}${game ? ` for ${game.folder}` : ''}\n`);
    io.out(`  TV:     ${server.url}/host/${code}?tv=1`);
    io.out(`  Phones: ${phone}\n`);
    const qr = await io.qr(phone);
    if (qr) io.out(qr);
    io.out('A saved file in games/ is live within two seconds; press R on the TV page to start a running game again.');
    io.out('Motion sensors need HTTPS: try those games with real phones on dev.smallhours.se.');
    if (tv) {
      closing.push(async () => { await tv.unforward(); await tv.closeApp(); });
      await tv.closeApp();
      await tv.openApp();
      const web = await bridge(await openPage(await tv.debuggerUrl(), io.WebSocket), server.url, { Socket: io.WebSocket, onError: text => io.err(`Error on the TV page: ${text.split('\n')[0]}`) });
      closing.push(async () => web.close());
      await web.goto(`/host/${code}?tv=1`);
      io.out('The room is on the TV.');
    }
    if (flags.open && !await io.openUrl(`${server.url}/host/${code}?tv=1`)) io.err('Could not open a browser. Open the TV link yourself.');
    if (phones) {
      const entry = (await (await fetch(`${server.url}/api/games`)).json()).games.find(g => g.type === game.id), pilot = await pilotFor(root, game);
      if (!entry) throw new Error(`the server did not load "${game.id}". See: smallhours check ${game.folder}`);
      io.out(`${phones} pretend ${phones === 1 ? 'phone joins' : 'phones join'}; ${playsHow(entry, pilot)}.`);
      runPhones({ server: server.url, code, game: game.id, count: phones, io, signal: stop.signal, options, pilot, auto: Boolean(entry.aiMax), rounds: Infinity })
        .catch(err => { if (!stop.signal.aborted) io.err(`The pretend phones stopped: ${err.message}`); });
    }
    io.out('Stop with Ctrl+C.');
    await Promise.race([stopped, server.exited]);
    if (!stop.signal.aborted) throw new Error('the server stopped');
    io.out('\nStopped.');
    return 0;
  } finally { off(); stop.abort(); for (const fn of closing.reverse()) await fn().catch(() => {}); }
}

const last = (r, n = 25) => (String(r.stdout) + r.stderr).trim().split('\n').slice(-n).join('\n');
const git = async (io, root, ...args) => {
  const r = await io.exec('git', ['-C', root, ...args]);
  if (r.code !== 0) throw new Error(`git ${args[0]}: ${r.stderr.trim() || 'is git installed?'}`);
  return String(r.stdout).trim();
};
const newer = (a, b) => {
  const x = String(a).split(/[.-]/), y = String(b).split(/[.-]/);
  for (let i = 0; i < 3; i++) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]);
  return /-/.test(b) && a !== b;
};

/** Loads the game with the checkout's own code, in a process of its own. */
const LOAD = `const [dir] = process.argv.slice(1);
const { importGame } = await import(process.cwd() + '/src/games/loader.js'), { platformSdk } = await import(process.cwd() + '/src/games/sdk.js');
try { const g = await importGame(dir, platformSdk); console.log(JSON.stringify({ id: g.id, label: g.label, hidden: Boolean(g.hidden), client: g.hasClientFiles, tile: g.hasLobbyTile, about: Boolean(g.about && g.aboutSv && g.taglineSv) })); process.exit(0); }
catch (err) { console.log(String(err?.message || err)); process.exit(1); }`;

/** Everything that can be known about a game without playing it: { ok, info }. */
export async function inspect(root, game, io) {
  const dir = path.join(root, 'games', game.folder), node = (...args) => io.exec(process.execPath, args, { cwd: root });
  let bad = 0, info = null;
  const good = t => io.out(`✓ ${t}`), note = t => io.out(`• ${t}`), fail = (t, more) => { bad += 1; io.out(`✗ ${t}`); if (more) io.out(more.replace(/^/gm, '    ')); };
  io.out(`${game.folder} ${game.version}\n`);

  const scripts = (await fs.readdir(dir, { recursive: true })).filter(f => f.endsWith('.js') && !f.includes('node_modules'));
  const broken = (await Promise.all(scripts.map(async f => ({ f, r: await node('--check', path.join(dir, f)) })))).filter(x => x.r.code !== 0);
  if (broken.length) for (const { f, r } of broken) fail(`${f} has a mistake`, last(r, 8)); else good(`${scripts.length} scripts without syntax mistakes`);

  const loaded = await node('--input-type=module', '-e', LOAD, dir);
  if (loaded.code !== 0) fail(`the server would not load it: ${last(loaded, 3)}`);
  else {
    info = JSON.parse(String(loaded.stdout).trim().split('\n').pop());
    good(`the server loads it as "${info.label}" (${info.id})${info.hidden ? ', hidden in the lobby' : ''}`);
    if (!info.client) note('it has no screens yet (client/tv.js, client/phone.js)');
    if (!info.tile) note('no picture for the lobby yet (client/tile.svg)');
    if (!info.about) note('about, aboutSv or taglineSv is missing in index.js; the front page and the lobby show them');
  }

  const vitest = path.join(root, 'node_modules/vitest/vitest.mjs');
  if (!existsSync(vitest)) fail('the tests did not run: npm ci is needed first');
  else {
    const tests = scripts.filter(f => f.endsWith('.test.js'));
    if (!tests.length) note('it has no tests');
    else { const r = await node(vitest, 'run', `games/${game.folder}/`); if (r.code) fail('its tests fail', last(r)); else good(`its tests pass (${tests.length} ${tests.length === 1 ? 'file' : 'files'})`); }
    const list = path.join(root, 'tests/frontend/i18n.test.js');
    if (existsSync(list) && !readFileSync(list, 'utf8').includes(`'${game.folder}'`)) note('its texts are not checked for Swedish: add it to TRANSLATED in tests/frontend/i18n.test.js when they are translated');
    else { const r = await node(vitest, 'run', 'tests/frontend/i18n.test.js', 'tests/games/front-page-texts.test.js'); if (r.code) fail('Swedish or front page texts are missing', last(r)); else good('the Swedish texts are there'); }
  }

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'smallhours-'));
  try {
    const r = await node('scripts/game-package.mjs', 'pack', game.folder, tmp);
    if (r.code) fail('it cannot be packed', last(r, 3)); else good(`its package is ${Math.ceil((await fs.stat(path.join(tmp, (await fs.readdir(tmp))[0]))).size / 1024)} kB`);
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }

  try {
    const base = await git(io, root, 'rev-parse', '--verify', 'origin/dev'), folder = `games/${game.folder}`;
    const before = await io.exec('git', ['-C', root, 'show', `${base}:${folder}/game.json`]);
    const usesSdk = scripts.some(f => !f.endsWith('.test.js') && /_sdk\//.test(readFileSync(path.join(dir, f), 'utf8')));
    const where = [folder, ...(usesSdk ? ['games/_sdk'] : []), ':(exclude)*.test.js'];
    const changed = await git(io, root, 'diff', '--name-only', base, '--', ...where) || await git(io, root, 'ls-files', '--others', '--exclude-standard', '--', ...where);
    if (before.code !== 0) good(`version ${game.version} is its first one`);
    else {
      const old = JSON.parse(before.stdout).version;
      if (!changed) good(`nothing changed since version ${old} on dev`);
      else if (newer(game.version, old)) good(`the version was raised from ${old} to ${game.version}`);
      else fail(`it changed, but the version is still ${game.version} (dev has ${old}). Raise it in ${folder}/game.json`);
    }
  } catch (err) { note(`the version was not compared with dev (${err.message})`); }
  return { ok: !bad, bad, info };
}

export async function check(rest, _flags, io) {
  const root = findCheckout(io.cwd()), game = gameHere(root, rest[0], io.cwd());
  if (!game) { io.err('Which game? For example: smallhours check card-palace'); return 2; }
  const { bad } = await inspect(root, game, io);
  io.out(bad ? `\n${bad} ${bad === 1 ? 'problem' : 'problems'} found.` : '\nAll fine.');
  return bad ? 1 : 0;
}

export async function release(rest, flags, io) {
  const root = findCheckout(io.cwd()), game = gameHere(root, rest[0], io.cwd());
  if (!game) { io.err('Which game? For example: smallhours release card-palace'); return 2; }
  const folder = `games/${game.folder}`;
  await git(io, root, 'fetch', '--quiet', 'origin', 'dev');
  const open = await git(io, root, 'status', '--porcelain', '--', folder, 'games/_sdk');
  if (open) throw new Error(`commit these first:\n${open}`);
  if ((await io.exec('git', ['-C', root, 'merge-base', '--is-ancestor', 'origin/dev', 'HEAD'])).code !== 0) throw new Error('dev on GitHub has newer commits. Bring them in first: git pull --rebase origin dev');
  const head = await git(io, root, 'rev-parse', 'HEAD');
  const files = (await git(io, root, 'diff', '--name-only', 'origin/dev', head)).split('\n').filter(Boolean);
  if (!files.some(f => f.startsWith(`${folder}/`) || f.startsWith('games/_sdk/'))) { io.out(`Nothing new in ${folder}: dev has it already.`); return 0; }
  if (!(await inspect(root, game, io)).ok) { io.err('\nNot released. Repair the problems above first.'); return 1; }
  const rest2 = files.filter(f => !f.startsWith(`${folder}/`)), server = rest2.filter(f => !/^(games|\.trail)\//.test(f));
  io.out(`\nThis goes to the dev branch on GitHub:\n${(await git(io, root, 'log', '--oneline', `origin/dev..${head}`)).replace(/^/gm, '  ')}`);
  if (rest2.length) io.out(`\n⚠ It also changes ${rest2.length} other ${rest2.length === 1 ? 'file' : 'files'}:\n${rest2.slice(0, 15).map(f => `  ${f}`).join('\n')}${rest2.length > 15 ? `\n  and ${rest2.length - 15} more` : ''}`);
  if (server.length) io.out('Some are outside games/, so the dev server is built and restarted too.');
  io.out(`\nGitHub then runs all tests and publishes ${game.id} ${game.version}. dev.smallhours.se installs it by itself within 5 minutes after that.`);
  if (flags['dry-run']) { io.out('\nNothing was sent (--dry-run).'); return 0; }
  if (!flags.yes && !await io.confirm(`Push to dev and publish ${game.id} ${game.version}?`)) { io.out('Not released. (--yes releases without asking.)'); return 1; }
  await git(io, root, 'push', 'origin', `${head}:refs/heads/dev`);
  io.out('Pushed. Follow it with: gh run list --branch dev --workflow games.yml');
  return 0;
}

export async function tvCommand(rest, flags, io) {
  const [what = 'status', arg] = rest;
  if (!['status', 'open', 'shot', 'restart'].includes(what)) { io.err('smallhours tv status, open, shot or restart. See: smallhours help tv'); return 2; }
  const tv = createTv(io, typeof flags.device === 'string' ? flags.device : undefined);
  await tv.connect();
  const s = await tv.status(), busy = tv.inUse(s);
  if (what === 'status') {
    if (flags.json) { io.out(JSON.stringify({ device: tv.device, ...s, inUse: busy }, null, 2)); return 0; }
    io.out(`${s.model} at ${tv.device}, Android ${s.android}, on for ${s.hours >= 48 ? `${Math.round(s.hours / 24)} days` : `${Math.round(s.hours * 10) / 10} hours`}`);
    io.out(`Dev app:  ${s.app || 'not installed'}`);
    io.out(`Screen:   ${s.awake ? s.front || 'on' : 'off'}`);
    io.out(busy ? `In use:   ${busy}` : 'Free to measure on.');
    if (s.hours > 72) io.out('It has been on for days, which makes 3D games slow: restart it before measuring.');
    return 0;
  }
  if (what === 'shot') {
    const file = arg || 'tv.png';
    await io.write(file, await tv.shot());
    io.out(`Saved ${file}.`);
    return 0;
  }
  if (busy && !flags.force) { io.err(`${busy}. Nothing was done; --force does it anyway.`); return 1; }
  if (what === 'open') {
    await tv.openApp();
    if (arg) {
      const page = await openPage(await tv.debuggerUrl(), io.WebSocket);
      await page.call('Page.navigate', { url: `https://dev.smallhours.se/host/${encodeURIComponent(arg.toUpperCase())}?tv=1` });
      page.close();
      await tv.unforward();
    }
    io.out(arg ? `Room ${arg.toUpperCase()} is on the TV.` : 'The dev app is open on the TV.');
    return 0;
  }
  if (!flags.yes && !await io.confirm(`Restart the TV ${tv.device} now?`)) { io.out('Not restarted.'); return 1; }
  await tv.reboot();
  io.out('The TV restarts. Wait about two minutes before you measure.');
  return 0;
}
