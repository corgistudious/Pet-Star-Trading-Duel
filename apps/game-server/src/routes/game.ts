import type { FastifyInstance } from 'fastify';
import { idleReward, unlockedSlots } from '@dctc/game-rules';
import { idempotent, type Deps } from '../app.js';
import { balances, change, grant, tx } from '../db.js';
import { bad, conflict } from '../errors.js';
import { checkName, nameKey } from '../security.js';
import { character, levelFromExp } from './common.js';

export async function gameRoutes(app: FastifyInstance, d: Deps) {
  const B = d.cat.balance;
  // public config: published odds and limits (the client renders these; it never decides outcomes)
  app.get('/config', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=60');
    return { minClientVersion: (await d.redis.get('client:min_version')) ?? '1.0.0', version: B.version, effectiveFrom: B.effectiveFrom, qualities: B.qualities, aptitudes: B.aptitudes, aptitudeOdds: B.aptitudeOdds,
      talentCountOdds: B.talents.countOdds, eggs: B.eggs, eggPity: B.eggPity, teamSlots: B.teamSlots, elements: B.elementNames, strongAgainst: B.strongAgainst,
      specialties: B.specialties, refine: B.equipment.refine, idle: B.idle };
  });

  app.post<{ Body: { name: string; gender: 'nam' | 'nu' } }>('/character', { preHandler: app.auth, schema: { body: { type: 'object', required: ['name', 'gender'], properties: { name: { type: 'string', maxLength: 40 }, gender: { enum: ['nam', 'nu'] } } } } }, async (req) => {
    const err = checkName(req.body.name); if (err) throw bad(err);
    return tx(d.pool, async (c) => {
      const r = await c.query('INSERT INTO characters (account_id, name, name_key, gender) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING uid', [req.accountId, req.body.name.normalize('NFC').trim().replace(/\s+/g, ' '), nameKey(req.body.name), req.body.gender]);
      if (!r.rowCount) {
        const exists = await c.query('SELECT 1 FROM characters WHERE account_id=$1', [req.accountId]);
        throw conflict(exists.rowCount ? 'character_exists' : 'name_taken');
      }
      // starter kit: 3 starter egg tickets (tutorial: open eggs → first 3-Pet team) + some currency
      await grant(c, req.accountId, { ticket_trung_thuong: 3, BEAN: 30000, STAR: 300, enhance_stone: 10, pet_shard: 20 }, 'starter', 'starter');
      return { uid: Number(r.rows[0].uid) };
    });
  });

  app.get('/me', { preHandler: app.auth }, async (req) => {
    const ch = await character(d.pool, req.accountId);
    const idle = idleReward(d.cat, new Date(ch.idle_claimed_at).getTime(), Date.now(), ch.highest_stage);
    return { character: { ...ch, uid: Number(ch.uid), exp: Number(ch.exp), charm: Number(ch.charm_owned) + Number(ch.charm_social) + Number(ch.charm_home ?? 0), charm_owned: Number(ch.charm_owned), charm_social: Number(ch.charm_social), best_team_power: Number(ch.best_team_power) },
      wallet: await balances(d.pool, req.accountId), teamSlots: unlockedSlots(d.cat, ch.level), idlePending: idle, serverTime: Date.now(), configVersion: B.version };
  });

  // AFK income: computed from server timestamps when claimed (no per-second jobs, device clock never used)
  app.post('/idle/claim', { preHandler: app.auth }, async (req) => idempotent(d, req, 'idle.claim', () => tx(d.pool, async (c) => {
    const ch = (await c.query('SELECT highest_stage, idle_claimed_at, exp FROM characters WHERE account_id=$1 FOR UPDATE', [req.accountId])).rows[0];
    if (!ch) throw bad('character_required');
    const now = Date.now();
    const r = idleReward(d.cat, new Date(ch.idle_claimed_at).getTime(), now, ch.highest_stage);
    if (r.minutes < 1) throw conflict('nothing_to_claim');
    await change(c, req.accountId, 'BEAN', r.beans, 'idle', `idle:${now}`);
    const exp = Number(ch.exp) + r.exp;
    await c.query('UPDATE characters SET idle_claimed_at=to_timestamp($2/1000.0), exp=$3, level=GREATEST(level,$4) WHERE account_id=$1', [req.accountId, now, exp, levelFromExp(exp)]);
    return { ...r, wallet: await balances(c, req.accountId) };
  })));

  app.post<{ Body: { step: number } }>('/tutorial', { preHandler: app.auth, schema: { body: { type: 'object', required: ['step'], properties: { step: { type: 'integer', minimum: 0, maximum: 100 } } } } }, async (req) => {
    await d.pool.query('UPDATE characters SET tutorial_step=GREATEST(tutorial_step,$2) WHERE account_id=$1', [req.accountId, req.body.step]);
    return { ok: true };
  });
}
