// Deterministic auto turn-based 6v6 battle. Pure function of (catalog, teams, seed, formula version): the server runs it,
// stores seed + inputs, and the client only plays back the returned log. No frames, no timers, bounded work.
import { Rng, elementMultiplier, petStats, type Catalog, type PetInstance, type SkillDef, type Stats } from '@dctc/game-rules';

export const ENGINE_VERSION = 'battle-3';   // battle-2: passives act in battle; battle-3: damage over time capped by the applier's attack
export interface TeamMember { slot: number; pet: PetInstance; id?: string }          // slot 1-3 front row, 4-6 back row
export interface Unit {
  uid: number; side: 0 | 1; slot: number; formId: string; element: string; specialty: string; quality: string; level: number; stars: number;
  maxHp: number; hp: number; atk: number; def: number; spd: number; critBp: number; critDmgPct: number; acc: number; eva: number; res: number;
  dmgRedPct: number; skillDmgPct: number; healPct: number; energy: number; shield: number; statuses: { type: string; turns: number; pow?: number }[]; skill: string | null; petId?: string; pk: string | null; pv: number;
}
/** Compact event: [round, type, actor, target, value, flag]. flag: 1 crit, 2 miss, 4 strong, 8 weak */
export type Ev = [number, string, number, number, number, number];
export interface BattleResult { version: string; seed: number; winner: 0 | 1 | null; rounds: number; reason: 'wipe' | 'round_limit' | 'action_limit'; units: Unit[]; log: Ev[]; hpShare: [number, number]; damageDealt: [number, number] }

const DOT_ATK_CAP_PCT = 80, DOT_PCT = 6, REGEN_PCT = 6, WEAKEN = 20, HASTE = 20, COUNTER = 20, SHIELD_CAP = 60;
const NEG = new Set(['burn', 'poison', 'stun', 'freeze', 'silence', 'weaken']);
const CONTROL = new Set(['stun', 'freeze']);

/** Team-level bonuses: same-element and specialty-mix resonance (applied to stats before battle). */
export function resonance(cat: Catalog, team: TeamMember[]) {
  const els = new Map<string, number>(); const specs = new Set<string>();
  for (const m of team) { const f = cat.forms.get(m.pet.formId)!; els.set(f.element, (els.get(f.element) ?? 0) + 1); specs.add(f.specialty); }
  const top = Math.max(0, ...els.values());
  let atkPct = 0, hpPct = 0, allPct = 0;
  for (const r of cat.balance.resonance.sameElement) if (top >= r.count) { atkPct = r.atkPct ?? atkPct; hpPct = r.hpPct ?? hpPct; }
  for (const r of cat.balance.resonance.mixedSpecialties) if (specs.size >= r.distinct) allPct = r.allPct;
  return { atkPct, hpPct, allPct, topElementCount: top, distinctSpecialties: specs.size };
}

export function buildUnits(cat: Catalog, team: TeamMember[], side: 0 | 1, uidStart: number): Unit[] {
  if (team.length < 1 || team.length > 6) throw new Error('team_size');
  const slots = new Set(team.map((m) => m.slot));
  if (slots.size !== team.length || [...slots].some((s) => s < 1 || s > 6)) throw new Error('bad_slots');
  const r = resonance(cat, team);
  // element aura passives: strongest aura per element applies to every ally of that element
  const aura = new Map<string, number>();
  for (const m of team) { const f = cat.forms.get(m.pet.formId)!; if (f.passive?.kind === 'aura') aura.set(f.element, Math.max(aura.get(f.element) ?? 0, f.passive.value)); }
  return team.map((m, i) => {
    const f = cat.forms.get(m.pet.formId)!; const s: Stats = petStats(cat, m.pet);
    const pct = (v: number, p: number) => Math.floor(v * (100 + p) / 100);
    const hp = pct(pct(s.hp, r.hpPct), r.allPct);
    const pk = f.passive?.kind ?? null, pv = f.passive?.value ?? 0;
    return { uid: uidStart + i, side, slot: m.slot, formId: f.id, element: f.element, specialty: f.specialty, quality: m.pet.quality, level: m.pet.level, stars: m.pet.stars,
      maxHp: hp, hp, atk: pct(pct(pct(s.atk, r.atkPct), r.allPct), aura.get(f.element) ?? 0), def: pct(s.def, r.allPct), spd: pct(s.spd, r.allPct), critBp: s.critBp, critDmgPct: s.critDmgPct, acc: s.acc,
      eva: s.eva, res: s.res, dmgRedPct: s.dmgRedPct, skillDmgPct: s.skillDmgPct, healPct: s.healPct, energy: cat.balance.battle.energyStart, shield: pk === 'shield' ? Math.floor(hp * pv / 100) : 0, statuses: [], skill: f.active, petId: m.id, pk, pv };
  });
}

export function simulate(cat: Catalog, a: TeamMember[], b: TeamMember[], seed: number): BattleResult {
  const rng = new Rng(seed);
  const B = cat.balance.battle;
  const units = [...buildUnits(cat, a, 0, 1), ...buildUnits(cat, b, 1, 1 + a.length)];
  const log: Ev[] = [];
  const dealt: [number, number] = [0, 0];
  const alive = (u: Unit) => u.hp > 0;
  const has = (u: Unit, s: string) => u.statuses.some((x) => x.type === s && x.turns > 0);
  const side = (s: 0 | 1) => units.filter((u) => u.side === s && alive(u));
  const spd = (u: Unit) => (has(u, 'haste') ? Math.floor(u.spd * (100 + HASTE) / 100) : u.spd);
  let actions = 0, round = 0;
  let reason: BattleResult['reason'] = 'wipe';

  const pickEnemy = (u: Unit): Unit | undefined => {
    const foes = side(u.side === 0 ? 1 : 0);
    if (!foes.length) return undefined;
    const taunt = foes.filter((f) => has(f, 'taunt'));
    if (taunt.length) return taunt[rng.int(taunt.length)];
    const front = foes.filter((f) => f.slot <= 3);
    const pool = front.length ? front : foes;
    return pool[rng.int(pool.length)];
  };
  const targets = (u: Unit, kind: string): Unit[] => {
    switch (kind) {
      case 'enemy_all': return side(u.side === 0 ? 1 : 0);
      case 'ally_all': return side(u.side);
      case 'ally_lowest': { const al = side(u.side); return al.length ? [al.reduce((m, x) => (x.hp * m.maxHp < m.hp * x.maxHp ? x : m))] : []; }
      case 'self': return [u];
      default: { const t = pickEnemy(u); return t ? [t] : []; }
    }
  };
  const hit = (u: Unit, t: Unit, power: number, isSkill: boolean, aoe: boolean) => {
    const hitChance = Math.max(70, Math.min(100, u.acc - t.eva));
    if (!rng.pct(hitChance)) { log.push([round, 'miss', u.uid, t.uid, 0, 2]); return; }
    let dmg = Math.floor(power * u.atk * u.atk / Math.max(1, u.atk + t.def) / 100);
    if (aoe) dmg = Math.floor(dmg * 70 / 100);
    const em = elementMultiplier(cat, u.element, t.element);
    dmg = Math.floor(dmg * em / 100);
    let flag = em > 100 ? 4 : em < 100 ? 8 : 0;
    if (rng.int(10000) < u.critBp) { dmg = Math.floor(dmg * u.critDmgPct / 100); flag |= 1; }
    if (isSkill) dmg = Math.floor(dmg * (100 + u.skillDmgPct) / 100);
    if (has(u, 'weaken')) dmg = Math.floor(dmg * (100 - WEAKEN) / 100);
    if (u.pk === 'berserk' && u.hp * 2 < u.maxHp) dmg = Math.floor(dmg * (100 + u.pv) / 100);
    if (u.pk === 'execute' && t.hp * 10 < t.maxHp * 3) dmg = Math.floor(dmg * (100 + u.pv) / 100);
    dmg = Math.max(1, Math.floor(dmg * (100 - t.dmgRedPct) / 100));
    const absorbed = Math.min(t.shield, dmg); t.shield -= absorbed;
    const real = Math.min(t.hp, dmg - absorbed); t.hp -= real; dealt[u.side] += real;
    log.push([round, 'dmg', u.uid, t.uid, dmg, flag]);
    t.energy = Math.min(B.energyMax, t.energy + B.energyPerHit);
    if (u.pk === 'lifesteal' && real > 0 && alive(u)) { const h = Math.min(u.maxHp - u.hp, Math.floor(real * u.pv / 100)); if (h > 0) { u.hp += h; log.push([round, 'heal', u.uid, u.uid, h, 0]); } }
    if (t.pk === 'thorns' && real > 0 && alive(u)) { const back = Math.max(1, Math.floor(real * t.pv / 100)); const r3 = Math.min(u.hp, back); u.hp -= r3; dealt[t.side] += r3; log.push([round, 'thorns', t.uid, u.uid, back, 0]); if (u.hp <= 0) log.push([round, 'down', u.uid, u.uid, 0, 0]); }
    if (t.hp <= 0) { log.push([round, 'down', t.uid, t.uid, 0, 0]); return; }
    if (has(t, 'freeze') && u.element === 'hoa') { t.statuses = t.statuses.filter((s) => s.type !== 'freeze'); log.push([round, 'thaw', u.uid, t.uid, 0, 0]); }
    if (has(t, 'counter') && alive(u)) { const back = Math.max(1, Math.floor(dmg * COUNTER / 100)); const r2 = Math.min(u.hp, back); u.hp -= r2; dealt[t.side] += r2; log.push([round, 'counter', t.uid, u.uid, back, 0]); if (u.hp <= 0) log.push([round, 'down', u.uid, u.uid, 0, 0]); }
  };
  const addStatus = (src: Unit, t: Unit, type: string, turns: number, chance: number) => {
    if (!alive(t)) return;
    if (NEG.has(type) && t.side !== src.side) {
      if (!rng.pct(Math.max(0, chance - t.res))) { log.push([round, 'resist', src.uid, t.uid, 0, 0]); return; }
      if (CONTROL.has(type)) { if (has(t, 'cc_immune')) { log.push([round, 'immune', src.uid, t.uid, 0, 0]); return; } turns = 1; }
    }
    const ex = t.statuses.find((s) => s.type === type);
    if (ex) { ex.turns = Math.max(ex.turns, turns); ex.pow = Math.max(ex.pow ?? 0, src.atk); } else t.statuses.push({ type, turns, pow: src.atk });
    log.push([round, 'status:' + type, src.uid, t.uid, turns, 0]);
  };
  const act = (u: Unit) => {
    if (!alive(u)) return;
    if (has(u, 'stun') || has(u, 'freeze')) {
      log.push([round, 'skip', u.uid, u.uid, 0, 0]);
      u.statuses = u.statuses.filter((s) => !CONTROL.has(s.type));
      u.statuses.push({ type: 'cc_immune', turns: 1 });
      return;
    }
    const skill: SkillDef | undefined = u.skill ? cat.skills.get(u.skill) : undefined;
    const useSkill = !!skill && u.energy >= B.energyMax && !has(u, 'silence');
    if (!useSkill) {
      const t = pickEnemy(u); if (!t) return;
      log.push([round, 'basic', u.uid, t.uid, 0, 0]);
      hit(u, t, 100, false, false);
      u.energy = Math.min(B.energyMax, u.energy + B.energyPerAction);
      return;
    }
    u.energy = 0;
    const ts = targets(u, skill!.target);
    log.push([round, 'skill', u.uid, ts[0]?.uid ?? u.uid, 0, 0]);
    const aoe = skill!.target === 'enemy_all';
    for (const e of skill!.effects) {
      switch (e.op) {
        case 'damage': for (const t of skill!.target.startsWith('enemy') ? ts : targets(u, 'enemy_single')) if (alive(t)) hit(u, t, e.power ?? 100, true, aoe); break;
        case 'heal': for (const t of skill!.target.startsWith('ally') || skill!.target === 'self' ? ts : [u]) if (alive(t)) { const v = Math.floor(u.atk * (e.power ?? 100) / 100 * (100 + u.healPct) / 100); const real = Math.min(t.maxHp - t.hp, v); t.hp += real; log.push([round, 'heal', u.uid, t.uid, real, 0]); } break;
        case 'shield': for (const t of skill!.target.startsWith('ally') || skill!.target === 'self' ? ts : [u]) if (alive(t)) { const v = Math.floor(u.atk * (e.power ?? 100) / 100); t.shield = Math.min(Math.floor(t.maxHp * SHIELD_CAP / 100), Math.max(t.shield, v)); log.push([round, 'shield', u.uid, t.uid, t.shield, 0]); } break;
        case 'cleanse': for (const t of side(u.side)) { const before = t.statuses.length; t.statuses = t.statuses.filter((s) => !NEG.has(s.type)); if (t.statuses.length !== before) log.push([round, 'cleanse', u.uid, t.uid, 0, 0]); } break;
        case 'energy': for (const t of side(u.side)) if (t !== u) t.energy = Math.min(B.energyMax, t.energy + (e.amount ?? 20)); break;
        case 'status': {
          const on = e.on === 'ally' || e.on === 'self' ? (e.on === 'self' ? [u] : ts.filter((t) => t.side === u.side).length ? ts.filter((t) => t.side === u.side) : side(u.side)) : ts.filter((t) => t.side !== u.side);
          for (const t of on) addStatus(u, t, e.status!, e.turns ?? 2, e.chance ?? 100);
          break;
        }
      }
    }
  };
  const roundEnd = () => {
    for (const u of units) {
      if (!alive(u)) continue;
      for (const s of u.statuses) {
        if (s.turns <= 0) continue;
        if (s.type === 'burn' || s.type === 'poison') { const v = Math.max(1, Math.min(Math.floor(u.maxHp * DOT_PCT / 100), Math.floor((s.pow ?? u.atk) * DOT_ATK_CAP_PCT / 100))); const real = Math.min(u.hp, v); u.hp -= real; dealt[u.side === 0 ? 1 : 0] += real; log.push([round, s.type, u.uid, u.uid, real, 0]); if (u.hp <= 0) { log.push([round, 'down', u.uid, u.uid, 0, 0]); break; } }
        if (s.type === 'regen') { const v = Math.floor(u.maxHp * REGEN_PCT / 100); const real = Math.min(u.maxHp - u.hp, v); u.hp += real; log.push([round, 'regen', u.uid, u.uid, real, 0]); }
      }
      if (u.pk === 'regen' && alive(u) && u.hp < u.maxHp) { const real = Math.min(u.maxHp - u.hp, Math.floor(u.maxHp * u.pv / 100)); u.hp += real; log.push([round, 'regen', u.uid, u.uid, real, 0]); }
      for (const s of u.statuses) s.turns--;
      u.statuses = u.statuses.filter((s) => s.turns > 0);
    }
  };

  outer: while (side(0).length && side(1).length) {
    round++;
    if (round > B.maxRounds) { round = B.maxRounds; reason = 'round_limit'; break; }
    log.push([round, 'round', 0, 0, 0, 0]);
    // order: speed desc, ties broken by the seeded rng (never by array order)
    const order = units.filter(alive).map((u) => ({ u, k: spd(u) * 4096 + rng.int(4096) })).sort((x, y) => y.k - x.k).map((x) => x.u);
    for (const u of order) {
      if (!side(0).length || !side(1).length) break outer;
      if (++actions > B.maxActionsPerBattle) { reason = 'action_limit'; break outer; }
      act(u);
    }
    roundEnd();
  }
  const share = (s: 0 | 1) => { const all = units.filter((u) => u.side === s); return Math.floor(10000 * all.reduce((x, u) => x + Math.max(0, u.hp), 0) / Math.max(1, all.reduce((x, u) => x + u.maxHp, 0))); };
  const hpShare: [number, number] = [share(0), share(1)];
  let winner: 0 | 1 | null;
  if (!side(1).length && side(0).length) winner = 0;
  else if (!side(0).length && side(1).length) winner = 1;
  else if (!side(0).length && !side(1).length) winner = null;
  else winner = hpShare[0] > hpShare[1] ? 0 : hpShare[1] > hpShare[0] ? 1 : null;
  log.push([round, 'end', winner ?? -1, 0, 0, 0]);
  return { version: ENGINE_VERSION, seed, winner, rounds: round, reason, units: initialUnits(cat, a, b), log, hpShare, damageDealt: dealt };
}

/** Starting snapshot for playback (the simulated units are mutated). */
function initialUnits(cat: Catalog, a: TeamMember[], b: TeamMember[]) { return [...buildUnits(cat, a, 0, 1), ...buildUnits(cat, b, 1, 1 + a.length)]; }

export function teamPower(cat: Catalog, team: TeamMember[]) {
  return buildUnits(cat, team, 0, 1).reduce((s, u) => s + Math.floor(u.maxHp / 4 + u.atk * 3 + u.def * 2.2 + u.spd * 2.5 + u.critBp / 25), 0);
}
