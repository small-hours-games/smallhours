// Small Hours - Statistics, switched on by STATS_URL (docs/statistics.md)

import { fileURLToPath } from 'node:url';
import { listGames, onCatalogChanged } from '../games/registry.js';
import { recordTo } from './recorder.js';
import { createSender } from './sender.js';

const QUEUE_FILE = fileURLToPath(new URL('../../data/stats/queue.json', import.meta.url));

/** What the games are called and which numbers they keep: { [id]: { label, category, color, facts } }. */
export function catalogOf(games) {
  return Object.fromEntries(games.map(g => [g.id, {
    label: g.label,
    category: g.category || 'party',
    color: g.theme?.color || null,
    facts: g.stats?.facts || {},
  }]));
}

/** Record every game from now on. Returns { close }, or null when statistics are off. */
export function startStats({ env = process.env, file = env.STATS_QUEUE_PATH || QUEUE_FILE, ...options } = {}) {
  if (!env.STATS_URL) return null;
  if (!URL.canParse(env.STATS_URL)) {
    console.error('[stats] STATS_URL is not an address, so statistics are off');
    return null;
  }
  const sender = createSender({ url: env.STATS_URL, token: env.STATS_TOKEN || '', file, catalog: () => catalogOf(listGames()), ...options });
  const stopListening = onCatalogChanged(() => sender.catalogChanged());
  recordTo(record => sender.add(record));
  return {
    waiting: () => sender.waiting(),
    close(ms) {
      recordTo(null);
      stopListening();
      return sender.close(ms);
    },
  };
}
