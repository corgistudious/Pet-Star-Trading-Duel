import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

/** Applies database/migrations/*.sql in order, each in its own transaction; already-applied versions are skipped. */
export async function migrate(url: string, dir: string) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('SELECT pg_advisory_lock(720101)');   // several API containers may start together: one migrates, the others wait
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query('SELECT version FROM schema_migrations')).rows.map((r) => r.version));
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try { await c.query(readFileSync(join(dir, f), 'utf8').replace(/CREATE TABLE schema_migrations[^;]*;/, '')); await c.query('INSERT INTO schema_migrations (version) VALUES ($1)', [f]); await c.query('COMMIT'); }
      catch (e) { await c.query('ROLLBACK'); throw e; }
    }
  } finally { await c.end(); }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  migrate(process.env.DATABASE_URL!, process.env.MIGRATIONS_DIR ?? new URL('../../../database/migrations', import.meta.url).pathname).then(() => console.log('migrations applied'), (e) => { console.error(e); process.exit(1); });
}
