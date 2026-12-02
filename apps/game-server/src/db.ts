import pg from 'pg';
import { ApiError, conflict } from './errors.js';
export type Tx = pg.PoolClient;

export function createPool(url: string, max = 20) {
  // pool is sized for the VPS, not per player: 10 000 CCU does not mean 10 000 connections
  return new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 30_000, statement_timeout: 5_000, query_timeout: 6_000, application_name: 'dctc-api' });
}
export async function tx<T>(pool: pg.Pool, fn: (c: Tx) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { c.release(); }
}

/** Atomic balance change with a unique ledger ref (retry-safe). A debit never makes a balance negative: it fails
 * with insufficient_<asset> and, because the caller's transaction rolls back, nothing is applied. */
export async function change(c: Tx, accountId: number, asset: string, delta: number, reason: string, ref: string): Promise<number> {
  if (!Number.isSafeInteger(delta) || delta === 0) throw new Error('bad delta');
  const r = delta < 0
    ? await c.query('UPDATE wallets SET balance = balance + $3::bigint WHERE account_id=$1 AND asset=$2 AND balance + $3::bigint >= 0 RETURNING balance', [accountId, asset, delta])
    : await c.query(`INSERT INTO wallets (account_id, asset, balance) VALUES ($1,$2,$3::bigint)
        ON CONFLICT (account_id, asset) DO UPDATE SET balance = wallets.balance + EXCLUDED.balance RETURNING balance`, [accountId, asset, delta]);
  if (r.rowCount === 0) throw new ApiError(409, 'insufficient_' + asset.toLowerCase());
  const bal = Number(r.rows[0].balance);
  const ins = await c.query('INSERT INTO ledger (account_id, asset, delta, balance_after, reason, ref) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [accountId, asset, delta, bal, reason, ref]);
  if (ins.rowCount === 0) throw conflict('duplicate_ledger_ref');   // same ref twice: the transaction rolls back
  return bal;
}
export async function grant(c: Tx, accountId: number, items: Record<string, number>, reason: string, ref: string) {
  for (const [asset, n] of Object.entries(items)) if (n > 0 && asset !== 'exp') await change(c, accountId, asset, n, reason, `${ref}:${asset}`);
}
export async function balances(c: pg.Pool | Tx, accountId: number): Promise<Record<string, number>> {
  const r = await c.query('SELECT asset, balance FROM wallets WHERE account_id=$1', [accountId]);
  return Object.fromEntries(r.rows.map((x: { asset: string; balance: string }) => [x.asset, Number(x.balance)]));
}
