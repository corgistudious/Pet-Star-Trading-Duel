import type { FastifyInstance } from 'fastify';
import { refineAttempt, refineChance, refinedItem, Rng } from '@dctc/game-rules';
import { idempotent, type Deps } from '../app.js';
import { balances, change, grant, tx, type Tx } from '../db.js';
import { bad, conflict, notFound } from '../errors.js';
import { giveEquipment, type EquipRow } from '../gear.js';
import { randomSeed } from '../security.js';

type Step = 'do_to_vang' | 'vang_to_ngu_sac';
const stepOf = (q: string): Step | null => (q === 'do' ? 'do_to_vang' : q === 'vang' ? 'vang_to_ngu_sac' : null);

export async function equipmentRoutes(app: FastifyInstance, d: Deps) {
  const cat = d.cat; const E = cat.balance.equipment;
  const view = (r: EquipRow) => ({ id: Number(r.id), slot: r.slot, quality: r.quality, main: r.main, subs: r.subs, petId: r.pet_id == null ? null : Number(r.pet_id), locked: r.locked, refineFails: r.refine_fails, source: r.source,
    refine: stepOf(r.quality) ? { step: stepOf(r.quality), chancePpm: refineChance(cat, stepOf(r.quality)!, r.refine_fails), pityAt: E.refine[stepOf(r.quality)!].pityFails, cost: E.refineCost[stepOf(r.quality)!] } : null });
  const owned = async (c: Tx, accountId: number, id: number) => {
    const r = await c.query('SELECT * FROM equipment WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL FOR UPDATE', [id, accountId]);
    if (!r.rowCount) throw notFound('equipment_not_found');
    return r.rows[0] as EquipRow;
  };
  const idParam = { type: 'object', properties: { id: { type: 'integer', minimum: 1 } } };

  app.get<{ Querystring: { slot?: string; petId?: number; free?: boolean; limit?: number; offset?: number } }>('/equipment', { preHandler: app.auth,
    schema: { querystring: { type: 'object', properties: { slot: { enum: E.slots }, petId: { type: 'integer' }, free: { type: 'boolean' }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 100 }, offset: { type: 'integer', minimum: 0, default: 0 } } } } },
  async (req) => {
    const q = req.query; const args: unknown[] = [req.accountId]; let w = 'account_id=$1 AND deleted_at IS NULL';
    if (q.slot) { args.push(q.slot); w += ` AND slot=$${args.length}`; }
    if (q.petId) { args.push(q.petId); w += ` AND pet_id=$${args.length}`; }
    if (q.free) w += ' AND pet_id IS NULL';
    const order = "array_position(ARRAY['ngu_sac','vang','do','cam','tim','lam','luc','trang'], quality), id DESC";
    const r = await d.pool.query(`SELECT * FROM equipment WHERE ${w} ORDER BY ${order} LIMIT ${q.limit} OFFSET ${q.offset}`, args);
    const total = (await d.pool.query(`SELECT count(*)::int AS n FROM equipment WHERE ${w}`, args)).rows[0].n;
    return { items: (r.rows as EquipRow[]).map(view), total, max: E.maxPerAccount };
  });

  app.post<{ Params: { id: number }; Body: { petId: number } }>('/equipment/:id/equip', { preHandler: app.auth, schema: { params: idParam, body: { type: 'object', required: ['petId'], properties: { petId: { type: 'integer', minimum: 1 } } } } },
    async (req) => tx(d.pool, async (c) => {
      const it = await owned(c, req.accountId, req.params.id);
      const p = await c.query('SELECT id FROM pets WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL FOR UPDATE', [req.body.petId, req.accountId]);
      if (!p.rowCount) throw notFound('pet_not_found');
      await c.query('UPDATE equipment SET pet_id=NULL WHERE pet_id=$1 AND slot=$2 AND deleted_at IS NULL AND id<>$3', [req.body.petId, it.slot, it.id]);   // swap the old item back to the bag
      const r = await c.query('UPDATE equipment SET pet_id=$2 WHERE id=$1 RETURNING *', [it.id, req.body.petId]);
      return { item: view(r.rows[0]) };
    }));
  app.post<{ Params: { id: number } }>('/equipment/:id/unequip', { preHandler: app.auth, schema: { params: idParam } }, async (req) => tx(d.pool, async (c) => {
    const it = await owned(c, req.accountId, req.params.id);
    const r = await c.query('UPDATE equipment SET pet_id=NULL WHERE id=$1 RETURNING *', [it.id]);
    return { item: view(r.rows[0]) };
  }));
  app.post<{ Params: { id: number }; Body: { locked: boolean } }>('/equipment/:id/lock', { preHandler: app.auth, schema: { params: idParam, body: { type: 'object', required: ['locked'], properties: { locked: { type: 'boolean' } } } } },
    async (req) => tx(d.pool, async (c) => { const it = await owned(c, req.accountId, req.params.id); const r = await c.query('UPDATE equipment SET locked=$2 WHERE id=$1 RETURNING *', [it.id, req.body.locked]); return { item: view(r.rows[0]) }; }));

  // Tinh luyện: Đỏ→Vàng / Vàng→Ngũ Sắc. Failure keeps the item and raises luck; pity guarantees success. The chance shown = the chance used.
  app.post<{ Params: { id: number }; Body: { expectedChancePpm?: number } }>('/equipment/:id/refine', { preHandler: app.auth, schema: { params: idParam, body: { type: 'object', properties: { expectedChancePpm: { type: 'integer' } } } } },
    async (req) => idempotent(d, req, 'equipment.refine', () => tx(d.pool, async (c) => {
      const it = await owned(c, req.accountId, req.params.id);
      const step = stepOf(it.quality); if (!step) throw conflict('not_refinable');
      const chance = refineChance(cat, step, it.refine_fails);
      if (req.body?.expectedChancePpm != null && req.body.expectedChancePpm !== chance) throw conflict('refine_chance_changed', { chancePpm: chance });
      const ref = `refine:${it.id}:${it.refine_fails}:${req.headers['idempotency-key'] ?? randomSeed()}`;
      for (const [asset, n] of Object.entries(E.refineCost[step])) await change(c, req.accountId, asset, -n, 'equipment_refine', `${ref}:${asset}`);
      const rng = new Rng(randomSeed());
      const res = refineAttempt(cat, step, it.refine_fails, rng);
      let row: EquipRow;
      if (res.ok) {
        const n = refinedItem(cat, { slot: it.slot, quality: it.quality, main: it.main, subs: it.subs }, rng);
        row = (await c.query('UPDATE equipment SET quality=$2, main=$3, subs=$4, refine_fails=0 WHERE id=$1 RETURNING *', [it.id, n.quality, JSON.stringify(n.main), JSON.stringify(n.subs)])).rows[0];
      } else row = (await c.query('UPDATE equipment SET refine_fails=refine_fails+1 WHERE id=$1 RETURNING *', [it.id])).rows[0];
      await c.query('INSERT INTO refine_log (account_id, equipment_id, step, chance_ppm, fails_before, success) VALUES ($1,$2,$3,$4,$5,$6)', [req.accountId, it.id, step, chance, it.refine_fails, res.ok]);
      if (res.ok) await c.query("INSERT INTO audit_log (actor, action, target, data) VALUES ($1,'equipment.refine_success',$2,$3)", [`account:${req.accountId}`, `equipment:${it.id}`, JSON.stringify({ step, chance, failsBefore: it.refine_fails })]);
      return { success: res.ok, chancePpm: chance, item: view(row), wallet: await balances(c, req.accountId) };
    })));

  // craft from shards (Tháp Kì Ảo drops) → random slot
  app.post<{ Body: { shard: string } }>('/equipment/craft', { preHandler: app.auth, schema: { body: { type: 'object', required: ['shard'], properties: { shard: { enum: Object.keys(E.craft) } } } } },
    async (req) => idempotent(d, req, 'equipment.craft', () => tx(d.pool, async (c) => {
      const cfg = E.craft[req.body.shard];
      await change(c, req.accountId, req.body.shard, -cfg.need, 'equipment_craft', `craft:${req.headers['idempotency-key'] ?? randomSeed()}`);
      const row = await giveEquipment(c, cat, req.accountId, cfg.quality, 'craft', new Rng(randomSeed()));
      return { item: view(row), wallet: await balances(c, req.accountId) };
    })));

  app.post<{ Body: { ids: number[] } }>('/equipment/decompose', { preHandler: app.auth, schema: { body: { type: 'object', required: ['ids'], properties: { ids: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'integer' } } } } } },
    async (req) => idempotent(d, req, 'equipment.decompose', () => tx(d.pool, async (c) => {
      const ids = [...new Set(req.body.ids)];
      const rows = (await c.query('SELECT * FROM equipment WHERE id = ANY($1) AND account_id=$2 AND deleted_at IS NULL FOR UPDATE', [ids, req.accountId])).rows as EquipRow[];
      if (rows.length !== ids.length) throw notFound('equipment_not_found');
      if (rows.some((r) => r.locked)) throw conflict('equipment_locked');
      if (rows.some((r) => r.pet_id != null)) throw conflict('equipment_equipped');
      const out: Record<string, number> = {};
      for (const r of rows) { const k = E.decomposeTo[r.quality]; out[k] = (out[k] ?? 0) + E.decompose[r.quality]; }
      await c.query('UPDATE equipment SET deleted_at=now() WHERE id = ANY($1)', [ids]);
      await grant(c, req.accountId, out, 'equipment_decompose', `edec:${ids.sort().join(',')}`);
      return { gained: out, wallet: await balances(c, req.accountId) };
    })));
  void bad;
}
