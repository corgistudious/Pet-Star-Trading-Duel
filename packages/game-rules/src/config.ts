export interface PassiveDef { id: string; kind: 'stat' | 'crit' | 'berserk' | 'regen' | 'lifesteal' | 'thorns' | 'shield' | 'aura' | 'execute'; value: number; stat?: 'atk' | 'def' | 'hp' | 'spd'; name: { vi: string }; desc: { vi: string } }
export interface QualityDef { id: string; name: string; order: number; maxStars: number; maxEnhance: number; maxTalents: number; statPct: number; charm: number; color: string }
export interface AptitudeDef { id: string; min: number; max: number }
export interface EggDef { id: string; name: string; currency: 'BEAN' | 'STAR'; price: number; maxPerOpen: number; quality: Record<string, number> }
export interface SpecMods { atk: number; def: number; hp: number; spd: number; acc: number; eva: number; res: number }
export interface Balance {
  version: string; effectiveFrom: string;
  qualities: QualityDef[]; aptitudes: AptitudeDef[]; aptitudeOdds: Record<string, Record<string, number>>;
  talents: { stats: string[]; valueRange: Record<string, [number, number]>; countOdds: Record<string, Record<string, number>> };
  eggs: EggDef[]; eggPity: Record<string, { every: number; minQuality: string }>;
  teamSlots: { slot: number; level: number }[];
  elements: string[]; elementNames: Record<string, string>; strongAgainst: Record<string, string[]>; strongPct: number; weakPct: number;
  specialties: Record<string, string>; specialtyMods: Record<string, SpecMods>;
  resonance: { sameElement: { count: number; atkPct?: number; hpPct?: number }[]; mixedSpecialties: { distinct: number; allPct: number }[] };
  growth: { levelCapBase: number; levelCapPerStar: number; levelPct: number; starPct: number; enhancePct: number; evolvePct: number; awakenPct: number };
  battle: { maxRounds: number; energyStart: number; energyPerAction: number; energyPerHit: number; energyMax: number; critDmgBasePct: number; accBase: number; maxActionsPerBattle: number; speedCap: number };
  worldBoss: { formId: string; level: number; quality: string; aptitude: number; bossAtk: number; bossDef: number; hp: number; attemptsPerDay: number; utcOffsetHours: number; participation: Record<string, number>; damageUnit: number; perDamageUnit: Record<string, number>; perDamageUnitCap: Record<string, number>; kill: Record<string, number>; rank: { top: number; items: Record<string, number> }[] };
  arena: { seasonStart: string; startRating: number; kFactor: number; defenderShare: number; attacksPerDay: number; seasonDays: number; opponentRange: number; win: Record<string, number>; loss: Record<string, number>; seasonRewards: { minRating: number; items: Record<string, number> }[] };
  garden: { plots: number; plotsUnlockLevel: number[]; waterCutPct: number; crops: { id: string; name: string; minutes: number; cost: Record<string, number>; yield: Record<string, number>; charm: number }[]; feed: { intimacyPerFood: number; maxIntimacy: number } };
  academy: { branches: string[]; maxLevel: number; pctPerLevel: number; cost: { base: Record<string, number>; growthPct: number } };
  codex: { milestones: { count: number; items: Record<string, number>; title: string }[] };
  missions: { id: string; type: 'daily' | 'weekly' | 'main' | 'achievement'; event: string; target: number; items: Record<string, number>; name: string }[];
  checkin: { rewards: Record<string, number>[] };
  furniture: { id: string; name: string; category: string; w: number; h: number; cost: Record<string, number>; charm: number }[];
  home: { gridBase: number; gridPerLevel: number; maxLevel: number; upgradeCost: Record<string, number>[]; maxItems: number; showcaseMax: number };
  outfits: { id: string; name: string; cost: Record<string, number>; charm: number }[];
  equipment: { slots: string[]; qualities: string[]; refine: Record<string, { basePpm: number; luckPpmPerFail: number; pityFails: number }>; notSoldDirectly: string[];
    mainStat: Record<string, { stat: string; base: number }>; qualityPct: Record<string, number>; subCount: Record<string, number>; subStats: { stat: string; min: number; max: number }[];
    refineCost: Record<string, Record<string, number>>; craft: Record<string, { need: number; quality: string }>; doChancePpm: number; decompose: Record<string, number>; decomposeTo: Record<string, string>; maxPerAccount: number };
  adventure: { eliteEvery: number; bossEvery: number; powerGrowthPct: number; powerBase: number; levelPerStage: number };
  tower: { powerBase: number; powerGrowthPct: number; bossEvery: number; rewardBands: { from: number; to: number | null; reward: string }[]; chestEvery: number };
  idle: { maxHours: number; beansPerMinuteBase: number; beansPerMinutePerStage: number; expPerMinuteBase: number };
  expedition: { durations: number[]; maxActive: number; maxPets: number; perHour: Record<string, number>; bonusByHours: Record<string, Record<string, number>>; rareChancePpm: Record<string, number>; rare: Record<string, number> };
  follow: { likesPerTargetPerDay: number; likesPerDay: number; followsPerDay: number };
}
export interface SpeciesForm {
  id: string; family: string; stage: number; name: { vi: string; en: string }; element: string; specialty: string;
  base: { hp: number; atk: number; def: number; spd: number; critBp: number }; active: string | null; passive: PassiveDef | null; lore?: { vi: string; en?: string };
  evolvesTo: string | null; divine: boolean; sprite: string;
}
export interface SkillEffect { op: string; power?: number; status?: string | null; chance?: number; turns?: number; on?: string | null; amount?: number }
export interface SkillDef { id: string; name: { vi: string; en: string }; target: string; dmg: string; effects: SkillEffect[] }
export interface Catalog { balance: Balance; forms: Map<string, SpeciesForm>; skills: Map<string, SkillDef>; quality: Map<string, QualityDef> }

export function buildCatalog(balance: Balance, species: { forms: SpeciesForm[] }, skills: { skills: Record<string, SkillDef> }): Catalog {
  validateBalance(balance);
  return { balance, forms: new Map(species.forms.map((f) => [f.id, f])), skills: new Map(Object.entries(skills.skills)), quality: new Map(balance.qualities.map((q) => [q.id, q])) };
}

/** Throws if a probability table does not sum to exactly 1 000 000 ppm or limits are inconsistent. */
export function validateBalance(b: Balance) {
  const sum = (t: Record<string, number>) => Object.values(t).reduce((s, v) => s + v, 0);
  for (const e of b.eggs) if (sum(e.quality) !== 1_000_000) throw new Error(`egg ${e.id}: odds sum ${sum(e.quality)}`);
  for (const [q, t] of Object.entries(b.aptitudeOdds)) if (sum(t) !== 1_000_000) throw new Error(`aptitude ${q}: odds sum ${sum(t)}`);
  for (const [n, t] of Object.entries(b.talents.countOdds)) {
    if (sum(t) !== 1_000_000) throw new Error(`talent count ${n}: odds sum ${sum(t)}`);
    if (Object.entries(t).some(([k, v]) => v > 0 && Number(k) > Number(n))) throw new Error(`talent count ${n}: exceeds limit`);
  }
  for (const q of b.qualities) if (!b.talents.countOdds[String(q.maxTalents)]) throw new Error(`quality ${q.id}: no talent table`);
}
