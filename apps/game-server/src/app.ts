import { readFile } from 'node:fs/promises';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import type { Catalog } from '@dctc/game-rules';
import { BattlePool } from './battlePool.js';
import { ApiError, tooMany, unauthorized } from './errors.js';
import { verifyAccess } from './security.js';
import { authRoutes } from './routes/auth.js';
import { gameRoutes } from './routes/game.js';
import { petRoutes } from './routes/pets.js';
import { battleRoutes } from './routes/battle.js';
import { socialRoutes } from './routes/social.js';
import { equipmentRoutes } from './routes/equipment.js';
import { asyncRoutes } from './routes/async.js';
import { opsRoutes, missionHook } from './routes/ops.js';
import { homeRoutes } from './routes/home.js';
import { adminRoutes } from './routes/admin.js';
import { Metrics } from './metrics.js';

export interface Limits { registerPerHour: number; loginPerIp10m: number; loginPerAccount10m: number; requestsPerMinute: number; battlesPerMinute: number; eggsPerMinute: number }
export const DEFAULT_LIMITS: Limits = { registerPerHour: 10, loginPerIp10m: 30, loginPerAccount10m: 10, requestsPerMinute: 120, battlesPerMinute: 20, eggsPerMinute: 30 };
export interface Deps { pool: pg.Pool; redis: Redis; cat: Catalog; battles: BattlePool; jwtSecret: string; limits?: Partial<Limits>; maintenanceCacheMs?: number }
declare module 'fastify' { interface FastifyRequest { accountId: number; sessionId: string } }

export async function buildApp(d: Deps) {
  d.limits = { ...DEFAULT_LIMITS, ...d.limits };
  const app = Fastify({ logger: process.env.NODE_ENV === 'test' ? false : { level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'warn' : 'info') }, bodyLimit: 32 * 1024, trustProxy: true, requestTimeout: 15_000 });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, _req, reply) => {
    if (err instanceof ApiError) {
      if (err.extra?.retryAfter) reply.header('Retry-After', String(err.extra.retryAfter));
      return reply.status(err.status).send({ error: err.code, ...err.extra });
    }
    if (err.validation) return reply.status(400).send({ error: 'invalid_request' });
    if (err.statusCode === 413) return reply.status(413).send({ error: 'payload_too_large' });
    if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) return reply.status(err.statusCode).send({ error: 'bad_request' });   // malformed input is the client's error, never a 500
    if ((err as { code?: string }).code === '23505') return reply.status(409).send({ error: 'conflict' });
    app.log.error(err);
    return reply.status(500).send({ error: 'internal_error' });
  });

  /** Fixed-window rate limit in Redis (shared by every API instance). */
  app.decorate('limit', async (key: string, max: number, windowSec: number) => {
    const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
    const n = await d.redis.incr(k);
    if (n === 1) await d.redis.expire(k, windowSec + 1);
    if (n > max) { void d.redis.zincrby('rl:offenders', 1, key.split(':').slice(0, 2).join(':')); throw tooMany('rate_limited', windowSec); }
  });

  app.decorate('auth', async (req: FastifyRequest) => {
    const h = req.headers.authorization;
    const v = h?.startsWith('Bearer ') ? verifyAccess(d.jwtSecret, h.slice(7)) : null;
    if (!v) throw unauthorized();
    // revoked sessions are rejected immediately (cached 60 s)
    const cacheKey = `sess:${v.sessionId}`;
    let ok = await d.redis.get(cacheKey);
    if (ok === null) {
      const r = await d.pool.query('SELECT 1 FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.id=$1 AND s.revoked_at IS NULL AND s.expires_at > now() AND a.status=\'active\'', [v.sessionId]);
      ok = r.rowCount ? '1' : '0';
      await d.redis.set(cacheKey, ok, 'EX', 60);
    }
    if (ok !== '1') throw unauthorized('session_revoked');
    req.accountId = v.accountId; req.sessionId = v.sessionId;
    // light presence for the CCU estimate (bucketed, piggybacks on gameplay calls; no heartbeats)
    void d.redis.zadd('online', Date.now(), String(v.accountId));
    void d.redis.pfadd(`dau:${new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)}`, String(v.accountId));
    await app.limit(`acc:${v.accountId}`, d.limits!.requestsPerMinute!, 60);
  });

  app.get('/health', async () => ({ ok: true, version: d.cat.balance.version }));
  app.get('/health/ready', async (_req, reply: FastifyReply) => {
    try { await d.pool.query('SELECT 1'); await d.redis.ping(); return { ok: true, battleQueue: d.battles.queued }; }
    catch { return reply.status(503).send({ ok: false }); }
  });

  missionHook(app, d);
  new Metrics(d.redis).hook(app);
  // maintenance switch (admin): player API answers 503 + message; checked from a 5 s in-process cache
  let mCache = { at: 0, v: null as string | null };
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/v1/') || req.url.startsWith('/v1/config')) return;
    if (Date.now() - mCache.at > (d.maintenanceCacheMs ?? 5000)) mCache = { at: Date.now(), v: await d.redis.get('maintenance') };
    if (mCache.v) return reply.status(503).header('retry-after', '300').send({ error: 'maintenance', message: mCache.v });
  });
  await app.register(async (r) => {
    await authRoutes(r, d); await gameRoutes(r, d); await petRoutes(r, d); await battleRoutes(r, d); await socialRoutes(r, d); await equipmentRoutes(r, d); await asyncRoutes(r, d); await opsRoutes(r, d); await homeRoutes(r, d);
  }, { prefix: '/v1' });
  await app.register(async (r) => { await adminRoutes(r, d); }, { prefix: '/admin/v1' });
  // admin portal page (in production Nginx serves it on a separate host name; served here for local use)
  const portal = new URL('../../admin-portal/index.html', import.meta.url);
  app.get('/admin', async (_req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-store')
    .header('content-security-policy', "default-src 'self'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline' 'self'; frame-ancestors 'none'")
    .send(await readFile(portal, 'utf8').catch(() => 'admin portal not built')));
  return app;
}

declare module 'fastify' {
  interface FastifyInstance { limit: (key: string, max: number, windowSec: number) => Promise<void>; auth: (req: FastifyRequest) => Promise<void> }
}

/** Runs `fn` once per (account, Idempotency-Key): a retry returns the stored response instead of acting again. */
export async function idempotent<T>(d: Deps, req: FastifyRequest, route: string, fn: () => Promise<T>): Promise<T> {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || key.length < 8 || key.length > 80) throw new ApiError(400, 'idempotency_key_required');
  // claim the key first: a concurrent duplicate sees the claim and gets 409 request_in_progress (clients retry with backoff)
  const claim = await d.pool.query('INSERT INTO idempotency (account_id, key, route, response) VALUES ($1,$2,$3,NULL) ON CONFLICT DO NOTHING RETURNING key', [req.accountId, key, route]);
  if (!claim.rowCount) {
    const prior = await d.pool.query('SELECT route, response FROM idempotency WHERE account_id=$1 AND key=$2', [req.accountId, key]);
    if (!prior.rowCount) throw new ApiError(409, 'request_in_progress');
    if (prior.rows[0].route !== route) throw new ApiError(409, 'idempotency_key_reused');
    if (prior.rows[0].response == null) throw new ApiError(409, 'request_in_progress');
    return { ...prior.rows[0].response, replay: true } as T;
  }
  let res: T;
  try { res = await fn(); }
  catch (e) { await d.pool.query('DELETE FROM idempotency WHERE account_id=$1 AND key=$2 AND response IS NULL', [req.accountId, key]); throw e; }   // failed work can be retried with the same key
  await d.pool.query('UPDATE idempotency SET response=$3 WHERE account_id=$1 AND key=$2', [req.accountId, key, JSON.stringify(res)]);
  return res;
}
