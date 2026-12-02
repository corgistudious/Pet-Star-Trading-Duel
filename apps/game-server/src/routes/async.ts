import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { academyCost, arenaDelta, arenaSeason, bossPeriod, expeditionReward, petStats, Rng, type PetInstance } from '@dctc/game-rules';
import { ENGINE_VERSION, teamPower, type TeamMember } from '@dctc/battle-engine';
import { idempotent, type Deps } from '../app.js';
import { balances, change, tx } from '../db.js';
import { bad, conflict, notFound } from '../errors.js';
import { grantRewards } from '../gear.js';
import { randomSeed } from '../security.js';
import { loadTeam } from '../teams.js';
import { character, type PetRow } from './common.js';

/** Asynchronous systems: nobody has to be online at the same time, nothing is polled, everything is timestamp-based. */
export async function asyncRoutes(app: FastifyInstance, d: Deps) {
  const cat = d.cat; const B = cat.balance;
  const today = () => bossPeriod(cat, Date.now());

  // ======================= Boss thế giới =======================
  const bossUnit = (): TeamMember[] => {
    const w = B.worldBoss;
    // low defence so every team contributes; huge HP so one fight never ends it; fixed attack so weak teams still survive a few rounds
    const pet: PetInstance = { formId: w.formId, quality: w.quality, aptitude: w.aptitude, talents: [], level: w.level, stars: 1, enhance: 0, awakened: false, skillLevel: 1 };
    const s = petStats(cat, pet);
    return [{ slot: 2, pet: { ...pet, equipmentStats: { hp: 1_000_000_000, atk: w.bossAtk - s.atk, def: w.bossDef - s.def } } }];
  };
  const ensureBoss = async (id: string) => {
    await d.pool.query('INSERT INTO world_boss (id, form_id, max_hp, hp) VALUES ($1,$2,$3,$3) ON CONFLICT DO NOTHING', [id, B.worldBoss.formId, B.worldBoss.hp]);
    return (await d.pool.query('SELECT * FROM world_boss WHERE id=$1', [id])).rows[0];
  };
  app.get('/boss', { preHandler: app.auth }, async (req) => {
    const id = today(); const boss = await ensureBoss(id);
    const me = (await d.pool.query('SELECT damage, attempts FROM boss_damage WHERE boss_id=$1 AND account_id=$2', [id, req.accountId])).rows[0];
    const ch = await character(d.pool, req.accountId);
    const rank = await d.redis.zrevrank(`lb:boss:${id}`, String(ch.uid));
    const top = await d.redis.zrevrange(`lb:boss:${id}`, 0, 9, 'WITHSCORES');
    return { id, formId: boss.form_id, name: cat.forms.get(boss.form_id)!.name, hp: Number(boss.hp), maxHp: Number(boss.max_hp), killed: boss.killed_by != null,
      myDamage: Number(me?.damage ?? 0), attemptsLeft: B.worldBoss.attemptsPerDay - (me?.attempts ?? 0), rank: rank == null ? null : rank + 1,
      top: Array.from({ length: top.length / 2 }, (_, i) => ({ uid: Number(top[2 * i]), damage: Number(top[2 * i + 1]) })), rankRewards: B.worldBoss.rank };
  });
  app.post('/boss/attack', { preHandler: app.auth }, async (req) => idempotent(d, req, 'boss.attack', async () => {
    await app.limit(`battle:${req.accountId}`, d.limits!.battlesPerMinute!, 60);
    const id = today(); const boss = await ensureBoss(id);
    if (Number(boss.hp) <= 0) throw conflict('boss_defeated');
    // reserve an attempt atomically before fighting (the daily cap cannot be exceeded by parallel requests)
    const slot = await d.pool.query(`INSERT INTO boss_damage (boss_id, account_id, attempts) VALUES ($1,$2,1)
      ON CONFLICT (boss_id, account_id) DO UPDATE SET attempts = boss_damage.attempts + 1 WHERE boss_damage.attempts < $3 RETURNING attempts`, [id, req.accountId, B.worldBoss.attemptsPerDay]);
    if (!slot.rowCount) throw conflict('boss_no_attempts');
    let team;
    try { team = await loadTeam(d.pool, cat, req.accountId, 'boss').catch(() => loadTeam(d.pool, cat, req.accountId, 'adventure')); }
    catch (e) { await d.pool.query('UPDATE boss_damage SET attempts=attempts-1 WHERE boss_id=$1 AND account_id=$2', [id, req.accountId]); throw e; }
    const seed = randomSeed();
    const res = await d.battles.run(team.members, bossUnit(), seed);
    const raw = res.damageDealt[0];
    const out = await tx(d.pool, async (c) => {
      // single atomic decrement: HP never goes negative and only the request that reaches 0 gets the kill
      const u = await c.query(`UPDATE world_boss w SET hp = GREATEST(0, w.hp - $2) FROM (SELECT hp AS old FROM world_boss WHERE id=$1 FOR UPDATE) o
        WHERE w.id=$1 AND w.hp > 0 RETURNING w.hp, o.old`, [id, raw]);
      const counted = u.rowCount ? Math.min(raw, Number(u.rows[0].old)) : 0;   // damage beyond the remaining HP is not counted
      let killed = false;
      if (u.rowCount && Number(u.rows[0].hp) === 0) killed = (await c.query('UPDATE world_boss SET killed_by=$2, killed_at=now() WHERE id=$1 AND killed_by IS NULL', [id, req.accountId])).rowCount === 1;
      await c.query('UPDATE boss_damage SET damage = damage + $3, last_at=now() WHERE boss_id=$1 AND account_id=$2', [id, req.accountId, counted]);
      const per = Math.floor(counted / B.worldBoss.damageUnit);
      const reward: Record<string, number> = { ...B.worldBoss.participation };
      for (const [k, v] of Object.entries(B.worldBoss.perDamageUnit)) reward[k] = (reward[k] ?? 0) + Math.min(B.worldBoss.perDamageUnitCap[k] ?? Infinity, v * per);
      if (killed) for (const [k, v] of Object.entries(B.worldBoss.kill)) reward[k] = (reward[k] ?? 0) + v;
      const ref = `boss:${id}:${req.accountId}:${slot.rows[0].attempts}`;
      const made = await grantRewards(c, cat, req.accountId, reward, 'world_boss', ref);
      return { counted, killed, reward, equipment: made.map((m) => ({ id: Number(m.id), slot: m.slot, quality: m.quality })) };
    });
    const ch = await character(d.pool, req.accountId);
    if (out.counted > 0) { await d.redis.zincrby(`lb:boss:${id}`, out.counted, String(ch.uid)); await d.redis.expire(`lb:boss:${id}`, 14 * 86400); await d.redis.zincrby('lb:boss_total', out.counted, String(ch.uid)); }
    return { damage: out.counted, killed: out.killed, rewards: out.reward, equipment: out.equipment, units: res.units, log: res.log, wallet: await balances(d.pool, req.accountId) };
  }));
  // rank rewards for a finished day (claim once; computed from PostgreSQL, not Redis)
  app.post<{ Body: { bossId: string } }>('/boss/claim-rank', { preHandler: app.auth, schema: { body: { type: 'object', required: ['bossId'], properties: { bossId: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } } } } },
    async (req) => tx(d.pool, async (c) => {
      if (req.body.bossId >= today()) throw conflict('boss_not_finished');
      const me = await c.query('SELECT damage FROM boss_damage WHERE boss_id=$1 AND account_id=$2 AND damage > 0', [req.body.bossId, req.accountId]);
      if (!me.rowCount) throw notFound('no_boss_damage');
      const rank = Number((await c.query('SELECT count(*)::int + 1 AS r FROM boss_damage WHERE boss_id=$1 AND damage > $2', [req.body.bossId, me.rows[0].damage])).rows[0].r);
      const tier = B.worldBoss.rank.find((t) => rank <= t.top);
      if (!tier) throw conflict('no_rank_reward');
      const claim = await c.query("INSERT INTO boss_claims (boss_id, account_id, kind) VALUES ($1,$2,'rank') ON CONFLICT DO NOTHING", [req.body.bossId, req.accountId]);
      if (!claim.rowCount) throw conflict('already_claimed');
      await grantRewards(c, cat, req.accountId, tier.items, 'world_boss_rank', `bossrank:${req.body.bossId}:${req.accountId}`);
      return { rank, rewards: tier.items, wallet: await balances(c, req.accountId) };
    }));

  // ======================= Đấu trường (snapshot PvP) =======================
  const season = () => arenaSeason(cat, Date.now());
  const profile = async (accountId: number) => {
    const s = season();
    await d.pool.query('INSERT INTO arena_profiles (account_id, rating, season) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [accountId, B.arena.startRating, s]);
    let p = (await d.pool.query('SELECT * FROM arena_profiles WHERE account_id=$1', [accountId])).rows[0];
    if (p.season !== s) {   // lazy season rollover: reward the old season once, soft-reset rating
      await tx(d.pool, async (c) => {
        const cur = (await c.query('SELECT * FROM arena_profiles WHERE account_id=$1 FOR UPDATE', [accountId])).rows[0];
        if (cur.season === s) return;
        const tier = B.arena.seasonRewards.find((t) => cur.rating >= t.minRating)!;
        if (cur.wins + cur.losses > 0) await grantRewards(c, cat, accountId, tier.items, 'arena_season', `arena_season:${cur.season}:${accountId}`);
        await c.query('UPDATE arena_profiles SET season=$2, rating=$3, wins=0, losses=0 WHERE account_id=$1', [accountId, s, Math.round(B.arena.startRating + (cur.rating - B.arena.startRating) / 2)]);
      });
      p = (await d.pool.query('SELECT * FROM arena_profiles WHERE account_id=$1', [accountId])).rows[0];
    }
    return p;
  };
  app.post('/arena/defense', { preHandler: app.auth }, async (req) => {
    const team = await loadTeam(d.pool, cat, req.accountId, 'arena_defense');
    await profile(req.accountId);
    const power = teamPower(cat, team.members);
    await d.pool.query('UPDATE arena_profiles SET defense=$2, defense_power=$3 WHERE account_id=$1', [req.accountId, JSON.stringify(team.members), power]);
    return { saved: true, power };
  });
  app.get('/arena', { preHandler: app.auth }, async (req) => {
    const p = await profile(req.accountId);
    const used = p.attacks_day && new Date(p.attacks_day).toISOString().slice(0, 10) === today() ? p.attacks_used : 0;
    const opp = (await d.pool.query(`SELECT a.account_id, a.rating, a.defense_power, c.uid, c.name FROM arena_profiles a JOIN characters c USING (account_id)
      WHERE a.season=$1 AND a.defense IS NOT NULL AND a.account_id<>$2 AND a.rating BETWEEN $3 AND $4 ORDER BY abs(a.rating - $5) LIMIT 30`,
      [p.season, req.accountId, p.rating - B.arena.opponentRange, p.rating + B.arena.opponentRange, p.rating])).rows;
    const rng = new Rng(randomSeed());
    const pick = opp.sort(() => rng.next() - 0.5).slice(0, 3);
    await d.redis.set(`arena:offer:${req.accountId}`, JSON.stringify(pick.map((o) => Number(o.account_id))), 'EX', 900);   // attacks only on offered opponents
    const history = (await d.pool.query('SELECT id, attacker, defender, winner, delta, created_at FROM arena_battles WHERE attacker=$1 OR defender=$1 ORDER BY created_at DESC LIMIT 20', [req.accountId])).rows;
    return { rating: p.rating, season: p.season, wins: p.wins, losses: p.losses, attacksLeft: B.arena.attacksPerDay - used, hasDefense: p.defense != null,
      opponents: pick.map((o) => ({ uid: Number(o.uid), name: o.name, rating: o.rating, power: Number(o.defense_power) })),
      history: history.map((h) => ({ id: h.id, attacked: Number(h.attacker) === req.accountId, won: (Number(h.attacker) === req.accountId) === (h.winner === 0), delta: h.delta, at: h.created_at })) };
  });
  app.post<{ Body: { uid: number } }>('/arena/attack', { preHandler: app.auth, schema: { body: { type: 'object', required: ['uid'], properties: { uid: { type: 'integer' } } } } },
    async (req) => idempotent(d, req, 'arena.attack', async () => {
      await app.limit(`battle:${req.accountId}`, d.limits!.battlesPerMinute!, 60);
      const target = (await d.pool.query('SELECT account_id FROM characters WHERE uid=$1', [req.body.uid])).rows[0];
      if (!target) throw notFound('player_not_found');
      const defId = Number(target.account_id);
      const offered: number[] = JSON.parse((await d.redis.get(`arena:offer:${req.accountId}`)) ?? '[]');
      if (!offered.includes(defId)) throw conflict('arena_opponent_not_offered');   // no picking weak friends to farm
      const me = await profile(req.accountId);
      const day = today();
      const take = await d.pool.query(`UPDATE arena_profiles SET attacks_used = CASE WHEN attacks_day = $2::date THEN attacks_used + 1 ELSE 1 END, attacks_day = $2::date
        WHERE account_id=$1 AND (attacks_day IS DISTINCT FROM $2::date OR attacks_used < $3) RETURNING attacks_used`, [req.accountId, day, B.arena.attacksPerDay]);
      if (!take.rowCount) throw conflict('arena_no_attacks');
      const def = (await d.pool.query('SELECT * FROM arena_profiles WHERE account_id=$1', [defId])).rows[0];
      if (!def?.defense) throw conflict('arena_opponent_unavailable');
      const team = await loadTeam(d.pool, cat, req.accountId, 'arena_attack').catch(() => loadTeam(d.pool, cat, req.accountId, 'adventure'));
      const seed = randomSeed();
      const res = await d.battles.run(team.members, def.defense, seed);
      const won = res.winner === 0;
      const delta = arenaDelta(cat, me.rating, def.rating, won);
      const id = randomUUID();
      await tx(d.pool, async (c) => {
        await c.query('UPDATE arena_profiles SET rating = GREATEST(0, rating + $2), wins = wins + $3, losses = losses + $4 WHERE account_id=$1', [req.accountId, delta, won ? 1 : 0, won ? 0 : 1]);
        await c.query('UPDATE arena_profiles SET rating = GREATEST(0, rating - $2) WHERE account_id=$1 AND season=$3', [defId, Math.round(delta * B.arena.defenderShare / 100), me.season]);
        await c.query('INSERT INTO arena_battles (id, attacker, defender, seed, attack_team, defense_team, winner, delta, engine_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [id, req.accountId, defId, seed, JSON.stringify(team.members), JSON.stringify(def.defense), res.winner, delta, ENGINE_VERSION]);
        await grantRewards(c, cat, req.accountId, won ? B.arena.win : B.arena.loss, 'arena_battle', `arena:${id}`);
      });
      const after = (await d.pool.query('SELECT rating FROM arena_profiles WHERE account_id=$1', [req.accountId])).rows[0];
      const ch = await character(d.pool, req.accountId);
      await d.redis.zadd(`lb:arena:${me.season}`, after.rating, String(ch.uid));
      await d.redis.del(`arena:offer:${req.accountId}`);
      return { battleId: id, won, delta, rating: after.rating, rewards: won ? B.arena.win : B.arena.loss, units: res.units, log: res.log, wallet: await balances(d.pool, req.accountId) };
    }));

  // ======================= Thám hiểm bí cảnh =======================
  app.get('/expeditions', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT * FROM expeditions WHERE account_id=$1 AND claimed_at IS NULL ORDER BY id', [req.accountId]);
    return { now: new Date().toISOString(), durations: B.expedition.durations, maxActive: B.expedition.maxActive, maxPets: B.expedition.maxPets,
      active: r.rows.map((e) => ({ id: Number(e.id), petIds: e.pet_ids.map(Number), hours: e.hours, reward: e.reward, startedAt: e.started_at, endsAt: e.ends_at, ready: new Date(e.ends_at) <= new Date() })) };
  });
  app.post<{ Body: { petIds: number[]; hours: number } }>('/expeditions', { preHandler: app.auth, schema: { body: { type: 'object', required: ['petIds', 'hours'], properties: { petIds: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'integer' } }, hours: { enum: B.expedition.durations } } } } },
    async (req) => idempotent(d, req, 'expedition.start', () => tx(d.pool, async (c) => {
      const ids = [...new Set(req.body.petIds)];
      await c.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [req.accountId]);   // serialise per account
      const active = (await c.query('SELECT pet_ids FROM expeditions WHERE account_id=$1 AND claimed_at IS NULL', [req.accountId])).rows;
      if (active.length >= B.expedition.maxActive) throw conflict('expedition_full');
      if (active.some((e) => e.pet_ids.map(Number).some((p: number) => ids.includes(p)))) throw conflict('pet_on_expedition');
      const own = await c.query('SELECT count(*)::int AS n FROM pets WHERE id = ANY($1) AND account_id=$2 AND deleted_at IS NULL', [ids, req.accountId]);
      if (own.rows[0].n !== ids.length) throw notFound('pet_not_found');
      const reward = expeditionReward(cat, req.body.hours, ids.length, new Rng(randomSeed()));
      const r = await c.query("INSERT INTO expeditions (account_id, pet_ids, hours, reward, ends_at) VALUES ($1,$2,$3::smallint,$4, now() + make_interval(hours => $3::int)) RETURNING id, ends_at", [req.accountId, ids, req.body.hours, JSON.stringify(reward)]);
      return { id: Number(r.rows[0].id), endsAt: r.rows[0].ends_at, reward };
    })));
  app.post<{ Params: { id: string } }>('/expeditions/:id/claim', { preHandler: app.auth }, async (req) => tx(d.pool, async (c) => {
    const r = await c.query('UPDATE expeditions SET claimed_at=now() WHERE id=$1 AND account_id=$2 AND claimed_at IS NULL AND ends_at <= now() RETURNING reward', [Number(req.params.id), req.accountId]);
    if (!r.rowCount) throw conflict('expedition_not_ready');
    await grantRewards(c, cat, req.accountId, r.rows[0].reward, 'expedition', `exp:${req.params.id}`);
    return { rewards: r.rows[0].reward, wallet: await balances(c, req.accountId) };
  }));

  // ======================= Vườn thú cưng =======================
  const plotsFor = (level: number) => B.garden.plotsUnlockLevel.filter((l) => level >= l).length;
  app.get('/garden', { preHandler: app.auth }, async (req) => {
    const ch = await character(d.pool, req.accountId);
    const r = await d.pool.query('SELECT * FROM garden_plots WHERE account_id=$1 ORDER BY plot', [req.accountId]);
    return { now: new Date().toISOString(), unlocked: plotsFor(ch.level), unlockLevels: B.garden.plotsUnlockLevel, crops: B.garden.crops,
      plots: r.rows.map((p) => ({ plot: p.plot, crop: p.crop, plantedAt: p.planted_at, readyAt: p.ready_at, watered: p.watered, ready: new Date(p.ready_at) <= new Date() })) };
  });
  app.post<{ Body: { plot: number; crop: string } }>('/garden/plant', { preHandler: app.auth, schema: { body: { type: 'object', required: ['plot', 'crop'], properties: { plot: { type: 'integer', minimum: 1, maximum: 12 }, crop: { type: 'string' } } } } },
    async (req) => idempotent(d, req, 'garden.plant', () => tx(d.pool, async (c) => {
      const crop = B.garden.crops.find((x) => x.id === req.body.crop); if (!crop) throw bad('unknown_crop');
      const ch = await character(c, req.accountId);
      if (req.body.plot > plotsFor(ch.level)) throw conflict('plot_locked');
      const ins = await c.query("INSERT INTO garden_plots (account_id, plot, crop, planted_at, ready_at) VALUES ($1,$2,$3, now(), now() + make_interval(mins => $4)) ON CONFLICT DO NOTHING RETURNING ready_at", [req.accountId, req.body.plot, crop.id, crop.minutes]);
      if (!ins.rowCount) throw conflict('plot_busy');
      for (const [k, v] of Object.entries(crop.cost)) await change(c, req.accountId, k, -v, 'garden_plant', `plant:${req.accountId}:${req.body.plot}:${ins.rows[0].ready_at.toISOString()}:${k}`);
      return { readyAt: ins.rows[0].ready_at, wallet: await balances(c, req.accountId) };
    })));
  app.post<{ Body: { plot: number } }>('/garden/water', { preHandler: app.auth, schema: { body: { type: 'object', required: ['plot'], properties: { plot: { type: 'integer' } } } } }, async (req) => {
    // watering once per crop cuts the remaining time (computed in SQL from server time)
    const r = await d.pool.query(`UPDATE garden_plots SET watered=true, ready_at = now() + (ready_at - now()) * (100 - $3) / 100
      WHERE account_id=$1 AND plot=$2 AND NOT watered AND ready_at > now() RETURNING ready_at`, [req.accountId, req.body.plot, B.garden.waterCutPct]);
    if (!r.rowCount) throw conflict('cannot_water');
    return { readyAt: r.rows[0].ready_at };
  });
  app.post<{ Body: { plot: number } }>('/garden/harvest', { preHandler: app.auth, schema: { body: { type: 'object', required: ['plot'], properties: { plot: { type: 'integer' } } } } }, async (req) => tx(d.pool, async (c) => {
    const r = await c.query('DELETE FROM garden_plots WHERE account_id=$1 AND plot=$2 AND ready_at <= now() RETURNING crop, planted_at', [req.accountId, req.body.plot]);
    if (!r.rowCount) throw conflict('not_ready');
    const crop = B.garden.crops.find((x) => x.id === r.rows[0].crop)!;
    await grantRewards(c, cat, req.accountId, crop.yield, 'garden_harvest', `harvest:${req.accountId}:${req.body.plot}:${r.rows[0].planted_at.toISOString()}`);
    await c.query('UPDATE characters SET charm_social = charm_social + $2 WHERE account_id=$1', [req.accountId, crop.charm]);
    return { rewards: crop.yield, charm: crop.charm, wallet: await balances(c, req.accountId) };
  }));
  app.post<{ Params: { id: string }; Body: { food: number } }>('/pets/:id/feed', { preHandler: app.auth, schema: { body: { type: 'object', required: ['food'], properties: { food: { type: 'integer', minimum: 1, maximum: 200 } } } } },
    async (req) => idempotent(d, req, 'pets.feed', () => tx(d.pool, async (c) => {
      const p = (await c.query('SELECT * FROM pets WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL FOR UPDATE', [Number(req.params.id), req.accountId])).rows[0] as PetRow | undefined;
      if (!p) throw notFound('pet_not_found');
      const room = Math.ceil((B.garden.feed.maxIntimacy - p.intimacy) / B.garden.feed.intimacyPerFood);
      if (room <= 0) throw conflict('intimacy_max');
      const food = Math.min(room, req.body.food);
      await change(c, req.accountId, 'pet_food', -food, 'pet_feed', `feed:${p.id}:${p.intimacy}`);
      const r = await c.query('UPDATE pets SET intimacy = LEAST($3, intimacy + $2) WHERE id=$1 RETURNING intimacy', [p.id, food * B.garden.feed.intimacyPerFood, B.garden.feed.maxIntimacy]);
      return { intimacy: r.rows[0].intimacy, used: food, wallet: await balances(c, req.accountId) };
    })));

  // ======================= Học viện =======================
  app.get('/academy', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT branch, level FROM academy WHERE account_id=$1', [req.accountId]);
    const lv = Object.fromEntries(r.rows.map((x) => [x.branch, x.level]));
    return { maxLevel: B.academy.maxLevel, pctPerLevel: B.academy.pctPerLevel, branches: B.academy.branches.map((b) => ({ id: b, name: B.specialties[b], level: lv[b] ?? 0, bonusPct: (lv[b] ?? 0) * B.academy.pctPerLevel, nextCost: (lv[b] ?? 0) < B.academy.maxLevel ? academyCost(cat, lv[b] ?? 0) : null })) };
  });
  app.post<{ Body: { branch: string } }>('/academy/train', { preHandler: app.auth, schema: { body: { type: 'object', required: ['branch'], properties: { branch: { enum: B.academy.branches } } } } },
    async (req) => idempotent(d, req, 'academy.train', () => tx(d.pool, async (c) => {
      await c.query('INSERT INTO academy (account_id, branch, level) VALUES ($1,$2,0) ON CONFLICT DO NOTHING', [req.accountId, req.body.branch]);
      const cur = (await c.query('SELECT level FROM academy WHERE account_id=$1 AND branch=$2 FOR UPDATE', [req.accountId, req.body.branch])).rows[0].level;
      if (cur >= B.academy.maxLevel) throw conflict('academy_max');
      for (const [k, v] of Object.entries(academyCost(cat, cur))) await change(c, req.accountId, k, -v, 'academy_train', `acad:${req.accountId}:${req.body.branch}:${cur}:${k}`);
      await c.query('UPDATE academy SET level=level+1 WHERE account_id=$1 AND branch=$2', [req.accountId, req.body.branch]);
      return { level: cur + 1, wallet: await balances(c, req.accountId) };
    })));

  // ======================= Kì Thú Bảo Điển: milestones + titles =======================
  app.get('/codex/milestones', { preHandler: app.auth }, async (req) => {
    const n = (await d.pool.query('SELECT count(*)::int AS n FROM codex WHERE account_id=$1', [req.accountId])).rows[0].n;
    const done = new Set((await d.pool.query('SELECT milestone FROM codex_claims WHERE account_id=$1', [req.accountId])).rows.map((r) => r.milestone));
    return { discovered: n, total: cat.forms.size, milestones: B.codex.milestones.map((m) => ({ ...m, reached: n >= m.count, claimed: done.has(m.count) })) };
  });
  app.post<{ Body: { count: number } }>('/codex/claim', { preHandler: app.auth, schema: { body: { type: 'object', required: ['count'], properties: { count: { type: 'integer' } } } } }, async (req) => tx(d.pool, async (c) => {
    const m = B.codex.milestones.find((x) => x.count === req.body.count); if (!m) throw bad('unknown_milestone');
    const n = (await c.query('SELECT count(*)::int AS n FROM codex WHERE account_id=$1', [req.accountId])).rows[0].n;
    if (n < m.count) throw conflict('milestone_not_reached');
    if (!(await c.query('INSERT INTO codex_claims (account_id, milestone) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.accountId, m.count])).rowCount) throw conflict('already_claimed');
    await grantRewards(c, cat, req.accountId, m.items, 'codex_milestone', `codex:${req.accountId}:${m.count}`);
    await c.query('UPDATE characters SET titles = array_append(titles, $2), charm_social = charm_social + 20 WHERE account_id=$1 AND NOT ($2 = ANY(titles))', [req.accountId, m.title]);
    return { rewards: m.items, title: m.title, wallet: await balances(c, req.accountId) };
  }));
}
