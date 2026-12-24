// Which quiz questions were played lately, in any room, kept across restarts
// (data/question-history.json), so a new room does not start over with the same questions.

import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HISTORY_PATH = fileURLToPath(new URL('../../data/question-history.json', import.meta.url));
// After a month a question counts as new again; otherwise easy ones would run out for good.
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 5000;

export function createQuestionHistory({ path = HISTORY_PATH, now = Date.now } = {}) {
  let played = null; // Map<id, time>, oldest first
  let loading = null;
  let saving = Promise.resolve();

  function load() {
    loading ||= (async () => {
      let list = [];
      try {
        if (path) list = JSON.parse(await readFile(path, 'utf8'));
      } catch (err) {
        if (err.code !== 'ENOENT') console.warn('[quiz] could not read the question history:', err.message);
      }
      played = new Map(Array.isArray(list) ? list : []);
    })();
    return loading;
  }

  return {
    /** Ids played in the last month, oldest first. */
    async recent() {
      await load();
      return [...played].filter(([, at]) => now() - at < KEEP_MS).map(([id]) => id);
    },
    async record(ids) {
      await load();
      for (const id of ids) {
        played.delete(id);
        played.set(id, now());
      }
      played = new Map([...played].filter(([, at]) => now() - at < KEEP_MS).slice(-MAX_ENTRIES));
      if (!path) return;
      saving = saving.then(async () => {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(`${path}.tmp`, JSON.stringify([...played]), 'utf8');
        await rename(`${path}.tmp`, path);
      }).catch(err => console.warn('[quiz] could not save the question history:', err.message));
      await saving;
    },
    /** Forget everything held in memory (tests). */
    clear() {
      played = new Map();
      loading = Promise.resolve();
    },
  };
}

export const questionHistory = createQuestionHistory(process.env.VITEST ? { path: null } : {});
