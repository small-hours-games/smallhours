// smallhours: developer CLI for Small Hours Games.
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './args.js';
import { configPath, normalizeServer, readConfig, writeConfig, resolveTarget, DEFAULT_SERVER } from './config.js';
import { request } from './api.js';
import { quizSpec } from './quiz.js';
import { newestVersion, isNewer, updateSelf } from './self.js';
import { runPhones, MAX_PHONES } from './phones.js';
import { bench, stress } from './bench.js';
import { newGame, dev, check, release, tvCommand } from './gamedev.js';
import { recordPhones } from './phone.js';
import { completionFor, COMPLETE } from './completion.js';

const PROD = 'https://smallhours.se';
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const readVersion = () => JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8')).version;
const VERSION = readVersion();

const COMMANDS = [
  ['new', 'Make a new game from the template: smallhours new card-mygame [--label "My Game"]'],
  ['dev', 'Play a game from your clone, live while you edit: smallhours dev [game] [--phones 3] [--tv]'],
  ['check', 'What is wrong or missing in a game: smallhours check [game]'],
  ['bench', 'Frames a second on the TV: smallhours bench <game> [--save before.json] [--against before.json]'],
  ['stress', 'A long test with full seats on the TV: smallhours stress <game> [--minutes 10]'],
  ['release', 'Check a game and publish it for dev: smallhours release [game]'],
  ['tv', 'The test TV: smallhours tv status|open|shot|restart'],
  ['phone', 'Save the raw motion data of real phones: smallhours phone [--save phones.jsonl]'],
  ['connect', 'Save an API key for a server: smallhours connect --server-login dev.smallhours.se --api-key=sh_live_...'],
  ['disconnect', 'Forget the saved key for a server'],
  ['whoami', 'Show which server and key you use (never the key itself)'],
  ['status', 'Version, commit, rooms and players on dev and production'],
  ['doctor', 'Check the CLI, the server, your key and what it may do'],
  ['games', 'List the games on the server, built-in and custom'],
  ['quiz push', 'Upload a quiz from a CSV or JSON file: smallhours quiz push questions.csv'],
  ['quiz list', 'List the uploaded quizzes'],
  ['quiz pull', 'Save an uploaded quiz as a JSON file: smallhours quiz pull <id> [file]'],
  ['quiz delete', 'Remove an uploaded quiz: smallhours quiz delete <id>'],
  ['play', 'Open a test room, also with pretend phones: smallhours play [game] [--phones 3] [--open]'],
  ['room', 'Who is in a room and what they play: smallhours room <code>'],
  ['stats', 'How the games are played: smallhours stats [game] [--days 30]'],
  ['update', 'Update this CLI: smallhours update [--check]'],
  ['update server', 'Update a server to the newest build on GitHub: smallhours update server [--check]'],
  ['completion', 'Tab completion for your shell: smallhours completion fish|bash|zsh'],
  ['version', 'The version of this CLI'],
  ['help', 'Show this list, or help for one command: smallhours help connect'],
];

const HELP = {
  new: `smallhours new <kind>-<name> [--label "My Game"]

  Copies games/_template to games/<kind>-<name> and changes its names. The kind is card, arcade, quiz,
  party, board, word, motion or dev. The game works at once and stays hidden in the lobby.`,
  dev: `smallhours dev [game] [--phones <n>] [--set <key=value,...>] [--tv] [--open] [--port <n>]

  Starts the server of your clone, opens a room and prints the TV and phone links. A saved file in
  games/ is live within two seconds. A hidden game is shown. Nothing is sent to Discord or the statistics.

  --phones <n>   pretend phones vote for the game and play it again and again
  --set          lobby settings, such as --set place=stadium,level=hard
  --tv           show the room on the test TV (see: smallhours help tv)
  --open         open the TV page in your browser`,
  check: `smallhours check [game]

  Syntax, whether the server loads it, its tests, the Swedish texts, the size of its package, and whether
  its version was raised since dev. Without a name: the game whose folder you stand in.`,
  bench: `smallhours bench <game> [--runs 3] [--seconds 30] [--warmup 10] [--phones <n>] [--set <key=value,...>]

  Plays the game of your clone on the test TV with pretend phones and counts the frames. Nothing is
  deployed. The dev app must be on the TV. A frame is late after 21 ms.

  --save <file>      keep the result (JSON)      --against <file>   compare with a kept result
  --min-fps <n>      exit code 1 when slower     --json             print everything
  --auto             let the game lower its resolution; without it the first one is held
  --pixels <n>       a 3D game draws this many pixels, such as 2073600 for full HD
  --no-control       leave out the short Ping Pong run that shows whether the TV itself is slow
  --device <host>    another TV (or SMALLHOURS_TV)
  --force            also when somebody is using the TV
  --cdp <url>        a browser with a debugging port instead of the TV, to try things out`,
  stress: `smallhours stress <game> [--minutes 10] [--phones <n>] [--set <key=value,...>] [--save <file>]

  Plays the game again and again in one room on the test TV, with as many phones as it takes (at most ${MAX_PHONES}).
  Finds a game that gets slower, memory that grows, and a next game that does not start.
  --auto, --pixels, --device, --force, --json and --cdp work as in: smallhours help bench`,
  release: `smallhours release [game] [--dry-run] [--yes]

  Runs smallhours check, shows the commits, asks, and pushes them to the dev branch. GitHub tests and
  publishes the game, and dev.smallhours.se installs it. Commit your changes first.`,
  tv: `smallhours tv [status]            is it on, and is somebody using it
smallhours tv open [room]         open the dev app, also straight into a room on dev.smallhours.se
smallhours tv shot [file.png]     a picture of the screen
smallhours tv restart             restart it; after days without one every 3D game is slow

  --device <host>   the TV (default 10.10.0.57:5555, or SMALLHOURS_TV). Needs adb.
  --force           also when somebody is using it`,
  phone: `smallhours phone [--save <file.jsonl>] [--seconds <n>] [--server-login <host>]

  Opens a room for real phones and saves their motion data, one JSON object a line:
  "live" lines are readings from Sensor Lab, about 15 a second for each phone;
  "check" lines are full recordings from its Phone Check, with every reading the phone gave.
  Phones only give motion data over HTTPS, so this runs on dev.smallhours.se and not on your computer.`,
  connect: `smallhours connect [--server-login <host>] --api-key=<key>

  Checks the key against the server and saves it in ${'$'}XDG_CONFIG_HOME/smallhours/config.json
  (mode 600). Later commands use that server and key without flags.

  --server-login <host>   dev.smallhours.se (default), or any Small Hours server
  --api-key <key>         a key from <server>/admin (API keys). Use --api-key - to read it
                          from stdin, or set SMALLHOURS_API_KEY, to keep it out of shell history.`,
  disconnect: 'smallhours disconnect [--server-login <host>]\n\n  Forgets the saved key for that server (default: the current one).',
  whoami: 'smallhours whoami [--server-login <host>]\n\n  Shows the server, the key\'s name, prefix and scopes, and the server version.',
  status: 'smallhours status\n\n  /health of dev.smallhours.se and smallhours.se (plus your current server), no key needed.',
  games: 'smallhours games [--server-login <host>]\n\n  Every game the server knows, with kind, player count and whether it is hidden.',
  quiz: `smallhours quiz push <file.csv|file.json> [--id <id>] [--label <name>] [--dry-run]

  CSV header: question, correct, wrong1, wrong2, wrong3 (+ optional category, difficulty, image).
  JSON: an array of { question, correctAnswer, incorrectAnswers[] }, or a full quiz spec.
  Pushing again with the same id replaces the quiz. --dry-run prints the spec instead.

smallhours quiz list [--json]
smallhours quiz pull <id> [file.json]    saves it so you can change it and push it again
smallhours quiz delete <id> [--yes]      asks first`,
  doctor: 'smallhours doctor [--server-login <host>]\n\n  Checks the CLI version, Node, the server, your key and its permissions, and qrencode.',
  room: 'smallhours room <code> [--server-login <host>] [--json]\n\n  The players in a room, their points and the game that is running.',
  completion: `smallhours completion fish|bash|zsh

  fish   smallhours completion fish > ~/.config/fish/completions/smallhours.fish
  bash   smallhours completion bash > ~/.local/share/bash-completion/completions/smallhours
  zsh    add to ~/.zshrc, after compinit: source <(smallhours completion zsh)`,
  update: `smallhours update [--check] [--yes]

  Updates this CLI (with yay or paru when it is the Arch package).

  --check   only show the versions
  --yes     don't let yay or paru ask

  Once a day the CLI looks for a newer version and tells you. Turn that off with
  SMALLHOURS_NO_UPDATE_CHECK=1.

smallhours update server [--server-login <host>] [--check] [--yes] [--force]

  Compares the server with the newest image GitHub built for it (dev.smallhours.se follows
  the dev branch, smallhours.se follows main), then asks the server's host to update now and
  waits until the new version answers. The server also updates itself every 5 minutes when
  no rooms are open; this is for "now".

  --check   only show the versions, change nothing
  --yes     don't ask, even when people are playing (they are disconnected on restart)
  --force   update even when the server already runs the newest build

  Needs a key with the "May update the server" permission (server:update).`,
  stats: `smallhours stats [game] [--days <n>] [--questions] [--csv] [--server-login <host>]

  Games played, their length and how many were abandoned, for the last 30 days (or --days).

  --questions   the quiz questions most people get wrong
  --csv         the whole table as CSV, for a spreadsheet
  --json        everything the server answers

  Needs a key with the "May read statistics" permission (stats:read).`,
  play: `smallhours play [game] [--phones <n>] [--open] [--server-login <host>]

  --phones <n>   n pretend phones (1 to ${MAX_PHONES}) join, vote for the game and stay until it ends.
                 They answer quiz questions at random; in other games they only take their seats.
                 Not on smallhours.se, where they would end up in the statistics.
  --open         open the TV page in your browser

  Opens a test room (no Discord notification) and prints the TV and phone links.
  Open the TV link on a screen, join with phones; the game everyone votes for starts by itself.`,
};

const STRICT = new Set(['new', 'dev', 'check', 'bench', 'stress', 'release', 'tv', 'phone']);

export async function main(argv, io = defaultIo()) {
  const { positional, flags } = parseArgs(argv, { booleans: ['dry-run', 'help', 'json', 'check', 'yes', 'force', 'questions', 'csv', 'open', 'version', 'tv', 'auto', 'control'] });
  if (argv[0] === '-h') { positional.shift(); flags.help = true; }
  if (argv[0] === '-v' || (flags.version && !positional.length)) return main(['version'], io);
  const [cmd, ...rest] = positional;
  if (!cmd || cmd === 'help' || flags.help) return help(rest[0] || (flags.help ? cmd : undefined), io);
  const handler = {
    new: newGame, dev, check, release, tv: tvCommand, phone,
    bench: (r, f, i) => bench(r, f, i, printTable), stress: (r, f, i) => stress(r, f, i, printTable),
    connect, disconnect, whoami, status, games, quiz, play, room, update, stats, doctor, completion,
    version: async () => { io.out(`smallhours ${io.version}`); return 0; },
  };
  if (!Object.hasOwn(handler, cmd)) {
    const near = closest(cmd, Object.keys(COMPLETE));
    io.err(`unknown command "${cmd}".${near ? ` Did you mean "${near}"?` : ''} Run "smallhours" to see the commands.`);
    return 2;
  }
  // A misspelt option would give a measurement of something else, or a release nobody meant.
  if (STRICT.has(cmd)) {
    const known = COMPLETE[cmd].flags.map(f => f.replace(/^no-/, '')), wrong = Object.keys(flags).find(f => !known.includes(f));
    if (wrong) { io.err(`smallhours ${cmd} has no option --${wrong}. See: smallhours help ${cmd}`); return 2; }
  }
  return handler[cmd](rest, flags, io);
}

/** The most similar word, when it is at most two letters off. */
function closest(word, list) {
  const distance = (a, b) => {
    let row = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  const [best] = list.map(w => [distance(word, w), w]).sort((a, b) => a[0] - b[0]);
  return best && best[0] <= Math.min(2, word.length - 1) ? best[1] : null;
}

export function defaultIo() {
  return {
    out: s => process.stdout.write(s + '\n'),
    err: s => process.stderr.write(s + '\n'),
    env: process.env,
    fetch: (...a) => fetch(...a),
    readStdin: async () => {
      const chunks = [];
      for await (const c of process.stdin) chunks.push(c);
      return Buffer.concat(chunks).toString('utf8');
    },
    readFile: p => fs.readFile(p, 'utf8'),
    writeNew: (p, text) => fs.writeFile(p, text, { flag: 'wx' }),   // never over a file that is there
    write: (p, data) => fs.writeFile(p, data),
    append: (p, text) => fs.appendFile(p, text),
    cwd: () => process.cwd(),
    // { code, stdout (Buffer), stderr }; code is null when the program is not installed.
    exec: (cmd, args, options = {}) => new Promise(resolve => {
      execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, encoding: 'buffer', ...options }, (err, stdout, stderr) => (
        resolve({ code: !err ? 0 : err.code === 'ENOENT' ? null : Number(err.code) || 1, stdout, stderr: String(stderr) })));
    }),
    // The program's exit code, or null when it is not installed.
    run: (cmd, args) => new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { stdio: 'inherit' });
      child.on('error', err => (err.code === 'ENOENT' ? resolve(null) : reject(err)));
      child.on('close', code => resolve(code ?? 1));
    }),
    openUrl: url => new Promise(resolve => {
      const child = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore', detached: true });
      child.on('error', () => resolve(false));
      child.on('spawn', () => { child.unref(); resolve(true); });
    }),
    // Ctrl+C, or being ended by another program. A second time leaves at once.
    onStop: fn => {
      let asked = false;
      const on = () => { if (asked) process.exit(130); asked = true; fn(); };
      for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, on);
      return () => { for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(s, on); };
    },
    root: ROOT,
    installedVersion: async () => readVersion(),
    confirm: async question => {
      if (!process.stdin.isTTY) return false;
      const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stderr });
      const answer = await rl.question(`${question} [y/N] `);
      rl.close();
      return /^y(es)?$/i.test(answer.trim());
    },
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    qr: text => new Promise(resolve => {
      execFile('qrencode', ['-t', 'ansiutf8', '-m', '1', text], (err, stdout) => resolve(err ? null : stdout));
    }),
    version: VERSION,
  };
}

function help(topic, io) {
  if (topic && HELP[topic]) { io.out(HELP[topic]); return 0; }
  io.out('smallhours: build and test games for Small Hours Games\n\nCommands:');
  const w = Math.max(...COMMANDS.map(c => c[0].length));
  for (const [name, text] of COMMANDS) io.out(`  ${name.padEnd(w)}  ${text}`);
  io.out(`\nServer: --server-login <host> on any command (default: the last connected, else ${DEFAULT_SERVER.replace('https://', '')}).`);
  io.out('More: smallhours help <command>');
  return 0;
}

const cfgFile = io => configPath(io.env);

async function connect(_rest, flags, io) {
  const server = normalizeServer(flags['server-login'] || flags.server) || DEFAULT_SERVER;
  let key = flags['api-key'];
  let fromFlag = typeof key === 'string' && key !== '-';
  if (key === '-') key = (await io.readStdin()).trim();
  if (!key || key === true) { key = io.env.SMALLHOURS_API_KEY; fromFlag = false; }
  if (!key) {
    io.err(`No API key given. Create one at ${server}/admin (API keys), then:\n  smallhours connect --server-login ${server.replace('https://', '')} --api-key=<key>`);
    return 2;
  }
  key = String(key).trim();
  const me = await request(server, '/api/v1/me', { apiKey: key, fetchImpl: io.fetch });
  const config = await readConfig(cfgFile(io));
  config.servers[server] = { apiKey: key, name: me.key?.name || null, savedAt: new Date().toISOString() };
  config.current = server;
  await writeConfig(config, cfgFile(io));
  io.out(`Connected to ${server} as "${me.key?.name}" (${me.key?.prefix}…), server v${me.server?.version}.`);
  if (fromFlag) io.err('Note: a key typed as a flag stays in your shell history. Next time use --api-key - or SMALLHOURS_API_KEY.');
  return 0;
}

async function disconnect(_rest, flags, io) {
  const config = await readConfig(cfgFile(io));
  const server = normalizeServer(flags['server-login'] || flags.server) || config.current || DEFAULT_SERVER;
  if (!config.servers[server]) { io.out(`No saved key for ${server}.`); return 0; }
  delete config.servers[server];
  if (config.current === server) config.current = Object.keys(config.servers)[0] || null;
  await writeConfig(config, cfgFile(io));
  io.out(`Forgot the key for ${server}. (It still works until it is revoked in ${server}/admin.)`);
  return 0;
}

async function target(flags, io) {
  const t = await resolveTarget(flags, io.env, cfgFile(io));
  if (!t.apiKey) {
    const host = t.server.replace('https://', '');
    throw new Error(`not connected to ${t.server}. Run: smallhours connect --server-login ${host} --api-key=<key>`);
  }
  return t;
}

async function whoami(_rest, flags, io) {
  const { server, apiKey } = await target(flags, io);
  const me = await request(server, '/api/v1/me', { apiKey, fetchImpl: io.fetch });
  if (flags.json) { io.out(JSON.stringify({ server, ...me }, null, 2)); return 0; }
  io.out(`Server:  ${server} (v${me.server.version}${me.server.commit ? `, ${me.server.commit}` : ''})`);
  io.out(`Key:     "${me.key.name}" (${me.key.prefix}…), created ${String(me.key.createdAt).slice(0, 10)}`);
  io.out(`Scopes:  ${(me.key.scopes || []).join(', ') || 'none'}`);
  return 0;
}

async function status(_rest, flags, io) {
  const { config } = await resolveTarget(flags, io.env, cfgFile(io));
  const servers = [...new Set([DEFAULT_SERVER, PROD, config.current].filter(Boolean))];
  const rows = await Promise.all(servers.map(async s => {
    try {
      const h = await request(s, '/health', { fetchImpl: io.fetch });
      return { s, h };
    } catch (err) {
      return { s, error: err.message };
    }
  }));
  if (flags.json) { io.out(JSON.stringify(rows, null, 2)); return 0; }
  const w = Math.max(...servers.map(s => s.length));
  for (const { s, h, error } of rows) {
    if (error) io.out(`${s.padEnd(w)}  DOWN  ${error}`);
    else io.out(`${s.padEnd(w)}  v${h.version}  ${String(h.commit || '').slice(0, 7)}  ${h.rooms} rooms, ${h.players} players${h.status === 'ok' ? '' : `  (${h.status})`}`);
  }
  const [dev, prod] = rows;
  if (dev.h && prod.h && dev.h.commit === prod.h.commit) io.out('\ndev and production run the same commit.');
  return rows.some(r => r.error) ? 1 : 0;
}

async function games(_rest, flags, io) {
  const { server, apiKey } = await target(flags, io);
  const data = await request(server, '/api/v1/games', { apiKey, fetchImpl: io.fetch });
  if (flags.json) { io.out(JSON.stringify(data.games, null, 2)); return 0; }
  const list = [...data.games].sort((a, b) => a.id.localeCompare(b.id));
  const w = Math.max(...list.map(g => g.id.length));
  for (const g of list) {
    const tags = [g.kind, `${g.min}-${g.max}`, g.hidden ? 'hidden' : '', g.isCustom ? 'custom' : ''].filter(Boolean).join(', ');
    io.out(`${g.icon || ' '} ${g.id.padEnd(w)}  ${g.label}  (${tags})`);
  }
  return 0;
}

const percent = (n, of) => (of ? `${Math.round(100 * n / of)} %` : '-');

function printTable(io, head, rows, left = [0]) {
  const all = [head, ...rows].map(r => r.map(String));
  const widths = head.map((_, i) => Math.max(...all.map(r => r[i].length)));
  for (const r of all) io.out(r.map((cell, i) => (left.includes(i) ? cell.padEnd(widths[i]) : cell.padStart(widths[i]))).join('  ').trimEnd());
}

async function stats(rest, flags, io) {
  const days = flags.days === undefined ? 30 : Number(flags.days);
  if (!Number.isInteger(days) || days < 1 || days > 3650) { io.err('--days must be a whole number from 1 to 3650.'); return 2; }
  const { server, apiKey } = await target(flags, io);
  // Days are Swedish at the server.
  const swedish = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
  const from = new Date(Date.parse(swedish) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const query = new URLSearchParams({ from, ...(rest[0] ? { game: rest[0] } : {}) });
  if (flags.questions) { query.set('sort', 'wrongShare'); query.set('min', '10'); if (!flags.csv) query.set('limit', '20'); }
  if (flags.csv) query.set('format', 'csv');
  const data = await request(server, `/api/v1/stats/${flags.questions ? 'questions' : 'summary'}?${query}`, { apiKey, fetchImpl: io.fetch, text: flags.csv });
  if (flags.csv) { io.out(data.trimEnd()); return 0; }
  if (flags.json) { io.out(JSON.stringify(data, null, 2)); return 0; }
  if (flags.questions) {
    if (!data.rows.length) { io.out(`No question got 10 answers since ${from}.`); return 0; }
    printTable(io, ['Question', 'Wrong', 'Answers', 'Typical time'], data.rows.map(q => [(q.text || q.key).slice(0, 70), percent(q.wrong, q.answers), q.answers, `${(q.medianMs / 1000).toFixed(1)} s`]));
    return 0;
  }
  if (!data.games) { io.out(`No games since ${from}.`); return 0; }
  io.out(`${server}, since ${from}\n`);
  const row = (name, g) => [name, g.games, `${(g.ms / g.games / 60_000).toFixed(1)} min`, (g.people / g.games).toFixed(1), percent(g.abandoned, g.games)];
  printTable(io, ['Game', 'Games', 'Length', 'People', 'Abandoned'], [...data.byGame.map(g => row(g.game, g)), ...(data.byGame.length > 1 ? [row('all', data)] : [])]);
  return 0;
}

async function quiz(rest, flags, io) {
  const [sub, file] = rest;
  if (sub === 'list') return quizList(flags, io);
  if (sub === 'pull' && file) return quizPull(file, rest[2], flags, io);
  if (sub === 'delete' && file) return quizDelete(file, flags, io);
  if (sub !== 'push' || !file) { io.err(HELP.quiz); return 2; }
  const spec = quizSpec(await io.readFile(file), file, { id: flags.id, label: flags.label });
  if (flags['dry-run']) { io.out(JSON.stringify(spec, null, 2)); return 0; }
  const { server, apiKey } = await target(flags, io);
  const { game } = await request(server, '/api/v1/games', { apiKey, method: 'POST', body: spec, fetchImpl: io.fetch });
  io.out(`Uploaded "${game.label}" (${game.id}) with ${game.questions?.length ?? spec.questions.length} questions to ${server}.`);
  io.out(`Try it: smallhours play ${game.id}`);
  return 0;
}

async function quizList(flags, io) {
  const { server, apiKey } = await target(flags, io);
  const { customSpecs } = await request(server, '/api/v1/games', { apiKey, fetchImpl: io.fetch });
  const list = customSpecs.filter(g => g.kind === 'quiz').sort((a, b) => a.id.localeCompare(b.id));
  if (flags.json) { io.out(JSON.stringify(list, null, 2)); return 0; }
  if (!list.length) { io.out(`No uploaded quizzes on ${server}.`); return 0; }
  printTable(io, ['Id', 'Questions', 'Name'], list.map(g => [g.id, g.questions?.length ?? 0, `${g.label}${g.enabled === false ? ' (switched off)' : ''}`]), [0, 2]);
  return 0;
}

async function customQuiz(id, server, apiKey, io) {
  const { game } = await request(server, `/api/v1/games/${encodeURIComponent(id)}`, { apiKey, fetchImpl: io.fetch });
  if (game.kind !== 'quiz' || !Array.isArray(game.questions)) throw new Error(`"${id}" is not an uploaded quiz. See: smallhours quiz list`);
  return game;
}

async function quizPull(id, file, flags, io) {
  const { server, apiKey } = await target(flags, io);
  const spec = await customQuiz(id, server, apiKey, io);
  const name = file || `${spec.id}.json`;
  if (!/\.json$/i.test(name)) { io.err('The file name must end in .json.'); return 2; }
  try {
    await io.writeNew(name, JSON.stringify(spec, null, 2) + '\n');
  } catch (err) {
    if (err.code === 'EEXIST') throw new Error(`${name} already exists. Give another name: smallhours quiz pull ${id} <file.json>`);
    throw err;
  }
  io.out(`Saved "${spec.label}" with ${spec.questions.length} questions in ${name}.`);
  io.out(`Put it back with: smallhours quiz push ${name}`);
  return 0;
}

async function quizDelete(id, flags, io) {
  const { server, apiKey } = await target(flags, io);
  const spec = await customQuiz(id, server, apiKey, io);
  if (!flags.yes && !await io.confirm(`Remove "${spec.label}" (${spec.questions.length} questions) from ${server} for everybody?`)) {
    io.out('Not removed. (--yes removes it without asking.)');
    return 1;
  }
  await request(server, `/api/v1/games/${encodeURIComponent(id)}`, { apiKey, method: 'DELETE', fetchImpl: io.fetch });
  io.out(`Removed "${spec.label}" (${id}) from ${server}.`);
  return 0;
}

async function room(rest, flags, io) {
  const code = String(rest[0] || '').toUpperCase();
  if (!code) { io.err(HELP.room); return 2; }
  const { server, apiKey } = await target(flags, io);
  const r = await request(server, `/api/v1/rooms/${encodeURIComponent(code)}`, { apiKey, fetchImpl: io.fetch });
  if (flags.json) { io.out(JSON.stringify(r, null, 2)); return 0; }
  io.out(`Room ${r.code} on ${server}: ${r.hasActiveGame ? `playing ${r.gameId}` : 'in the lobby'}\n`);
  if (r.players.length) printTable(io, ['Player', 'Points', ''], r.players.map(p => [p.username, r.scores[p.id] ?? 0, p.connected ? '' : 'away']));
  else io.out('Nobody has joined.');
  if (r.bots.length) io.out(`\nComputer players: ${r.bots.map(b => b.username).join(', ')}`);
  return 0;
}

async function completion(rest, _flags, io) {
  const script = completionFor(rest[0]);
  if (!script) { io.err(HELP.completion); return 2; }
  io.out(script);
  return 0;
}

async function doctor(_rest, flags, io) {
  let bad = 0;
  const good = text => io.out(`✓ ${text}`);
  const note = text => io.out(`• ${text}`);
  const fail = text => { bad += 1; io.out(`✗ ${text}`); };
  try {
    const newest = await newestVersion(io);
    if (isNewer(newest, io.version)) note(`smallhours ${io.version}, and ${newest} is out. Install it with: smallhours update`);
    else good(`smallhours ${io.version} is the newest`);
  } catch (err) { note(`smallhours ${io.version}; ${err.message}`); }
  if (parseInt(process.versions.node, 10) >= 22) good(`Node ${process.versions.node}`);
  else fail(`Node ${process.versions.node} is too old: 22 or newer is needed`);
  const { server, apiKey } = await resolveTarget(flags, io.env, cfgFile(io));
  try {
    const h = await request(server, '/health', { fetchImpl: io.fetch });
    good(`${server} answers, v${h.version}`);
  } catch (err) { fail(err.message); }
  if (!apiKey) fail(`no key for ${server}. Make one in ${server}/admin (Developers), then: smallhours connect`);
  else {
    try {
      const { key } = await request(server, '/api/v1/me', { apiKey, fetchImpl: io.fetch });
      good(`the key "${key.name}" works`);
      for (const [scope, what] of [['games:write', 'upload and remove quizzes'], ['rooms:write', 'open rooms'], ['stats:read', 'read statistics'], ['server:update', 'update the server']]) {
        if (key.scopes?.includes(scope)) good(`it may ${what}`);
        else note(`it may not ${what} (${scope})`);
      }
    } catch (err) { fail(`the key does not work: ${err.message}`); }
  }
  if (await io.qr('test')) good('qrencode shows QR codes');
  else note('qrencode is not installed: smallhours play shows no QR code');
  io.out(bad ? `\n${bad} ${bad === 1 ? 'problem' : 'problems'} found.` : '\nAll fine.');
  return bad ? 1 : 0;
}

/** A game by its id, its name, or its id without the category: palace finds card-palace. */
function findGame(list, wanted) {
  const w = wanted.toLowerCase();
  const names = [g => g.id.toLowerCase() === w, g => g.label.toLowerCase() === w, g => g.id.toLowerCase().replace(/^[a-z]+-/, '') === w];
  for (const is of names) {
    const found = list.filter(is);
    if (found.length === 1) return found[0];
  }
  return null;
}

async function phone(_rest, flags, io) {
  return recordPhones(flags, io, await target(flags, io));
}

async function play(rest, flags, io) {
  let [game] = rest;
  const phones = flags.phones === undefined ? 0 : Number(flags.phones === true ? NaN : flags.phones);
  if (flags.phones !== undefined && (!Number.isInteger(phones) || phones < 1 || phones > MAX_PHONES)) { io.err(`--phones must be a whole number from 1 to ${MAX_PHONES}.`); return 2; }
  if (phones && !game) { io.err('--phones needs a game to vote for: smallhours play quiz --phones 3'); return 2; }
  const { server, apiKey } = await target(flags, io);
  if (phones && server === PROD) { io.err('No pretend phones on smallhours.se: they would end up in the statistics. Use dev.smallhours.se.'); return 2; }
  if (game) {
    const { games: list } = await request(server, '/api/v1/games', { apiKey, fetchImpl: io.fetch });
    const found = findGame(list, game);
    if (!found) {
      const near = closest(game.toLowerCase(), list.flatMap(g => [g.id, g.id.replace(/^[a-z]+-/, '')]));
      throw new Error(`no game "${game}" on ${server}.${near ? ` Did you mean "${near}"?` : ''} See: smallhours games`);
    }
    game = found.id;
    if (found.hidden) io.err(`Note: "${game}" is hidden in the lobby. Turn it on in ${server}/admin first, or phones get no screen for it.`);
  }
  const room = await request(server, '/api/v1/rooms', { apiKey, method: 'POST', body: { notify: false }, fetchImpl: io.fetch });
  const tv = `${server}/host/${room.code}?tv=1`;
  const phone = `${server}/player/${room.code}`;
  io.out(`Room ${room.code} is open on ${server}.\n`);
  io.out(`  TV:     ${tv}`);
  io.out(`  Phones: ${phone}\n`);
  const qr = await io.qr(phone);
  if (qr) io.out(qr);
  if (flags.open && !await io.openUrl(tv)) io.err('Could not open a browser. Open the TV link yourself.');
  if (phones) {
    io.out(`${phones} pretend ${phones === 1 ? 'phone joins' : 'phones join'} and ${phones === 1 ? 'votes' : 'vote'} for "${game}".`);
    const stop = new AbortController();
    const off = io.onStop(() => stop.abort());
    let result;
    try { result = await runPhones({ server, code: room.code, game, count: phones, io, signal: stop.signal }); } finally { off(); }
    if (!result.ended) { io.out('\nThe phones have left.'); return 0; }
    io.out(`\nThe game is over${result.answers ? `, with ${result.answers} answers from the phones` : ''}.\n`);
    printTable(io, ['Phone', 'Points'], result.players.map(p => [p.name, p.score ?? '-']));
    return 0;
  }
  io.out(game ? `Join with phones; vote for "${game}" and it starts by itself.` : 'Join with phones and pick a game.');
  return 0;
}

async function update(rest, flags, io) {
  if (rest[0] === 'server') return updateServer(flags, io);
  if (rest.length || flags['server-login'] || flags.server || flags.force) {
    io.err('smallhours update is for this CLI. For a server: smallhours update server [--server-login <host>]');
    return 2;
  }
  return updateSelf(flags, io);
}

async function updateServer(flags, io) {
  const { server, apiKey } = await target(flags, io);
  const short = sha => (sha ? String(sha).slice(0, 7) : '?');
  const st = await request(server, '/api/v1/server/update?refresh=1', { apiKey, fetchImpl: io.fetch });
  const latest = st.latest.error ? `can't check (${st.latest.error})` : `v${st.latest.version || '?'} ${short(st.latest.sha)}${st.latest.title ? `  "${st.latest.title}"` : ''}`;
  io.out(`${server} (follows ${st.channel})`);
  io.out(`  running: v${st.running.version} ${short(st.running.commit)}`);
  io.out(`  newest:  ${latest}`);
  const busy = st.players > 0 || st.rooms > 0;
  const activity = `${st.players} player(s) in ${st.rooms} room(s)${st.games ? `, ${st.games} game(s) in progress` : ''}`;
  io.out(`  playing: ${busy ? `⚠ ${activity}` : 'nobody'}`);
  if (st.host) io.out(`  host:    ${st.host.message || st.host.state} (${st.host.at})`);
  if (flags.check) {
    io.out(st.updateAvailable ? '\nAn update is available. Run: smallhours update server' : '\nUp to date.');
    return 0;
  }
  if (st.pending) { io.out(`\nAn update was already requested at ${st.pending.requestedAt}; waiting for it.`); }
  else {
    if (!st.updateAvailable && !flags.force) {
      io.out(st.latest.error ? '\nCould not compare with GitHub; use --force to update anyway.' : '\nAlready up to date. (--force restarts it anyway.)');
      return 0;
    }
    if (busy) {
      io.err(`\n⚠ WARNING: people are playing on ${server} right now: ${activity}.`);
      io.err('Updating restarts the server: everyone is disconnected and running games end.');
      io.err('Waiting is safer: the server updates by itself once nobody is playing.');
      const ok = flags.yes || await io.confirm('Update anyway and disconnect them?');
      if (!ok) { io.out('Not updated.'); return 1; }
    }
    await request(server, '/api/v1/server/update', { apiKey, method: 'POST', body: {}, fetchImpl: io.fetch });
    io.out('\nUpdate requested. Waiting for the server to come back…');
  }
  const from = st.running.commit;
  const deadline = Date.now() + (Number(io.env.SMALLHOURS_UPDATE_TIMEOUT_S) || 300) * 1000;
  while (Date.now() < deadline) {
    await io.sleep(4000);
    let v = null;
    try { v = await request(server, '/api/version', { fetchImpl: io.fetch }); } catch { /* restarting */ }
    if (v?.commit && v.commit !== from) {
      io.out(`Updated: ${server} now runs v${v.version} ${short(v.commit)}.`);
      return 0;
    }
    if (v && flags.force && !st.updateAvailable) {
      // A forced restart on the same build: done once the host reports it.
      try {
        const now = await request(server, '/api/v1/server/update', { apiKey, fetchImpl: io.fetch });
        if (!now.pending && now.host && Date.parse(now.host.at) > Date.parse(st.host?.at || 0)) {
          io.out(`Done: ${now.host.message || now.host.state}`);
          return now.host.state === 'failed' ? 1 : 0;
        }
      } catch { /* restarting */ }
    }
  }
  io.err(`Gave up waiting. Check: smallhours update server --check, or ${server}/admin`);
  return 1;
}
