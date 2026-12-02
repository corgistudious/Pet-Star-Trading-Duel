import type { Catalog, SpeciesForm } from './config.js';
import { Rng } from './rng.js';

export interface Talent { stat: string; value: number }
export interface PetRoll { formId: string; quality: string; aptitude: number; grade: string; talents: Talent[] }
export interface PetInstance {
  formId: string; quality: string; aptitude: number; talents: Talent[]; level: number; stars: number; enhance: number; awakened: boolean;
  skillLevel: number; equipmentStats?: Partial<Stats>;
  intimacy?: number;    // 0..1000: +1% hp/atk/def per 100
  academyPct?: number;  // Học Viện bonus for this Pet's specialty
}
export interface Stats { hp: number; atk: number; def: number; spd: number; critBp: number; critDmgPct: number; acc: number; eva: number; res: number; dmgRedPct: number; skillDmgPct: number; healPct: number }

export const gradeOf = (cat: Catalog, aptitude: number) => cat.balance.aptitudes.find((a) => aptitude >= a.min && aptitude <= a.max)?.id ?? 'E';

/** Stage-1 forms an egg can give at a quality. Divine Pets only at Đỏ / Ngũ Sắc. */
export function eggPool(cat: Catalog, quality: string): SpeciesForm[] {
  const high = quality === 'do' || quality === 'ngu_sac';
  return [...cat.forms.values()].filter((f) => f.stage === 1 && (high || !f.divine)).sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function rollAptitude(cat: Catalog, quality: string, rng: Rng): number {
  const grade = rng.weighted(cat.balance.aptitudeOdds[quality]);
  const a = cat.balance.aptitudes.find((x) => x.id === grade)!;
  return rng.range(a.min, a.max);
}

export function rollTalents(cat: Catalog, quality: string, rng: Rng): Talent[] {
  const q = cat.quality.get(quality)!;
  const n = Number(rng.weighted(cat.balance.talents.countOdds[String(q.maxTalents)]));
  const pool = [...cat.balance.talents.stats];
  const out: Talent[] = [];
  for (let i = 0; i < Math.min(n, q.maxTalents); i++) {
    const stat = pool.splice(rng.int(pool.length), 1)[0];   // no duplicate stat lines
    const [lo, hi] = cat.balance.talents.valueRange[stat];
    out.push({ stat, value: rng.range(lo, hi) });
  }
  return out;
}

/** One egg: quality → species → aptitude → talents. `forceMinQuality` implements pity. */
export function rollEgg(cat: Catalog, eggId: string, rng: Rng, forceMinQuality?: string): PetRoll {
  const egg = cat.balance.eggs.find((e) => e.id === eggId);
  if (!egg) throw new Error('unknown_egg');
  let table = egg.quality;
  if (forceMinQuality) {
    const min = cat.quality.get(forceMinQuality)!.order;
    table = Object.fromEntries(Object.entries(egg.quality).filter(([q]) => cat.quality.get(q)!.order >= min));
  }
  const quality = rng.weighted(table);
  const pool = eggPool(cat, quality);
  const form = pool[rng.int(pool.length)];
  const aptitude = rollAptitude(cat, quality, rng);
  return { formId: form.id, quality, aptitude, grade: gradeOf(cat, aptitude), talents: rollTalents(cat, quality, rng) };
}

export const levelCap = (cat: Catalog, stars: number) => cat.balance.growth.levelCapBase + cat.balance.growth.levelCapPerStar * Math.max(0, stars - 1);
export const maxStars = (cat: Catalog, quality: string) => cat.quality.get(quality)!.maxStars;
export const maxEnhance = (cat: Catalog, quality: string) => cat.quality.get(quality)!.maxEnhance;
export const expToNext = (level: number) => Math.floor(80 * level + 6 * level * level);
export const starCost = (stars: number) => ({ shards: 10 * stars * stars, beans: 2000 * stars });
export const enhanceCost = (enhance: number) => ({ stones: 1 + Math.floor(enhance / 3), beans: 500 + 250 * enhance });

/** Integer stat formula (versioned: balance.version). */
export function petStats(cat: Catalog, p: PetInstance): Stats {
  const f = cat.forms.get(p.formId); if (!f) throw new Error('unknown_form');
  const q = cat.quality.get(p.quality)!; const g = cat.balance.growth; const m = cat.balance.specialtyMods[f.specialty];
  const t = (stat: string) => p.talents.filter((x) => x.stat === stat).reduce((s, x) => s + x.value, 0);
  // percent multiplier as integer basis points
  const mul = (100 + g.levelPct * (p.level - 1)) * (100 + g.starPct * (p.stars - 1)) * (100 + g.enhancePct * p.enhance) * (100 + (p.awakened ? g.awakenPct : 0));
  const core = (base: number, mod: number, talentPct: number) =>
    Math.floor(base * q.statPct / 100 * p.aptitude / 100 * mod / 100 * mul / 100_000_000 * (100 + talentPct) / 100);
  const eq = p.equipmentStats ?? {};
  // innate passive: flat % stat bonus or crit (other passive kinds act inside the battle engine)
  const ps = f.passive; const pv0 = (stat: string) => (ps && ps.kind === 'stat' && ps.stat === stat ? ps.value : 0);
  const extra = Math.floor(Math.min(1000, Math.max(0, p.intimacy ?? 0)) / 100) + (p.academyPct ?? 0);
  const pv = (stat: string) => pv0(stat) + (stat === 'spd' ? 0 : extra);
  return {
    hp: core(f.base.hp, m.hp, t('hp_pct') + pv('hp')) + (eq.hp ?? 0),
    atk: core(f.base.atk, m.atk, t('atk_pct') + pv('atk')) + (eq.atk ?? 0),
    def: core(f.base.def, m.def, t('def_pct') + pv('def')) + (eq.def ?? 0),
    spd: Math.min(cat.balance.battle.speedCap, Math.floor(f.base.spd * m.spd / 100 * (100 + t('spd_pct') + pv('spd')) / 100 * (100 + 2 * (p.stars - 1)) / 100) + (eq.spd ?? 0)),
    critBp: f.base.critBp + t('crit_pct') * 100 + (eq.critBp ?? 0) + (ps && ps.kind === 'crit' ? ps.value : 0),
    critDmgPct: cat.balance.battle.critDmgBasePct + t('crit_dmg_pct') + (eq.critDmgPct ?? 0),
    acc: cat.balance.battle.accBase + m.acc + t('acc_pct') + (eq.acc ?? 0),
    eva: m.eva + t('eva_pct') + (eq.eva ?? 0),
    res: m.res + t('res_pct') + (eq.res ?? 0),
    dmgRedPct: Math.min(40, t('dmg_red_pct') + (eq.dmgRedPct ?? 0)),
    skillDmgPct: t('skill_dmg_pct') + 5 * (p.skillLevel - 1) + (eq.skillDmgPct ?? 0),
    healPct: t('heal_pct') + (eq.healPct ?? 0),
  };
}

/** Combat power: a reference number only (never decides a battle). Deterministic integer. */
export function power(s: Stats): number {
  return Math.floor(s.hp / 4 + s.atk * 3 + s.def * 2.2 + s.spd * 2.5 + s.critBp / 25 * (s.critDmgPct / 100) + (s.acc - 95) * 8 + s.eva * 12 + s.res * 8 + s.dmgRedPct * 20 + s.skillDmgPct * 6);
}

/** Charm (Điểm hấp dẫn) owned value of one Pet — independent of combat power. */
export function petCharm(cat: Catalog, p: PetInstance): number {
  const q = cat.quality.get(p.quality)!;
  const f = cat.forms.get(p.formId)!;
  return q.charm + Math.max(0, p.aptitude - 50) * 2 + p.talents.length * 40 + p.stars * 15 + (f.stage - 1) * 60 + (p.awakened ? 80 : 0);
}

export const unlockedSlots = (cat: Catalog, characterLevel: number) => cat.balance.teamSlots.filter((s) => characterLevel >= s.level).length;

export const elementMultiplier = (cat: Catalog, attacker: string, defender: string) =>
  cat.balance.strongAgainst[attacker]?.includes(defender) ? cat.balance.strongPct : cat.balance.strongAgainst[defender]?.includes(attacker) ? cat.balance.weakPct : 100;
