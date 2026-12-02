import type { Catalog } from '@dctc/game-rules';
import type { TeamMember } from '@dctc/battle-engine';
import type pg from 'pg';
import type { Tx } from './db.js';
import { conflict } from './errors.js';
import { gearStats } from './gear.js';
import { toInstance, type PetRow } from './routes/common.js';

/** Học Viện bonus per specialty (percent). */
export async function academyBonus(c: pg.Pool | Tx, cat: Catalog, accountId: number): Promise<Record<string, number>> {
  const r = await c.query('SELECT branch, level FROM academy WHERE account_id=$1', [accountId]);
  return Object.fromEntries(r.rows.map((x) => [x.branch, x.level * cat.balance.academy.pctPerLevel]));
}

/** Loads a saved team (6 slots, 0 = empty) as battle members with gear, intimacy and academy bonuses. Two queries + one per bonus table. */
export async function loadTeam(c: pg.Pool | Tx, cat: Catalog, accountId: number, mode: string): Promise<{ members: TeamMember[]; petIds: number[] }> {
  const t = await c.query('SELECT slots FROM teams WHERE account_id=$1 AND mode=$2', [accountId, mode]);
  const slots: number[] = (t.rows[0]?.slots ?? []).map(Number);
  const ids = slots.filter((x) => x);
  if (!ids.length) throw conflict('team_empty');
  const pets = (await c.query('SELECT * FROM pets WHERE id = ANY($1) AND account_id=$2 AND deleted_at IS NULL', [ids, accountId])).rows as PetRow[];
  if (pets.length !== ids.length) throw conflict('team_invalid');   // a Pet was decomposed: the player must fix the team
  const gear = await gearStats(c, accountId, ids);
  const acad = await academyBonus(c, cat, accountId);
  const members = slots.map((id, i) => ({ id, slot: i + 1 })).filter((x) => x.id).map((x) => {
    const p = pets.find((y) => Number(y.id) === x.id)!;
    return { slot: x.slot, id: String(x.id), pet: { ...toInstance(p), equipmentStats: gear.get(x.id), academyPct: acad[cat.forms.get(p.form_id)!.specialty] ?? 0 } };
  });
  return { members, petIds: ids };
}
