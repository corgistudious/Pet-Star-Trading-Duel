import type { FastifyInstance } from 'fastify';
import { petStats, power } from '@dctc/game-rules';
import { idempotent, type Deps } from '../app.js';
import { balances, change, tx } from '../db.js';
import { bad, conflict, forbidden, notFound } from '../errors.js';
import { character, toInstance, type PetRow } from './common.js';

interface Placed { id: string; x: number; y: number; flip?: boolean }

/** Nhà isometric: all walking/animation is client-side; the server only stores and validates the layout. Visits read a saved snapshot. */
export async function homeRoutes(app: FastifyInstance, d: Deps) {
  const cat = d.cat; const H = cat.balance.home;
  const F = new Map(cat.balance.furniture.map((f) => [f.id, f]));
  const grid = (level: number) => H.gridBase + H.gridPerLevel * (level - 1);
  const blocked = async (owner: number, actor: number) => (await d.pool.query('SELECT 1 FROM blocks WHERE account_id=$1 AND blocked_id=$2', [owner, actor])).rowCount! > 0;

  app.get('/home/shop', { preHandler: app.auth }, async () => ({ furniture: cat.balance.furniture, outfits: cat.balance.outfits, upgrade: H.upgradeCost, maxLevel: H.maxLevel }));
  app.post<{ Body: { itemId: string; count: number } }>('/home/buy', { preHandler: app.auth, schema: { body: { type: 'object', required: ['itemId', 'count'], properties: { itemId: { type: 'string' }, count: { type: 'integer', minimum: 1, maximum: 20 } } } } },
    async (req) => idempotent(d, req, 'home.buy', () => tx(d.pool, async (c) => {
      const f = F.get(req.body.itemId); if (!f) throw notFound('item_not_found');
      const ref = `buy:${req.headers['idempotency-key']}`;
      for (const [k, v] of Object.entries(f.cost)) await change(c, req.accountId, k, -v * req.body.count, 'furniture_buy', `${ref}:${k}`);
      await change(c, req.accountId, `furn:${f.id}`, req.body.count, 'furniture_buy', `${ref}:item`);
      return { wallet: await balances(c, req.accountId) };
    })));

  app.get('/home', { preHandler: app.auth }, async (req) => {
    const ch = await character(d.pool, req.accountId);
    const h = (await d.pool.query('SELECT layout, showcase, version FROM home_layouts WHERE account_id=$1', [req.accountId])).rows[0] ?? { layout: [], showcase: [], version: 0 };
    const w = await balances(d.pool, req.accountId);
    const owned = Object.fromEntries(Object.entries(w).filter(([k, v]) => k.startsWith('furn:') && v > 0).map(([k, v]) => [k.slice(5), v]));
    return { level: ch.home_level, grid: grid(ch.home_level), layout: h.layout, showcase: h.showcase.map(Number), version: h.version, owned, charmHome: Number(ch.charm_home), outfit: ch.outfit };
  });
  // full-layout save with optimistic version: counts ≤ owned, inside the grid, no overlapping footprints
  app.put<{ Body: { layout: Placed[]; showcase: number[]; version: number } }>('/home', { preHandler: app.auth, schema: { body: { type: 'object', required: ['layout', 'version'], properties: {
    layout: { type: 'array', maxItems: H.maxItems, items: { type: 'object', required: ['id', 'x', 'y'], properties: { id: { type: 'string' }, x: { type: 'integer', minimum: 0 }, y: { type: 'integer', minimum: 0 }, flip: { type: 'boolean' } } } },
    showcase: { type: 'array', maxItems: H.showcaseMax, items: { type: 'integer' } }, version: { type: 'integer' } } } } },
  async (req) => tx(d.pool, async (c) => {
    const ch = await character(c, req.accountId); const size = grid(ch.home_level);
    const w = await balances(c, req.accountId);
    const need = new Map<string, number>(); const cells = new Set<string>();
    let charm = 0;
    for (const p of req.body.layout) {
      const f = F.get(p.id); if (!f) throw bad('unknown_furniture');
      need.set(p.id, (need.get(p.id) ?? 0) + 1);
      const fw = p.flip ? f.h : f.w, fh = p.flip ? f.w : f.h;
      if (p.x + fw > size || p.y + fh > size) throw bad('outside_home');
      for (let x = p.x; x < p.x + fw; x++) for (let y = p.y; y < p.y + fh; y++) { const k = `${x},${y}`; if (cells.has(k)) throw bad('furniture_overlap'); cells.add(k); }
      charm += f.charm;
    }
    for (const [id, n] of need) if ((w[`furn:${id}`] ?? 0) < n) throw conflict('furniture_not_owned', { id });
    const show = [...new Set(req.body.showcase ?? [])];
    if (show.length) { const own = await c.query('SELECT count(*)::int AS n FROM pets WHERE id = ANY($1) AND account_id=$2 AND deleted_at IS NULL', [show, req.accountId]); if (own.rows[0].n !== show.length) throw notFound('pet_not_found'); }
    await c.query('INSERT INTO home_layouts (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [req.accountId]);
    const u = await c.query('UPDATE home_layouts SET layout=$2, showcase=$3, version=version+1, updated_at=now() WHERE account_id=$1 AND version=$4 RETURNING version', [req.accountId, JSON.stringify(req.body.layout), show, req.body.version]);
    if (!u.rowCount) throw conflict('home_version_conflict');
    await c.query('UPDATE characters SET charm_home=$2 WHERE account_id=$1', [req.accountId, charm]);
    await d.redis.del(`home:${ch.uid}`, `profile:${ch.uid}`);
    return { version: u.rows[0].version, charmHome: charm };
  }));
  app.post('/home/upgrade', { preHandler: app.auth }, async (req) => idempotent(d, req, 'home.upgrade', () => tx(d.pool, async (c) => {
    const ch = (await c.query('SELECT home_level FROM characters WHERE account_id=$1 FOR UPDATE', [req.accountId])).rows[0];
    if (ch.home_level >= H.maxLevel) throw conflict('home_max_level');
    for (const [k, v] of Object.entries(H.upgradeCost[ch.home_level - 1])) await change(c, req.accountId, k, -v, 'home_upgrade', `home_up:${req.accountId}:${ch.home_level}:${k}`);
    await c.query('UPDATE characters SET home_level=home_level+1 WHERE account_id=$1', [req.accountId]);
    return { level: ch.home_level + 1, grid: grid(ch.home_level + 1), wallet: await balances(c, req.accountId) };
  })));

  // Thời trang nhân vật
  app.post<{ Body: { outfit: string } }>('/fashion/buy', { preHandler: app.auth, schema: { body: { type: 'object', required: ['outfit'], properties: { outfit: { type: 'string' } } } } },
    async (req) => tx(d.pool, async (c) => {
      const o = cat.balance.outfits.find((x) => x.id === req.body.outfit); if (!o) throw notFound('outfit_not_found');
      const w = await balances(c, req.accountId); if ((w[`outfit:${o.id}`] ?? 0) > 0 || !Object.keys(o.cost).length) throw conflict('outfit_owned');
      for (const [k, v] of Object.entries(o.cost)) await change(c, req.accountId, k, -v, 'outfit_buy', `outfit:${o.id}:${k}`);
      await change(c, req.accountId, `outfit:${o.id}`, 1, 'outfit_buy', `outfit:${o.id}:item`);
      await c.query('UPDATE characters SET charm_social = charm_social + $2 WHERE account_id=$1', [req.accountId, o.charm]);
      return { wallet: await balances(c, req.accountId) };
    }));
  app.post<{ Body: { outfit: string } }>('/fashion/wear', { preHandler: app.auth, schema: { body: { type: 'object', required: ['outfit'], properties: { outfit: { type: 'string' } } } } }, async (req) => {
    const o = cat.balance.outfits.find((x) => x.id === req.body.outfit); if (!o) throw notFound('outfit_not_found');
    if (Object.keys(o.cost).length && ((await balances(d.pool, req.accountId))[`outfit:${o.id}`] ?? 0) < 1) throw conflict('outfit_not_owned');
    const r = await d.pool.query('UPDATE characters SET outfit=$2 WHERE account_id=$1 RETURNING uid', [req.accountId, o.id]);
    await d.redis.del(`home:${r.rows[0].uid}`, `profile:${r.rows[0].uid}`);
    return { outfit: o.id };
  });
  app.post<{ Body: { title: string | null } }>('/titles/wear', { preHandler: app.auth, schema: { body: { type: 'object', required: ['title'], properties: { title: { type: ['string', 'null'] } } } } }, async (req) => {
    const r = await d.pool.query('UPDATE characters SET title=$2 WHERE account_id=$1 AND ($2::text IS NULL OR $2 = ANY(titles)) RETURNING uid', [req.accountId, req.body.title]);
    if (!r.rowCount) throw conflict('title_not_owned');
    await d.redis.del(`profile:${r.rows[0].uid}`);
    return { title: req.body.title };
  });

  // Tham quan nhà: snapshot from PostgreSQL cached 60 s; never connects to the owner's device
  app.get<{ Params: { uid: string } }>('/players/:uid/home', { preHandler: app.auth }, async (req) => {
    const uid = Number(req.params.uid);
    const owner = (await d.pool.query('SELECT account_id FROM characters WHERE uid=$1', [uid])).rows[0];
    if (!owner) throw notFound('player_not_found');
    if (await blocked(Number(owner.account_id), req.accountId)) throw forbidden('blocked');
    let snap = await d.redis.get(`home:${uid}`);
    if (!snap) {
      const ch = (await d.pool.query('SELECT uid, name, gender, level, outfit, title, home_level, charm_owned + charm_social + charm_home AS charm FROM characters WHERE uid=$1', [uid])).rows[0];
      const h = (await d.pool.query('SELECT layout, showcase FROM home_layouts WHERE account_id=$1', [owner.account_id])).rows[0] ?? { layout: [], showcase: [] };
      const pets = h.showcase.length ? (await d.pool.query('SELECT * FROM pets WHERE id = ANY($1) AND deleted_at IS NULL', [h.showcase])).rows as PetRow[] : [];
      snap = JSON.stringify({ uid, name: ch.name, gender: ch.gender, level: ch.level, outfit: ch.outfit, title: ch.title, charm: Number(ch.charm), grid: grid(ch.home_level), layout: h.layout,
        showcase: pets.map((p) => ({ formId: p.form_id, quality: p.quality, stars: p.stars, level: p.level, power: power(petStats(cat, toInstance(p))) })) });
      await d.redis.set(`home:${uid}`, snap, 'EX', 60);
    }
    if (Number(owner.account_id) !== req.accountId)
      await d.pool.query("INSERT INTO interactions (account_id, actor_id, kind) VALUES ($1,$2,'visit') ON CONFLICT DO NOTHING", [owner.account_id, req.accountId]);   // one visit entry per visitor per day
    return JSON.parse(snap);
  });
  app.get('/interactions', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query(`SELECT i.kind, i.created_at, c.uid, c.name FROM interactions i JOIN characters c ON c.account_id = i.actor_id
      WHERE i.account_id=$1 ORDER BY i.created_at DESC LIMIT 50`, [req.accountId]);
    return { items: r.rows.map((x) => ({ kind: x.kind, at: x.created_at, uid: Number(x.uid), name: x.name })) };
  });
  app.post<{ Params: { uid: string } }>('/blocks/:uid', { preHandler: app.auth }, async (req) => {
    const t = (await d.pool.query('SELECT account_id FROM characters WHERE uid=$1', [Number(req.params.uid)])).rows[0];
    if (!t || Number(t.account_id) === req.accountId) throw bad('bad_target');
    await d.pool.query('INSERT INTO blocks (account_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.accountId, t.account_id]);
    // a blocked player stops following you
    const del = await d.pool.query('DELETE FROM follows WHERE follower=$1 AND followee=$2', [t.account_id, req.accountId]).catch(() => ({ rowCount: 0 }));
    if (del.rowCount) { await d.pool.query('UPDATE characters SET followers=GREATEST(0,followers-1) WHERE account_id=$1', [req.accountId]); await d.pool.query('UPDATE characters SET following=GREATEST(0,following-1) WHERE account_id=$1', [t.account_id]); }
    return { blocked: true };
  });
  app.delete<{ Params: { uid: string } }>('/blocks/:uid', { preHandler: app.auth }, async (req) => {
    await d.pool.query('DELETE FROM blocks WHERE account_id=$1 AND blocked_id=(SELECT account_id FROM characters WHERE uid=$2)', [req.accountId, Number(req.params.uid)]);
    return { blocked: false };
  });
  app.get('/blocks', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT c.uid, c.name FROM blocks b JOIN characters c ON c.account_id=b.blocked_id WHERE b.account_id=$1', [req.accountId]);
    return { blocked: r.rows.map((x) => ({ uid: Number(x.uid), name: x.name })) };
  });
}
