// Saved logins: one API key per server, in $XDG_CONFIG_HOME/smallhours/config.json (mode 600).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_SERVER = 'https://dev.smallhours.se';

export function configPath(env = process.env) {
  const base = env.SMALLHOURS_CONFIG_DIR
    || path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'smallhours');
  return path.join(base, 'config.json');
}

/** "dev.smallhours.se", "https://dev.smallhours.se/admin" -> "https://dev.smallhours.se". */
export function normalizeServer(raw) {
  if (!raw || raw === true) return null;
  let s = String(raw).trim();
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = new URL(s);
  return `${u.protocol}//${u.host}`;
}

export async function readConfig(file = configPath()) {
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    return { current: data.current || null, servers: data.servers || {} };
  } catch {
    return { current: null, servers: {} };
  }
}

export async function writeConfig(config, file = configPath()) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  await fs.chmod(tmp, 0o600);
  await fs.rename(tmp, file);
}

/** The server and key a command should use: --server-login, else the last connected, else dev. */
export async function resolveTarget(flags, env = process.env, file = configPath(env)) {
  const config = await readConfig(file);
  const server = normalizeServer(flags['server-login'] || flags.server) || config.current || DEFAULT_SERVER;
  const apiKey = env.SMALLHOURS_API_KEY || config.servers[server]?.apiKey || null;
  return { server, apiKey, config };
}
