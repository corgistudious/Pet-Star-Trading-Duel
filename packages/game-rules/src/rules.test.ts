import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCatalog, gradeOf, idleReward, petCharm, petStats, power, refineAttempt, refineChance, rollEgg, Rng, stagePower, generateEnemies, unlockedSlots, validateBalance, type Balance } from './index.js';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../../game-config/data/${f}`, import.meta.url), 'utf8'));
const cat = buildCatalog(load('balance.json'), load('species.json'), load('skills.json'));

describe('config', () => {
  it('validates odds tables and talent limits', () => {
    expect(() => validateBalance(cat.balance)).not.toThrow();
    const bad = structuredClone(cat.balance) as Balance; bad.eggs[0].quality.trang += 1;
    expect(() => validateBalance(bad)).toThrow(/odds sum/);
  });
  it('has 215 forms with a battle skill each and 7 elements', () => {
    expect(cat.forms.size).toBe(215);
    for (const f of cat.forms.values()) { expect(f.active && cat.skills.has(f.active)).toBeTruthy(); expect(cat.balance.elements).toContain(f.element); }
  });
});

describe('eggs', () => {
  it('quality distribution matches the published odds (200k rolls, 4 sigma)', () => {
    const rng = new Rng(12345); const n = 200_000; const counts: Record<string, number> = {};
    for (let i = 0; i < n; i++) { const r = rollEgg(cat, 'trung_thuong', rng); counts[r.quality] = (counts[r.quality] ?? 0) + 1; }
    for (const [q, ppm] of Object.entries(cat.balance.eggs[0].quality)) {
      const p = ppm / 1e6, exp = n * p, sd = Math.sqrt(n * p * (1 - p));
      expect(Math.abs((counts[q] ?? 0) - exp)).toBeLessThanOrEqual(4 * sd + 1);
    }
  });
  it('never exceeds talent limits; aptitude inside its grade; divine only Đỏ+; Ngũ Sắc is not auto SSS', () => {
    const rng = new Rng(7); let nsNotSss = 0;
    for (let i = 0; i < 40_000; i++) {
      const r = rollEgg(cat, 'trung_than_bi', rng);
      const q = cat.quality.get(r.quality)!;
      expect(r.talents.length).toBeLessThanOrEqual(q.maxTalents);
      expect(new Set(r.talents.map((t) => t.stat)).size).toBe(r.talents.length);
      expect(gradeOf(cat, r.aptitude)).toBe(r.grade);
      if (cat.forms.get(r.formId)!.divine) expect(['do', 'ngu_sac']).toContain(r.quality);
      if (r.quality === 'ngu_sac' && r.grade !== 'SSS') nsNotSss++;
    }
    expect(nsNotSss).toBeGreaterThan(0);
  });
  it('three talent lines are rare (≈0.1% of eligible Pets)', () => {
    const rng = new Rng(99); let three = 0; const n = 300_000;
    for (let i = 0; i < n; i++) if (Number(rng.weighted(cat.balance.talents.countOdds['3'])) === 3) three++;
    expect(three / n).toBeGreaterThan(0.0006); expect(three / n).toBeLessThan(0.0014);
  });
  it('pity forces the minimum quality', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 2000; i++) expect(['do', 'ngu_sac']).toContain(rollEgg(cat, 'trung_than_bi', rng, 'do').quality);
  });
});

describe('stats, power, charm, slots', () => {
  const base = { formId: 'pet_emberkit', quality: 'lam', aptitude: 95, talents: [], level: 1, stars: 1, enhance: 0, awakened: false, skillLevel: 1 };
  it('grows with level, stars, enhance, quality and aptitude; integers only', () => {
    const s0 = petStats(cat, base);
    for (const k of Object.values(s0)) expect(Number.isInteger(k)).toBe(true);
    expect(petStats(cat, { ...base, level: 30 }).atk).toBeGreaterThan(s0.atk);
    expect(petStats(cat, { ...base, stars: 3 }).hp).toBeGreaterThan(s0.hp);
    expect(petStats(cat, { ...base, quality: 'do' }).atk).toBeGreaterThan(s0.atk);
    expect(petStats(cat, { ...base, aptitude: 125 }).atk).toBeGreaterThan(s0.atk);
    expect(power(petStats(cat, { ...base, level: 60, stars: 5 }))).toBeGreaterThan(power(s0));
    expect(petCharm(cat, { ...base, quality: 'ngu_sac' })).toBeGreaterThan(petCharm(cat, base));
  });
  it('team slots unlock at 1/15/30/50', () => {
    expect([1, 14, 15, 29, 30, 50].map((l) => unlockedSlots(cat, l))).toEqual([3, 3, 4, 4, 5, 6]);
  });
});

describe('progression', () => {
  it('refine never destroys, luck increases chance, pity guarantees', () => {
    expect(refineChance(cat, 'do_to_vang', 0)).toBe(150_000);
    expect(refineChance(cat, 'do_to_vang', 3)).toBe(240_000);
    expect(refineChance(cat, 'do_to_vang', 12)).toBe(1_000_000);
    const rng = new Rng(1); let fails = 0, tries = 0;
    while (true) { tries++; const r = refineAttempt(cat, 'vang_to_ngu_sac', fails, rng); if (r.ok) break; fails = r.failsAfter; }
    expect(tries).toBeLessThanOrEqual(41);
  });
  it('unbounded stages: monotonic power, no overflow, same input same enemies', () => {
    let prev = 0;
    for (const n of [1, 2, 10, 50, 100, 300, 301, 1000, 10_000, 999_999]) { const p = stagePower(cat, n, 900, 4); expect(p).toBeGreaterThanOrEqual(prev); expect(Number.isSafeInteger(p)).toBe(true); prev = p; }
    expect(generateEnemies(cat, 'adventure', 77, 'v1')).toEqual(generateEnemies(cat, 'adventure', 77, 'v1'));
    expect(generateEnemies(cat, 'adventure', 100, 'v1').boss).toBe(true);
    expect(generateEnemies(cat, 'adventure', 50, 'v1').elite).toBe(true);
    expect(generateEnemies(cat, 'tower', 5000, 'v1').enemies.length).toBeLessThanOrEqual(6);
  });
  it('idle income is capped and uses server timestamps', () => {
    const h = 3600_000;
    expect(idleReward(cat, 0, 30 * h, 10).minutes).toBe(12 * 60);
    expect(idleReward(cat, 10 * h, 9 * h, 10).minutes).toBe(0);   // clock going backwards gives nothing
  });
});
