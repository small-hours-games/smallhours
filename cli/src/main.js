// smallhours: developer CLI for Small Hours Games.
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { parseArgs } from './args.js';
import { configPath, normalizeServer, readConfig, writeConfig, resolveTarget, DEFAULT_SERVER } from './config.js';
import { request } from './api.js';
import { quizSpec } from './quiz.js';

const PROD = 'https://smallhours.se';
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const COMMANDS = [
  ['connect', 'Save an API key for a server: smallhours connect --server-login dev.smallhours.se --api-key=sh_live_...'],
  ['disconnect', 'Forget the saved key for a server'],
  ['whoami', 'Show which server and key you use (never the key itself)'],
  ['status', 'Version, commit, rooms and players on dev and production'],
  ['games', 'List the games on the server, built-in and custom'],
  ['quiz push', 'Upload a quiz from a CSV or JSON file: smallhours quiz push questions.csv'],
  ['play', 'Open a test room and print the TV and phone links: smallhours play [game]'],
  ['update', 'Update a server to the newest build on GitHub: smallhours update [--check] [--yes]'],
  ['stats', 'How the games are played: smallhours stats [game] [--days 30]'],
  ['help', 'Show this list, or help for one command: smallhours help connect'],
];

const HELP = {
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
  Pushing again with the same id replaces the quiz. --dry-run prints the spec instead.`,
  update: `smallhours update [--server-login <host>] [--check] [--yes]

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
  play: `smallhours play [game] [--server-login <host>]

  Opens a test room (no Discord notification) and prints the TV and phone links.
  Open the TV link on a screen, join with phones; the game everyone votes for starts by itself.`,
};

export async function main(argv, io = defaultIo()) {
  const { positional, flags } = parseArgs(argv, { booleans: ['dry-run', 'help', 'json', 'check', 'yes', 'force', 'questions', 'csv'] });
  const [cmd, ...rest] = positional;
  if (!cmd || cmd === 'help' || flags.help) return help(rest[0] || (flags.help ? cmd : undefined), io);
  const handler = {
    connect, disconnect, whoami, status, games, quiz, play, update, stats,
    version: async () => { io.out(`smallhours ${io.version}`); return 0; },
  }[cmd];
  if (!handler) {
    io.err(`unknown command "${cmd}". Run "smallhours" to see the commands.`);
    return 2;
  }
  return handler(rest, flags, io);
}

function defaultIo() {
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

function printTable(io, head, rows) {
  const all = [head, ...rows].map(r => r.map(String));
  const widths = head.map((_, i) => Math.max(...all.map(r => r[i].length)));
  for (const r of all) io.out(r.map((cell, i) => (i ? cell.padStart(widths[i]) : cell.padEnd(widths[i]))).join('  ').trimEnd());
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
  if (sub !== 'push' || !file) { io.err(HELP.quiz); return 2; }
  const spec = quizSpec(await io.readFile(file), file, { id: flags.id, label: flags.label });
  if (flags['dry-run']) { io.out(JSON.stringify(spec, null, 2)); return 0; }
  const { server, apiKey } = await target(flags, io);
  const { game } = await request(server, '/api/v1/games', { apiKey, method: 'POST', body: spec, fetchImpl: io.fetch });
  io.out(`Uploaded "${game.label}" (${game.id}) with ${game.questions?.length ?? spec.questions.length} questions to ${server}.`);
  io.out(`Try it: smallhours play ${game.id}`);
  return 0;
}

async function play(rest, flags, io) {
  const [game] = rest;
  const { server, apiKey } = await target(flags, io);
  if (game) {
    const { games: list } = await request(server, '/api/v1/games', { apiKey, fetchImpl: io.fetch });
    const found = list.find(g => g.id === game);
    if (!found) throw new Error(`no game "${game}" on ${server}. See: smallhours games`);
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
  io.out(game ? `Join with phones; vote for "${game}" and it starts by itself.` : 'Join with phones and pick a game.');
  return 0;
}

async function update(_rest, flags, io) {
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
    io.out(st.updateAvailable ? '\nAn update is available. Run: smallhours update' : '\nUp to date.');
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
  io.err(`Gave up waiting. Check: smallhours update --check, or ${server}/admin`);
  return 1;
}
