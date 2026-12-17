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
  play: `smallhours play [game] [--server-login <host>]

  Opens a test room (no Discord notification) and prints the TV and phone links.
  Open the TV link on a screen, join with phones; the first phone picks the game.`,
};

export async function main(argv, io = defaultIo()) {
  const { positional, flags } = parseArgs(argv, { booleans: ['dry-run', 'help', 'json'] });
  const [cmd, ...rest] = positional;
  if (!cmd || cmd === 'help' || flags.help) return help(rest[0] || (flags.help ? cmd : undefined), io);
  const handler = {
    connect, disconnect, whoami, status, games, quiz, play,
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
  io.out(game ? `Join with phones; the first phone picks "${game}" and starts it.` : 'Join with phones and pick a game.');
  return 0;
}
