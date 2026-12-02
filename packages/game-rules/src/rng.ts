/** sfc32: small, fast, deterministic 32-bit PRNG. The state is serialisable so a battle/roll can be replayed exactly.
 * Seeds come from the server (crypto); clients never choose them. */
export class Rng {
  private a: number; private b: number; private c: number; private d: number;
  constructor(seed: number | [number, number, number, number]) {
    if (Array.isArray(seed)) { [this.a, this.b, this.c, this.d] = seed.map((x) => x >>> 0) as [number, number, number, number]; return; }
    this.a = 0x9e3779b9; this.b = 0x243f6a88; this.c = 0xb7e15162; this.d = seed >>> 0;
    for (let i = 0; i < 12; i++) this.next();
  }
  /** uint32 */
  next(): number {
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) >>> 0;
    this.c = (this.c + t) >>> 0;
    return t;
  }
  /** integer in [0, n) without modulo bias */
  int(n: number): number {
    if (n <= 0) throw new Error('rng.int: n must be > 0');
    const limit = Math.floor(0x100000000 / n) * n;
    let x = this.next();
    while (x >= limit) x = this.next();
    return x % n;
  }
  range(min: number, max: number): number { return min + this.int(max - min + 1); }
  /** true with probability ppm / 1 000 000 */
  ppm(ppm: number): boolean { return ppm >= 1_000_000 || (ppm > 0 && this.int(1_000_000) < ppm); }
  pct(p: number): boolean { return this.ppm(p * 10_000); }
  /** weighted pick from {key: ppm}; weights need not sum to 1e6 but must be > 0 in total */
  weighted<K extends string>(table: Record<K, number>): K {
    const entries = (Object.entries(table) as [K, number][]).filter(([, w]) => w > 0);
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let r = this.int(total);
    for (const [k, w] of entries) { if (r < w) return k; r -= w; }
    return entries[entries.length - 1][0];
  }
  state(): [number, number, number, number] { return [this.a, this.b, this.c, this.d]; }
}
