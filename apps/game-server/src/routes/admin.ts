import os from 'node:os';
import { statfs } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Deps } from '../app.js';
import { balances, grant, tx } from '../db.js';
import { ApiError, bad, conflict, forbidden, notFound, unauthorized } from '../errors.js';
import { adminSecret, hashPassword, newTotpSecret, signAccess, verifyAccess, verifyPassword, verifyTotp } from '../security.js';

const RANK: Record<string, number> = { support: 1, moderator: 2, admin: 3, super_admin: 4, owner: 5 };
interface Admin { id: number; email: string; role: string; mfa_enabled: boolean; sessionId: string }
declare module 'fastify' { interface FastifyRequest { admin?: Admin } }

/** Admin API: separate accounts, RBAC (owner > super_admin > admin > moderator > support), TOTP MFA, every sensitive action audited. */
export async function adminRoutes(app: FastifyInstance, d: Deps) {
  const secret = adminSecret(d.jwtSecret);
  const audit = (req: FastifyRequest, action: string, target: string, data: unknown = {}) =>
    d.pool.query('INSERT INTO audit_log (actor, action, target, data) VALUES ($1,$2,$3,$4)', [`admin:${req.admin?.id ?? 'anon'}`, action, target, JSON.stringify({ ...(data as object), ip: req.ip })]);
  /** guard(minRole, sensitive): sensitive actions also require MFA to be enabled on the acting admin */
  const guard = (min: string, sensitive = false) => async (req: FastifyRequest) => {
    const h = req.headers.authorization;
    const v = h?.startsWith('Bearer ') ? verifyAccess(secret, h.slice(7)) : null;
    if (!v) throw unauthorized();
    const r = await d.pool.query(`SELECT u.id, u.email, u.role, u.mfa_enabled FROM admin_sessions s JOIN admin_users u ON u.id=s.admin_id
      WHERE s.id=$1 AND s.revoked_at IS NULL AND s.expires_at > now() AND NOT u.disabled`, [v.sessionId]);
    if (!r.rowCount) throw unauthorized('session_revoked');
    req.admin = { ...r.rows[0], id: Number(r.rows[0].id), sessionId: v.sessionId };
    if (RANK[req.admin!.role] < RANK[min]) throw forbidden('insufficient_role');
    if (sensitive && !req.admin!.mfa_enabled) throw forbidden('mfa_required');
    void d.pool.query('UPDATE admin_sessions SET last_seen=now() WHERE id=$1', [v.sessionId]);
  };

  app.post<{ Body: { email: string; password: string; code?: string; device?: string } }>('/login', { schema: { body: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', maxLength: 254 }, password: { type: 'string', maxLength: 128 }, code: { type: 'string', maxLength: 8 }, device: { type: 'string', maxLength: 80 } } } } },
    async (req) => {
      await app.limit(`adminlogin:${req.ip}`, 20, 600);
      const u = (await d.pool.query('SELECT * FROM admin_users WHERE email=$1', [req.body.email.trim().toLowerCase()])).rows[0];
      const ok = u && !u.disabled && (await verifyPassword(req.body.password, u.password_hash));
      if (!ok) { await d.pool.query("INSERT INTO audit_log (actor, action, target, data) VALUES ('anon','admin.login_failed',$1,$2)", [req.body.email.slice(0, 254), JSON.stringify({ ip: req.ip })]); throw unauthorized('bad_credentials'); }
      if (u.mfa_enabled && !(req.body.code && verifyTotp(u.mfa_secret, req.body.code))) throw unauthorized('mfa_code_required');
      const sid = randomUUID();
      await d.pool.query("INSERT INTO admin_sessions (id, admin_id, device, ip, expires_at) VALUES ($1,$2,$3,$4, now() + interval '12 hours')", [sid, u.id, (req.body.device ?? 'web').slice(0, 80), req.ip]);
      await d.pool.query("INSERT INTO audit_log (actor, action, target, data) VALUES ($1,'admin.login',$1,$2)", [`admin:${u.id}`, JSON.stringify({ ip: req.ip, device: req.body.device ?? 'web' })]);
      return { token: signAccess(secret, Number(u.id), sid, 12 * 3600), role: u.role, mfaEnabled: u.mfa_enabled };
    });
  app.get('/me', { preHandler: guard('support') }, async (req) => ({ id: req.admin!.id, email: req.admin!.email, role: req.admin!.role, mfaEnabled: req.admin!.mfa_enabled }));
  app.post('/mfa/setup', { preHandler: guard('support') }, async (req) => {
    if (req.admin!.mfa_enabled) throw conflict('mfa_already_enabled');
    const s = newTotpSecret();
    await d.pool.query('UPDATE admin_users SET mfa_secret=$2 WHERE id=$1', [req.admin!.id, s]);
    return { secret: s, otpauth: `otpauth://totp/DaiChienThuCung:${encodeURIComponent(req.admin!.email)}?secret=${s}&issuer=DaiChienThuCung` };
  });
  app.post<{ Body: { code: string } }>('/mfa/enable', { preHandler: guard('support'), schema: { body: { type: 'object', required: ['code'], properties: { code: { type: 'string' } } } } }, async (req) => {
    const u = (await d.pool.query('SELECT mfa_secret FROM admin_users WHERE id=$1', [req.admin!.id])).rows[0];
    if (!u.mfa_secret || !verifyTotp(u.mfa_secret, req.body.code)) throw bad('mfa_code_invalid');
    await d.pool.query('UPDATE admin_users SET mfa_enabled=true WHERE id=$1', [req.admin!.id]);
    await audit(req, 'admin.mfa_enabled', `admin:${req.admin!.id}`);
    return { mfaEnabled: true };
  });
  app.get('/sessions', { preHandler: guard('support') }, async (req) => ({ sessions: (await d.pool.query('SELECT id, device, ip, created_at, last_seen, expires_at, revoked_at FROM admin_sessions WHERE admin_id=$1 ORDER BY created_at DESC LIMIT 20', [req.admin!.id])).rows }));
  app.post<{ Params: { id: string } }>('/sessions/:id/revoke', { preHandler: guard('support') }, async (req) => {
    await d.pool.query('UPDATE admin_sessions SET revoked_at=now() WHERE id=$1 AND admin_id=$2', [req.params.id, req.admin!.id]); return { revoked: true };
  });

  // ---------------- dashboard + server monitoring (cheap queries only)
  app.get('/dashboard', { preHandler: guard('support') }, async () => {
    const now = Date.now();
    const ccu = await d.redis.zcount('online', now - 5 * 60_000, '+inf');
    const peak = Math.max(ccu, Number((await d.redis.get('ccu:peak')) ?? 0)); await d.redis.set('ccu:peak', String(peak));
    await d.redis.zremrangebyscore('online', 0, now - 30 * 60_000);
    const day = (o: number) => new Date(now + 7 * 3600_000 - o * 86_400_000).toISOString().slice(0, 10);
    const dau = await d.redis.pfcount(`dau:${day(0)}`);
    const mau = await d.redis.pfcount(...Array.from({ length: 30 }, (_, i) => `dau:${day(i)}`));
    const keys = await d.redis.keys('metrics:*');   // one key per API instance (a handful)
    const inst = (await Promise.all(keys.map((k) => d.redis.get(k)))).filter(Boolean).map((x) => JSON.parse(x!));
    const counts = (await d.pool.query("SELECT (SELECT count(*) FROM accounts)::int AS accounts, (SELECT count(*) FROM characters)::int AS characters, (SELECT count(*) FROM pets WHERE deleted_at IS NULL)::int AS pets, (SELECT count(*) FROM battles WHERE created_at > now() - interval '1 hour')::int AS battles_1h")).rows[0];
    const pg = (await d.pool.query("SELECT count(*)::int AS conns, count(*) FILTER (WHERE state='active' AND now()-query_start > interval '1 second')::int AS slow FROM pg_stat_activity WHERE datname = current_database()")).rows[0];
    const info = await d.redis.info(); const field = (k: string) => Number(new RegExp(`${k}:(\\d+)`).exec(info)?.[1] ?? 0);
    const hits = field('keyspace_hits'), miss = field('keyspace_misses');
    let disk = null; try { const s = await statfs('/'); disk = { totalGb: +(s.blocks * s.bsize / 1e9).toFixed(1), freeGb: +(s.bavail * s.bsize / 1e9).toFixed(1) }; } catch { /* not available */ }
    return { ccu, ccuPeak: peak, dau, mau, ...counts,
      api: { instances: inst.length, rps: +inst.reduce((s, x) => s + x.rps, 0).toFixed(1), p95ms: Math.max(0, ...inst.map((x) => x.p95)), p99ms: Math.max(0, ...inst.map((x) => x.p99)), errorRate: inst.length ? Math.max(...inst.map((x) => x.errRate)) : 0 },
      battle: { queued: d.battles.queued, done: d.battles.stats.done, rejected: d.battles.stats.rejected, avgCpuMs: d.battles.stats.done ? +(d.battles.stats.cpuMsTotal / d.battles.stats.done).toFixed(2) : 0, maxCpuMs: +d.battles.stats.cpuMsMax.toFixed(2) },
      db: { poolTotal: d.pool.totalCount, poolIdle: d.pool.idleCount, poolWaiting: d.pool.waitingCount, connections: pg.conns, slowQueries: pg.slow },
      redis: { usedMemoryMb: +(field('used_memory') / 1048576).toFixed(1), hitRate: hits + miss ? +(hits / (hits + miss)).toFixed(3) : null },
      host: { cpus: os.cpus().length, load: os.loadavg(), memTotalGb: +(os.totalmem() / 1e9).toFixed(1), memFreeGb: +(os.freemem() / 1e9).toFixed(1), uptimeH: +(os.uptime() / 3600).toFixed(1), disk },
      maintenance: await d.redis.get('maintenance'), minClientVersion: await d.redis.get('client:min_version') };
  });

  // ---------------- players
  const findPlayer = async (uid: number) => {
    const r = await d.pool.query('SELECT a.id, a.email, a.status, a.ban_reason, a.banned_until, a.created_at, c.* FROM characters c JOIN accounts a ON a.id=c.account_id WHERE c.uid=$1', [uid]);
    if (!r.rowCount) throw notFound('player_not_found');
    return r.rows[0];
  };
  app.get<{ Querystring: { q?: string } }>('/players', { preHandler: guard('support') }, async (req) => {
    const q = (req.query.q ?? '').trim();
    const r = /^\d+$/.test(q) ? await d.pool.query('SELECT c.uid, c.name, c.level, a.status FROM characters c JOIN accounts a ON a.id=c.account_id WHERE c.uid=$1', [Number(q)])
      : await d.pool.query("SELECT c.uid, c.name, c.level, a.status FROM characters c JOIN accounts a ON a.id=c.account_id WHERE c.name_key LIKE $1 OR a.email = $2 ORDER BY c.uid LIMIT 50", [`%${q.toLowerCase().replace(/[%_]/g, '')}%`, q.toLowerCase()]);
    return { players: r.rows.map((x) => ({ ...x, uid: Number(x.uid) })) };
  });
  app.get<{ Params: { uid: string } }>('/players/:uid', { preHandler: guard('support') }, async (req) => {
    const p = await findPlayer(Number(req.params.uid));
    await audit(req, 'admin.player_view', `account:${p.id}`);
    const wallet = await balances(d.pool, Number(p.id));
    const pets = (await d.pool.query('SELECT count(*)::int AS n FROM pets WHERE account_id=$1 AND deleted_at IS NULL', [p.id])).rows[0].n;
    const eq = (await d.pool.query('SELECT count(*)::int AS n FROM equipment WHERE account_id=$1 AND deleted_at IS NULL', [p.id])).rows[0].n;
    const ledger = (await d.pool.query('SELECT asset, delta, balance_after, reason, ref, created_at FROM ledger WHERE account_id=$1 ORDER BY id DESC LIMIT 50', [p.id])).rows;
    const sessions = (await d.pool.query('SELECT id, device, created_at, expires_at, revoked_at FROM sessions WHERE account_id=$1 ORDER BY created_at DESC LIMIT 10', [p.id])).rows;
    const masked = RANK[req.admin!.role] >= RANK.admin ? p.email : p.email.replace(/^(.).*(@.*)$/, '$1***$2');
    return { uid: Number(p.uid), name: p.name, email: masked, status: p.status, banReason: p.ban_reason, bannedUntil: p.banned_until, level: p.level, highestStage: p.highest_stage, highestFloor: p.highest_floor,
      teamPower: Number(p.best_team_power), createdAt: p.created_at, wallet, pets, equipment: eq, ledger, sessions };
  });
  app.post<{ Params: { uid: string }; Body: { reason: string; hours?: number | null } }>('/players/:uid/ban', { preHandler: guard('moderator', true), schema: { body: { type: 'object', required: ['reason'], properties: { reason: { type: 'string', minLength: 3, maxLength: 300 }, hours: { type: ['integer', 'null'], minimum: 1 } } } } },
    async (req) => {
      const p = await findPlayer(Number(req.params.uid));
      await d.pool.query("UPDATE accounts SET status='banned', ban_reason=$2, banned_until = CASE WHEN $3::int IS NULL THEN NULL ELSE now() + make_interval(hours => $3::int) END WHERE id=$1", [p.id, req.body.reason, req.body.hours ?? null]);
      const s = await d.pool.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL RETURNING id', [p.id]);
      for (const r of s.rows) await d.redis.del(`sess:${r.id}`);
      await audit(req, 'admin.ban', `account:${p.id}`, { reason: req.body.reason, hours: req.body.hours ?? null });
      return { banned: true, sessionsRevoked: s.rowCount };
    });
  app.post<{ Params: { uid: string } }>('/players/:uid/unban', { preHandler: guard('moderator', true) }, async (req) => {
    const p = await findPlayer(Number(req.params.uid));
    await d.pool.query("UPDATE accounts SET status='active', ban_reason=NULL, banned_until=NULL WHERE id=$1 AND status='banned'", [p.id]);
    await audit(req, 'admin.unban', `account:${p.id}`);
    return { banned: false };
  });
  app.post<{ Params: { uid: string }; Body: { items: Record<string, number>; reason: string } }>('/players/:uid/grant', { preHandler: guard('admin', true), schema: { body: { type: 'object', required: ['items', 'reason'], properties: { items: { type: 'object', additionalProperties: { type: 'integer' } }, reason: { type: 'string', minLength: 3, maxLength: 300 } } } } },
    async (req) => {
      const p = await findPlayer(Number(req.params.uid));
      const items = req.body.items;
      if (!Object.keys(items).length || Object.values(items).some((v) => v === 0 || Math.abs(v) > 1_000_000_000)) throw bad('bad_items');
      const ref = `admin:${req.admin!.id}:${randomUUID()}`;
      await tx(d.pool, async (c) => {
        const { change } = await import('../db.js');
        for (const [k, v] of Object.entries(items)) await change(c, Number(p.id), k, v, 'admin_adjust', `${ref}:${k}`);   // negative values = correction (never below 0)
        await c.query('UPDATE ledger SET actor_admin=$2 WHERE ref LIKE $1', [`${ref}:%`, req.admin!.id]);
      });
      await audit(req, 'admin.grant', `account:${p.id}`, { items, reason: req.body.reason, ref });
      return { wallet: await balances(d.pool, Number(p.id)) };
    });

  // ---------------- mail (personal or whole server), giftcodes, notices
  app.post<{ Body: { uid?: number | null; title: string; body: string; items?: Record<string, number>; days?: number } }>('/mail', { preHandler: guard('admin', true), schema: { body: { type: 'object', required: ['title', 'body'], properties: { uid: { type: ['integer', 'null'] }, title: { type: 'string', minLength: 1, maxLength: 80 }, body: { type: 'string', maxLength: 2000 }, items: { type: 'object', additionalProperties: { type: 'integer', minimum: 1 } }, days: { type: 'integer', minimum: 1, maximum: 90 } } } } },
    async (req) => {
      const items = req.body.items ?? {}; const days = req.body.days ?? 14;
      if (req.body.uid) {
        const p = await findPlayer(req.body.uid);
        const r = await d.pool.query("INSERT INTO mail (account_id, title, body, items, expires_at) VALUES ($1,$2,$3,$4, now() + make_interval(days => $5::int)) RETURNING id", [p.id, req.body.title, req.body.body, JSON.stringify(items), days]);
        await audit(req, 'admin.mail_personal', `account:${p.id}`, { title: req.body.title, items });
        return { id: Number(r.rows[0].id) };
      }
      if (RANK[req.admin!.role] < RANK.super_admin && Object.keys(items).length) throw forbidden('insufficient_role');   // server-wide gifts need super admin
      const r = await d.pool.query("INSERT INTO mail_broadcasts (title, body, items, expires_at, created_by) VALUES ($1,$2,$3, now() + make_interval(days => $4::int), $5) RETURNING id", [req.body.title, req.body.body, JSON.stringify(items), days, `admin:${req.admin!.id}`]);
      await audit(req, 'admin.mail_broadcast', `broadcast:${r.rows[0].id}`, { title: req.body.title, items });
      return { broadcastId: Number(r.rows[0].id) };
    });
  app.get('/giftcodes', { preHandler: guard('admin') }, async () => ({ giftcodes: (await d.pool.query('SELECT * FROM giftcodes ORDER BY created_at DESC LIMIT 200')).rows }));
  app.post<{ Body: { code: string; items: Record<string, number>; maxUses: number; days: number } }>('/giftcodes', { preHandler: guard('admin', true), schema: { body: { type: 'object', required: ['code', 'items', 'maxUses', 'days'], properties: { code: { type: 'string', pattern: '^[A-Z0-9_-]{3,32}$' }, items: { type: 'object', additionalProperties: { type: 'integer', minimum: 1 } }, maxUses: { type: 'integer', minimum: 1, maximum: 10_000_000 }, days: { type: 'integer', minimum: 1, maximum: 365 } } } } },
    async (req) => {
      const r = await d.pool.query("INSERT INTO giftcodes (code, items, max_uses, expires_at, created_by) VALUES ($1,$2,$3, now() + make_interval(days => $4::int), $5) ON CONFLICT DO NOTHING RETURNING code", [req.body.code, JSON.stringify(req.body.items), req.body.maxUses, req.body.days, `admin:${req.admin!.id}`]);
      if (!r.rowCount) throw conflict('giftcode_exists');
      await audit(req, 'admin.giftcode_create', `giftcode:${req.body.code}`, req.body);
      return { code: req.body.code };
    });
  app.post<{ Params: { code: string } }>('/giftcodes/:code/disable', { preHandler: guard('admin', true) }, async (req) => {
    await d.pool.query('UPDATE giftcodes SET disabled=true WHERE code=$1', [req.params.code]); await audit(req, 'admin.giftcode_disable', `giftcode:${req.params.code}`); return { disabled: true };
  });
  app.post<{ Body: { title: string; body: string; hours: number } }>('/notices', { preHandler: guard('moderator'), schema: { body: { type: 'object', required: ['title', 'body', 'hours'], properties: { title: { type: 'string', maxLength: 80 }, body: { type: 'string', maxLength: 2000 }, hours: { type: 'integer', minimum: 1, maximum: 2160 } } } } },
    async (req) => {
      const r = await d.pool.query("INSERT INTO notices (title, body, ends_at, created_by) VALUES ($1,$2, now() + make_interval(hours => $3::int), $4) RETURNING id", [req.body.title, req.body.body, req.body.hours, `admin:${req.admin!.id}`]);
      await d.redis.del('notices:active'); await audit(req, 'admin.notice', `notice:${r.rows[0].id}`, { title: req.body.title });
      return { id: Number(r.rows[0].id) };
    });

  // ---------------- logs, anomaly detection, live-ops switches
  app.get<{ Querystring: { action?: string; limit?: number } }>('/audit', { preHandler: guard('admin') }, async (req) => ({
    entries: (await d.pool.query('SELECT * FROM audit_log WHERE ($1::text IS NULL OR action LIKE $1) ORDER BY id DESC LIMIT $2', [req.query.action ? `${req.query.action}%` : null, Math.min(500, Number(req.query.limit ?? 100))])).rows }));
  app.get('/security', { preHandler: guard('super_admin') }, async () => ({
    entries: (await d.pool.query("SELECT * FROM audit_log WHERE action LIKE 'admin.login%' OR action LIKE 'admin.mfa%' OR action LIKE 'admin.admin_%' ORDER BY id DESC LIMIT 200")).rows }));
  app.get('/anomalies', { preHandler: guard('moderator') }, async () => {
    const gainers = (await d.pool.query(`SELECT c.uid, c.name, l.asset, sum(l.delta)::bigint AS gained FROM ledger l JOIN characters c USING (account_id)
      WHERE l.created_at > now() - interval '24 hours' AND l.delta > 0 AND l.asset IN ('BEAN','STAR') AND l.reason <> 'admin_adjust'
      GROUP BY c.uid, c.name, l.asset ORDER BY gained DESC LIMIT 20`)).rows;
    const offenders = await d.redis.zrevrange('rl:offenders', 0, 19, 'WITHSCORES');
    return { topGainers24h: gainers, rateLimitOffenders: Array.from({ length: offenders.length / 2 }, (_, i) => ({ key: offenders[2 * i], hits: Number(offenders[2 * i + 1]) })) };
  });
  app.post<{ Body: { message: string | null } }>('/maintenance', { preHandler: guard('super_admin', true), schema: { body: { type: 'object', required: ['message'], properties: { message: { type: ['string', 'null'], maxLength: 300 } } } } }, async (req) => {
    if (req.body.message) await d.redis.set('maintenance', req.body.message); else await d.redis.del('maintenance');
    await audit(req, 'admin.maintenance', 'server', { message: req.body.message }); return { maintenance: req.body.message };
  });
  app.post<{ Body: { minClientVersion: string } }>('/version', { preHandler: guard('super_admin', true), schema: { body: { type: 'object', required: ['minClientVersion'], properties: { minClientVersion: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$' } } } } }, async (req) => {
    await d.redis.set('client:min_version', req.body.minClientVersion); await audit(req, 'admin.version', 'server', req.body); return req.body;
  });
  app.get('/config', { preHandler: guard('admin') }, async () => ({ version: d.cat.balance.version, eggs: d.cat.balance.eggs, refine: d.cat.balance.equipment.refine, worldBoss: d.cat.balance.worldBoss, arena: d.cat.balance.arena, missions: d.cat.balance.missions.length }));
  app.post<{ Body: { hp: number } }>('/boss/hp', { preHandler: guard('admin', true), schema: { body: { type: 'object', required: ['hp'], properties: { hp: { type: 'integer', minimum: 1, maximum: 9_000_000_000_000 } } } } }, async (req) => {
    const { bossPeriod } = await import('@dctc/game-rules');
    const id = bossPeriod(d.cat, Date.now());
    await d.pool.query('INSERT INTO world_boss (id, form_id, max_hp, hp) VALUES ($1,$2,$3,$3) ON CONFLICT (id) DO UPDATE SET max_hp=$3, hp=LEAST(world_boss.hp, $3) WHERE world_boss.killed_by IS NULL', [id, d.cat.balance.worldBoss.formId, req.body.hp]);
    await audit(req, 'admin.boss_hp', `boss:${id}`, req.body); return { id, hp: req.body.hp };
  });

  // ---------------- admin accounts: only higher roles manage lower ones; the owner can never be demoted or disabled
  app.get('/admins', { preHandler: guard('super_admin') }, async () => ({ admins: (await d.pool.query('SELECT id, email, role, mfa_enabled, disabled, created_at FROM admin_users ORDER BY id')).rows }));
  app.post<{ Body: { email: string; role: string; password: string } }>('/admins', { preHandler: guard('super_admin', true), schema: { body: { type: 'object', required: ['email', 'role', 'password'], properties: { email: { type: 'string', maxLength: 254 }, role: { enum: ['super_admin', 'admin', 'moderator', 'support'] }, password: { type: 'string', minLength: 12, maxLength: 128 } } } } },
    async (req) => {
      if (RANK[req.body.role] >= RANK[req.admin!.role]) throw forbidden('cannot_grant_equal_or_higher_role');
      const r = await d.pool.query('INSERT INTO admin_users (email, password_hash, role, created_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [req.body.email.trim().toLowerCase(), await hashPassword(req.body.password), req.body.role, req.admin!.id]);
      if (!r.rowCount) throw conflict('admin_exists');
      await audit(req, 'admin.admin_create', `admin:${r.rows[0].id}`, { email: req.body.email, role: req.body.role });
      return { id: Number(r.rows[0].id) };
    });
  app.post<{ Params: { id: string }; Body: { disabled: boolean } }>('/admins/:id/disable', { preHandler: guard('super_admin', true), schema: { body: { type: 'object', required: ['disabled'], properties: { disabled: { type: 'boolean' } } } } },
    async (req) => {
      const t = (await d.pool.query('SELECT id, role FROM admin_users WHERE id=$1', [Number(req.params.id)])).rows[0];
      if (!t) throw notFound('admin_not_found');
      if (t.role === 'owner' || RANK[t.role] >= RANK[req.admin!.role]) throw forbidden('cannot_manage_equal_or_higher_role');
      await d.pool.query('UPDATE admin_users SET disabled=$2 WHERE id=$1', [t.id, req.body.disabled]);
      if (req.body.disabled) await d.pool.query('UPDATE admin_sessions SET revoked_at=now() WHERE admin_id=$1 AND revoked_at IS NULL', [t.id]);
      await audit(req, 'admin.admin_disable', `admin:${t.id}`, req.body);
      return { id: Number(t.id), disabled: req.body.disabled };
    });
  void grant; void ApiError;
}
