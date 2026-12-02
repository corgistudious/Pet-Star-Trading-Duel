import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { BattlePool } from '../src/battlePool.js';
import { loadCatalog } from '../src/catalog.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrate.js';

const ADMIN = process.env.PG_ADMIN_URL ?? 'postgres://dctc:dctc_dev@127.0.0.1:5432/postgres';
const DB = `dctc_test_${process.pid}`;
const URL_ = ADMIN.replace(/\/postgres$/, '/' + DB);
let app: Awaited<ReturnType<typeof buildApp>>; let pool: pg.Pool; let redis: Redis; let battles: BattlePool;
const cat = loadCatalog(new URL('../../../packages/game-config/data', import.meta.url).pathname);

beforeAll(async () => {
  const admin = new pg.Client({ connectionString: ADMIN }); await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${DB}`); await admin.query(`CREATE DATABASE ${DB}`); await admin.end();
  await migrate(URL_, new URL('../../../database/migrations', import.meta.url).pathname);
  pool = createPool(URL_, 10);
  redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', { db: 9 }); await redis.flushdb();
  battles = new BattlePool(2, 50, new URL('../dist/battleWorker.js', import.meta.url), new URL('../../../packages/game-config/data', import.meta.url).pathname);
  app = await buildApp({ pool, redis, cat, battles, jwtSecret: 'test-secret-test-secret-test-secret-123', limits: { registerPerHour: 10_000, loginPerIp10m: 10_000 }, maintenanceCacheMs: 0 });
});
afterAll(async () => { await app.close(); await battles.close(); await pool.end(); await redis.flushdb(); redis.disconnect(); const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`DROP DATABASE IF EXISTS ${DB}`); await a.end(); });

const key = () => 'k-' + randomUUID();
type Res = { statusCode: number; json: () => any };
async function call(method: string, url: string, token?: string, body?: unknown, idem?: string): Promise<Res> {
  return app.inject({ method: method as 'GET', url, payload: body as object, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(idem ? { 'idempotency-key': idem } : {}) } }) as unknown as Res;
}
let n = 0;
async function player(name?: string) {
  const me = ++n;
  const email = `p${process.pid}_${me}@test.vn`;
  const r = await call('POST', '/v1/auth/register', undefined, { email, password: 'matkhau123' });
  expect(r.statusCode, JSON.stringify(r.json())).toBe(200);
  const t = r.json().accessToken as string;
  const ch = await call('POST', '/v1/character', t, { name: name ?? `T${me}x${process.pid % 1000}`, gender: me % 2 ? 'nam' : 'nu' });
  expect(ch.statusCode, JSON.stringify(ch.json())).toBe(200);
  return { t, email, refresh: r.json().refreshToken as string };
}
const ledgerConsistent = async () => (await pool.query('SELECT count(*)::int AS bad FROM wallets w WHERE w.balance <> (SELECT coalesce(sum(delta),0) FROM ledger l WHERE l.account_id=w.account_id AND l.asset=w.asset)')).rows[0].bad;

describe('accounts', () => {
  it('register, login, refresh rotation, reuse detection, logout revokes', async () => {
    const p = await player();
    expect((await call('POST', '/v1/auth/register', undefined, { email: p.email, password: 'matkhau123' })).statusCode).toBe(409);
    expect((await call('POST', '/v1/auth/register', undefined, { email: 'x@y.vn', password: 'short' })).json().error).toBe('weak_password');
    expect((await call('POST', '/v1/auth/login', undefined, { email: p.email, password: 'sai12345' })).json().error).toBe('bad_credentials');
    const r1 = (await call('POST', '/v1/auth/refresh', undefined, { refreshToken: p.refresh })).json();
    expect(r1.accessToken).toBeTruthy();
    expect((await call('POST', '/v1/auth/refresh', undefined, { refreshToken: p.refresh })).json().error).toBe('refresh_reused');   // old token reused
    expect((await call('POST', '/v1/auth/refresh', undefined, { refreshToken: r1.refreshToken })).json().error).toBe('session_revoked'); // whole session killed
    const l = (await call('POST', '/v1/auth/login', undefined, { email: p.email, password: 'matkhau123' })).json();
    expect((await call('GET', '/v1/me', l.accessToken)).statusCode).toBe(200);
    await call('POST', '/v1/auth/logout', l.accessToken);
    expect((await call('GET', '/v1/me', l.accessToken)).json().error).toBe('session_revoked');
    expect((await call('GET', '/v1/me')).statusCode).toBe(401);
  });
  it('character: name rules, unique name, one per account, public profile hides email', async () => {
    const p = await player('Ánh Dương');
    const r = await call('POST', '/v1/auth/register', undefined, { email: `q${process.pid}@t.vn`, password: 'matkhau123' });
    const t = r.json().accessToken;
    expect((await call('POST', '/v1/character', t, { name: 'ánh  dương', gender: 'nu' })).json().error).toBe('name_taken');
    expect((await call('POST', '/v1/character', t, { name: 'admin123', gender: 'nu' })).json().error).toBe('name_inappropriate');
    expect((await call('POST', '/v1/character', t, { name: '<b>x</b>', gender: 'nu' })).json().error).toBe('name_characters');
    expect((await call('POST', '/v1/character', p.t, { name: 'Khác', gender: 'nam' })).json().error).toBe('character_exists');
    const me = (await call('GET', '/v1/me', p.t)).json();
    expect(me.teamSlots).toBe(3);
    expect(me.wallet.ticket_trung_thuong).toBe(3);
    const prof = (await call('GET', `/v1/players/${me.character.uid}`, t)).json();
    expect(JSON.stringify(prof)).not.toContain('@');
  });
});

describe('eggs and pets', () => {
  it('opens eggs server-side: tickets first, then currency; idempotent; insufficient changes nothing', async () => {
    const p = await player();
    const k = key();
    const a = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, k)).json();
    expect(a.results).toHaveLength(3);
    expect(a.wallet.ticket_trung_thuong).toBe(0);
    expect(a.wallet.BEAN).toBe(30000);
    const again = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, k)).json();
    expect(again.replay).toBe(true); expect(again.openId).toBe(a.openId);
    expect((await call('GET', '/v1/pets', p.t)).json().count).toBe(3);
    expect((await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 })).json().error).toBe('idempotency_key_required');
    expect((await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 11 }, key())).statusCode).toBe(400);
    const b = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, key())).json();
    expect(b.wallet.BEAN).toBe(0);
    const fail = await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 1 }, key());
    expect(fail.json().error).toBe('insufficient_bean');
    expect((await call('GET', '/v1/pets', p.t)).json().count).toBe(6);
    expect(await ledgerConsistent()).toBe(0);
    for (const r of [...a.results, ...b.results]) {
      const q = cat.quality.get(r.quality)!;
      expect(r.talents.length).toBeLessThanOrEqual(q.maxTalents);
      expect(r.stars).toBe(1); expect(r.limits.maxStars).toBe(q.maxStars);
    }
  });
  it('concurrent opens cannot overspend', async () => {
    const p = await player();
    const res = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_cao_cap', count: 1 }, key())));
    expect(res.filter((r) => r.statusCode === 200)).toHaveLength(1);   // 300 STAR = exactly one premium egg
    expect((await call('GET', '/v1/me', p.t)).json().wallet.STAR).toBe(0);
    expect(await ledgerConsistent()).toBe(0);
  });
  it('upgrades respect quality limits; lock and team protect decompose; evolution keeps aptitude', async () => {
    const p = await player();
    const pets = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, key())).json().results;
    const id = pets[0].id;
    const lv = (await call('POST', `/v1/pets/${id}/level-up`, p.t, { levels: 5 }, key())).json();
    expect(lv.pet.level).toBe(6);
    await pool.query("UPDATE pets SET quality='trang', stars=3 WHERE id=$1", [id]);
    expect((await call('POST', `/v1/pets/${id}/star-up`, p.t, {}, key())).json().error).toBe('star_cap_reached');
    await pool.query("UPDATE pets SET enhance=10 WHERE id=$1", [id]);
    expect((await call('POST', `/v1/pets/${id}/enhance`, p.t, {}, key())).json().error).toBe('enhance_cap_reached');
    await call('POST', `/v1/pets/${pets[1].id}/lock`, p.t, { locked: true });
    expect((await call('POST', '/v1/pets/decompose', p.t, { petIds: [pets[1].id] }, key())).json().error).toBe('pet_locked');
    await call('PUT', '/v1/teams/adventure', p.t, { slots: [pets[2].id, 0, 0, 0, 0, 0] });
    expect((await call('POST', '/v1/pets/decompose', p.t, { petIds: [pets[2].id] }, key())).json().error).toBe('pet_in_team');
    await pool.query("UPDATE pets SET quality='cam' WHERE id=$1", [id]);
    expect((await call('POST', '/v1/pets/decompose', p.t, { petIds: [id] }, key())).json().error).toBe('confirm_rare_required');
    expect((await call('POST', '/v1/pets/decompose', p.t, { petIds: [id], confirmRare: true }, key())).json().shards).toBeGreaterThan(0);
    // evolution
    const evo = (await pool.query("SELECT id, form_id, aptitude FROM pets WHERE id=$1", [pets[2].id])).rows[0];
    if (cat.forms.get(evo.form_id)!.evolvesTo) {
      await pool.query('UPDATE pets SET level=60, stars=3 WHERE id=$1', [evo.id]);
      await pool.query("UPDATE wallets SET balance=1000000 WHERE asset IN ('BEAN','pet_shard') AND account_id=(SELECT account_id FROM pets WHERE id=$1)", [evo.id]);
      await pool.query("INSERT INTO ledger (account_id, asset, delta, balance_after, reason, ref) SELECT account_id, asset, 1000000 - (SELECT coalesce(sum(delta),0) FROM ledger l WHERE l.account_id=w.account_id AND l.asset=w.asset), 1000000, 'test_fund', 'fund:' || asset FROM wallets w WHERE account_id=(SELECT account_id FROM pets WHERE id=$1) AND asset IN ('BEAN','pet_shard')", [evo.id]);
      const e = (await call('POST', `/v1/pets/${evo.id}/evolve`, p.t, {}, key())).json();
      expect(e.pet.formId).toBe(cat.forms.get(evo.form_id)!.evolvesTo); expect(e.pet.aptitude).toBe(evo.aptitude);
    }
    expect(await ledgerConsistent()).toBe(0);
  });
  it('team: 3 slots at level 1, 4th at Lv 15; unique and owned Pets only', async () => {
    const p = await player(); const q = await player();
    const mine = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, key())).json().results.map((x: { id: number }) => x.id);
    const theirs = (await call('POST', '/v1/eggs/open', q.t, { eggId: 'trung_thuong', count: 1 }, key())).json().results[0].id;
    expect((await call('PUT', '/v1/teams/adventure', p.t, { slots: [mine[0], mine[1], mine[2], 0, 0, 0] })).statusCode).toBe(200);
    expect((await call('PUT', '/v1/teams/adventure', p.t, { slots: [mine[0], 0, 0, mine[1], 0, 0] })).json().error).toBe('slot_locked');
    expect((await call('PUT', '/v1/teams/adventure', p.t, { slots: [mine[0], mine[0], 0, 0, 0, 0] })).json().error).toBe('duplicate_pet');
    expect((await call('PUT', '/v1/teams/adventure', p.t, { slots: [theirs, 0, 0, 0, 0, 0] })).json().error).toBe('pet_not_owned');
    await pool.query("UPDATE characters SET level=15 WHERE account_id=(SELECT account_id FROM pets WHERE id=$1)", [mine[0]]);
    expect((await call('PUT', '/v1/teams/adventure', p.t, { slots: [mine[0], 0, 0, mine[1], 0, 0] })).json().unlocked).toBe(4);
  });
});

describe('battles', () => {
  async function ready() {
    const p = await player();
    const pets = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, key())).json().results.map((x: { id: number }) => x.id);
    await pool.query("UPDATE pets SET quality='tim', level=40, stars=4, aptitude=110 WHERE id = ANY($1)", [pets]);
    await call('PUT', '/v1/teams/adventure', p.t, { slots: [...pets, 0, 0, 0] });
    await call('PUT', '/v1/teams/tower', p.t, { slots: [...pets, 0, 0, 0] });
    return { ...p, pets };
  }
  it('adventure: server-run battle, first clear once, replays allowed, locked stages refused, replay by id', async () => {
    const p = await ready();
    const info = (await call('GET', '/v1/adventure', p.t)).json();
    expect(info.next.n).toBe(1);
    expect((await call('POST', '/v1/adventure/battle', p.t, { n: 3 }, key())).json().error).toBe('stage_locked');
    const b = (await call('POST', '/v1/adventure/battle', p.t, { n: 1 }, key())).json();
    expect(b.won).toBe(true); expect(b.firstClear).toBe(true); expect(b.highest).toBe(1);
    expect(b.log.at(-1)[1]).toBe('end'); expect(b.units.length).toBeGreaterThan(3);
    const again = (await call('POST', '/v1/adventure/battle', p.t, { n: 1 }, key())).json();
    expect(again.firstClear).toBe(false);
    const rep = (await call('GET', `/v1/battles/${b.battleId}`, p.t)).json();
    expect(rep.replayMatches).toBe(true); expect(rep.log).toEqual(b.log);
    expect(await ledgerConsistent()).toBe(0);
  });
  it('stage 10 grants the milestone reward exactly once even with concurrent wins', async () => {
    const p = await ready();
    await pool.query('UPDATE characters SET highest_stage=9 WHERE account_id=(SELECT account_id FROM pets WHERE id=$1)', [p.pets[0]]);
    await pool.query("UPDATE pets SET quality='do', level=80, stars=6, aptitude=125 WHERE id = ANY($1)", [p.pets]);
    const res = await Promise.all([1, 2, 3].map(() => call('POST', '/v1/adventure/battle', p.t, { n: 10 }, key())));
    const firsts = res.map((r) => r.json()).filter((j) => j.firstClear);
    expect(firsts).toHaveLength(1);
    const star = (await pool.query("SELECT count(*)::int AS n FROM ledger WHERE reason='adventure_win' AND asset='STAR' AND account_id=(SELECT account_id FROM pets WHERE id=$1)", [p.pets[0]])).rows[0].n;
    expect(star).toBe(1);
    expect(await ledgerConsistent()).toBe(0);
  });
  it('tower: only the next floor; defeat keeps progress; leaderboard updated', async () => {
    const p = await ready();
    expect((await call('POST', '/v1/tower/battle', p.t, { n: 2 }, key())).json().error).toBe('floor_locked');
    const w = (await call('POST', '/v1/tower/battle', p.t, { n: 1 }, key())).json();
    expect(w.won).toBe(true); expect(w.highest).toBe(1);
    const tower = (await call('GET', '/v1/tower', p.t)).json();
    expect(tower.highest).toBe(1); expect(tower.rank).toBeGreaterThanOrEqual(1);
    await pool.query("UPDATE pets SET quality='trang', level=1, stars=1, aptitude=50 WHERE id = ANY($1)", [p.pets]);
    await pool.query('UPDATE characters SET highest_floor=300 WHERE account_id=(SELECT account_id FROM pets WHERE id=$1)', [p.pets[0]]);
    const l = (await call('POST', '/v1/tower/battle', p.t, { n: 301 }, key())).json();
    expect(l.won).toBe(false); expect(l.highest).toBe(300); expect(l.rewards).toEqual({});
    const lb = (await call('GET', '/v1/leaderboards/tower', p.t)).json();
    expect(lb.rows.length).toBeGreaterThan(0);
  });
});

describe('idle and community', () => {
  it('idle income is capped at 12 h and claimed once', async () => {
    const p = await player();
    const acc = (await pool.query("SELECT account_id FROM characters ORDER BY created_at DESC LIMIT 1")).rows[0].account_id;
    await pool.query("UPDATE characters SET idle_claimed_at=now() - interval '30 hours' WHERE account_id=$1", [acc]);
    const r = (await call('POST', '/v1/idle/claim', p.t, {}, key())).json();
    expect(r.minutes).toBe(720);
    expect((await call('POST', '/v1/idle/claim', p.t, {}, key())).json().error).toBe('nothing_to_claim');
  });
  it('follow, like once per day, charm and leaderboard; no self-like', async () => {
    const a = await player(); const b = await player();
    const buid = (await call('GET', '/v1/me', b.t)).json().character.uid;
    const auid = (await call('GET', '/v1/me', a.t)).json().character.uid;
    expect((await call('POST', `/v1/follows/${buid}`, a.t)).json().following).toBe(true);
    await call('POST', `/v1/follows/${buid}`, a.t);
    expect((await call('GET', `/v1/players/${buid}`, a.t)).json().followers).toBe(1);
    expect((await call('POST', `/v1/likes/${buid}`, a.t)).json().liked).toBe(true);
    expect((await call('POST', `/v1/likes/${buid}`, a.t)).json().error).toBe('already_liked_today');
    expect((await call('POST', `/v1/likes/${auid}`, a.t)).json().error).toBe('cannot_like_self');
    await call('DELETE', `/v1/follows/${buid}`, a.t); await call('POST', `/v1/follows/${buid}`, a.t);
    const prof = (await call('GET', `/v1/players/${buid}`, a.t)).json();
    expect(prof.followers).toBe(1);
    expect((await call('GET', '/v1/players/search?q=' + buid, a.t)).json().players[0].uid).toBe(buid);
    const lb = (await call('GET', '/v1/leaderboards/charm', a.t)).json();
    expect(lb.rows.some((r: { uid: number }) => r.uid === buid)).toBe(true);
  });
  it('public config publishes odds that sum to 100%', async () => {
    const c = (await call('GET', '/v1/config')).json();
    for (const e of c.eggs) expect(Object.values(e.quality as Record<string, number>).reduce((s, v) => s + v, 0)).toBe(1_000_000);
  });
});

describe('abuse limits', () => {
  it('rate limits per account answer 429 with Retry-After', async () => {
    const p = await player();
    let last: Res | undefined;
    for (let i = 0; i < 130; i++) last = await call('GET', '/v1/me', p.t);
    expect(last!.statusCode).toBe(429);
  });
});

describe('equipment and refining', () => {
  const give = async (email: string, items: Record<string, number>) => {
    const { grant, tx } = await import('../src/db.js');
    const id = (await pool.query('SELECT id FROM accounts WHERE email=$1', [email])).rows[0].id;
    await tx(pool, (c) => grant(c, Number(id), items, 'test_grant', 'test:' + randomUUID()));
    return Number(id);
  };
  const item = async (accountId: number, quality: string, slot = 'vu_khi') =>
    Number((await pool.query(`INSERT INTO equipment (account_id, slot, quality, main, subs, source) VALUES ($1,$2,$3,'{"stat":"atk","value":256}','[]','test') RETURNING id`, [accountId, slot, quality])).rows[0].id);

  it('milestone stage 10 drops a real item; equip / swap / unequip changes Pet power; ownership enforced', async () => {
    const p = await player();
    const pets = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, key())).json().results.map((x: { id: number }) => x.id);
    await pool.query("UPDATE pets SET quality='do', level=80, stars=6, aptitude=125 WHERE id = ANY($1)", [pets]);
    await call('PUT', '/v1/teams/adventure', p.t, { slots: [...pets, 0, 0, 0] });
    const acc = await give(p.email, {});
    await pool.query('UPDATE characters SET highest_stage=9 WHERE account_id=$1', [acc]);
    const b = (await call('POST', '/v1/adventure/battle', p.t, { n: 10 }, key())).json();
    expect(b.won).toBe(true); expect(b.equipment).toHaveLength(1); expect(b.equipment[0].quality).toBe('luc');
    const bag = (await call('GET', '/v1/equipment', p.t)).json();
    expect(bag.total).toBe(1);
    const before = (await call('GET', `/v1/pets/${pets[0]}`, p.t)).json().power;
    const w1 = await item(acc, 'cam'); const w2 = await item(acc, 'do');
    expect((await call('POST', `/v1/equipment/${w1}/equip`, p.t, { petId: pets[0] })).statusCode).toBe(200);
    const mid = (await call('GET', `/v1/pets/${pets[0]}`, p.t)).json();
    expect(mid.power).toBeGreaterThan(before); expect(mid.equipment).toHaveLength(1);
    await call('POST', `/v1/equipment/${w2}/equip`, p.t, { petId: pets[0] });   // same slot: swaps w1 back to the bag
    const after = (await call('GET', `/v1/pets/${pets[0]}`, p.t)).json();
    expect(after.equipment.map((e: { id: number }) => e.id)).toEqual([w2]);
    expect((await call('GET', '/v1/equipment?free=true&slot=vu_khi', p.t)).json().items.map((e: { id: number }) => e.id)).toContain(w1);
    const other = await player();
    expect((await call('POST', `/v1/equipment/${w1}/equip`, other.t, { petId: pets[0] })).statusCode).toBe(404);
    expect((await call('POST', `/v1/equipment/decompose`, p.t, { ids: [w2] }, key())).json().error).toBe('equipment_equipped');
    await call('POST', `/v1/equipment/${w2}/unequip`, p.t);
    expect((await call('GET', `/v1/pets/${pets[0]}`, p.t)).json().equipment).toHaveLength(0);
  });

  it('refine Đỏ→Vàng: shown chance = used chance, failure keeps the item and adds luck, pity guarantees success, idempotent', async () => {
    const p = await player();
    const acc = await give(p.email, { refine_stone: 500, BEAN: 20_000_000 });
    const id = await item(acc, 'do');
    expect((await call('POST', `/v1/equipment/${await item(acc, 'cam')}/refine`, p.t, {}, key())).json().error).toBe('not_refinable');
    let attempts = 0; let quality = 'do'; let lastChance = 0;
    while (quality === 'do' && attempts < 20) {
      const view = (await call('GET', '/v1/equipment?slot=vu_khi', p.t)).json().items.find((e: { id: number }) => e.id === id);
      const k = key();
      const [r1, r2] = await Promise.all([call('POST', `/v1/equipment/${id}/refine`, p.t, { expectedChancePpm: view.refine.chancePpm }, k), call('POST', `/v1/equipment/${id}/refine`, p.t, { expectedChancePpm: view.refine.chancePpm }, k)]);
      const a = r1.json(); const b2 = r2.json();
      const done = [a, b2].filter((x) => x.success !== undefined);
      expect(done.length).toBeGreaterThanOrEqual(1);                         // the duplicate is either a replay or 'request_in_progress'
      for (const x of [a, b2]) if (x.success === undefined) expect(x.error).toBe('request_in_progress');
      expect(done[0].chancePpm).toBe(view.refine.chancePpm);
      if (done.length === 2) expect(done[1].success).toBe(done[0].success);
      lastChance = view.refine.chancePpm; attempts++;
      quality = (await pool.query('SELECT quality FROM equipment WHERE id=$1', [id])).rows[0].quality;
    }
    expect(quality).toBe('vang');
    expect(attempts).toBeLessThanOrEqual(13);   // pity at 12 fails
    const logs = (await pool.query('SELECT count(*)::int AS n FROM refine_log WHERE equipment_id=$1', [id])).rows[0].n;
    expect(logs).toBe(attempts);                 // concurrent duplicates did not attempt twice
    const spent = (await pool.query("SELECT -sum(delta)::int AS s FROM ledger WHERE account_id=$1 AND asset='refine_stone' AND reason='equipment_refine'", [acc])).rows[0].s;
    expect(spent).toBe(5 * attempts);
    expect(lastChance).toBeGreaterThan(0);
    expect((await call('POST', `/v1/equipment/${id}/refine`, p.t, { expectedChancePpm: 1 }, key())).json().error).toBe('refine_chance_changed');
    expect(await ledgerConsistent()).toBe(0);
  });

  it('craft from shards needs enough shards; decompose returns materials once', async () => {
    const p = await player();
    const acc = await give(p.email, { equip_shard_cam: 35 });
    const c1 = (await call('POST', '/v1/equipment/craft', p.t, { shard: 'equip_shard_cam' }, key())).json();
    expect(c1.item.quality).toBe('cam');
    expect((await call('POST', '/v1/equipment/craft', p.t, { shard: 'equip_shard_cam' }, key())).json().error).toBe('insufficient_equip_shard_cam');
    const k = key();
    const d1 = (await call('POST', '/v1/equipment/decompose', p.t, { ids: [c1.item.id] }, k)).json();
    const d2 = (await call('POST', '/v1/equipment/decompose', p.t, { ids: [c1.item.id] }, k)).json();
    expect(d1.gained).toEqual({ equip_shard_cam: 3 }); expect(d2.gained).toEqual(d1.gained); expect(d2.replay).toBe(true);
    expect((await call('GET', '/v1/equipment', p.t)).json().total).toBe(0);
    void acc; expect(await ledgerConsistent()).toBe(0);
  });
});

describe('async systems', () => {
  const acct = async (email: string) => Number((await pool.query('SELECT id FROM accounts WHERE email=$1', [email])).rows[0].id);
  const giveA = async (accountId: number, items: Record<string, number>) => { const { grant, tx } = await import('../src/db.js'); await tx(pool, (c) => grant(c, accountId, items, 'test_grant', 'test:' + randomUUID())); };
  async function strong() {
    const p = await player();
    const pets = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 3 }, key())).json().results.map((x: { id: number }) => x.id);
    await pool.query("UPDATE pets SET quality='do', level=80, stars=6, aptitude=125 WHERE id = ANY($1)", [pets]);
    for (const m of ['adventure', 'boss', 'arena_attack', 'arena_defense']) await call('PUT', `/v1/teams/${m}`, p.t, { slots: [...pets, 0, 0, 0] });
    return { ...p, pets, id: await acct(p.email) };
  }

  it('world boss: daily attempt cap holds under parallel requests; HP never negative; exactly one kill reward; rank reward once', async () => {
    const p = await strong();
    const info = (await call('GET', '/v1/boss', p.t)).json();
    expect(info.attemptsLeft).toBe(5);
    const rs = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/v1/boss/attack', p.t, {}, key())));
    const ok = rs.filter((r) => r.statusCode === 200).map((r) => r.json());
    expect(ok).toHaveLength(5);
    expect(rs.filter((r) => r.statusCode !== 200).every((r) => r.json().error === 'boss_no_attempts')).toBe(true);
    const sum = ok.reduce((s, r) => s + r.damage, 0);
    const after = (await call('GET', '/v1/boss', p.t)).json();
    expect(after.myDamage).toBe(sum); expect(after.maxHp - after.hp).toBe(sum); expect(after.attemptsLeft).toBe(0);
    // nearly dead boss + several attackers at once
    await pool.query('UPDATE world_boss SET hp=1000 WHERE id=$1', [info.id]);
    const others = await Promise.all([strong(), strong(), strong()]);
    const kills = await Promise.all(others.map((o) => call('POST', '/v1/boss/attack', o.t, {}, key())));
    const res = kills.map((k) => k.json());
    const boss = (await pool.query('SELECT hp, killed_by FROM world_boss WHERE id=$1', [info.id])).rows[0];
    expect(Number(boss.hp)).toBe(0);
    expect(res.filter((r) => r.killed === true)).toHaveLength(1);
    expect(res.reduce((s, r) => s + (r.damage ?? 0), 0)).toBe(1000);   // damage past 0 is not counted
    expect((await call('POST', '/v1/boss/attack', others[0].t, {}, key())).json().error).toBe('boss_defeated');
    // rank reward for a finished day
    await pool.query("INSERT INTO world_boss (id, form_id, max_hp, hp) VALUES ('2020-01-01','pet_dv_nebulon',100,0) ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO boss_damage (boss_id, account_id, damage, attempts) VALUES ('2020-01-01',$1,500,1)", [p.id]);
    const c1 = (await call('POST', '/v1/boss/claim-rank', p.t, { bossId: '2020-01-01' })).json();
    expect(c1.rank).toBe(1); expect(c1.rewards.STAR).toBe(500);
    expect((await call('POST', '/v1/boss/claim-rank', p.t, { bossId: '2020-01-01' })).json().error).toBe('already_claimed');
    expect(await ledgerConsistent()).toBe(0);
  });

  it('arena: snapshot defense, only offered opponents, rating moves both sides, daily cap', async () => {
    const a = await strong(); const b = await strong();
    expect((await call('POST', '/v1/arena/defense', b.t)).json().saved).toBe(true);
    await call('POST', '/v1/arena/defense', a.t);
    const view = (await call('GET', '/v1/arena', a.t)).json();
    expect(view.attacksLeft).toBe(10);
    const opp = view.opponents.find((o: { uid: number }) => o.uid);
    expect(opp).toBeTruthy();
    const stranger = await strong();
    expect((await call('POST', '/v1/arena/attack', a.t, { uid: Number((await pool.query('SELECT uid FROM characters WHERE account_id=$1', [stranger.id])).rows[0].uid) }, key())).json().error).toBe('arena_opponent_not_offered');
    const defBefore = (await pool.query('SELECT rating FROM arena_profiles WHERE account_id=(SELECT account_id FROM characters WHERE uid=$1)', [opp.uid])).rows[0].rating;
    const r = (await call('POST', '/v1/arena/attack', a.t, { uid: opp.uid }, key())).json();
    expect(typeof r.won).toBe('boolean'); expect(r.log.at(-1)[1]).toBe('end');
    const defAfter = (await pool.query('SELECT rating FROM arena_profiles WHERE account_id=(SELECT account_id FROM characters WHERE uid=$1)', [opp.uid])).rows[0].rating;
    expect(r.rating).toBe(1000 + r.delta);
    expect(defAfter).toBe(defBefore - Math.round(r.delta / 2));
    expect((await call('POST', '/v1/arena/attack', a.t, { uid: opp.uid }, key())).json().error).toBe('arena_opponent_not_offered');   // offer consumed
    await pool.query('UPDATE arena_profiles SET attacks_used=10, attacks_day=$2::date WHERE account_id=$1', [a.id, (await call('GET', '/v1/boss', a.t)).json().id]);
    const v2 = (await call('GET', '/v1/arena', a.t)).json();
    expect(v2.attacksLeft).toBe(0);
    if (v2.opponents.length) expect((await call('POST', '/v1/arena/attack', a.t, { uid: v2.opponents[0].uid }, key())).json().error).toBe('arena_no_attacks');
  });

  it('expedition, garden, feeding, academy and codex milestones use server time and pay once', async () => {
    const p = await strong();
    const e = (await call('POST', '/v1/expeditions', p.t, { petIds: [p.pets[0]], hours: 4 }, key())).json();
    expect(e.reward?.BEAN).toBeGreaterThan(0);
    expect((await call('POST', '/v1/expeditions', p.t, { petIds: [p.pets[0], p.pets[1]], hours: 1 }, key())).json().error).toBe('pet_on_expedition');
    expect((await call('POST', `/v1/expeditions/${e.id}/claim`, p.t)).json().error).toBe('expedition_not_ready');
    expect((await call('POST', '/v1/pets/decompose', p.t, { petIds: [p.pets[0]], confirmRare: true }, key())).json().error).toMatch(/pet_in_team|pet_on_expedition/);
    await pool.query("UPDATE expeditions SET ends_at = now() - interval '1 second' WHERE id=$1", [e.id]);
    const [c1, c2] = await Promise.all([call('POST', `/v1/expeditions/${e.id}/claim`, p.t), call('POST', `/v1/expeditions/${e.id}/claim`, p.t)]);
    expect([c1.statusCode, c2.statusCode].sort()).toEqual([200, 409]);

    expect((await call('POST', '/v1/garden/plant', p.t, { plot: 3, crop: 'co_ba_la' }, key())).json().error).toBe('plot_locked');
    const pl = (await call('POST', '/v1/garden/plant', p.t, { plot: 1, crop: 'ca_rot_sao' }, key())).json();
    expect(pl.readyAt).toBeTruthy();
    expect((await call('POST', '/v1/garden/plant', p.t, { plot: 1, crop: 'co_ba_la' }, key())).json().error).toBe('plot_busy');
    expect((await call('POST', '/v1/garden/harvest', p.t, { plot: 1 })).json().error).toBe('not_ready');
    const w = (await call('POST', '/v1/garden/water', p.t, { plot: 1 })).json();
    expect(new Date(w.readyAt).getTime()).toBeLessThan(new Date(pl.readyAt).getTime());
    expect((await call('POST', '/v1/garden/water', p.t, { plot: 1 })).json().error).toBe('cannot_water');
    await pool.query("UPDATE garden_plots SET ready_at = now() - interval '1 second' WHERE account_id=$1", [p.id]);
    expect((await call('POST', '/v1/garden/harvest', p.t, { plot: 1 })).json().rewards.pet_food).toBe(10);
    expect((await call('POST', '/v1/garden/harvest', p.t, { plot: 1 })).json().error).toBe('not_ready');
    const before = (await call('GET', `/v1/pets/${p.pets[1]}`, p.t)).json();
    const fed = (await call('POST', `/v1/pets/${p.pets[1]}/feed`, p.t, { food: 10 }, key())).json();
    expect(fed.intimacy).toBe(50);
    await giveA(p.id, { pet_food: 400 });
    await call('POST', `/v1/pets/${p.pets[1]}/feed`, p.t, { food: 200 }, key());
    expect((await call('GET', `/v1/pets/${p.pets[1]}`, p.t)).json().power).toBeGreaterThan(before.power);

    expect((await call('POST', '/v1/academy/train', p.t, { branch: 'tan_cong' }, key())).json().error).toBe('insufficient_academy_book');
    await giveA(p.id, { academy_book: 12, BEAN: 1_000_000 });
    const p0 = (await call('POST', '/v1/arena/defense', p.t)).json().power;
    for (const s of ['tan_cong', 'phong_thu', 'ho_tro', 'khong_che', 'toan_nang', 'toc_do']) await call('POST', '/v1/academy/train', p.t, { branch: s }, key());
    expect((await call('GET', '/v1/academy', p.t)).json().branches.every((b: { level: number }) => b.level === 1)).toBe(true);
    expect((await call('POST', '/v1/arena/defense', p.t)).json().power).toBeGreaterThan(p0);

    expect((await call('POST', '/v1/codex/claim', p.t, { count: 10 })).json().error).toBe('milestone_not_reached');
    const forms = [...cat.forms.keys()].slice(0, 12);
    for (const f of forms) await pool.query('INSERT INTO codex (account_id, form_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [p.id, f]);
    const cl = (await call('POST', '/v1/codex/claim', p.t, { count: 10 })).json();
    expect(cl.title).toBe('Nhà Sưu Tầm Tập Sự');
    expect((await call('POST', '/v1/codex/claim', p.t, { count: 10 })).json().error).toBe('already_claimed');
    expect(await ledgerConsistent()).toBe(0);
  });
});

describe('operations, home and admin', () => {
  const acct = async (email: string) => Number((await pool.query('SELECT id FROM accounts WHERE email=$1', [email])).rows[0].id);
  const uidOf = async (id: number) => Number((await pool.query('SELECT uid FROM characters WHERE account_id=$1', [id])).rows[0].uid);
  const giveA = async (accountId: number, items: Record<string, number>) => { const { grant, tx } = await import('../src/db.js'); await tx(pool, (c) => grant(c, accountId, items, 'test_grant', 'test:' + randomUUID())); };

  it('missions track real actions, claim once; check-in once per day; mail and giftcodes pay once', async () => {
    const p = await player(); const id = await acct(p.email);
    await call('GET', '/v1/me', p.t);
    await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 1 }, key());
    const m = (await call('GET', '/v1/missions', p.t)).json().missions;
    expect(m.find((x: { id: string }) => x.id === 'd_egg').claimable).toBe(true);
    expect(m.find((x: { id: string }) => x.id === 'd_login').progress).toBe(1);
    expect(m.find((x: { id: string }) => x.id === 'd_battle').claimable).toBe(false);
    const [a, b] = await Promise.all([call('POST', '/v1/missions/claim', p.t, { id: 'd_egg' }), call('POST', '/v1/missions/claim', p.t, { id: 'd_egg' })]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    expect((await call('POST', '/v1/missions/claim', p.t, { id: 'm_stage_5' })).json().error).toBe('mission_not_complete');
    await pool.query('UPDATE characters SET highest_stage=5 WHERE account_id=$1', [id]);
    expect((await call('POST', '/v1/missions/claim', p.t, { id: 'm_stage_5' })).statusCode).toBe(200);
    expect((await call('POST', '/v1/missions/claim', p.t, { id: 'm_stage_5' })).json().error).toBe('mission_not_claimable');

    expect((await call('POST', '/v1/checkin', p.t)).json().count).toBe(1);
    expect((await call('POST', '/v1/checkin', p.t)).json().error).toBe('already_checked_in');

    await pool.query("INSERT INTO mail_broadcasts (title, body, items, expires_at, created_by) VALUES ('Quà ra mắt','Chào mừng!','{\"STAR\":50}', now() + interval '7 days', 'test')");
    const mail = (await call('GET', '/v1/mail', p.t)).json().mail;
    const gift = mail.find((x: { title: string }) => x.title === 'Quà ra mắt');
    expect(gift.hasItems).toBe(true);
    expect((await call('GET', '/v1/mail', p.t)).json().mail.filter((x: { title: string }) => x.title === 'Quà ra mắt')).toHaveLength(1);   // materialised once
    const before = (await call('GET', '/v1/inventory', p.t)).json().items.find((x: { id: string }) => x.id === 'STAR').count;
    const [c1, c2] = await Promise.all([call('POST', `/v1/mail/${gift.id}/claim`, p.t), call('POST', `/v1/mail/${gift.id}/claim`, p.t)]);
    expect([c1.statusCode, c2.statusCode].sort()).toEqual([200, 409]);
    expect((await call('GET', '/v1/inventory', p.t)).json().items.find((x: { id: string }) => x.id === 'STAR').count).toBe(before + 50);

    await pool.query("INSERT INTO giftcodes (code, items, max_uses, expires_at, created_by) VALUES ('RAMAT2026','{\"BEAN\":7777}', 2, now() + interval '1 day', 'test')");
    expect((await call('POST', '/v1/giftcode', p.t, { code: 'ramat2026' })).json().rewards.BEAN).toBe(7777);
    expect((await call('POST', '/v1/giftcode', p.t, { code: 'RAMAT2026' })).json().error).toBe('giftcode_used');
    const q2 = await player(); const q3 = await player();
    const r = await Promise.all([call('POST', '/v1/giftcode', q2.t, { code: 'RAMAT2026' }), call('POST', '/v1/giftcode', q3.t, { code: 'RAMAT2026' })]);
    expect(r.filter((x) => x.statusCode === 200)).toHaveLength(1);   // max_uses = 2 holds under concurrency
    expect(Number((await pool.query("SELECT used FROM giftcodes WHERE code='RAMAT2026'")).rows[0].used)).toBe(2);
    expect(await ledgerConsistent()).toBe(0);
  });

  it('home: buy, validated layout (ownership, bounds, overlap, version), charm, visit snapshot, interactions, block', async () => {
    const p = await player(); const id = await acct(p.email);
    await giveA(id, { BEAN: 200000 });
    await call('POST', '/v1/home/buy', p.t, { itemId: 'sofa_may', count: 1 }, key());
    const h = (await call('GET', '/v1/home', p.t)).json();
    expect(h.owned.sofa_may).toBe(1); expect(h.grid).toBe(8);
    expect((await call('PUT', '/v1/home', p.t, { layout: [{ id: 'sofa_may', x: 0, y: 0 }, { id: 'sofa_may', x: 3, y: 3 }], showcase: [], version: 0 })).json().error).toBe('furniture_not_owned');
    expect((await call('PUT', '/v1/home', p.t, { layout: [{ id: 'sofa_may', x: 7, y: 0 }], showcase: [], version: 0 })).json().error).toBe('outside_home');
    await call('POST', '/v1/home/buy', p.t, { itemId: 'ban_tra', count: 1 }, key());
    expect((await call('PUT', '/v1/home', p.t, { layout: [{ id: 'sofa_may', x: 0, y: 0 }, { id: 'ban_tra', x: 1, y: 0 }], showcase: [], version: 0 })).json().error).toBe('furniture_overlap');
    const ok = (await call('PUT', '/v1/home', p.t, { layout: [{ id: 'sofa_may', x: 0, y: 0 }, { id: 'ban_tra', x: 2, y: 0 }], showcase: [], version: 0 })).json();
    expect(ok.version).toBe(1); expect(ok.charmHome).toBe(9);
    expect((await call('PUT', '/v1/home', p.t, { layout: [], showcase: [], version: 0 })).json().error).toBe('home_version_conflict');
    const v = await player(); const uid = await uidOf(id);
    const snap = (await call('GET', `/v1/players/${uid}/home`, v.t)).json();
    expect(snap.layout).toHaveLength(2); expect(snap.charm).toBeGreaterThanOrEqual(9);
    await call('GET', `/v1/players/${uid}/home`, v.t);
    await call('POST', `/v1/likes/${uid}`, v.t);
    const log = (await call('GET', '/v1/interactions', p.t)).json().items;
    expect(log.filter((x: { kind: string }) => x.kind === 'visit')).toHaveLength(1);   // once per visitor per day
    expect(log.some((x: { kind: string }) => x.kind === 'like')).toBe(true);
    const vuid = await uidOf(await acct(v.email));
    await call('POST', `/v1/blocks/${vuid}`, p.t);
    expect((await call('GET', `/v1/players/${uid}/home`, v.t)).json().error).toBe('blocked');
    expect((await call('POST', `/v1/follows/${uid}`, v.t)).json().error).toBe('blocked');
    await call('POST', '/v1/fashion/buy', p.t, { outfit: 'thuy_thu' });
    expect((await call('POST', '/v1/fashion/wear', p.t, { outfit: 'thuy_thu' })).json().outfit).toBe('thuy_thu');
    expect((await call('POST', '/v1/fashion/wear', p.t, { outfit: 'hiep_si' })).json().error).toBe('outfit_not_owned');
    expect(await ledgerConsistent()).toBe(0);
  });

  it('admin: separate accounts, MFA required for sensitive actions, RBAC, audit log, ban, maintenance', async () => {
    const { hashPassword, totp } = await import('../src/security.js');
    await pool.query("INSERT INTO admin_users (email, password_hash, role) VALUES ('owner@dctc.test',$1,'owner'), ('mod@dctc.test',$1,'moderator') ON CONFLICT DO NOTHING", [await hashPassword('owner-pass-123456')]);
    const login = async (email: string, code?: string) => call('POST', '/admin/v1/login', undefined, { email, password: 'owner-pass-123456', code });
    const p = await player(); const uid = await uidOf(await acct(p.email));
    expect((await call('GET', '/admin/v1/dashboard', p.t)).statusCode).toBe(401);            // a player token is not an admin token
    let t = (await login('owner@dctc.test')).json().token;
    expect((await call('POST', `/admin/v1/players/${uid}/grant`, t, { items: { STAR: 100 }, reason: 'test grant' })).json().error).toBe('mfa_required');
    const s = (await call('POST', '/admin/v1/mfa/setup', t)).json().secret;
    expect((await call('POST', '/admin/v1/mfa/enable', t, { code: '000000' })).json().error).toBe('mfa_code_invalid');
    expect((await call('POST', '/admin/v1/mfa/enable', t, { code: totp(s) })).json().mfaEnabled).toBe(true);
    expect((await login('owner@dctc.test')).json().error).toBe('mfa_code_required');
    t = (await login('owner@dctc.test', totp(s))).json().token;
    const g = (await call('POST', `/admin/v1/players/${uid}/grant`, t, { items: { STAR: 100 }, reason: 'compensation' })).json();
    expect(g.wallet.STAR).toBe(400);
    expect((await pool.query("SELECT count(*)::int AS n FROM audit_log WHERE action='admin.grant'")).rows[0].n).toBeGreaterThanOrEqual(1);
    const dash = (await call('GET', '/admin/v1/dashboard', t)).json();
    expect(dash.accounts).toBeGreaterThan(0); expect(dash.db.poolTotal).toBeGreaterThanOrEqual(0); expect(typeof dash.redis.usedMemoryMb).toBe('number');
    const mt = (await login('mod@dctc.test')).json().token;
    expect((await call('POST', `/admin/v1/players/${uid}/grant`, mt, { items: { STAR: 1 }, reason: 'x x x' })).json().error).toBe('insufficient_role');
    expect((await call('POST', '/admin/v1/admins', t, { email: 'x@dctc.test', role: 'owner', password: 'aaaaaaaaaaaaaaa' })).statusCode).toBe(400);   // owner cannot be created via API
    const ownerId = (await pool.query("SELECT id FROM admin_users WHERE role='owner'")).rows[0].id;
    expect((await call('POST', `/admin/v1/admins/${ownerId}/disable`, t, { disabled: true })).json().error).toBe('cannot_manage_equal_or_higher_role');
    // ban revokes the player's sessions immediately
    expect((await call('POST', `/admin/v1/players/${uid}/ban`, t, { reason: 'gian lận', hours: 1 })).json().banned).toBe(true);
    expect((await call('GET', '/v1/me', p.t)).statusCode).toBe(401);
    expect((await call('POST', '/v1/auth/login', undefined, { email: p.email, password: 'matkhau123' })).json().error).toBe('account_banned');
    await pool.query("UPDATE accounts SET banned_until = now() - interval '1 minute' WHERE email=$1", [p.email]);
    expect((await call('POST', '/v1/auth/login', undefined, { email: p.email, password: 'matkhau123' })).statusCode).toBe(200);   // temporary ban lifted
    // maintenance
    await call('POST', '/admin/v1/maintenance', t, { message: 'Bảo trì 10 phút' });
    const q = await call('GET', '/v1/config');
    expect(q.statusCode).toBe(200);
    expect((await call('POST', '/v1/auth/login', undefined, { email: p.email, password: 'matkhau123' })).json().error).toBe('maintenance');
    await call('POST', '/admin/v1/maintenance', t, { message: null });
    expect((await call('POST', '/v1/auth/login', undefined, { email: p.email, password: 'matkhau123' })).statusCode).toBe(200);
  });
});

describe('robustness', () => {
  it('malformed JSON or an empty JSON body is a 400, not a 500', async () => {
    const p = await player();
    const r = await app.inject({ method: 'POST', url: '/v1/idle/claim', headers: { authorization: `Bearer ${p.t}`, 'content-type': 'application/json', 'idempotency-key': key() }, payload: '' });
    expect(r.statusCode).toBe(400);
    const r2 = await app.inject({ method: 'POST', url: '/v1/giftcode', headers: { authorization: `Bearer ${p.t}`, 'content-type': 'application/json' }, payload: '{"code":' });
    expect(r2.statusCode).toBe(400);
  });
});

describe('awakening', () => {
  it('needs max stars, costs resources once, raises power', async () => {
    const p = await player();
    const id = (await call('POST', '/v1/eggs/open', p.t, { eggId: 'trung_thuong', count: 1 }, key())).json().results[0].id;
    expect((await call('POST', `/v1/pets/${id}/awaken`, p.t, {}, key())).json().error).toBe('awaken_needs_max_stars');
    await pool.query("UPDATE pets SET quality='trang', stars=3 WHERE id=$1", [id]);
    const acc = Number((await pool.query('SELECT account_id FROM pets WHERE id=$1', [id])).rows[0].account_id);
    const { grant, tx } = await import('../src/db.js'); await tx(pool, (c) => grant(c, acc, { pet_shard: 500, BEAN: 500000 }, 'test', 'test:' + randomUUID()));
    const before = (await call('GET', `/v1/pets/${id}`, p.t)).json().power;
    expect((await call('POST', `/v1/pets/${id}/awaken`, p.t, {}, key())).statusCode).toBe(200);
    expect((await call('GET', `/v1/pets/${id}`, p.t)).json().power).toBeGreaterThan(before);
    expect((await call('POST', `/v1/pets/${id}/awaken`, p.t, {}, key())).json().error).toBe('already_awakened');
  });
});
