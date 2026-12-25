// The quiz questions' queue: which ones were shown, in any room, oldest first, kept across
// restarts (data/question-history.json). A shown question goes to the back and comes again only
// when every other question for its topic has had its turn.

import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HISTORY_PATH = fileURLToPath(new URL('../../data/question-history.json', import.meta.url));
const MAX_ENTRIES = 20000; // far more than there are questions; only a guard for the file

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

  async function save() {
    if (!path) return;
    saving = saving.then(async () => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.tmp`, JSON.stringify([...played]), 'utf8');
      await rename(`${path}.tmp`, path);
    }).catch(err => console.warn('[quiz] could not save the question history:', err.message));
    await saving;
  }

  return {
    /** Shown questions, the one whose turn comes first at the front. */
    async queue() {
      await load();
      return [...played.keys()];
    },
    /** Put these at the back. Returns what `release` needs to undo it for questions never shown. */
    async record(ids) {
      await load();
      const at = now();
      const before = new Map(ids.map(id => [id, played.get(id)]));
      for (const id of ids) {
        played.delete(id);
        played.set(id, at);
      }
      played = new Map([...played].slice(-MAX_ENTRIES));
      await save();
      return { at, before };
    },
    /** A game stopped early: questions nobody saw get their old place back. */
    async release(ids, { at, before }) {
      await load();
      const mine = ids.filter(id => before.has(id) && played.get(id) === at);
      if (mine.length === 0) return;
      for (const id of mine) {
        played.delete(id);
        if (before.get(id) !== undefined) played.set(id, before.get(id));
      }
      played = new Map([...played].sort((a, b) => a[1] - b[1]));
      await save();
    },
    /** Forget everything held in memory (tests). */
    clear() {
      played = new Map();
      loading = Promise.resolve();
    },
  };
}

export const questionHistory = createQuestionHistory(process.env.VITEST ? { path: null } : {});
