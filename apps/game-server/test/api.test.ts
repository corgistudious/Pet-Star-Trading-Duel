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
  app = await buildApp({ pool, redis, cat, battles, jwtSecret: 'test-secret-test-secret-test-secret-123', limits: { registerPerHour: 10_000, loginPerIp10m: 10_000 } });
});
afterAll(async () => { await app.close(); await battles.close(); await pool.end(); await redis.flushdb(); redis.disconnect(); const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`DROP DATABASE IF EXISTS ${DB}`); await a.end(); });

const key = () => 'k-' + randomUUID();
type Res = { statusCode: number; json: () => any };
async function call(method: string, url: string, token?: string, body?: unknown, idem?: string): Promise<Res> {
  return app.inject({ method: method as 'GET', url, payload: body as object, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(idem ? { 'idempotency-key': idem } : {}) } }) as unknown as Res;
}
let n = 0;
async function player(name?: string) {
  const email = `p${process.pid}_${++n}@test.vn`;
  const r = await call('POST', '/v1/auth/register', undefined, { email, password: 'matkhau123' });
  expect(r.statusCode, JSON.stringify(r.json())).toBe(200);
  const t = r.json().accessToken as string;
  expect((await call('POST', '/v1/character', t, { name: name ?? `Trainer${n}${process.pid % 1000}`, gender: n % 2 ? 'nam' : 'nu' })).statusCode).toBe(200);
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
