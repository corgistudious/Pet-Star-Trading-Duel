import type { FastifyInstance } from 'fastify';
import { enhanceCost, expToNext, levelCap, maxEnhance, maxStars, petStats, power, rollEgg, Rng, starCost, unlockedSlots } from '@dctc/game-rules';
import { idempotent, type Deps } from '../app.js';
import { balances, change, tx, type Tx } from '../db.js';
import { bad, conflict, notFound } from '../errors.js';
import { randomSeed } from '../security.js';
import { character, refreshCharm, toInstance, type PetRow } from './common.js';
import { randomUUID } from 'node:crypto';
import { gearStats, type EquipRow } from '../gear.js';
import type { Stats } from '@dctc/game-rules';

export async function petRoutes(app: FastifyInstance, d: Deps) {
  const cat = d.cat;
  const view = (p: PetRow, gear?: Partial<Stats>) => {
    const inst = { ...toInstance(p), equipmentStats: gear }; const s = petStats(cat, inst); const f = cat.forms.get(p.form_id)!;
    return { id: Number(p.id), formId: p.form_id, name: f.name, element: f.element, specialty: f.specialty, stage: f.stage, quality: p.quality, aptitude: p.aptitude,
      grade: cat.balance.aptitudes.find((a) => p.aptitude >= a.min && p.aptitude <= a.max)!.id, talents: p.talents, level: p.level, exp: Number(p.exp), stars: p.stars,
      enhance: p.enhance, awakened: p.awakened, skillLevel: p.skill_level, intimacy: p.intimacy, locked: p.locked, stats: s, power: power(s),
      limits: { maxStars: maxStars(cat, p.quality), maxEnhance: maxEnhance(cat, p.quality), levelCap: levelCap(cat, p.stars) }, evolvesTo: f.evolvesTo, skill: f.active, passive: f.passive, lore: f.lore, createdAt: p.created_at };
  };
  const owned = async (c: Tx, accountId: number, petId: number, lock = true) => {
    const r = await c.query(`SELECT * FROM pets WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL ${lock ? 'FOR UPDATE' : ''}`, [petId, accountId]);
    if (!r.rowCount) throw notFound('pet_not_found');
    return r.rows[0] as PetRow;
  };

  // ---------------- Tiệm Kì Thú: open 1..10 eggs. Server rolls; client only animates the returned results.
  app.post<{ Body: { eggId: string; count: number } }>('/eggs/open', { preHandler: app.auth, schema: { body: { type: 'object', required: ['eggId', 'count'], properties: { eggId: { type: 'string', maxLength: 40 }, count: { type: 'integer', minimum: 1, maximum: 10 } } } } },
    async (req) => idempotent(d, req, 'eggs.open', () => tx(d.pool, async (c) => {
      await app.limit(`egg:${req.accountId}`, d.limits!.eggsPerMinute!, 60);
      const egg = cat.balance.eggs.find((e) => e.id === req.body.eggId) ?? (() => { throw bad('unknown_egg'); })();
      if (req.body.count > egg.maxPerOpen) throw bad('too_many_eggs');
      await character(c, req.accountId);
      const openId = randomUUID(); const seed = randomSeed(); const rng = new Rng(seed);
      // tickets first (starter / reward eggs), then currency
      const tickets = (await c.query('SELECT balance FROM wallets WHERE account_id=$1 AND asset=$2 FOR UPDATE', [req.accountId, `ticket_${egg.id}`])).rows[0]?.balance ?? 0;
      const useTickets = Math.min(Number(tickets), req.body.count);
      if (useTickets) await change(c, req.accountId, `ticket_${egg.id}`, -useTickets, 'egg_open', `egg:${openId}:ticket`);
      const paid = req.body.count - useTickets;
      if (paid) await change(c, req.accountId, egg.currency, -egg.price * paid, 'egg_open', `egg:${openId}`);
      const pity = cat.balance.eggPity[egg.id];
      let since = pity ? Number((await c.query('INSERT INTO egg_pity (account_id, egg_id) VALUES ($1,$2) ON CONFLICT (account_id, egg_id) DO UPDATE SET since_high = egg_pity.since_high RETURNING since_high', [req.accountId, egg.id])).rows[0].since_high) : 0;
      const results = [];
      for (let i = 0; i < req.body.count; i++) {
        const force = pity && since + 1 >= pity.every ? pity.minQuality : undefined;
        const roll = rollEgg(cat, egg.id, rng, force);
        if (pity) since = cat.quality.get(roll.quality)!.order >= cat.quality.get(pity.minQuality)!.order ? 0 : since + 1;
        const p = (await c.query('INSERT INTO pets (account_id, form_id, quality, aptitude, talents, source) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [req.accountId, roll.formId, roll.quality, roll.aptitude, JSON.stringify(roll.talents), `egg:${openId}`])).rows[0] as PetRow;
        const isNew = (await c.query('INSERT INTO codex (account_id, form_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.accountId, roll.formId])).rowCount === 1;
        results.push({ ...view(p), pity: !!force, isNew });
      }
      if (pity) await c.query('UPDATE egg_pity SET since_high=$3 WHERE account_id=$1 AND egg_id=$2', [req.accountId, egg.id, since]);
      await c.query('INSERT INTO egg_opens (id, account_id, egg_id, count, config_version, seed, results) VALUES ($1,$2,$3,$4,$5,$6,$7)', [openId, req.accountId, egg.id, req.body.count, cat.balance.version, seed, JSON.stringify(results.map((r) => ({ petId: r.id, formId: r.formId, quality: r.quality, aptitude: r.aptitude, talents: r.talents })))]);
      await refreshCharm(c, cat, d.redis, req.accountId);
      return { openId, results, wallet: await balances(c, req.accountId), pitySince: pity ? since : null };
    })));
  // pity progress for the shop banner ("Tích lũy mở trứng")
  app.get('/eggs/pity', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT egg_id, since_high FROM egg_pity WHERE account_id=$1', [req.accountId]);
    return Object.fromEntries(Object.entries(cat.balance.eggPity).map(([egg, p]) => [egg, { since: Number(r.rows.find((x) => x.egg_id === egg)?.since_high ?? 0), every: p.every, minQuality: p.minQuality }]));
  });
  app.get('/eggs/history', { preHandler: app.auth }, async (req) => ({ opens: (await d.pool.query('SELECT id, egg_id, count, config_version, results, created_at FROM egg_opens WHERE account_id=$1 ORDER BY created_at DESC LIMIT 50', [req.accountId])).rows }));

  // ---------------- Pets
  app.get<{ Querystring: { sort?: string; element?: string; quality?: string; specialty?: string } }>('/pets', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT * FROM pets WHERE account_id=$1 AND deleted_at IS NULL', [req.accountId]);
    const gear = await gearStats(d.pool, req.accountId, (r.rows as PetRow[]).map((p) => Number(p.id)));
    let list = (r.rows as PetRow[]).map((p) => view(p, gear.get(Number(p.id))));
    const q = req.query;
    if (q.element) list = list.filter((p) => p.element === q.element);
    if (q.quality) list = list.filter((p) => p.quality === q.quality);
    if (q.specialty) list = list.filter((p) => p.specialty === q.specialty);
    const qo = (id: string) => cat.quality.get(id)!.order;
    const sorts: Record<string, (a: typeof list[number], b: typeof list[number]) => number> = {
      power: (a, b) => b.power - a.power, quality: (a, b) => qo(b.quality) - qo(a.quality) || b.power - a.power, aptitude: (a, b) => b.aptitude - a.aptitude,
      level: (a, b) => b.level - a.level, stars: (a, b) => b.stars - a.stars, newest: (a, b) => b.id - a.id, talents: (a, b) => b.talents.length - a.talents.length,
    };
    list.sort(sorts[q.sort ?? 'power'] ?? sorts.power);
    return { pets: list, count: list.length };
  });
  app.get<{ Params: { id: string } }>('/pets/:id', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT * FROM pets WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL', [Number(req.params.id), req.accountId]);
    if (!r.rowCount) throw notFound('pet_not_found');
    const id = Number(req.params.id);
    const eq = (await d.pool.query('SELECT * FROM equipment WHERE pet_id=$1 AND account_id=$2 AND deleted_at IS NULL', [id, req.accountId])).rows as EquipRow[];
    return { ...view(r.rows[0], (await gearStats(d.pool, req.accountId, [id])).get(id)), equipment: eq.map((e) => ({ id: Number(e.id), slot: e.slot, quality: e.quality, main: e.main, subs: e.subs })) };
  });
  app.post<{ Params: { id: string }; Body: { locked: boolean } }>('/pets/:id/lock', { preHandler: app.auth, schema: { body: { type: 'object', required: ['locked'], properties: { locked: { type: 'boolean' } } } } }, async (req) => {
    const r = await d.pool.query('UPDATE pets SET locked=$3 WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL RETURNING id', [Number(req.params.id), req.accountId, req.body.locked]);
    if (!r.rowCount) throw notFound('pet_not_found');
    return { locked: req.body.locked };
  });

  const upgrade = (route: string, apply: (c: Tx, req: { accountId: number; body: Record<string, number> }, p: PetRow, ref: string) => Promise<void>) =>
    app.post<{ Params: { id: string }; Body: Record<string, number> }>(`/pets/:id/${route}`, { preHandler: app.auth }, async (req) => idempotent(d, req, `pets.${route}`, () => tx(d.pool, async (c) => {
      const p = await owned(c, req.accountId, Number(req.params.id));
      await apply(c, { accountId: req.accountId, body: req.body ?? {} }, p, `${route}:${p.id}:${randomUUID()}`);
      const updated = await owned(c, req.accountId, Number(p.id), false);
      await refreshCharm(c, cat, d.redis, req.accountId);
      return { pet: view(updated), wallet: await balances(c, req.accountId) };
    })));

  upgrade('level-up', async (c, req, p, ref) => {
    const levels = Math.max(1, Math.min(10, Math.floor(req.body.levels ?? 1)));
    const cap = levelCap(cat, p.stars);
    if (p.level >= cap) throw conflict('level_cap_reached');
    const n = Math.min(levels, cap - p.level);
    let cost = 0; for (let l = p.level; l < p.level + n; l++) cost += expToNext(l);
    await change(c, req.accountId, 'BEAN', -cost, 'pet_level', ref);
    await c.query('UPDATE pets SET level=level+$2 WHERE id=$1', [p.id, n]);
  });
  upgrade('star-up', async (c, req, p, ref) => {
    if (p.stars >= maxStars(cat, p.quality)) throw conflict('star_cap_reached');
    const cost = starCost(p.stars);
    await change(c, req.accountId, 'pet_shard', -cost.shards, 'pet_star', ref + ':s');
    await change(c, req.accountId, 'BEAN', -cost.beans, 'pet_star', ref + ':b');
    await c.query('UPDATE pets SET stars=stars+1 WHERE id=$1', [p.id]);
  });
  upgrade('enhance', async (c, req, p, ref) => {
    if (p.enhance >= maxEnhance(cat, p.quality)) throw conflict('enhance_cap_reached');
    const cost = enhanceCost(p.enhance);
    await change(c, req.accountId, 'enhance_stone', -cost.stones, 'pet_enhance', ref + ':s');
    await change(c, req.accountId, 'BEAN', -cost.beans, 'pet_enhance', ref + ':b');
    await c.query('UPDATE pets SET enhance=enhance+1 WHERE id=$1', [p.id]);
  });
  // Thức Tỉnh: only at the quality's max stars; +awakenPct to the core stats (balance.growth.awakenPct)
  upgrade('awaken', async (c, req, p, ref) => {
    if (p.awakened) throw conflict('already_awakened');
    if (p.stars < maxStars(cat, p.quality)) throw conflict('awaken_needs_max_stars', { stars: maxStars(cat, p.quality) });
    await change(c, req.accountId, 'pet_shard', -200, 'pet_awaken', ref + ':s');
    await change(c, req.accountId, 'BEAN', -200000, 'pet_awaken', ref + ':b');
    await c.query('UPDATE pets SET awakened=true WHERE id=$1', [p.id]);
  });
  upgrade('evolve', async (c, req, p, ref) => {
    const f = cat.forms.get(p.form_id)!;
    if (!f.evolvesTo) throw conflict('no_evolution');
    const need = 20 + 20 * f.stage;
    if (p.level < need) throw conflict('evolve_level_required', { level: need });
    await change(c, req.accountId, 'pet_shard', -(40 * f.stage), 'pet_evolve', ref + ':s');
    await change(c, req.accountId, 'BEAN', -(30000 * f.stage), 'pet_evolve', ref + ':b');
    await c.query('UPDATE pets SET form_id=$2 WHERE id=$1', [p.id, f.evolvesTo]);   // aptitude and talents never change
    await c.query('INSERT INTO codex (account_id, form_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.accountId, f.evolvesTo]);
  });

  // decompose into shards: never locked Pets or Pets in a team; rare Pets need explicit confirmation
  app.post<{ Body: { petIds: number[]; confirmRare?: boolean } }>('/pets/decompose', { preHandler: app.auth, schema: { body: { type: 'object', required: ['petIds'], properties: { petIds: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'integer' } }, confirmRare: { type: 'boolean' } } } } },
    async (req) => idempotent(d, req, 'pets.decompose', () => tx(d.pool, async (c) => {
      const ids = [...new Set(req.body.petIds)];
      const rows = (await c.query('SELECT * FROM pets WHERE id = ANY($1) AND account_id=$2 AND deleted_at IS NULL FOR UPDATE', [ids, req.accountId])).rows as PetRow[];
      if (rows.length !== ids.length) throw notFound('pet_not_found');
      if (rows.some((p) => p.locked)) throw conflict('pet_locked');
      const inTeam = await c.query('SELECT 1 FROM teams WHERE account_id=$1 AND slots && $2::bigint[]', [req.accountId, ids]);
      if (inTeam.rowCount) throw conflict('pet_in_team');
      const onExp = await c.query('SELECT 1 FROM expeditions WHERE account_id=$1 AND claimed_at IS NULL AND pet_ids && $2::bigint[]', [req.accountId, ids]);
      if (onExp.rowCount) throw conflict('pet_on_expedition');
      if (!req.body.confirmRare && rows.some((p) => cat.quality.get(p.quality)!.order >= 4)) throw conflict('confirm_rare_required');
      const shards = rows.reduce((s, p) => s + 5 * (cat.quality.get(p.quality)!.order + 1) + 2 * (p.stars - 1), 0);
      await c.query('UPDATE pets SET deleted_at=now() WHERE id = ANY($1)', [ids]);
      await c.query('UPDATE equipment SET pet_id=NULL WHERE pet_id = ANY($1)', [ids]);   // gear returns to the bag
      await change(c, req.accountId, 'pet_shard', shards, 'pet_decompose', `decompose:${randomUUID()}`);
      await refreshCharm(c, cat, d.redis, req.accountId);
      return { shards, wallet: await balances(c, req.accountId) };
    })));

  // ---------------- Teams: up to 6 slots, unlocked by character level (server config); each Pet once.
  app.get<{ Params: { mode: string } }>('/teams/:mode', { preHandler: app.auth }, async (req) => {
    const ch = await character(d.pool, req.accountId);
    const r = await d.pool.query('SELECT slots FROM teams WHERE account_id=$1 AND mode=$2', [req.accountId, req.params.mode]);
    return { mode: req.params.mode, slots: (r.rows[0]?.slots ?? [0, 0, 0, 0, 0, 0]).map(Number), unlocked: unlockedSlots(cat, ch.level), unlockLevels: cat.balance.teamSlots };
  });
  app.put<{ Params: { mode: string }; Body: { slots: number[] } }>('/teams/:mode', { preHandler: app.auth, schema: { params: { type: 'object', properties: { mode: { enum: ['adventure', 'tower', 'arena_attack', 'arena_defense', 'boss'] } } }, body: { type: 'object', required: ['slots'], properties: { slots: { type: 'array', minItems: 6, maxItems: 6, items: { type: 'integer', minimum: 0 } } } } } }, async (req) => {
    const ch = await character(d.pool, req.accountId);
    const open = unlockedSlots(cat, ch.level);
    const slots = req.body.slots;
    if (slots.some((id, i) => id !== 0 && i >= open)) throw conflict('slot_locked');
    const ids = slots.filter((x) => x !== 0);
    if (!ids.length) throw bad('team_empty');
    if (new Set(ids).size !== ids.length) throw bad('duplicate_pet');
    const r = await d.pool.query('SELECT count(*)::int AS n FROM pets WHERE id = ANY($1) AND account_id=$2 AND deleted_at IS NULL', [ids, req.accountId]);
    if (r.rows[0].n !== ids.length) throw conflict('pet_not_owned');
    await d.pool.query('INSERT INTO teams (account_id, mode, slots) VALUES ($1,$2,$3) ON CONFLICT (account_id, mode) DO UPDATE SET slots=EXCLUDED.slots, updated_at=now()', [req.accountId, req.params.mode, slots]);
    return { mode: req.params.mode, slots, unlocked: open };
  });
}
