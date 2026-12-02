// Owner bootstrap (run on the server, never through the API):  node dist/admin-cli.js create-owner owner@example.com
// Prints a one-time password to this terminal only. The owner must enable MFA at first login (sensitive actions require it).
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { hashPassword } from './security.js';

const [cmd, email] = process.argv.slice(2);
if (cmd !== 'create-owner' || !email) { console.error('usage: node dist/admin-cli.js create-owner <email>'); process.exit(2); }
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
try {
  if ((await c.query("SELECT 1 FROM admin_users WHERE role='owner'")).rowCount) { console.error('an owner already exists'); process.exit(1); }
  const pw = randomBytes(18).toString('base64url');
  await c.query("INSERT INTO admin_users (email, password_hash, role) VALUES ($1,$2,'owner')", [email.trim().toLowerCase(), await hashPassword(pw)]);
  await c.query("INSERT INTO audit_log (actor, action, target) VALUES ('cli','admin.owner_created',$1)", [email]);
  console.log(`owner created: ${email}\none-time password (shown once): ${pw}`);
} finally { await c.end(); }
