// Small Hours - The lobby options of a game, as the statistics may keep them
//
// A phone can send anything as an option, also a name. So nothing it sent is copied. Instead the game's own
// client/lib/options.js, which draws the choices in the lobby, is asked the same question here: it answers with
// the groups it would show and what is chosen in each. Only a value that is one of those choices is kept. That
// also gives the default when nobody touched a setting, and `surprise` when the game then drew a place itself.
// It is the game's own code, like its rules, so it is trusted as much as they are.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const WORD = /^[a-z0-9][a-z0-9-]{0,23}$/;
const KEY = /^[a-z][a-zA-Z0-9]{0,23}$/;
const MAX_OPTIONS = 20;

const known = new WeakMap();   // game -> its options function, or null

function optionsFunction(game) {
  if (known.has(game)) return known.get(game);
  let groups = null;
  if (game.sourceDir) {
    try {
      const code = readFileSync(join(game.sourceDir, 'client', 'lib', 'options.js'), 'utf8');
      const page = { SH: { gameOptions: (_id, fn) => { groups = fn; } }, tr: text => text, trKey: text => text };
      page.window = page;
      vm.runInNewContext(code, page, { timeout: 200 });
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn(`[stats] cannot read the options of ${game.id}:`, err.message);
    }
  }
  known.set(game, groups);
  return groups;
}

const isFixed = value => typeof value === 'boolean' || Number.isFinite(value) || (typeof value === 'string' && WORD.test(value));

/** { length: 'short', laps: 3 }: what was chosen, or stood as chosen, when the game started. */
export function chosenOptions(game, config, players) {
  const groups = optionsFunction(game)?.(config || {}, { players }) || [];
  return Object.fromEntries([...groups]
    // Another value than the lobby shows was sent, and the rules may have used it: then it is not known.
    .filter(g => KEY.test(g?.key) && isFixed(g.value) && [undefined, null, g.value].includes(config?.[g.key]) && [...(g.choices || [])].some(c => c?.value === g.value))
    .slice(0, MAX_OPTIONS)
    .map(g => [g.key, g.value]));
}
