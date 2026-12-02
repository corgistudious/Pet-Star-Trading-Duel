import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { buildCatalog, type Catalog } from '@dctc/game-rules';

/** Loads the versioned game config shipped in @dctc/game-config (never hardcoded in the client). */
export function loadCatalog(dir?: string): Catalog {
  const base = dir ?? join(dirname(createRequire(import.meta.url).resolve('@dctc/game-config/package.json')), 'data');
  const read = (f: string) => JSON.parse(readFileSync(join(base, f), 'utf8'));
  return buildCatalog(read('balance.json'), read('species.json'), read('skills.json'));
}
