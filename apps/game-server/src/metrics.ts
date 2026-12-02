import os from 'node:os';
import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';

/** In-process request metrics, flushed to Redis every 10 s per instance (no per-request Redis writes). */
export class Metrics {
  private reqs = 0; private errors = 0; private lat: number[] = []; private started = Date.now();
  constructor(private redis: Redis, private id = `${os.hostname()}:${process.pid}`) {}
  hook(app: FastifyInstance) {
    app.addHook('onResponse', async (req, reply) => {
      this.reqs++; if (reply.statusCode >= 500) this.errors++;
      if (this.lat.length < 20000) this.lat.push(reply.elapsedTime);
    });
    const t = setInterval(() => void this.flush().catch(() => undefined), 10_000); t.unref();
  }
  async flush() {
    const secs = Math.max(1, (Date.now() - this.started) / 1000);
    const s = [...this.lat].sort((a, b) => a - b); const q = (p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0);
    const snap = { rps: this.reqs / secs, errRate: this.reqs ? this.errors / this.reqs : 0, p50: q(0.5), p95: q(0.95), p99: q(0.99), mem: process.memoryUsage().rss, at: Date.now() };
    await this.redis.set(`metrics:${this.id}`, JSON.stringify(snap), 'EX', 30);
    this.reqs = 0; this.errors = 0; this.lat = []; this.started = Date.now();
  }
}
