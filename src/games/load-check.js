// Runs in a worker (checkLoads in loader.js): load one game and say whether that worked.
import { parentPort, workerData } from 'node:worker_threads';
import { importGame } from './loader.js';
import { platformSdk } from './sdk.js';

try {
  await importGame(workerData.sourceDir, platformSdk);
  parentPort.postMessage({ error: null });
} catch (err) {
  parentPort.postMessage({ error: String(err?.message || err) });
}
