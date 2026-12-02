import { createHash, createHmac, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, s, k] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const key = await scrypt(pw, Buffer.from(s, 'base64'), 32, { ...SCRYPT, N: Number(n) });
  const expect = Buffer.from(k, 'base64');
  return key.length === expect.length && timingSafeEqual(key, expect);
}
const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
/** Minimal HS256 JWT (access tokens, 15 min). */
export function signAccess(secret: string, accountId: number, sessionId: string, ttlSec = 900): string {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ sub: String(accountId), sid: sessionId, exp: Math.floor(Date.now() / 1000) + ttlSec }));
  const sig = b64u(createHmac('sha256', secret).update(`${h}.${p}`).digest());
  return `${h}.${p}.${sig}`;
}
export function verifyAccess(secret: string, token: string): { accountId: number; sessionId: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const sig = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  const got = Buffer.from(parts[2], 'base64url');
  if (got.length !== sig.length || !timingSafeEqual(got, sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (typeof p.exp !== 'number' || p.exp < Date.now() / 1000) return null;
    return { accountId: Number(p.sub), sessionId: String(p.sid) };
  } catch { return null; }
}
export const newRefreshToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest();
export const randomSeed = () => randomBytes(4).readUInt32BE(0);

const BLOCKED = ['admin', 'gm', 'moderator', 'system', 'fuck', 'shit', 'đụ', 'địt', 'lồn', 'cặc', 'đĩ', 'đéo'];
/** Character names: 2–16 letters/digits/spaces (Vietnamese letters allowed), no reserved or abusive words. */
export function checkName(name: string): string | null {
  const n = name.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (n.length < 2 || n.length > 16) return 'name_length';
  if (!/^[\p{L}\p{N} ]+$/u.test(n)) return 'name_characters';
  const key = n.toLowerCase();
  if (BLOCKED.some((w) => key.includes(w))) return 'name_inappropriate';
  return null;
}
export const nameKey = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
