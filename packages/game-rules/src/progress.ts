import type { Catalog } from './config.js';
import type { PetInstance } from './pets.js';
import { Rng } from './rng.js';

/** Refine (tinh luyện): Đỏ → Vàng → Ngũ Sắc. Failure never destroys the item; luck accumulates; pity guarantees success. */
export function refineChance(cat: Catalog, step: 'do_to_vang' | 'vang_to_ngu_sac', fails: number): number {
  const r = cat.balance.equipment.refine[step];
  if (fails >= r.pityFails) return 1_000_000;
  return Math.min(1_000_000, r.basePpm + r.luckPpmPerFail * fails);
}
export function refineAttempt(cat: Catalog, step: 'do_to_vang' | 'vang_to_ngu_sac', fails: number, rng: Rng) {
  const chance = refineChance(cat, step, fails);
  const ok = rng.ppm(chance);
  return { ok, chance, failsAfter: ok ? 0 : fails + 1 };
}

/** Adventure stage n (1-based, unbounded): generated from (config version, n) — nothing is stored per stage.
 * Power grows geometrically at first, then linearly per 100 to avoid overflow; values stay within int32 for n < 10^6. */
export function stagePower(cat: Catalog, n: number, base: number, growthPct: number): number {
  const soft = Math.min(n, 300);
  let p = base * Math.pow(1 + growthPct / 100, soft - 1);
  if (n > 300) p *= 1 + (n - 300) * 0.012;
  return Math.min(2_000_000_000, Math.floor(p));
}
export interface EnemySpec { formId: string; pet: PetInstance; slot: number }
export function generateEnemies(cat: Catalog, kind: 'adventure' | 'tower', n: number, version: string): { enemies: EnemySpec[]; boss: boolean; elite: boolean; targetPower: number } {
  const cfg = kind === 'adventure' ? cat.balance.adventure : cat.balance.tower;
  const boss = kind === 'adventure' ? n % cat.balance.adventure.bossEvery === 0 : n % cat.balance.tower.bossEvery === 0;
  const elite = kind === 'adventure' && !boss && n % cat.balance.adventure.eliteEvery === 0;
  const seedStr = `${version}:${kind}:${n}`;
  let h = 2166136261; for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  const rng = new Rng(h >>> 0);
  const pool = [...cat.forms.values()].filter((f) => !f.divine).sort((a, b) => (a.id < b.id ? -1 : 1));
  const count = Math.min(6, 2 + Math.floor(n / 15) + (boss ? 1 : 0));
  const qualities = cat.balance.qualities.map((q) => q.id);
  const qIdx = Math.min(qualities.length - 1, Math.floor(n / (kind === 'tower' ? 40 : 60)));
  const level = Math.max(1, Math.min(200, Math.floor(1 + n * (kind === 'tower' ? 0.8 : cat.balance.adventure.levelPerStage))));
  const stars = Math.min(cat.quality.get(qualities[qIdx])!.maxStars, 1 + Math.floor(n / 80));
  const enemies: EnemySpec[] = [];
  for (let i = 0; i < count; i++) {
    const f = pool[rng.int(pool.length)];
    enemies.push({ formId: f.id, slot: i + 1, pet: { formId: f.id, quality: qualities[qIdx], aptitude: Math.min(130, 70 + Math.floor(n / 10)), talents: [], level, stars, enhance: Math.min(cat.quality.get(qualities[qIdx])!.maxEnhance, Math.floor(n / 25)), awakened: false, skillLevel: 1 } });
  }
  if (boss || elite) enemies[0].pet = { ...enemies[0].pet, level: enemies[0].pet.level + (boss ? 5 : 2), aptitude: Math.min(130, enemies[0].pet.aptitude + (boss ? 15 : 8)) };
  return { enemies, boss, elite, targetPower: stagePower(cat, n, cfg.powerBase, cfg.powerGrowthPct) };
}

/** Idle income from server timestamps (never the device clock). */
export function idleReward(cat: Catalog, lastClaimMs: number, nowMs: number, highestStage: number) {
  const minutes = Math.max(0, Math.min(cat.balance.idle.maxHours * 60, Math.floor((nowMs - lastClaimMs) / 60_000)));
  return { minutes, beans: minutes * (cat.balance.idle.beansPerMinuteBase + cat.balance.idle.beansPerMinutePerStage * highestStage), exp: minutes * cat.balance.idle.expPerMinuteBase };
}

export function towerReward(cat: Catalog, floor: number) {
  const band = cat.balance.tower.rewardBands.find((b) => floor >= b.from && (b.to == null || floor <= b.to))!;
  const out: Record<string, number> = { BEAN: 2000 + floor * 150 };
  switch (band.reward) {
    case 'materials': out.enhance_stone = 2 + Math.floor(floor / 10); break;
    case 'shard_cam': out.equip_shard_cam = 3; out.enhance_stone = 6; break;
    case 'equip_cam': out.equip_cam = 1; break;
    case 'shard_do': out.equip_shard_do = 2; out.equip_cam = 1; break;
    default: out.equip_do_chance = 1; out.equip_shard_do = 3; break;
  }
  if (floor % cat.balance.tower.chestEvery === 0) out.chest_tower = 1;
  if (floor % 10 === 0) out.STAR = 10;
  return { band: band.reward, items: out };
}

export function adventureReward(cat: Catalog, stage: number, firstClear: boolean) {
  const items: Record<string, number> = { BEAN: 300 + stage * 40, exp: 50 + stage * 6 };
  if (firstClear) {
    if (stage % 10 === 0) { items.STAR = 20; items.enhance_stone = 5; }
    if (stage % cat.balance.adventure.eliteEvery === 0) items.pet_shard = 20;
    if (stage % cat.balance.adventure.bossEvery === 0) { items.STAR = (items.STAR ?? 0) + 100; items.egg_cao_cap = 1; }
  }
  return items;
}
