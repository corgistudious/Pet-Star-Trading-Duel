import type { FastifyInstance, FastifyRequest } from 'fastify';
import { bossPeriod } from '@dctc/game-rules';
import { idempotent, type Deps } from '../app.js';
import { balances, tx } from '../db.js';
import { bad, conflict, notFound } from '../errors.js';
import { grantRewards } from '../gear.js';
import { character } from './common.js';

/** Local-day / local-week period keys from the server clock (no per-account reset jobs: rows are keyed by period). */
export function periods(d: Deps, nowMs = Date.now()) {
  const day = bossPeriod(d.cat, nowMs);
  const dt = new Date(day + 'T00:00:00Z'); const dow = (dt.getUTCDay() + 6) % 7;
  const monday = new Date(dt.getTime() - dow * 86_400_000).toISOString().slice(0, 10);
  return { day, daily: `d:${day}`, weekly: `w:${monday}`, all: 'all' };
}

/** Adds progress to every mission listening to `event` (one statement, capped at each mission's target). */
export async function track(d: Deps, accountId: number, event: string, n = 1) {
  const ms = d.cat.balance.missions.filter((m) => m.event === event && m.type !== 'main');
  if (!ms.length || n <= 0) return;
  const p = periods(d);
  const per = ms.map((m) => (m.type === 'daily' ? p.daily : m.type === 'weekly' ? p.weekly : p.all));
  await d.pool.query(`INSERT INTO mission_progress (account_id, period, mission_id, progress, target)
    SELECT $1, x.period, x.id, LEAST(x.target, $5), x.target FROM unnest($2::text[], $3::text[], $4::int[]) AS x(period, id, target)
    ON CONFLICT (account_id, period, mission_id) DO UPDATE SET progress = LEAST(EXCLUDED.target, mission_progress.progress + $5)`,
  [accountId, per, ms.map((m) => m.id), ms.map((m) => m.target), n]);
}

/** Maps successful game responses to mission events (replays never count). Runs after the response is built. */
const EVENTS: [RegExp, string, (b: any) => number][] = [
  [/^POST \/v1\/(adventure|tower)\/battle$/, 'battle_win', (b) => (b.won ? 1 : 0)],
  [/^POST \/v1\/eggs\/open$/, 'egg_open', (b) => b.results?.length ?? 0],
  [/^POST \/v1\/pets\/:id\/(level-up|star-up|enhance|evolve)$/, 'pet_upgrade', () => 1],
  [/^POST \/v1\/boss\/attack$/, 'boss_attack', () => 1],
  [/^POST \/v1\/arena\/attack$/, 'arena_attack', () => 1],
  [/^POST \/v1\/idle\/claim$/, 'idle_claim', () => 1],
  [/^POST \/v1\/likes\/:uid$/, 'like', () => 1],
  [/^POST \/v1\/garden\/harvest$/, 'harvest', () => 1],
  [/^POST \/v1\/expeditions\/:id\/claim$/, 'expedition', () => 1],
  [/^POST \/v1\/equipment\/:id\/refine$/, 'refine', () => 1],
  [/^GET \/v1\/me$/, 'login', () => 1],
];
export function missionHook(app: FastifyInstance, d: Deps) {
  app.addHook('onSend', async (req: FastifyRequest, reply, payload) => {
    if (reply.statusCode !== 200 || !req.accountId || typeof payload !== 'string') return payload;
    const key = `${req.method} ${req.routeOptions.url}`;
    const hit = EVENTS.find(([re]) => re.test(key));
    if (!hit) return payload;
    try { const body = JSON.parse(payload); if (!body.replay) await track(d, req.accountId, hit[1], hit[2](body)); }
    catch (e) { req.log.warn(e); }   // mission progress never breaks a gameplay response
    return payload;
  });
}

export async function opsRoutes(app: FastifyInstance, d: Deps) {
  const B = d.cat.balance;

  // ---------------- Nhiệm vụ: daily / weekly / main / achievements
  app.get('/missions', { preHandler: app.auth }, async (req) => {
    const p = periods(d); const ch = await character(d.pool, req.accountId);
    const rows = (await d.pool.query('SELECT period, mission_id, progress, claimed_at FROM mission_progress WHERE account_id=$1 AND period = ANY($2)', [req.accountId, [p.daily, p.weekly, p.all, 'main']])).rows;
    const get = (period: string, id: string) => rows.find((r) => r.period === period && r.mission_id === id);
    return { day: p.day, missions: B.missions.map((m) => {
      const period = m.type === 'daily' ? p.daily : m.type === 'weekly' ? p.weekly : m.type === 'main' ? 'main' : p.all;
      const r = get(period, m.id);
      const progress = m.type === 'main' ? Math.min(m.target, m.event === 'stage' ? ch.highest_stage : ch.highest_floor) : (r?.progress ?? 0);
      return { id: m.id, type: m.type, name: m.name, target: m.target, progress, items: m.items, claimed: !!r?.claimed_at, claimable: !r?.claimed_at && progress >= m.target };
    }) };
  });
  app.post<{ Body: { id: string } }>('/missions/claim', { preHandler: app.auth, schema: { body: { type: 'object', required: ['id'], properties: { id: { type: 'string', maxLength: 40 } } } } },
    async (req) => tx(d.pool, async (c) => {
      const m = B.missions.find((x) => x.id === req.body.id); if (!m) throw notFound('mission_not_found');
      const p = periods(d);
      const period = m.type === 'daily' ? p.daily : m.type === 'weekly' ? p.weekly : m.type === 'main' ? 'main' : p.all;
      if (m.type === 'main') {
        const ch = await character(c, req.accountId);
        if ((m.event === 'stage' ? ch.highest_stage : ch.highest_floor) < m.target) throw conflict('mission_not_complete');
        await c.query('INSERT INTO mission_progress (account_id, period, mission_id, progress) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [req.accountId, period, m.id, m.target]);
      }
      const r = await c.query('UPDATE mission_progress SET claimed_at=now() WHERE account_id=$1 AND period=$2 AND mission_id=$3 AND claimed_at IS NULL AND progress >= $4 RETURNING 1', [req.accountId, period, m.id, m.target]);
      if (!r.rowCount) throw conflict('mission_not_claimable');
      const made = await grantRewards(c, d.cat, req.accountId, m.items, 'mission', `mission:${period}:${m.id}`);
      return { rewards: m.items, equipment: made.length, wallet: await balances(c, req.accountId) };
    }));

  // ---------------- Điểm danh: one claim per local day, reward by days checked in this month
  app.get('/checkin', { preHandler: app.auth }, async (req) => {
    const p = periods(d); const month = p.day.slice(0, 7);
    const days = (await d.pool.query("SELECT to_char(day,'YYYY-MM-DD') AS d FROM checkins WHERE account_id=$1 AND to_char(day,'YYYY-MM')=$2 ORDER BY day", [req.accountId, month])).rows.map((r) => r.d);
    return { today: p.day, checkedToday: days.includes(p.day), count: days.length, rewards: B.checkin.rewards };
  });
  app.post('/checkin', { preHandler: app.auth }, async (req) => tx(d.pool, async (c) => {
    const p = periods(d);
    if (!(await c.query('INSERT INTO checkins (account_id, day) VALUES ($1,$2::date) ON CONFLICT DO NOTHING', [req.accountId, p.day])).rowCount) throw conflict('already_checked_in');
    const n = Number((await c.query("SELECT count(*)::int AS n FROM checkins WHERE account_id=$1 AND to_char(day,'YYYY-MM')=$2", [req.accountId, p.day.slice(0, 7)])).rows[0].n);
    const items = B.checkin.rewards[Math.min(n, B.checkin.rewards.length) - 1];
    await grantRewards(c, d.cat, req.accountId, items, 'checkin', `checkin:${p.day}`);
    return { count: n, rewards: items, wallet: await balances(c, req.accountId) };
  }));

  // ---------------- Hộp thư (system / admin only; never player-to-player). Broadcasts are materialised lazily on read.
  app.get('/mail', { preHandler: app.auth }, async (req) => {
    const created = (await d.pool.query('SELECT created_at FROM accounts WHERE id=$1', [req.accountId])).rows[0].created_at;
    await d.pool.query(`INSERT INTO mail (account_id, broadcast_id, title, body, items, expires_at, created_at)
      SELECT $1, b.id, b.title, b.body, b.items, b.expires_at, b.starts_at FROM mail_broadcasts b
      WHERE b.starts_at <= now() AND b.expires_at > now() AND b.starts_at >= $2::timestamptz - interval '30 days'
      ON CONFLICT DO NOTHING`, [req.accountId, created]);
    const r = await d.pool.query('SELECT id, title, body, items, created_at, expires_at, read_at, claimed_at FROM mail WHERE account_id=$1 AND deleted_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 100', [req.accountId]);
    return { mail: r.rows.map((m) => ({ id: Number(m.id), title: m.title, body: m.body, items: m.items, createdAt: m.created_at, expiresAt: m.expires_at, read: !!m.read_at, claimed: !!m.claimed_at, hasItems: Object.keys(m.items).length > 0 })) };
  });
  app.post<{ Params: { id: string } }>('/mail/:id/read', { preHandler: app.auth }, async (req) => {
    await d.pool.query('UPDATE mail SET read_at=coalesce(read_at, now()) WHERE id=$1 AND account_id=$2', [Number(req.params.id), req.accountId]); return { ok: true };
  });
  app.post<{ Params: { id: string } }>('/mail/:id/claim', { preHandler: app.auth }, async (req) => tx(d.pool, async (c) => {
    const r = await c.query("UPDATE mail SET claimed_at=now(), read_at=coalesce(read_at, now()) WHERE id=$1 AND account_id=$2 AND claimed_at IS NULL AND deleted_at IS NULL AND expires_at > now() AND items <> '{}'::jsonb RETURNING items", [Number(req.params.id), req.accountId]);
    if (!r.rowCount) throw conflict('mail_not_claimable');
    await grantRewards(c, d.cat, req.accountId, r.rows[0].items, 'mail', `mail:${req.params.id}`);
    return { rewards: r.rows[0].items, wallet: await balances(c, req.accountId) };
  }));
  app.post<{ Params: { id: string } }>('/mail/:id/delete', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query("UPDATE mail SET deleted_at=now() WHERE id=$1 AND account_id=$2 AND (claimed_at IS NOT NULL OR items = '{}'::jsonb)", [Number(req.params.id), req.accountId]);
    if (!r.rowCount) throw conflict('claim_before_delete');
    return { ok: true };
  });

  // ---------------- Giftcode: one per account, global use cap enforced by a conditional update
  app.post<{ Body: { code: string } }>('/giftcode', { preHandler: app.auth, schema: { body: { type: 'object', required: ['code'], properties: { code: { type: 'string', minLength: 3, maxLength: 32 } } } } },
    async (req) => {
      await app.limit(`giftcode:${req.accountId}`, 10, 600);   // brute-force guard
      const code = req.body.code.trim().toUpperCase();
      if (!/^[A-Z0-9_-]+$/.test(code)) throw bad('giftcode_invalid');
      return tx(d.pool, async (c) => {
        const g = await c.query('UPDATE giftcodes SET used=used+1 WHERE code=$1 AND NOT disabled AND used < max_uses AND now() BETWEEN starts_at AND expires_at RETURNING items', [code]);
        if (!g.rowCount) throw conflict('giftcode_invalid');
        if (!(await c.query('INSERT INTO giftcode_redemptions (code, account_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [code, req.accountId])).rowCount) throw conflict('giftcode_used');
        await grantRewards(c, d.cat, req.accountId, g.rows[0].items, 'giftcode', `giftcode:${code}`);
        return { rewards: g.rows[0].items, wallet: await balances(c, req.accountId) };
      });
    });

  // ---------------- Túi đồ + thông báo
  app.get('/inventory', { preHandler: app.auth }, async (req) => {
    const w = await balances(d.pool, req.accountId);
    const eq = (await d.pool.query('SELECT count(*)::int AS n FROM equipment WHERE account_id=$1 AND deleted_at IS NULL', [req.accountId])).rows[0].n;
    const kind = (k: string) => (k === 'BEAN' || k === 'STAR' ? 'currency' : k.startsWith('ticket_') ? 'ticket' : k.startsWith('furn:') ? 'furniture' : k.startsWith('outfit:') ? 'outfit' : 'material');
    return { items: Object.entries(w).filter(([, v]) => v > 0).map(([k, v]) => ({ id: k, count: v, kind: kind(k) })), equipment: eq };
  });
  app.get('/notices', { preHandler: app.auth }, async () => {
    const cached = await d.redis.get('notices:active'); if (cached) return JSON.parse(cached);
    const r = await d.pool.query('SELECT id, title, body, starts_at, ends_at FROM notices WHERE now() BETWEEN starts_at AND ends_at ORDER BY starts_at DESC LIMIT 20');
    const out = { notices: r.rows }; await d.redis.set('notices:active', JSON.stringify(out), 'EX', 60); return out;
  });
  void idempotent;
}
