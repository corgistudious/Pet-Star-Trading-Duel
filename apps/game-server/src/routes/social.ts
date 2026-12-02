import type { FastifyInstance } from 'fastify';
import type { Deps } from '../app.js';
import { tx } from '../db.js';
import { bad, conflict, forbidden, notFound } from '../errors.js';
import { character, toInstance, type PetRow } from './common.js';
import { petStats, power } from '@dctc/game-rules';

const BOARDS: Record<string, { key: string; column: string; sql?: string }> = {
  pet_power: { key: 'lb:pet_power', column: 'best_pet_power' },
  boss: { key: 'lb:boss_total', column: '', sql: 'SELECT c.uid, sum(b.damage) AS score FROM boss_damage b JOIN characters c USING (account_id) GROUP BY c.uid HAVING sum(b.damage) > 0' },
  arena: { key: 'lb:arena', column: '', sql: 'SELECT c.uid, a.rating AS score FROM arena_profiles a JOIN characters c USING (account_id) WHERE a.season = (SELECT max(season) FROM arena_profiles) AND a.wins + a.losses > 0' },
  stage: { key: 'lb:stage', column: 'highest_stage' }, tower: { key: 'lb:tower', column: 'highest_floor' }, power: { key: 'lb:power', column: 'best_team_power' },
  charm: { key: 'lb:charm', column: 'charm_owned + charm_social + charm_home' }, collection: { key: 'lb:collection', column: '(SELECT count(*) FROM codex x WHERE x.account_id = characters.account_id)' },
};

/** Asynchronous community: follow, profile, house visit (saved snapshot), likes, leaderboards. No chat, no realtime. */
export async function socialRoutes(app: FastifyInstance, d: Deps) {
  const byUid = async (uid: number) => {
    const r = await d.pool.query('SELECT account_id, uid, name, gender, level, highest_stage, highest_floor, charm_owned, charm_social, charm_home, outfit, title, titles, best_team_power, followers, following FROM characters WHERE uid=$1', [uid]);
    if (!r.rowCount) throw notFound('player_not_found');
    return r.rows[0];
  };
  const publicProfile = async (uid: number) => {
    const cached = await d.redis.get(`profile:${uid}`);
    if (cached) return JSON.parse(cached);
    const p = await byUid(uid);
    const pets = (await d.pool.query('SELECT * FROM pets WHERE account_id=$1 AND deleted_at IS NULL', [p.account_id])).rows as PetRow[];
    const showcase = pets.map((x) => ({ x, pw: power(petStats(d.cat, toInstance(x))) })).sort((a, b) => b.pw - a.pw).slice(0, 6)
      .map(({ x, pw }) => ({ formId: x.form_id, quality: x.quality, stars: x.stars, level: x.level, power: pw }));
    // no email or login data is ever part of a public profile
    const out = { uid: Number(p.uid), name: p.name, gender: p.gender, level: p.level, highestStage: p.highest_stage, highestFloor: p.highest_floor,
      charm: Number(p.charm_owned) + Number(p.charm_social) + Number(p.charm_home), outfit: p.outfit, title: p.title, teamPower: Number(p.best_team_power), followers: p.followers, following: p.following, showcase };
    await d.redis.set(`profile:${uid}`, JSON.stringify(out), 'EX', 120);
    return out;
  };

  app.get<{ Querystring: { q: string } }>('/players/search', { preHandler: app.auth }, async (req) => {
    await app.limit(`search:${req.accountId}`, 30, 60);
    const q = (req.query.q ?? '').trim();
    if (q.length < 2) throw bad('query_too_short');
    const r = /^\d{6,12}$/.test(q)
      ? await d.pool.query('SELECT uid, name, level FROM characters WHERE uid=$1', [Number(q)])
      : await d.pool.query("SELECT uid, name, level FROM characters WHERE name_key LIKE $1 ESCAPE '\\' ORDER BY level DESC LIMIT 20", [q.toLowerCase().replace(/[\\%_]/g, (m) => '\\' + m) + '%']);
    return { players: r.rows.map((x) => ({ uid: Number(x.uid), name: x.name, level: x.level })) };
  });
  app.get<{ Params: { uid: string } }>('/players/:uid', { preHandler: app.auth }, async (req) => {
    const prof = await publicProfile(Number(req.params.uid));
    const me = await character(d.pool, req.accountId);
    const target = await byUid(prof.uid);
    const f = await d.pool.query('SELECT 1 FROM follows WHERE follower=$1 AND followee=$2', [req.accountId, target.account_id]);
    const liked = await d.pool.query('SELECT 1 FROM likes WHERE liker=$1 AND target=$2 AND day=current_date', [req.accountId, target.account_id]);
    return { ...prof, isMe: Number(me.uid) === prof.uid, followed: !!f.rowCount, likedToday: !!liked.rowCount };
  });

  app.post<{ Params: { uid: string } }>('/follows/:uid', { preHandler: app.auth }, async (req) => tx(d.pool, async (c) => {
    await app.limit(`follow:${req.accountId}`, d.cat.balance.follow.followsPerDay, 86400);
    const t = await byUid(Number(req.params.uid));
    if (Number(t.account_id) === req.accountId) throw bad('cannot_follow_self');
    if ((await c.query('SELECT 1 FROM blocks WHERE account_id=$1 AND blocked_id=$2', [t.account_id, req.accountId])).rowCount) throw forbidden('blocked');
    const r = await c.query('INSERT INTO follows (follower, followee) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.accountId, t.account_id]);
    if (r.rowCount) { await c.query("INSERT INTO interactions (account_id, actor_id, kind) VALUES ($1,$2,'follow')", [t.account_id, req.accountId]); await c.query('UPDATE characters SET followers=followers+1 WHERE account_id=$1', [t.account_id]); await c.query('UPDATE characters SET following=following+1 WHERE account_id=$1', [req.accountId]); }
    await d.redis.del(`profile:${t.uid}`);
    return { following: true };
  }));
  app.delete<{ Params: { uid: string } }>('/follows/:uid', { preHandler: app.auth }, async (req) => tx(d.pool, async (c) => {
    const t = await byUid(Number(req.params.uid));
    const r = await c.query('DELETE FROM follows WHERE follower=$1 AND followee=$2', [req.accountId, t.account_id]);
    if (r.rowCount) { await c.query('UPDATE characters SET followers=followers-1 WHERE account_id=$1', [t.account_id]); await c.query('UPDATE characters SET following=following-1 WHERE account_id=$1', [req.accountId]); }
    await d.redis.del(`profile:${t.uid}`);
    return { following: false };
  }));
  app.get<{ Querystring: { kind?: string } }>('/follows', { preHandler: app.auth }, async (req) => {
    const followers = req.query.kind === 'followers';
    const r = await d.pool.query(followers
      ? 'SELECT c.uid, c.name, c.level FROM follows f JOIN characters c ON c.account_id=f.follower WHERE f.followee=$1 ORDER BY f.created_at DESC LIMIT 200'
      : 'SELECT c.uid, c.name, c.level FROM follows f JOIN characters c ON c.account_id=f.followee WHERE f.follower=$1 ORDER BY f.created_at DESC LIMIT 200', [req.accountId]);
    return { players: r.rows.map((x) => ({ uid: Number(x.uid), name: x.name, level: x.level })) };
  });

  // like (thả tim): once per target per day, daily cap; social charm only from valid likes (follow/unfollow loops give nothing)
  app.post<{ Params: { uid: string } }>('/likes/:uid', { preHandler: app.auth }, async (req) => tx(d.pool, async (c) => {
    const t = await byUid(Number(req.params.uid));
    if (Number(t.account_id) === req.accountId) throw bad('cannot_like_self');
    if ((await c.query('SELECT 1 FROM blocks WHERE account_id=$1 AND blocked_id=$2', [t.account_id, req.accountId])).rowCount) throw forbidden('blocked');
    await c.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [req.accountId]);   // serialise this player's likes: the daily cap holds under parallel requests
    const today = await c.query('SELECT count(*)::int AS n FROM likes WHERE liker=$1 AND day=current_date', [req.accountId]);
    if (today.rows[0].n >= d.cat.balance.follow.likesPerDay) throw conflict('daily_like_limit');
    const r = await c.query('INSERT INTO likes (liker, target, day) VALUES ($1,$2,current_date) ON CONFLICT DO NOTHING', [req.accountId, t.account_id]);
    if (!r.rowCount) throw conflict('already_liked_today');
    await c.query("INSERT INTO interactions (account_id, actor_id, kind) VALUES ($1,$2,'like')", [t.account_id, req.accountId]);
    const ch = await c.query('UPDATE characters SET charm_social=charm_social+5 WHERE account_id=$1 RETURNING uid, charm_owned + charm_social + charm_home AS total', [t.account_id]);
    await d.redis.zadd('lb:charm', Number(ch.rows[0].total), String(ch.rows[0].uid));
    await d.redis.del(`profile:${t.uid}`);
    return { liked: true };
  }));

  // leaderboards from Redis sorted sets (derived data); rebuilt from PostgreSQL when missing
  app.get<{ Params: { board: string }; Querystring: { page?: string } }>('/leaderboards/:board', { preHandler: app.auth }, async (req) => {
    const b = BOARDS[req.params.board]; if (!b) throw notFound('board_not_found');
    if (!(await d.redis.exists(b.key))) {
      const lock = await d.redis.set(`${b.key}:rebuild`, '1', 'EX', 30, 'NX');   // one rebuild at a time (no stampede)
      if (lock) {
        const rows = (await d.pool.query(b.sql ?? `SELECT uid, ${b.column} AS score FROM characters WHERE ${b.column} > 0`)).rows;
        if (rows.length) await d.redis.zadd(b.key, ...rows.flatMap((r) => [Number(r.score), String(r.uid)]));
      }
    }
    const page = Math.max(0, Math.min(9, Number(req.query.page ?? 0)));
    const ids = await d.redis.zrevrange(b.key, page * 20, page * 20 + 19, 'WITHSCORES');
    const uids = ids.filter((_, i) => i % 2 === 0).map(Number);
    const names = uids.length ? (await d.pool.query('SELECT uid, name, level FROM characters WHERE uid = ANY($1)', [uids])).rows : [];
    const me = await character(d.pool, req.accountId);
    const myRank = await d.redis.zrevrank(b.key, String(me.uid));
    return { board: req.params.board, page, rows: uids.map((u, i) => ({ rank: page * 20 + i + 1, uid: u, name: names.find((n) => Number(n.uid) === u)?.name ?? '?', score: Number(ids[i * 2 + 1]) })),
      me: myRank == null ? null : { rank: myRank + 1, score: Number(await d.redis.zscore(b.key, String(me.uid))) }, updatedAt: Date.now() };
  });

  app.get('/codex', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT form_id, first_at FROM codex WHERE account_id=$1', [req.accountId]);
    return { discovered: r.rows, total: d.cat.forms.size };
  });
}
