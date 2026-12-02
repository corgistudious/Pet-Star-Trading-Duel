import type { Catalog } from './config.js';
import type { Stats } from './pets.js';
import type { Rng } from './rng.js';

export interface EquipItem { slot: string; quality: string; main: { stat: keyof Stats; value: number }; subs: { stat: keyof Stats; value: number }[] }

/** A new item: main stat from slot × quality, 0–4 random substats by quality (server RNG). */
export function rollEquipment(cat: Catalog, slot: string, quality: string, rng: Rng): EquipItem {
  const e = cat.balance.equipment;
  if (!e.slots.includes(slot) || !e.qualities.includes(quality)) throw new Error('bad_equipment');
  const m = e.mainStat[slot];
  const q = e.qualityPct[quality];
  const subs: EquipItem['subs'] = [];
  const pool = e.subStats.filter((s) => s.stat !== m.stat);
  for (let i = 0; i < e.subCount[quality] && pool.length; i++) {
    const s = pool.splice(rng.int(pool.length), 1)[0];
    subs.push({ stat: s.stat as keyof Stats, value: Math.floor((s.min + rng.int(s.max - s.min + 1)) * q / 100) });
  }
  return { slot, quality, main: { stat: m.stat as keyof Stats, value: Math.floor(m.base * q / 100) }, subs };
}

/** Refining raises the quality; main stat is recomputed, existing substats scale with the quality ratio, one substat is added. */
export function refinedItem(cat: Catalog, item: EquipItem, rng: Rng): EquipItem {
  const e = cat.balance.equipment;
  const next = item.quality === 'do' ? 'vang' : item.quality === 'vang' ? 'ngu_sac' : null;
  if (!next) throw new Error('not_refinable');
  const ratio = e.qualityPct[next] / e.qualityPct[item.quality];
  const subs = item.subs.map((s) => ({ stat: s.stat, value: Math.floor(s.value * ratio) }));
  const have = new Set([item.main.stat, ...subs.map((s) => s.stat)]);
  const pool = e.subStats.filter((s) => !have.has(s.stat as keyof Stats));
  if (pool.length && subs.length < e.subCount[next]) { const s = pool[rng.int(pool.length)]; subs.push({ stat: s.stat as keyof Stats, value: Math.floor((s.min + rng.int(s.max - s.min + 1)) * e.qualityPct[next] / 100) }); }
  return { slot: item.slot, quality: next, main: { stat: item.main.stat, value: Math.floor(e.mainStat[item.slot].base * e.qualityPct[next] / 100) }, subs };
}

/** Sum of equipped items as flat stats (fed into petStats as equipmentStats). */
export function equipmentStats(items: EquipItem[]): Partial<Stats> {
  const out: Partial<Stats> = {};
  for (const it of items) for (const s of [it.main, ...it.subs]) out[s.stat] = (out[s.stat] ?? 0) + s.value;
  return out;
}
