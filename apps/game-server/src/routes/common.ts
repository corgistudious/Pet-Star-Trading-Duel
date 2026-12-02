import type { Catalog, PetInstance } from '@dctc/game-rules';
import { petCharm, petStats, power } from '@dctc/game-rules';
import type pg from 'pg';
import type { Redis } from 'ioredis';
import { forbidden } from '../errors.js';
import type { Tx } from '../db.js';

export interface PetRow { id: string; account_id: string; form_id: string; quality: string; aptitude: number; talents: { stat: string; value: number }[]; level: number; exp: string; stars: number; enhance: number; awakened: boolean; skill_level: number; intimacy: number; locked: boolean; created_at: Date }
export const toInstance = (p: PetRow): PetInstance => ({ formId: p.form_id, quality: p.quality, aptitude: p.aptitude, talents: p.talents, level: p.level, stars: p.stars, enhance: p.enhance, awakened: p.awakened, skillLevel: p.skill_level, intimacy: p.intimacy });

export async function character(c: pg.Pool | Tx, accountId: number) {
  const r = await c.query('SELECT * FROM characters WHERE account_id=$1', [accountId]);
  if (!r.rowCount) throw forbidden('character_required');
  return r.rows[0] as { uid: string; name: string; gender: string; level: number; exp: string; highest_stage: number; highest_floor: number; charm_owned: string; charm_social: string; idle_claimed_at: Date; best_team_power: string; tutorial_step: number; followers: number; following: number; home_level: number; charm_home: string; outfit: string; title: string | null; titles: string[]; best_pet_power: string };
}

/** Recomputes owned charm from the Pets (only when Pets change) and refreshes the leaderboard entry. */
export async function refreshCharm(c: Tx, cat: Catalog, redis: Redis, accountId: number) {
  const r = await c.query('SELECT * FROM pets WHERE account_id=$1 AND deleted_at IS NULL', [accountId]);
  const owned = (r.rows as PetRow[]).reduce((s, p) => s + petCharm(cat, toInstance(p)), 0);
  const best = (r.rows as PetRow[]).reduce((m, p) => Math.max(m, power(petStats(cat, toInstance(p)))), 0);
  const ch = await c.query('UPDATE characters SET charm_owned=$2, best_pet_power=GREATEST(best_pet_power,$3) WHERE account_id=$1 RETURNING uid, best_pet_power, charm_owned + charm_social + charm_home AS total', [accountId, owned, best]);
  const codex = await c.query('SELECT count(*)::int AS n FROM codex WHERE account_id=$1', [accountId]);
  if (ch.rowCount) { await redis.zadd('lb:charm', Number(ch.rows[0].total), String(ch.rows[0].uid)); await redis.zadd('lb:collection', codex.rows[0].n, String(ch.rows[0].uid)); await redis.zadd('lb:pet_power', Number(ch.rows[0].best_pet_power), String(ch.rows[0].uid)); }
  return owned;
}

export const levelFromExp = (exp: number) => { let level = 1, need = 200; let e = exp; while (e >= need && level < 999) { e -= need; level++; need = 200 + level * 120; } return level; };
