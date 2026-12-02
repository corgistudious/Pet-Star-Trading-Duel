import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCatalog, generateEnemies, rollEgg, Rng } from '@dctc/game-rules';
import { simulate, teamPower, type TeamMember } from './index.js';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../../game-config/data/${f}`, import.meta.url), 'utf8'));
const cat = buildCatalog(load('balance.json'), load('species.json'), load('skills.json'));
const forms = [...cat.forms.keys()].filter((f) => !f.startsWith('pet_dv_')).sort();
const team = (n: number, offset: number, level = 30, quality = 'tim'): TeamMember[] =>
  Array.from({ length: n }, (_, i) => ({ slot: i + 1, pet: { formId: forms[(offset + i * 13) % forms.length], quality, aptitude: 95, talents: [], level, stars: 3, enhance: 5, awakened: false, skillLevel: 1 } }));

describe('battle engine', () => {
  it('is deterministic for the same seed and inputs', () => {
    const a = simulate(cat, team(6, 1), team(6, 50), 42); const b = simulate(cat, team(6, 1), team(6, 50), 42);
    expect(b).toEqual(a);
    expect(simulate(cat, team(6, 1), team(6, 50), 43).log).not.toEqual(a.log);
  });
  it('always terminates within the round and action limits with a valid winner', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 400; i++) {
      const r = simulate(cat, team(1 + rng.int(6), rng.int(500)), team(1 + rng.int(6), rng.int(500)), rng.next());
      expect(r.rounds).toBeLessThanOrEqual(cat.balance.battle.maxRounds);
      expect([0, 1, null]).toContain(r.winner);
      expect(r.log.at(-1)![1]).toBe('end');
      for (const e of r.log) if (e[1] === 'dmg') expect(e[4]).toBeGreaterThan(0);
    }
  });
  it('stronger teams win much more often, but power is not everything', () => {
    let strong = 0;
    for (let s = 0; s < 200; s++) if (simulate(cat, team(6, s, 60, 'do'), team(6, s + 7, 30, 'lam'), s).winner === 0) strong++;
    expect(strong).toBeGreaterThan(180);
    let even = 0;
    for (let s = 0; s < 200; s++) if (simulate(cat, team(6, s), team(6, s + 3), s).winner === 0) even++;
    expect(even).toBeGreaterThan(40); expect(even).toBeLessThan(160);
  });
  it('rejects duplicate slots and oversize teams', () => {
    const t = team(2, 0); t[1].slot = 1;
    expect(() => simulate(cat, t, team(3, 9), 1)).toThrow('bad_slots');
    expect(() => simulate(cat, team(7, 0), team(3, 9), 1)).toThrow('team_size');
  });
  it('generated stage 1 is beatable by a starter team; performance budget per battle', () => {
    const st = generateEnemies(cat, 'adventure', 1, 'balance-1');
    // Real starters: three Lv 1 Pets rolled from the starter tickets (Trứng Thường, mostly Trắng quality, any aptitude).
    const rng = new Rng(11);
    let wins = 0;
    for (let s = 0; s < 200; s++) {
      const starters = [1, 2, 3].map((slot) => ({ slot, pet: { ...rollEgg(cat, 'trung_thuong', rng), level: 1, stars: 1, enhance: 0, awakened: false, skillLevel: 1 } }));
      if (simulate(cat, starters, st.enemies.map((e) => ({ slot: e.slot, pet: e.pet })), s).winner === 0) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(190);   // ≥ 95 %: a new player must be able to clear stage 1
    const t0 = performance.now(); for (let s = 0; s < 500; s++) simulate(cat, team(6, s), team(6, s + 5), s);
    const per = (performance.now() - t0) / 500;
    expect(per).toBeLessThan(5);   // ms per 6v6 battle on one core
    expect(teamPower(cat, team(6, 1))).toBeGreaterThan(0);
  });
  it('damage over time cannot scale with a huge-HP target (world boss)', () => {
    const boss: TeamMember[] = [{ slot: 2, pet: { formId: forms[0], quality: 'trang', aptitude: 50, talents: [], level: 1, stars: 1, enhance: 0, awakened: false, skillLevel: 1, equipmentStats: { hp: 1_000_000_000 } } }];
    for (let s = 0; s < 20; s++) {
      const r = simulate(cat, team(6, s, 60, 'do'), boss, s);
      expect(r.damageDealt[0]).toBeLessThan(5_000_000);   // bounded by attackers' stats, not by the boss's max HP
    }
  });
});
