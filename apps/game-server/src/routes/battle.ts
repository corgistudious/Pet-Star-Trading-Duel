import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { adventureReward, generateEnemies, towerReward } from '@dctc/game-rules';
import { ENGINE_VERSION, teamPower, type TeamMember } from '@dctc/battle-engine';
import { idempotent, type Deps } from '../app.js';
import { balances, tx } from '../db.js';
import { gearStats, grantRewards } from '../gear.js';
import { bad, conflict, notFound } from '../errors.js';
import { randomSeed } from '../security.js';
import { character, levelFromExp, toInstance, type PetRow } from './common.js';

/** Flow: validate account → team ownership → unlock rules → snapshot stats → engine in the worker pool →
 * result + rewards in one transaction → log back to the client (which only animates it). */
export async function battleRoutes(app: FastifyInstance, d: Deps) {
  const cat = d.cat;
  const loadTeam = async (accountId: number, mode: string): Promise<{ members: TeamMember[]; petIds: number[] }> => {
    const t = await d.pool.query('SELECT slots FROM teams WHERE account_id=$1 AND mode=$2', [accountId, mode]);
    const slots: number[] = (t.rows[0]?.slots ?? []).map(Number);
    const ids = slots.filter((x) => x);
    if (!ids.length) throw conflict('team_empty');
    const pets = (await d.pool.query('SELECT * FROM pets WHERE id = ANY($1) AND account_id=$2 AND deleted_at IS NULL', [ids, accountId])).rows as PetRow[];
    if (pets.length !== ids.length) throw conflict('team_invalid');   // a Pet was decomposed: the player must fix the team
    const gear = await gearStats(d.pool, accountId, ids);
    const members = slots.map((id, i) => ({ id, slot: i + 1 })).filter((x) => x.id).map((x) => {
      const p = pets.find((y) => Number(y.id) === x.id)!;
      return { slot: x.slot, id: String(x.id), pet: { ...toInstance(p), equipmentStats: gear.get(x.id) } };
    });
    return { members, petIds: ids };
  };
  const info = (kind: 'adventure' | 'tower', n: number) => {
    const g = generateEnemies(cat, kind, n, cat.balance.version);
    const enemies = g.enemies.map((e) => ({ slot: e.slot, pet: e.pet }));
    return { n, boss: g.boss, elite: g.elite, recommendedPower: teamPower(cat, enemies), enemies: g.enemies.map((e) => ({ slot: e.slot, formId: e.formId, name: cat.forms.get(e.formId)!.name, element: cat.forms.get(e.formId)!.element, quality: e.pet.quality, level: e.pet.level, stars: e.pet.stars })) };
  };

  app.get('/adventure', { preHandler: app.auth }, async (req) => {
    const ch = await character(d.pool, req.accountId);
    const next = ch.highest_stage + 1;
    return { highest: ch.highest_stage, next: info('adventure', next), chapter: Math.floor((next - 1) / 10) + 1, milestones: { reward10: next + (10 - (next % 10)) % 10, elite: Math.ceil(next / 50) * 50, boss: Math.ceil(next / 100) * 100 } };
  });
  app.get<{ Params: { n: string } }>('/adventure/stages/:n', { preHandler: app.auth }, async (req) => {
    const n = Number(req.params.n); if (!Number.isInteger(n) || n < 1 || n > 10_000_000) throw bad('bad_stage');
    return info('adventure', n);
  });
  app.get('/tower', { preHandler: app.auth }, async (req) => {
    const ch = await character(d.pool, req.accountId);
    const rank = await d.redis.zrevrank('lb:tower', String(ch.uid));
    const next = ch.highest_floor + 1;
    return { highest: ch.highest_floor, next: { ...info('tower', next), reward: towerReward(cat, next) }, rank: rank == null ? null : rank + 1,
      milestones: [30, 50, 75, 100, 150, 200].map((f) => ({ floor: f, reached: ch.highest_floor >= f, reward: towerReward(cat, f).items })) };
  });

  const fight = (kind: 'adventure' | 'tower') => app.post<{ Body: { n: number } }>(`/${kind}/battle`, { preHandler: app.auth, schema: { body: { type: 'object', required: ['n'], properties: { n: { type: 'integer', minimum: 1, maximum: 10_000_000 } } } } },
    async (req) => idempotent(d, req, `${kind}.battle`, async () => {
      await app.limit(`battle:${req.accountId}`, d.limits!.battlesPerMinute!, 60);   // skipping animations cannot be used to spam battles
      const ch = await character(d.pool, req.accountId);
      const highest = kind === 'adventure' ? ch.highest_stage : ch.highest_floor;
      const n = req.body.n;
      if (kind === 'tower' && n !== highest + 1) throw conflict('floor_locked');          // tower: only the next floor
      if (kind === 'adventure' && n > highest + 1) throw conflict('stage_locked');         // adventure: cleared stages can be replayed
      const team = await loadTeam(req.accountId, kind);
      const enemies = generateEnemies(cat, kind, n, cat.balance.version).enemies.map((e) => ({ slot: e.slot, pet: e.pet }));
      const seed = randomSeed();
      const result = await d.battles.run(team.members, enemies, seed);
      const won = result.winner === 0;
      const battleId = randomUUID();
      const firstClear = won && n === highest + 1;
      const gearOut: { id: number; slot: string; quality: string }[] = [];
      const rewards: Record<string, number> = !won ? {} : kind === 'adventure' ? adventureReward(cat, n, firstClear) : towerReward(cat, n).items;
      await tx(d.pool, async (c) => {
        // the progress update is conditional, so two concurrent wins of the same stage can only grant first-clear once
        let first = false;
        if (firstClear) {
          const col = kind === 'adventure' ? 'highest_stage' : 'highest_floor';
          first = (await c.query(`UPDATE characters SET ${col}=$2 WHERE account_id=$1 AND ${col}=$3`, [req.accountId, n, highest])).rowCount === 1;
          if (!first && kind === 'tower') throw conflict('floor_already_cleared');
        }
        const pay = first || kind === 'adventure' ? (first || !firstClear ? rewards : adventureReward(cat, n, false)) : {};
        if (won) {
          const made = await grantRewards(c, cat, req.accountId, pay, `${kind}_win`, `battle:${battleId}`, { stage: n });
          gearOut.push(...made.map((m) => ({ id: Number(m.id), slot: m.slot, quality: m.quality })));
          if (pay.exp) {
            const exp = Number((await c.query('UPDATE characters SET exp=exp+$2 WHERE account_id=$1 RETURNING exp', [req.accountId, pay.exp])).rows[0].exp);
            await c.query('UPDATE characters SET level=GREATEST(level,$2) WHERE account_id=$1', [req.accountId, levelFromExp(exp)]);
          }
        }
        const tp = teamPower(cat, team.members);
        await c.query('UPDATE characters SET best_team_power=GREATEST(best_team_power,$2) WHERE account_id=$1', [req.accountId, tp]);
        await c.query('INSERT INTO battles (id, account_id, mode, target, seed, team, config_version, engine_version, winner, rounds, rewards, first_clear) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
          [battleId, req.accountId, kind, n, seed, JSON.stringify(team.members), cat.balance.version, ENGINE_VERSION, result.winner, result.rounds, JSON.stringify(won ? pay : {}), first]);
        Object.assign(rewards, {}); rewards.__first = first ? 1 : 0;
        Object.keys(rewards).forEach((k) => { if (k !== '__first' && !(k in pay)) delete rewards[k]; });
        for (const k of Object.keys(pay)) rewards[k] = pay[k];
      });
      const first = rewards.__first === 1; delete rewards.__first;
      const after = await character(d.pool, req.accountId);
      if (first) await d.redis.zadd(kind === 'adventure' ? 'lb:stage' : 'lb:tower', n, String(after.uid));
      await d.redis.zadd('lb:power', Number(after.best_team_power), String(after.uid));
      return { battleId, won, winner: result.winner, rounds: result.rounds, reason: result.reason, firstClear: first, rewards: won ? rewards : {}, equipment: gearOut, units: result.units, log: result.log,
        hpShare: result.hpShare, wallet: await balances(d.pool, req.accountId), highest: kind === 'adventure' ? after.highest_stage : after.highest_floor, level: after.level };
    }));
  fight('adventure'); fight('tower');

  // reconnect: replay a stored battle by id (re-simulated from the stored seed + team + config version)
  app.get<{ Params: { id: string } }>('/battles/:id', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT * FROM battles WHERE id=$1 AND account_id=$2', [req.params.id, req.accountId]).catch(() => ({ rowCount: 0, rows: [] }));
    if (!r.rowCount) throw notFound('battle_not_found');
    const b = r.rows[0];
    const enemies = generateEnemies(cat, b.mode, b.target, b.config_version).enemies.map((e) => ({ slot: e.slot, pet: e.pet }));
    const res = await d.battles.run(b.team, enemies, Number(b.seed));
    return { battleId: b.id, mode: b.mode, n: b.target, winner: b.winner, rewards: b.rewards, firstClear: b.first_clear, units: res.units, log: res.log, replayMatches: res.winner === b.winner };
  });
}
