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

// ---------- TOTP (RFC 6238, SHA-1, 30 s, 6 digits) for admin MFA
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf: Buffer): string { let bits = 0, v = 0, out = ''; for (const b of buf) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(v << (5 - bits)) & 31]; return out; }
export function unbase32(s: string): Buffer { let bits = 0, v = 0; const out: number[] = []; for (const ch of s.replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(ch); if (i < 0) continue; v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
export const newTotpSecret = () => base32(randomBytes(20));
export function totp(secret: string, step = Math.floor(Date.now() / 30000)): string {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', unbase32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
export function verifyTotp(secret: string, code: string): boolean {
  const now = Math.floor(Date.now() / 30000);
  return [-1, 0, 1].some((w) => { const a = Buffer.from(totp(secret, now + w)); const b = Buffer.from(String(code).padStart(6, '0').slice(0, 6)); return a.length === b.length && timingSafeEqual(a, b); });
}
export const adminSecret = (jwtSecret: string) => createHmac('sha256', jwtSecret).update('dctc-admin-v1').digest('base64url');
