import type { Catalog } from './config.js';
import { petStats, power, type PetInstance } from './pets.js';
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
  const targetPower = stagePower(cat, n, cfg.powerBase, cfg.powerGrowthPct);
  let aptitude = Math.min(130, 50 + Math.floor(n / (kind === 'tower' ? 4 : 5)));
  // The first adventure stages teach the basics: no healers / controllers, which drag fights out for a fresh team.
  const early = kind === 'adventure' && n <= 10 ? pool.filter((f) => f.specialty !== 'ho_tro' && f.specialty !== 'khong_che') : pool;
  const forms = Array.from({ length: count }, () => early[rng.int(early.length)]);
  const build = (lv: number): EnemySpec[] => {
    const list = forms.map((f, i): EnemySpec => ({ formId: f.id, slot: i + 1, pet: { formId: f.id, quality: qualities[qIdx], aptitude, talents: [], level: lv, stars, enhance: Math.min(cat.quality.get(qualities[qIdx])!.maxEnhance, Math.floor(n / 25)), awakened: false, skillLevel: 1 } }));
    if (boss || elite) list[0].pet = { ...list[0].pet, level: lv + (boss ? 5 : 2), aptitude: Math.min(130, aptitude + (boss ? 15 : 8)) };
    return list;
  };
  const actual = (l: EnemySpec[]) => l.reduce((t, e) => t + power(petStats(cat, e.pet)), 0);
  // Fit the real enemy strength to the stage's target power: highest level (≤ the stage's nominal level) that stays within target.
  let lo = 1, hi = level;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (actual(build(mid)) <= targetPower) lo = mid; else hi = mid - 1; }
  while (lo === 1 && aptitude > 30 && actual(build(1)) > targetPower) aptitude -= 2;   // very first stages: soften aptitude instead
  const enemies = build(lo);
  return { enemies, boss, elite, targetPower: Math.max(targetPower, actual(enemies)) };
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
  if (floor % 10 === 0) { out.STAR = 10; out.refine_stone = 1 + Math.floor(floor / 50); }
  return { band: band.reward, items: out };
}

export function adventureReward(cat: Catalog, stage: number, firstClear: boolean) {
  const items: Record<string, number> = { BEAN: 300 + stage * 40, exp: 50 + stage * 6 };
  if (firstClear) {
    if (stage % 10 === 0) { items.STAR = 20; items.enhance_stone = 5; items.equip_box_adv = 1; }
    if (stage % cat.balance.adventure.eliteEvery === 0) items.pet_shard = 20;
    if (stage % cat.balance.adventure.bossEvery === 0) { items.STAR = (items.STAR ?? 0) + 100; items.ticket_trung_cao_cap = 1; items.refine_stone = 3; }
  }
  return items;
}

/** Quality of the gear box given every 10 adventure stages (first clear). */
export function adventureGearQuality(stage: number): string {
  return stage < 50 ? 'luc' : stage < 150 ? 'lam' : stage < 400 ? 'tim' : 'cam';
}

/** Arena: Elo-style rating change for the attacker (defender loses/gains defenderShare % of it). */
export function arenaDelta(cat: Catalog, attacker: number, defender: number, won: boolean): number {
  const exp = 1 / (1 + Math.pow(10, (defender - attacker) / 400));
  return Math.round(cat.balance.arena.kFactor * ((won ? 1 : 0) - exp));
}
export function arenaSeason(cat: Catalog, nowMs: number): number { return 1 + Math.max(0, Math.floor((nowMs - Date.parse(cat.balance.arena.seasonStart)) / 86_400_000 / cat.balance.arena.seasonDays)); }

/** Expedition reward is fixed at start (server RNG), paid after the server clock passes ends_at. */
export function expeditionReward(cat: Catalog, hours: number, pets: number, rng: Rng): Record<string, number> {
  const e = cat.balance.expedition;
  if (!e.durations.includes(hours)) throw new Error('bad_duration');
  const out: Record<string, number> = { BEAN: Math.floor(e.perHour.BEAN * hours * (1 + 0.25 * (pets - 1))) };
  for (const [k, v] of Object.entries(e.bonusByHours[String(hours)] ?? {})) out[k] = Math.floor(v * (1 + 0.25 * (pets - 1)));
  if (rng.ppm(e.rareChancePpm[String(hours)] ?? 0)) for (const [k, v] of Object.entries(e.rare)) out[k] = (out[k] ?? 0) + v;
  return out;
}

export function academyCost(cat: Catalog, level: number): Record<string, number> {
  const a = cat.balance.academy; const f = Math.pow(1 + a.cost.growthPct / 100, level);
  return Object.fromEntries(Object.entries(a.cost.base).map(([k, v]) => [k, Math.floor(v * f)]));
}

/** World boss period id for a server timestamp (one boss per local day). */
export function bossPeriod(cat: Catalog, nowMs: number): string {
  const d = new Date(nowMs + cat.balance.worldBoss.utcOffsetHours * 3_600_000);
  return d.toISOString().slice(0, 10);
}
