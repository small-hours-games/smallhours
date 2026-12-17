// Tiny argv parser: positionals plus --flag, --flag value, --flag=value and --no-flag.
// Flags named in `booleans` never take the next word as their value.
export function parseArgs(argv, { booleans = [] } = {}) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { positional.push(...argv.slice(i + 1)); break; }
    if (!a.startsWith('--') || a === '--') { positional.push(a); continue; }
    const body = a.slice(2);
    const eq = body.indexOf('=');
    if (eq >= 0) { flags[norm(body.slice(0, eq))] = body.slice(eq + 1); continue; }
    if (body.startsWith('no-')) { flags[norm(body.slice(3))] = false; continue; }
    const name = norm(body);
    const next = argv[i + 1];
    if (!booleans.includes(name) && next !== undefined && (!next.startsWith('--') || next === '-')) {
      flags[name] = next;
      i++;
    } else {
      flags[name] = true;
    }
  }
  return { positional, flags };
}

// --api-key, --apikey and --api_key are the same flag.
function norm(name) {
  const n = name.toLowerCase().replace(/_/g, '-');
  return n === 'apikey' ? 'api-key' : n;
}
