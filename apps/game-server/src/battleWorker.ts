import { parentPort, workerData } from 'node:worker_threads';
import { simulate } from '@dctc/battle-engine';
import { loadCatalog } from './catalog.js';
const cat = loadCatalog(workerData?.configDir);
parentPort!.on('message', (m: { a: Parameters<typeof simulate>[1]; b: Parameters<typeof simulate>[2]; seed: number }) => {
  const t0 = performance.now();
  try { const r = simulate(cat, m.a, m.b, m.seed); parentPort!.postMessage({ ok: true, result: { ...r, cpuMs: performance.now() - t0 } }); }
  catch (e) { parentPort!.postMessage({ ok: false, error: e instanceof Error ? e.message : 'battle_failed' }); }
});
