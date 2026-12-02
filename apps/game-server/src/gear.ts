import { adventureGearQuality, equipmentStats, rollEquipment, Rng, type Catalog, type EquipItem, type Stats } from '@dctc/game-rules';
import type pg from 'pg';
import { grant, type Tx } from './db.js';
import { conflict } from './errors.js';
import { randomSeed } from './security.js';

export interface EquipRow { id: string; account_id: string; slot: string; quality: string; main: EquipItem['main']; subs: EquipItem['subs']; pet_id: string | null; refine_fails: number; locked: boolean; source: string; created_at: Date }
export const toItem = (r: EquipRow): EquipItem => ({ slot: r.slot, quality: r.quality, main: r.main, subs: r.subs });

/** Creates one item (server RNG). Drops never produce Vàng / Ngũ Sắc: those only come from refining. */
export async function giveEquipment(c: Tx, cat: Catalog, accountId: number, quality: string, source: string, rng: Rng, slot?: string) {
  if (quality === 'vang' || quality === 'ngu_sac') throw new Error('refine_only_quality');
  const n = (await c.query('SELECT count(*)::int AS n FROM equipment WHERE account_id=$1 AND deleted_at IS NULL', [accountId])).rows[0].n;
  if (n >= cat.balance.equipment.maxPerAccount) throw conflict('equipment_bag_full', { max: cat.balance.equipment.maxPerAccount });
  const s = slot ?? cat.balance.equipment.slots[rng.int(cat.balance.equipment.slots.length)];
  const it = rollEquipment(cat, s, quality, rng);
  const r = await c.query('INSERT INTO equipment (account_id, slot, quality, main, subs, source) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [accountId, it.slot, it.quality, JSON.stringify(it.main), JSON.stringify(it.subs), source]);
  return r.rows[0] as EquipRow;
}

/** Grants a reward bundle: wallet assets go to the ledger, gear boxes become real items. Returns the created items. */
export async function grantRewards(c: Tx, cat: Catalog, accountId: number, items: Record<string, number>, reason: string, ref: string, ctx: { stage?: number } = {}) {
  const wallet: Record<string, number> = {}; const made: EquipRow[] = [];
  const rng = new Rng(randomSeed());
  for (const [k, v] of Object.entries(items)) {
    if (k === 'exp') continue;
    if (k === 'equip_cam') { for (let i = 0; i < v; i++) made.push(await giveEquipment(c, cat, accountId, 'cam', reason, rng)); continue; }
    if (k === 'equip_box_adv') { for (let i = 0; i < v; i++) made.push(await giveEquipment(c, cat, accountId, adventureGearQuality(ctx.stage ?? 1), reason, rng)); continue; }
    if (k === 'equip_do_chance') { for (let i = 0; i < v; i++) if (rng.ppm(cat.balance.equipment.doChancePpm)) made.push(await giveEquipment(c, cat, accountId, 'do', reason, rng)); continue; }
    if (k === 'chest_tower') { for (let i = 0; i < v; i++) { made.push(await giveEquipment(c, cat, accountId, 'do', reason, rng)); wallet.refine_stone = (wallet.refine_stone ?? 0) + 5; } continue; }
    wallet[k] = (wallet[k] ?? 0) + v;
  }
  await grant(c, accountId, wallet, reason, ref);
  return made;
}

/** Equipped-gear stats for many Pets in one query. */
export async function gearStats(c: pg.Pool | Tx, accountId: number, petIds: number[]): Promise<Map<number, Partial<Stats>>> {
  const out = new Map<number, Partial<Stats>>();
  if (!petIds.length) return out;
  const r = await c.query('SELECT * FROM equipment WHERE account_id=$1 AND pet_id = ANY($2) AND deleted_at IS NULL', [accountId, petIds]);
  const by = new Map<number, EquipItem[]>();
  for (const row of r.rows as EquipRow[]) { const k = Number(row.pet_id); by.set(k, [...(by.get(k) ?? []), toItem(row)]); }
  for (const [k, v] of by) out.set(k, equipmentStats(v));
  return out;
}
