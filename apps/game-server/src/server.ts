import { availableParallelism } from 'node:os';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { BattlePool } from './battlePool.js';
import { loadCatalog } from './catalog.js';
import { createPool } from './db.js';

const env = (k: string, d?: string) => { const v = process.env[k] ?? d; if (v == null) throw new Error(`missing env ${k}`); return v; };
const jwtSecret = env('JWT_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
const pool = createPool(env('DATABASE_URL'), Number(env('PG_POOL_MAX', '20')));
const redis = new Redis(env('REDIS_URL', 'redis://127.0.0.1:6379'), { maxRetriesPerRequest: 2, enableOfflineQueue: false });
const workers = Number(env('BATTLE_WORKERS', String(Math.max(1, Math.min(3, availableParallelism() - 2)))));   // never all vCPUs
const battles = new BattlePool(workers, Number(env('BATTLE_QUEUE_MAX', '500')), new URL('./battleWorker.js', import.meta.url));
// optional limit overrides (staging / load tests only; production keeps the defaults)
const limits = Object.fromEntries(Object.entries({ registerPerHour: 'LIMIT_REGISTER_PER_HOUR', loginPerIp10m: 'LIMIT_LOGIN_PER_IP_10M', requestsPerMinute: 'LIMIT_REQUESTS_PER_MINUTE', battlesPerMinute: 'LIMIT_BATTLES_PER_MINUTE' })
  .filter(([, e]) => process.env[e]).map(([k, e]) => [k, Number(process.env[e])]));
const app = await buildApp({ pool, redis, cat: loadCatalog(), battles, jwtSecret, limits });
await app.listen({ host: env('HOST', '127.0.0.1'), port: Number(env('PORT', '8080')) });
const stop = async () => { await app.close(); await battles.close(); await pool.end(); redis.disconnect(); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
