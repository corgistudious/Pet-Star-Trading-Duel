import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Deps } from '../app.js';
import { bad, conflict, unauthorized } from '../errors.js';
import { hashPassword, newRefreshToken, sha256, signAccess, verifyPassword } from '../security.js';

const REFRESH_DAYS = 30;
const emailOk = (e: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(e);
const pwOk = (p: string) => p.length >= 8 && p.length <= 128 && /[A-Za-z]/.test(p) && /\d/.test(p);

export async function authRoutes(app: FastifyInstance, d: Deps) {
  const issue = async (accountId: number, device: string) => {
    const id = randomUUID(); const refresh = newRefreshToken();
    await d.pool.query('INSERT INTO sessions (id, account_id, refresh_hash, device, expires_at) VALUES ($1,$2,$3,$4, now() + $5::interval)', [id, accountId, sha256(refresh), device.slice(0, 80), `${REFRESH_DAYS} days`]);
    return { accessToken: signAccess(d.jwtSecret, accountId, id), refreshToken: `${id}.${refresh}`, expiresIn: 900 };
  };
  const body = { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', maxLength: 254 }, password: { type: 'string', maxLength: 128 }, device: { type: 'string', maxLength: 80 } } };

  app.post<{ Body: { email: string; password: string; device?: string } }>('/auth/register', { schema: { body } }, async (req) => {
    await app.limit(`reg:${req.ip}`, d.limits!.registerPerHour!, 3600);
    const email = req.body.email.trim().toLowerCase();
    if (!emailOk(email)) throw bad('invalid_email');
    if (!pwOk(req.body.password)) throw bad('weak_password');
    const r = await d.pool.query('INSERT INTO accounts (email, password_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id', [email, await hashPassword(req.body.password)]);
    if (!r.rowCount) throw conflict('email_taken');
    return issue(Number(r.rows[0].id), req.body.device ?? '');
  });

  app.post<{ Body: { email: string; password: string; device?: string } }>('/auth/login', { schema: { body } }, async (req) => {
    await app.limit(`login:${req.ip}`, d.limits!.loginPerIp10m!, 600);
    await app.limit(`login:${req.body.email.toLowerCase()}`, d.limits!.loginPerAccount10m!, 600);   // per-account brute force guard
    const r = await d.pool.query('SELECT id, password_hash, status FROM accounts WHERE email=$1', [req.body.email.trim().toLowerCase()]);
    const ok = r.rowCount ? await verifyPassword(req.body.password, r.rows[0].password_hash) : await verifyPassword(req.body.password, 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    if (!r.rowCount || !ok) throw unauthorized('bad_credentials');
    if (r.rows[0].status === 'banned') {
      const lifted = await d.pool.query("UPDATE accounts SET status='active', ban_reason=NULL, banned_until=NULL WHERE id=$1 AND status='banned' AND banned_until IS NOT NULL AND banned_until < now()", [r.rows[0].id]);
      if (!lifted.rowCount) throw unauthorized('account_banned');   // temporary bans lift by themselves at the next login
    }
    return issue(Number(r.rows[0].id), req.body.device ?? '');
  });

  // refresh-token rotation: the old token is revoked; reusing a revoked token revokes the whole session
  app.post<{ Body: { refreshToken: string } }>('/auth/refresh', { schema: { body: { type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string', maxLength: 200 } } } } }, async (req) => {
    await app.limit(`refresh:${req.ip}`, 60, 60);
    const [sid, tok] = req.body.refreshToken.split('.');
    if (!sid || !tok) throw unauthorized('bad_refresh');
    const s = await d.pool.query('SELECT account_id, refresh_hash, revoked_at, expires_at < now() AS expired FROM sessions WHERE id=$1', [sid]).catch(() => ({ rowCount: 0, rows: [] as never[] }));
    if (!s.rowCount) throw unauthorized('bad_refresh');
    const row = s.rows[0] as { account_id: string; refresh_hash: Buffer; revoked_at: Date | null; expired: boolean };
    if (row.revoked_at || row.expired) throw unauthorized('session_revoked');
    if (!sha256(tok).equals(row.refresh_hash)) { await d.pool.query('UPDATE sessions SET revoked_at=now() WHERE id=$1', [sid]); await d.redis.del(`sess:${sid}`); throw unauthorized('refresh_reused'); }
    const next = newRefreshToken();
    await d.pool.query('UPDATE sessions SET refresh_hash=$2, last_used_at=now(), expires_at=now() + $3::interval WHERE id=$1', [sid, sha256(next), `${REFRESH_DAYS} days`]);
    return { accessToken: signAccess(d.jwtSecret, Number(row.account_id), sid), refreshToken: `${sid}.${next}`, expiresIn: 900 };
  });

  app.post('/auth/logout', { preHandler: app.auth }, async (req) => {
    await d.pool.query('UPDATE sessions SET revoked_at=now() WHERE id=$1', [req.sessionId]);
    await d.redis.del(`sess:${req.sessionId}`);
    return { ok: true };
  });
  app.get('/auth/sessions', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('SELECT id, device, created_at, last_used_at FROM sessions WHERE account_id=$1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC', [req.accountId]);
    return { sessions: r.rows.map((x) => ({ ...x, current: x.id === req.sessionId })) };
  });
  app.post('/auth/logout-all', { preHandler: app.auth }, async (req) => {
    const r = await d.pool.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL RETURNING id', [req.accountId]);
    for (const x of r.rows) await d.redis.del(`sess:${x.id}`);
    return { revoked: r.rowCount };
  });
  app.post('/auth/delete-request', { preHandler: app.auth }, async (req) => {
    await d.pool.query("UPDATE accounts SET status='deletion_requested', deletion_requested_at=now() WHERE id=$1", [req.accountId]);
    await d.pool.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1', [req.accountId]);
    await d.pool.query("INSERT INTO audit_log (actor, action, target) VALUES ($1,'account.delete_request',$1)", [`account:${req.accountId}`]);
    return { ok: true, note: 'deletion processed after the grace period by support' };
  });
}
