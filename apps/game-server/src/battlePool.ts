// Bounded battle worker pool: battles are CPU work, so they run off the API event loop on a fixed number of worker
// threads with a bounded queue. A full queue answers 503 + Retry-After instead of growing without limit.
import { Worker } from 'node:worker_threads';
import type { BattleResult, TeamMember } from '@dctc/battle-engine';
import { ApiError } from './errors.js';

interface Job { a: TeamMember[]; b: TeamMember[]; seed: number; resolve: (r: BattleResult & { cpuMs: number }) => void; reject: (e: unknown) => void }
export class BattlePool {
  private idle: Worker[] = []; private queue: Job[] = []; private busy = new Map<Worker, Job>(); private all: Worker[] = [];
  stats = { done: 0, rejected: 0, cpuMsTotal: 0, cpuMsMax: 0 };
  constructor(size: number, private maxQueue: number, workerUrl: URL, configDir?: string) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(workerUrl, { workerData: { configDir }, execArgv: process.execArgv.filter((a) => !a.startsWith('--inspect')) });
      w.on('message', (m: { ok: boolean; result?: BattleResult & { cpuMs: number }; error?: string }) => {
        const job = this.busy.get(w)!; this.busy.delete(w);
        if (m.ok) { this.stats.done++; this.stats.cpuMsTotal += m.result!.cpuMs; this.stats.cpuMsMax = Math.max(this.stats.cpuMsMax, m.result!.cpuMs); job.resolve(m.result!); }
        else job.reject(new ApiError(400, m.error ?? 'battle_failed'));
        this.pump(w);
      });
      w.on('error', (e) => { const job = this.busy.get(w); if (job) { this.busy.delete(w); job.reject(e); } });
      this.all.push(w); this.idle.push(w);
    }
  }
  run(a: TeamMember[], b: TeamMember[], seed: number): Promise<BattleResult & { cpuMs: number }> {
    return new Promise((resolve, reject) => {
      if (this.queue.length >= this.maxQueue) { this.stats.rejected++; reject(new ApiError(503, 'server_busy', { retryAfter: 2 })); return; }
      this.queue.push({ a, b, seed, resolve, reject });
      const w = this.idle.pop(); if (w) this.pump(w);
    });
  }
  private pump(w: Worker) {
    const job = this.queue.shift();
    if (!job) { this.idle.push(w); return; }
    this.busy.set(w, job);
    w.postMessage({ a: job.a, b: job.b, seed: job.seed });
  }
  get queued() { return this.queue.length; }
  async close() { await Promise.all(this.all.map((w) => w.terminate())); }
}
